import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';

function setup(t){
  const g=sceneActivity(t),{store,player,db}=g;
  const a=player('小青柠','book'),b=player('小黄柠','coffee2');
  const read=(p=a)=>store.getLemonHats(p.account,p.context).lemon;
  const send=(cmd,p=a)=>store.lemonHatAction(p.account,cmd,p.context);
  const patch=fn=>{
    const p=a.profile();fn(p);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  };
  return {...g,a,b,read,send,patch};
}
function order(v,i=0,text='好想来一场冒险！',erase=false){
  const o=v.offers[i],action=erase?'forget':o.action;
  return {action,item:o.item,scene:v.scene,server:v.server,confirmed:true,ticket:erase?o.forgetTicket:o.ticket,
    requestId:randomUUID(),...(action==='answer'&&{text})};
}

test('柠檬娃娃 · 三周推推独立保存，跨站接着领取，帽子可用，原话题、个人页、其他账号读不到文字',t=>{
  const {a,b,db,store,send,read}=setup(t);
  const before=a.profile();
  assert.deepEqual(read().offers.map(o=>o.item),['10369','10370','10374']);
  for(let i=0;i<3;i++){
    const cmd=order(read(),i,'  小盒子去远方e\u0301  ');
    const saved=send(cmd);
    assert.equal(saved.lemon.offers[i].answer.text,'小盒子去远方é');
    assert.equal(JSON.stringify(saved.receipt).includes('小盒子'),false);
    assert.equal(JSON.stringify(a.profile()).includes('去远方'),false);
    assert.equal(JSON.stringify(read(b)).includes('去远方'),false);
    assert.equal(read(b).offers[i].action,'answer');
    assert.equal(read().offers[i].action,'claim');
    assert.equal(send(cmd).replayed,true);
    assert.throws(()=>send({...cmd,text:'西瓜'}),{code:'LEMON_REUSED'});
    assert.throws(()=>send({...cmd,requestId:randomUUID()}),{code:'LEMON_STEP'});
  }
  assert.equal(db.prepare('SELECT count(*) n FROM topic_bubbles').get().n,0);
  assert.deepEqual(a.profile().inventory,before.inventory);
  const stale=order(read());a.visit('coffee2',20);
  assert.throws(()=>send(stale),{code:'LEMON_PLACE'});
  assert.throws(()=>send({...stale,scene:'coffee2',server:20}),{code:'LEMON_STEP'});
  for(const i of [2,0,1]){
    const cmd=order(read(),i),r=send(cmd);
    assert.equal(r.profile.outfit.hat,before.outfit.hat);
    assert.equal(r.lemon.offers[i].claim.requestId,cmd.requestId);
    assert.equal(send(cmd).replayed,true);
    assert.throws(()=>send({...cmd,requestId:randomUUID()}),{code:'LEMON_OWNED'});
    const hat=r.profile.inventory.caps.at(-1);
    assert.deepEqual(hat,[cmd.item,read().offers[i].name,0,'Infinity','lemon-gift-v1']);
    assert.equal(fleaItemDescriptor('caps',hat),null);
  }
  assert.deepEqual(a.profile().inventory.items,before.inventory.items);
  assert.equal(a.profile().coins,before.coins);
  assert.equal(a.profile().inventory.caps.length,before.inventory.caps.length+3);
  for(const id of ['10369','10370','10374'])assert.equal(store.updateProfile(a.account,{outfit:{hat:id}}).outfit.hat,id);
});

test('柠檬娃娃 · 先免费再回广场、先花星星再回书屋，两处只保存一顶，过期确认不再扣星',t=>{
  const {a,store,patch,read,send,db}=setup(t);
  patch(p=>p.inventory.items.push(['黄星星','yellowStar',3,200]));
  send(order(read(),0));send(order(read(),1));
  const old=order(read(),1);
  const rain=()=>store.getStarRain(a.account,a.context).rain;
  const exchange=cmd=>store.starRainAction(a.account,cmd,a.context);
  const buy=i=>{
    const r=rain(),{item,ticket}=r.offers[i];
    return {action:'exchange',item,ticket,scene:'square',confirmed:true,balance:r.balance,server:1,requestId:randomUUID()};
  };
  a.visit('square');const oldBuy=buy(0);
  a.visit('book');send(order(read()));
  a.visit('square');assert.equal(rain().offers[0].ticket,undefined);
  assert.throws(()=>exchange(oldBuy),{code:'STAR_RAIN_OWNED'});
  assert.equal(rain().balance,200);
  assert.equal(exchange(buy(1)).rain.balance,100);
  a.visit('book');assert.equal(read().offers[1].action,undefined);
  assert.throws(()=>send(old),{code:'LEMON_OWNED'});
  assert.equal(a.profile().inventory.items.find(r=>r[1]==='yellowStar')[3],100);
  assert.deepEqual(a.profile().inventory.caps.filter(r=>['10369','10370'].includes(r[0])).map(r=>r[4]),['lemon-gift-v1','star-rain-v1']);
  assert.equal(db.prepare("SELECT count(*) n FROM lemon_hat_cards WHERE action='claim'").get().n,1);
});

test('柠檬娃娃 · 题目、本人会话、原房间、输入和确认必须一致，写入失败不发帽，文字可清除',t=>{
  const {a,b,db,store,actors,patch,read,send}=setup(t);
  const cmd=order(read(),2);
  assert.throws(()=>store.getLemonHats(a.account,b.context),{code:'LEMON_ROOM'});
  const actor=actors.get(a.account);
  for(const change of [{scene:'4'},{server:20},{owner:'别人'},{teamId:1}]){
    actors.set(a.account,{...actor,...change});
    assert.throws(()=>send(cmd),{code:'LEMON_ROOM'});
  }
  actors.set(a.account,actor);
  for(const changes of [{confirmed:1},{item:'10373'},{requestId:1},{action:'toString'},{account:a.account},{text:undefined,coins:4}]){
    assert.throws(()=>send({...cmd,...changes}),{code:'LEMON_FORM'});
  }
  for(const text of ['',null,[],'\u0301','<b>','a\n','\u202ehi','a\u0000','www.test','10000000','兔'.repeat(41)]){
    assert.throws(()=>send({...cmd,text}),{code:'LEMON_TEXT'});
  }
  const {text,...early}=cmd;
  assert.throws(()=>send({...early,action:'claim'}),{code:'LEMON_STEP'});
  assert.throws(()=>send({...cmd,item:'10370'}),{code:'LEMON_STEP'});
  const fresh=order(read(),2,'🍋'.repeat(40));
  const answer=send(fresh).lemon;
  const clear=order(answer,2,'',true);
  assert.throws(()=>send({...clear,confirmed:false}),{code:'LEMON_FORM'});
  assert.equal(send(clear).lemon.offers[2].answer.text,undefined);
  assert.equal(send(clear).replayed,true);
  assert.throws(()=>send(fresh),{code:'LEMON_REUSED'});
  assert.equal(db.prepare('SELECT count(message) n FROM lemon_hat_cards').get().n,0);
  assert.equal(read().offers[2].action,'claim');
  const claim=order(read(),2);
  db.exec("CREATE TRIGGER halt BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'fail_504'); END");
  assert.throws(()=>send(claim),/fail_504/);
  db.exec('DROP TRIGGER halt');
  assert.equal(read().offers[2].claim,undefined);
  assert.equal(read().offers[2].owned,false);
  const caps=a.profile().inventory.caps;
  patch(p=>p.inventory.caps=Array.from({length:10000},()=>['10001','测试帽',0,'Infinity']));
  assert.throws(()=>send(claim),{code:'LEMON_FULL'});
  patch(p=>p.inventory.caps=caps);
  assert.equal(send(claim).lemon.offers[2].owned,true);
});

test('柠檬娃娃 · 本机接口仅登录本人，重复确认和跨日重开只查一次，其他玩家看不到记录',async t=>{
  const g=setup(t),{a,b,now,actors,filename,db,tick}=g,api=await activityApi(t,g);
  const path='lemon-hats',write=body=>api(a,path+'/action',body);
  assert.equal((await api(null,path)).status,401);
  a.visit('coffee2',20);b.visit('coffee2',20);
  const text='一起来看盒子电影',answer=order((await api(a,path)).lemon,1,text);
  assert.equal((await write(answer)).status,200);
  assert.equal(JSON.stringify(await api(b,path)).includes(text),false);
  const cmd=order((await api(a,path)).lemon,1);
  assert.equal((await write({...cmd,price:100})).status,400);
  const results=await Promise.all([write(cmd),write(cmd),write({...cmd,requestId:randomUUID()})]);
  const hit=results.find(r=>r.replayed===false);
  assert.equal(results.filter(r=>r.replayed===false).length,1);
  assert.equal(results.find(r=>r.status===409).code,'LEMON_OWNED');
  tick(86400000);
  const store=createStore({filename,now,getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
  try{
    const second=store.lemonHatAction(a.account,{...cmd,requestId:hit.receipt.requestId},a.context);
    assert.equal(second.replayed,true);assert.deepEqual(second.receipt,hit.receipt);
    assert.equal(second.lemon.offers[1].answer.text,text);
    assert.equal(second.profile.inventory.caps.filter(c=>c[0]==='10370').length,1);
    assert.equal(db.prepare("SELECT count(*) n FROM lemon_hat_cards WHERE action='claim'").get().n,1);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{store.close();}
});
