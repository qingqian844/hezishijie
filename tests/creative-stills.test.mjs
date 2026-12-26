import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'STILL_'+code});
function stillPlayers(t){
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
 function finish(title=script.title,p=a){
  const lines=script.lines.concat({...script.lines[0],text:'雪停啦！'});
  act('start',{script:{...script,title,lines}},p);
  for(let i=0;i<lines.length;i++)send(speak(p),p);
  return act('finish',{},p).cup.version;
 }
 const album=(p=a)=>store.getCreativeStills(p.account,p.context).stills;
 const post=(q,p=a)=>store.creativeStillsAction(p.account,q,p.context);
 function job(action,index,take=read().version,p=a){
  const {server,scene,yard,revision}=album(p);
  return {action,owner:p.account,scene,yard,server,take,revision,index,requestId:randomUUID(),confirmed:true};
 }
 const change=(action,index,take,p)=>post(job(action,index,take,p),p);
 return {...x,a,b,read,act,speak,send,script,place,finish,album,post,job,change,pause:value=>draining=value};
}

test('创意杯剧照 · 只能给自己已谢幕的一版拍剧照，每次拍摄都在服务端选台词',t=>{
 const {a,b,script,act,post,job,change,finish,read,album,db}=stillPlayers(t);
 assert.equal(album().current,null);assert.deepEqual(album().reels,[]);
 no(()=>change('snap',0,1),'TAKE');
 act('save',{script});no(()=>change('snap',0),'TAKE');
 act('start',{script});no(()=>change('snap',1),'TAKE');act('stop');
 const v=finish();assert.equal(album().current,v);
 const before=read(),bag=a.profile();
 no(()=>change('snap',6),'SCENE');no(()=>change('snap',0,v+1),'TAKE');
 for(const patch of [{script},{image:'data:image/png;base64,x'},{award:1},{index:'1'},{take:0},{confirmed:false},{action:'claim'}])
  no(()=>post({...job('snap',0),...patch}),'INPUT');
 const r=change('snap',4);assert.equal(r.receipt.cover,4);assert.equal(r.receipt.total,1);
 assert.deepEqual(album().reels,[{take:v,script:before.script,finished:before.finished,shots:[4],cover:4}]);
 assert.deepEqual(album(b).reels,[]);no(()=>post(job('snap',1),b),'ROOM');
 assert.deepEqual(read(),before);assert.deepEqual(a.profile(),bag);
 assert.ok(!JSON.stringify(db.prepare('SELECT * FROM creative_still_actions').all()).includes(script.title));
});

test('创意杯剧照 · 跨站为旧演出补拍，替换封面和清空最后一张不会动现在的手稿',t=>{
 const {a,script,act,finish,change,read,album,place,post,job}=stillPlayers(t);
 const v=finish(),orig=read();change('snap',5);
 act('save',{script:{...script,title:'另一页故事'}});const v2=read();
 assert.equal(album().current,null);
 const old=job('snap',2,v);place(a,'story1act1',7);no(()=>post(old),'ROOM');
 change('snap',2,v);change('snap',0,v);
 const saved=()=>album().reels[0];
 assert.deepEqual(saved().script,orig.script);assert.deepEqual(saved().shots,[0,2,5]);assert.equal(saved().cover,5);
 no(()=>change('cover',3,v),'MISSING');no(()=>change('snap',2,v),'EXISTS');
 change('cover',2,v);no(()=>change('cover',2,v),'EXISTS');
 change('remove',2,v);assert.equal(saved().cover,0);assert.deepEqual(saved().shots,[0,5]);
 change('remove',5,v);change('remove',0,v);assert.equal(album().reels.length,0);
 no(()=>change('snap',4,v),'TAKE');assert.deepEqual(read().script,v2.script);
 assert.equal(read().version,v2.version);assert.equal(read().phase,'draft');
});

test('创意杯剧照 · 三版各五张，满时不淘汰旧照，清空一版后再收新作',t=>{
 const {album,finish,change}=stillPlayers(t),takes=[];
 for(const title of ['第一场','第二场','第三场']){
  takes.unshift(finish(title));for(const i of [3,0,2,1,4])change('snap',i);
  no(()=>change('snap',5),'FULL');assert.deepEqual(album().reels[0].shots,[0,1,2,3,4]);
 }
 assert.deepEqual(album().reels.map(r=>r.take),takes);
 const fresh=finish('终场'),full=album();
 no(()=>change('snap',1),'SHELF');assert.deepEqual(album(),full);
 for(let i=0;i<5;i++)change('remove',i,takes[1]);
 change('snap',0);assert.deepEqual(album().reels.map(r=>r.take),[fresh,takes[0],takes[2]]);
});

test('创意杯剧照 · 迟到回信不恢复已移除的画面，存单故障和停写不留半张剧照',t=>{
 const {a,db,post,job,album,change,finish,pause,actors}=stillPlayers(t);finish();
 const q=job('snap',2),r=post(q),v=job('cover',2);
 no(()=>post({...q,index:4}),'CONFLICT');
 change('remove',2);no(()=>post(v),'STALE');
 const after=album();pause(true);no(()=>change('snap',0),'PAUSE');
 assert.equal(post(q).replayed,true);assert.deepEqual(post(q).receipt,r.receipt);
 assert.deepEqual(post(q).stills,after);assert.equal(after.reels.length,0);
 pause(false);db.exec("CREATE TRIGGER no_shot BEFORE INSERT ON creative_still_actions BEGIN SELECT RAISE(ABORT,'缺少存单'); END");
 assert.throws(()=>change('snap',0),/缺少存单/);assert.deepEqual(album(),after);
 db.exec('DROP TRIGGER no_shot');change('snap',0);
 actors.delete(a.account);assert.throws(()=>post(q),{code:'CUP_ROOM'});
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('创意杯剧照 HTTP · 两位导演同版号各自留图，读取、并发补拍和跨院校验',async t=>{
 const x=stillPlayers(t),{a,b,job,album,finish}=x;
 const request=await activityApi(t,x),path='creative-cup/stills',action=path+'/action';
 assert.equal((await request(null,path)).status,401);
 assert.equal((await request(a,path+'?other='+b.account)).status,400);
 const v=finish('种子'),v2=finish('苹果',b);assert.equal(v,v2);
 const q=job('snap',5,v);
 assert.equal((await request(a,action,q,'https://example.org')).status,403);
 assert.equal((await request(a,action,{...q,yard:b.account})).status,409);
 const both=await Promise.all([request(a,action,q),request(a,action,q)]);
 assert.deepEqual(both.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(both[0].receipt,both[1].receipt);assert.equal(both[0].profile,undefined);
 const jobs=[job('snap',1),job('snap',2)];
 const results=await Promise.all(jobs.map(q=>request(a,action,q)));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(album().revision,2);
 const response=await request(b,action,job('snap',1,v2,b));
 assert.equal(response.stills.reels[0].script.title,'苹果');
 assert.equal((await request(a,path)).stills.reels[0].script.title,'种子');
});
