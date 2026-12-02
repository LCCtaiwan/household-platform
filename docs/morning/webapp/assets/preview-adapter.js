// 只供離線截圖：假的 google.script.run，絕不連線 Google。
window.APP_MODE=new URLSearchParams(location.search).get('version')==='v5'?'preview-v5':'preview-v4';
let previewRows=JSON.parse(JSON.stringify(DEMO_DATA.registrations));
let previewAnnouncements=JSON.parse(JSON.stringify(DEMO_DATA.announcements));
window.resetPreview=()=>{previewRows=JSON.parse(JSON.stringify(DEMO_DATA.registrations));previewAnnouncements=JSON.parse(JSON.stringify(DEMO_DATA.announcements))};
function scenario(){return document.getElementById('scenario')?.value||'success'}
function response(name,args){
  const s=scenario(),event=DEMO_DATA.events[0];
  if(s==='failure'&&name!=='getAnnouncements')throw new Error('模擬後端失敗：請稍後再試。');
  if(name==='getAnnouncements')return {announcements:previewAnnouncements,events:DEMO_DATA.events,remaining:s==='full'?0:Math.max(0,3-previewRows.filter(r=>r.Status==='active').length),today:DEMO_DATA.today,registrationEnabled:true,appName:'數位公告與活動平台'};
  if(name==='register'){
    if(s==='duplicate')return {ok:false,reason:'這個示範 ID 已報名。'};
    if(s==='full')return {ok:false,reason:'名額已滿。'};
    const result=DemoLogic.registration(event,previewRows,args[1],DEMO_DATA.today+'T12:00:00+08:00');
    if(result.ok)previewRows.push({RegistrationID:'REG'+String(previewRows.length+1).padStart(3,'0'),EventID:args[0],DemoUserID:result.demoUserId,RegisteredAt:DEMO_DATA.today+'T12:00:00+08:00',Status:'active'});
    return result;
  }
  if(name==='cancelRegistration'){const row=previewRows.find(r=>r.EventID===args[0]&&r.DemoUserID===args[1]&&r.Status==='active');if(!row)return {ok:false,reason:'找不到有效報名。'};row.Status='cancelled';return {ok:true,reason:'已取消示範報名。'}}
  if(name==='getAdminData')return {ok:true,registrations:previewRows};
  if(name==='publishAnnouncement'){const id='ANN'+String(previewAnnouncements.length+1).padStart(3,'0');previewAnnouncements.push({AnnouncementID:id,...args[0],PublishAt:args[0].PublishAt+':00+08:00',ExpiresAt:args[0].ExpiresAt+':00+08:00',Status:'published',EventID:''});return {ok:true,reason:'公告已發布。'}}
  throw new Error('未知的示範方法');
}
function runner(success,failure){return new Proxy({withFailureHandler(fn){return runner(success,fn)}},{get(target,key){if(key==='withFailureHandler')return target.withFailureHandler;return (...args)=>setTimeout(()=>{try{success(response(key,args))}catch(e){failure(e)}},350)}})}
window.google={script:{run:{withSuccessHandler(fn){return runner(fn,()=>{})}}}};
document.addEventListener('DOMContentLoaded',()=>{
  const bar=document.createElement('div');bar.className='preview-bar';
  bar.innerHTML='<strong>模擬，非真實 GAS</strong> <label>畫面版本 <select id="version"><option value="v4">V4 使用者</option><option value="v5">V5 管理者</option></select></label> <label>回應情境 <select id="scenario"><option value="success">成功</option><option value="failure">失敗</option><option value="full">滿額</option><option value="duplicate">重複</option></select></label>';
  document.body.prepend(bar);
  const params=new URLSearchParams(location.search);bar.querySelector('#version').value=params.get('version')==='v5'?'v5':'v4';
  bar.querySelector('#version').addEventListener('change',e=>{location.href='?version='+e.target.value+(e.target.value==='v5'?'&page=admin':'')});
  bar.querySelector('#scenario').addEventListener('change',()=>{if(window.resetPreview)window.resetPreview();location.hash='scenario-changed';window.dispatchEvent(new Event('preview-refresh'))});
});
