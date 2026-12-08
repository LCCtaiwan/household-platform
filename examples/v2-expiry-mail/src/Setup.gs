// 建立所需工作表、預設設定與第一位管理者。

function setupSpreadsheet(req) {
  var lock;
  beginRequest_(true);

  try {
    var email = currentEmail_();

    if (!email) {
      throw new AppError_('UNAUTHENTICATED', '請先登入 Google 帳號');
    }

    lock = LockService.getScriptLock();

    try {
      lock.waitLock(10000);
    } catch (e) {
      throw new AppError_('RATE_LIMITED', '目前操作人數較多，請稍後再試');
    }

    var spreadsheet = getSpreadsheet_();

    var existing = readAll_('Members').filter(function(m) {
      return m.role === 'admin' && m.status === 'active';
    });

    if (existing.length) {
      requireMember_('admin', req);
    }

    Object.keys(SHEETS).forEach(function(name) {
      var sheet = spreadsheet.getSheetByName(name);

      if (!sheet) {
        sheet = spreadsheet.insertSheet(name);
      }

      if (!sheet.getLastRow()) {
        sheet.appendRow(SHEETS[name]);
      }

      var actual = sheet.getRange(1, 1, 1, SHEETS[name].length).getValues()[0];

      if (actual.join('|') !== SHEETS[name].join('|')) {
        throw new AppError_('VALIDATION_ERROR', '資料表欄位不符，請管理者確認', {
          fields: {
            schema: '請核對資料表欄位'
          }
        });
      }

      sheet.setFrozenRows(1);

      SHEETS[name].forEach(function(key, i) {
        if (/Id$|Ref$|^barcode$|^key$/.test(key) || DATE_COLUMNS.indexOf(key) >= 0) {
          sheet.getRange(2, i + 1, Math.max(1, sheet.getMaxRows() - 1), 1).setNumberFormat('@');
        }
      });
    });

    var settings = readAll_('Settings');

    var householdRow = settings.filter(function(s) {
      return s.key === 'householdId';
    })[0];

    var householdId = householdRow ? JSON.parse(householdRow.valueJson) : newId_('home');

    var defaults = {
      householdId: householdId,
      householdName: '我的家',

      categories: [{
        id: 'food',
        name: '食品',
        ruleCategory: 'food'
      }, {
        id: 'daily',
        name: '日用品',
        ruleCategory: 'daily'
      }, {
        id: 'medicine',
        name: '藥品',
        ruleCategory: 'medicine'
      }, {
        id: 'other',
        name: '其他',
        ruleCategory: 'other'
      }],

      locations: [{
        id: 'fridge',
        name: '冰箱'
      }, {
        id: 'freezer',
        name: '冷凍庫'
      }, {
        id: 'storage',
        name: '儲藏櫃'
      }, {
        id: 'bathroom',
        name: '浴室'
      }, {
        id: 'kitchen',
        name: '廚房'
      }],

      rules: {},

      sources: {
        barcode: true,
        photo: true
      },

      photoMaxBytes: 6291456
    };

    Object.keys(defaults).forEach(function(key) {
      if (!settings.some(function(s) {
        return s.key === key;
      })) {
        rawWrite_('Settings', {
          key: key,
          valueJson: JSON.stringify(defaults[key]),
          updatedBy: email,
          householdId: householdId,
          updatedAt: isoNow_(),
          version: 1
        });
      }
    });

    if (!existing.length) {
      rawWrite_('Members', {
        memberId: newId_('member'),
        principalRef: email,
        displayName: email.split('@')[0],
        role: 'admin',
        status: 'active',
        householdId: householdId,
        createdAt: isoNow_(),
        updatedAt: isoNow_(),
        version: 1,
        updatedBy: email
      });
    }

    return ok_({
      householdId: householdId
    }, null, null, false);
  } catch (error) {
    var failed = fail_(error, null);
    // 在編輯器直接執行時，只回傳結果會顯示「執行完畢」，學員會以為成功；失敗要丟錯才會出現紅字。
    throw new Error(failed.error.message + '（' + failed.error.code + '）');
  } finally {
    requestRows_ = null;
    if (lock && lock.hasLock()) {
      lock.releaseLock();
    }
  }
}
