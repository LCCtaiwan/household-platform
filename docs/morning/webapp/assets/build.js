// 由共用資料和同一個版型產生 V1–V5 與離線預覽。執行：node assets/build.js
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const seed=require(path.join(root,'data.js'));
const template=read('assets/template.html'),css=read('assets/app.css'),data=read('data.js'),logic=read('logic.js'),app=read('assets/app.js'),adapter=read('assets/preview-adapter.js');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pretty=iso=>iso.slice(5,10).replace('-','/')+' '+iso.slice(11,16);
function initial(mode){
  const a=seed.announcements[0],event=seed.events[0];
  const pinned=`<div><div class="eyebrow">重要公告・置頂</div><h2>${esc(a.Title)}</h2><p>${esc(a.Content)}</p></div><div class="stamp">場地資訊已更新</div>`;
  const cards=seed.announcements.filter(x=>!x.Pinned).map(x=>{
    const remaining=event.Capacity-seed.registrations.filter(r=>r.EventID===event.EventID&&r.Status==='active').length;
    const eventPanel=x.EventID?`<div class="event-panel"><dl><dt>活動時間</dt><dd>${esc(pretty(event.StartsAt))}–${esc(event.EndsAt.slice(11,16))}</dd><dt>報名截止</dt><dd class="deadline">${esc(pretty(event.RegistrationDeadline))}</dd><dt>剩餘名額</dt><dd>${remaining} / ${event.Capacity}</dd></dl><button class="primary" type="button" disabled>${mode==='v2'?'下一版開放':'報名'}</button></div>`:'';
    return `<article class="card${x.EventID?' feature':''}"><div><div class="meta"><span class="tag">${esc(x.Category)}</span><span>發布 ${esc(x.PublishAt.slice(5,10).replace('-','/'))}</span></div><h3>${esc(x.Title)}</h3><p>${esc(x.Content)}</p></div>${eventPanel}</article>`;
  }).join('');return {pinned,cards};
}
function page(mode,preview=false){
  const {pinned,cards}=initial(mode);
  let out=template.replace('/*INLINE_CSS*/',css).replace('<!--STATIC_PINNED-->',pinned).replace('<!--STATIC_CARDS-->',cards)
    .replace('/*INLINE_DATA*/',data).replace('/*INLINE_LOGIC*/',logic)
    .replace('/*INLINE_ADAPTER*/',preview?adapter:`window.APP_MODE=${JSON.stringify(mode)};`).replace('/*INLINE_APP*/',app);
  if(preview)out=out.replace('</style>',' .preview-bar{background:var(--ink);color:var(--surface);padding:10px 20px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}.preview-bar select{margin-left:6px;padding:5px;border-radius:5px}</style>');
  return out;
}
function v1(){
  const content=seed.announcements.map(a=>{const e=seed.events.find(x=>x.EventID===a.EventID);return `<div><h2>${esc(a.Title)}</h2><p>${esc(a.Content)}　發布：${esc(a.PublishAt)}　到期：${esc(a.ExpiresAt)}</p>${e?`<p>活動：${esc(e.StartsAt)}　截止：${esc(e.RegistrationDeadline)}　名額：${e.Capacity}</p>`:''}<hr></div>`}).join('');
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>數位公告</title><style>body{font-family:"Microsoft JhengHei","Noto Sans TC","PingFang TC",sans-serif;margin:8px;color:#111}h1{font-size:24px}p{line-height:1.35}</style></head><body><h1>公告</h1><hr>${content}</body></html>`;
}
fs.writeFileSync(path.join(root,'v1/index.html'),v1());
for(const mode of ['v2','v3'])fs.writeFileSync(path.join(root,mode,'index.html'),page(mode));
for(const mode of ['v4','v5']){
  const dir=mode+'-gas';fs.writeFileSync(path.join(root,dir,'Index.html'),page(mode));
  const code=read(dir+'/Code.gs');if(code.includes('/*SEED_JSON*/'))fs.writeFileSync(path.join(root,dir,'Code.gs'),code.replace('/*SEED_JSON*/',JSON.stringify(seed)));
}
fs.writeFileSync(path.join(root,'preview/index.html'),page('preview',true));
