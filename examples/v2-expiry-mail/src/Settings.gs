// 讀取家庭設定，並驗證管理者送出的設定修改。

function getBootstrap(req) {
  return runRead_('getBootstrap', req, bootstrap_);
}

function adminUpdateSettings(req) {
  return runWrite_('adminUpdateSettings', req, updateSettings_);
}

function settings_(ctx) {
  var result = {};

  scoped_('Settings', ctx).forEach(function(row) {
    result[row.key] = JSON.parse(row.valueJson);
  });

  return result;
}

function bootstrap_(ctx) {
  var s = settings_(ctx);
  s.effectiveRules = getEffectiveRules_(s);

  return {
    me: {
      memberId: ctx.member.memberId,
      email: currentEmail_(),
      displayName: ctx.member.displayName,
      role: ctx.member.role,
      actualRole: ctx.actualRole
    },

    household: {
      householdId: ctx.householdId,
      name: s.householdName
    },

    settings: s,

    settingVersions: scoped_('Settings', ctx).reduce(function(a, r) {
      a[r.key] = r.version;
      return a;
    }, {}),

    members: scoped_('Members', ctx).filter(function(m) {
      return m.status === 'active';
    }).map(function(m) {
      return {
        memberId: m.memberId,
        displayName: m.displayName,
        role: m.role
      };
    })
  };
}

function updateSettings_(ctx, p) {
  var key = requiredText_(p.key, 'key', '設定名稱');

  if (/key|secret|token|password/i.test(key) || ['householdName', 'categories', 'locations',
    'rules', 'sources', 'photoMaxBytes'].indexOf(key) < 0) {
    validation_('key', '不允許修改這項設定');
  }

  var row = findById_('Settings', key, ctx);
  expectVersion_(ctx.req, row, 'Settings');
  validateSetting_(key, p.value, ctx);

  return updateRow_('Settings', row, {
    valueJson: JSON.stringify(p.value)
  }, ctx);
}

function validateSetting_(key, value, ctx) {
  if (key === 'householdName') {
    requiredText_(value, 'value', '家庭名稱');
  }

  if (key === 'photoMaxBytes' && (!Number.isInteger(value) || value < 1 || value > 20971520)) {
    validation_('value', '照片上限須介於 1 到 20971520 位元組');
  }

  if (key === 'categories' || key === 'locations') {
    if (!Array.isArray(value) || !value.length || value.length > 100) {
      validation_('value', '請至少保留一項分類或位置');
    }

    var ids = {};

    value.forEach(function(x) {
      if (!x || !/^[a-zA-Z0-9_-]{1,60}$/.test(x.id) || ids[x.id]) {
        validation_('value', '代碼須唯一且僅含英數字、底線或連字號');
      }

      ids[x.id] = true;
      requiredText_(x.name, 'value', '名稱');

      if (key === 'categories') {
        enum_(x.ruleCategory, ['food', 'medicine', 'daily', 'other'], 'value');
      }
    });

    var used = key === 'categories' ? scoped_('Products', ctx).map(function(r) {
      return r.category;
    }) : scoped_('Batches', ctx).concat(scoped_('Assets', ctx)).map(function(r) {
      return r.locationId;
    });

    var blocked = scoped_('Settings', ctx).filter(function(row) {
      return row.key === key;
    });
    var previous = blocked.length ? JSON.parse(blocked[0].valueJson) : [];
    var inUse = previous.filter(function(option) {
      return !ids[option.id] && used.indexOf(option.id) >= 0;
    }).map(function(option) {
      var count = used.filter(function(id) {
        return id === option.id;
      }).length;
      return {
        id: option.id,
        name: option.name,
        count: count,
        message: '還有 ' + count + ' 筆資料在用「' + option.name + '」，請先移走'
      };
    });

    if (inUse.length) {
      validation_('value', inUse[0].message, {
        inUse: inUse
      });
    }

    if (used.some(function(id) { return !ids[id]; })) {
      validation_('value', '不能移除仍在使用的分類或位置');
    }
  }

  if (key === 'sources' && (!value || typeof value.barcode !== 'boolean' ||
    typeof value.photo !== 'boolean' || Object.keys(value).some(function(k) {
    return k !== 'barcode' && k !== 'photo';
  }))) {
    validation_('value', '請設定條碼與照片來源的啟用狀態');
  }

  if (key === 'rules') {
    validateRules_(value);
  }
}
