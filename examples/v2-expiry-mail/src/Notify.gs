// 在編輯器手動執行一次並授權，再設定每天早上 8–9 點的時間觸發條件。
// 公開入口供編輯器與觸發條件選取；仍會核對執行者必須是試算表擁有者。
function sendExpiryReminder() {
  var lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);
  } catch (error) {
    throw new Error('另一個效期寄信作業正在執行，請稍後再試');
  }

  beginRequest_(true);

  try {
    var ctx = expiryMailOwner_();
    var today = todayTaipei_();
    var props = PropertiesService.getScriptProperties();

    if (props.getProperty('EXPIRY_MAIL_LAST_SENT_DATE') === today) {
      console.log('今天已寄過效期提醒，不再重寄');
      return { sent: false, reason: 'ALREADY_SENT' };
    }

    var mail = buildExpiryMail_(ctx, today);

    if (!mail.count) {
      console.log('目前沒有即期或已過期的庫存，沒有寄信');
      return { sent: false, reason: 'NOTHING_TO_SEND' };
    }

    if (MailApp.getRemainingDailyQuota() < 1) {
      throw new Error('今天的寄信額度已用完，尚未寄出效期提醒');
    }

    MailApp.sendEmail({ to: ctx.ownerEmail, subject: mail.subject, body: mail.body });

    try {
      props.setProperty('EXPIRY_MAIL_LAST_SENT_DATE', today);
    } catch (error) {
      throw new Error('信件已送交寄信服務，但寄送日期記錄失敗；請先確認信箱，勿直接重試。原因：' + error.message);
    }

    console.log('已送交寄信服務：即期 ' + mail.expiring + ' 批、已過期 ' + mail.expired + ' 批');
    return { sent: true, date: today, count: mail.count, expiring: mail.expiring, expired: mail.expired };
  } catch (error) {
    console.error('效期寄信未完整完成：' + error.message);
    throw error;
  } finally {
    requestRows_ = null;
    freshSettings_ = false;
    lock.releaseLock();
  }
}

// 排程沒有坐在網頁前的使用者，改用建立觸發條件者的帳號核對擁有者。
function expiryMailOwner_() {
  var email = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  var owner = getSpreadsheet_().getOwner();
  var ownerEmail = owner ? String(owner.getEmail() || '').trim().toLowerCase() : '';

  if (!ownerEmail || email !== ownerEmail) {
    throw new Error('只有試算表擁有者能執行效期寄信，請用擁有者帳號操作');
  }

  var row = readAll_('Settings').filter(function(s) {
    return s.key === 'householdId';
  })[0];

  if (!row) {
    throw new Error('請先完成試算表初始化，再執行效期寄信');
  }

  var householdId = JSON.parse(row.valueJson);
  var member = readAll_('Members').filter(function(m) {
    return String(m.principalRef).trim().toLowerCase() === ownerEmail &&
      m.householdId === householdId && m.status === 'active';
  })[0];

  if (!member) {
    throw new Error('試算表擁有者不在啟用的家庭成員名單，請先檢查成員設定');
  }

  return { member: member, householdId: householdId, ownerEmail: ownerEmail };
}

// 沿用首頁的效期判斷，保留批次；不包含低庫存、購物和待辦。
function buildExpiryMail_(ctx, today) {
  var items = home_(ctx, {}).items;
  var groups = [
    ['已過期', items.filter(function(i) {
      return i.kind === 'batch' && i.statusCode === 'expired';
    })],
    ['即期', items.filter(function(i) {
      return i.kind === 'batch' && i.statusCode === 'expiring';
    })]
  ];
  var householdName = settings_(ctx).householdName;
  var lines = [householdName + '｜' + today + ' 效期提醒', ''];

  groups.forEach(function(group) {
    if (!group[1].length) {
      return;
    }

    lines.push('【' + group[0] + '】');
    group[1].forEach(function(i) {
      lines.push('・' + i.title + '（到期 ' + i.dueDate + '）');
    });
    lines.push('');
  });

  lines.push('同一物品有不同批次時會分列；今天到期仍列為即期。');
  lines.push('尚未處理的物品，隔天仍會提醒。');
  lines.push('要停止寄信：到 Apps Script 的「觸發條件」，移除這個效期寄信排程。');

  return {
    count: groups[0][1].length + groups[1][1].length,
    expired: groups[0][1].length,
    expiring: groups[1][1].length,
    subject: '【' + householdName + '】效期提醒：已過期 ' + groups[0][1].length + '、即期 ' + groups[1][1].length,
    body: lines.join('\n')
  };
}
