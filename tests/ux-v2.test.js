const {test} = require('node:test');
const assert = require('node:assert/strict');
const {setup, intake, request, addMember} = require('./helpers/fixtures');
const {createClientEnv, flush} = require('./helpers/client-env');

async function client(page = 'inventory', extra = {}) {
  const gas = setup();
  const stock = intake(gas);
  const env = createClientEnv(gas, {page, ...extra});
  await env.app.start();
  await flush();
  return {gas, stock, ...env};
}

function deferred() {
  let resolve;
  const promise = new Promise(done => resolve = done);
  return {promise, resolve};
}

function envelope(data) { return {ok: true, data, error: null, meta: {}}; }

test('SWR returns remembered data immediately, refreshes changed data and keeps payloads separate', async () => {
  const e = await client();
  await e.api.call('listProducts', {q: '鮮乳'});
  const pending = deferred();
  e.overrides.listProducts = () => pending.promise;
  let changed = 0;
  const cached = await e.api.read('listProducts', {q: '鮮乳'}, {onUpdate: () => changed++});
  assert.equal(cached.data[0].name, '鮮乳');
  const fresh = structuredClone(cached.data);
  fresh[0].name = '新鮮乳';
  pending.resolve(envelope(fresh));
  await flush();
  assert.equal(changed, 1);
  assert.equal((await e.api.read('listProducts', {q: '鮮乳'}, {revalidate: false})).data[0].name, '新鮮乳');
  const missing = deferred();
  e.overrides.listProducts = () => missing.promise;
  let settled = false;
  const another = e.api.read('listProducts', {q: '不存在'}).then(r => { settled = true; return r; });
  await flush();
  assert.equal(settled, false);
  missing.resolve(envelope([]));
  await another;
});

test('successful writes invalidate cache and in-flight old reads cannot repopulate it', async () => {
  const e = await client();
  const stale = deferred();
  const old = e.gas.call('listProducts', {});
  e.overrides.listProducts = () => stale.promise;
  const reading = e.api.call('listProducts', {});
  const batch = e.stock.data.batches[0];
  assert.equal((await e.api.call('consumeBatch', {batchId: batch.batchId, quantity: 1}, {expectedVersion: batch.version})).ok, true);
  stale.resolve(old);
  await reading;
  delete e.overrides.listProducts;
  const fresh = await e.api.read('listProducts', {});
  assert.equal(fresh.data[0].physicalQty, 2);
});

test('switching identities clears cache and a new bootstrap clears old page state', async () => {
  const e = await client();
  e.app.state('inventory').q = '舊的搜尋';
  e.api.setIdentity('another@example.com');
  const pending = deferred();
  e.overrides.listProducts = () => pending.promise;
  let settled = false;
  const read = e.api.read('listProducts', {}).then(() => settled = true);
  await flush();
  assert.equal(settled, false);
  pending.resolve(envelope([]));
  await read;
  delete e.overrides.listProducts;
  await e.app.start();
  assert.equal(e.app.state('inventory').q, '');
});

test('startup prefetches home, inventory and shopping; first wait displays skeleton', async () => {
  const gas = setup();
  const e = createClientEnv(gas);
  const pending = deferred();
  e.overrides.getBootstrap = () => pending.promise;
  const start = e.app.start();
  assert.equal(e.main().querySelectorAll('.skeleton-card').length, 3);
  pending.resolve(gas.call('getBootstrap', {}));
  await start;
  await flush();
  for (const fn of ['getHome', 'listProducts', 'listShopping']) assert.ok(e.calls.some(call => call.fn === fn), fn);
});

test('background refresh retains focused/dirty form until the update notice is accepted', async () => {
  const e = await client();
  const oldInput = e.field('q');
  oldInput.value = '正在輸入';
  oldInput.focus();
  const fresh = e.gas.call('listProducts', {});
  fresh.data[0].name = '家人更新的品名';
  const pending = deferred();
  e.overrides.listProducts = () => pending.promise;
  await e.app.render();
  const input = e.field('q');
  input.value = '不要清掉';
  await input.fire('input');
  input.focus();
  pending.resolve(fresh);
  await new Promise(resolve => setTimeout(resolve, 75));
  assert.equal(e.field('q'), input);
  assert.equal(input.value, '不要清掉');
  assert.ok(e.button('有新資料，點此更新'));
  e.document.activeElement = null;
  await e.button('有新資料，點此更新').fire('click');
  await flush();
  assert.match(e.main().textContent, /家人更新的品名/);
});

test('quick consume is optimistic, uses earliest positive batch, increases versions and supports reversal', async () => {
  const e = await client();
  const batch = e.stock.data.batches[0];
  const pending = deferred();
  e.overrides.consumeBatch = async req => { await pending.promise; return e.gas.call('consumeBatch', req); };
  await e.button('−').fire('click');
  assert.equal(e.main().querySelector('.quantity').textContent, '2 瓶');
  assert.equal(e.button('−').disabled, true);
  pending.resolve();
  await flush();
  const call = e.calls.find(call => call.fn === 'consumeBatch');
  assert.equal(call.request.payload.batchId, batch.batchId);
  assert.equal(call.request.payload.quantity, 1);
  assert.equal(call.request.expectedVersion, 1);
  assert.ok(call.request.requestId);
  assert.equal(e.gas.sheet('Batches')[0].quantity, 2);
  await e.button('復原', e.elements.toast).fire('click');
  await flush();
  assert.equal(e.gas.sheet('Batches')[0].quantity, 3);
});

test('quick +1 uses newQuantity, updates version for next click, and each success gets a new request ID', async () => {
  const e = await client();
  await e.button('+').fire('click');
  await flush();
  await e.button('+').fire('click');
  await flush();
  const calls = e.calls.filter(call => call.fn === 'adjustBatch');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].request.payload.newQuantity, 4);
  assert.equal(calls[1].request.payload.newQuantity, 5);
  assert.equal(calls[1].request.expectedVersion, 2);
  assert.notEqual(calls[0].request.requestId, calls[1].request.requestId);
  assert.equal(e.gas.sheet('Batches')[0].quantity, 5);
});

test('quick failures roll numbers back; CONFLICT refetches before asking to try again', async () => {
  const e = await client();
  e.overrides.consumeBatch = () => ({ok: false, error: {code: 'UPSTREAM_UNAVAILABLE', message: '網路斷線'}, data: null, meta: {}});
  await e.button('−').fire('click');
  await flush();
  assert.equal(e.main().querySelector('.quantity').textContent, '3 瓶');
  assert.match(e.main().textContent, /網路斷線/);
  delete e.overrides.consumeBatch;
  e.gas.call('consumeBatch', request({batchId: e.stock.data.batches[0].batchId, quantity: 1}, 1));
  await e.button('−').fire('click');
  await flush();
  assert.equal(e.main().querySelector('.quantity').textContent, '2 瓶');
  assert.match(e.main().textContent, /請再按一次/);
  await e.button('−').fire('click');
  await flush();
  assert.equal(e.gas.sheet('Batches')[0].quantity, 1);
});

test('quick batch selection skips zero rows, orders expiry, and falls back to newest only for +1', async () => {
  const e = await client();
  const c = e.context.ClientCore;
  const product = {batches: [
    {batchId: 'zero', quantity: 0, expiryDate: '2026-01-01', createdAt: '2026-12-03'},
    {batchId: 'unknown', quantity: 1, expiryDate: '', createdAt: '2026-12-02'},
    {batchId: 'early', quantity: 2, expiryDate: '2026-12-04', createdAt: '2026-12-01'}
  ]};
  assert.equal(c.quickBatch(product, false).batchId, 'early');
  product.batches.forEach(row => row.quantity = 0);
  assert.equal(c.quickBatch(product, false), null);
  assert.equal(c.quickBatch(product, true).batchId, 'zero');
  assert.equal(c.quickBatch({batches: []}, true), undefined);
});

test('admin settings use rows, auto IDs, numeric days and show in-use errors next to the row', async () => {
  const e = await client('admin');
  assert.equal(e.main().querySelectorAll('textarea').length, 0);
  const categories = e.main().querySelectorAll('section').find(node => node.querySelector('h2')?.textContent === '分類管理');
  const form = categories.querySelector('form');
  await e.button('刪除', form).fire('click');
  await form.fire('submit');
  assert.match(form.querySelector('.row-error').textContent, /食品/);
  assert.match(form.querySelector('.row-error').textContent, /還有 1/);
  assert.ok(form.querySelector('.pending-removal'));
  await e.button('取消刪除', form).fire('click');
  await e.button('＋ 新增一種分類', form).fire('click');
  const names = form.querySelectorAll('[name]').filter(node => node.name === 'optionName');
  names.at(-1).value = '寵物用品';
  await form.fire('submit');
  await flush();
  const settings = e.gas.call('getBootstrap', {}).data.settings;
  assert.ok(settings.categories.some(row => row.name === '寵物用品' && /^[a-zA-Z0-9_-]{1,60}$/.test(row.id)));
  for (const value of ['', '0', '-1', '1.2', '366']) assert.throws(() => e.context.ClientCore.reminderDays(value));
  for (const value of ['1', '365']) assert.equal(e.context.ClientCore.reminderDays(value), Number(value));
  const advanced = e.main().querySelectorAll('details').find(node => node.children[0]?.textContent === '進階');
  assert.ok(advanced && !advanced.open);
});

test('intake needs only a name; defaults and per-email remembered options survive a reload', async () => {
  const e = await client('intake');
  const name = e.field('name');
  const form = name.closest('form');
  name.value = '新買的餅乾';
  assert.equal(e.field('unit').value, '個');
  assert.equal(e.field('quantity').value, 1);
  assert.equal(e.field('expiryDate').value, '');
  e.field('category').value = 'daily';
  e.field('locationId').value = 'kitchen';
  e.field('unit').value = '盒';
  await form.fire('submit');
  await flush();
  assert.ok(e.gas.sheet('Products').some(row => row.name === '新買的餅乾'));
  const key = [...e.storage.keys()][0];
  assert.match(key, /admin@example.com/);
  e.app.state('intake').productId = '';
  e.app.navigate('intake');
  await flush();
  assert.equal(e.field('category').value, 'daily');
  assert.equal(e.field('locationId').value, 'kitchen');
  assert.equal(e.field('unit').value, '盒');
  addMember(e.gas);
  e.gas.setUser('member@example.com');
  await e.app.start();
  await flush();
  assert.equal(e.field('category').value, 'food');
  assert.equal(e.field('unit').value, '個');
});

test('expiry labels use day counts and empty date without assuming an expiry', async () => {
  const e = await client();
  const c = e.context.ClientCore;
  assert.equal(c.expiryText('2026-12-04', '2026-12-01'), '還有 3 天到期');
  assert.equal(c.expiryText('2026-12-01', '2026-12-01'), '今天到期');
  assert.equal(c.expiryText('2026-11-30', '2026-12-01'), '已過期 1 天');
  assert.equal(c.expiryText('', '2026-12-01'), '效期未填');
});

test('all seven views render through the real scripts; role navigation stays scoped', async () => {
  const e = await client();
  for (const page of ['home', 'inventory', 'intake', 'shopping', 'tasks', 'assets', 'admin']) {
    e.app.navigate(page);
    await flush();
    assert.ok(e.main().querySelector('h1'), page);
    assert.equal(e.main().querySelectorAll('.form-errors').length, 0, page);
  }
  assert.equal(e.elements['bottom-nav'].children.length, 5);
  assert.equal(e.elements['desktop-nav'].children.length, 7);
  assert.equal(e.elements['bottom-nav'].querySelectorAll('button').length, 7);
  assert.ok(e.elements['bottom-nav'].querySelector('.more-nav').querySelectorAll('button').some(node => node.getAttribute('aria-label') === '管理'));
  const more = e.elements['bottom-nav'].querySelector('.more-nav');
  const summary = more.querySelector('summary');
  assert.equal(summary.getAttribute('aria-current'), 'page');
  more.open = true;
  more.listeners.keydown[0]({key: 'Escape'});
  assert.equal(more.open, false);
  assert.equal(e.document.activeElement, summary);
  addMember(e.gas);
  e.gas.setUser('member@example.com');
  await e.app.start();
  await flush();
  assert.equal(e.elements['bottom-nav'].children.length, 5);
  assert.equal(e.elements['desktop-nav'].children.length, 6);
  assert.equal(e.elements['bottom-nav'].querySelectorAll('button').length, 6);
  assert.ok(!e.elements['bottom-nav'].querySelectorAll('button').some(node => node.getAttribute('aria-label') === '管理'));
  e.app.navigate('admin');
  await flush();
  assert.match(e.main().textContent, /今天要處理/);
  assert.equal(e.elements.toast.textContent, '這個網址只有管理員能用');
});

test('dirty form remains intact after focus leaves, and unchanged revalidation does not redraw', async () => {
  const e = await client();
  const input = e.field('name');
  input.value = '尚未儲存的名字';
  await input.fire('input');
  e.document.activeElement = null;
  assert.ok(e.app.hasEdits());
  const fresh = e.gas.call('listProducts', {});
  fresh.data[0].name = '另一個名字';
  e.overrides.listProducts = () => fresh;
  const pending = e.app.read('listProducts', {});
  await pending;
  await new Promise(resolve => setTimeout(resolve, 75));
  assert.equal(e.field('name'), input);
  assert.equal(input.value, '尚未儲存的名字');
  assert.ok(e.button('有新資料，點此更新'));
  const before = e.main().querySelector('h1');
  await e.app.read('listProducts', {});
  await new Promise(resolve => setTimeout(resolve, 75));
  assert.equal(e.main().querySelector('h1'), before);
});

test('background authorization failure clears remembered content and navigation', async () => {
  const e = await client();
  e.overrides.listProducts = () => ({ok: false, data: null, error: {code: 'UNAUTHENTICATED', message: '登入已失效'}, meta: {}});
  await e.app.read('listProducts', {});
  await flush();
  assert.equal(e.app.boot(), null);
  assert.equal(e.elements['bottom-nav'].children.length, 0);
  assert.ok(!e.main().textContent.includes('鮮乳'));
});

test('home reminder quick consume and shopping actions use the existing APIs', async () => {
  const e = await client('home');
  assert.ok(e.button('用掉 1'));
  assert.ok(e.button('加入購物'));
  await e.button('加入購物').fire('click');
  await flush();
  assert.equal(e.gas.sheet('ShoppingItems').length, 1);
  const call = e.calls.find(row => row.fn === 'createShopping');
  assert.equal(call.request.payload.productId, e.stock.data.product.productId);
  assert.equal(call.request.payload.unit, '瓶');
});

test('magnet home totals use live tasks and shopping feedback survives re-render but clears after cancellation', async () => {
  const e = await client('home');
  const householdId = e.gas.call('getBootstrap', {}).data.household.householdId;
  e.gas.addRow('Tasks', {taskId: 'chore-new', title: '擦桌子', taskType: 'chore', status: 'open', householdId, version: 1});
  e.gas.addRow('Tasks', {taskId: 'maintenance-new', title: '換濾心', taskType: 'maintenance', status: 'in_progress', householdId, version: 1});
  e.gas.addRow('Tasks', {taskId: 'chore-done', title: '倒垃圾', taskType: 'chore', status: 'done', householdId, version: 1});
  e.api.clear();
  await e.app.render();
  const stats = e.main().querySelector('.stats').children;
  assert.equal(stats[2].querySelector('strong').textContent, '1');
  assert.equal(stats[3].querySelector('strong').textContent, '1');
  assert.equal(e.main().querySelector('.today-card').querySelector('strong').textContent, String(e.gas.call('getHome', {scope: 'all'}).data.items.length));
  await e.button('加入購物').fire('click');
  await flush();
  assert.ok(e.button('已加入'));
  const shopping = e.gas.sheet('ShoppingItems')[0];
  assert.equal(e.gas.call('cancelShopping', request({shoppingId: shopping.shoppingId}, shopping.version)).ok, true);
  e.api.clear();
  await e.app.render();
  assert.ok(e.button('加入購物'));
  assert.ok(!e.button('已加入'));
});

test('inventory category chips preserve search and location, with archived items and history collapsed by default', async () => {
  const e = await client();
  const extra = e.main().querySelectorAll('details').find(node => node.children[0]?.textContent === '更多篩選');
  assert.ok(extra && !extra.open);
  assert.ok(extra.contains(e.field('locationId')));
  assert.ok(extra.querySelectorAll('summary').some(node => node.textContent === '我的操作紀錄與復原'));
  e.field('q').value = '鮮乳';
  e.field('locationId').value = 'fridge';
  await e.button('食品').fire('click');
  await flush();
  const call = e.calls.filter(call => call.fn === 'listProducts').at(-1);
  assert.equal(call.request.q, '鮮乳');
  assert.equal(call.request.category, 'food');
  assert.equal(call.request.locationId, 'fridge');
  assert.equal(call.request.includeArchived, false);
  assert.equal(e.field('q').value, '鮮乳');
  await e.button('包含封存物品').fire('click');
  await flush();
  assert.equal(e.calls.filter(call => call.fn === 'listProducts').at(-1).request.includeArchived, true);
  e.app.state('intake').productId = e.stock.data.product.productId;
  await e.button('＋ 新增物品').fire('click');
  await flush();
  assert.equal(e.app.state('intake').productId, '');
});

test('category day steppers share the existing reminder type, enforce bounds and preserve conflict input', async () => {
  const e = await client('admin');
  let rows = e.main().querySelectorAll('.category-row');
  let food = rows[0];
  const sameType = rows[1].querySelector('select');
  sameType.value = 'food';
  await sameType.fire('change');
  await e.button('+', food).fire('click');
  assert.equal(e.field('food').value, 8);
  assert.equal(rows[1].querySelector('.day-count').textContent, '8');
  const rulesForm = e.field('food').closest('form');
  assert.equal(rulesForm.dataset.dirty, 'true');
  e.field('food').value = 365;
  await e.field('food').fire('input');
  assert.equal(e.button('+', food).disabled, true);
  e.field('food').value = 1;
  await e.field('food').fire('input');
  assert.equal(e.button('−', food).disabled, true);
  await e.button('+', food).fire('click');
  const current = e.gas.call('getBootstrap', {}).data;
  assert.equal(e.gas.call('adminUpdateSettings', request({key: 'rules', value: {expiryWarningDays: {food: 12}}}, current.settingVersions.rules)).ok, true);
  await rulesForm.fire('submit');
  await flush();
  assert.match(rulesForm.textContent, /已保留你的輸入/);
  assert.equal(e.field('food').value, 2);
  assert.equal(food.querySelector('.day-count').textContent, '2');
  await e.button('重新載入最新資料', rulesForm).fire('click');
  await flush();
  assert.equal(e.field('food').value, 2);
  await rulesForm.fire('submit');
  await flush();
  const calls = e.calls.filter(call => call.fn === 'adminUpdateSettings');
  assert.equal(calls.at(-1).request.payload.key, 'rules');
  assert.equal(calls.at(-1).request.payload.value.expiryWarningDays.food, 2);
  assert.equal(calls.at(-1).request.expectedVersion, current.settingVersions.rules + 1);
  assert.equal(e.gas.call('getBootstrap', {}).data.settings.effectiveRules.expiryWarningDays.food, 2);
});

test('location pills expose rename and deletion errors while preserving the original option ID', async () => {
  const e = await client('admin');
  const row = e.main().querySelectorAll('.location-row')[0];
  const editor = row.querySelector('.location-editor');
  assert.equal(editor.hidden, true);
  await row.querySelector('.location-pill').fire('click');
  assert.equal(editor.hidden, false);
  const name = editor.querySelector('input');
  assert.equal(e.document.activeElement, name);
  name.value = '冷藏室';
  await name.fire('input');
  assert.equal(row.querySelector('.location-pill').textContent, '冷藏室');
  const form = name.closest('form');
  await e.button('刪除', row).fire('click');
  await form.fire('submit');
  assert.match(editor.querySelector('.row-error').textContent, /還有 1/);
  assert.equal(editor.hidden, false);
  await e.button('取消刪除', row).fire('click');
  await form.fire('submit');
  await flush();
  const location = e.gas.call('getBootstrap', {}).data.settings.locations.find(option => option.id === 'fridge');
  assert.equal(location.name, '冷藏室');
});

test('home shows the zero-state sentence and does not invent counts when task data fails', async () => {
  const e = await client('home');
  const home = e.gas.call('getHome', {scope: 'all'}).data;
  home.items = [];
  home.summary = {toBuy: 0, expiring: 0, expired: 0, tasksDue: 0};
  e.overrides.getHome = () => envelope(home);
  e.overrides.listTasks = () => envelope([]);
  e.api.clear();
  await e.app.render();
  assert.match(e.main().querySelector('.today-card').textContent, /0件，都處理好了/);
  assert.ok(e.button('新增物品'));
  e.overrides.listTasks = () => ({ok: false, data: null, error: {code: 'UPSTREAM_UNAVAILABLE', message: '待辦資料暫時讀不到'}, meta: {}});
  e.api.clear();
  await e.app.render();
  const stats = e.main().querySelector('.stats').children;
  assert.equal(stats[2].querySelector('strong').textContent, '—');
  assert.equal(stats[3].querySelector('strong').textContent, '—');
  assert.match(e.main().querySelector('.form-errors').textContent, /待辦資料暫時讀不到/);
});
