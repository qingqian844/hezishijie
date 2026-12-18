const test=require('node:test'),assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createGarageHarness,settle}=require('./helpers/garage-client-harness.cjs');

// Actual garage-store receipts come from a fresh memory SQLite database. The
// resolver below is an explicit accepted-friend fixture, not an HTTP/auth test.
// The separate HTTP/WS suite covers production friendship and Cookie policy.
async function fixture(t,{hostCars=1,claimed=true}={}){
 const {createGarageStore}=await import('../server/garage-store.mjs');
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);CREATE TABLE claims(account TEXT,claim TEXT,claimed_at INTEGER,PRIMARY KEY(account,claim));');
 const viewer='1000001',host='1000002',other='1000003';let time=100000,serial=0,owner=viewer,hold='',transform=null;
 const profiles=[{account:viewer,name:'本人访客',revision:0,coins:3000,inventory:{transports:[['f6','交通工具']]},outfit:{hat:'f6'}},{account:host,name:'真实好友乙',revision:0,coins:700,inventory:{transports:[]},outfit:{hat:'default'}},{account:other,name:'真实好友丙',revision:0,coins:123,inventory:{transports:[]},outfit:{hat:'default'}}];
 for(const profile of profiles)db.prepare('INSERT INTO users VALUES(?,?)').run(profile.account,JSON.stringify(profile));
 const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 const saved=account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
 const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(error){db.exec('ROLLBACK');throw error;}};
 const persist=profile=>{profile.revision=saved(profile.account).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(profile),profile.account);};
 const store=createGarageStore({db,one,run,transaction,persist,requireProfile:saved,now:()=>time,uuid:()=> 'visit-client-'+(++serial),random:min=>min,resolveVisit:(actor,target,scene)=>{assert.equal(scene,'garage');assert.ok(profiles.some(row=>row.account===actor));assert.ok(profiles.some(row=>row.account===target));}});
 if(claimed)store.garageAction(viewer,{action:'claimStarter'});
 if(hostCars){store.garageAction(host,{action:'claimStarter'});const raw=JSON.parse(one('SELECT data FROM garage_state WHERE account=?',host).data);raw.cars=Array.from({length:hostCars},(_,i)=>({...raw.cars[0],instanceId:'host-car-'+i,name:'好友真实赛车 '+(i+1),xp:i*100}));raw.selectedCarId=raw.cars[0].instanceId;run('UPDATE garage_state SET data=? WHERE account=?',JSON.stringify(raw),host);}
 store.garageAction(other,{action:'claimStarter'});
 const calls=[];
 const e=createGarageHarness({profile:saved(viewer),now:()=>time,advance:ms=>time+=ms,request:(url,options,actor)=>{
  const row={url,options,actor,held:hold==='all'||hold===(options.method||'GET'),delivered:false};calls.push(row);
  try{const parsed=new URL(url,'http://fixture');row.result=parsed.pathname==='/api/garage'?store.getGarage(actor,parsed.searchParams.get('owner')??actor):store.garageAction(actor,options.body);if(transform){row.result=transform(row.result);transform=null;}}catch(error){row.error=error;}
  if(!row.held){row.delivered=true;return row.error?Promise.reject(row.error):Promise.resolve(row.result);}
  return new Promise((resolve,reject)=>{row.deliver=async()=>{assert.equal(row.delivered,false);row.delivered=true;if(row.error)reject(row.error);else resolve(row.result);await settle();};});
 }});
 e.context.BoxSocial={ownerForScene:()=>owner};
 t.after(()=>{e.api.close();db.close();});
 const snapshots=()=>JSON.stringify({users:db.prepare('SELECT * FROM users ORDER BY account').all(),garages:db.prepare('SELECT * FROM garage_state ORDER BY account').all(),claims:db.prepare('SELECT * FROM claims ORDER BY account,claim').all()});
 return {e,db,store,calls,viewer,host,other,saved,snapshots,hold:value=>hold=value,transform:fn=>transform=fn,owner(value){owner=value;e.api.setOwner(value);},account(value){owner=value;e.adopt(saved(value));e.api.setOwner(value);},async open(value=host){owner=value;e.api.setOwner(value);e.api.open();await settle();}};
}
const all=(e,selector)=>[...e.context.document.body.querySelectorAll(selector)];
const writes=f=>f.calls.filter(row=>row.options.method==='POST');

test('friend garage reads actual host cars with a viewer profile and all host resource controls remain read-only',async t=>{
 const f=await fixture(t),{e}=f;f.store.garageAction(f.host,{action:'installToolbox'});f.store.garageAction(f.host,{action:'train',instanceId:'host-car-0',mode:f.store.garageCatalog().modes[0].id});const before=f.snapshots();await f.open();
 assert.equal(f.calls.at(-1).url,'/api/garage?owner='+f.host);assert.equal(e.profile.account,f.viewer);assert.equal(e.profile.coins,3000);assert.equal(e.profile.visitOwner,undefined);
 assert.equal(e.api.state.owner.account,f.host);assert.equal(e.api.state.owner.name,'真实好友乙');assert.equal(e.api.state.readOnly,true);assert.equal(e.api.state.cars[0].instanceId,'host-car-0');assert.equal(e.get('.garage-growth-title').textContent,'真实好友乙的赛车车库');assert.match(e.get('.garage-growth-owner').textContent,/只读/);
 for(const label of ['小车攻略','小车任务','训练','比赛','设备','补给','礼包']){assert.equal(e.button(label).disabled,true);e.button(label).click();}
 for(const method of ['openGuide','openIntro','openModes','openRaceGuide','openRaceTutorial','openTasks'])assert.equal(e.api[method](),false);
 for(const selector of ['.garage-growth-gift','.garage-growth-production-bubble','.garage-growth-task-entry','.garage-growth-resume'])assert.equal(e.get(selector),null);
 e.advance(10000000);assert.equal(e.intervals.size,0);assert.equal(writes(f).length,0);assert.equal(f.snapshots(),before);assert.equal(e.api.raceDemo,null);
});

test('friend cars use the same six-slot pages and actual details without selecting, training, racing or copying a car',async t=>{
 const f=await fixture(t,{hostCars:7}),{e}=f;const before=f.snapshots();await f.open();e.button('查看赛车').click();await settle();
 assert.equal(e.get('.garage-cars-page').textContent,'1/2');assert.equal(all(e,'.garage-cars-owned').length,6);assert.equal(e.get('.garage-growth-title').textContent,'真实好友乙的赛车');
 e.button('下一页').click();assert.equal(e.get('.garage-cars-page').textContent,'2/2');assert.equal(all(e,'.garage-cars-owned').length,1);assert.equal(all(e,'.garage-cars-empty').length,5);e.get('.garage-cars-owned').click();
 assert.equal(e.get('.garage-growth-title').textContent,'好友真实赛车 7');assert.equal(e.button('训练').disabled,true);assert.equal(e.button('赛车PK').disabled,true,'without the PK module a guest cannot enter a challenge');
 for(const label of ['训练','赛车PK','装饰','改装','研发','拉力赛'])e.button(label).click();
 assert.equal(e.api.openCarDetails('own-car-not-in-host-garage'),false);e.button('返回好友赛车').click();assert.equal(e.get('.garage-cars-page').textContent,'2/2');
 assert.equal(writes(f).length,0);assert.equal(f.snapshots(),before);assert.equal(e.api.state.selectedCarId,'host-car-0');
});

test('empty friend garage grants nothing and the personal transport selector remains a viewer operation',async t=>{
 const f=await fixture(t,{hostCars:0,claimed:false}),{e}=f;const before=f.snapshots();await f.open();
 assert.equal(e.api.state.cars.length,0);assert.equal(e.api.state.canClaimStarter,false);assert.match(e.get('.garage-growth-empty').textContent,/好友的车库还没有赛车/);assert.equal(e.get('.garage-growth-gift'),null);
 e.button('查看赛车').click();await settle();assert.equal(all(e,'.garage-cars-empty').length,6);assert.equal(e.get('.garage-cars-message').textContent,'这位好友的车库还没有赛车');
 e.api.open();await settle();assert.equal(e.button('交通工具').disabled,false);e.button('交通工具').click();assert.equal(e.transportCalls,1);assert.equal(e.api.visible,false);assert.equal(e.profile.outfit.hat,'f6');assert.equal(f.snapshots(),before);assert.equal(writes(f).length,0);
});

test('changing owner cancels old self controls, clocks, demos and details before loading the new host',async t=>{
 const f=await fixture(t),{e}=f;await f.open(f.viewer);e.button('补给').click();const staleBuy=e.button('兑换');e.api.openModes();await settle();const staleTrain=e.button('训练');
 f.owner(f.host);assert.equal(e.api.visible,false);assert.equal(e.api.state,null);const count=f.calls.length;staleBuy.click();staleTrain.click();assert.equal(f.calls.length,count);assert.equal(e.intervals.size,0);
 e.api.openCars();await settle();e.get('.garage-cars-owned').click();const staleDetail=e.button('返回好友赛车');f.owner(f.other);e.api.openCars();await settle();staleDetail.click();assert.equal(e.api.mode,'cars');assert.equal(e.api.state.owner.account,f.other);assert.equal(e.get('.garage-cars-page').textContent,'1/1');
 f.owner(f.viewer);assert.equal(e.api.openRaceTutorial(),true);e.button('开始教学').click();f.owner(f.host);assert.equal(e.api.visible,false);assert.equal(e.api.raceDemo,null);assert.equal(e.intervals.size,0);assert.equal(writes(f).length,0);
});

test('late GET cannot import the previous host, viewer account, closed view or superseded page',async t=>{
 const f=await fixture(t),{e}=f;f.hold('GET');f.owner(f.host);e.api.openCars();const old=f.calls.at(-1);f.hold('');f.owner(f.other);e.api.openCars();await settle();const current=e.api.state;await old.deliver();assert.equal(e.api.state,current);assert.equal(e.api.state.owner.account,f.other);
 f.hold('GET');e.api.openCars();const accountRead=f.calls.at(-1);f.account(f.other);await accountRead.deliver();assert.equal(e.api.state,null);assert.equal(e.api.visible,false);assert.equal(e.profile.account,f.other);assert.equal(e.profile.coins,123);
 e.api.openCars();const closed=f.calls.at(-1);e.api.close();await closed.deliver();assert.equal(e.api.visible,false);assert.equal(e.api.state,null);
 f.hold('');e.api.openCars();await settle();assert.equal(e.api.state.owner.account,f.other);assert.equal(writes(f).length,0);
});

test('a committed self POST adopts its actual wallet after entering a friend view but never imports its self garage',async t=>{
 const f=await fixture(t),{e}=f;await f.open(f.viewer);e.button('补给').click();f.hold('POST');e.button('兑换').click();const post=f.calls.at(-1);
 assert.equal(post.options.body.action,'buySupply');assert.ok(f.saved(f.viewer).coins<3000,'the real SQLite transaction has already committed');assert.equal(e.profile.coins,3000,'the response is still held');
 f.hold('GET');f.owner(f.host);e.api.openCars();const read=f.calls.at(-1);assert.equal(e.api.state,null);await post.deliver();
 assert.equal(e.profile.coins,f.saved(f.viewer).coins);assert.equal(e.profile.revision,f.saved(f.viewer).revision);assert.equal(e.api.state,null);assert.equal(e.api.mode,'cars');assert.equal(e.api.visible,true);assert.equal(e.get('.garage-growth-task-receipt'),null);
 await read.deliver();assert.equal(e.api.state.owner.account,f.host);assert.equal(e.get('.garage-growth-title').textContent,'真实好友乙的赛车');assert.equal(writes(f).length,1);
});

test('a late self mutation preserves displayed friend detail and never reopens a closed friend view',async t=>{
 for(const closed of [false,true]){
  const f=await fixture(t),{e}=f;await f.open(f.viewer);e.button('补给').click();f.hold('POST');e.button('兑换').click();const post=f.calls.at(-1);f.hold('');f.owner(f.host);e.api.openCars();await settle();e.get('.garage-cars-owned').click();const hostState=e.api.state,coins=e.profile.coins;
  if(closed)e.api.close();await post.deliver();assert.equal(e.api.state,hostState);assert.equal(e.api.state.owner.account,f.host);assert.equal(e.profile.coins,coins);assert.equal(e.api.visible,!closed);assert.equal(e.intervals.size,0);
  if(!closed){assert.equal(e.api.mode,'carDetails');assert.equal(e.get('.garage-growth-title').textContent,'好友真实赛车 1');}
 }
});

test('owner round trip and profile revision floor reject older wallet/garage before a fresh self read',async t=>{
 const f=await fixture(t),{e}=f;await f.open(f.viewer);e.button('补给').click();f.hold('POST');e.button('兑换').click();const post=f.calls.at(-1);f.hold('');f.owner(f.host);e.api.open();await settle();f.hold('GET');f.owner(f.viewer);e.api.open();await settle();assert.equal(e.api.state,null);
 const newer=f.store.garageAction(f.viewer,{action:'buySupply',kind:'wrenches',quantity:15});e.adopt(newer.profile);const coins=e.profile.coins,revision=e.profile.revision;await post.deliver();
 assert.equal(e.api.state,null);assert.equal(e.api.mode,'garage');assert.equal(e.profile.coins,coins);assert.equal(e.profile.revision,revision);const fresh=f.calls.at(-1);assert.equal(fresh.url,'/api/garage');await fresh.deliver();assert.equal(e.api.state.owner.account,f.viewer);assert.equal(e.api.state.wrenches,newer.garage.wrenches);
});

test('account change rejects an old committed POST entirely and uses only the new viewer on the next GET',async t=>{
 const f=await fixture(t),{e}=f;await f.open(f.viewer);e.button('补给').click();f.hold('POST');e.button('兑换').click();const post=f.calls.at(-1);assert.ok(f.saved(f.viewer).coins<3000);
 f.account(f.other);await post.deliver();assert.equal(e.api.state,null);assert.equal(e.api.visible,false);assert.equal(e.profile.account,f.other);assert.equal(e.profile.coins,123);
 f.hold('');e.api.open();await settle();assert.equal(f.calls.at(-1).url,'/api/garage');assert.equal(f.calls.at(-1).actor,f.other);assert.equal(e.api.state.owner.account,f.other);assert.equal(e.api.state.readOnly,false);
});

test('malformed owner/read-only responses and current request failures cannot import a foreign garage; retry stays possible',async t=>{
 for(const corrupt of [result=>({...result,garage:{...result.garage,owner:{account:'9999999',name:'不匹配'}}}),result=>({...result,garage:{...result.garage,readOnly:false}}),result=>({...result,readOnly:false})]){
  const f=await fixture(t),{e}=f;f.transform(corrupt);await f.open();assert.equal(e.api.state,null);assert.equal(e.profile.account,f.viewer);assert.match(e.get('.garage-growth-status').textContent,/房主资料无效/);assert.equal(writes(f).length,0);
  e.api.openCars();await settle();assert.equal(e.api.state.owner.account,f.host);assert.equal(e.get('.garage-growth-status').textContent,'');
 }
});

test('guest scene and page exits discard outstanding reads and timer callbacks without reopening or granting task progress',async t=>{
 for(const exit of ['sceneChanged','box:scenechange','box:scenechanged','pagehide']){
  const f=await fixture(t),{e}=f;f.hold('GET');f.owner(f.host);e.api.openCars();const read=f.calls.at(-1),before=f.snapshots();if(exit==='sceneChanged')e.api.sceneChanged();else e.events[exit]();await read.deliver();e.advance(1000000);
  assert.equal(e.api.visible,false);assert.equal(e.api.state,null);assert.equal(e.intervals.size,0);assert.equal(f.snapshots(),before);assert.equal(writes(f).length,0);
 }
});

test('车库五处旧设备 · 访客没有操作权，离开后旧按钮不可点击',async t=>{
 const f=await fixture(t),{e}=f;
 await f.open();const before=f.snapshots();
 const devices=all(e,'.garage-growth-native-part');
 assert.equal(devices.length,5);
 for(const device of devices){
  assert.equal(device.disabled,true);assert.match(device.getAttribute('aria-label'),/只读/);device.click();
 }
 assert.equal(e.api.mode,'garage');assert.equal(f.snapshots(),before);assert.equal(writes(f).length,0);
});
