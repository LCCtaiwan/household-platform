// 讀寫試算表資料，並檢查家庭歸屬與資料版本。

function getSpreadsheet_() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();

  if (!spreadsheet) {
    var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');

    if (id) {
      spreadsheet = SpreadsheetApp.openById(id);
    }
  }

  if (!spreadsheet) {
    throw new AppError_('NOT_FOUND', '找不到資料試算表，請先完成設定', {
      reason: 'SETUP_REQUIRED'
    });
  }

  return spreadsheet;
}

// 每個公開請求都有自己的讀表記憶；回傳副本，避免修改紀錄污染快取。
var requestRows_ = null;
var freshSettings_ = false;

function beginRequest_(fresh) {
  requestRows_ = {};
  freshSettings_ = !!fresh;
}

function sheetCacheKey_(name) {
  return 'household-rows-v2:' + getSpreadsheet_().getId() + ':' + name;
}

function invalidateRows_(name) {
  if (requestRows_) {
    delete requestRows_[name];
  }

  if (name === 'Members' || name === 'Settings') {
    try {
      CacheService.getScriptCache().remove(sheetCacheKey_(name));
    } catch (error) {
      console.warn('設定快取清除失敗，這次改用直接讀表', name);
      freshSettings_ = true;
      try {
        // remove 暫時不可用時，用短效空值讓下一次也直接讀表。
        CacheService.getScriptCache().put(sheetCacheKey_(name), 'null', 1);
      } catch (cacheError) {
        console.warn('設定快取目前不可用', name);
      }
    }
  }
}

function readAll_(name) {
  if (requestRows_ && Object.prototype.hasOwnProperty.call(requestRows_, name)) {
    return toPlain_(requestRows_[name]);
  }

  var shared = name === 'Members' || name === 'Settings';
  var rows;

  if (shared && !freshSettings_) {
    try {
      var cached = CacheService.getScriptCache().get(sheetCacheKey_(name));
      rows = cached ? JSON.parse(cached) : null;
      if (rows && !Array.isArray(rows)) {
        rows = null;
      }
    } catch (error) {
      rows = null;
      console.warn('設定快取讀取失敗，改用直接讀表', name);
    }
  }

  if (!rows) {
    rows = readSheetRows_(name);

    if (shared && !freshSettings_) {
      try {
        CacheService.getScriptCache().put(sheetCacheKey_(name), JSON.stringify(rows), 300);
      } catch (error) {
        console.warn('設定快取儲存失敗，繼續使用讀表結果', name);
      }
    }
  }

  if (requestRows_) {
    requestRows_[name] = rows;
  }

  return toPlain_(rows);
}

function readSheetRows_(name) {
  var sheet = getSpreadsheet_().getSheetByName(name);

  if (!sheet || sheet.getLastRow() < 2) {
    return [];
  }

  var values = sheet.getRange(1, 1, sheet.getLastRow(), SHEETS[name].length).getValues();
  var headers = values.shift();

  return values.filter(function(row) {
    return row[0] !== '';
  }).map(function(row) {
    var obj = {};

    headers.forEach(function(key, i) {
      var v = row[i];

      if (v instanceof Date) {
        v = Utilities.formatDate(v, 'Asia/Taipei', DATE_COLUMNS.indexOf(key) >= 0 ? 'yyyy-MM-dd' :
          'yyyy-MM-dd\'T\'HH:mm:ssXXX');
      }

      obj[key] = v == null ? '' : v;
    });

    return obj;
  });
}

function scoped_(name, ctx) {
  return readAll_(name).filter(function(row) {
    return row.householdId === ctx.householdId;
  });
}

function idKey_(name) {
  return SHEETS[name][0];
}

function findById_(name, id, ctx) {
  var row = scoped_(name, ctx).filter(function(r) {
    return r[idKey_(name)] === id;
  })[0];

  if (!row) {
    throw new AppError_('NOT_FOUND', '找不到這筆資料');
  }

  return row;
}

function rawWrite_(name, object) {
  invalidateRows_(name);
  try {
    var sheet = getSpreadsheet_().getSheetByName(name);
    var headers = SHEETS[name];
    var id = object[headers[0]];
    var values = sheet.getDataRange().getValues();
    var at = -1;

    for (var i = 1; i < values.length; i++) {
      if (values[i][0] === id) {
        at = i + 1;
        break;
      }
    }

    var data = headers.map(function(k) {
      return object[k] == null ? '' : object[k];
    });

    if (at > 0) {
      sheet.getRange(at, 1, 1, headers.length).setValues([data]);
    } else {
      sheet.appendRow(data);
    }
  } finally {
    invalidateRows_(name);
  }
}

function rawRemove_(name, id) {
  invalidateRows_(name);
  try {
    var sheet = getSpreadsheet_().getSheetByName(name);
    var values = sheet.getDataRange().getValues();

    for (var i = 1; i < values.length; i++) {
      if (values[i][0] === id) {
        sheet.getRange(i + 1, 1, 1, SHEETS[name].length).setValues([SHEETS[name].map(function() {
          return '';
        })]);

        return;
      }
    }
  } finally {
    invalidateRows_(name);
  }
}

function insertRow_(name, data, ctx) {
  var row = Object.assign({}, data, {
    householdId: ctx.householdId,
    createdAt: isoNow_(),
    updatedAt: isoNow_(),
    version: 1,
    updatedBy: ctx.member.memberId
  });

  if (name === 'StockMovements') {
    delete row.version;
    delete row.updatedAt;
    delete row.updatedBy;
  }

  ctx.changes.push({
    sheet: name,
    before: null,
    after: row
  });

  return row;
}

function updateRow_(name, before, patch, ctx) {
  var row = Object.assign({}, before, patch, {
    version: Number(before.version) + 1,
    updatedAt: isoNow_(),
    updatedBy: ctx.member.memberId
  });

  ctx.changes.push({
    sheet: name,
    before: before,
    after: row
  });

  return row;
}

function expectVersion_(req, row, type) {
  if (req.expectedVersion == null || !Number.isInteger(req.expectedVersion)) {
    validation_('expectedVersion', '請先重新載入資料再操作');
  }

  if (req.expectedVersion !== Number(row.version)) {
    throw new AppError_('CONFLICT', '資料已更新，請重新載入後再試', {
      entityType: type,
      entityId: row[idKey_(type)],
      currentVersion: row.version,
      current: toPlain_(row)
    });
  }
}

function selectedSetting_(settings, key) {
  return settings[key];
}

function requireOption_(settings, key, id, field) {
  if (!Array.isArray(settings[key]) || !settings[key].some(function(x) {
    return x.id === id;
  })) {
    validation_(field || key, '請選擇有效的' + (key === 'categories' ? '分類' : '位置'));
  }

  return id;
}
