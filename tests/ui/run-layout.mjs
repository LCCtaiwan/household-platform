import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';
let playwright;
try { playwright=await import('playwright'); } catch { console.log('SKIPPED: playwright 未安裝，AC13 版面測試未執行');process.exit(0); }
const dir=path.dirname(fileURLToPath(import.meta.url));
const browser=await playwright.chromium.launch({headless:true});
let passed=0;
async function ready(page) {await page.waitForFunction(()=>document.querySelector('#main h1')||document.querySelector('#main .form-errors')||document.querySelector('#main .state h2'));}
async function targets(page,label) {
  await page.evaluate(()=>window.scrollTo(0,0));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),label+' horizontal overflow');
  const elements=page.locator('button,[role=button],a,input,select,textarea,summary');
  for(let i=0;i<await elements.count();i++) {
    const target=elements.nth(i);if(!await target.isVisible())continue;
    const isSkip=await target.evaluate(el=>el.classList.contains('skip')&&el.getBoundingClientRect().bottom<0);if(isSkip)continue;
    await target.evaluate(el=>{const r=el.getBoundingClientRect();if(getComputedStyle(el).position!=='fixed')window.scrollBy(0,r.top+r.height/2-window.innerHeight/2);});
    const info=await target.evaluate(el=>{const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y);return {width:r.width,height:r.height,covered:hit!==el&&!el.contains(hit),text:el.textContent||el.name,input:el.tagName==='INPUT'||el.tagName==='SELECT'||el.tagName==='TEXTAREA',x,y};});
    assert.ok(info.height>=43.9&& (info.input||info.width>=43.9),label+' small target '+JSON.stringify(info));
    assert.ok(!info.covered,label+' covered target '+JSON.stringify(info));
  }
}
try {
  for(const viewport of [{width:390,height:844},{width:1280,height:800}]) {
    const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',err=>errors.push(err.message));page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
    for(const view of ['home','inventory','intake','shopping','tasks','assets','admin']) {
      await page.goto(pathToFileURL(path.join(dir,'dist/harness.html')).href+'?role=admin#'+view);await ready(page);await targets(page,viewport.width+' '+view);await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(dir,'dist',viewport.width+'-'+view+'.png'),fullPage:true});passed++;
    }
    await page.goto(pathToFileURL(path.join(dir,'dist/harness.html')).href+'?role=admin&page=admin');
    await ready(page);
    assert.equal(await page.locator('#admin-context').isVisible(),true);
    await targets(page,viewport.width+' admin query');
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new Error('denied'))}}));
    for(const label of ['後台網址','家人用網址']) {
      await page.getByRole('button',{name:'複製'+label,exact:true}).click();
      assert.ok(await page.locator('.app-url').inputValue());
      await targets(page,viewport.width+' copy fallback '+label);
    }
    await page.getByRole('link',{name:'回到家用畫面',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#admin-context').hidden&&document.querySelector('.home-head'));
    assert.equal(new URL(page.url()).searchParams.get('page'),'home');
    await page.reload();await ready(page);
    assert.equal(await page.locator('#admin-context').isVisible(),false);
    await page.goto(pathToFileURL(path.join(dir,'dist/harness.html')).href+'?role=member&page=admin');
    await ready(page);
    assert.equal(await page.locator('#admin-context').isVisible(),false);
    assert.equal(new URL(page.url()).searchParams.get('page'),'home');
    assert.ok((await page.locator('#toast').textContent()).includes('這個網址只有管理員能用'));
    await page.goto(pathToFileURL(path.join(dir,'dist/harness.html')).href+'?role=admin#home');
    await ready(page);
    await page.locator('.avatar-menu>summary').click();
    await targets(page,viewport.width+' avatar menu');
    await page.getByRole('button',{name:'切換成家人視角',exact:true}).click();
    await page.waitForFunction(()=>App.boot()?.me.role==='member'&&document.querySelector('#main h1'));
    assert.equal(await page.locator('#view-as-banner').isVisible(),true);
    assert.equal(await page.locator('.nav-admin').count(),0);
    await page.goto(pathToFileURL(path.join(dir,'dist/harness.html')).href+'?role=admin&page=admin');
    await page.waitForFunction(()=>App.boot()?.me.role==='member'&&document.querySelector('#main h1'));
    assert.equal(await page.locator('#admin-context').isVisible(),false);
    assert.equal(new URL(page.url()).searchParams.get('page'),'home');
    for(const view of ['home','inventory','intake','shopping','tasks','assets']) {
      await page.evaluate(view=>App.navigate(view),view);
      await ready(page);
      await targets(page,viewport.width+' preview '+view);
    }
    await page.reload();
    await page.waitForFunction(()=>App.boot()?.me.role==='member'&&document.querySelector('#main h1'));
    assert.equal(await page.locator('#view-as-banner').isVisible(),true);
    await page.getByRole('button',{name:'切回管理員',exact:true}).click();
    await page.waitForFunction(()=>App.boot()?.me.role==='admin'&&document.querySelector('#main h1'));
    assert.equal(await page.locator('#view-as-banner').isVisible(),false);
    assert.ok(await page.locator('.nav-admin').count()>0);
    assert.deepEqual(errors,[],viewport.width+' console errors');await page.close();
  }
  console.log('PASS: AC13 '+passed+' page/viewport layouts plus preview switching, reload and six member pages; no overflow, small targets, covered controls or console errors.');
}finally{await browser.close();}
