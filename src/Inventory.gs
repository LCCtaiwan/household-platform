// 查詢與更新物品及批次資料。

function listProducts(req) {
  return runRead_('listProducts', req, listProducts_);
}

function getProduct(req) {
  return runRead_('getProduct', req, getProduct_);
}

function updateProduct(req) {
  return runWrite_('updateProduct', req, updateProduct_);
}

function archiveProduct(req) {
  return runWrite_('archiveProduct', req, archiveProduct_);
}

function updateBatch(req) {
  return runWrite_('updateBatch', req, updateBatch_);
}

function productView_(product, ctx) {
  var settings = settings_(ctx);
  var rules = getEffectiveRules_(settings);

  var category = settings.categories.filter(function(c) {
    return c.id === product.category;
  })[0];

  var batches = scoped_('Batches', ctx).filter(function(b) {
    return b.productId === product.productId;
  }).map(function(b) {
    return Object.assign({}, b, {
      expiryStatus: classifyExpiry_(b.expiryDate, category ? category.ruleCategory : 'other',
        todayTaipei_(), rules)
    });
  }).sort(expirySort_);

  var totals = quantities_(batches, todayTaipei_());

  return Object.assign({}, product, totals, {
    lowStock: isLowStock_(totals.availableQty, product.minQuantity),
    batches: batches
  });
}

function listProducts_(ctx, p) {
  var q = text_(p.q).toLowerCase();

  return scoped_('Products', ctx).filter(function(r) {
    return (p.includeArchived === true || r.archived !== true && r.archived !== 'true') && (!q ||
      [r.name, r.brand, r.barcode, r.model].join(' ').toLowerCase().indexOf(q) >= 0) &&
      (!p.category || r.category === p.category);
  }).map(function(r) {
    return productView_(r, ctx);
  }).filter(function(r) {
    return !p.locationId || r.batches.some(function(b) {
      return b.locationId === p.locationId;
    });
  });
}

function getProduct_(ctx, p) {
  return productView_(findById_('Products', p.productId, ctx), ctx);
}

function productFields_(p, settings) {
  var min = p.minQuantity === '' || p.minQuantity == null ? '' : number_(p.minQuantity,
    'minQuantity', true);
  var barcode = text_(p.barcode, 14);

  if (barcode && !/^\d{8,14}$/.test(barcode)) {
    validation_('barcode', '條碼須為 8 到 14 位數字');
  }

  return {
    name: requiredText_(p.name, 'name', '名稱'),
    brand: text_(p.brand),
    model: text_(p.model),
    barcode: barcode,
    category: requireOption_(settings, 'categories', p.category, 'category'),
    unit: requiredText_(p.unit, 'unit', '單位'),
    minQuantity: min
  };
}

function updateProduct_(ctx, p) {
  var row = findById_('Products', p.productId, ctx);
  expectVersion_(ctx.req, row, 'Products');
  var patch = productFields_(Object.assign({}, row, p), settings_(ctx));

  if (patch.unit !== row.unit && scoped_('Batches', ctx).some(function(b) {
    return b.productId === row.productId && b.quantity > 0;
  })) {
    validation_('unit', '仍有庫存時不能變更單位');
  }

  return updateRow_('Products', row, patch, ctx);
}

function archiveProduct_(ctx, p) {
  var row = findById_('Products', p.productId, ctx);
  expectVersion_(ctx.req, row, 'Products');

  return updateRow_('Products', row, {
    archived: p.archived !== false
  }, ctx);
}

function updateBatch_(ctx, p) {
  var row = findById_('Batches', p.batchId, ctx);
  expectVersion_(ctx.req, row, 'Batches');
  var s = settings_(ctx);
  var patch = {};

  if (p.expiryDate !== undefined) {
    patch.expiryDate = parseDateStrict_(p.expiryDate, 'expiryDate', true);
  }

  if (p.locationId !== undefined) {
    patch.locationId = requireOption_(s, 'locations', p.locationId, 'locationId');
  }

  return updateRow_('Batches', row, patch, ctx);
}
