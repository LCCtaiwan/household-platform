// 將共用異動納入 AuditLog 計畫，先共用再寫成員；失敗由 Ops 補償。

function spreadsheetSharing_() {
  try {
    var ss = getSpreadsheet_();
    var owner = ss.getOwner();
    var ownerEmail = owner ? owner.getEmail().trim().toLowerCase() : '';
    if (owner && !ownerEmail) {
      throw Error('無法確認試算表擁有者');
    }
    var editors = {};
    ss.getEditors().forEach(function(user) {
      editors[user.getEmail().trim().toLowerCase()] = true;
    });
    if (ownerEmail) {
      editors[ownerEmail] = true;
    }
    return {owner: ownerEmail, editors: editors};
  } catch (error) {
    throw new AppError_('SHARING_FAILED', '無法讀取試算表共用狀態：' + error.message + '。未變更成員或共用。');
  }
}

function protectedSharingEmail_(sharing, email) {
  return email === sharing.owner || email === currentEmail_() ||
    email === String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
}

function planSharing_(ctx, sharing, email, shared, failure) {
  if (!!sharing.editors[email] === shared || !shared && protectedSharingEmail_(sharing, email)) {
    return false;
  }
  // addEditor 會把既有檢視者升級；補償時須恢復原本的檢視權。
  var viewer = false;
  if (shared) {
    try {
      if (!sharing.viewers) {
        sharing.viewers = getSpreadsheet_().getViewers().map(function(user) {
          return user.getEmail().trim().toLowerCase();
        });
      }
      viewer = sharing.viewers.indexOf(email) >= 0;
    } catch (error) {
      throw sharingError_(email, shared, error, failure);
    }
  }
  ctx.changes.push({sharing: shared ? 'added' : 'removed', email: email,
    before: !shared, after: shared, beforeViewer: viewer, failure: failure});
  if (shared) {
    sharing.editors[email] = true;
  } else {
    delete sharing.editors[email];
  }
  return true;
}

function sharingError_(email, shared, error, failure) {
  return new AppError_('SHARING_FAILED', (shared ? '無法共用試算表給 ' : '無法移除試算表共用給 ') +
    email + '：' + error.message + '。' + failure + '。');
}

function applySharing_(change, reverse) {
  var shared = reverse ? change.before : change.after;
  try {
    var ss = getSpreadsheet_();
    if (shared) {
      ss.addEditor(change.email);
    } else {
      // 也保護補償與過期 pending 紀錄：擁有者可能已經換人。
      if (protectedSharingEmail_(spreadsheetSharing_(), change.email)) {
        throw Error('擁有者或執行者本人的共用權限必須保留');
      }
      ss.removeEditor(change.email);
      if (reverse && change.beforeViewer) {
        ss.addViewer(change.email);
      }
    }
  } catch (error) {
    throw sharingError_(change.email, shared, error, reverse ? '請管理員核對共用狀態' : change.failure);
  }
}
