const {test} = require('node:test');
const assert = require('node:assert/strict');
const {setup, intake, request, addMember} = require('./helpers/fixtures');
const {createClientEnv, flush} = require('./helpers/client-env');

const preview = req => ({...req, viewAs: 'member'});
async function client(options = {}) {
  const gas = setup();
  intake(gas);
  const e = createClientEnv(gas, options);
  await e.app.start();
  await flush();
  return {...e, gas};
}
async function enter(e) {
  await e.button('切換成家人視角').fire('click');
  await flush();
}

test('admin preview rejects every admin API, seed and initialized setup, including committed replay', () => {
  const e = setup();
  const req = request({key: 'householdName', value: '新家'}, 1);
  assert.equal(e.call('adminUpdateSettings', req).ok, true);
  assert.equal(e.call('adminUpdateSettings', preview(req)).error.code, 'FORBIDDEN');
  for (const [fn, rule] of Object.entries(e.context.API_REGISTRY)) {
    if (rule.role === 'admin') assert.equal(e.call(fn, preview(request())).error.code, 'FORBIDDEN', fn);
  }
  for (const fn of ['seedDemoData', 'setupSpreadsheet']) {
    assert.equal(e.call(fn, preview(request())).error.code, 'FORBIDDEN', fn);
  }
});

test('preview bootstrap reports effective and actual roles without changing stored or cached member', () => {
  const e = setup();
  assert.equal(e.call('getBootstrap', preview({})).data.me.role, 'member');
  const me = e.call('getBootstrap', preview({payload: {}})).data.me;
  assert.equal(me.actualRole, 'admin');
  assert.equal(me.email, 'admin@example.com');
  assert.equal(e.sheet('Members')[0].role, 'admin');
  assert.equal(e.call('getBootstrap', {}).data.me.role, 'admin');
  assert.equal(e.call('getBootstrap', {}).data.me.actualRole, 'admin');
  const ctx = e.context.requireMember_('member', {viewAs: 'member'});
  assert.equal(ctx.member.role, 'member');
  assert.equal(ctx.actualRole, 'admin');
});

test('member writes succeed in preview and audit/movement actor remains the real admin', () => {
  const e = setup();
  const stock = intake(e);
  const r = e.call('consumeBatch', preview(request({batchId: stock.data.batches[0].batchId, quantity: 1}, 1)));
  assert.equal(r.ok, true);
  const actor = e.sheet('Members')[0].memberId;
  assert.equal(e.sheet('AuditLog').find(row => row.requestId === r.meta.requestId).actorId, actor);
  assert.equal(e.sheet('StockMovements').find(row => row.requestId === r.meta.requestId).actorId, actor);
  // member 讀取路徑只給自己的紀錄，管理者原本可看全部。
  const member = addMember(e);
  e.setUser(member.principalRef);
  intake(e);
  e.setUser('admin@example.com');
  assert.equal(e.call('listAudit', {}).data.length, 3);
  assert.equal(e.call('listAudit', {viewAs: 'member'}).data.length, 2);
});

test('viewAs never elevates members and ignores every value except admin-to-member', () => {
  const e = setup();
  const member = addMember(e);
  for (const email of ['admin@example.com', member.principalRef]) {
    e.setUser(email);
    const actual = email === 'admin@example.com' ? 'admin' : 'member';
    for (const viewAs of ['admin', 'unknown', '', null, {}, ['member'], 'member']) {
      const role = actual === 'admin' && viewAs === 'member' ? 'member' : actual;
      const me = e.call('getBootstrap', {viewAs}).data.me;
      assert.equal(me.role, role);
      assert.equal(me.actualRole, actual);
      if (role === 'member') assert.equal(e.call('adminListMembers', {viewAs}).error.code, 'FORBIDDEN');
    }
  }
});

test('write lock revalidation retains preview role and catches a real downgrade before admin write', () => {
  const e = setup();
  const stock = intake(e);
  const original = e.context.requireMember_;
  const roles = [];
  e.context.requireMember_ = function(...args) {
    const ctx = original(...args);
    roles.push([ctx.member.role, ctx.actualRole]);
    return ctx;
  };
  assert.equal(e.call('consumeBatch', preview(request({batchId: stock.data.batches[0].batchId, quantity: 1}, 1))).ok, true);
  assert.deepEqual(roles, [['member', 'admin'], ['member', 'admin']]);
  const wait = e.lock.waitLock;
  e.lock.waitLock = function(ms) {
    wait.call(this, ms);
    const sheet = e.spreadsheet.getSheetByName('Members');
    sheet.rows[1][sheet.rows[0].indexOf('role')] = 'member';
  };
  assert.equal(e.call('adminUpdateSettings', {...request({key: 'householdName', value: '不能寫入'}, 1), viewAs: 'admin'}).error.code, 'FORBIDDEN');
});

test('avatar switches existing member UI, shows banner and restores admin navigation', async () => {
  const e = await client();
  assert.ok(e.main().querySelector('.avatar-menu'));
  assert.match(e.elements['desktop-nav'].textContent, /管理/);
  await enter(e);
  assert.equal(e.app.boot().me.role, 'member');
  assert.equal(e.app.boot().me.actualRole, 'admin');
  assert.equal(e.elements['view-as-banner'].hidden, false);
  assert.match(e.elements['view-as-banner'].textContent, /正在用家人視角預覽 ·切回管理員/);
  assert.ok(!e.main().querySelector('.avatar-menu'));
  assert.ok(!e.button('管理後台'));
  for (const id of ['desktop-nav', 'bottom-nav']) assert.doesNotMatch(e.elements[id].textContent, /管理/);
  e.app.navigate('admin');
  await flush();
  assert.match(e.elements.toast.textContent, /這個網址只有管理員能用/);
  assert.match(e.main().textContent, /今天要處理/);
  await e.button('切回管理員', e.elements['view-as-banner']).fire('click');
  await flush();
  assert.equal(e.app.boot().me.role, 'admin');
  assert.equal(e.elements['view-as-banner'].hidden, true);
  assert.match(e.elements['desktop-nav'].textContent, /管理/);
  assert.equal(e.session.size, 0);
});

test('preview persists per email for reloads, does not carry to other accounts or new tabs', async () => {
  const e = await client();
  await enter(e);
  assert.equal(e.session.get('household:viewAs:admin@example.com'), 'member');
  const reload = createClientEnv(e.gas, {session: e.session});
  await reload.app.start();
  await flush();
  assert.equal(reload.app.boot().me.role, 'member');
  assert.equal(reload.elements['view-as-banner'].hidden, false);
  const fresh = createClientEnv(e.gas);
  await fresh.app.start();
  assert.equal(fresh.app.boot().me.role, 'admin');
  addMember(e.gas);
  e.gas.setUser('member@example.com');
  await e.app.start();
  await flush();
  assert.equal(e.app.boot().me.actualRole, 'member');
  assert.ok(!e.button('切換成家人視角'));
  assert.equal(e.elements['view-as-banner'].hidden, true);
  assert.ok(e.calls.filter(c => c.fn === 'getBootstrap').at(-1).request.viewAs == null);
});

test('switch clears admin read cache, refetches bootstrap and sends viewAs at request top level on reads and writes', async () => {
  const e = await client();
  const member = addMember(e.gas);
  e.gas.setUser(member.principalRef);
  intake(e.gas);
  e.gas.setUser('admin@example.com');
  assert.equal((await e.api.read('listAudit', {})).data.length, 2);
  const before = e.calls.length;
  await enter(e);
  assert.ok(e.calls.slice(before).some(c => c.fn === 'getBootstrap' && c.request.viewAs === 'member'));
  assert.equal((await e.api.read('listAudit', {})).data.length, 1);
  const payload = {batchId: e.gas.sheet('Batches')[0].batchId, quantity: 1};
  assert.equal((await e.api.call('consumeBatch', payload, {expectedVersion: 1})).ok, true);
  const call = e.calls.findLast(c => c.fn === 'consumeBatch');
  assert.equal(call.request.viewAs, 'member');
  assert.deepEqual(call.request.payload, payload);
  assert.ok(call.request.requestId);
  for (const c of e.calls.slice(before)) assert.equal(c.request.viewAs, 'member', c.fn);
  await e.button('切回管理員', e.elements['view-as-banner']).fire('click');
  assert.equal((await e.api.read('listAudit', {})).data.length, 3);
});

test('late admin reads cannot refill preview cache and failed preview bootstrap never displays admin data', async () => {
  const e = await client();
  let resolve;
  e.overrides.listAudit = () => new Promise(done => { resolve = done; });
  const old = e.api.read('listAudit', {});
  await flush();
  await enter(e);
  resolve({ok: true, data: [{actorId: 'private-admin-data'}], meta: {}});
  await old;
  delete e.overrides.listAudit;
  assert.ok(!(await e.api.read('listAudit', {})).data.some(row => row.actorId === 'private-admin-data'));
  await e.button('切回管理員', e.elements['view-as-banner']).fire('click');
  await flush();
  e.overrides.getBootstrap = () => ({ok: false, error: {code: 'UPSTREAM_UNAVAILABLE', message: '連線失敗'}, meta: {}});
  await enter(e);
  assert.equal(e.app.boot(), null);
  assert.equal(e.elements['desktop-nav'].children.length, 0);
  assert.match(e.main().textContent, /連線失敗/);
});

test('switch cancellation keeps an unsaved form and role intact', async () => {
  const e = await client({confirm: false});
  e.app.dirty(true);
  const before = e.calls.length;
  await enter(e);
  assert.equal(e.app.boot().me.role, 'admin');
  assert.equal(e.calls.length, before);
  assert.equal(e.session.size, 0);
  assert.equal(e.app.dirty(), true);
});

test('a pending old home render cannot log a false error or restore admin UI during preview bootstrap', async () => {
  const e = await client();
  const errors = [];
  e.context.console = {...console, error: (...args) => errors.push(args)};
  const oldHome = e.gas.call('getHome', {});
  let finishHome, finishBoot;
  e.overrides.getHome = () => new Promise(resolve => { finishHome = resolve; });
  e.api.clear();
  const rendering = e.app.render();
  await flush();
  e.overrides.getBootstrap = () => new Promise(resolve => { finishBoot = resolve; });
  const switching = e.app.start('member');
  await flush();
  finishHome(oldHome);
  await rendering;
  assert.deepEqual(errors, []);
  assert.equal(e.app.boot(), null);
  assert.doesNotMatch(e.main().textContent, /管理後台/);
  delete e.overrides.getHome;
  finishBoot(e.gas.call('getBootstrap', {viewAs: 'member'}));
  await switching;
  await flush();
  assert.equal(e.app.boot().me.role, 'member');
  assert.equal(e.elements['view-as-banner'].hidden, false);
});
