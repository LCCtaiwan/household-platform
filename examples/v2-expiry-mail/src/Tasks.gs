// 管理家庭待辦、認領、完成與週期安排。

function listTasks(req) {
  return runRead_('listTasks', req, listTasks_);
}

function createTask(req) {
  return runWrite_('createTask', req, createTask_);
}

function claimTask(req) {
  return runWrite_('claimTask', req, claimTask_);
}

function completeTask(req) {
  return runWrite_('completeTask', req, completeTask_);
}

function rescheduleTask(req) {
  return runWrite_('rescheduleTask', req, rescheduleTask_);
}

function cancelTask(req) {
  return runWrite_('cancelTask', req, cancelTask_);
}

function reopenTask(req) {
  return runWrite_('reopenTask', req, reopenTask_);
}

function activeTask_(row) {
  return row.status === 'open' || row.status === 'in_progress';
}

function listTasks_(ctx, p) {
  return scoped_('Tasks', ctx).filter(function(r) {
    return p.filter === 'done' ? r.status === 'done' : p.filter === 'mine' ?
      r.assigneeId === ctx.member.memberId && activeTask_(r) : true;
  }).sort(function(a, b) {
    return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
  });
}

function assignee_(id, ctx) {
  if (!id) {
    return '';
  }

  var m = findById_('Members', id, ctx);

  if (m.status !== 'active') {
    validation_('assigneeId', '請選擇有效成員');
  }

  return m.memberId;
}

function recurrence_(value) {
  if (value === '' || value == null) {
    return '';
  }

  if (typeof value !== 'object' || Array.isArray(value)) {
    validation_('recurrenceRule', '請填寫有效週期規則');
  }

  enum_(value.frequency, ['daily', 'weekly', 'monthly'], 'recurrenceRule');

  if (!Number.isInteger(value.interval) || value.interval < 1 || value.interval > 120) {
    validation_('recurrenceRule', '週期間隔須為 1 到 120 的整數');
  }

  return JSON.stringify({
    frequency: value.frequency,
    interval: value.interval
  });
}

function createTask_(ctx, p) {
  var type = enum_(p.taskType, ['chore', 'maintenance'], 'taskType');

  // A maintenance task must refer to a real asset and cannot duplicate its open task.
  if (type === 'maintenance') {
    var asset = findById_('Assets', p.assetId || p.sourceId, ctx);
    expectVersion_(ctx.req, asset, 'Assets');

    if (scoped_('Tasks', ctx).some(function(t) {
      return t.sourceId === asset.assetId && t.taskType === 'maintenance' && activeTask_(t);
    })) {
      validation_('taskType', '此設備已有保養待辦');
    }

    var maintenanceDate = parseDateStrict_(p.dueDate, 'dueDate', false);

    if (!asset.intervalMonths) {
      validation_('taskType', '請先為設備設定保養月數');
    }

    updateRow_('Assets', asset, {
      nextMaintenanceDate: maintenanceDate
    }, ctx);

    return insertRow_('Tasks', {
      taskId: newId_('task'),
      title: requiredText_(p.title, 'title', '待辦名稱'),
      taskType: 'maintenance',
      sourceId: asset.assetId,
      dueDate: maintenanceDate,
      assigneeId: assignee_(p.assigneeId, ctx),
      status: p.assigneeId ? 'in_progress' : 'open',
      recurrenceRule: ''
    }, ctx);
  }

  return insertRow_('Tasks', {
    taskId: newId_('task'),
    title: requiredText_(p.title, 'title', '待辦名稱'),
    taskType: type,
    sourceId: '',
    dueDate: parseDateStrict_(p.dueDate, 'dueDate', false),
    assigneeId: assignee_(p.assigneeId, ctx),
    status: p.assigneeId ? 'in_progress' : 'open',
    recurrenceRule: recurrence_(p.recurrenceRule)
  }, ctx);
}

function taskConflict_(row, message) {
  throw new AppError_('CONFLICT', message, {
    entityType: 'Tasks',
    entityId: row.taskId,
    currentVersion: row.version,
    current: toPlain_(row)
  });
}

function claimTask_(ctx, p) {
  var row = findById_('Tasks', p.taskId, ctx);

  if (row.assigneeId && row.assigneeId !== ctx.member.memberId) {
    taskConflict_(row, '已由 ' + claimedName_(row.assigneeId, ctx) + ' 認領');
  }

  expectVersion_(ctx.req, row, 'Tasks');

  if (row.status !== 'open') {
    taskConflict_(row, '這筆待辦目前無法認領');
  }

  return updateRow_('Tasks', row, {
    status: 'in_progress',
    assigneeId: ctx.member.memberId
  }, ctx);
}

function completeTask_(ctx, p) {
  var row = findById_('Tasks', p.taskId, ctx);
  expectVersion_(ctx.req, row, 'Tasks');

  if (!activeTask_(row)) {
    taskConflict_(row, '這筆待辦已結束');
  }

  if (row.taskType === 'maintenance') {
    return maintenanceComplete_(ctx, {
      assetId: row.sourceId,
      taskId: row.taskId,
      completedDate: p.completedDate,
      note: p.note
    }, true);
  }

  var updated = updateRow_('Tasks', row, {
    status: 'done',
    assigneeId: row.assigneeId || ctx.member.memberId
  }, ctx);

  if (row.recurrenceRule) {
    var rule = JSON.parse(row.recurrenceRule);
    var next = rule.frequency === 'monthly' ? addMonthsClamp_(todayTaipei_(), rule.interval) :
      addDays_(todayTaipei_(), rule.interval * (rule.frequency === 'weekly' ? 7 : 1));

    insertRow_('Tasks', {
      taskId: newId_('task'),
      title: row.title,
      taskType: 'chore',
      sourceId: row.taskId,
      dueDate: next,
      assigneeId: row.assigneeId,
      status: row.assigneeId ? 'in_progress' : 'open',
      recurrenceRule: row.recurrenceRule
    }, ctx);
  }

  return updated;
}

function rescheduleTask_(ctx, p) {
  var row = findById_('Tasks', p.taskId, ctx);
  expectVersion_(ctx.req, row, 'Tasks');

  if (!activeTask_(row)) {
    taskConflict_(row, '請先重新開啟待辦再改期');
  }

  var date = parseDateStrict_(p.newDueDate, 'newDueDate', false);

  if (row.taskType === 'maintenance' && row.sourceId) {
    var asset = findById_('Assets', row.sourceId, ctx);

    updateRow_('Assets', asset, {
      nextMaintenanceDate: date
    }, ctx);
  }

  return updateRow_('Tasks', row, {
    dueDate: date
  }, ctx);
}

function cancelTask_(ctx, p) {
  var row = findById_('Tasks', p.taskId, ctx);
  expectVersion_(ctx.req, row, 'Tasks');

  if (!activeTask_(row)) {
    taskConflict_(row, '這筆待辦已結束');
  }

  return updateRow_('Tasks', row, {
    status: 'cancelled'
  }, ctx);
}

function reopenTask_(ctx, p) {
  var row = findById_('Tasks', p.taskId, ctx);
  expectVersion_(ctx.req, row, 'Tasks');

  if (activeTask_(row)) {
    taskConflict_(row, '這筆待辦尚未結束');
  }

  if (row.taskType === 'maintenance') {
    if (scoped_('Tasks', ctx).some(function(t) {
      return t.sourceId === row.sourceId && activeTask_(t);
    })) {
      taskConflict_(row, '已有下一筆保養待辦，無法重複開啟');
    }

    var asset = findById_('Assets', row.sourceId, ctx);

    updateRow_('Assets', asset, {
      nextMaintenanceDate: row.dueDate
    }, ctx);
  }

  return updateRow_('Tasks', row, {
    status: row.assigneeId ? 'in_progress' : 'open'
  }, ctx);
}
