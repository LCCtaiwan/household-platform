const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '../..');
function createGasEnv(options = {}) {
  let email = options.email === undefined ? 'admin@example.com' : options.email;
  let now = options.now || '2026-12-01T10:00:00+08:00';
  const reads = {};
  const sheets = new Map(), props = { ...options.scriptProps }, cache = new Map(), calls = [], failures = new Map();
  const lock = { acquired: 0, released: 0, held: false,
    waitLock(ms) { this.lastWait = ms; if (options.lockBehavior === 'timeout') throw Error('Lock timeout'); this.acquired++; this.held = true; },
    tryLock(ms) { try { this.waitLock(ms); return true; } catch { return false; } },
    releaseLock() { this.released++; this.held = false; }, hasLock() { return this.held; } };
  function write(name) { const failure = failures.get(name); if (failure && --failure.n === 0) { failures.delete(name); throw Error('Injected write failure: ' + name); } }
  class Sheet {
    constructor(name) { this.name = name; this.rows = []; this.frozenRows = 0; this.formats = []; }
    getName() { return this.name; }
    getLastRow() { let n = this.rows.length; while (n && this.rows[n - 1].every(x => x === '' || x == null)) n--; return n; }
    getLastColumn() { return Math.max(0, ...this.rows.map(x => x.length)); }
    getRange(r, c, nr = 1, nc = 1) { const sheet = this; return {
      getValues() { reads[sheet.name] = (reads[sheet.name] || 0) + 1; return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => sheet.rows[r + i - 1]?.[c + j - 1] ?? '')); },
      setValues(values) { write(sheet.name); for (let i = 0; i < nr; i++) { sheet.rows[r + i - 1] ||= []; for (let j = 0; j < nc; j++) sheet.rows[r + i - 1][c + j - 1] = values[i][j]; } return this; },
      setValue(value) { return this.setValues([[value]]); },
      setNumberFormat(format) { sheet.formats.push({ r, c, nr, nc, format }); return this; }
    }; }
    appendRow(values) { this.getRange(this.getLastRow() + 1, 1, 1, values.length).setValues([values]); return this; }
    getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
    setFrozenRows(n) { this.frozenRows = n; return this; }
    getMaxRows() { return 1000; }
  }
  const editors = new Set(options.editors || []), viewers = new Set(options.viewers || []), sharingCalls = [];
  const ownerEmail = options.owner === undefined ? 'admin@example.com' : options.owner;
  const user = value => ({getEmail: () => value});
  const sharingFailures = new Map();
  function share(method, address) {
    sharingCalls.push({method, email: address});
    const failure = sharingFailures.get(method);
    if (failure && --failure.n === 0) { sharingFailures.delete(method); throw Error(failure.message); }
  }
  const spreadsheet = { getId: () => 'fake-sheet', getSheetByName: name => sheets.get(name) || null, insertSheet(name) { const s = new Sheet(name); sheets.set(name, s); return s; }, getSheets: () => [...sheets.values()],
    getOwner() { share('getOwner'); return ownerEmail === null ? null : user(ownerEmail); },
    getEditors() { share('getEditors'); return [...editors].map(user); },
    getViewers() { share('getViewers'); return [...viewers].map(user); },
    addEditor(address) { share('addEditor', address); editors.add(address); viewers.delete(address); return this; },
    removeEditor(address) { share('removeEditor', address); if (address === ownerEmail) throw Error('Cannot remove owner'); editors.delete(address); viewers.delete(address); return this; },
    addViewer(address) { share('addViewer', address); viewers.add(address); return this; }
  };
  function formatDate(date, tz, pattern) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset' }).formatToParts(date).map(p => [p.type, p.value]));
    const tokens = { yyyy: parts.year, MM: parts.month, dd: parts.day, HH: parts.hour, mm: parts.minute, ss: parts.second, XXX: parts.timeZoneName.replace('GMT', '') || 'Z' };
    return pattern.replace(/'([^']*)'|yyyy|XXX|MM|dd|HH|mm|ss/g, (m, literal) => literal === undefined ? tokens[m] : literal);
  }
  const html = name => { const result = { content: fs.readFileSync(path.join(ROOT, 'src', name + '.html'), 'utf8'), evaluate() { this.content = this.content.replace(/<\?= initialPage \?>/g, this.initialPage); return this; }, setTitle() { return this; }, addMetaTag() { return this; }, getContent() { return this.content; } }; return result; };
  const context = vm.createContext({ console, Date, JSON, Math, isFinite,
    SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet, openById: () => spreadsheet },
    LockService: { getScriptLock: () => lock }, Session: { getActiveUser: () => ({ getEmail: () => email }), getEffectiveUser: () => user(options.effectiveEmail || email), getScriptTimeZone: () => 'Asia/Taipei' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty(k, v) { props[k] = v; return this; } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    UrlFetchApp: { fetch(url, params) { calls.push({ url, params }); if (!options.fetchHandler) throw Error('No fake response'); const r = options.fetchHandler(url, params); return { getResponseCode: () => r.code, getContentText: () => typeof r.body === 'string' ? r.body : JSON.stringify(r.body) }; } },
    Utilities: { formatDate, getUuid: () => crypto.randomUUID(), base64Decode: x => [...Buffer.from(x, 'base64')], base64Encode: x => Buffer.from(x).toString('base64'), sleep() {} },
    HtmlService: { createTemplateFromFile: html, createHtmlOutputFromFile: html }
  });
  context.ScriptApp = {getService: () => ({getUrl: () => options.appUrl === undefined ? 'https://script.google.com/macros/s/test-deployment/exec' : options.appUrl})};
  for (const file of fs.readdirSync(path.join(ROOT, 'src')).filter(x => x.endsWith('.gs')).sort()) new vm.Script(fs.readFileSync(path.join(ROOT, 'src', file), 'utf8'), { filename: file }).runInContext(context);
  context.now_ = () => new Date(now);
  return { context, spreadsheet, lock, calls, props, cache, reads, editors, viewers, sharingCalls,
    failSharing(method, message = 'Sharing permission denied', n = 1) { sharingFailures.set(method, {message, n}); },
    call: (fn, req) => JSON.parse(JSON.stringify(context[fn](req))),
    sheet(name) { const s = sheets.get(name); if (!s || !s.rows.length) return []; const [headers, ...rows] = s.rows; return rows.filter(r => r.some(x => x !== '' && x != null)).map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']))); },
    setUser(value) { email = value; }, setNow(value) { now = value; },
    failWrite(name, n = 1) { failures.set(name, { n }); },
    addRow(name, object) { const s = sheets.get(name); s.appendRow(s.rows[0].map(h => object[h] ?? '')); context.invalidateRows_(name); }
  };
}
module.exports = { createGasEnv, ROOT };
