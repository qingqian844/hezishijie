import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

function setup(t,options){
  const g=sceneActivity(t,options),{player,store,db}=g;
  const a=player('七彩豆','7'),b=player('花园豆','7');
  const read=(p=a)=>store.getTuitui(p.account,p.context).tuitui.badges[0];
  const send=(body,p=a)=>store.tuituiAction(p.account,body,p.context);
  const make=(action='post',text='云上开出了一朵星星花',p=a)=>({
    action,owner:p.account,badge:'dream',server:p.profile().server,version:read(p).version,requestId:randomUUID(),
    confirmed:true,...(action==='post'&&{text})
  });
  const history=()=>db.prepare('SELECT * FROM tuitui_actions ORDER BY rowid').all();
  return {...g,a,b,read,send,make,history};
}

test('重温旧梦 · 首篇计一次，通知跨站读，清除不留原文，再写不再发勋章',t=>{
  const {a,b,read,send,make,store,history,tick,db,now}=setup(t);
  const before=a.profile(),empty=read(),bread=store.getMoodBread(a.account);
  assert.deepEqual(empty,{badge:'dream',name:'重温旧梦',version:0,earnedAt:null,readAt:null});
  assert.throws(()=>send(make('forget')),{code:'TUITUI_EMPTY'});
  assert.throws(()=>send(make('read')),{code:'TUITUI_READ'});
  const body=make('post','  小星星在夜空里喝 cafe\u0301  '),first=send(body),answer='小星星在夜空里喝 café';
  assert.equal(first.receipt.awarded,true);assert.equal(first.replayed,false);
  assert.deepEqual(read(),{...empty,version:1,earnedAt:now(),text:answer});
  assert.deepEqual(read(b),empty);assert.deepEqual(a.profile(),before);
  assert.deepEqual(store.getMoodBread(a.account),bread);
  assert.ok(!JSON.stringify([history(),first.receipt,store.getMoodBread(b.account)]).includes('小星星'));
  assert.deepEqual(send({...body,text:answer}).receipt,first.receipt);
  assert.equal(send(body).replayed,true);
  assert.throws(()=>send({...body,text:'另一场梦'}),{code:'TUITUI_REUSED'});
  assert.throws(()=>send(make()),{code:'TUITUI_EXISTS'});
  const outdated=make('forget');
  a.visit('book',20);tick(86400000);
  assert.throws(()=>send(body),{code:'TUITUI_STATION'});
  const mark=make('read'),ack=send(mark);
  assert.equal(ack.receipt.awarded,false);
  const seen=read();assert.equal(seen.readAt,now());assert.equal(seen.earnedAt,first.receipt.at);
  assert.throws(()=>send({...outdated,server:20}),{code:'TUITUI_CHANGED'});
  assert.throws(()=>send(make('read')),{code:'TUITUI_READ'});
  const erase=make('forget');send(erase);assert.equal(send(erase).replayed,true);
  assert.ok(!('text' in read()));
  assert.equal(db.prepare('SELECT message FROM tuitui_badges').get().message,null);
  assert.ok(!JSON.stringify(history()).includes('小星星'));
  a.visit('7',1);
  assert.throws(()=>send(body),{code:'TUITUI_REUSED'});
  tick(5000);
  const again=send(make());
  assert.equal(again.receipt.awarded,false);
  assert.deepEqual(read(),{...seen,version:4,text:make().text});
  assert.equal(history().filter(e=>JSON.parse(e.receipt).awarded).length,1);
  assert.deepEqual(read(b),empty);
});

test('重温旧梦 · 仅本人的当前会话、站台和有效版本可确认，拒绝多余字段、无效内容和借用旧号',t=>{
  const {a,b,read,make,send,store,actors,history}=setup(t),body=make();
  for(const patch of [{confirmed:1},{badge:'medal'},{badge:'constructor'},{version:-1},{version:1.2},
    {version:'0'},{amount:1},{earnedAt:2},{requestId:'--'},{action:'read'},{action:'__proto__'},
    {action:'forget'},{action:'give'},{server:-2},{account:b.account}])
    assert.throws(()=>send({...body,...patch}),{code:'TUITUI_FORM'});
  for(const text of [null,7,['字'],'','　 ','\u0301','<字>','今天\n晚上','天\u200b天','妙'.repeat(41),
    'https://example.test','１２３４５６７','a@example.test','\ud800'])
    assert.throws(()=>send({...body,text}),{code:'TUITUI_TEXT'});
  assert.throws(()=>send({...body,owner:b.account}),{code:'TUITUI_STATION'});
  assert.throws(()=>send(body,b),{code:'TUITUI_STATION'});
  assert.throws(()=>store.getTuitui(a.account,b.context),{code:'TUITUI_STATION'});
  assert.throws(()=>store.tuituiAction(a.account,body,{}),{code:'TUITUI_STATION'});
  const here=actors.get(a.account);actors.set(a.account,{...here,scene:'book'});
  assert.throws(()=>read(),{code:'TUITUI_STATION'});assert.throws(()=>send(body),{code:'TUITUI_STATION'});
  actors.set(a.account,here);assert.deepEqual(history(),[]);
  send({...body,text:'🌻'.repeat(40)});
  assert.equal(Array.from(read().text).length,40);
  assert.throws(()=>send({...make('read'),requestId:body.requestId}),{code:'TUITUI_REUSED'});
  assert.equal(read().readAt,null);
});

test('重温旧梦 · 收据失败或暂停写入时整笔回退，暂停前的原单仍然可读',t=>{
  let pause=false;
  const {db,read,send,make,history}=setup(t,{isDeploymentDraining:()=>pause});
  const draft=make(),blank=read();
  const block=()=>db.exec("CREATE TRIGGER pause_post BEFORE INSERT ON tuitui_actions BEGIN SELECT RAISE(ABORT,'test rollback'); END");
  block();assert.throws(()=>send(draft),/test rollback/);
  assert.deepEqual(read(),blank);assert.deepEqual(history(),[]);
  db.exec('DROP TRIGGER pause_post');send(draft);
  const posted=read();block();
  for(const kind of ['read','forget']){
    assert.throws(()=>send(make(kind)),/test rollback/);assert.deepEqual(read(),posted);
  }
  db.exec('DROP TRIGGER pause_post');pause=true;
  assert.throws(()=>send(make('read')),{code:'TUITUI_PAUSE'});
  assert.equal(send(draft).replayed,true);assert.equal(history().length,1);
});

test('推推勋章 · 两个账号的本机接口并发、换页和跨日重开，公开面包墙与他人读取均无梦境',async t=>{
  const g=setup(t),{a,b,make,read,filename,db,actors,tick,now,history}=g,api=await activityApi(t,g);
  const post=(body,p=a)=>api(p,'tuitui/action',body);
  assert.equal((await api(null,'tuitui')).status,401);
  assert.equal((await api(b,'tuitui?owner='+a.account)).status,400);
  const draft=make(),text=draft.text;
  assert.equal((await post(draft,b)).status,409);
  assert.equal((await api(a,'tuitui/action?badge=dream',draft)).status,400);
  assert.equal((await post({...draft,customer:b.account})).status,400);
  const calls=await Promise.all([post(draft),post(draft),post(draft)]);
  assert.ok(calls.every(c=>c.status===200));assert.equal(calls.filter(c=>!c.replayed).length,1);
  assert.ok(calls.every(c=>c.receipt.at===calls[0].receipt.at));
  assert.equal((await post({...draft,requestId:randomUUID()})).status,409);
  assert.deepEqual((await api(a,'tuitui')).tuitui.badges[0],read());
  assert.equal((await post({...draft,owner:b.account,text:'夜空有三朵花'},b)).status,200);
  for(const [p,url] of [[a,'session'],[a,'mood-bread'],[b,'tuitui'],[b,'mood-bread']]){
    const r=await api(p,url);
    assert.equal(r.status,200);assert.ok(!JSON.stringify(r).includes(text));
  }
  assert.equal(history().length,2);tick(86400000);
  const store=createStore({filename,now,getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
  try{
    const r=store.tuituiAction(a.account,draft,a.context);
    assert.equal(r.replayed,true);assert.deepEqual(r.receipt,calls[0].receipt);
    assert.equal(r.tuitui.badges[0].text,text);assert.equal(history().length,2);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{store.close();}
});
