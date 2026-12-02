/* 全版本共用的合成資料；固定測試時鐘，不代表真實報名。 */
const DEMO_DATA = Object.freeze({
  today: '2026-12-05', timeZone: 'Asia/Taipei',
  announcements: [
    {AnnouncementID:'ANN001',Title:'12/12 工作坊場地改至第二會議室',Category:'重要',Content:'12/12 工作坊的教學示範場地改為第二會議室。請以本公告為準。',PublishAt:'2026-12-03T09:00:00+08:00',ExpiresAt:'2026-12-13T00:00:00+08:00',Pinned:true,Status:'published',EventID:''},
    {AnnouncementID:'ANN002',Title:'GAS 入門工作坊（模擬）',Category:'教育訓練',Content:'教學用合成活動。12/12 09:00–12:00，地點：第二會議室。請於截止日前完成示範報名。',PublishAt:'2026-12-01T09:00:00+08:00',ExpiresAt:'2026-12-13T00:00:00+08:00',Pinned:false,Status:'published',EventID:'EVT001'},
    {AnnouncementID:'ANN003',Title:'年終盤點時程公告',Category:'行政',Content:'教學示範：年終盤點預定 12/20 進行。請留意後續說明。',PublishAt:'2026-12-02T09:00:00+08:00',ExpiresAt:'2026-12-31T23:59:59+08:00',Pinned:false,Status:'published',EventID:''}
  ],
  events: [{EventID:'EVT001',AnnouncementID:'ANN002',StartsAt:'2026-12-12T09:00:00+08:00',EndsAt:'2026-12-12T12:00:00+08:00',RegistrationDeadline:'2026-12-10T23:59:59+08:00',Capacity:3,Status:'open'}],
  registrations: [{RegistrationID:'REG001',EventID:'EVT001',DemoUserID:'DEMO001',RegisteredAt:'2026-12-01T10:00:00+08:00',Status:'active'}, {RegistrationID:'REG002',EventID:'EVT001',DemoUserID:'DEMO002',RegisteredAt:'2026-12-02T10:00:00+08:00',Status:'active'}]
});
if (typeof module !== 'undefined') module.exports = DEMO_DATA;
