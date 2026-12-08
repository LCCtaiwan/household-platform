// 檢查並復原允許沖銷的庫存操作。

function reverseOperation(req) {
  return runWrite_('reverseOperation', req, reverse_);
}

function reverse_(ctx, p) {
  var op = findById_('AuditLog', p.operationId, ctx);

  if (op.actorId !== ctx.member.memberId && ctx.member.role !== 'admin') {
    throw new AppError_('FORBIDDEN', '只能復原自己的操作');
  }

  if (op.status !== 'committed' || REVERSIBLE.indexOf(op.action) < 0) {
    validation_('operationId', ['adminUpdateMember', 'adminSyncSharing'].indexOf(op.action) >= 0 ?
      '成員與共用操作不可自動復原，請管理員在「成員與權限」修改成員並核對試算表共用' : '這項操作不支援直接復原');
  }

  var movements = scoped_('StockMovements', ctx);

  var originals = movements.filter(function(m) {
    return m.operationId === op.operationId;
  });

  if (movements.some(function(m) {
    return originals.some(function(o) {
      return o.movementId === m.reversesId;
    });
  })) {
    throw new AppError_('CONFLICT', '這項操作已復原');
  }

  var journal = JSON.parse(op.afterJson);

  var changed = journal.changes.filter(function(c) {
    return c.sheet === 'Batches';
  });

  var restored = [];

  changed.forEach(function(change) {
    var batch = findById_('Batches', change.after.batchId, ctx);

    if (Number(batch.version) !== Number(change.after.version)) {
      throw new AppError_('CONFLICT', '此筆資料之後已被修改，無法直接復原，請管理者確認', {
        entityType: 'Batches',
        entityId: batch.batchId,
        currentVersion: batch.version,
        current: batch
      });
    }

    var delta = originals.filter(function(m) {
      return m.batchId === batch.batchId;
    }).reduce(function(n, m) {
      return n + Number(m.quantity);
    }, 0);

    var quantity = Number(batch.quantity) - delta;

    if (quantity < 0) {
      throw new AppError_('CONFLICT', '復原後會出現負庫存，請管理者確認');
    }

    restored.push(updateRow_('Batches', batch, {
      quantity: quantity
    }, ctx));
  });

  originals.forEach(function(m) {
    movement_(ctx, {
      batchId: m.batchId,
      productId: m.productId
    }, 'reversal', -Number(m.quantity), m.movementId);
  });

  return {
    operationId: op.operationId,
    batches: restored
  };
}
