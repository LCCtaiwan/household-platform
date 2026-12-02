const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {ROOT,createGasEnv}=require('./helpers/gas-env');
const src=ROOT+'/src';
test('every literal client API is registered and public function allowlist matches',()=>{
  const e=createGasEnv(),names=Object.keys(e.context.API_REGISTRY),publicNames=[];
  for(const file of fs.readdirSync(src)){
    const text=fs.readFileSync(src+'/'+file,'utf8');
    if(file.endsWith('.gs'))for(const m of text.matchAll(/^function\s+(\w+)\s*\(/gm))if(!m[1].endsWith('_'))publicNames.push(m[1]);
    if(file.endsWith('.html'))for(const pattern of [/api\.call\(\s*['"]([^'"]+)['"]/g,/App\.(?:bind|act)\([^,]+,\s*['"]([^'"]+)['"]/g])for(const m of text.matchAll(pattern))assert.ok(names.includes(m[1]),m[1]);
  }
  assert.deepEqual(publicNames.sort(),[...names,'doGet','include','setupSpreadsheet','seedDemoData'].sort());
});
test('no API key, unsafe data HTML assignment or unresolved include in source',()=>{for(const file of fs.readdirSync(src)){const text=fs.readFileSync(src+'/'+file,'utf8');assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(text));if(file.endsWith('.html')){assert.ok(!/\.innerHTML\s*=/.test(text),file);for(const m of text.matchAll(/include\(['"]([^'"]+)['"]\)/g))assert.ok(fs.existsSync(src+'/'+m[1]+'.html'));}}});
test('manifest uses Plan A required timezone and scopes; UI language and photo input basics',()=>{const m=JSON.parse(fs.readFileSync(src+'/appsscript.json'));assert.equal(m.timeZone,'Asia/Taipei');assert.deepEqual(m.webapp,{executeAs:'USER_ACCESSING',access:'ANYONE'});for(const scope of ['spreadsheets','script.external_request','userinfo.email'])assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/'+scope));const intake=fs.readFileSync(src+'/ViewIntake.html','utf8');assert.ok(intake.includes("f.accept='image/*'"));assert.ok(intake.includes("f.setAttribute('capture','environment')"));});
