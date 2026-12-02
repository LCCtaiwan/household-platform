const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = path.resolve(__dirname, '../../src');
let checked = 0;
const publicNames = [];
for (const name of fs.readdirSync(src)) {
  const text = fs.readFileSync(path.join(src, name), 'utf8');
  if (name.endsWith('.gs')) {
    new vm.Script(text, { filename: name }); checked++;
    for (const m of text.matchAll(/^function\s+(\w+)\s*\(/gm)) if (!m[1].endsWith('_')) publicNames.push(m[1]);
  }
  if (name.endsWith('.html')) {
    for (const m of text.matchAll(/include\(['"]([^'"]+)['"]\)/g)) if (!fs.existsSync(path.join(src, m[1] + '.html'))) throw Error('Missing include: ' + m[1]);
    for (const m of text.replace(/<\?[\s\S]*?\?>/g, '').matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(m[1], { filename: name });
  }
}
JSON.parse(fs.readFileSync(path.join(src, 'appsscript.json')));
const ctx = vm.createContext({});
if (fs.existsSync(path.join(src, 'Config.gs'))) {
  new vm.Script(fs.readFileSync(path.join(src, 'Config.gs'), 'utf8')).runInContext(ctx);
  const allowed = [...Object.keys(ctx.API_REGISTRY), 'doGet', 'include', 'setupSpreadsheet', 'seedDemoData'];
  for (const name of publicNames) if (!allowed.includes(name)) throw Error('Unexpected public function: ' + name);
  for (const name of Object.keys(ctx.API_REGISTRY)) if (!publicNames.includes(name)) throw Error('Missing API: ' + name);
}
console.log('PASS: ' + checked + ' GAS files; HTML scripts, includes, manifest and public allowlist verified.');
