// 教學固定時鐘：2026-12-05。正式使用時須改成真實時鐘。
const TEST_NOW = new Date('2026-12-05T12:00:00+08:00');
const SEED = {"today":"2026-12-05","timeZone":"Asia/Taipei","announcements":[{"AnnouncementID":"ANN001","Title":"12/12 工作坊場地改至第二會議室","Category":"重要","Content":"12/12 工作坊的教學示範場地改為第二會議室。請以本公告為準。","PublishAt":"2026-12-03T09:00:00+08:00","ExpiresAt":"2026-12-13T00:00:00+08:00","Pinned":true,"Status":"published","EventID":""},{"AnnouncementID":"ANN002","Title":"GAS 入門工作坊（模擬）","Category":"教育訓練","Content":"教學用合成活動。12/12 09:00–12:00，地點：第二會議室。請於截止日前完成示範報名。","PublishAt":"2026-12-01T09:00:00+08:00","ExpiresAt":"2026-12-13T00:00:00+08:00","Pinned":false,"Status":"published","EventID":"EVT001"},{"AnnouncementID":"ANN003","Title":"年終盤點時程公告","Category":"行政","Content":"教學示範：年終盤點預定 12/20 進行。請留意後續說明。","PublishAt":"2026-12-02T09:00:00+08:00","ExpiresAt":"2026-12-31T23:59:59+08:00","Pinned":false,"Status":"published","EventID":""}],"events":[{"EventID":"EVT001","AnnouncementID":"ANN002","StartsAt":"2026-12-12T09:00:00+08:00","EndsAt":"2026-12-12T12:00:00+08:00","RegistrationDeadline":"2026-12-10T23:59:59+08:00","Capacity":3,"Status":"open"}],"registrations":[{"RegistrationID":"REG001","EventID":"EVT001","DemoUserID":"DEMO001","RegisteredAt":"2026-12-01T10:00:00+08:00","Status":"active"},{"RegistrationID":"REG002","EventID":"EVT001","DemoUserID":"DEMO002","RegisteredAt":"2026-12-02T10:00:00+08:00","Status":"active"}]};
const HEADERS = {
  Announcements:['AnnouncementID','Title','Category','Content','PublishAt','ExpiresAt','Pinned','Status','EventID'],
  Events:['EventID','AnnouncementID','StartsAt','EndsAt','RegistrationDeadline','Capacity','Status'],
  Registrations:['RegistrationID','EventID','DemoUserID','RegisteredAt','Status']
};

function setup() {
  // 只在從試算表「擴充功能 → Apps Script」開啟的編輯器執行。
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('請從目標試算表開啟 Apps Script 後再執行 setup。');
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  const sources={Announcements:SEED.announcements,Events:SEED.events,Registrations:SEED.registrations};
  Object.keys(HEADERS).forEach(name=>{
    let sheet=ss.getSheetByName(name);
    if (!sheet) sheet=ss.insertSheet(name);
    sheet.clearContents();
    const rows=[HEADERS[name]].concat(sources[name].map(item=>HEADERS[name].map(key=>item[key]===undefined?'':item[key])));
    sheet.getRange(1,1,rows.length,HEADERS[name].length).setValues(rows);
  });
  return '已建立合成資料；SHEET_ID 已儲存。';
}
function getSs(){
  const id=PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('缺少 SHEET_ID，請先在編輯器執行 setup。');
  return SpreadsheetApp.openById(id);
}
function doGet(){return HtmlService.createHtmlOutputFromFile('Index').addMetaTag('viewport','width=device-width, initial-scale=1').setTitle('數位公告與活動平台')}
function dateString(value){
  if (value instanceof Date) return new Date(value.getTime()+8*60*60*1000).toISOString().replace('Z','+08:00');
  return String(value===null||value===undefined?'':value);
}
function readRows(name){
  const values=getSs().getSheetByName(name).getDataRange().getValues();
  const headers=values.shift();
  return values.filter(row=>row[0]!=='').map(row=>Object.fromEntries(headers.map((key,i)=>[key,dateString(row[i])])));
}
function getAnnouncements(){
  const announcements=readRows('Announcements').filter(a=>a.Status==='published'&&a.PublishAt.slice(0,10)<=SEED.today&&a.ExpiresAt.slice(0,10)>=SEED.today).map(a=>({...a,Pinned:a.Pinned==='true'}));
  const events=readRows('Events').map(e=>({...e,Capacity:Number(e.Capacity)}));
  const rows=readRows('Registrations');
  const event=events.find(e=>e.EventID==='EVT001');
  return {announcements,events,remaining:event?Math.max(0,event.Capacity-rows.filter(r=>r.EventID===event.EventID&&r.Status==='active').length):0,today:SEED.today,registrationEnabled:true,appName:'數位公告與活動平台'};
}
function validId(id,kind){return typeof id==='string'&&new RegExp('^'+kind+'[0-9]{3}$').test(id)}
function register(eventId,demoUserId){
  if (!validId(eventId,'EVT')||!validId(demoUserId,'DEMO')) return {ok:false,reason:'活動或示範 ID 格式不正確。'};
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    const event=readRows('Events').find(e=>e.EventID===eventId);
    if (!event||event.Status!=='open') return {ok:false,reason:'活動未開放報名。'};
    if (TEST_NOW.getTime()>new Date(event.RegistrationDeadline).getTime()) return {ok:false,reason:'報名已截止。'};
    const rows=readRows('Registrations');
    if (rows.some(r=>r.EventID===eventId&&r.DemoUserID===demoUserId&&r.Status==='active')) return {ok:false,reason:'這個示範 ID 已報名。'};
    if (rows.filter(r=>r.EventID===eventId&&r.Status==='active').length>=Number(event.Capacity)) return {ok:false,reason:'名額已滿。'};
    const newId='REG'+String(rows.length+1).padStart(3,'0');
    getSs().getSheetByName('Registrations').appendRow([newId,eventId,demoUserId,dateString(TEST_NOW),'active']);
    return {ok:true,reason:'報名成功。',registrationId:newId};
  }finally{lock.releaseLock()}
}
function cancelRegistration(eventId,demoUserId){
  if (!validId(eventId,'EVT')||!validId(demoUserId,'DEMO')) return {ok:false,reason:'活動或示範 ID 格式不正確。'};
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    const sheet=getSs().getSheetByName('Registrations'),rows=readRows('Registrations');
    const i=rows.findIndex(r=>r.EventID===eventId&&r.DemoUserID===demoUserId&&r.Status==='active');
    if(i<0)return {ok:false,reason:'找不到有效報名。'};
    sheet.getRange(i+2,5).setValue('cancelled');
    return {ok:true,reason:'已取消示範報名。'};
  }finally{lock.releaseLock()}
}
