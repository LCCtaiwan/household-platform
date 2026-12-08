// 在空白專案建立示範物品，供課堂練習使用。

function seedDemoData(req) {
  return runWrite_('seedDemoData', req || {
    requestId: newId_('demo'),
    payload: {}
  }, seedDemo_);
}

function seedDemo_(ctx, p) {
  if (readAll_('Products').length) {
    validation_('products', '已有物品資料，不能再次建立示範資料');
  }

  var s = settings_(ctx);

  var food = s.categories.filter(function(c) {
    return c.ruleCategory === 'food';
  })[0];

  var daily = s.categories.filter(function(c) {
    return c.ruleCategory === 'daily';
  })[0];

  var fridge = s.locations.filter(function(l) {
    return l.name === '冰箱';
  })[0] || s.locations[0];

  var storage = s.locations.filter(function(l) {
    return l.name === '儲藏櫃';
  })[0] || s.locations[0];

  if (!food || !daily) {
    validation_('categories', '示範資料需要食品與日用品分類');
  }

  var household = findById_('Settings', 'householdName', ctx);

  updateRow_('Settings', household, {
    valueJson: JSON.stringify('示範之家')
  }, ctx);

  var milk = intake_(ctx, {
    product: {
      name: '鮮乳',
      brand: '',
      model: '',
      barcode: '',
      category: food.id,
      unit: '瓶',
      minQuantity: 2
    },

    batches: [{
      quantity: 1,
      expiryDate: addDays_(todayTaipei_(), 3),
      locationId: fridge.id
    }, {
      quantity: 2,
      expiryDate: addDays_(todayTaipei_(), 10),
      locationId: fridge.id
    }],

    source: 'manual'
  });

  var detergent = intake_(ctx, {
    product: {
      name: '洗衣精',
      brand: '',
      model: '',
      barcode: '',
      category: daily.id,
      unit: '瓶',
      minQuantity: 2
    },

    batches: [{
      quantity: 1,
      expiryDate: '',
      locationId: storage.id
    }],

    source: 'manual'
  });

  var asset = saveAsset_(ctx, {
    name: '飲水機濾心',
    locationId: storage.id,
    intervalMonths: 6,
    nextMaintenanceDate: addDays_(todayTaipei_(), 5)
  });

  return {
    milk: milk.product,
    detergent: detergent.product,
    asset: asset
  };
}
