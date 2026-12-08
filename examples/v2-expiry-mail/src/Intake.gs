// 驗證入庫資料，並建立物品、批次與庫存異動。

function confirmIntake(req) {
  return runWrite_('confirmIntake', req, intake_);
}

function intake_(ctx, p) {
  enum_(p.source || 'manual', ['manual', 'barcode', 'photo'], 'source');
  var settings = settings_(ctx);
  var product;

  if (p.productId) {
    product = findById_('Products', p.productId, ctx);

    if (product.archived === true || product.archived === 'true') {
      validation_('productId', '請先恢復封存的物品');
    }
  } else {
    product = Object.assign({
      productId: newId_('product'),
      archived: false
    }, productFields_(p.product || {}, settings));
  }

  if (!Array.isArray(p.batches) || !p.batches.length || p.batches.length > 50) {
    validation_('batches', '請填寫 1 到 50 筆批次');
  }

  var lines = p.batches.map(function(b) {
    return {
      batchId: newId_('batch'),
      productId: product.productId,
      quantity: number_(b.quantity, 'quantity', false),
      expiryDate: parseDateStrict_(b.expiryDate, 'expiryDate', true),
      locationId: requireOption_(settings, 'locations', b.locationId, 'locationId'),
      purchaseDate: parseDateStrict_(b.purchaseDate, 'purchaseDate', true)
    };
  });

  if (!p.productId) {
    product = insertRow_('Products', product, ctx);
  }

  var batches = lines.map(function(line) {
    var row = insertRow_('Batches', line, ctx);
    movement_(ctx, row, 'intake', row.quantity);
    return row;
  });

  return {
    product: product,
    batches: batches,
    operationId: ctx.operationId
  };
}

function movement_(ctx, batch, type, quantity, reversesId) {
  return insertRow_('StockMovements', {
    movementId: newId_('move'),
    batchId: batch.batchId,
    productId: batch.productId,
    type: type,
    quantity: quantity,
    requestId: ctx.req.requestId,
    actorId: ctx.member.memberId,
    reversesId: reversesId || '',
    operationId: ctx.operationId
  }, ctx);
}
