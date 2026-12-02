// 集中管理即期、低庫存、首頁排序與待辦提醒規則。
// 學員可調整下方天數與首頁排序；請保留欄位名稱、狀態代碼與函式名稱。
// Settings 工作表的 rules 列會優先覆寫即期與待辦天數，未填的項目沿用預設值。
// 低庫存判斷請看 isLowStock_；此判斷與首頁排序不由 Settings 覆寫。

var DEFAULT_RULES = {
  // 即期天數：距到期日幾天內提醒；包含今天與剛好到達提醒天數的那一天。
  expiryWarningDays: {
    food: 7, // 食品
    medicine: 30, // 藥品
    daily: 30, // 日用品
    other: 14 // 其他或未知分類
  },

  // 待辦提醒天數：今天起算，三天內（含第三天）列為近期待辦；逾期另行標示。
  taskWindowDays: 3,

  // 低庫存判斷：可用量低於物品下限才提醒；等於下限不提醒，空白下限不判斷。
  // 首頁排序：越前面越優先；可移動順序，請保留所有代碼。
  homePriority: [
    'expired_food', // 已過期食品
    'expiring', // 即期物品
    'overdue_task', // 已逾期待辦
    'lowstock', // 低庫存物品
    'shopping', // 待購物品
    'due_task', // 近期待辦
    'other' // 其他項目
  ]
};

var HOME_PRIORITY = DEFAULT_RULES.homePriority;

// Settings 只覆寫有填的子項；未填或為 null 的待辦天數使用預設值。
function getEffectiveRules_(settings) {
  var custom = settings && settings.rules || {};

  return {
    expiryWarningDays: Object.assign(
      {},
      DEFAULT_RULES.expiryWarningDays,
      custom.expiryWarningDays || {}
    ),
    taskWindowDays: custom.taskWindowDays == null
      ? DEFAULT_RULES.taskWindowDays
      : custom.taskWindowDays
  };
}

// 只接受既有規則名稱；提醒天數須為整數，含 0 與 3650 這兩個邊界。
function validateRules_(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    validation_('value', '規則須為有效的物件');
  }

  Object.keys(value).forEach(function(k) {
    if (['expiryWarningDays', 'taskWindowDays'].indexOf(k) < 0) {
      validation_('value', '規則名稱無效');
    }
  });

  var rules = getEffectiveRules_({
    rules: value
  });

  Object.keys(rules.expiryWarningDays).forEach(function(k) {
    var n = rules.expiryWarningDays[k];

    if (['food', 'medicine', 'daily', 'other'].indexOf(k) < 0 || !Number.isInteger(n) || n < 0 ||
      n > 3650) {
      validation_('value', '提醒天數須為 0 到 3650 的整數');
    }
  });

  if (!Number.isInteger(rules.taskWindowDays) || rules.taskWindowDays < 0 ||
    rules.taskWindowDays > 3650) {
    validation_('value', '待辦提醒天數須為 0 到 3650 的整數');
  }
}

// 今天到期仍算即期，昨天起算過期；空白回傳未填，未知分類使用 other。
function classifyExpiry_(expiryDate, ruleCategory, today, rules) {
  if (!expiryDate) {
    return 'unknown';
  }

  var days = daysBetween_(today, expiryDate);

  if (days < 0) {
    return 'expired';
  }

  var category = ['food', 'medicine', 'daily', 'other'].indexOf(ruleCategory) >= 0
    ? ruleCategory
    : 'other';
  return days <= rules.expiryWarningDays[category] ? 'expiring' : 'ok';
}

// 可用量等於下限不提醒；下限空白、null 或未提供時回傳 null，表示不判斷。
function isLowStock_(availableQty, minQuantity) {
  return minQuantity === '' || minQuantity == null ? null : availableQty < Number(minQuantity);
}

// 只加總正數庫存；過期只算實體量，今天到期或未填效期仍算可用量。
function quantities_(batches, today) {
  return batches.reduce(function(a, b) {
    var q = Number(b.quantity);

    if (q > 0) {
      a.physicalQty += q;

      if (!b.expiryDate || daysBetween_(today, b.expiryDate) >= 0) {
        a.availableQty += q;
      }
    }

    return a;
  }, {
    physicalQty: 0,
    availableQty: 0
  });
}

// 效期越早越前面，空白排最後；同日依批次代碼排序，讓結果固定。
function expirySort_(a, b) {
  return (a.expiryDate || '9999-99-99').localeCompare(b.expiryDate || '9999-99-99') ||
    String(a.batchId).localeCompare(String(b.batchId));
}

// 未知優先項排最後；同優先項的購物先排未認領，再比日期、標題與代碼。
function homeSortKey_(item) {
  var rank = HOME_PRIORITY.indexOf(item.priority || 'other');

  if (rank < 0) {
    rank = HOME_PRIORITY.length;
  }

  return [
    rank,
    item.kind === 'shopping' ? item.assignee ? 1 : 0 : 0,
    item.dueDate || '9999-99-99',
    item.title || '',
    item.refId || ''
  ];
}

// 依排序鍵逐項比較；全部相同時回傳 0，不另加排序條件。
function homeCompare_(a, b) {
  var ak = homeSortKey_(a);
  var bk = homeSortKey_(b);

  for (var i = 0; i < ak.length; i++) {
    if (ak[i] < bk[i]) {
      return -1;
    }

    if (ak[i] > bk[i]) {
      return 1;
    }
  }

  return 0;
}
