// 處理批次取用、丟棄與盤點的數量異動。

function consumeBatch(req) {
  return runWrite_('consumeBatch', req, consume_);
}

function discardBatch(req) {
  return runWrite_('discardBatch', req, discard_);
}

function adjustBatch(req) {
  return runWrite_('adjustBatch', req, adjust_);
}

function consume_(ctx, p) {
  return reduceStock_(ctx, p, 'consume');
}

function discard_(ctx, p) {
  return reduceStock_(ctx, p, 'discard');
}

function reduceStock_(ctx, p, type) {
  var row = findById_('Batches', p.batchId, ctx);
  expectVersion_(ctx.req, row, 'Batches');
  var quantity = number_(p.quantity, 'quantity', false);

  if (quantity > row.quantity) {
    throw new AppError_('INSUFFICIENT_STOCK', '數量超過這個批次的庫存', {
      fields: {
        quantity: '請減少數量'
      },

      available: row.quantity
    });
  }

  var updated = updateRow_('Batches', row, {
    quantity: row.quantity - quantity
  }, ctx);

  movement_(ctx, row, type, -quantity);
  return updated;
}

function adjust_(ctx, p) {
  var row = findById_('Batches', p.batchId, ctx);
  expectVersion_(ctx.req, row, 'Batches');
  var quantity = number_(p.newQuantity, 'newQuantity', true);

  var updated = updateRow_('Batches', row, {
    quantity: quantity
  }, ctx);

  movement_(ctx, row, 'adjust', quantity - row.quantity);
  return updated;
}
