import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {historicalTowerWin} from './helpers/tower-history.mjs';
import {expeditionCatalog} from '../server/expedition-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

function trial(t){
 const x=sceneActivity(t),{player,store,tick}=x;
 const a=player('河边灯','midao'),b=player('青松叶','midao');
 const read=(user=a)=>store.getMedals(user.account,user.context);
 const row=(id,user)=>read(user).wall.rows.find(m=>m.id===id);
 const cmd=(id,action='claim',user)=>({action,id,ticket:read(user).wall.ticket,requestId:randomUUID()});
 const post=(body,user=a)=>store.medalsAction(user.account,body,user.context);
 const battle=body=>store.kuntaAction(a.account,{requestId:randomUUID(),...body},a.context).kunta;
 function enroll(){
  store.yinweiMissionAction(a.account,{action:'guard',missionId:1},a.context);
  battle({action:'enroll',expectedRevision:0});
 }
 function win(areaId,depth){
  const expectedRevision=store.getKunta(a.account,a.context).kunta.revision;
  let r=battle({action:'startExpedition',areaId,depth,gate:1,expectedRevision}).expedition;
  while(r.status==='active'){
   tick(401);
   r=battle({action:'expeditionTurn',expeditionId:r.id,turn:r.turn,move:r.turn===4?'focus':'attack'}).expedition;
  }
  assert.equal(r.status,'won');
  return r.receipt;
 }
 return {...x,a,b,enroll,win,read,row,cmd,post};
}

test('隐卫试炼 · 九层守关和十四处勇者试炼，旧战报只认本人有资格的对应首领',t=>{
 const {a,b,db,read,row,cmd,post}=trial(t);
 const rows=read().wall.rows.filter(m=>m.source==='trial');
 assert.equal(rows.length,23);
 assert.equal(rows.filter(m=>m.owned||m.eligible).length,0);
 for(const site of expeditionCatalog().areas.filter(r=>r.stages.length===6)){
  const m=row('trial-area-'+site.id);
  assert.equal(m.name,site.name+'勋章');assert.equal(m.count,0);
 }
 const old=cmd('trial-tower-9');
 historicalTowerWin(db,a.account,1,{keeper:false});
 historicalTowerWin(db,a.account,2,{qualified:false});
 historicalTowerWin(db,b.account,2);
 historicalTowerWin(db,a.account,9);
 assert.deepEqual(read().wall.rows.filter(m=>m.eligible).map(m=>m.id),['trial-tower-9']);
 assert.equal(row('trial-tower-2',b).eligible,true);
 assert.throws(()=>post(old),{code:'MEDAL_STALE'});
 assert.throws(()=>post(cmd('trial-tower-1')),{code:'MEDAL_CLAIM'});
 assert.throws(()=>post(cmd('trial-tower-10')),{code:'MEDAL_FIELDS'});
 assert.throws(()=>post(cmd('trial-area-15')),{code:'MEDAL_FIELDS'});
 for(let i=1;i<=8;i++)historicalTowerWin(db,a.account,i);
 assert.equal(read().wall.rows.filter(m=>m.eligible).length,9);
});

test('隐卫试炼 · 逐关读实际首胜，重打不增加，旧图鉴计数和别处同级材料不能凑齐',t=>{
 const {a,b,db,read,row,cmd,post,enroll,win}=trial(t);
 enroll();a.visit('boxSchool');
 const id='trial-area-1';
 assert.equal(win(1,1).first,true);
 assert.equal(win(1,1).first,false);
 assert.equal(row(id).count,1);
 assert.equal(row(id,b).count,0);
 for(let i=2;i<=5;i++)assert.equal(win(1,i).first,true);
 assert.equal(row(id).count,5);
 assert.equal(row('trial-area-5').count,0);
 assert.throws(()=>post(cmd(id)),{code:'MEDAL_CLAIM'});
 const first=JSON.parse(db.prepare("SELECT payload FROM kunta_events WHERE account=? AND source_kind='expedition' AND json_extract(payload,'$.depth')=1 AND json_extract(payload,'$.first')=1").get(a.account).payload);
 for(const patch of [{},{outcome:'lost'},{depth:6},{key:'event:nian'},{areaId:5}]){
  db.prepare("INSERT INTO kunta_events VALUES(?,'expedition',?,1,?,1)").run(a.account,randomUUID(),JSON.stringify({...first,...patch}));
 }
 assert.equal(row(id).count,5);
 assert.equal(win(1,6).first,true);
 assert.equal(row(id).count,6);assert.equal(row(id).eligible,true);
 assert.equal(row(id).owned,false);
 const before=read().profile;
 a.visit('1',2);post(cmd(id));
 assert.equal(row(id).owned,true);assert.equal(a.profile().coins,before.coins);
 assert.throws(()=>post(cmd(id)),{code:'MEDAL_CLAIM'});
 assert.equal(winCount(),1);
 function winCount(){return a.profile().inventory.medals.filter(v=>v===id).length;}
});

test('隐卫试炼 · 领取、重试、佩戴、换场重开、名片、摘下和他人隔离',async t=>{
 const x=trial(t),{a,b,store,db,read,cmd,post}=x;
 const request=await activityApi(t,x),id='trial-tower-1';
 historicalTowerWin(db,a.account,1);
 assert.throws(()=>post(cmd(id,'wear')),{code:'MEDAL_WEAR'});
 const body=cmd(id);
 assert.equal((await request(b,'medals/action',body)).status,409);
 assert.equal((await request(a,'medals/action',{...body,count:1})).status,400);
 const responses=await Promise.all([1,2].map(()=>request(a,'medals/action',body)));
 assert.ok(responses.every(r=>r.status===200));assert.equal(responses.filter(r=>r.replayed).length,1);
 assert.equal(read().wall.worn,'');
 const wear=cmd(id,'wear');post(wear);assert.equal(post(wear).replayed,true);
 a.visit('1',2);
 assert.equal(read().wall.worn,id);
 const card=()=>store.getPublicPlayer(b.account,a.account).user.progress;
 assert.deepEqual(card().medals,[{id,name:'使命之塔1层勋章',worn:true}]);
 assert.equal(store.getMissions(a.account).missions.medalCount,1);
 assert.throws(()=>post(wear),{code:'MEDAL_CONFLICT'});
 post(cmd(id,'remove'));assert.equal(card().medals[0].worn,false);
 assert.throws(()=>store.updateProfile(a.account,{medal:id}));
 assert.throws(()=>store.getMedals(a.account,b.context),{code:'MEDAL_SCENE'});
});

test('荣誉墙 · 首领待领提示、两页副本和返回公民册均不代领',async t=>{
 const {a,db,read}=trial(t);
 historicalTowerWin(db,a.account,1);
 const ui=counter('medals','midao','',{},a.profile());
 await ui.reply(read());
 const lead=ui.btn('隐卫试炼勋章');
 assert.match(lead.className,/pending/);lead.click();
 assert.ok(ui.btn('领取'));
 ui.btn('勇者试炼 · 上').click();assert.ok(ui.btn('前往'));
 ui.btn('勇者试炼 · 下').click();assert.ok(ui.btn('前往'));
 ui.btn('公民勋章册').click();assert.ok(ui.btn('隐卫试炼勋章'));
 assert.equal(ui.requests.length,1);
});

function storeMask(db,player,item){
 db.prepare('INSERT INTO kunta_items VALUES(?,?,?,?)').run(player.account,randomUUID(),'mask:'+item,randomUUID());
}
test('面具勋章 · 打败护目战神不等于拿到护目金刚，未到佩戴等级也可领奖',async t=>{
 const x=trial(t),{a,b,store,db,read,row,cmd,post}=x;
 const id='mask-tower-1',request=await activityApi(t,x);
 historicalTowerWin(db,a.account,1);
 storeMask(db,b,'tower-goggles');
 assert.equal(row('trial-tower-1').eligible,true);assert.equal(row(id).eligible,false);
 assert.equal(row(id,b).eligible,true);
 assert.throws(()=>post(cmd(id)),{code:'MEDAL_CLAIM'});
 const stale=cmd(id);
 storeMask(db,a,'tower-goggles');
 assert.throws(()=>post(stale),{code:'MEDAL_STALE'});
 const before=read().profile,body=cmd(id);
 assert.equal((await request(b,'medals/action',body)).status,409);
 assert.equal((await request(a,'medals/action',{...body,itemId:'mask:tower-goggles'})).status,400);
 const replies=await Promise.all([1,2].map(()=>request(a,'medals/action',body)));
 assert.equal(replies.filter(r=>r.replayed).length,1);
 assert.ok(replies.every(r=>r.status===200));
 assert.equal(read().wall.worn,'');
 assert.throws(()=>post(cmd(id)),{code:'MEDAL_CLAIM'});
 post(cmd(id,'wear'));a.visit('1',2);
 assert.equal(read().wall.worn,id);assert.equal(read().profile.coins,before.coins);
 assert.equal(row(id,b).owned,false);
 assert.deepEqual(store.getPublicPlayer(b.account,a.account).user.progress.medals,
  [{id,name:'护目金刚勋章',worn:true}]);
 post(cmd(id,'remove'));assert.equal(read().wall.worn,'');
 assert.equal(db.prepare("SELECT COUNT(*) n FROM kunta_items WHERE account=? AND item_id='mask:tower-goggles'").get(a.account).n,1);
});

test('面具勋章 · 同名品级合记，年兽、训练营和其他六关面具不挤入十二月的收录范围',t=>{
 const {a,db,read,cmd,post}=trial(t);
 const rows=()=>read().wall.rows.filter(m=>m.source==='mask');
 const earned=()=>rows().filter(m=>m.eligible);
 assert.equal(rows().length,24);
 assert.equal(new Set(rows().map(m=>m.id)).size,24);
 for(const key of ['nian','camp-agility','boss-2-1','boss-1-7','tower','boss-10-11'])storeMask(db,a,key);
 assert.deepEqual(earned(),[]);
 for(const k of ['mask-nian','mask-camp-agility','mask-area-2','mask-area-11','mask-tower-0','mask-tower-10']){
   assert.throws(()=>post(cmd(k)),{code:'MEDAL_FIELDS'});
 }
 storeMask(db,a,'boss-1-6');
 assert.deepEqual(earned().map(r=>r.name),['萤火虫勋章']);
 storeMask(db,a,'boss-1-1');
 assert.equal(earned().length,1);
 for(const id of ['tower-goggles','tower-snail','tower-flame','tower-bear','tower-eagle','tower-clown',
  'tower-general','tower-knight','tower-fox','guanhai','chengzhiyuan','zhangyan','zhangfei','zhangxiu',
  'xushu','pulse','cicada',...[5,6,7,8,9,10].map(n=>'boss-'+n+'-2')])storeMask(db,a,id);
 assert.equal(earned().length,24);
 for(const m of earned()){
  assert.equal(m.items,undefined);assert.equal(m.itemId,undefined);
  post(cmd(m.id));
 }
 assert.ok(rows().every(m=>m.owned));
});

test('面具勋章 · 荣誉墙提示待领，三页切换不请求领奖，拿到面具才亮起',async t=>{
 const {a,db,read}=trial(t);
 storeMask(db,a,'zhangfei');
 const ui=counter('medals','midao','',{},a.profile());
 await ui.reply(read());
 assert.match(ui.btn('面具勋章').className,/pending/);
 ui.btn('面具勋章').click();assert.ok(ui.btn('领取'));
 ui.btn('塔层面具').click();assert.ok(ui.btn('前往'));
 ui.btn('副本面具').click();assert.ok(ui.btn('前往'));
 ui.btn('试炼勋章').click();ui.btn('武器勋章').click();ui.btn('面具勋章').click();
 assert.ok(ui.btn('领取'));ui.btn('公民勋章册').click();
 assert.equal(ui.requests.length,1);
});
