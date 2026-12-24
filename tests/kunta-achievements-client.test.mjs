import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import fixture from './helpers/tower-client-fixture.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {expeditionStages} from '../server/expedition-catalog.mjs';

const source=readFileSync(new URL('../public/legacy/canvas/achievements/achievements.js',import.meta.url),'utf8');
function page(t,ready=[1,5,8,14,9]){
 const {player,store,db}=sceneActivity(t),a=player('红叶子','midao'),{account,context}=a;
 if(ready){
  store.yinweiMissionAction(account,{action:'guard',missionId:1},context);
  store.kuntaAction(account,{action:'enroll',expectedRevision:0,requestId:randomUUID()},context);
  for(const id of ready){
   for(const s of expeditionStages(id))db.prepare("INSERT INTO kunta_events VALUES(?,'expedition',?,1,?,?)").run(
    account,randomUUID(),JSON.stringify({kind:'expedition',outcome:'won',first:true,key:s.key,areaId:id,depth:s.depth,itemId:s.itemId}),1);
   if(id!==14||ready.length>3)store.medalsAction(account,{action:'claim',id:'trial-area-'+id,
     requestId:randomUUID(),ticket:store.getMedals(account,context).wall.ticket},context);
  }
 }
 a.visit('1',20);
 const {document,Element,Events}=fixture.dom();
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 const win=new Events(),host=new Events(),calls=[],messages=[],adopted=[];
 let profile=a.profile();
 for(const id of ['groups','leave','prize','status','orders','actions']){
  const el=document.createElement(id==='leave'?'button':'div');el.id=id;document.body.append(el);
 }
 Object.assign(host,{BoxScenes:{current:'1'},postMessage:m=>messages.push(m),
  BoxAPI:{getProfile:()=>profile,adopt(p){adopted.push(p);profile=p;host.emit('box:profile');}}});
 Object.assign(win,{window:win,document,parent:host,crypto:{randomUUID},AbortController,location:{origin:'https://local.test'},
  BoxAPI:{request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source,win);
 const el=id=>document.getElementById(id);
 const buttons=()=>document.body.querySelectorAll('button');
 const find=name=>buttons().find(e=>e.textContent===name||e.getAttribute('aria-label')===name);
 function press(name){
  const b=find(name);assert.ok(b&&!b.disabled,name);b.onclick();return b;
 }
 async function reply(mode){
  const q=calls.at(-1),{body,adoptProfile}=q.options;
  assert.equal(adoptProfile,false);
  if(mode==='before')q.reject(Error());
  else{
   const result=body?store.achievementAction(account,body,context):store.getAchievements(account,context);
   if(mode==='after')q.reject(Error());
   else{
    if(mode==='wrong')result.receipt.requestId=randomUUID();
    if(mode==='wrongPrize')result.achievements.groups[0].reward.amount=11;
    if(mode==='stale')result.profile.revision--;
    q.resolve(result);
   }
  }
  await new Promise(resolve=>setImmediate(resolve));
 }
 return {el,find,press,reply,calls,messages,win,host,adopted};
}

test('成就达人页面 · 未登记、未首胜、已通六关未领章分别去密道、对应副本或荣誉墙',async t=>{
 for(const [ready,key,dest] of [[null,'去密道','guard'],[[],'教学楼 · 去试炼 · 0/6','trial-area-1'],
   [[8,14],'荆棘虫谷 · 去领章','trial'],[[8,14],'发条星球 · 去试炼 · 0/6','trial-area-9']]){
  const {press,find,calls,messages,reply}=page(t,ready);
  await reply();
  if(ready?.length)press('查看英雄套装组合');
  assert.ok(!find('组合领奖'));press(key);
  assert.equal(messages[0].rule,'achievements');assert.equal(messages[0].destination,dest);
  assert.equal(messages[0].target.server,20);assert.equal(calls.length,1);
 }
});

test('成就达人页面 · 核对期间不能换组或多领，连按和取消不提交，英雄套装只定位本人帽子',async t=>{
 const {press,find,el,calls,messages,reply,win}=page(t);
 await reply();press('组合领奖');
 assert.ok(find('查看英雄套装组合').disabled);
 win.emit('keydown',{key:'Escape'});assert.equal(calls.length,1);assert.equal(messages.length,0);
 press('查看英雄套装组合');press('组合领奖');press('再想想');assert.equal(calls.length,1);
 press('组合领奖');const old=press('确认领取');old.onclick();assert.equal(calls.length,2);
 assert.equal(calls.at(-1).options.body.id,'hero');await reply();
 assert.match(el('status').textContent,/领取成功/);
 assert.ok(!find('组合领奖'));press('去试戴');
 assert.equal(messages.at(-1).destination,'10372');assert.equal(calls.length,2);
});

test('成就达人页面 · 断线只查原组，资料退后或奖品不符不先更新背包',async t=>{
 for(const mode of ['before','after','wrong','stale','wrongPrize']){
  const {press,el,reply,adopted,calls,messages}=page(t,[1,5]);
  await reply();press('组合领奖');press('确认领取');await reply(mode);
  assert.equal(adopted.length,0);
  press('核对记录');await reply();assert.equal(calls.length,3);
  assert.equal(calls[2].url,'/api/achievements');assert.equal(calls[2].options.body,undefined);
  if(mode==='before'){
   assert.equal(adopted.length,0);assert.match(el('status').textContent,/没查到/);continue;
  }
  assert.equal(adopted.length,1);assert.equal(el('orders').textContent,'密令 100');
  assert.match(el('prize').textContent,/当时密令 0 → 100/);
  press('隐卫背包');assert.equal(messages.at(-1).destination,'equipment');
 }
});

test('成就达人页面 · 换房后由原单结算，不改下一个房间的背包',async t=>{
 const {press,host,calls,reply,adopted,messages}=page(t,[1,5]);
 await reply();press('组合领奖');press('确认领取');
 host.BoxScenes.current='4';host.emit('box:scenechanged');
 assert.equal(calls.at(-1).options.signal.aborted,true);await reply();
 assert.equal(adopted.length,0);assert.equal(messages.at(-1).type,'box-world-close-game');
});
