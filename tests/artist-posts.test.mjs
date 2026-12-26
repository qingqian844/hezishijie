import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {readFileSync,statSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {review} from '../scripts/review-studio.mjs';
import {reviewArtist} from '../scripts/review-artist-talk.mjs';
import {reviewArtistPost} from '../scripts/review-artist-posts.mjs';
import {prompts,artWords} from '../server/artist-posts.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'ARTPOST_'+code});
function setup(t){
  let pause=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>pause}),{store,player,filename,now}=x;
  const a=player('稻草人','7'),b=player('纸船'),c=player('风车'),d=player('小木桥','book');
  b.visit('paintingRoom',20);d.visit('book',33);
  const base=(p,action)=>{
    const {scene,server}=p.profile();
    return {action,owner:p.account,scene,server};
  };
  function membership(p,action,fields){
    const {version}=store.artistTalkAction(p.account,base(p,'read'),p.context).artists;
    return store.artistTalkAction(p.account,{...base(p,action),version,confirmed:true,requestId:randomUUID(),...fields},p.context);
  }
  const guest=(p,work)=>{
    if(!work){
      work=p.act({action:'submit',requestId:randomUUID(),forReview:true,
        content:[['#de5c23',14,320,280,320,120]]}).work.id;
      review(filename,'approve',work,undefined,now);
    }
    const id=membership(p,'apply',{via:'push',intro:0,skill:0,work,publish:true,invite:null}).receipt.id;
    reviewArtist(filename,'select',id,undefined,now);
    return {id,work};
  };
  const leave=(p,id)=>membership(p,'withdraw',{id});
  const send=(p,q)=>store.artistPostAction(p.account,q,p.context);
  const read=(p=a,tab='all',page=1,guest)=>send(p,{...base(p,'read'),tab,page,...(guest?{guest}:{})}).talk;
  const show=(p,id)=>send(p,{...base(p,'thread'),id}).talk;
  const note=(p,id)=>send(p,{...base(p,'note'),id}).talk;
  const make=(p,action,fields={})=>({...base(p,action),version:read(p).version,requestId:randomUUID(),confirmed:true,...fields});
  const ask=(p,guest,text=prompts[0][0])=>send(p,make(p,'ask',{guest,text,publish:true})).receipt.id;
  const answer=(p,thread,text=prompts[0][1])=>send(p,make(p,'answer',{thread,text,publish:true})).receipt.id;
  const withdraw=(p,id)=>send(p,make(p,'withdraw',{id}));
  const reviewPost=(cmd,id,out)=>reviewArtistPost(filename,cmd,id,out,now);
  return {...x,a,b,c,d,base,send,make,read,show,note,guest,leave,ask,answer,withdraw,reviewPost,stop:v=>pause=v};
}


test('访谈留言 · 画家跨站亲自答题，只有收到问题的嘉宾可以回复，不会自动发奖',t=>{
  const {a,b,c,d,db,read,show,guest,note,ask,answer,withdraw}=setup(t);
  const one=guest(b),two=guest(c),before=a.profile(),artist=b.profile();
  const panel=read();assert.equal(panel.number,null);assert.equal(panel.guests.length,2);
  assert.equal(db.prepare('SELECT count(*) n FROM artist_writers').get().n,0);
  no(()=>ask(b,one.id),'SELF');const q=ask(a,one.id);
  assert.deepEqual(read(b,'open').rows.map(v=>v.id),[q]);
  assert.deepEqual(read(c,'guest',1,two.id).rows,[]);
  assert.equal(show(c,q).canAnswer,false);assert.deepEqual(show(c,q).hints,[]);
  no(()=>answer(c,q),'GUEST');no(()=>answer(d,q),'GUEST');no(()=>ask(a,one.id),'COPY');
  const first=show(b,q);assert.equal(first.canAnswer,true);assert.deepEqual(first.hints,prompts[0].slice(1));
  const id=answer(b,q);
  assert.equal(read(d,'open').rows.length,0);assert.equal(show(b,q).canAnswer,false);
  assert.equal(show(d,q).answer,prompts[0][1]);assert.equal(show(d,q).question.mine,false);
  assert.equal(show(a,q).question.mine,true);assert.equal(note(b,id).note.thread,q);
  no(()=>note(d,id),'NOTE');no(()=>withdraw(b,q),'NOTE');no(()=>answer(b,q,prompts[0][2]),'ANSWER');
  for(const f of [a.account,b.account,a.profile().name,b.profile().name,one.work,id])
    assert.ok(!JSON.stringify(show(d,q)).includes(f));
  withdraw(b,id);assert.equal(show(a,q).answer,null);assert.equal(read(d,'open').rows.length,1);
  const next=answer(b,q,prompts[0][2]);assert.notEqual(next,id);assert.equal(show(c,q).answer,prompts[0][2]);
  assert.deepEqual(a.profile(),before);assert.deepEqual(b.profile(),artist);
});

test('访谈留言 · 自写问答分开审阅，预览只写一次，嘉宾选其他题的示范回答仍需审核',t=>{
  const {a,b,c,ask,guest,answer,show,read,note,tmp,reviewPost,db}=setup(t);
  const g=guest(b),text='你画翅膀上的小圆圈时，会先画哪一边？';
  const id=ask(a,g.id,text);
  assert.equal(note(a,id).note.state,'pending');assert.equal(read(c).rows.length,0);
  no(()=>show(b,id),'GONE');no(()=>answer(b,id),'GONE');assert.equal(reviewPost('list'),id);
  const out=join(tmp,'问题.txt');
  assert.throws(()=>reviewPost('preview',id,join(tmp,'问题.html')));
  reviewPost('preview',id,out);
  assert.throws(()=>reviewPost('preview',id,out));assert.equal(statSync(out).mode&0o077,0);
  const file=readFileSync(out,'utf8');assert.ok(file.includes(text));
  for(const v of [a.account,b.account,a.profile().name,b.profile().name,g.work])assert.ok(!file.includes(v));
  reviewPost('approve',id);assert.throws(()=>reviewPost('reject',id));assert.equal(read(a).version,2);
  assert.deepEqual(show(b,id).hints,[]);
  const reply=answer(b,id);
  assert.equal(note(b,reply).note.state,'pending');assert.equal(show(c,id).answer,null);
  assert.equal(show(b,id).canAnswer,false);no(()=>answer(b,id),'ANSWER');
  const preview=join(tmp,'回复.txt');reviewPost('preview',reply,preview);
  assert.ok(readFileSync(preview,'utf8').includes(text));reviewPost('reject',reply);
  assert.equal(note(b,reply).note.text,null);assert.equal(show(b,id).canAnswer,true);
  const words='我先用浅色打底，左右各添一笔，再把两个圆圈一起涂深。';
  const good=answer(b,id,words);reviewPost('approve',good);
  assert.equal(show(c,id).answer,words);assert.equal(note(b,good).open,true);
  assert.match(reviewPost('list'),/没有/);
  const receipts=JSON.stringify(db.prepare('SELECT * FROM artist_post_actions').all());
  assert.ok(!receipts.includes(text)&&!receipts.includes(words));
});

test('访谈留言 · 翻页以前排除双方屏蔽，作者撤回同步清除待审回答，原单不能复原文字',t=>{
  const {a,b,c,d,guest,ask,answer,withdraw,read,note,show,store,make,send,reviewPost}=setup(t);
  const g=guest(b),h=guest(c),q=ask(a,g.id);
  ask(a,g.id,prompts[1][0]);ask(d,g.id);ask(b,h.id);ask(d,h.id);
  assert.equal(read(d).pages,2);assert.equal(read(d,'all',2).rows.length,2);
  assert.equal(read(d,'guest',1,g.id).rows.length,3);
  store.blockFriend(d.account,a.account);assert.equal(read(d).pages,1);assert.equal(read(d).rows.length,3);
  no(()=>show(d,q),'GONE');store.unblockFriend(d.account,a.account);
  const before=read(b).version,r=make(b,'answer',{thread:q,publish:true,text:'我喜欢先试一试冷暖颜色。'});
  const id=send(b,r).receipt.id;assert.equal(reviewPost('list'),id);
  store.blockFriend(a.account,b.account);
  assert.equal(read(d,'guest',1,g.id).rows.length,1);
  assert.throws(()=>reviewPost('approve',id));no(()=>show(b,q),'GONE');
  assert.equal(note(a,q).open,false);no(()=>read(a,'guest',1,g.id),'GONE');
  withdraw(a,q);assert.equal(note(b,id).note.state,'closed');assert.equal(note(b,id).note.text,null);
  assert.equal(read(b).version,before+2);
  store.unblockFriend(a.account,b.account);assert.throws(()=>reviewPost('approve',id));
  assert.equal(send(b,r).replayed,true);assert.equal(send(b,r).talk.rows[0].text,null);
  no(()=>show(b,q),'GONE');assert.equal(note(a,q).note.text,null);no(()=>answer(b,q),'GONE');
});

test('访谈留言 · 嘉宾退席和画室撤画都关闭提问与回复，同一席重新选人也不能承接旧问题',t=>{
  const {a,b,c,guest,leave,ask,answer,read,show,note,reviewPost,db}=setup(t);
  const g=guest(b),q=ask(a,g.id),z=answer(b,q),late=ask(a,g.id,'你还会尝试哪些颜色？');
  leave(b,g.id);const h=guest(c);
  assert.equal(read(c).guests[0].seat,1);assert.notEqual(h.id,g.id);
  assert.deepEqual(read().rows,[]);assert.equal(note(a,q).note.state,'closed');
  assert.equal(note(a,late).note.text,null);assert.equal(note(b,z).note.text,null);
  assert.throws(()=>reviewPost('approve',late));no(()=>ask(a,g.id),'GONE');
  no(()=>show(c,q),'GONE');no(()=>answer(c,q),'GONE');
  const again=ask(a,h.id),pending=answer(c,again,'我最喜欢画一片金黄的麦田。');
  c.withdraw(h.work);
  assert.equal(read().guests.length,0);assert.equal(note(c,pending).note.state,'closed');
  assert.equal(note(a,again).note.text,null);assert.equal(note(a,again).open,false);
  assert.equal(db.prepare('SELECT count(*) AS n FROM artist_posts WHERE body IS NOT NULL').get().n,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('访谈留言 · 200 字上限按字符计，作者自写内容要送审，不能用本人以外的收件人或冒充小记者',t=>{
  const {a,b,guest,ask,note,make,send,read,base,actors,db}=setup(t),g=guest(b);
  const long='问'.repeat(199)+'𠮷';assert.equal([...artWords(long)].length,200);
  for(const value of [null,{},'　','<标签>','正文＋ＷＷＷ．abc','发给＠其他画家','去这儿 https://example.org',
   '微信：abc','手机 1 2 3 4 5 6 7','第一行\n第二行','问\u200b题',long+'问','123'])
    no(()=>artWords(value),'TEXT');
  const q=make(a,'ask',{guest:g.id,text:long,publish:true});
  for(const x of [{publish:1},{confirmed:false},{guest:1},{scene:7},{server:'1'},{requestId:'试'},{version:1.1},{answer:'好'},
     {seat:1},{reporter:true},{winner:true},{writer:2},{state:'approved'},{action:'approve'},{thread:g.id}])
    no(()=>send(a,{...q,...x}),'FORM');
  no(()=>send(a,{...base(a,'read'),page:1,tab:'guest'}),'FORM');no(()=>read(a,'all',0),'FORM');
  no(()=>send(a,{...q,owner:b.account}),'ROOM');
  const live=actors.get(a.account);actors.delete(a.account);no(()=>read(a),'ROOM');actors.set(a.account,live);
  a.visit('book',20);no(()=>send(a,q),'ROOM');a.visit('7',1);
  const id=ask(a,g.id,long);assert.equal(note(a,id).note.state,'pending');
  assert.equal(db.prepare('SELECT reporter FROM artist_posts WHERE id=?').get(id).reporter,0);
});

test('访谈留言 · 写回单失败整笔回退，同单重发不重复，换站、停写与同号异文逐项核对',t=>{
  const {a,b,db,guest,send,make,stop,read,ask,withdraw}=setup(t);
  const g=guest(b),q=make(a,'ask',{guest:g.id,text:prompts[0][0],publish:true});
  db.exec("CREATE TRIGGER fail_art BEFORE INSERT ON artist_post_actions BEGIN SELECT RAISE(ABORT,'模拟失败');END;");
  assert.throws(()=>send(a,q),/模拟失败/);
  assert.equal(read().version,0);assert.equal(read().number,null);assert.deepEqual(read().rows,[]);
  db.exec('DROP TRIGGER fail_art');
  const saved=send(a,q);stop(true);
  assert.deepEqual(send(a,q).receipt,saved.receipt);assert.equal(send(a,q).replayed,true);
  no(()=>send(a,{...q,text:prompts[2][0]}),'CONFLICT');no(()=>ask(a,g.id,prompts[1][0]),'PAUSE');
  stop(false);
  no(()=>send(a,{...q,requestId:randomUUID()}),'STALE');
  a.visit('7',20);no(()=>send(a,q),'ROOM');assert.equal(read().rows.length,1);
  withdraw(a,saved.receipt.id);a.visit('7',1);const again=send(a,q);
  assert.equal(again.replayed,true);assert.equal(again.talk.rows[0].text,null);assert.deepEqual(read().rows,[]);
});

test('访谈留言 HTTP · 两端同时提问或回复按原单记一条，个人稿箱和审核内容不外传',async t=>{
  const x=setup(t),{a,b,c,guest,make,base,reviewPost}=x;
  const request=await activityApi(t,x),path='tuitui/artist-posts/action';
  const g=guest(b),q=make(a,'ask',{guest:g.id,text:prompts[2][0],publish:true});
  assert.equal((await request(null,path,q)).status,401);
  assert.equal((await request(a,path,q,'https://example.org')).status,403);
  assert.equal((await request(c,path,q)).status,409);
  async function pair(p,data){
    const [x,y]=await Promise.all([request(p,path,data),request(p,path,data)]);
    assert.deepEqual([x.status,y.status],[200,200]);assert.notEqual(x.replayed,y.replayed);
    assert.deepEqual(x.receipt,y.receipt);assert.equal(x.profile,undefined);return x.receipt.id;
  }
  const id=await pair(a,q);
  const detail=async p=>(await request(p,path,{...base(p,'thread'),id})).talk;
  assert.equal((await detail(b)).canAnswer,true);
  assert.equal((await detail(c)).question.number,1);
  const text='先转一下画纸，画一条短短的线，看看能不能让它变成一条小船。';
  const reply=await pair(b,make(b,'answer',{thread:id,text,publish:true}));
  assert.equal((await detail(c)).answer,null);
  assert.equal((await request(c,path,{...base(c,'note'),id:reply})).status,409);
  reviewPost('approve',reply);assert.equal((await detail(c)).answer,text);
  await pair(a,make(a,'withdraw',{id}));
  assert.equal((await request(c,path,{...base(c,'thread'),id})).status,409);
  const rec=(await request(b,path,{...base(b,'note'),id:reply})).talk.note;
  assert.equal(rec.state,'closed');assert.equal(rec.text,null);
});
