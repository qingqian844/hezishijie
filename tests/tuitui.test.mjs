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

function image(g,pixels='a8+/'.repeat(3600),who=g.a){
  const face=g.store.getTuitui(who.account,who.context).tuitui.badges.find(c=>c.badge==='face');
  return {owner:who.account,action:'photo',badge:'face',pixels,version:face.version,server:who.profile().server,confirmed:true,requestId:randomUUID()};
}
function command(pic,action,version){
  const {pixels,...base}=pic;
  return {...base,action,requestId:randomUUID(),version};
}

test('有头有脸 · 两枚勋章分别计数，替换和清除只留当时的获得与查收时间，不占用胶片或发公开头像',t=>{
  const g=setup(t),{store,a,b,history,db,send,tick,read,make}=g;
  const face=(who=a)=>store.getTuitui(who.account,who.context).tuitui.badges[1];
  const before=a.profile(),camera=store.getCamera(a.account,a.context),old=face(),dream=make();
  assert.deepEqual(old,{badge:'face',name:'有头有脸',version:0,earnedAt:null,readAt:null});
  const p=image(g),first=send(p);
  assert.equal(first.receipt.awarded,true);assert.equal(first.replayed,false);
  assert.equal(send(p).replayed,true);
  assert.deepEqual(face(),{...old,earnedAt:first.receipt.at,version:1,pixels:p.pixels});
  assert.deepEqual(a.profile(),before);assert.deepEqual(store.getCamera(a.account,a.context),camera);
  assert.deepEqual(face(b),old);
  assert.ok(!JSON.stringify([history(),before,read(),store.getMoodBread(a.account)]).includes(p.pixels));
  tick(500);send(dream);
  const dreamEntry=read();assert.equal(dreamEntry.text,dream.text);
  assert.equal(dreamEntry.readAt,null);assert.equal(face().readAt,null);
  tick(500);
  const mark=send(command(p,'read',1));
  assert.equal(face().readAt,mark.receipt.at);assert.deepEqual(read(),dreamEntry);
  const prior=face();
  assert.equal(send(p).replayed,true);
  tick(500);const other=image(g,'A'.repeat(14400));
  assert.equal(send(other).receipt.awarded,false);
  assert.deepEqual(face(),{...prior,pixels:other.pixels,version:3});
  assert.throws(()=>send(p),{code:'TUITUI_REUSED'});
  const clear=command(other,'forget',3);
  assert.equal(send(clear).receipt.awarded,false);assert.equal(send(clear).replayed,true);
  assert.ok(!('pixels' in face()));
  assert.equal(db.prepare("SELECT message FROM tuitui_badges WHERE badge='face'").get().message,null);
  assert.throws(()=>send(other),{code:'TUITUI_REUSED'});
  assert.equal(send(image(g)).receipt.awarded,false);
  assert.deepEqual(face(),{...prior,version:5});assert.deepEqual(read(),dreamEntry);
  assert.equal(history().filter(e=>JSON.parse(e.receipt).awarded).length,2);
});

test('推推头像 · 只收固定 60 × 60 RGB 像素，旧照片、借用梦境的确认、错站和写入失败都不改头像',t=>{
  const g=setup(t),{a,b,send,db,history}=g;
  const pic=image(g),fresh=()=>image(g,'Y'.repeat(14400));
  for(const pixels of [undefined,0,['a'],null,'https://example.test/face.png','data:image/png;base64,AAA=',
    'a'.repeat(14399),'a'.repeat(14401),'a'.repeat(14399)+'=','a'.repeat(14399)+'\n'])
    assert.throws(()=>send({...pic,pixels}),{code:'TUITUI_PIXELS'});
  for(const extra of [{src:'a'},{width:60},{text:'画一朵花'},{raw:true},{badge:'dream'},
    {badge:'other'},{file:'flower.png'},{action:'forget'},{confirmed:false},{action:'post'}])
    assert.throws(()=>send({...pic,...extra}),{code:'TUITUI_FORM'});
  assert.throws(()=>send({...g.make(),badge:'face'}),{code:'TUITUI_FORM'});
  assert.throws(()=>send(pic,b),{code:'TUITUI_STATION'});assert.deepEqual(history(),[]);
  send(pic);const original=db.prepare('SELECT * FROM tuitui_badges WHERE account=?').get(a.account);
  assert.throws(()=>send({...fresh(),requestId:pic.requestId}),{code:'TUITUI_REUSED'});
  assert.throws(()=>send({...pic,requestId:randomUUID()}),{code:'TUITUI_CHANGED'});
  assert.throws(()=>send({...g.make(),requestId:pic.requestId}),{code:'TUITUI_REUSED'});
  db.exec("CREATE TRIGGER stop_photo BEFORE INSERT ON tuitui_actions BEGIN SELECT RAISE(ABORT,'rollback photo'); END");
  assert.throws(()=>send(fresh()),/rollback photo/);assert.throws(()=>send(command(pic,'forget',1)),/rollback photo/);
  db.exec('DROP TRIGGER stop_photo');
  a.visit('7',20);assert.throws(()=>send(pic),{code:'TUITUI_STATION'});
  assert.deepEqual(db.prepare('SELECT * FROM tuitui_badges WHERE account=?').get(a.account),original);
  assert.equal(history().length,1);
});

test('头像接口 · 丢失回复后重试、并发重复、同人换站与第二个账号，公开面包墙从未收到照片',async t=>{
  const g=setup(t),{a,b,history}=g,api=await activityApi(t,g),photo=image(g),url='tuitui/action';
  assert.equal((await api(null,url,photo)).status,401);
  assert.equal((await api(b,url,photo)).status,409);
  const results=await Promise.all([api(a,url,photo),api(a,url,photo),api(a,url,{...photo,requestId:randomUUID()})]);
  assert.equal(results.filter(r=>r.status===200&&r.replayed===false).length,1);
  assert.ok(results.every(r=>r.status===200||r.code==='TUITUI_CHANGED'));
  assert.equal(history().length,1);a.visit('7',20);
  const card=(await api(a,'tuitui')).tuitui.badges[1];assert.equal(card.pixels,photo.pixels);
  const read=await api(a,url,command({...photo,server:20},'read',card.version));assert.equal(read.status,200);
  assert.equal(read.receipt.awarded,false);
  assert.ok(!JSON.stringify(read.receipt).includes(photo.pixels));
  for(const [p,path] of [[a,'session'],[b,'tuitui'],[a,'mood-bread'],[b,'mood-bread'],[b,'camera']]){
    const result=await api(p,path);
    assert.equal(result.status,200);assert.ok(!JSON.stringify(result).includes(photo.pixels));
  }
});
