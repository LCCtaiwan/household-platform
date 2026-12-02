/* 本機與測試共用的純規則。GAS Code.gs 保留對應的後端檢查。 */
const DemoLogic = {
  dateString(value) { return value instanceof Date ? value.toISOString() : String(value ?? ''); },
  search(items, query, category='全部') {
    const q = String(query || '').trim().toLocaleLowerCase('zh-TW');
    return items.filter(a => (category === '全部' || a.Category === category) &&
      (!q || [a.Title,a.Category,a.Content].some(s => String(s).toLocaleLowerCase('zh-TW').includes(q))));
  },
  registration(event, rows, userId, now, enabled=true) {
    const id = String(userId || '').trim().toUpperCase();
    if (!enabled) return {ok:false,reason:'目前暫停報名。'};
    if (!/^DEMO\d{3}$/.test(id)) return {ok:false,reason:'請輸入 DEMO 加三位數字，例如 DEMO003。'};
    if (!event || event.Status !== 'open') return {ok:false,reason:'活動未開放報名。'};
    if (new Date(now).getTime() > new Date(event.RegistrationDeadline).getTime()) return {ok:false,reason:'報名已截止。'};
    if (rows.some(r => r.EventID === event.EventID && r.DemoUserID === id && r.Status === 'active')) return {ok:false,reason:'這個示範 ID 已報名。'};
    if (rows.filter(r => r.EventID === event.EventID && r.Status === 'active').length >= Number(event.Capacity)) return {ok:false,reason:'名額已滿。'};
    return {ok:true,reason:'報名成功。',demoUserId:id};
  }
};
if (typeof module !== 'undefined') module.exports = DemoLogic;
