import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {activityApi} from './helpers/scene-activity.mjs';
import {artistSession} from './helpers/artist-session.mjs';
import {reviewArtistAward} from '../scripts/review-artist-awards.mjs';
import {ALCHEMY_RULES} from '../server/alchemy-catalog.mjs';
import {magicCount} from '../server/magic-catalog.mjs';
import {prompts} from '../server/artist-posts.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'ARTPRIZE_'+code});
const count=p=>magicCount(p.profile().inventory.items,'16010');
function setup(t){
 const x=artistSession(t),{store,db,base,now,filename,b}=x;
 const edit=(p,items)=>{
   const data=p.profile();data.inventory.items=items;
   db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(data),p.account);
 };
 const review=(operation,id,output)=>reviewArtistAward(filename,operation,id,output,now);
 const award=id=>review('select',id);
 const send=(p,body)=>store.artistAwardAction(p.account,body,p.context);
 const board=p=>send(p,base(p,'read')).prizes;
 const claim=(p,id)=>({...base(p,'claim'),id,requestId:randomUUID(),confirmed:true});
 function qualify(p){
  p.visit('book',p.profile().server);
  function press(action,fields={}){
   const {account,context}=p;
   const {scene,server,version}=store.getJuniorPress(account,context).press;
   return store.juniorPressAction(account,{action,owner:account,confirmed:true,scene,server,version,requestId:randomUUID(),...fields},context).press;
  }
  let s=press('enrol');
  for(const [question,choice] of [1,0,2].entries())s=press('answer',{question,choice});
  press('comment',{text:s.article.examples[0],publish:true});
  for(const question of [1,2,0])s=press('ask',{guest:'bird',question});
  s=press('file',{...s.draft,publish:true});assert.equal(s.step,5);assert.equal(s.claim,null);
 }
 const g=x.guest(b);
 return {...x,g,review,award,edit,qualify,board,claim,win:send};
}

test('访谈提问奖 · 看提问时的身份，未回复也可评，后来当上小记者不能跨组占两个名额',t=>{
 const {a,b,c,d,g,qualify,ask,board,award,review,win,claim,db}=setup(t);
 assert.deepEqual(board(d).entries,[]);assert.equal(board(d).number,null);
 const id=ask(a,g.id);qualify(a);
 const next=ask(a,g.id,prompts[1][0]);
 qualify(c);const pro=ask(c,g.id);
 const list=review('list');
 assert.ok(list.includes(id)&&list.includes(next)&&list.includes(pro));
 const before=a.profile(),other=c.profile();
 assert.match(award(id),/潜力小记者奖.*50 个/);assert.match(award(pro),/优秀小记者奖.*30 个/);
 assert.throws(()=>award(id));assert.throws(()=>award(next));assert.ok(!review('list').includes(next));
 const show=board(d);
 assert.equal(show.mine,null);assert.equal(show.entries.length,2);
 assert.deepEqual(show.entries.map(r=>[r.number,r.reporter,r.seat]),[[board(a).number,false,1],[board(c).number,true,1]]);
 for(const p of [a,b,c]){
   for(const val of [p.account,p.profile().name])assert.ok(!JSON.stringify(show).includes(val));
 }
 assert.deepEqual(a.profile(),before);assert.deepEqual(c.profile(),other);
 no(()=>win(d,claim(d,id)),'WINNER');no(()=>win(a,claim(a,pro)),'WINNER');
 const first=win(a,claim(a,id)),second=win(c,claim(c,pro));
 assert.equal(first.receipt.quantity,50);assert.equal(second.receipt.quantity,30);
 assert.equal(count(a),first.receipt.before+50);assert.equal(count(c),second.receipt.before+30);
 assert.equal(a.profile().coins,before.coins);assert.equal(c.profile().coins,other.coins);
 assert.deepEqual(board(a).mine.receipt,first.receipt);
 assert.equal(board(b).mine,null);assert.ok(!JSON.stringify(board(b)).includes(first.receipt.requestId));
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('访谈提问奖 · 两组各选五人，落选和未公布的玩家不能领，撤下原题不腾出多余名额',t=>{
 const {player,g,qualify,ask,award,review,board,withdraw,claim,win,d,db}=setup(t);
 for(const reporter of [true,false]){
   const players=Array.from({length:6},(_,i)=>player((reporter?'小松':'小柏')+'一二三四五六'[i]));
   if(reporter)players.forEach(qualify);
   const questions=players.map(p=>ask(p,g.id));
   for(const id of questions.slice(0,5))award(id);
   assert.equal(board(d).entries.filter(r=>r.reporter===reporter).length,5);
   assert.ok(!review('list').includes(questions[5]));
   assert.throws(()=>award(questions[5]));
   const sixth=players[5];
   no(()=>win(sixth,claim(sixth,questions[5])),'WINNER');
   withdraw(players[0],questions[0]);
   assert.equal(board(d).entries.filter(r=>r.reporter===reporter).length,4);
   assert.throws(()=>award(questions[5]));
   assert.throws(()=>db.prepare('INSERT INTO artist_question_prizes(writer,question,reporter,announced) VALUES(?,?,?,?)')
      .run(board(sixth).number,questions[5],+reporter,1),/五位/);
 }
 assert.equal(db.prepare('SELECT count(*) n FROM artist_question_prizes').get().n,10);
});

test('访谈提问奖 · 主持人能核对公开问题，待审、已退回、撤回、关闭和回复均不能得奖',t=>{
 const {a,b,g,ask,answer,withdraw,leave,reviewPost,review,award,tmp}=setup(t);
 const id=ask(a,g.id),reply=answer(b,id);
 const pending=ask(a,g.id,'星星的光晕是怎样画出来的？');
 const out=join(tmp,'投稿.txt');
 assert.throws(()=>award(reply));assert.throws(()=>review('preview',pending,out));
 assert.throws(()=>award(pending));reviewPost('reject',pending);assert.throws(()=>award(pending));
 assert.throws(()=>review('preview',id,join(tmp,'投稿.html')));
 assert.match(review('preview',id,out),/核对/);assert.throws(()=>review('preview',id,out));
 const paper=readFileSync(out,'utf8');assert.equal(statSync(out).mode&0o777,0o600);
 assert.ok(paper.includes(prompts[0][0])&&!paper.includes(prompts[0][1])&&!paper.includes(a.account));
 withdraw(a,id);assert.throws(()=>award(id));
 const q=ask(a,g.id);leave(b,g.id);assert.throws(()=>award(q));
});

test('访谈提问奖 · 屏蔽双方看不到相关提问，撤题不保留副本，已公布资格可跨站领取',t=>{
 const {a,b,c,g,board,ask,store,withdraw,claim,award,win,db}=setup(t);
 const id=ask(a,g.id);
 store.blockFriend(b.account,a.account);assert.throws(()=>award(id));
 store.unblockFriend(b.account,a.account);award(id);assert.equal(board(c).entries.length,1);
 for(const [from,to]of [[c,b],[a,c],[b,a]]){
   store.blockFriend(from.account,to.account);
   assert.equal(board(c).entries.length,0);
   store.unblockFriend(from.account,to.account);
 }
 withdraw(a,id);
 assert.equal(board(c).entries.length,0);assert.equal(board(a).entries.length,0);assert.equal(board(a).mine.id,id);
 const before=count(a);a.visit('book',33);win(a,claim(a,id));
 assert.equal(count(a),before+50);
 assert.ok(!JSON.stringify(db.prepare('SELECT * FROM artist_question_prizes').all()).includes(prompts[0][0]));
 no(()=>win(a,claim(a,id)),'CLAIMED');
});

test('访谈提问奖 · 道具满时保留名额，已有照相机叠入同一格，存档失败一并回滚',t=>{
 const {a,g,ask,award,board,edit,claim,win,db}=setup(t);
 const id=ask(a,g.id);award(id);
 const s=claim(a,id);
 const items=Array.from({length:ALCHEMY_RULES.maxItems},(_,i)=>['颜料','paint'+i,3,1]);
 edit(a,items);no(()=>win(a,s),'FULL');assert.equal(board(a).mine.receipt,null);
 items[4]=['照相机','16010',3,999951];edit(a,items);no(()=>win(a,s),'FULL');
 items[4][3]=9;edit(a,items);
 db.exec("CREATE TRIGGER test_full BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'稍后重试');END");
 assert.throws(()=>win(a,s),/稍后重试/);
 assert.equal(board(a).mine.receipt,null);assert.equal(count(a),9);db.exec('DROP TRIGGER test_full');
 const before=a.profile();const first=win(a,s);
 assert.equal(first.receipt.before,9);assert.equal(first.receipt.after,59);
 assert.equal(first.profile.revision,before.revision+1);items[4][3]=59;
 assert.deepEqual(first.profile.inventory.items,items);assert.equal(first.replayed,false);
 items[4][3]--;edit(a,items);
 const again=win(a,s);assert.equal(again.replayed,true);assert.deepEqual(again.receipt,first.receipt);
 assert.equal(again.prizes.cameras,58);assert.equal(count(a),58);assert.deepEqual(again.profile.inventory.items,items);
});

test('访谈提问奖 · 客户端不能指定奖品、身份或名单，断线、换站及暂停时不会提前领奖',t=>{
 const {a,c,g,base,ask,award,board,claim,win,actors,stop}=setup(t);
 const id=ask(a,g.id),q=claim(a,id),entry=base(a,'read');
 no(()=>win(a,q),'WINNER');award(id);
 for(const fields of [{confirmed:false},{requestId:''},{id:[]},{quantity:99},{reporter:true},{action:'select'},{writer:1},{item:'16040'}])
   no(()=>win(a,{...q,...fields}),'FORM');
 no(()=>win(a,{...entry,tab:1}),'FORM');
 no(()=>win(c,q),'ROOM');no(()=>win(a,{...q,server:3}),'ROOM');
 const session=actors.get(a.account);actors.delete(a.account);
 no(()=>board(a),'ROOM');no(()=>win(a,q),'ROOM');actors.set(a.account,session);
 stop(true);no(()=>win(a,q),'PAUSE');assert.equal(board(a).mine.receipt,null);
 stop(false);const got=win(a,q);stop(true);assert.equal(win(a,q).replayed,true);
 stop(false);a.visit('book',20);no(()=>win(a,q),'ROOM');
 no(()=>win(a,{...q,scene:'book',server:20}),'CONFLICT');
 assert.deepEqual(board(a).mine.receipt,got.receipt);
});

test('访谈提问奖 HTTP · 同一回单并发领取只入账一次，领奖页只返回本人背包',async t=>{
 const x=setup(t),{a,b,g,qualify,ask,award,base,claim,board}=x;
 qualify(a);const id=ask(a,g.id);award(id);
 const request=await activityApi(t,x),path='tuitui/artist-awards/action',q=claim(a,id);
 assert.equal((await request(null,path,q)).status,401);
 assert.equal((await request(a,path,q,'https://example.org')).status,403);
 assert.equal((await request(b,path,claim(b,id))).status,409);
 const old=count(a),rev=a.profile().revision;
 const [one,two]=await Promise.all([request(a,path,q),request(a,path,q)]);
 assert.deepEqual([one.status,two.status],[200,200]);assert.notEqual(one.replayed,two.replayed);
 assert.deepEqual(one.receipt,two.receipt);assert.equal(one.receipt.quantity,30);
 assert.equal(count(a),old+30);assert.equal(a.profile().revision,rev+1);
 const publicList=await request(b,path,base(b,'read'));assert.equal(publicList.profile,undefined);
 assert.equal(publicList.prizes.mine,null);assert.deepEqual(publicList.prizes,board(b));
 assert.equal(publicList.prizes.entries[0].id,id);
 assert.equal((await request(a,path,claim(a,id))).status,409);assert.equal(count(a),old+30);
});
