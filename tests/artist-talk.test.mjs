import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {review} from '../scripts/review-studio.mjs';
import {reviewArtist} from '../scripts/review-artist-talk.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'ARTIST_'+code});

function setup(t){
  let paused=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>paused}),{store,filename,player,now}=x;
  const a=player('银杏叶'),b=player('向日葵'),c=player('荷叶');
  b.visit('paintingRoom',20);c.visit('7',33);
  const send=(p,body)=>store.artistTalkAction(p.account,body,p.context);
  const base=(p,action)=>{
    const {scene,server}=p.profile();
    return {scene,server,owner:p.account,action};
  };
  const read=p=>send(p,base(p,'read')).artists;
  const drawings=(p,page=1)=>send(p,{...base(p,'drawings'),page}).artists;
  const make=(p,action,fields={})=>({...base(p,action),version:read(p).version,
    confirmed:true,requestId:randomUUID(),...fields});
  const act=(p,action,fields)=>send(p,make(p,action,fields));
  const draw=(p,x=20,approve=true)=>{
    const w=p.act({action:'submit',content:[['#2064ab',6,x,77,280,302],['#f9ba12',22,167,240]],
      forReview:true,requestId:randomUUID()}).work;
    if(approve)review(filename,'approve',w.id,undefined,now);
    return w.id;
  };
  const link=(p,q)=>store.respondFriend(q.account,store.requestFriend(p.account,q.account).request.id,'accept');
  const entry=(work,invite=null)=>({skill:0,intro:2,via:'push',work,invite,publish:true});
  const referral=(p,q)=>({via:'push',skill:3,link:read(p).friends.find(r=>r.name===q.profile().name).link,friend:q.profile().name});
  const apply=(p,work=draw(p),invite=null)=>act(p,'apply',entry(work,invite)).receipt.id;
  const choose=(command,id,out)=>reviewArtist(filename,command,id,out,now);
  return {...x,a,b,c,read,send,base,drawings,make,act,draw,link,entry,referral,apply,choose,pause:v=>paused=v};
}


test('推推访谈 · 本人选公开画作，申请与入选分离，匿名预览不重复覆盖，换站仍可看画',t=>{
  const {a,b,c,draw,read,drawings,apply,choose,tmp,db}=setup(t);
  const before=a.profile();
  assert.equal(read(a).mine,null);assert.deepEqual(read(a).guests,[]);
  assert.equal(db.prepare('SELECT count(*) AS n FROM artist_readers').get().n,0);
  const arts=[draw(a),draw(a,22),draw(a,24),draw(a,26)];
  draw(a,28,false);
  const back=drawings(a,10);
  assert.equal(back.pages,2);assert.equal(back.page,2);assert.equal(back.pictures.length,1);
  assert.deepEqual([...drawings(a).pictures,...back.pictures].map(r=>r.id).sort(),arts.slice().sort());
  assert.deepEqual(drawings(b).pictures,[]);
  const id=apply(a,arts[0]);assert.equal(choose('list'),id);
  assert.equal(read(a).mine.state,'pending');assert.deepEqual(read(c).guests,[]);
  const out=join(tmp,'嘉宾.svg');
  assert.throws(()=>choose('preview',id,join(tmp,'图.html')));
  assert.match(choose('preview',id,out),/颜色/);assert.throws(()=>choose('preview',id,out));
  assert.equal(statSync(out).mode&0o077,0);
  const image=readFileSync(out,'utf8');assert.match(image,/<polyline.*<circle/);
  assert.ok(!image.includes(a.account)&&!image.includes(a.profile().name));
  no(()=>apply(a,arts[1]),'JOINED');
  choose('select',id);assert.throws(()=>choose('decline',id));assert.match(choose('list'),/没有/);
  assert.equal(a.profile().coins,before.coins);assert.deepEqual(a.profile().inventory,before.inventory);
  a.visit('book',12);
  assert.equal(read(a).mine.state,'guest');assert.equal(read(a).version,2);
  assert.equal(read(a).guests[0].mine,true);
  assert.deepEqual(read(c).guests,[{id,seat:1,mine:false,skill:0,intro:2,art:read(a).mine.art}]);
  for(const value of [a.account,a.profile().name,arts[0]])assert.ok(!JSON.stringify(read(c)).includes(value));
});

test('推推访谈 · 好友跨站推荐须本人同意，推荐者不能代选画或查询报名进度',t=>{
  const {a,b,c,draw,read,link,referral,send,make,apply,choose,act,db}=setup(t);
  link(a,b);const w=draw(b);
  const fields=referral(a,b),q=make(a,'recommend',fields);
  no(()=>send(a,{...q,friend:'另一人'}),'FRIEND');
  no(()=>send(a,{...q,link:fields.link+1}),'FRIEND');
  const {receipt}=send(a,q);assert.equal(send(a,q).replayed,true);
  assert.equal(read(a).notes[0].mine,true);
  const note=read(b).notes[0];assert.deepEqual(note,{id:receipt.id,mine:false,skill:3,via:'push',name:a.profile().name});
  assert.equal(read(b).mine,null);assert.deepEqual(read(c).notes,[]);assert.deepEqual(read(c).guests,[]);
  no(()=>act(a,'recommend',fields),'FRIEND');
  no(()=>act(c,'cancel',{id:note.id}),'NOTE');no(()=>act(a,'decline',{id:note.id}),'NOTE');
  no(()=>apply(a,w,note.id),'WORK');no(()=>apply(b,w,randomUUID()),'NOTE');
  const id=apply(b,w,note.id);
  assert.deepEqual(read(a).notes,[]);assert.deepEqual(read(b).notes,[]);
  assert.equal(read(a).mine,null);assert.deepEqual(read(a).guests,[]);
  assert.equal(send(a,q).artists.notes.length,0);choose('select',id);
  assert.equal(read(a).guests[0].skill,0);
  const records=JSON.stringify(db.prepare('SELECT receipt FROM artist_actions').all());
  for(const v of [a.account,b.account,a.profile().name,b.profile().name,w,'#2064ab'])assert.ok(!records.includes(v));
});

test('推推访谈 · 删除好友、屏蔽或重新加好友都不会复活旧邀请，双方各能收回自己的决定',t=>{
  const {a,b,c,store,link,draw,read,make,send,referral,entry,act}=setup(t);
  const w=draw(b);
  link(a,b);
  const recommend=(p,q)=>act(p,'recommend',referral(p,q)).receipt.id;
  let id=recommend(a,b);
  const accept=make(b,'apply',entry(w,id));
  store.removeFriend(a.account,b.account);assert.deepEqual(read(b).notes,[]);
  link(b,a);assert.deepEqual(read(a).notes,[]);
  no(()=>send(b,accept),'NOTE');
  id=recommend(a,b);act(b,'decline',{id});assert.deepEqual(read(a).notes,[]);assert.deepEqual(read(a).friends,[]);
  id=recommend(b,a);act(b,'cancel',{id});
  no(()=>act(a,'decline',{id}),'NOTE');
  link(c,b);id=recommend(c,b);store.blockFriend(b.account,c.account);
  assert.deepEqual(read(c).notes,[]);assert.deepEqual(read(b).notes,[]);
  no(()=>act(b,'apply',entry(w,id)),'NOTE');
  assert.equal(read(b).mine,null);
});

test('推推访谈 · 三席满员后保留候选，退出让位，画室撤画自动退席，原件不复制',t=>{
  const {a,b,c,player,db,draw,read,apply,choose,act,store,send,make}=setup(t);
  c.visit('paintingRoom',33);
  const d=player('百合'),names=[a,b,c,d],works=names.map(p=>draw(p)),ids=names.map((p,i)=>apply(p,works[i]));
  for(const id of ids.slice(0,3))choose('select',id);
  assert.throws(()=>choose('select',ids[3]),/三位/);assert.equal(read(d).mine.state,'pending');
  assert.deepEqual(read(c).guests.map(v=>v.seat),[1,2,3]);
  store.blockFriend(a.account,c.account);assert.deepEqual(read(c).guests.map(v=>v.seat),[2,3]);
  assert.deepEqual(read(a).guests.map(v=>v.seat),[1,2]);store.unblockFriend(a.account,c.account);
  no(()=>act(c,'withdraw',{id:ids[1]}),'GONE');
  const q=make(b,'withdraw',{id:ids[1]});send(b,q);
  choose('select',ids[3]);assert.equal(read(d).mine.seat,2);
  assert.equal(send(b,q).replayed,true);assert.equal(read(d).mine.seat,2);
  assert.equal(b.view(works[1]).work.state,'approved');assert.equal(read(b).mine.art,null);
  const version=read(a).version;
  a.withdraw(works[0]);assert.equal(read(a).version,version+1);
  assert.equal(read(a).mine.state,'closed');assert.equal(read(a).mine.art,null);
  assert.deepEqual(read(c).guests.map(v=>v.seat),[2,3]);
  assert.equal(db.prepare('SELECT count(*) AS n FROM artist_visits WHERE work=?').get(works[0]).n,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('推推访谈 · 退回、撤回、撤画后主持人不能凭旧编号选人，重新申请重新选角',t=>{
  const {a,b,draw,read,apply,choose,act,send,make,entry}=setup(t);
  const work=draw(a),other=draw(b),unpublished=draw(a,21,false);
  no(()=>apply(a,unpublished),'WORK');no(()=>apply(a,other),'WORK');
  const id=apply(a,work);choose('decline',id);assert.equal(read(a).mine.state,'declined');
  assert.equal(read(a).mine.art,null);assert.throws(()=>choose('select',id));
  const second=apply(a,work);assert.notEqual(id,second);
  act(a,'withdraw',{id:second});assert.throws(()=>choose('select',second));
  const q=make(a,'apply',entry(work)),third=send(a,q).receipt.id;
  a.withdraw(work);assert.throws(()=>choose('select',third));assert.equal(read(a).mine.state,'closed');
  assert.equal(send(a,q).artists.mine.art,null);assert.equal(send(a,q).replayed,true);
  no(()=>apply(a,work),'WORK');
});

test('推推访谈 · 核对本人的位置、类型、选项、同意、进度及重试，停写时允许重读',t=>{
  const {a,b,read,base,send,draw,make,entry,actors,pause,db}=setup(t);
  const w=draw(a),r=base(a,'read'),q=make(a,'apply',entry(w));
  for(const x of [{skill:'0'},{skill:4},{via:'mail'},{intro:-1},{confirmed:1},{publish:false},
    {seat:1},{invite:0},{work:'lesson-sea'},{requestId:'abc'},{version:-1},{action:'select'},{actor:a.account}])
    no(()=>send(a,{...q,...x}),'FORM');
  for(const x of [{...r,page:1},{...r,action:'drawings',page:0},{...r,member:true}])no(()=>send(a,x),'FORM');
  no(()=>send(a,{...q,owner:b.account}),'ROOM');
  const live=actors.get(a.account);actors.delete(a.account);no(()=>read(a),'ROOM');actors.set(a.account,live);
  a.visit('book',7);no(()=>send(a,q),'ROOM');a.visit('paintingRoom',1);
  pause(true);no(()=>send(a,q),'PAUSE');pause(false);
  db.exec("CREATE TRIGGER undo_artist BEFORE INSERT ON artist_actions BEGIN SELECT RAISE(ABORT,'模拟回单失败');END;");
  assert.throws(()=>send(a,q),/模拟回单/);
  assert.equal(read(a).mine,null);assert.equal(read(a).version,0);db.exec('DROP TRIGGER undo_artist');
  const result=send(a,q);pause(true);
  assert.equal(send(a,q).replayed,true);assert.deepEqual(send(a,q).receipt,result.receipt);
  no(()=>send(a,{...q,intro:3}),'CONFLICT');pause(false);
  no(()=>send(a,{...q,requestId:randomUUID()}),'STALE');assert.equal(read(a).version,1);
});

test('推推访谈 HTTP · 本人同单并发一次报名，待选不展示，获选可见，撤回后重发只给最新结果',async t=>{
  const x=setup(t),{a,b,draw,entry,make,base,choose}=x,path='tuitui/artists/action';
  const request=await activityApi(t,x),q=make(a,'apply',entry(draw(a)));
  const read=async p=>(await request(p,path,base(p,'read'))).artists;
  assert.equal((await request(null,path,q)).status,401);
  assert.equal((await request(a,path,q,'https://example.org')).status,403);
  assert.equal((await request(b,path,q)).status,409);
  const [y,z]=await Promise.all([request(a,path,q),request(a,path,q)]);
  assert.equal(y.status,200);assert.equal(z.status,200);assert.notEqual(y.replayed,z.replayed);
  assert.deepEqual(y.receipt,z.receipt);assert.equal((await read(b)).guests.length,0);
  choose('select',y.receipt.id);assert.equal((await read(b)).guests.length,1);
  const drop=await request(a,path,make(a,'withdraw',{id:y.receipt.id}));assert.equal(drop.status,200);
  assert.equal((await read(b)).guests.length,0);
  const retry=await request(a,path,q);assert.equal(retry.artists.mine.state,'withdrawn');assert.equal(retry.replayed,true);
});
