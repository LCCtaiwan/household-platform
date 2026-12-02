const {test} = require('node:test');
const assert = require('node:assert/strict');
const {setup, intake, request} = require('./helpers/fixtures');

test('request memory reads each domain sheet once and returns independent copies', () => {
  const e = setup();
  intake(e);
  e.context.beginRequest_(false);
  const before = e.reads.Batches || 0;
  const rows = e.context.readAll_('Batches');
  rows[0].quantity = 999;
  assert.equal(e.context.readAll_('Batches')[0].quantity, 3);
  assert.equal(e.reads.Batches - before, 1);
  e.context.beginRequest_(false);
  e.context.readAll_('Batches');
  assert.equal(e.reads.Batches - before, 2);
});

test('home reads Batches once even with multiple products; requests do not share domain memory', () => {
  const e = setup();
  intake(e);
  intake(e);
  const before = e.reads.Batches;
  assert.equal(e.call('getHome', {}).ok, true);
  assert.equal(e.reads.Batches - before, 1);
  assert.equal(e.call('getHome', {}).ok, true);
  assert.equal(e.reads.Batches - before, 2);
});

test('Members and Settings use script cache for 300 seconds and invalidate on write/remove', () => {
  const e = setup();
  const ttl = [];
  const service = e.context.CacheService.getScriptCache();
  e.context.CacheService.getScriptCache = () => ({...service, put(key, value, seconds) { ttl.push(seconds); service.put(key, value); }});
  const boot = e.call('getBootstrap', {});
  assert.equal(boot.ok, true);
  assert.deepEqual(ttl, [300, 300]);
  const before = {...e.reads};
  e.call('getBootstrap', {});
  assert.equal(e.reads.Members, before.Members);
  assert.equal(e.reads.Settings, before.Settings);
  const changed = e.call('adminUpdateSettings', request({key: 'householdName', value: '新家'}, boot.data.settingVersions.householdName));
  assert.equal(changed.ok, true);
  assert.equal(e.call('getBootstrap', {}).data.household.name, '新家');
  const member = e.sheet('Members')[0];
  e.context.rawRemove_('Members', member.memberId);
  assert.equal(e.call('getBootstrap', {}).error.code, 'FORBIDDEN');
});

test('cache get, put, remove or malformed content failures fall back without breaking writes', () => {
  for (const method of ['get', 'put', 'remove', 'malformed']) {
    const e = setup();
    const service = e.context.CacheService.getScriptCache();
    e.context.CacheService.getScriptCache = () => method === 'malformed' ? {...service, get: () => '{bad'} : {...service, [method]() { throw Error('cache offline'); }};
    const boot = e.call('getBootstrap', {});
    assert.equal(boot.ok, true, method);
    const changed = e.call('adminUpdateSettings', request({key: 'householdName', value: '新家'}, boot.data.settingVersions.householdName));
    assert.equal(changed.ok, true, method);
    assert.equal(e.call('getBootstrap', {}).data.household.name, '新家', method);
  }
});

test('writes reread membership inside lock even when script cache contains old active membership', () => {
  const e = setup();
  e.call('getBootstrap', {});
  const member = e.sheet('Members')[0];
  const original = e.lock.waitLock;
  e.lock.waitLock = function(ms) {
    original.call(this, ms);
    const sheet = e.spreadsheet.getSheetByName('Members');
    sheet.rows[1][sheet.rows[0].indexOf('status')] = 'disabled';
  };
  assert.equal(e.call('adminUpdateSettings', request({key: 'householdName', value: '不能寫入'}, 1)).error.code, 'FORBIDDEN');
  assert.equal(e.sheet('Settings').find(row => row.key === 'householdName').valueJson, '"我的家"');
  assert.equal(e.lock.held, false);
  assert.equal(member.status, 'active');
});

test('raw writes and removals invalidate request memory including compensation paths', () => {
  const e = setup();
  const result = intake(e);
  const batch = result.data.batches[0];
  e.context.beginRequest_(true);
  e.context.readAll_('Batches');
  e.context.rawWrite_('Batches', {...batch, quantity: 5});
  assert.equal(e.context.readAll_('Batches')[0].quantity, 5);
  e.context.rawRemove_('Batches', batch.batchId);
  assert.equal(e.context.readAll_('Batches').length, 0);
});

test('in-use classification/location errors name the row and count; setup defaults are ready', () => {
  const e = setup();
  intake(e);
  const boot = e.call('getBootstrap', {}).data;
  assert.deepEqual(boot.settings.categories.map(row => row.name).sort(), ['食品', '藥品', '日用品', '其他'].sort());
  assert.deepEqual(boot.settings.locations.map(row => row.name), ['冰箱', '冷凍庫', '儲藏櫃', '浴室', '廚房']);
  for (const [key, id] of [['categories', 'food'], ['locations', 'fridge']]) {
    const r = e.call('adminUpdateSettings', request({key, value: boot.settings[key].filter(row => row.id !== id)}, boot.settingVersions[key]));
    assert.equal(r.error.code, 'VALIDATION_ERROR');
    assert.equal(r.error.details.inUse[0].id, id);
    assert.equal(r.error.details.inUse[0].count, 1);
    assert.match(r.error.details.inUse[0].message, /還有 1 筆資料/);
  }
});
