// 管理家庭成員，並保護最後一位有效管理者。

function getAppUrls(req) {
  return runRead_('getAppUrls', req, getAppUrls_);
}

function getAppUrls_(ctx, p) {
  var url = ScriptApp.getService().getUrl();
  if (!url) {
    throw new AppError_('UPSTREAM_UNAVAILABLE', '尚未取得網頁應用程式網址，請先完成部署');
  }
  var app = url.split(/[?#]/)[0];
  return {app: app, admin: app + '?page=admin'};
}

function adminListMembers(req) {
  return runRead_('adminListMembers', req, adminListMembers_);
}

function adminUpdateMember(req) {
  return runWrite_('adminUpdateMember', req, adminUpdateMember_);
}

function adminSyncSharing(req) {
  return runWrite_('adminSyncSharing', req, adminSyncSharing_);
}

function adminListMembers_(ctx, p) {
  var sharing = spreadsheetSharing_();
  return scoped_('Members', ctx).map(function(m) {
    return Object.assign({}, m, {shared: !!sharing.editors[m.principalRef.trim().toLowerCase()]});
  });
}

function adminSyncSharing_(ctx, p) {
  var sharing = spreadsheetSharing_();
  var active = {};
  var added = [];
  scoped_('Members', ctx).filter(function(m) {
    return m.status === 'active';
  }).forEach(function(m) {
    var email = m.principalRef.trim().toLowerCase();
    active[email] = true;
    if (planSharing_(ctx, sharing, email, true, '共用同步未完成')) {
      added.push(email);
    }
  });
  return {
    added: added,
    nonMemberEditors: Object.keys(sharing.editors).filter(function(email) {
      return email !== sharing.owner && !active[email];
    }).sort()
  };
}

function adminUpdateMember_(ctx, p) {
  var row = p.memberId ? findById_('Members', p.memberId, ctx) : null;

  if (row) {
    expectVersion_(ctx.req, row, 'Members');
  }

  var principalRef = requiredText_(p.principalRef, 'principalRef', 'Google 帳號').toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(principalRef)) {
    validation_('principalRef', '請填寫有效的電子信箱');
  }

  var members = scoped_('Members', ctx);

  if (members.some(function(m) {
    return m.principalRef.toLowerCase() === principalRef && (!row || m.memberId !== row.memberId);
  })) {
    validation_('principalRef', '此帳號已加入家庭');
  }

  var patch = {
    principalRef: principalRef,
    displayName: requiredText_(p.displayName, 'displayName', '顯示名稱'),
    role: enum_(p.role, ['admin', 'member'], 'role'),
    status: enum_(p.status, ['active', 'disabled'], 'status')
  };

  if (row && row.role === 'admin' && row.status === 'active' && (patch.role !== 'admin' ||
    patch.status !== 'active') && members.filter(function(m) {
    return m.role === 'admin' && m.status === 'active';
  }).length <= 1) {
    validation_('role', '不能停用或降級最後一位管理者', {
      reason: 'LAST_ADMIN'
    });
  }

  var sharing = spreadsheetSharing_();
  var failure = row ? '成員未更新' : '成員未新增';
  if (patch.status === 'active') {
    planSharing_(ctx, sharing, principalRef, true, failure);
  }
  if (row && (patch.status !== 'active' || row.principalRef.toLowerCase() !== principalRef)) {
    planSharing_(ctx, sharing, row.principalRef.trim().toLowerCase(), false, failure);
  }

  var member = row ? updateRow_('Members', row, patch, ctx) : insertRow_('Members', Object.assign({
    memberId: newId_('member')
  }, patch), ctx);
  return Object.assign({}, member, {shared: !!sharing.editors[principalRef]});
}
