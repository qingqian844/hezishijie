import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';

const base=Date.parse('2026-07-11T16:00:00+08:00');
function game(t,options={}){
  const g=sceneActivity(t,options),{store,now,tick,player,db}=g;
  tick(base-now());
  const a=player('小星河','4'),b=player('向日葵','5');
  const read=(p=a)=>store.getStarRain(p.account,p.context).rain;
  const send=(body,p=a)=>store.starRainAction(p.account,body,p.context);
  const patch=fn=>{
    const p=a.profile();fn(p);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  };
  const time=s=>tick(Date.parse(s+'+08:00')-now());
  return {...g,a,b,read,send,patch,time};
}
function pick(r,spot=0){
  return {action:'pick',scene:r.scene,server:r.server,wave:r.wave,spot,ticket:r.drops[spot].ticket,requestId:randomUUID()};
}
function trade(r,i=0){
  const {item,ticket}=r.offers[i];
  return {action:'exchange',scene:r.scene,server:r.server,balance:r.balance,confirmed:true,item,ticket,requestId:randomUUID()};
}
test('星星雨 · 北京时间两段、开场前一毫秒、截止瞬间和夏季重温标注',t=>{
  const {read,send,time,tick,now}=game(t);
  for(const d of ['2026-07-10','2026-07-11','2026-08-14','2026-08-15','2026-12-31']){
    for(const h of [16,19]){
      time(d+'T'+h+':00:00');tick(-1);
      assert.equal(read().next,now()+1);assert.equal(read().drops,undefined);
      tick();const r=read(),cmd=pick(r);
      assert.equal(r.season,['2026-07-11','2026-08-14'].includes(d));
      assert.equal(r.start,now());assert.equal(r.wave,now());assert.equal(r.drops.length,5);
      assert.equal(r.expires,now()+12000);assert.equal(r.end,now()+3600000);
      assert.equal(r.next,now()+(h===16?3:21)*3600000);
      tick(12000);assert.throws(()=>send(cmd),{code:'STAR_RAIN_WAVE'});
      tick(3600000-12001);const end=pick(read());tick();
      assert.throws(()=>send(end),{code:'STAR_RAIN_WAVE'});assert.equal(read().balance,0);
    }
  }
});

test('星星雨 · 同波跨城、跨站、重登不重生，两人独立，回包丢失后同单不重领',async t=>{
  const g=game(t),{a,b,read,send,tick}=g,api=await activityApi(t,g);
  const post=(body,p=a)=>api(p,'star-rain/action',body);
  const first=pick(read()),other=pick(read(b)),before=a.profile();
  assert.equal((await api(a,'star-rain')).rain.balance,0);
  assert.equal((await api(null,'star-rain')).status,401);
  assert.equal((await api(a,'star-rain?server=1')).status,400);
  assert.equal((await post(first,null)).status,401);
  for(const patch of [{amount:3},{account:b.account},{spot:5},{spot:-1},{spot:'0'},{server:0},{scene:4},{ticket:''},{requestId:'x'},{action:'claim'}])
    assert.equal((await post({...first,...patch})).status,400);
  assert.equal((await post({...first,spot:1})).code,'STAR_RAIN_STAR');
  assert.equal((await post({...first,scene:'5'},b)).code,'STAR_RAIN_STAR');
  const firstReplies=await Promise.all([post(first),post(first),post(first)]);
  assert.equal(firstReplies.filter(r=>r.replayed).length,2);
  assert.ok(firstReplies.every(r=>r.rain.balance===1&&r.receipt.after===1));
  assert.equal((await post({...first,requestId:randomUUID()})).code,'STAR_RAIN_TAKEN');
  assert.equal((await post({...first,spot:1})).code,'STAR_RAIN_REUSED');
  assert.equal(send(other,b).rain.balance,1);
  const old=pick(read(),2);
  a.visit('5');assert.equal(read().drops[0].receipt.requestId,first.requestId);
  assert.throws(()=>send(old),{code:'STAR_RAIN_PLACE'});
  assert.throws(()=>send({...old,scene:'5'}),{code:'STAR_RAIN_STAR'});
  a.visit('5',20);assert.ok(read().drops[0].receipt);
  assert.throws(()=>send({...old,scene:'5',server:20}),{code:'STAR_RAIN_STAR'});
  send(pick(read(),2));a.visit('4');tick(3600000);
  const oldReply=send(first);assert.equal(oldReply.replayed,true);assert.equal(oldReply.receipt.after,1);
  assert.equal(oldReply.rain.balance,2);assert.equal(oldReply.rain.drops,undefined);
  assert.equal(a.profile().coins,before.coins);
  assert.deepEqual(a.profile().inventory.items.filter(row=>row[1]==='yellowStar'),[['黄星星','yellowStar',3,2]]);
});

test('星星雨 · 逐颗捡满两百，满一百换一顶，手动换戴，不消耗龙虎星星、盒币或梦想之翼',t=>{
  const {store,a,read,send,patch,tick,db}=game(t);
  const keep=[['星星','12102',3,13],['梦想之翼','60020',3,300],['勇气之翼','60015',3,1]];
  patch(p=>p.inventory.items.push(...keep));
  const before=a.profile();
  for(let wave=0;wave<40;wave++){
    const r=read();
    for(let i=0;i<5;i++)assert.equal(send(pick(r,i)).receipt.after,wave*5+i+1);
    tick(12000);
  }
  const row=a.profile().inventory.items.at(-1);assert.equal(row[3],200);assert.equal(fleaItemDescriptor('items',row),null);
  assert.equal(read().offers[0].ticket,undefined);
  a.visit('square');const board=read();
  assert.equal(board.drops,undefined);assert.equal(board.balance,200);
  const one=trade(board),two=trade(board,1);
  assert.throws(()=>send({...one,confirmed:false}),{code:'STAR_RAIN_FORM'});
  assert.throws(()=>send({...one,item:'10370'}),{code:'STAR_RAIN_CHANGED'});
  assert.throws(()=>send({...one,price:1}),{code:'STAR_RAIN_FORM'});
  const r=send(one);
  assert.deepEqual([r.receipt.before,r.receipt.delta,r.receipt.after],[200,-100,100]);
  assert.equal(r.profile.outfit.hat,before.outfit.hat);assert.equal(r.rain.offers[0].owned,true);
  assert.throws(()=>send({...one,requestId:randomUUID()}),{code:'STAR_RAIN_OWNED'});
  assert.throws(()=>send(two),{code:'STAR_RAIN_CHANGED'});
  assert.equal(send(trade(read(),1)).rain.balance,0);
  assert.equal(send(one).replayed,true);assert.deepEqual(send(one).receipt,r.receipt);
  assert.equal(send(one).rain.balance,0);
  assert.deepEqual(a.profile().inventory.items,before.inventory.items);
  assert.equal(a.profile().coins,before.coins);
  for(const [id,name] of [['10369','奶泡泡盒帽'],['10370','嘎嘎的盒帽']]){
    const rows=a.profile().inventory.caps.filter(r=>r[0]===id);
    assert.deepEqual(rows,[[id,name,0,'Infinity','star-rain-v1']]);
    assert.equal(fleaItemDescriptor('caps',rows[0]),null);
    assert.equal(store.updateProfile(a.account,{outfit:{hat:id}}).outfit.hat,id);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM star_rain_receipts').get().n,202);
});

test('星星雨 · 仅本人当前公共房间可拾取或兑换，背包满、已拥有、跨房和存档失败不扣星星',t=>{
  let paused=false;
  const {a,b,read,send,actors,db,patch}=game(t,{isDeploymentDraining:()=>paused});
  const p=actors.get(a.account),cmd=pick(read());
  for(const change of [{owner:b.account},{teamId:3},{sessionId:'gone'},{server:2},{scene:'1'}]){
    actors.set(a.account,{...p,...change});
    assert.throws(()=>send(cmd),{code:'STAR_RAIN_ROOM'});assert.throws(()=>read(),{code:'STAR_RAIN_ROOM'});
  }
  actors.set(a.account,p);paused=true;
  assert.throws(()=>send(cmd),{code:'STAR_RAIN_PAUSE'});paused=false;
  patch(u=>u.inventory.items=Array.from({length:500},()=>['星星','12102',3]));
  assert.throws(()=>send(cmd),{code:'STAR_RAIN_FULL'});
  patch(u=>u.inventory.items[0]=['黄星星','yellowStar',3,99]);
  a.visit('square');assert.equal(read().offers[0].ticket,undefined);
  assert.throws(()=>send({...cmd,scene:'square'}),{code:'STAR_RAIN_FIELD'});
  const fake={...trade(read()),ticket:cmd.ticket};
  assert.throws(()=>send(fake),{code:'STAR_RAIN_LACK'});
  a.visit('4');assert.equal(send(cmd).rain.balance,100);
  a.visit('square');const r=read(),order=trade(r);
  a.visit('4');assert.throws(()=>send({...order,scene:'4'}),{code:'STAR_RAIN_SQUARE'});
  a.visit('square');
  patch(u=>u.inventory.caps.push(['10370','嘎嘎的盒帽',0,'Infinity']));
  assert.throws(()=>send(trade(r,1)),{code:'STAR_RAIN_OWNED'});
  const saved=a.profile();
  db.exec("CREATE TRIGGER reject_rain BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'rain save'); END");
  assert.throws(()=>send(order),/rain save/);assert.deepEqual(a.profile(),saved);assert.equal(read().balance,100);
  assert.equal(read().offers[0].receipt,undefined);
  db.exec('DROP TRIGGER reject_rain');
  assert.equal(send(order).rain.balance,0);
  patch(u=>u.inventory.items.push(['黄星星','yellowStar',3,0]));
  assert.throws(()=>read(),{code:'STAR_RAIN_BAG'});
});

test('星星雨 · 真实接口确认兑换、跨日重开与重复请求只查原单',async t=>{
  const g=game(t),{a,patch,read,db,tick,actors,filename,now}=g,api=await activityApi(t,g);
  patch(p=>p.inventory.items.push(['黄星星','yellowStar',3,100]));
  a.visit('square',20);
  const cmd=trade(read(),1);
  const post=body=>api(a,'star-rain/action',body);
  assert.equal((await post({...cmd,account:a.account})).status,400);
  const replies=await Promise.all([post(cmd),post(cmd),post({...cmd,requestId:randomUUID()})]);
  assert.equal(replies.filter(r=>r.replayed===false).length,1);
  assert.equal(replies.find(r=>r.status===409).code,'STAR_RAIN_OWNED');
  const {receipt}=replies.find(r=>r.replayed===false);
  tick(86400000);
  const store=createStore({filename,now,getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
  try{
    const current=store.starRainAction(a.account,receipt.requestId===cmd.requestId?cmd:{...cmd,requestId:receipt.requestId},a.context);
    assert.deepEqual(current.receipt,receipt);assert.equal(current.replayed,true);
    assert.equal(current.rain.balance,0);assert.equal(current.rain.offers[1].owned,true);
    assert.equal(db.prepare('SELECT count(*) n FROM star_rain_receipts').get().n,1);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{store.close();}
});
