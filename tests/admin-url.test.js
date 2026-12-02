const {test} = require('node:test');
const assert = require('node:assert/strict');
const {setup, addMember} = require('./helpers/fixtures');
const {createClientEnv, flush} = require('./helpers/client-env');

const pages = ['home', 'inventory', 'intake', 'shopping', 'tasks', 'assets', 'admin'];
const appUrl = 'https://script.google.com/macros/s/test-deployment/exec';

test('doGet only passes the seven exact page names into the template', () => {
  const gas = setup();
  for (const page of pages) {
    const html = gas.context.doGet({parameter: {page}}).getContent();
    assert.ok(html.includes('data-initial-page="' + page + '"'), page);
  }
  for (const page of ['', 'Admin', '../admin', '__proto__', 'constructor', ['admin'], {page: 'admin'}, null]) {
    assert.ok(gas.context.doGet({parameter: {page}}).getContent().includes('data-initial-page=""'));
  }
  assert.ok(gas.context.doGet().getContent().includes('data-initial-page=""'));
});

test('doGet never reflects XSS or arbitrary request parameters in its output', () => {
  const gas = setup();
  for (const page of ['"><script>alert(12345)</script>', '</script><img src=x onerror=alert(12345)>', 'admin" onload="alert(12345)']) {
    const html = gas.context.doGet({parameter: {page, other: page}}).getContent();
    assert.ok(!html.includes(page));
    assert.ok(!html.includes('12345'));
    assert.ok(html.includes('data-initial-page=""'));
  }
});

test('admin URL API is read-only, uses the deployment URL and rejects member/preview/spoofed role', () => {
  const gas = setup();
  assert.equal(gas.context.API_REGISTRY.getAppUrls.role, 'admin');
  assert.equal(gas.context.API_REGISTRY.getAppUrls.write, false);
  const before = JSON.stringify([...Object.keys(gas.context.SHEETS)].map(name => gas.sheet(name)));
  const locks = gas.lock.acquired;
  assert.deepEqual(gas.call('getAppUrls', {}).data, {app: appUrl, admin: appUrl + '?page=admin'});
  assert.equal(JSON.stringify([...Object.keys(gas.context.SHEETS)].map(name => gas.sheet(name))), before);
  assert.equal(gas.lock.acquired, locks);
  assert.equal(gas.call('getAppUrls', {viewAs: 'member'}).error.code, 'FORBIDDEN');
  addMember(gas);
  gas.setUser('member@example.com');
  assert.equal(gas.call('getAppUrls', {role: 'admin', payload: {role: 'admin'}}).error.code, 'FORBIDDEN');
});

test('admin URL API reports missing deployment and removes existing query/hash from service URL', () => {
  assert.equal(setup({appUrl: null}).call('getAppUrls', {}).error.code, 'UPSTREAM_UNAVAILABLE');
  assert.deepEqual(setup({appUrl: appUrl + '?page=inventory#home'}).call('getAppUrls', {}).data,
    {app: appUrl, admin: appUrl + '?page=admin'});
});

test('all seven query routes open their view; invalid values are ignored before rendering', async () => {
  for (const value of [...pages, 'constructor', '__proto__', '<img onerror=alert(1)>', ['admin']]) {
    const e = createClientEnv(setup(), {gasLocation: {parameter: {page: value}, hash: ''}});
    let rendered;
    for (const page of pages) e.app.views[page] = async host => { rendered = page; host.append(e.app.el('h1', page)); };
    await e.app.start();
    await flush();
    assert.equal(rendered, pages.includes(value) ? value : 'home');
  }
});

test('template route opens admin; home link and bottom navigation stay usable', async () => {
  const e = createClientEnv(setup(), {initialPage: 'admin'});
  await e.app.start();
  await flush();
  assert.equal(e.elements['admin-context'].hidden, false);
  assert.ok(e.button('複製後台網址'));
  assert.equal(e.elements['bottom-nav'].children.length, 5);
  await e.elements['home-link'].fire('click');
  await flush();
  assert.equal(e.elements['admin-context'].hidden, true);
  assert.match(e.main().textContent, /今天要處理/);
  const inventory = e.elements['bottom-nav'].querySelector('.nav-inventory');
  await inventory.fire('click');
  await flush();
  assert.match(e.main().textContent, /家裡的東西/);
});

test('query admin takes precedence over a stale hash and a member is redirected without any admin API reads', async () => {
  for (const preview of [false, true]) {
    const gas = setup();
    if (!preview) { addMember(gas); gas.setUser('member@example.com'); }
    const gasLocation = {parameter: {page: 'admin'}, hash: 'inventory'};
    const session = new Map(preview ? [['household:viewAs:admin@example.com', 'member']] : []);
    const e = createClientEnv(gas, {gasLocation, session});
    await e.app.start();
    await flush();
    assert.equal(e.app.boot().me.role, 'member');
    assert.match(e.main().textContent, /今天要處理/);
    assert.equal(e.elements['admin-context'].hidden, true);
    assert.equal(e.elements.toast.textContent, '這個網址只有管理員能用');
    assert.equal(gasLocation.parameter.page, 'home');
    assert.equal(gasLocation.hash, 'home');
    assert.ok(!e.calls.some(call => /^admin/.test(call.fn) || call.fn === 'getAppUrls'));
  }
});

test('admin query header, history changes and home link follow the current route', async () => {
  const gasLocation = {parameter: {page: 'admin'}, hash: 'home'};
  const e = createClientEnv(setup(), {gasLocation});
  let change;
  e.context.google.script.history.setChangeHandler = fn => { change = fn; };
  await e.app.start();
  await flush();
  assert.equal(e.elements['admin-context'].hidden, false);
  change({location: {parameter: {page: 'inventory'}, hash: ''}});
  await flush();
  assert.equal(e.elements['admin-context'].hidden, true);
  assert.match(e.main().textContent, /家裡的東西/);
  change({location: {parameter: {page: 'admin'}, hash: ''}});
  await flush();
  assert.equal(e.elements['admin-context'].hidden, false);
  await e.elements['home-link'].fire('click');
  await flush();
  assert.equal(gasLocation.parameter.page, 'home');
  await e.app.start();
  await flush();
  assert.equal(e.elements['admin-context'].hidden, true);
});

test('both URL copy buttons use clipboard and report success only after copying', async () => {
  const e = createClientEnv(setup(), {page: 'admin'});
  const copied = [];
  e.context.navigator = {clipboard: {writeText: async value => copied.push(value)}};
  await e.app.start();
  await flush();
  for (const label of ['後台網址', '家人用網址']) {
    await e.button('複製' + label).fire('click');
    assert.equal(e.elements.toast.textContent, '已複製' + label);
  }
  assert.deepEqual(copied, [appUrl + '?page=admin', appUrl]);
  const call = e.calls.find(call => call.fn === 'getAppUrls');
  assert.equal(call.request.requestId, undefined);
});

test('clipboard denial or absence shows the exact selectable URL and keeps both buttons usable', async () => {
  for (const navigator of [{}, {clipboard: {writeText: async () => { throw Error('denied'); }}}]) {
    const e = createClientEnv(setup(), {page: 'admin'});
    e.context.navigator = navigator;
    await e.app.start();
    await flush();
    for (const [label, value] of [['後台網址', appUrl + '?page=admin'], ['家人用網址', appUrl]]) {
      await e.button('複製' + label).fire('click');
      const text = e.main().querySelector('.app-url');
      assert.equal(text.value, value);
      assert.equal(text.readOnly, true);
      assert.equal(text.selected, true);
      assert.equal(e.document.activeElement, text);
      assert.match(e.main().textContent, /無法自動複製/);
      assert.doesNotMatch(e.elements.toast?.textContent || '', /已複製/);
      assert.equal(e.main().querySelectorAll('.app-url').length, 1);
    }
  }
});

test('URL fetch failure leaves management usable and offers a retry instead of a fake URL', async () => {
  const e = createClientEnv(setup({appUrl: null}), {page: 'admin'});
  await e.app.start();
  await flush();
  assert.match(e.main().textContent, /請先完成部署/);
  assert.ok(e.button('重新取得網址'));
  assert.ok(!e.button('複製後台網址'));
  assert.match(e.main().textContent, /成員與權限/);
  e.overrides.getAppUrls = () => ({ok: true, data: {app: appUrl, admin: appUrl + '?page=admin'}, meta: {}});
  await e.button('重新取得網址').fire('click');
  await flush();
  assert.ok(e.button('複製後台網址'));
});
