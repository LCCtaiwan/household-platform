const { createGasEnv } = require('./gas-env');
let counter = 0;
function request(payload = {}, expectedVersion, requestId = 'req-' + (++counter)) { return { requestId, expectedVersion, payload }; }
function setup(options) { const e = createGasEnv(options); const result = e.call('setupSpreadsheet'); if (!result.ok) throw Error(JSON.stringify(result)); return e; }
function intake(e, extra = {}, requestId) { return e.call('confirmIntake',request({ product:{name:'鮮乳',brand:'測試',category:'food',unit:'瓶',minQuantity:2},batches:[{quantity:3,expiryDate:'2026-12-04',locationId:'fridge'}],source:'manual',...extra },undefined,requestId)); }
function addMember(e,email = 'member@example.com',role = 'member',status = 'active') { const row = {memberId:email,principalRef:email,displayName:email === 'member@example.com' ? '小明' : '家人',role,status,householdId:e.sheet('Members')[0].householdId,version:1}; e.addRow('Members',row); return row; }
module.exports = {request,setup,intake,addMember};
