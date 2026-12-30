import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import {BOX_RECORD_PRIZE as cup} from '../server/box-record-prize.mjs';
import {lifeCatalog,placeableFurniture,LIFE_RULES} from '../server/life-catalog.mjs';
import {yardDay} from '../server/home-growth.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {recordYard} from './helpers/box-record-yard.mjs';
import {blocks} from './helpers/duel-blocks.mjs';

const err=code=>({code:'RECORD_'+code});
const cups=p=>p.inventory.furniture.filter(row=>row[0]===cup.id);
function garden(x){
  const {p,store,actors,home,yard,now,host,player,friend,read,form,act}=x;
  const wear=hat=>store.updateProfile(p.account,{outfit:{hat}});
  const square=()=>{p.visit('square');return store.claimGift(p.account,'bee',p.context);};
  const own=(q,action,more={})=>{
    const owner=q.account;
    if(q.context.expiresAt<=now()+3600000)Object.assign(q.context,store.createSession(owner));
    store.savePosition(owner,{scene:'home',server:1,visitOwner:owner});
    actors.set(owner,{owner,sessionId:q.context.sessionId,server:1,scene:'home',account:owner});
    return store.yardAction(owner,{owner,action,day:yardDay(now()),...more},q.context);
  };
  function bloom(q=host){
    own(q,'claimShare');home(p);yard('claimShare');wear('share');
    home(q);yard('exchange',{partner:q.account});
    own(q,'nurture',{level:0});
  }
  function extra(){
    const q=player('花园朋友','1');friend(q);bloom(q);return q;
  }
  const pollen=()=>yard('pollinate');
  const claim=()=>act(form('claim'));
  return {...x,wear,square,bloom,extra,pollen,claim,read};
}
// 仅给边界用例准备本机里程碑；完整路径用真实跳绳、魔球、扫地、双人对局和二百次授粉。
function milestone(t,count=200,options={}){
  const x=recordYard(t,options);
  x.enroll();
  x.db.prepare('UPDATE box_records SET jump=1000,zuma=2500,sweep=100,duel=3,pollen=? WHERE account=?').run(count,x.p.account);
  return garden(x);
}

test('完整五关 · 由真实同站对局三胜到广场变身，十位好友二十天授粉两百次再回乐园',t=>{
  const x=recordYard(t);x.firstThree();
  const matches=blocks(t,x);for(let i=0;i<3;i++)matches.win();
  const {p,host,read,bloom,extra,square,home,pollen,nextDay,claim,store,db}=garden(x);
  assert.equal(read().step,5);assert.equal(read().openThrough,5);
  bloom();const friends=[host,...Array.from({length:9},extra)];
  const machine=square();assert.equal(machine.profile.outfit.hat,'bee');
  const oldHoney=p.profile().inventory.items.filter(row=>row[1]==='12139').length;
  for(let day=0;day<20;day++){
    if(day)nextDay();
    for(const [index,q] of friends.entries()){
      home(q,day%2?2:1);
      const r=pollen();
      assert.equal(r.yard.garden.self.pollenLeft,9-index);
      assert.equal(r.yard.garden.pollinated,true);
      if(day===0&&index===0)assert.throws(pollen,{code:'YARD_POLLINATED'});
    }
    assert.equal(read().progress.pollen,(day+1)*10);
    assert.equal(read().step,day===19?6:5);
  }
  assert.equal(p.profile().inventory.items.filter(row=>row[1]==='12139').length,oldHoney+200);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM yard_events WHERE kind='pollen' AND actor=?").get(p.account).n,200);
  for(const q of friends){
    assert.equal(db.prepare('SELECT fruit FROM yard_flowers WHERE account=?').get(q.account).fruit,20);
    assert.equal(store.getBoxRecord(q.account,q.context).record.progress.pollen,0);
  }
  assert.equal(read().prize.held,false);assert.throws(claim,err('ROOM'));
  nextDay();home();pollen();assert.equal(read().progress.pollen,200);
  p.visit('2');const result=claim();
  assert.equal(result.record.step,7);assert.equal(result.record.prize.held,true);
  assert.equal(result.receipt.itemId,cup.id);assert.equal(result.record.history.length,2);
  assert.deepEqual(cups(p.profile()),[[cup.id,cup.name,0,'Infinity']]);
  assert.throws(claim,err('OWNED'));
});

test('任务外授粉、库存、自己的花、未开花、没戴帽和已授过的花不算，旧帽别名沿用',t=>{
  const x=recordYard(t),{p,home,host,square,bloom,read,db,pollen,wear,nextDay,claim}=garden(x);
  x.enroll();bloom();square();home();pollen();assert.equal(read().progress.pollen,0);
  db.prepare('UPDATE box_records SET jump=1000,zuma=2500,sweep=100,duel=3 WHERE account=?').run(p.account);
  assert.equal(read().progress.pollen,0);assert.throws(pollen,{code:'YARD_POLLINATED'});
  home(p);assert.throws(pollen,{code:'YARD_SELF'});
  const bud=x.player('没有开花','1');x.friend(bud);home(bud);assert.throws(pollen,{code:'YARD_BUD'});
  nextDay();home(host);wear('default');assert.throws(pollen,{code:'YARD_BEE'});
  const old=p.profile();old.inventory.caps.find(row=>row[0]==='bee')[0]='10112';
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(old),p.account);
  assert.equal(square().profile.outfit.hat,'10112');home();pollen();assert.equal(read().progress.pollen,1);
  p.visit('2');assert.throws(claim,err('GOAL'));assert.equal(cups(p.profile()).length,0);
});

test('奖杯进家具仓库，独立于急速前进奖品，可摆、可收、好友可见且不可买赠',t=>{
  const {p,claim,store,host,read,filename,now}=milestone(t);
  const {account,context}=p,home=body=>store.homeAction(account,body,context);
  const catalog=lifeCatalog();
  assert.deepEqual(catalog.boxRecordPrize,cup);assert.deepEqual(placeableFurniture(cup.id),cup);
  assert.equal(catalog.prizes.length,3);assert.equal(catalog.prizes.some(item=>item.id===cup.id),false);
  assert.notEqual(catalog.sprintFivePrize.id,cup.id);
  assert.equal(catalog.furniture.some(item=>item.id===cup.id),false);
  const position={action:'place',room:'mushroom1',itemId:cup.id,x:521,y:377,rotation:0};
  assert.throws(()=>home(position));assert.throws(()=>home({action:'buy',itemId:cup.id}));
  const before=p.profile(),saved=claim();assert.equal(saved.profile.coins,before.coins);
  assert.deepEqual(saved.profile.inventory.furniture,[...before.inventory.furniture,...cups(saved.profile)]);
  const send=()=>store.giftHome(account,{recipient:host.account,itemId:cup.id,quantity:1,message:'纪念'});
  assert.throws(send,{code:'FURNITURE_NOT_FOUND'});
  p.visit('mushroom1');
  const inv=()=>store.getHome(account).home.inventory.find(row=>row.itemId===cup.id);
  assert.equal(inv().available,1);
  const placed=home(position).placement;
  assert.equal(inv().available,0);assert.equal(inv().owned,1);
  assert.throws(()=>home(position),{code:'FURNITURE_UNAVAILABLE'});
  const guest=store.getHome(host.account,account).home;
  assert.equal(guest.placements.find(item=>item.id===placed.id).itemId,cup.id);
  assert.equal(guest.inventory.some(row=>row.itemId===cup.id),false);
  home({action:'store',placementId:placed.id});assert.equal(inv().available,1);
  home(position);const next=createStore({filename,now});
  try{
    assert.equal(next.getHome(account).home.placements.at(-1).itemId,cup.id);
    assert.equal(next.getBoxRecord(account,context).record.step,7);
    assert.equal(cups(next.getProfile(account)).length,1);
  }finally{next.close();}
  const replay=store.boxRecordAction(account,{action:'check',requestId:saved.receipt.requestId},context);
  assert.deepEqual(replay.receipt,saved.receipt);assert.equal(replay.record.step,7);
  assert.equal(replay.profile.scene,'mushroom1');assert.equal(read().prize.held,true);
});

test('最后一次授粉与院子、蜂蜜、进度同一事务，写失败能再次授粉',t=>{
  const {square,bloom,home,pollen,read,db,p,host,store}=milestone(t,199);
  bloom();square();home();const before=p.profile();
  db.exec('CREATE TRIGGER fail_pollinate BEFORE UPDATE ON box_records BEGIN SELECT RAISE(IGNORE); END');
  assert.throws(pollen,err('WRITE'));
  assert.equal(read().progress.pollen,199);assert.equal(read().step,5);
  assert.deepEqual(p.profile(),before);assert.equal(store.getYard(p.account,host.account).yard.garden.pollinated,false);
  assert.equal(db.prepare('SELECT fruit FROM yard_flowers WHERE account=?').get(host.account).fruit,0);
  db.exec('DROP TRIGGER fail_pollinate');pollen();
  assert.equal(read().step,6);assert.equal(read().progress.pollen,200);
  assert.throws(pollen,{code:'YARD_POLLINATED'});
});

test('满库、旧存档已持有、错误站台和更新暂停均保留成绩，领奖写入中断不留半单',t=>{
  let paused=false;
  const {p,db,read,claim,form,act,actors}=milestone(t,200,{isDeploymentDraining:()=>paused});
  const before=p.profile(),write=profile=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  const full=structuredClone(before);
  full.inventory.furniture=Array.from({length:LIFE_RULES.maxFurniture},()=>['14317','老奖杯',0,'Infinity']);
  write(full);assert.equal(read().prize.full,true);assert.throws(claim,err('FULL'));assert.equal(read().step,6);
  const existing=structuredClone(before);existing.inventory.furniture.push([cup.id,cup.name,0,'Infinity']);write(existing);
  assert.throws(claim,err('OWNED'));assert.equal(cups(p.profile()).length,1);write(before);
  const payload=form('claim');
  for(const extra of [{confirmed:false},{itemId:cup.id},{amount:2},{pollen:200}]){
    assert.throws(()=>act({...payload,...extra}),err('FIELDS'));
  }
  actors.get(p.account).server=2;assert.throws(claim,err('ROOM'));actors.get(p.account).server=1;
  paused=true;assert.throws(claim,err('PAUSE'));paused=false;
  db.exec("CREATE TRIGGER stop_cup BEFORE INSERT ON box_record_steps WHEN NEW.action='claim' BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>act(payload),err('WRITE'));assert.deepEqual(p.profile(),before);
  assert.equal(read().history.length,1);assert.equal(read().step,6);
  db.exec("DROP TRIGGER stop_cup;CREATE TRIGGER miss_cup BEFORE UPDATE ON users BEGIN SELECT RAISE(IGNORE); END");
  assert.throws(()=>act(payload),err('WRITE'));assert.equal(read().step,6);
  db.exec('DROP TRIGGER miss_cup');
  const won=act(payload);assert.equal(won.record.step,7);assert.equal(cups(won.profile).length,1);
  assert.equal(act(payload).replayed,true);assert.equal(cups(p.profile()).length,1);
  assert.throws(()=>act({...payload,action:'enroll'}),err('CONFLICT'));
});

test('HTTP 丢失领奖回包，异站重查原单和当前家具，不能查他人，不能重复发放',async t=>{
  const x=milestone(t),{p,host,form}=x,api=await activityApi(t,x);
  const body=form('claim'),check={action:'check',requestId:body.requestId};
  const post=(data,user=p)=>api(user,'box-record/action',data);
  p.visit('2',2);assert.equal((await post(body)).code,'RECORD_STALE');p.visit('2');
  const reply=await post(body);assert.equal(reply.status,200);assert.equal(reply.replayed,false);
  p.visit('square',2);
  const current=await post(check);assert.equal(current.receipt.server,1);
  assert.equal(current.profile.server,2);assert.equal(current.record.server,2);
  assert.equal(current.receipt.itemId,cup.id);assert.equal(current.replayed,true);
  assert.equal((await post(check,host)).status,404);
  assert.equal((await post(body)).replayed,true);assert.equal(cups(p.profile()).length,1);
  const reread=await api(p,'box-record');assert.equal(reread.record.history.length,2);
  assert.equal(reread.record.step,7);assert.equal(reread.record.prize.held,true);
});
