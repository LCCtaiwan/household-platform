// 管理家電資料、保養日期與保養完成紀錄。

function listAssets(req) {
  return runRead_('listAssets', req, listAssets_);
}

function saveAsset(req) {
  return runWrite_('saveAsset', req, saveAsset_);
}

function completeMaintenance(req) {
  return runWrite_('completeMaintenance', req, completeMaintenance_);
}

function listAssets_(ctx, p) {
  return scoped_('Assets', ctx).map(function(a) {
    return Object.assign({}, a, {
      maintenanceLogs: scoped_('MaintenanceLogs', ctx).filter(function(l) {
        return l.assetId === a.assetId;
      }),

      tasks: scoped_('Tasks', ctx).filter(function(t) {
        return t.sourceId === a.assetId && t.taskType === 'maintenance';
      })
    });
  });
}

function saveAsset_(ctx, p) {
  var old = p.assetId ? findById_('Assets', p.assetId, ctx) : null;

  if (old) {
    expectVersion_(ctx.req, old, 'Assets');
  }

  var input = Object.assign({}, old || {}, p);
  var s = settings_(ctx);

  if (input.productId) {
    findById_('Products', input.productId, ctx);
  }

  var interval = input.intervalMonths === '' || input.intervalMonths == null ? '' :
    number_(input.intervalMonths, 'intervalMonths', false);

  if (interval !== '' && (!Number.isInteger(interval) || interval > 120)) {
    validation_('intervalMonths', '保養月數須為 1 到 120 的整數');
  }

  var patch = {
    name: requiredText_(input.name, 'name', '設備名稱'),
    productId: input.productId || '',
    locationId: requireOption_(s, 'locations', input.locationId, 'locationId'),
    warrantyEndDate: parseDateStrict_(input.warrantyEndDate, 'warrantyEndDate', true),
    nextMaintenanceDate: parseDateStrict_(input.nextMaintenanceDate, 'nextMaintenanceDate', true),
    intervalMonths: interval
  };

  if (patch.nextMaintenanceDate && interval === '') {
    validation_('intervalMonths', '有保養日期時，請填寫保養月數');
  }

  var asset = old ? updateRow_('Assets', old, patch, ctx) : insertRow_('Assets', Object.assign({
    assetId: newId_('asset')
  }, patch), ctx);

  var open = scoped_('Tasks', ctx).filter(function(t) {
    return t.sourceId === asset.assetId && t.taskType === 'maintenance' && activeTask_(t);
  });

  if (asset.nextMaintenanceDate && !open.length) {
    maintenanceTask_(ctx, asset);
  } else {
    open.forEach(function(t) {
      if (!asset.nextMaintenanceDate) {
        updateRow_('Tasks', t, {
          status: 'cancelled'
        }, ctx);
      } else if (t.dueDate !== asset.nextMaintenanceDate || t.title !== asset.name + '保養') {
        updateRow_('Tasks', t, {
          dueDate: asset.nextMaintenanceDate,
          title: asset.name + '保養'
        }, ctx);
      }
    });
  }

  return asset;
}

function maintenanceTask_(ctx, asset) {
  return insertRow_('Tasks', {
    taskId: newId_('task'),
    title: asset.name + '保養',
    taskType: 'maintenance',
    sourceId: asset.assetId,
    dueDate: asset.nextMaintenanceDate,
    assigneeId: '',
    status: 'open',
    recurrenceRule: ''
  }, ctx);
}

function completeMaintenance_(ctx, p) {
  return maintenanceComplete_(ctx, p, false);
}

function maintenanceComplete_(ctx, p, fromTask) {
  var asset = findById_('Assets', p.assetId, ctx);

  if (!fromTask) {
    expectVersion_(ctx.req, asset, 'Assets');
  }

  var tasks = scoped_('Tasks', ctx).filter(function(t) {
    return t.sourceId === asset.assetId && t.taskType === 'maintenance' && activeTask_(t);
  });

  var task = p.taskId ? findById_('Tasks', p.taskId, ctx) : tasks[0];

  if (task && (task.sourceId !== asset.assetId || task.taskType !== 'maintenance' ||
    !activeTask_(task))) {
    taskConflict_(task, '這筆保養已完成或與設備不符');
  }

  if (tasks.length > 1) {
    validation_('taskId', '有重複保養待辦，請先由管理者確認');
  }

  var completed = parseDateStrict_(p.completedDate || todayTaipei_(), 'completedDate', false);
  var next = asset.intervalMonths ? addMonthsClamp_(completed, Number(asset.intervalMonths)) : '';

  if (!task) {
    task = insertRow_('Tasks', {
      taskId: newId_('task'),
      title: asset.name + '保養',
      taskType: 'maintenance',
      sourceId: asset.assetId,
      dueDate: completed,
      assigneeId: ctx.member.memberId,
      status: 'done',
      recurrenceRule: ''
    }, ctx);
  } else {
    task = updateRow_('Tasks', task, {
      status: 'done',
      assigneeId: task.assigneeId || ctx.member.memberId
    }, ctx);
  }

  var log = insertRow_('MaintenanceLogs', {
    logId: newId_('log'),
    assetId: asset.assetId,
    taskId: task.taskId,
    completedDate: completed,
    note: text_(p.note, 2000),
    actorId: ctx.member.memberId
  }, ctx);

  var updated = updateRow_('Assets', asset, {
    nextMaintenanceDate: next
  }, ctx);

  if (next) {
    maintenanceTask_(ctx, updated);
  }

  return {
    asset: updated,
    task: task,
    log: log
  };
}
