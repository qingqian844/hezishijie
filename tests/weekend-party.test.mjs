import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {partyCards} from '../server/weekend-party-cards.mjs';
import {createStore} from '../server/store.mjs';

const no=(f,c)=>assert.throws(f,{code:'WEEKEND_PARTY_'+c});
function setup(t){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store}=x;
  const a=x.player('黄雀','square'),b=x.player('云团','1');
  const read=(p=a)=>store.getWeekendParty(p.account,p.context).party;
  const slot=(id,p=a)=>read(p).program.find(e=>e.slot===id);
  const make=(id,picks,p=a)=>{
    const d=read(p),{turn,step,slot}=d.program.find(e=>e.slot===id);
    return {owner:p.account,scene:d.scene,server:d.server,issue:'108',slot,turn,step,picks,requestId:randomUUID()};
  };
  const send=(q,p=a)=>store.weekendPartyAnswer(p.account,q,p.context);
  return {...x,a,b,read,slot,make,send,pause:v=>paused=v};
}

test('跨年周末 · 六场按盒报 108 的人物、标题和时段，原报未给站台，题本不提前给解答',t=>{
  const {read,a,slot}=setup(t);
  const d=read();
  assert.equal(d.issue,'108');
  assert.deepEqual(d.program.map(e=>[e.host,e.title,e.time]),[
    ['啾啾','趣味问答之红楼梦','12 月 28 日 周五 19:30'],['贝克','新年歌曲大猜想','12 月 29 日 周六 11:00'],
    ['珊珊','挖掘盒子场景的秘密','12 月 29 日 周六 14:00'],['羚羚','过关斩将我最棒','12 月 29 日 周六 19:30'],
    ['蜗牛','元旦百科','12 月 30 日 周日 11:00'],['点点','十二星座大碰面','12 月 30 日 周日 14:00']]);
  for(const e of d.program){
    assert.equal(e.step,0);assert.equal(e.turn,0);assert.deepEqual(e.saved,[]);assert.equal(e.recent,null);
    assert.equal(e.station,undefined);assert.equal(e.cards,undefined);
    for(const k of ['key','hint','why','answer'])assert.equal(e.card[k],undefined);
  }
  assert.match(slot('songs').intro,/不播放歌曲/);
  a.visit('square',119);assert.deepEqual(read().program,d.program);
});

test('跨年周末 · 五次实地选物的候选目标都在当前场景真实标牌中，只有原地可交',t=>{
  const {a,slot,send,make,read}=setup(t);
  const scenes=JSON.parse(readFileSync(new URL('../public/legacy/scene-data.json',import.meta.url),'utf8'));
  const spots=partyCards.flatMap(e=>e.cards.filter(c=>c.kind==='spot'));
  assert.equal(spots.length,5);
  for(const card of spots){
    const ids=scenes.find(s=>s.id===card.scene).signs.map(v=>v.id);
    for(const id of card.options)assert.ok(ids.includes(id),id);
  }
  const miss=make('secret',['moodnote']);no(()=>send(miss),'ROOM');
  a.visit('7',9);no(()=>send(miss),'ROOM');
  const q=make('secret',['rainmaking']);assert.equal(send(q).receipt.right,false);
  assert.equal(slot('secret').step,0);assert.equal(slot('secret').turn,1);
  assert.deepEqual(send(q).party,read());
  assert.equal(send(make('secret',['moodnote'])).receipt.right,true);
  a.visit('treeHouse',11);
  no(()=>send(make('secret',['moodnote'])),'FORM');
  send(make('secret',['summonSprit']));
  a.visit('midao',11);send(make('secret',['whisperCase']));
  const result=slot('secret');
  assert.equal(result.card,null);assert.equal(result.step,3);
  assert.deepEqual(result.saved.map(r=>[r.scene,r.server]),[['7',9],['treeHouse',11],['midao',11]]);
});

test('跨年周末 · 实地活动只观察，不启动砸蛋、挂袜、密语、树屋召唤或领取奖品',t=>{
  const {a,db,send,make,read}=setup(t);
  const before=a.profile();
  for(const [place,id]of [['7','moodnote'],['treeHouse','summonSprit'],['midao','whisperCase']]){
    a.visit(place,3);assert.equal(send(make('secret',[id])).receipt.right,true);
  }
  send(make('year',[1]));
  a.visit('1',3);send(make('year',['holidayTree']));send(make('year',[0]));
  a.visit('5',3);send(make('year',['villageEgg']));send(make('year',[2]));
  assert.equal(read().program[4].step,5);
  for(const table of ['winter_eggs','winter_hammers','crystal_ball_receipts','weekend_answers','weekend_desk']){
    assert.equal(db.prepare('SELECT count(*) AS n FROM '+table).get().n,0,table);
  }
  const after=a.profile();
  for(const k of ['coins','bankCoins','inventory','personalSpirit','citizen'])assert.deepEqual(after[k],before[k],k);
});

test('跨年周末 · 文学、图猜歌名、记步和十二星座有独立进度，答错可改，排序去重',t=>{
  const {a,send,make,slot,read}=setup(t);
  const before=a.profile();
  no(()=>send(make('dance',[0,1])),'FORM');no(()=>send(make('dance',[0,4,1])),'FORM');
  no(()=>send(make('stars',[0,0,2,3])),'FORM');no(()=>send(make('novel',['0'])),'FORM');
  assert.equal(send(make('dance',[1,0,2])).receipt.right,false);
  for(const [id,steps]of Object.entries({novel:[[0],[2],[1]],songs:[[1],[2],[0]],dance:[[0,1,2],[3,1,3,0],[2,2,1,0,3]],
    stars:[[3,1,0,2],[2,3,0,1],[1,3,0,2]]})){
    for(const picks of steps)assert.equal(send(make(id,picks)).receipt.right,true);
    assert.equal(slot(id).card,null);
  }
  assert.deepEqual(a.profile(),before);assert.deepEqual(read().program.map(e=>e.step),[3,3,0,3,0,3]);
  assert.equal(slot('dance').turn,4);
});

test('跨年周末 · 题号、身份、现场、原单必须匹配，暂停时只重读已写入的记录',t=>{
  const {a,b,actors,store,db,pause,send,make,read}=setup(t);
  const q=make('novel',[0]);
  for(const patch of [{issue:'75'},{scene:'home'},{owner:[]},{server:'1'},{slot:'winter'},{step:null},
    {step:{toString:null}},{turn:-1},{requestId:'x'},{reward:1},{picks:null},{picks:[2,2]},{picks:[false]}])
    no(()=>send({...q,...patch}),'FORM');
  no(()=>send({...q,step:1}),'STALE');no(()=>send({...q,owner:b.account}),'ROOM');
  no(()=>store.getWeekendParty(a.account,b.context),'ROOM');
  const old=actors.get(a.account);
  for(const patch of [{server:3},{owner:b.account},{scene:'1'},{teamId:4}]){
    actors.set(a.account,{...old,...patch});no(()=>read(),'ROOM');no(()=>send(q),'ROOM');
  }
  actors.set(a.account,old);
  const result=send(q);assert.equal(result.replayed,false);
  no(()=>send({...q,picks:[1]}),'CONFLICT');no(()=>send({...q,requestId:q.requestId.replaceAll('-','')}),'CONFLICT');
  pause(true);assert.deepEqual(send(q).receipt,result.receipt);no(()=>send(make('novel',[2])),'PAUSE');
  pause(false);db.exec("CREATE TRIGGER pause_party BEFORE INSERT ON weekend_party_turns BEGIN SELECT RAISE(ABORT,'paused'); END;");
  assert.throws(()=>send(make('novel',[2])),/paused/);
  assert.equal(read().program[0].step,1);assert.equal(read(b).program[0].step,0);
});

test('跨年周末 · 与原周末、75 期相互隔离，重开临时库后可在别站读取原场回单',t=>{
  const {a,store,actors,filename,now,make,send}=setup(t);
  a.visit('5',33);
  store.weekendAnswer(a.account,{owner:a.account,scene:'5',server:33,turn:0,question:0,choice:1,requestId:randomUUID()},a.context);
  a.visit('book',2);
  store.weekendDeskAction(a.account,{action:'answer',issue:'75',owner:a.account,scene:'book',server:2,
    turn:0,question:0,choice:2,requestId:randomUUID()},a.context);
  const q=make('novel',[0]),r=send(q);
  const next=createStore({filename,now,getLiveActor:(id,c)=>actors.get(id)?.sessionId===c.sessionId?actors.get(id):null});
  try{
    const c=next.createSession(a.account);
    const visit=(scene,server)=>{
      actors.set(a.account,{account:a.account,sessionId:c.sessionId,scene,server});
      next.savePosition(a.account,{scene,server,visitOwner:''});
    };
    visit('square',8);
    no(()=>next.weekendPartyAnswer(a.account,q,c),'ROOM');
    assert.deepEqual(next.getWeekendParty(a.account,c).party.program[0].recent,r.receipt);
    visit('book',2);assert.equal(next.getWeekendDesk(a.account,c).desk.current.solved,1);
    assert.equal(next.weekendPartyAnswer(a.account,q,c).replayed,true);
    visit('5',33);assert.equal(next.getWeekends(a.account,c).weekend.current.solved,1);
  }finally{next.close();}
});

test('跨年周末 HTTP · 读日程、同号双击和不同选项同时交题，仅一次向前推进',async t=>{
  const x=setup(t),{a,b,db,make,slot}=x;
  const call=await activityApi(t,x),path='weekend-party',answer=path+'/answer';
  assert.equal((await call(null,path)).status,401);assert.equal((await call(a,path+'?issue=75')).status,400);
  assert.equal((await call(a,path)).party.program.length,6);
  const q=make('songs',[1]);
  assert.equal((await call(b,answer,q)).status,409);
  const twice=await Promise.all([call(a,answer,q),call(a,answer,q)]);
  assert.deepEqual(twice.map(r=>r.replayed).sort(),[false,true]);assert.deepEqual(twice[0].receipt,twice[1].receipt);
  const race=await Promise.all([call(a,answer,make('songs',[2])),call(a,answer,make('songs',[0]))]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);assert.equal(slot('songs').turn,2);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
