const {test} = require('node:test');
const assert = require('node:assert/strict');
const {setup, request, addMember} = require('./helpers/fixtures');
const {createClientEnv, flush} = require('./helpers/client-env');

const payload = (principalRef = 'new@example.com', extra = {}) =>
  ({principalRef, displayName: '家人', role: 'member', status: 'active', ...extra});
const update = (e, member, extra = {}, id) => e.call('adminUpdateMember',
  request({...member, ...extra}, member.version, id));
const mutations = e => e.sharingCalls.filter(c => ['addEditor', 'removeEditor', 'addViewer'].includes(c.method));
const lastAudit = e => e.sheet('AuditLog').at(-1);

test('active creation, disable and re-enable synchronize editors and audit sharing', () => {
  const e = setup();
  const added = e.call('adminUpdateMember', request(payload()));
  assert.equal(added.ok, true);
  assert.equal(added.data.shared, true);
  assert.ok(e.editors.has('new@example.com'));
  assert.deepEqual(JSON.parse(lastAudit(e).afterJson).changes.map(c => c.sharing || c.sheet), ['added', 'Members']);
  const disabled = update(e, added.data, {status: 'disabled'});
  assert.equal(disabled.ok, true);
  assert.ok(!e.editors.has('new@example.com'));
  assert.equal(JSON.parse(lastAudit(e).afterJson).changes[0].sharing, 'removed');
  assert.equal(update(e, disabled.data, {status: 'active'}).ok, true);
  assert.ok(e.editors.has('new@example.com'));
});

test('email change adds new then removes old; disabled creation does not share', () => {
  const e = setup({editors: ['old@example.com']});
  const old = addMember(e, 'old@example.com');
  const changed = update(e, old, {principalRef: 'new@example.com'});
  assert.equal(changed.ok, true);
  assert.deepEqual(mutations(e), [{method: 'addEditor', email: 'new@example.com'}, {method: 'removeEditor', email: 'old@example.com'}]);
  assert.equal(e.sheet('Members').find(m => m.memberId === old.memberId).principalRef, 'new@example.com');
  assert.equal(e.call('adminUpdateMember', request(payload('disabled@example.com', {status: 'disabled'}))).ok, true);
  assert.ok(!e.editors.has('disabled@example.com'));
});

test('existing editors and owner are never added again or removed', () => {
  const e = setup({editors: ['member@example.com', 'admin@example.com']});
  const member = addMember(e);
  assert.equal(update(e, member, {displayName: '新名稱'}).ok, true);
  assert.equal(mutations(e).length, 0);
  addMember(e, 'other-admin@example.com', 'admin');
  const owner = e.sheet('Members')[0];
  assert.equal(update(e, owner, {status: 'disabled'}).ok, true);
  assert.ok(e.editors.has('admin@example.com'));
  assert.ok(!mutations(e).some(c => c.email === 'admin@example.com'));
});

test('nonowner executor and effective executor are protected from removal', () => {
  for (const effectiveEmail of [undefined, 'effective@example.com']) {
    const e = setup({owner: 'owner@example.com', editors: ['admin@example.com', 'effective@example.com'], effectiveEmail});
    addMember(e, 'other-admin@example.com', 'admin');
    assert.equal(update(e, e.sheet('Members')[0], {status: 'disabled'}).ok, true);
    assert.ok(!mutations(e).some(c => c.email === 'admin@example.com'));
    e.setUser('other-admin@example.com');
    const member = addMember(e, 'effective@example.com');
    if (effectiveEmail) {
      assert.equal(update(e, member, {status: 'disabled'}).ok, true);
      assert.ok(!mutations(e).some(c => c.email === effectiveEmail));
    }
  }
});

test('sharing failure returns recipient and reason and never adds a Member', () => {
  const e = setup();
  const before = e.sheet('Members');
  e.failSharing('addEditor', '帳號不存在');
  const r = e.call('adminUpdateMember', request(payload()));
  assert.equal(r.error.code, 'SHARING_FAILED');
  assert.equal(r.error.message, '無法共用試算表給 new@example.com：帳號不存在。成員未新增。');
  assert.deepEqual(e.sheet('Members'), before);
  assert.ok(!e.editors.has('new@example.com'));
  assert.equal(lastAudit(e).status, 'failed');
});

test('email replacement removal failure undoes new grant and keeps old Member', () => {
  const e = setup({editors: ['old@example.com']});
  const member = addMember(e, 'old@example.com');
  const before = e.sheet('Members');
  e.failSharing('removeEditor', '禁止變更共用');
  const r = update(e, member, {principalRef: 'new@example.com'});
  assert.match(r.error.message, /old@example.com.*禁止變更共用.*成員未更新/);
  assert.deepEqual(e.sheet('Members'), before);
  assert.deepEqual([...e.editors], ['old@example.com']);
});

test('Members write failure compensates new grant, removal and email replacement', () => {
  for (const action of ['add', 'disable', 'email']) {
    const e = setup({editors: ['old@example.com']});
    const member = addMember(e, 'old@example.com');
    const before = e.sheet('Members');
    e.failWrite('Members');
    const r = action === 'add' ? e.call('adminUpdateMember', request(payload())) :
      update(e, member, action === 'disable' ? {status: 'disabled'} : {principalRef: 'new@example.com'});
    assert.equal(r.ok, false);
    assert.deepEqual(e.sheet('Members'), before);
    assert.deepEqual([...e.editors], ['old@example.com']);
    assert.equal(lastAudit(e).status, 'failed');
  }
});

test('compensation restores preexisting viewer permission after an upgrade', () => {
  const e = setup({viewers: ['new@example.com']});
  e.failWrite('Members');
  assert.equal(e.call('adminUpdateMember', request(payload())).ok, false);
  assert.ok(!e.editors.has('new@example.com'));
  assert.ok(e.viewers.has('new@example.com'));
});

test('audit plan failure applies nothing; final audit failure restores both membership and sharing', () => {
  for (const writeNumber of [2, 3]) {
    const e = setup();
    e.failWrite('AuditLog', writeNumber);
    const r = e.call('adminUpdateMember', request(payload()));
    assert.equal(r.ok, false);
    assert.equal(e.sheet('Members').length, 1);
    assert.ok(!e.editors.has('new@example.com'));
    assert.equal(lastAudit(e).status, 'failed');
    if (writeNumber === 2) assert.equal(mutations(e).length, 0);
  }
});

test('pending recovery never revokes a newly transferred owner or removes Members before the preflight', () => {
  const e = setup();
  const req = request(payload(), undefined, 'owner-transfer');
  assert.equal(e.call('adminUpdateMember', req).ok, true);
  const op = lastAudit(e);
  e.context.rawWrite_('AuditLog', {...op, status: 'pending', resultJson: ''});
  e.spreadsheet.getOwner = () => ({getEmail: () => 'new@example.com'});
  const before = e.sheet('Members');
  const r = e.call('adminUpdateMember', req);
  assert.equal(r.error.code, 'RECOVERY_REQUIRED');
  assert.match(r.error.message, /擁有者或執行者/);
  assert.deepEqual(e.sheet('Members'), before);
  assert.ok(!mutations(e).some(c => c.method === 'removeEditor'));
});

test('viewer restoration interrupted after removal can be recovered from the persisted journal', () => {
  const e = setup({viewers: ['new@example.com']});
  e.failWrite('Members');
  e.failSharing('addViewer', '暫時無法還原檢視者');
  const req = request(payload(), undefined, 'viewer-recovery');
  assert.equal(e.call('adminUpdateMember', req).error.code, 'RECOVERY_REQUIRED');
  assert.ok(!e.editors.has('new@example.com'));
  assert.ok(!e.viewers.has('new@example.com'));
  // 單獨執行 journal 回復，確認移除後中斷的檢視權仍可恢復。
  const audit = lastAudit(e);
  e.context.recoverAudit_(audit, {});
  assert.ok(e.viewers.has('new@example.com'));
  assert.equal(lastAudit(e).errorCode, 'RECOVERED');
});

test('compensation failure is explicit RECOVERY_REQUIRED and retried through the journal', () => {
  const e = setup();
  e.failWrite('Members');
  e.failSharing('removeEditor', '無法取消共用');
  const req = request(payload(), undefined, 'repair-required');
  const failed = e.call('adminUpdateMember', req);
  assert.equal(failed.error.code, 'RECOVERY_REQUIRED');
  assert.match(failed.error.message, /無法完整回復.*無法取消共用.*請管理員核對/);
  assert.equal(lastAudit(e).errorCode, 'RECOVERY_REQUIRED');
  assert.equal(e.sheet('Members').length, 1);
  assert.ok(e.editors.has('new@example.com'));
  assert.equal(e.call('adminUpdateMember', req).ok, true);
  assert.equal(e.sheet('Members').length, 2);
  assert.equal(e.sheet('AuditLog')[0].errorCode, 'RECOVERED');
});

test('pending sharing journal recovers, retries and committed request replays without sharing again', () => {
  const e = setup();
  const req = request(payload(), undefined, 'sharing-pending');
  assert.equal(e.call('adminUpdateMember', req).ok, true);
  const op = lastAudit(e);
  e.context.rawWrite_('AuditLog', {...op, status: 'pending', resultJson: ''});
  assert.equal(e.call('adminUpdateMember', req).ok, true);
  assert.equal(e.sheet('Members').length, 2);
  const count = mutations(e).length;
  assert.equal(e.call('adminUpdateMember', req).meta.replayed, true);
  assert.equal(mutations(e).length, count);
});

test('sync fills missing active accounts, lists disabled and unknown editors, never removes anyone', () => {
  const e = setup({editors: ['already@example.com', 'disabled@example.com', 'stranger@example.com']});
  addMember(e, 'missing@example.com');
  addMember(e, 'already@example.com');
  addMember(e, 'disabled@example.com', 'member', 'disabled');
  const req = request({}, undefined, 'sync');
  const r = e.call('adminSyncSharing', req);
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, {added: ['missing@example.com'], nonMemberEditors: ['disabled@example.com', 'stranger@example.com']});
  assert.deepEqual(mutations(e), [{method: 'addEditor', email: 'missing@example.com'}]);
  assert.equal(lastAudit(e).status, 'committed');
  assert.equal(e.call('adminSyncSharing', req).meta.replayed, true);
  assert.deepEqual(e.call('adminSyncSharing', request()).data.added, []);
});

test('sync failure compensates earlier additions without touching existing editors or Members', () => {
  const e = setup({editors: ['stranger@example.com']});
  addMember(e, 'one@example.com');
  addMember(e, 'two@example.com');
  const before = e.sheet('Members');
  e.failSharing('addEditor', '第二位帳號不存在', 2);
  const r = e.call('adminSyncSharing', request());
  assert.match(r.error.message, /two@example.com.*第二位帳號不存在.*共用同步未完成/);
  assert.deepEqual([...e.editors], ['stranger@example.com']);
  assert.deepEqual(e.sheet('Members'), before);
});

test('sync rejects member and admin viewAs member before changing sharing', () => {
  const e = setup();
  addMember(e);
  e.setUser('member@example.com');
  assert.equal(e.call('adminSyncSharing', request()).error.code, 'FORBIDDEN');
  e.setUser('admin@example.com');
  assert.equal(e.call('adminSyncSharing', {...request(), viewAs: 'member'}).error.code, 'FORBIDDEN');
  assert.equal(mutations(e).length, 0);
  assert.equal(e.sheet('AuditLog').length, 0);
});

test('member list normalizes editor emails, includes owner and reads getEditors only once', () => {
  const e = setup({editors: [' MEMBER@EXAMPLE.COM ', 'disabled@example.com']});
  addMember(e);
  addMember(e, 'missing@example.com');
  addMember(e, 'disabled@example.com', 'member', 'disabled');
  e.sharingCalls.length = 0;
  const r = e.call('adminListMembers', {});
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.map(m => m.shared), [true, true, false, true]);
  assert.equal(e.sharingCalls.filter(c => c.method === 'getEditors').length, 1);
  assert.ok(e.sheet('Members').every(m => !('shared' in m)));
});

test('missing shared-drive owner is supported and owner lookup failure prevents all changes', () => {
  const e = setup({owner: null});
  assert.equal(e.call('adminUpdateMember', request(payload())).ok, true);
  const before = e.sheet('Members');
  e.failSharing('getOwner', '沒有讀取共用權限');
  const r = update(e, before.at(-1), {status: 'disabled'});
  assert.equal(r.error.code, 'SHARING_FAILED');
  assert.match(r.error.message, /沒有讀取共用權限/);
  assert.deepEqual(e.sheet('Members'), before);
  assert.ok(e.editors.has('new@example.com'));
});

test('sharing changes explicitly reject Reverse with administrator instructions', () => {
  const e = setup();
  for (const fn of ['adminUpdateMember', 'adminSyncSharing']) {
    const r = e.call(fn, request(fn === 'adminUpdateMember' ? payload() : {}));
    assert.equal(r.ok, true);
    const reversed = e.call('reverseOperation', request({operationId: lastAudit(e).operationId}));
    assert.match(reversed.error.message, /不可自動復原.*成員與權限.*核對試算表共用/);
    assert.ok(e.editors.has('new@example.com'));
  }
});

test('admin sync UI reports additions and outsiders and refreshes badges without losing form input', async () => {
  const gas = setup({editors: ['outsider@example.com']});
  addMember(gas, 'missing@example.com');
  const e = createClientEnv(gas, {page: 'admin'});
  await e.app.start();
  await flush();
  const name = e.field('displayName');
  name.value = '尚未儲存的名字';
  assert.ok(e.button('未共用（點此修正）'));
  await e.button('同步試算表共用').fire('click');
  assert.match(e.main().textContent, /已新增共用：missing@example.com/);
  assert.match(e.main().textContent, /未自動移除.*outsider@example.com/);
  assert.ok(!e.button('未共用（點此修正）'));
  assert.equal(e.field('displayName'), name);
  assert.equal(name.value, '尚未儲存的名字');
  assert.ok(e.calls.find(c => c.fn === 'adminSyncSharing').request.requestId);
  assert.equal(e.main().querySelector('.sharing-result').getAttribute('aria-live'), 'polite');
});

test('per-member repair uses sync; disabled repair asks to enable rather than granting access', async () => {
  const gas = setup();
  addMember(gas, 'missing@example.com');
  addMember(gas, 'disabled@example.com', 'member', 'disabled');
  const e = createClientEnv(gas, {page: 'admin'});
  await e.app.start();
  await flush();
  await e.button('未共用（點此修正）').fire('click');
  assert.ok(gas.editors.has('missing@example.com'));
  const count = mutations(gas).length;
  await e.button('未共用（點此修正）').fire('click');
  assert.match(e.elements.toast.textContent, /已停用.*啟用並儲存/);
  assert.equal(e.document.activeElement.name, 'status');
  assert.equal(mutations(gas).length, count);
  assert.ok(!gas.editors.has('disabled@example.com'));
});

test('sync UI shows sharing error, keeps unshared badge and permits retry', async () => {
  const gas = setup();
  addMember(gas, 'missing@example.com');
  gas.failSharing('addEditor', '無法分享給此帳號');
  const e = createClientEnv(gas, {page: 'admin'});
  await e.app.start();
  await flush();
  const button = e.button('同步試算表共用');
  await button.fire('click');
  assert.match(e.main().textContent, /missing@example.com.*無法分享給此帳號/);
  assert.ok(e.button('未共用（點此修正）'));
  assert.equal(button.disabled, false);
  await button.fire('click');
  assert.ok(gas.editors.has('missing@example.com'));
  assert.ok(!e.button('未共用（點此修正）'));
});
