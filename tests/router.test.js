const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {ROOT}=require('./helpers/gas-env');
function makeApp(call) {
  class Element {
    constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.listeners={};this.classList={add(){},remove(){},toggle(){return false;}};this.hidden=false;this._text='';}
    set textContent(v){this._text=String(v);this.children=[];}
    get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
    get childNodes(){return this.children;}
    append(...nodes){this.children.push(...nodes);}
    replaceChildren(...nodes){this._text='';this.children=[...nodes];}
    setAttribute(k,v){this.attributes[k]=v;}
    getAttribute(k){return this.attributes[k];}
    addEventListener(k,fn){this.listeners[k]=fn;}
    querySelectorAll(){return [];}
  }
  const elements={},events={},historyCalls=[];
  const document={createElement:tag=>new Element(tag),getElementById:id=>elements[id]||(elements[id]=new Element('div')),body:new Element('body')};
  const window={addEventListener(k,fn){events[k]=fn;},confirm:()=>false};
  const ctx=vm.createContext({console,document,window,location:{hash:'#home'},history:{replaceState(){}},api:{call,setViewAs(){}},google:{script:{history:{push(...args){historyCalls.push(['push',...args]);},replace(...args){historyCalls.push(['replace',...args]);},setChangeHandler(fn){events.gasHistory=fn;}}}},setTimeout,clearTimeout});
  for(const file of ['ClientCore','App'])new vm.Script(fs.readFileSync(ROOT+'/src/'+file+'.html','utf8').match(/<script>([\s\S]*)<\/script>/)[1]).runInContext(ctx);
  return {app:ctx.App,elements,events,historyCalls,ctx,window};
}
const boot={ok:true,data:{household:{name:'我的家'},me:{memberId:'me',displayName:'家人',role:'member'},members:[],settings:{locations:[],categories:[]}},error:null,meta:{}};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('AC15 failed re-bootstrap invalidates prior page render and clears stale identity',async()=>{let load=boot;const env=makeApp(async()=>load);let finish;env.app.views.home=async host=>{await new Promise(resolve=>finish=resolve);host.append(env.app.el('h1','舊的家庭資料'));};await env.app.start();load={ok:false,data:null,error:{code:'UNAUTHENTICATED',message:'raw'},meta:{}};await env.app.start();finish();await flush();assert.match(env.elements.main.textContent,/無痕視窗/);assert.ok(!env.elements.main.textContent.includes('舊的家庭資料'));assert.equal(env.elements.identity.textContent,'尚未確認身分');});
test('unsaved intake blocks navigation and refresh; accepted navigation clears dirty state',async()=>{const env=makeApp(async()=>boot);env.app.views.home=async host=>host.append(env.app.el('h1','今日'));env.app.views.intake=async host=>host.append(env.app.el('h1','入庫'));await env.app.start();await flush();env.app.dirty(true);env.app.navigate('intake');assert.equal(env.app.dirty(),true);assert.equal(env.historyCalls.at(-1)[0],'replace');assert.equal(env.historyCalls.at(-1)[1].page,'home');env.elements.refresh.listeners.click();assert.equal(env.app.dirty(),true);env.window.confirm=()=>true;env.app.navigate('intake');await flush();assert.equal(env.app.dirty(),false);assert.match(env.elements.main.textContent,/入庫/);});
test('AC15 forbidden bootstrap has family membership fallback and hides stale navigation',async()=>{const env=makeApp(async()=>({ok:false,data:null,error:{code:'FORBIDDEN',message:'raw'},meta:{}}));await env.app.start();assert.match(env.elements.main.textContent,/你不是這個家庭的成員/);assert.equal(env.elements['desktop-nav'].children.length,0);assert.equal(env.elements['bottom-nav'].children.length,0);});
