// 統一處理讀寫請求、重送、操作紀錄與失敗回復。

function runRead_(fnName, req, handler) {
  beginRequest_(false);
  try {
    var ctx = requireMember_(API_REGISTRY[fnName].role, req);
    ctx.req = req || {};
    return ok_(handler(ctx, req && req.payload || req || {}), null, null, false);
  } catch (error) {
    return fail_(error, null);
  } finally {
    requestRows_ = null;
  }
}

function runWrite_(fnName, req, handler) {
  var lock;
  var audit;
  var ctx;
  beginRequest_(true);

  try {
    ctx = requireMember_(fnName === 'seedDemoData' ? 'admin' : API_REGISTRY[fnName].role, req);
    req = req || {};
    ctx.req = req;
    ctx.changes = [];

    if (!text_(req.requestId, 128) || req.requestId !== text_(req.requestId, 128)) {
      validation_('requestId', '操作識別碼無效，請重新送出');
    }

    lock = LockService.getScriptLock();

    try {
      lock.waitLock(10000);
    } catch (e) {
      throw new AppError_('RATE_LIMITED', '目前操作人數較多，請稍後再試');
    }

    // 等待鎖期間可能有人修改權限；鎖內重新直接讀表。
    beginRequest_(true);
    var fresh = requireMember_(fnName === 'seedDemoData' ? 'admin' : API_REGISTRY[fnName].role, req);
    ctx.member = fresh.member;
    ctx.actualRole = fresh.actualRole;
    ctx.householdId = fresh.householdId;

    var previous = scoped_('AuditLog', ctx).filter(function(a) {
      return a.actorId === ctx.member.memberId && a.requestId === req.requestId;
    });

    if (previous.some(function(a) {
      return a.fnName !== fnName;
    })) {
      validation_('requestId', '此操作識別碼已用於其他操作');
    }

    var committed = previous.filter(function(a) {
      return a.status === 'committed';
    })[0];

    if (committed) {
      var replay = JSON.parse(committed.resultJson);
      replay.meta.replayed = true;
      return toPlain_(replay);
    }

    previous.filter(function(a) {
      return a.status === 'pending' || a.errorCode === 'RECOVERY_REQUIRED';
    }).forEach(function(a) {
      recoverAudit_(a, ctx);
    });

    audit = startAudit_(fnName, req, ctx);
    ctx.operationId = audit.operationId;
    var data = handler(ctx, req.payload || {});
    var version = data && (data.version || data.product && data.product.version || data.shopping &&
      data.shopping.version || data.asset && data.asset.version || data.task && data.task.version);
    var envelope = ok_(data, req.requestId, version || null, false);

    var primary = ctx.changes.filter(function(c) {
      return c.sheet && c.sheet !== 'StockMovements';
    })[0];

    if (primary) {
      audit.entityType = primary.sheet;
      audit.entityId = primary.after[idKey_(primary.sheet)];
    }

    // Persist the complete plan before touching domain sheets, allowing stale-pending recovery.
    audit.beforeJson = JSON.stringify(ctx.changes.map(function(c) {
      return {
        sheet: c.sheet,
        sharing: c.sharing,
        email: c.email,
        row: c.before
      };
    }));

    audit.afterJson = JSON.stringify({
      changes: ctx.changes
    });

    audit.version++;
    rawWrite_('AuditLog', audit);
    applyChanges_(ctx.changes);
    audit.status = 'committed';
    audit.version++;
    audit.resultJson = JSON.stringify(envelope);
    audit.updatedAt = isoNow_();
    rawWrite_('AuditLog', audit);
    return envelope;
  } catch (error) {
    if (audit) {
      try {
        rollbackChanges_(ctx.changes);
        audit.errorCode = error.code || 'INTERNAL_ERROR';
      } catch (recoveryError) {
        audit.errorCode = 'RECOVERY_REQUIRED';
        console.error('Compensation requires administrator review', recoveryError);
        if (ctx.changes.some(function(c) { return !!c.sharing; })) {
          error = new AppError_('RECOVERY_REQUIRED', '操作失敗，且無法完整回復：' +
            recoveryError.message + '。請管理員核對成員、試算表共用與操作紀錄，勿重複送出。');
        }
      }

      audit.status = 'failed';
      audit.version++;
      audit.updatedAt = isoNow_();

      try {
        rawWrite_('AuditLog', audit);
      } catch (auditError) {
        console.error('Audit update failed', auditError);
      }
    }

    return fail_(error, req && req.requestId);
  } finally {
    requestRows_ = null;
    if (lock && lock.hasLock()) {
      lock.releaseLock();
    }
  }
}

function applyChanges_(changes) {
  changes.forEach(function(c) {
    if (c.sharing) {
      applySharing_(c, false);
    } else {
      rawWrite_(c.sheet, c.after);
    }
  });
}

function rollbackChanges_(changes) {
  // Preflight the entire recovery before removing or restoring any row.
  var actions = [];
  var sharing = changes.some(function(c) { return !!c.sharing; }) ? spreadsheetSharing_() : null;
  var viewers = changes.some(function(c) { return c.beforeViewer; }) ?
    getSpreadsheet_().getViewers().map(function(user) { return user.getEmail().trim().toLowerCase(); }) : [];

  changes.slice().reverse().forEach(function(c) {
    if (c.sharing) {
      if (!!sharing.editors[c.email] !== c.before || c.beforeViewer && viewers.indexOf(c.email) < 0) {
        if (!c.before && protectedSharingEmail_(sharing, c.email)) {
          throw new AppError_('RECOVERY_REQUIRED', '無法回復 ' + c.email + ' 的共用，擁有者或執行者權限必須保留');
        }
        actions.push(c);
      }
      return;
    }
    var key = idKey_(c.sheet);

    var current = readAll_(c.sheet).filter(function(r) {
      return r[key] === c.after[key];
    })[0];

    if (!current || rowsEqual_(c.sheet, current, c.before)) {
      return;
    }

    if (!rowsEqual_(c.sheet, current, c.after)) {
      throw new AppError_('CONFLICT', '部分寫入需要管理者確認，請勿重複送出');
    }

    actions.push(c);
  });

  actions.forEach(function(c) {
    if (c.sharing) {
      applySharing_(c, true);
    } else if (c.before) {
      rawWrite_(c.sheet, c.before);
    } else {
      rawRemove_(c.sheet, c.after[idKey_(c.sheet)]);
    }
  });
}

function rowsEqual_(name, a, b) {
  return !!a && !!b && SHEETS[name].every(function(k) {
    return String(a[k] == null ? '' : a[k]) === String(b[k] == null ? '' : b[k]);
  });
}

function recoverAudit_(audit, ctx) {
  var journal = audit.afterJson ? JSON.parse(audit.afterJson) : {
    changes: []
  };

  rollbackChanges_(journal.changes || []);
  audit.status = 'failed';
  audit.version++;
  audit.errorCode = 'RECOVERED';
  audit.updatedAt = isoNow_();
  rawWrite_('AuditLog', audit);
}
