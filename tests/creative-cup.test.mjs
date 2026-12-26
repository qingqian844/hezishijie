import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {theaterCatalog} from '../server/theater-catalog.mjs';
import {createStore} from '../server/store.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'CUP_'+code});
function setup(t){
 let draining=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>draining}),{player,store,actors}=x;
 const a=player('小荔枝','home'),b=player('海桐','homeEarly');
 function place(p,scene,server=1){
  p.visit(scene,server);
  actors.get(p.account).owner=p.account;
 }
 place(a,'home');place(b,'homeEarly',3);
 const read=(p=a)=>store.getCreativeCup(p.account,p.context).cup;
 const make=(action,fields={},p=a)=>{
  const {version,server,scene,yard}=read(p);
  return {action,confirmed:true,requestId:randomUUID(),owner:p.account,version,server,scene,yard,...fields};
 };
 const send=(body,p=a)=>store.creativeCupAction(p.account,body,p.context);
 const act=(action,fields,p)=>send(make(action,fields,p),p);
 const script={
  title:'第一粒雪',cast:['10223','10219','10221','10222','10220'],
  lines:read().roles.map(({id},i)=>({roleId:id,sceneId:[1022,1024,1025][i%3],text:'我的第'+(i+1)+'句。'}))
 };
 const speak=(p=a)=>{
  const {cursor:index,script:{lines}}=read(p);
  const {sceneId,roleId}=lines[index];
  return make('speak',{index,sceneId,roleId},p);
 };
 return {...x,a,b,read,make,send,act,speak,script,place,pause:value=>draining=value};
}

test('创意杯 · 沿用小红帽五角三景，空白和未完成的剧本只保存在作者名下',t=>{
 const {a,b,script,store,db,read,act,place}=setup(t);
 const prior=structuredClone(theaterCatalog());
 const red=prior.stories.find(s=>s.id==='red-riding-hood');
 assert.deepEqual(read().roles,red.roles.map(({id,name,artIndex})=>({id,name,artIndex})));
 const ids=read().sets.map(row=>row.sceneId);
 assert.deepEqual(ids,red.acts.map(row=>row.sceneId));assert.deepEqual(ids,[1022,1024,1025]);
 assert.equal(read().script,null);assert.equal(db.prepare('SELECT count(*) AS n FROM creative_scripts').get().n,0);
 const bare={...script,title:'',lines:[{...script.lines[0],text:'  '}]};
 const draft=act('save',{script:bare}).cup;
 assert.equal(draft.script.lines[0].text,'');assert.equal(draft.phase,'draft');assert.equal(draft.version,1);
 no(()=>act('start',{script:bare}),'BLANK');
 const missing={...script,lines:script.lines.slice(1)};
 no(()=>act('start',{script:missing}),'MISSING');
 act('save',{script});
 assert.equal(read(b).script,null);assert.equal(JSON.stringify(store.getTheater(b.account)).includes(script.title),false);
 place(a,'story1act1',22);assert.deepEqual(read().script,script);
 assert.deepEqual(theaterCatalog(),prior);
 const raw=db.prepare('SELECT * FROM creative_actions').all();assert.equal(raw.length,2);
 assert.ok(!JSON.stringify(raw).includes(script.title)&&!JSON.stringify(raw).includes(script.lines[0].text));
});

test('创意杯 · 按导演顺序逐句换景，换站、重读和再排不增加任务、余额或背包',t=>{
 const {a,store,db,script,read,make,act,speak,send,place,now,filename,tick}=setup(t);
 a.mission('1002',1);
 const before=a.profile(),mission=()=>db.prepare('SELECT data FROM mission_progress WHERE account=?').get(a.account).data;
 const start=mission();
 script.lines.push({...script.lines[0],text:'慢慢走。'});
 const r=act('start',{script});assert.equal(r.cup.phase,'rehearsal');assert.equal(r.cup.cursor,0);
 no(()=>act('save',{script}),'ACTIVE');no(()=>act('start',{script}),'ACTIVE');
 no(()=>act('finish'),'WAIT');
 for(const patch of [{roleId:'10222'},{sceneId:1025},{index:1}])no(()=>send({...speak(),...patch}),'CUE');
 const first=speak(),voice=send(first);assert.equal(voice.cup.cursor,1);
 send(speak());assert.equal(read().cursor,2);
 const replay=send(first);assert.equal(replay.replayed,true);
 assert.equal(replay.cup.cursor,2);assert.deepEqual(replay.receipt,voice.receipt);
 const pending=speak();assert.equal(mission(),start);place(a,'homeEarly',2);
 const moved=mission(),expected=JSON.parse(start);expected.tutorial.changedScene=true;
 assert.deepEqual(JSON.parse(moved),expected);no(()=>send(pending),'ROOM');
 assert.equal(read().cursor,2);assert.deepEqual(read().script,script);
 const copy=createStore({filename,now,getLiveActor:()=>({owner:a.account,scene:'homeEarly',server:2})});
 try{assert.deepEqual(copy.getCreativeCup(a.account,a.context).cup,read());}finally{copy.close();}
 for(let i=2;i<script.lines.length;i++)assert.equal(send(speak()).receipt.cursor,i+1);
 no(()=>act('speak',{index:6,roleId:'10219',sceneId:1022}),'CUE');
 tick(3);
 const last=make('finish'),end=send(last);
 assert.equal(end.cup.phase,'done');assert.equal(end.cup.finished,now());assert.deepEqual(send(last).receipt,end.receipt);
 no(()=>act('finish'),'IDLE');no(()=>act('save',{script}),'SAME');
 assert.equal(act('start',{script}).cup.cursor,0);send(speak());
 assert.equal(act('stop').cup.phase,'draft');assert.equal(read().cursor,0);assert.deepEqual(read().script,script);
 assert.equal(mission(),moved);
 for(const k of ['inventory','coins','citizen'])assert.deepEqual(a.profile()[k],before[k]);
 assert.equal(store.getTheater(a.account).theater.active,null);
 for(const table of ['theater_sessions','theater_rooms','theater_room_members'])
  assert.equal(db.prepare('SELECT count(*) AS n FROM '+table).get().n,0);
});

test('创意杯 · 私人排练与原先的单人场和好友分工场互不覆盖',t=>{
 const {a,store,read,send,make,act,script,speak}=setup(t);
 const play=body=>store.theaterAction(a.account,body).theater;
 act('start',{script});const queued=speak();
 const red={storyId:'red-riding-hood',roleId:'10219'};
 const solo=play({action:'start',...red}).active;
 no(read,'BUSY');no(()=>send(queued),'BUSY');
 assert.equal(store.getTheater(a.account).theater.active.id,solo.id);
 play({action:'stop',sessionId:solo.id});assert.equal(read().cursor,0);
 const room=play({action:'roomJoin',...red}).room;
 no(read,'BUSY');no(()=>send(queued),'BUSY');
 assert.equal(store.getTheater(a.account).theater.room.mine.roleId,'10219');
 play({action:'roomLeave',roomId:room.id,membershipId:room.mine.membershipId});
 assert.equal(send(queued).cup.cursor,1);
 assert.equal(send(make('stop')).cup.phase,'draft');
});

test('创意杯 · 只收小红帽角色、布景、单行文字和有范围的站位表',t=>{
 const {script,read,make,send,act}=setup(t);
 const line=script.lines[0];
 for(const [patch,code]of [
  [{title:'不'.repeat(17)},'TEXT'],[{title:42},'TEXT'],[{cast:[...script.cast.slice(0,-1),'10223']},'CAST'],
  [{cast:[...script.cast,'10223']},'CAST'],[{cast:script.cast.map(Number)},'CAST'],
  [{lines:[]},'LINES'],[{lines:Array(16).fill(line)},'LINES'],[{lines:[null]},'INPUT'],
  [{lines:[{...line,text:'换\n行'}]},'TEXT'],[{lines:[{...line,text:'<画外音>'}]},'TEXT'],
  [{lines:[{...line,text:'🌼'.repeat(43)}]},'TEXT'],[{lines:[{...line,sceneId:'1022'}]},'LINE'],
  [{lines:[{...line,roleId:'10224'}]},'LINE'],[{lines:[{...line,sceneId:999}]},'LINE'],
  [{lines:[{...line,coins:1}]},'INPUT'],[{reward:5000},'INPUT']
 ])no(()=>act('save',{script:{...script,...patch}}),code);
 for(const patch of [{action:'publish'},{action:'claim'},{requestId:'1'},{confirmed:false},{extra:1},{version:-1}])
  no(()=>send({...make('save',{script}),...patch}),'INPUT');
 assert.equal(read().version,0);
 const boundary={title:'好'.repeat(16),cast:script.cast,lines:Array(15).fill({...line,text:'🌼'.repeat(42)})};
 assert.deepEqual(act('save',{script:boundary}).cup.script,boundary);
});

test('创意杯 · 只认本人当前院子和新版本，存单失败时保留旧稿和排练位置',t=>{
 const {a,b,db,store,script,actors,make,send,act,read,pause,place,speak}=setup(t);
 const q=make('start',{script});
 for(const patch of [{owner:b.account},{scene:'homeEarly'},{server:9},{yard:b.account}])no(()=>send({...q,...patch}),'ROOM');
 no(()=>send(q,b),'ROOM');no(()=>store.getCreativeCup(a.account,{}),'ROOM');
 actors.get(a.account).owner=b.account;no(read,'ROOM');place(a,'7');no(()=>send(q),'ROOM');place(a,'home');
 pause(true);no(()=>send(q),'PAUSE');pause(false);
 const old=make('save',{script});send(q);no(()=>send(old),'STALE');
 no(()=>send({...q,script:{...script,title:'新剧名'}}),'CONFLICT');
 const cue=speak();
 db.exec("CREATE TRIGGER fail_record BEFORE INSERT ON creative_actions BEGIN SELECT RAISE(ABORT,'失去回执'); END");
 assert.throws(()=>send(cue),/失去回执/);assert.equal(read().cursor,0);assert.equal(read().version,1);
 db.exec('DROP TRIGGER fail_record');send(cue);
 pause(true);assert.equal(send(cue).replayed,true);no(()=>act('stop'),'PAUSE');
 assert.equal(read().cursor,1);assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('创意杯 HTTP · 剧本只回本人，同一存单重复递交只推进一次',async t=>{
 const x=setup(t),{a,b,script,make,read,speak}=x;
 const request=await activityApi(t,x),route='creative-cup',action=route+'/action';
 assert.equal((await request(null,route)).status,401);
 assert.equal((await request(a,route)).cup.script,null);
 assert.equal((await request(a,route+'?actor='+b.account)).status,400);
 assert.equal((await request(a,action)).status,405);
 const start=make('start',{script});
 assert.equal((await request(a,action,start,'https://example.org')).status,403);
 assert.equal((await request(b,action,start)).status,409);
 for(const job of [()=>start,speak]){
  const q=job(),pair=await Promise.all([request(a,action,q),request(a,action,q)]);
  assert.deepEqual(pair.map(r=>r.status),[200,200]);assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);assert.equal(pair[0].profile,undefined);
 }
 assert.equal(read().cursor,1);assert.deepEqual((await request(a,route)).cup.script,script);
 assert.equal((await request(b,route)).cup.script,null);
});
