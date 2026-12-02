// 查詢家庭操作紀錄，供成員與管理者核對。

function startAudit_(fnName, req, ctx) {
  var row = {
    operationId: newId_('op'),
    requestId: req.requestId,
    actorId: ctx.member.memberId,
    fnName: fnName,
    entityType: '',
    entityId: '',
    action: fnName,
    beforeJson: '',
    afterJson: '',
    resultJson: '',
    status: 'pending',
    errorCode: '',
    time: isoNow_(),
    householdId: ctx.householdId,
    createdAt: isoNow_(),
    updatedAt: isoNow_(),
    version: 1,
    updatedBy: ctx.member.memberId
  };

  rawWrite_('AuditLog', row);
  return row;
}

function listAudit(req) {
  return runRead_('listAudit', req, listAudit_);
}

function listAudit_(ctx, p) {
  var limit = p.limit == null ? 50 : Number(p.limit);

  if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
    validation_('limit', '筆數須為 1 到 200');
  }

  return scoped_('AuditLog', ctx).filter(function(a) {
    return (!p.status || a.status === p.status) && (ctx.member.role === 'admin' ||
      a.actorId === ctx.member.memberId);
  }).slice().reverse().slice(0, limit).map(function(a) {
    var row = Object.assign({}, a);

    if (ctx.member.role !== 'admin') {
      delete row.beforeJson;
      delete row.afterJson;
      delete row.resultJson;
    }

    return row;
  });
}
