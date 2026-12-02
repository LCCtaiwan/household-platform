// 管理購物清單、認領與確認買回入庫。

function listShopping(req) {
  return runRead_('listShopping', req, listShopping_);
}

function createShopping(req) {
  return runWrite_('createShopping', req, createShopping_);
}

function claimShopping(req) {
  return runWrite_('claimShopping', req, claimShopping_);
}

function unclaimShopping(req) {
  return runWrite_('unclaimShopping', req, unclaimShopping_);
}

function cancelShopping(req) {
  return runWrite_('cancelShopping', req, cancelShopping_);
}

function confirmPurchase(req) {
  return runWrite_('confirmPurchase', req, confirmPurchase_);
}

function listShopping_(ctx, p) {
  return scoped_('ShoppingItems', ctx).filter(function(r) {
    return !p.status || p.status === 'all' || r.status === p.status;
  });
}

function createShopping_(ctx, p) {
  var product = p.productId ? findById_('Products', p.productId, ctx) : null;
  var name = requiredText_(p.requestedName || product && product.name, 'requestedName', '購物品名');
  var quantity = number_(p.quantity, 'quantity', false);
  var unit = requiredText_(p.unit, 'unit', '單位');
  enum_(p.sourceType, ['manual', 'lowstock'], 'sourceType');

  if (product) {
    var existing = scoped_('ShoppingItems', ctx).filter(function(r) {
      return r.productId === product.productId && (r.status === 'open' || r.status === 'claimed');
    })[0];

    if (existing) {
      return {
        shopping: existing,
        deduplicated: true,
        unitMismatch: existing.unit !== unit,
        quantityMismatch: Number(existing.quantity) !== quantity
      };
    }
  }

  var row = insertRow_('ShoppingItems', {
    shoppingId: newId_('shop'),
    productId: product ? product.productId : '',
    requestedName: name,
    quantity: quantity,
    unit: unit,
    sourceType: p.sourceType,
    status: 'open',
    assigneeId: '',
    receiptId: ''
  }, ctx);

  return {
    shopping: row,
    deduplicated: false,
    unitMismatch: false,
    quantityMismatch: false
  };
}

function shoppingConflict_(row, ctx, message) {
  throw new AppError_('CONFLICT', message, {
    entityType: 'ShoppingItems',
    entityId: row.shoppingId,
    currentVersion: row.version,
    current: toPlain_(row)
  });
}

function claimedName_(id, ctx) {
  var m = scoped_('Members', ctx).filter(function(r) {
    return r.memberId === id;
  })[0];

  return m ? m.displayName : '家人';
}

function claimShopping_(ctx, p) {
  var row = findById_('ShoppingItems', p.shoppingId, ctx);

  if (row.status === 'claimed' && row.assigneeId !== ctx.member.memberId) {
    shoppingConflict_(row, ctx, '已由 ' + claimedName_(row.assigneeId, ctx) + ' 認領');
  }

  expectVersion_(ctx.req, row, 'ShoppingItems');

  if (row.status !== 'open') {
    shoppingConflict_(row, ctx, '這筆需求目前無法認領');
  }

  return updateRow_('ShoppingItems', row, {
    status: 'claimed',
    assigneeId: ctx.member.memberId
  }, ctx);
}

function assertAssignee_(row, ctx) {
  if (row.assigneeId && row.assigneeId !== ctx.member.memberId && ctx.member.role !== 'admin') {
    throw new AppError_('FORBIDDEN', '只有負責人或管理者可以操作');
  }
}

function unclaimShopping_(ctx, p) {
  var row = findById_('ShoppingItems', p.shoppingId, ctx);
  expectVersion_(ctx.req, row, 'ShoppingItems');
  assertAssignee_(row, ctx);

  if (row.status !== 'claimed') {
    shoppingConflict_(row, ctx, '這筆需求目前沒有認領人');
  }

  return updateRow_('ShoppingItems', row, {
    status: 'open',
    assigneeId: ''
  }, ctx);
}

function cancelShopping_(ctx, p) {
  var row = findById_('ShoppingItems', p.shoppingId, ctx);
  expectVersion_(ctx.req, row, 'ShoppingItems');
  assertAssignee_(row, ctx);

  if (row.status !== 'open' && row.status !== 'claimed') {
    shoppingConflict_(row, ctx, '這筆需求已結束');
  }

  return updateRow_('ShoppingItems', row, {
    status: 'cancelled'
  }, ctx);
}

function confirmPurchase_(ctx, p) {
  var row = findById_('ShoppingItems', p.shoppingId, ctx);

  if (row.status === 'done') {
    shoppingConflict_(row, ctx, '這筆已買回，不能重複入庫');
  }

  expectVersion_(ctx.req, row, 'ShoppingItems');

  if (row.status !== 'open' && row.status !== 'claimed') {
    shoppingConflict_(row, ctx, '這筆需求已取消');
  }

  var input = Object.assign({}, p, {
    productId: p.productId || row.productId,
    source: 'manual'
  });

  var received = intake_(ctx, input);

  var updated = updateRow_('ShoppingItems', row, {
    status: 'done',
    receiptId: ctx.operationId,
    productId: received.product.productId
  }, ctx);

  return {
    shopping: updated,
    product: received.product,
    batches: received.batches,
    operationId: ctx.operationId
  };
}
