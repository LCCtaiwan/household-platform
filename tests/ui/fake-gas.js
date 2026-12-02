(function(){
  var params=new URLSearchParams(location.search),role=params.get('role')||'admin',counter=0,changes=[];
  var members=[{memberId:'me',email:'demo@example.com',displayName:'林小明與家人的超長中文顯示名稱，用來確認手機排版不會溢出',role:role},{memberId:'other',displayName:'王家人',role:'member'}];
  var settings={householdName:'一起生活的家',categories:[{id:'food',name:'食品',ruleCategory:'food'},{id:'daily',name:'日用品',ruleCategory:'daily'},{id:'medicine',name:'藥品',ruleCategory:'medicine'},{id:'other',name:'其他',ruleCategory:'other'}],locations:[{id:'fridge',name:'冰箱'},{id:'freezer',name:'冷凍庫'},{id:'storage',name:'儲藏櫃'},{id:'bathroom',name:'浴室'},{id:'kitchen',name:'廚房'}],rules:{},effectiveRules:{expiryWarningDays:{food:7,medicine:30,daily:30,other:14},taskWindowDays:3},sources:{barcode:true,photo:true},photoMaxBytes:6291456};
  var products=[{productId:'milk',name:'鮮乳與家庭共用的超長中文品名測試，包含不同效期與不同儲存位置的批次',brand:'示範品牌',model:'',barcode:'12345678',category:'food',unit:'瓶',minQuantity:2,physicalQty:15,availableQty:14,lowStock:false,version:1,batches:Array.from({length:8},function(_,i){return {batchId:'batch'+i,productId:'milk',quantity:i?2:1,expiryDate:i===7?'':'2026-12-'+String(i+1).padStart(2,'0'),locationId:i%2?'freezer':'fridge',purchaseDate:'2026-12-01',expiryStatus:i===7?'unknown':i===0?'expired':'expiring',version:1};})},{productId:'soap',name:'洗衣精',brand:'',category:'daily',unit:'瓶',minQuantity:2,physicalQty:1,availableQty:1,lowStock:true,version:1,batches:[{batchId:'soapBatch',productId:'soap',quantity:1,expiryDate:'',locationId:'storage',expiryStatus:'unknown',version:1}]}];
  var shopping=[{shoppingId:'s1',productId:'milk',requestedName:'全家一起買的鮮乳與超長購物需求名稱，確認窄螢幕也能完整閱讀',quantity:2,unit:'瓶',status:'open',assigneeId:'',version:1},{shoppingId:'s2',productId:'soap',requestedName:'洗衣精',quantity:1,unit:'瓶',status:'claimed',assigneeId:'me',version:1},{shoppingId:'s3',productId:'',requestedName:'生日蛋糕',quantity:1,unit:'個',status:'done',assigneeId:'other',version:2}];
  var tasks=[{taskId:'t1',title:'更換飲水機濾心並清理週邊設備的超長家庭待辦名稱',taskType:'maintenance',sourceId:'a1',dueDate:'2026-12-06',assigneeId:'',status:'open',version:1},{taskId:'t2',title:'清理冰箱',taskType:'chore',dueDate:'2026-12-02',assigneeId:'me',status:'in_progress',version:1},{taskId:'t3',title:'倒垃圾',taskType:'chore',dueDate:'2026-12-01',assigneeId:'other',status:'done',version:2}];
  var assets=[{assetId:'a1',productId:'',name:'飲水機濾心',locationId:'storage',warrantyEndDate:'2027-12-01',nextMaintenanceDate:'2026-12-06',intervalMonths:6,version:1,maintenanceLogs:[{completedDate:'2026-06-06',note:'更換濾心，清潔儲水桶。'}],tasks:tasks.filter(function(t){return t.sourceId==='a1';})}];
  var audit=[{operationId:'op1',actorId:'me',action:'confirmIntake',status:'committed',time:'2026-12-01T10:00:00+08:00',beforeJson:'[]',afterJson:JSON.stringify({changes:[{sheet:'Batches',after:products[0].batches[0]}]})}];
  var fixtures={getBootstrap:{me:members[0],household:{householdId:'home',name:settings.householdName},settings:settings,settingVersions:{householdName:1,categories:1,locations:1,rules:1,sources:1,photoMaxBytes:1},members:members},getHome:{summary:{toBuy:2,expiring:1,expired:1,tasksDue:1},items:[{kind:'batch',refId:'batch0',title:products[0].name,statusCode:'expired',statusText:'已過期',dueDate:'2026-11-30',assignee:'',version:1},{kind:'lowstock',refId:'soap',title:'洗衣精',statusCode:'lowstock',statusText:'低庫存',dueDate:'',assignee:'',version:1,unit:'瓶'},{kind:'shopping',refId:'s1',title:shopping[0].requestedName,statusCode:'open',statusText:'未認領',dueDate:'',assignee:'',version:1}],progress:[{memberId:'me',displayName:members[0].displayName,done:3,active:1},{memberId:'other',displayName:'王家人',done:1,active:2}]},listProducts:products,listShopping:shopping,listTasks:tasks,listAssets:assets,adminListMembers:members.map(function(m){return Object.assign({principalRef:m.memberId+'@example.com',status:'active',version:1,shared:m.memberId==='me'},m);}),listAudit:audit,lookupBarcode:{found:false},parseImageDraft:{name:'測試鮮乳',brand:'示範品牌',quantity:1,unit:'瓶',expiryDateRaw:'2026/12/08',expiryDate:'2026-12-08',manufactureDateRaw:null,lotNumber:null,needsConfirmation:['manufactureDateRaw','lotNumber'],rawText:'這是模擬辨識文字，並未呼叫外部服務。',source:'gemini',status:'draft'}};
  function envelope(data,req){return {ok:true,data:data,error:null,meta:{requestId:req&&req.requestId||null,version:1,replayed:false,serverTime:'2026-12-01T10:00:00+08:00'}};}
  function error(code,message,details){return {ok:false,data:null,error:{code:code,message:message,details:details},meta:{requestId:null,version:null,replayed:false,serverTime:'2026-12-01T10:00:00+08:00'}};}
  var harness={fixtures:fixtures,calls:[],overrides:{},failure:null,delay:12,empty:false};window.Harness=harness;
  function invoke(fn,req){
    if(params.get('error')&&fn==='getBootstrap')return error(params.get('error'),'模擬帳號錯誤');
    var effectiveRole=role==='admin'&&req.viewAs==='member'?'member':role;
    if(effectiveRole!=='admin'&&(/^admin/.test(fn)||fn==='getAppUrls'))return error('FORBIDDEN','只有管理者可以使用');
    if(fn==='getAppUrls')return envelope({app:'https://script.google.com/macros/s/demo/exec',admin:'https://script.google.com/macros/s/demo/exec?page=admin'},req);
    if(harness.overrides[fn])return typeof harness.overrides[fn]==='function'?harness.overrides[fn](req):harness.overrides[fn];
    if(fn==='getBootstrap')return envelope(Object.assign({},fixtures.getBootstrap,{me:Object.assign({},members[0],{role:effectiveRole,actualRole:role})}),req);
    if(harness.empty&&/^list/.test(fn))return envelope([],req);
    if(fn==='getProduct')return envelope(products.find(function(p){return p.productId===req.productId;}),req);
    if(fn==='listShopping'&&req.status&&req.status!=='all')return envelope(shopping.filter(function(s){return s.status===req.status;}),req);
    if(fn==='listTasks'&&req.filter==='mine')return envelope(tasks.filter(function(t){return t.assigneeId==='me';}),req);
    if(fn==='listTasks'&&req.filter==='done')return envelope(tasks.filter(function(t){return t.status==='done';}),req);
    if(fn==='listProducts'&&req.q)return envelope(products.filter(function(p){return p.name.includes(req.q);}),req);
    var payload=req.payload||{};
    if(fn==='adminSyncSharing') {
      var added=[];
      fixtures.adminListMembers.forEach(function(m){if(m.status==='active'&&!m.shared){m.shared=true;added.push(m.principalRef);}});
      return envelope({added:added,nonMemberEditors:['former-member@example.com']},req);
    }
    if(fn==='consumeBatch'||fn==='adjustBatch') {
      var product=products.find(function(product){return product.batches.some(function(batch){return batch.batchId===payload.batchId;});});
      var batch=product&&product.batches.find(function(batch){return batch.batchId===payload.batchId;});
      if(!batch)return error('NOT_FOUND','找不到這批物品');
      if(batch.version!==req.expectedVersion)return error('CONFLICT','家人剛更新了數量');
      var before=Object.assign({},batch);
      var quantity=fn==='consumeBatch'?batch.quantity-Number(payload.quantity):Number(payload.newQuantity);
      if(quantity<0)return error('INSUFFICIENT_STOCK','這一批數量不夠');
      var delta=quantity-batch.quantity;
      batch.quantity=quantity;batch.version++;
      product.physicalQty+=delta;
      if(batch.expiryStatus!=='expired')product.availableQty+=delta;
      audit.unshift({operationId:'quick-'+(++counter),requestId:req.requestId,actorId:'me',action:fn,status:'committed',time:'2026-12-01T10:00:00+08:00',batchId:batch.batchId,before:before,afterVersion:batch.version,delta:delta});
      return envelope(batch,req);
    }
    if(fn==='reverseOperation') {
      var operation=audit.find(function(row){return row.operationId===payload.operationId;});
      var owner=operation&&products.find(function(product){return product.batches.some(function(batch){return batch.batchId===operation.batchId;});});
      if(!owner)return error('CONFLICT','這筆示範操作無法復原');
      var current=owner.batches.find(function(batch){return batch.batchId===operation.batchId;});
      if(current.version!==operation.afterVersion)return error('CONFLICT','這批物品已有新修改，無法直接復原');
      current.quantity=operation.before.quantity;current.version++;
      owner.physicalQty-=operation.delta;
      if(current.expiryStatus!=='expired')owner.availableQty-=operation.delta;
      return envelope({batches:[current]},req);
    }
    if(fn==='adminUpdateSettings') {
      if(fixtures.getBootstrap.settingVersions[payload.key]!==req.expectedVersion)return error('CONFLICT','家人剛更新了設定');
      if(payload.key==='categories'||payload.key==='locations') {
        var used=payload.key==='categories'?products.map(function(product){return product.category;}):products.flatMap(function(product){return product.batches.map(function(batch){return batch.locationId;});}).concat(assets.map(function(asset){return asset.locationId;}));
        var blocked=settings[payload.key].filter(function(option){return !payload.value.some(function(next){return next.id===option.id;})&&used.includes(option.id);}).map(function(option){var count=used.filter(function(id){return id===option.id;}).length;return {id:option.id,name:option.name,count:count,message:'還有 '+count+' 筆資料在用「'+option.name+'」，請先移走'};});
        if(blocked.length)return error('VALIDATION_ERROR',blocked[0].message,{inUse:blocked});
      }
      settings[payload.key]=payload.value;
      if(payload.key==='householdName')fixtures.getBootstrap.household.name=payload.value;
      if(payload.key==='rules')settings.effectiveRules=payload.value;
      fixtures.getBootstrap.settingVersions[payload.key]++;
      return envelope({version:fixtures.getBootstrap.settingVersions[payload.key]},req);
    }
    if(fixtures[fn])return envelope(fixtures[fn],req);
    var p=req.payload||{},data={version:2};
    if(fn==='createShopping')data={shopping:Object.assign({shoppingId:'new'+(++counter),status:'open',version:1},p),deduplicated:false,unitMismatch:false,quantityMismatch:false};
    if(fn==='confirmIntake'||fn==='confirmPurchase')data={product:products[0],batches:products[0].batches.slice(0,1),shopping:Object.assign({},shopping[0],{status:'done',version:2}),operationId:'new-op'};
    return envelope(data,req);
  }
  function runner(success,failure){return new Proxy({withSuccessHandler:function(fn){return runner(fn,failure);},withFailureHandler:function(fn){return runner(success,fn);}},{get:function(target,name){if(name in target)return target[name];return function(req){harness.calls.push({fn:name,req:JSON.parse(JSON.stringify(req))});setTimeout(function(){if(harness.failure){if(failure)failure({message:harness.failure});return;}var r=invoke(name,req||{});if(success)success(JSON.parse(JSON.stringify(r)));},harness.delay);};}});}
  function getLocation(){return {hash:location.hash.slice(1),parameter:Object.fromEntries(new URLSearchParams(location.search))};}
  function historyUrl(params,hash){var url=new URL(location.href);url.searchParams.set('page',params.page);url.hash=hash;return url.href;}
  window.google={script:{run:runner(),url:{getLocation:function(callback){callback(getLocation());}},history:{push:function(state,params,hash){history.pushState(state,'',historyUrl(params,hash));},replace:function(state,params,hash){history.replaceState(state,'',historyUrl(params,hash));},setChangeHandler:function(handler){changes=[handler];}}}};
  window.addEventListener('popstate',function(e){changes.forEach(function(handler){handler({state:e.state,location:getLocation()});});});
})();
