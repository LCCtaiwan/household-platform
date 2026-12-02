const {test} = require('node:test');
const assert = require('node:assert/strict');
const {setup} = require('./helpers/fixtures');
const {createClientEnv, flush} = require('./helpers/client-env');

test('shopping shortcuts use safe anchors for active items, product details and unlinked names', async () => {
  const e = createClientEnv(setup(), {page: 'shopping'});
  const items = [
    {shoppingId: 'open', productId: 'milk', requestedName: '舊品名', status: 'open'},
    {shoppingId: 'claimed', requestedName: ' 蛋糕 <草莓> & 茶 ', status: 'claimed'},
    {shoppingId: 'missing', productId: 'missing', requestedName: '找不到物品的需求', status: 'open'},
    {shoppingId: 'done', productId: 'milk', requestedName: '已買回', status: 'done'},
    {shoppingId: 'cancelled', productId: 'milk', requestedName: '已取消', status: 'cancelled'}
  ].map(item => ({quantity: 1, unit: '個', assigneeId: '', version: 1, ...item}));
  const envelope = data => ({ok: true, data, error: null, meta: {}});
  e.overrides.listProducts = () => envelope([{productId: 'milk', name: ' 鮮乳 ', brand: '品牌', model: 'A1'}]);
  e.overrides.listShopping = () => envelope(items);
  await e.app.start();
  await flush();

  const cards = e.main().querySelectorAll('.card').filter(card => card.querySelector('h2'));
  assert.equal(cards.length, 5);
  const keywords = ['鮮乳 品牌 A1', '蛋糕 <草莓> & 茶', '找不到物品的需求'];
  cards.forEach((card, index) => {
    const links = card.querySelectorAll('a');
    assert.equal(links.length, index < 3 ? 3 : 0);
    links.forEach((link, providerIndex) => {
      const provider = ['PChome', 'momo', '蝦皮'][providerIndex];
      assert.equal(link.textContent, provider);
      assert.equal(link.getAttribute('target'), '_blank');
      assert.equal(link.getAttribute('rel'), 'noopener noreferrer');
      assert.equal(link.getAttribute('aria-label'), '在 ' + provider + ' 搜尋 ' + keywords[index]);
      assert.equal([...new URL(link.getAttribute('href')).searchParams.values()][0], keywords[index]);
      assert.equal(Object.keys(link.listeners).length, 0);
    });
  });
  assert.ok(e.calls.every(call => ['getBootstrap', 'getHome', 'listProducts', 'listShopping'].includes(call.fn)));
});
