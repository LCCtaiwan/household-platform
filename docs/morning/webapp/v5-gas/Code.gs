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
  const props=PropertiesService.getScriptProperties();
  if (!props.getProperty('APP_NAME')) props.setProperty('APP_NAME','數位公告與活動平台');
  if (!props.getProperty('REGISTRATION_ENABLED')) props.setProperty('REGISTRATION_ENABLED','true');
  if (!props.getProperty('ADMIN_EMAIL')) props.setProperty('ADMIN_EMAIL','admin@example.invalid');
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
function doGet(e){
  if(e&&e.parameter&&e.parameter.page==='admin'&&!isAdmin())return HtmlService.createHtmlOutput('無權限開啟管理者頁。');
  return HtmlService.createHtmlOutputFromFile('Index').addMetaTag('viewport','width=device-width, initial-scale=1').setTitle('數位公告與活動平台');
}
function isAdmin(){
  const email=Session.getActiveUser().getEmail();
  const allowed=PropertiesService.getScriptProperties().getProperty('ADMIN_EMAIL');
  return !!email&&!!allowed&&email.toLowerCase()===allowed.toLowerCase();
}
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
  const props=PropertiesService.getScriptProperties();
  return {announcements,events,remaining:event?Math.max(0,event.Capacity-rows.filter(r=>r.EventID===event.EventID&&r.Status==='active').length):0,today:SEED.today,registrationEnabled:props.getProperty('REGISTRATION_ENABLED')!=='false',appName:props.getProperty('APP_NAME')||'數位公告與活動平台'};
}
function validId(id,kind){return typeof id==='string'&&new RegExp('^'+kind+'[0-9]{3}$').test(id)}
function register(eventId,demoUserId){
  if (!validId(eventId,'EVT')||!validId(demoUserId,'DEMO')) return {ok:false,reason:'活動或示範 ID 格式不正確。'};
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    if(PropertiesService.getScriptProperties().getProperty('REGISTRATION_ENABLED')==='false')return {ok:false,reason:'目前暫停報名。'};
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
function getAdminData(){
  if(!isAdmin())return {ok:false,reason:'沒有管理者權限。'};
  return {ok:true,registrations:readRows('Registrations')};
}
function safeText(value,max){return typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/^[=+\-@\t\r]/.test(value.trim())&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)}
function publishAnnouncement(input){
  if(!isAdmin())return {ok:false,reason:'沒有管理者權限。'};
  if(!input||!safeText(input.Title,100)||!safeText(input.Content,1000)||!['重要','教育訓練','行政'].includes(input.Category))return {ok:false,reason:'請檢查標題、分類與內容；不可輸入試算表公式。'};
  const dateRe=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  const start=new Date(input.PublishAt+'+08:00').getTime(),end=new Date(input.ExpiresAt+'+08:00').getTime();
  if(!dateRe.test(input.PublishAt)||!dateRe.test(input.ExpiresAt)||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return {ok:false,reason:'請檢查發布與到期時間。'};
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    const rows=readRows('Announcements'),id='ANN'+String(rows.length+1).padStart(3,'0');
    getSs().getSheetByName('Announcements').appendRow([id,input.Title.trim(),input.Category,input.Content.trim(),input.PublishAt+':00+08:00',input.ExpiresAt+':00+08:00',input.Pinned===true,'published','']);
    return {ok:true,reason:'公告已發布。',announcementId:id};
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
