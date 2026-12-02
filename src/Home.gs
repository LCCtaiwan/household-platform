// 整理今日首頁的效期、購物、低庫存與待辦提醒。

function getHome(req) {
  return runRead_('getHome', req, home_);
}

function home_(ctx, p) {
  var s = settings_(ctx);
  var rules = getEffectiveRules_(s);
  var today = todayTaipei_();
  var items = [];
  var tasks = scoped_('Tasks', ctx);
  var shopping = scoped_('ShoppingItems', ctx);

  listProducts_(ctx, {}).forEach(function(product) {
    var category = s.categories.filter(function(c) {
      return c.id === product.category;
    })[0];

    product.batches.forEach(function(b) {
      if (b.quantity <= 0 || ['expired', 'expiring'].indexOf(b.expiryStatus) < 0) {
        return;
      }

      items.push({
        kind: 'batch',
        refId: b.batchId,
        productId: product.productId,
        title: product.name,
        statusCode: b.expiryStatus,
        statusText: b.expiryStatus === 'expired' ? '已過期' : '即期',
        priority: b.expiryStatus === 'expired' && category && category.ruleCategory === 'food' ?
          'expired_food' : b.expiryStatus === 'expiring' ? 'expiring' : 'other',
        dueDate: b.expiryDate,
        assignee: '',
        version: b.version,
        action: '查看批次'
      });
    });

    if (product.lowStock) {
      items.push({
        kind: 'lowstock',
        refId: product.productId,
        title: product.name,
        statusCode: 'lowstock',
        statusText: '低庫存',
        priority: 'lowstock',
        dueDate: '',
        assignee: '',
        version: product.version,
        unit: product.unit,
        action: '加入購物'
      });
    }
  });

  shopping.filter(function(r) {
    return r.status === 'open' || r.status === 'claimed';
  }).forEach(function(r) {
    items.push({
      kind: 'shopping',
      refId: r.shoppingId,
      title: r.requestedName,
      statusCode: r.status,
      statusText: r.status === 'open' ? '未認領' : '購買中',
      priority: 'shopping',
      dueDate: '',
      assignee: r.assigneeId,
      version: r.version,
      action: r.status === 'open' ? '認領' : '確認買回'
    });
  });

  tasks.filter(function(r) {
    return r.status === 'open' || r.status === 'in_progress';
  }).forEach(function(r) {
    var days = r.dueDate ? daysBetween_(today, r.dueDate) : null;

    items.push({
      kind: 'task',
      refId: r.taskId,
      title: r.title,
      statusCode: days !== null && days < 0 ? 'overdue' : r.status,
      statusText: days !== null && days < 0 ? '已逾期' : r.status === 'open' ? '待處理' : '處理中',
      priority: days !== null && days < 0 ? 'overdue_task' : days !== null &&
        days <= rules.taskWindowDays ? 'due_task' : 'other',
      dueDate: r.dueDate,
      assignee: r.assigneeId,
      version: r.version,
      action: r.assigneeId ? '完成' : '認領'
    });
  });

  if (p.scope === 'mine') {
    items = items.filter(function(i) {
      return i.assignee === ctx.member.memberId;
    });
  }

  items.sort(homeCompare_);

  return {
    summary: {
      toBuy: items.filter(function(i) {
        return i.kind === 'shopping';
      }).length,

      expiring: items.filter(function(i) {
        return i.kind === 'batch' && i.statusCode === 'expiring';
      }).length,

      expired: items.filter(function(i) {
        return i.kind === 'batch' && i.statusCode === 'expired';
      }).length,

      tasksDue: items.filter(function(i) {
        return i.priority === 'overdue_task' || i.priority === 'due_task';
      }).length
    },

    items: items,

    progress: scoped_('Members', ctx).filter(function(m) {
      return m.status === 'active';
    }).map(function(m) {
      return {
        memberId: m.memberId,
        displayName: m.displayName,

        done: tasks.filter(function(t) {
          return t.assigneeId === m.memberId && t.status === 'done';
        }).length,

        active: tasks.filter(function(t) {
          return t.assigneeId === m.memberId && (t.status === 'open' || t.status === 'in_progress');
        }).length
      };
    })
  };
}
