const test = require('node:test');
const assert = require('node:assert/strict');
const { mailEnv } = require('./helpers/mail-env');
const { intake, request, addMember } = require('./helpers/fixtures');

function add(e, name, date, category = 'food') {
  const result = intake(e, {
    product: { name, category, unit: '瓶', minQuantity: 2 },
    batches: [{ quantity: 1, expiryDate: date, locationId: 'fridge' }]
  });
  assert.equal(result.ok, true);
  return result.data;
}

test('expiry email matches home at yesterday, today and day 7/8; reads do not change sheets', () => {
  const e = mailEnv();
  add(e, '昨天到期', '2026-11-30');
  add(e, '今天到期', '2026-12-01');
  add(e, '第七天到期', '2026-12-08');
  add(e, '第八天到期', '2026-12-09');
  add(e, '沒有效期', '');
  const empty = add(e, '庫存為零', '2026-11-30');
  assert.equal(e.call('adjustBatch', request({ batchId: empty.batches[0].batchId, newQuantity: 0 }, 1)).ok, true);
  const archived = add(e, '已封存', '2026-11-30');
  assert.equal(e.call('archiveProduct', request({ productId: archived.product.productId }, 1)).ok, true);
  const home = e.call('getHome', {}).data.summary;
  const before = JSON.stringify(e.spreadsheet.getSheets().map(s => s.rows));
  const result = e.send();
  assert.equal(result.expired, 1);
  assert.equal(result.expiring, 2);
  assert.equal(result.count, home.expired + home.expiring);
  const [mail] = e.delivery.mails;
  assert.equal(mail.to, 'admin@example.com');
  assert.match(mail.body, /【已過期】\n・昨天到期（到期 2026-11-30）/);
  assert.match(mail.body, /【即期】\n・今天到期（到期 2026-12-01）/);
  for (const name of ['第八天到期', '沒有效期', '庫存為零', '已封存', '低庫存']) assert.doesNotMatch(mail.body, new RegExp(name));
  assert.equal(JSON.stringify(e.spreadsheet.getSheets().map(s => s.rows)), before);
  assert.equal(e.lock.acquired, e.lock.released);
});

test('all categories use their existing warning windows', () => {
  const e = mailEnv();
  add(e, '藥品三十天', '2026-12-31', 'medicine');
  add(e, '藥品三十一天', '2027-01-01', 'medicine');
  add(e, '日用品三十天', '2026-12-31', 'daily');
  add(e, '其他十四天', '2026-12-15', 'other');
  add(e, '其他十五天', '2026-12-16', 'other');
  assert.equal(e.send().count, 3);
  assert.doesNotMatch(e.delivery.mails[0].body, /三十一天|十五天/);
});

test('custom warning setting is read fresh and used by the email', () => {
  const e = mailEnv();
  add(e, '五天後到期', '2026-12-06');
  e.call('getHome', {});
  const sheet = e.spreadsheet.getSheetByName('Settings');
  const row = sheet.rows.find(r => r[0] === 'rules');
  row[1] = JSON.stringify({ expiryWarningDays: { food: 3 } });
  assert.equal(e.send().reason, 'NOTHING_TO_SEND');
  assert.equal(e.delivery.mails.length, 0);
});

test('different batches of the same product remain separate reminders', () => {
  const e = mailEnv();
  assert.equal(intake(e, { batches: [
    { quantity: 1, expiryDate: '2026-12-01', locationId: 'fridge' },
    { quantity: 1, expiryDate: '2026-12-03', locationId: 'fridge' }
  ] }).ok, true);
  assert.equal(e.send().count, 2);
  assert.equal(e.delivery.mails[0].body.match(/・鮮乳/g).length, 2);
});

test('low stock alone does not send; an empty run does not prevent a later email', () => {
  const e = mailEnv();
  add(e, '缺貨但無效期', '');
  assert.equal(e.send().reason, 'NOTHING_TO_SEND');
  assert.equal(e.props.EXPIRY_MAIL_LAST_SENT_DATE, undefined);
  add(e, '今天有新增', '2026-12-01');
  assert.equal(e.send().sent, true);
  assert.equal(e.delivery.mails.length, 1);
});

test('normal repeats send once per Taipei day; unresolved items are mailed tomorrow', () => {
  const e = mailEnv({ now: '2026-12-01T15:59:00Z' });
  add(e, '今天到期', '2026-12-01');
  assert.equal(e.send().date, '2026-12-01');
  assert.equal(e.send().reason, 'ALREADY_SENT');
  assert.equal(e.delivery.mails.length, 1);
  e.setNow('2026-12-01T16:01:00Z');
  assert.equal(e.send().date, '2026-12-02');
  assert.match(e.delivery.mails[1].body, /【已過期】/);
  assert.equal(e.delivery.mails.length, 2);
});

test('a time-trigger context with no active user can mail as the effective owner', () => {
  const e = mailEnv();
  add(e, '排程測試', '2026-12-01');
  e.setUser('');
  e.context.Session.getEffectiveUser = () => ({ getEmail: () => 'admin@example.com' });
  assert.equal(e.send().sent, true);
  assert.equal(e.delivery.mails[0].to, 'admin@example.com');
});

test('non-owner administrators and missing effective identity cannot send', () => {
  for (const email of ['member@example.com', '']) {
    const e = mailEnv();
    add(e, '權限測試', '2026-12-01');
    addMember(e, 'member@example.com', 'admin');
    e.setUser(email);
    assert.throws(e.send, /只有試算表擁有者/);
    assert.equal(e.delivery.mails.length, 0);
    assert.equal(e.props.EXPIRY_MAIL_LAST_SENT_DATE, undefined);
    assert.equal(e.lock.acquired, e.lock.released);
  }
});

test('missing owner, initialization or active owner membership fails visibly', () => {
  for (const condition of ['owner', 'initialization', 'membership']) {
    const e = mailEnv();
    if (condition === 'owner') e.spreadsheet.getOwner = () => null;
    if (condition === 'initialization') e.spreadsheet.getSheetByName('Settings').rows.splice(1);
    if (condition === 'membership') e.spreadsheet.getSheetByName('Members').rows[1][4] = 'inactive';
    assert.throws(e.send, /擁有者|初始化/);
    assert.equal(e.delivery.mails.length, 0);
    assert.equal(e.lock.acquired, e.lock.released);
  }
});

test('recipient is always the owner, even when extra arguments are supplied', () => {
  const e = mailEnv();
  add(e, '收件人測試', '2026-12-01');
  e.context.sendExpiryReminder({ to: 'stranger@example.com' });
  assert.equal(e.delivery.mails[0].to, 'admin@example.com');
});

test('mail failure leaves the date unset and allows a normal retry', () => {
  const e = mailEnv();
  add(e, '重試測試', '2026-12-01');
  e.delivery.failure = '模擬寄信服務失敗';
  assert.throws(e.send, /模擬寄信服務失敗/);
  assert.equal(e.props.EXPIRY_MAIL_LAST_SENT_DATE, undefined);
  e.delivery.failure = '';
  assert.equal(e.send().sent, true);
  assert.equal(e.delivery.mails.length, 1);
  assert.equal(e.lock.acquired, e.lock.released);
});

test('exhausted mail quota does not send or mark success', () => {
  const e = mailEnv();
  add(e, '額度測試', '2026-12-01');
  e.delivery.quota = 0;
  assert.throws(e.send, /寄信額度已用完/);
  assert.equal(e.delivery.mails.length, 0);
  assert.equal(e.props.EXPIRY_MAIL_LAST_SENT_DATE, undefined);
});

test('lock contention fails before sending', () => {
  const e = mailEnv();
  add(e, '鎖定測試', '2026-12-01');
  e.lock.waitLock = () => { throw new Error('Lock timeout'); };
  assert.throws(e.send, /另一個效期寄信作業/);
  assert.equal(e.delivery.mails.length, 0);
});

test('a second overlapping invocation cannot send another email', () => {
  const e = mailEnv();
  add(e, '同時執行測試', '2026-12-01');
  const wait = e.lock.waitLock.bind(e.lock);
  e.lock.waitLock = ms => { if (e.lock.held) throw new Error('Lock timeout'); wait(ms); };
  const send = e.context.MailApp.sendEmail;
  e.context.MailApp.sendEmail = mail => {
    assert.throws(e.send, /另一個效期寄信作業/);
    send(mail);
  };
  assert.equal(e.send().sent, true);
  assert.equal(e.delivery.mails.length, 1);
});

test('date-record failure after sending reports possible delivery, not safe-to-retry success', () => {
  const e = mailEnv();
  add(e, '寄後中斷測試', '2026-12-01');
  e.context.PropertiesService.getScriptProperties = () => ({
    getProperty: () => null,
    setProperty() { throw new Error('模擬記錄失敗'); }
  });
  assert.throws(e.send, /已送交寄信服務.*勿直接重試/);
  assert.equal(e.delivery.mails.length, 1);
  assert.equal(e.lock.acquired, e.lock.released);
});
