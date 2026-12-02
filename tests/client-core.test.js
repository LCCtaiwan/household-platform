const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {ROOT} = require('./helpers/gas-env');
function core(extra={}) {const ctx=vm.createContext({console,...extra});new vm.Script(fs.readFileSync(ROOT+'/src/ClientCore.html','utf8').match(/<script>([\s\S]*)<\/script>/)[1]).runInContext(ctx);return ctx;}
test('shopping search joins trimmed product name, brand and model without changing input', () => {
  const c = core().ClientCore;
  const product = Object.freeze({name: ' 鮮乳 ', brand: ' 測試品牌 ', model: ' A1 '});
  assert.equal(c.shoppingSearchKeyword({requestedName: '舊名稱'}, product), '鮮乳 測試品牌 A1');
});
test('shopping search skips blank fields and falls back to requestedName without a product', () => {
  const c = core().ClientCore;
  for (const product of [{name: '鮮乳'}, {name: ' 鮮乳 ', brand: '  ', model: null}]) {
    assert.equal(c.shoppingSearchKeyword({}, product), '鮮乳');
  }
  assert.equal(c.shoppingSearchKeyword({}, {name: '鮮乳', brand: '', model: ' A1 '}), '鮮乳 A1');
  assert.equal(c.shoppingSearchKeyword({requestedName: '  生日蛋糕  '}), '生日蛋糕');
});
test('shopping search encodes special characters once and uses the three exact search URLs', () => {
  const c = core().ClientCore;
  const keyword = c.shoppingSearchKeyword({}, {name: '鮮乳 & 茶', brand: 'A+B', model: '#/%?=款'});
  const encoded = '%E9%AE%AE%E4%B9%B3%20%26%20%E8%8C%B6%20A%2BB%20%23%2F%25%3F%3D%E6%AC%BE';
  const links = JSON.parse(JSON.stringify(c.shoppingSearchLinks(keyword)));
  assert.deepEqual(links, [
    {name: 'PChome', url: 'https://24h.pchome.com.tw/search/?q=' + encoded},
    {name: 'momo', url: 'https://www.momoshop.com.tw/search/searchShop.jsp?keyword=' + encoded},
    {name: '蝦皮', url: 'https://shopee.tw/search?keyword=' + encoded}
  ]);
  for (const link of links) assert.equal([...new URL(link.url).searchParams.values()][0], keyword);
});
test('AC15 auth patterns and missing response use multi-account message; network uses retry',()=>{const c=core().ClientCore;for(const text of ['Authorization required','permission error','PERMISSION_DENIED','ScriptError','We\'re sorry','401','403',null])assert.match(c.classifyRunFailure(text?{message:text}:null).message,/無痕視窗/);assert.equal(c.classifyRunFailure({message:'Network connection lost'}).code,'UPSTREAM_UNAVAILABLE');assert.match(c.classifyRunFailure({message:'offline'}).message,/重試/);});
test('client image validation HEIC 7MB JPEG PNG and request ID uniqueness',()=>{const c=core().ClientCore;assert.match(c.validateImageFile({type:'image/heic',size:10}),/HEIC/);assert.ok(c.validateImageFile({type:'image/jpeg',size:7*1024*1024}));assert.equal(c.validateImageFile({type:'image/jpeg',size:100}),null);assert.equal(c.validateImageFile({type:'image/png',size:100}),null);assert.equal(new Set(Array.from({length:100},()=>c.makeRequestId())).size,100);});
test('client status labels and field checks cover known statuses and calendar dates',()=>{const c=core().ClientCore;for(const code of ['expired','expiring','unknown','lowstock','open','claimed','in_progress','done','cancelled','admin','member','active','disabled','pending','committed','failed','draft','intake','consume','discard','adjust','reversal'])assert.ok(c.statusLabel(code).text.length);assert.equal(c.validDate('2026-02-30'),false);assert.equal(c.validDate('2028-02-29'),true);assert.equal(c.formatDate(''),'未填');const invalid=c.validateFields({quantity:-1});assert.ok(invalid.name&&invalid.quantity&&invalid.locationId);});
test('ApiClient reuses request ID after transport failure, guards double-submit and releases button',async()=>{const calls=[];let resolveRun;const ctx=core({google:{script:{run:{withSuccessHandler(success){return {withFailureHandler(failure){return new Proxy({}, {get:(_,fn)=>req=>{calls.push({fn,req,success,failure});resolveRun={success,failure};}});}};}}}}});new vm.Script(fs.readFileSync(ROOT+'/src/ApiClient.html','utf8').match(/<script>([\s\S]*)<\/script>/)[1]).runInContext(ctx);const button={disabled:false,textContent:'儲存'};const first=ctx.api.call('confirmIntake',{name:'x'},{formKey:'f',button});assert.equal(button.disabled,true);const duplicate=ctx.api.call('confirmIntake',{name:'x'},{formKey:'f',button});assert.equal(first,duplicate);assert.equal(calls.length,1);resolveRun.failure({message:'Network lost'});assert.equal((await first).ok,false);assert.equal(button.disabled,false);assert.equal(button.textContent,'儲存');const second=ctx.api.call('confirmIntake',{name:'x'},{formKey:'f',button});assert.equal(calls[0].req.requestId,calls[1].req.requestId);resolveRun.success({ok:true,data:{},error:null,meta:{}});await second;const third=ctx.api.call('confirmIntake',{}, {formKey:'f'});assert.notEqual(calls[2].req.requestId,calls[1].req.requestId);resolveRun.success({ok:false,data:null,error:{code:'UNAUTHENTICATED',message:'raw'},meta:{}});assert.match((await third).error.message,/無痕視窗/);});
test('ApiClient missing envelope never succeeds or returns stale data',async()=>{const ctx=core({google:{script:{run:{withSuccessHandler(success){return {withFailureHandler(){return {getBootstrap(){success(undefined);}};}};}}}}});new vm.Script(fs.readFileSync(ROOT+'/src/ApiClient.html','utf8').match(/<script>([\s\S]*)<\/script>/)[1]).runInContext(ctx);const r=await ctx.api.call('getBootstrap',{});assert.equal(r.ok,false);assert.equal(r.data,null);assert.match(r.error.message,/無痕視窗/);});

test('multi-account transport errors and empty messages use UPSTREAM_UNAVAILABLE with retained-input advice', () => {
  const c = core().ClientCore;
  const expected = '連不上伺服器。若這個瀏覽器同時登入多個 Google 帳號，請改用無痕視窗只登入一個帳號再試；已填寫的內容會保留。如果你是剛加入的家庭成員，請管理員在後台按「同步試算表共用」。';
  for (const error of [null, undefined, '', {}, {message: null}, {message: ''}, {message: '   '}, new Error(''),
    ...['NetworkError: failed', 'HTTP 500', 'Connection failure', 'ScriptError: failed', 'networkerror'].map(message => ({message}))]) {
    const result = c.classifyRunFailure(error);
    assert.equal(result.code, 'UPSTREAM_UNAVAILABLE');
    assert.equal(result.message, expected);
  }
});

test('explicit auth keeps priority and other transport errors keep the existing generic message', () => {
  const c = core().ClientCore;
  for (const message of ['Authorization required', 'permission denied', '401', '403', 'ScriptError: permission denied']) {
    assert.equal(c.classifyRunFailure({message}).code, 'UNAUTHENTICATED');
    assert.equal(c.classifyRunFailure({message}).message, c.AUTH_MESSAGE);
  }
  for (const message of ['offline', 'Network connection lost', 'Something unexpected']) {
    assert.equal(c.classifyRunFailure({message}).code, 'UPSTREAM_UNAVAILABLE');
    assert.equal(c.classifyRunFailure({message}).message, '連線未完成，請稍後重試。已填寫的內容會保留。如果你是剛加入的家庭成員，請管理員在後台按「同步試算表共用」。');
  }
});
