// 確認 Google 帳號、家庭成員身分與操作權限。

function currentEmail_() {
  return String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
}

function requireMember_(minRole, req) {
  var email = currentEmail_();

  if (!email) {
    throw new AppError_('UNAUTHENTICATED', '無法確認你的 Google 帳號，請重新登入');
  }

  if (!getSpreadsheet_().getSheetByName('Settings')) {
    throw new AppError_('NOT_FOUND', '請先執行初始化設定', {
      reason: 'SETUP_REQUIRED'
    });
  }

  var setting = readAll_('Settings').filter(function(s) {
    return s.key === 'householdId';
  })[0];

  if (!setting) {
    throw new AppError_('NOT_FOUND', '請先執行初始化設定', {
      reason: 'SETUP_REQUIRED'
    });
  }

  var householdId = JSON.parse(setting.valueJson);

  var member = readAll_('Members').filter(function(m) {
    return String(m.principalRef).trim().toLowerCase() === email && m.householdId === householdId &&
      m.status === 'active';
  })[0];

  var actualRole = member && member.role;
  if (member && actualRole === 'admin' && req && req.viewAs === 'member') {
    member = Object.assign({}, member, {role: 'member'});
  }

  if (!member || minRole === 'admin' && member.role !== 'admin') {
    throw new AppError_('FORBIDDEN', '你沒有這項操作的權限');
  }

  return {
    member: member,
    actualRole: actualRole,
    householdId: householdId
  };
}
