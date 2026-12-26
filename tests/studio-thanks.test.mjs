import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {thanksRound} from '../server/studio-thanks.mjs';
import {review} from '../scripts/review-studio.mjs';

const time=date=>Date.parse('2012-'+date+'+08:00');
const start=time('10-25T00:00'),end=time('11-08T00:00'),resultsAt=time('11-14T00:01'),hatAt=time('11-22T00:00');
const paint=(n=32)=>({action:'submit',requestId:randomUUID(),forReview:true,content:[['#cc5013',7,n,111,120,132]]});
const art=(n,period=start)=>({...paint(n),topic:'thanks',hatName:'心意小花帽',period});
const list=(mine=false,topic='thanks')=>({action:'list',topic,page:1,mine});
const vote=(id,period=start)=>({action:'voteThanks',id,period,confirmed:true});
const fails=(fn,code)=>assert.throws(fn,{code:'STUDIO_'+code});
function run(t,options){
  const env=sceneActivity(t,options),{player,tick,now,filename}=env;
  const a=player('甜栗子'),b=player('小青叶'),c=player('小风铃'),move=at=>tick(at-now());
  b.visit('paintingRoom',9);
  const judge=(cmd,id,file)=>review(filename,cmd,id,file,now);
  function approve(author,n){
    const {work}=author.act(art(n,thanksRound(now()).start));
    judge('approve',work.id);return work.id;
  }
  move(start);
  return {...env,a,b,c,judge,move,approve};
}
test('感恩盒帽 · 北京时间原期开闭，复盘期、跨年和闰年无重叠',t=>{
  const {a,move}=run(t);
  const rules=()=>a.act({action:'thanksRules'});
  move(start-1);assert.equal(rules().round.next,start);
  fails(()=>a.act(art()),'THANKS_CLOSED');
  move(start);assert.equal(rules().serverTime,start);
  assert.deepEqual(rules().round,{start,end,resultsAt,hatAt,next:hatAt,annual:true});
  move(end-1);
  const body=art(),w=a.act(body).work;
  assert.equal(w.submittedAt,end-1);assert.equal(w.thanks.ballot,'open');
  move(end);assert.ok(a.act(body).replayed);
  fails(()=>a.act(art(11)),'THANKS_CLOSED');
  move(hatAt);assert.equal(rules().round.start,hatAt);assert.equal(rules().round.annual,false);
  fails(()=>a.act(art(11)),'THANKS_CLOSED');
  assert.equal(a.act(art(11,hatAt)).work.thanks.start,hatAt);
  assert.equal(a.act(list(true)).works.length,2);
  for(let year=2011;year<=2031;year++){
    const first=Date.UTC(year,9,25)-28800000;
    let at=first;
    for(let i=0;i<13;i++){
      const r=thanksRound(at);
      assert.equal(r.start,at);assert.equal(r.annual,i===0);
      assert.ok(r.end<r.resultsAt&&r.resultsAt<r.hatAt&&r.hatAt<=r.next);
      assert.deepEqual(thanksRound(r.next-1),r);at=r.next;
    }
    assert.equal(at,Date.UTC(year+1,9,25)-28800000);
  }
});
test('感恩盒帽 · 只收本人确认的画稿和合法名称，栏目、期次、请求号、笔迹不得串用',t=>{
  let draining=false;
  const {a,b,c,db,player,judge,tmp}=run(t,{isDeploymentDraining:()=>draining});
  const story=player('石板路','book','story');
  for(const body of [art(),list(),{action:'thanksRules'},vote('fiction')]){
    assert.throws(()=>story.act(body),e=>['STUDIO_FIELDS','STORY_TOPIC'].includes(e.code));
  }
  for(const input of [{marker:'【参赛】'},{votes:500},{rank:1},{hatId:'10353'}])
    fails(()=>a.act({...art(),...input}),'FIELDS');
  fails(()=>a.act({...art(),period:'2012'}),'THANKS_CONFIRM');
  fails(()=>a.act({...art(),forReview:false}),'CONSENT');
  for(const hatName of [null,'<图>','1234',' ', '藤'.repeat(13)])
    assert.throws(()=>a.act({...art(),hatName}),{code:'PAINT_HAT_NAME'});
  draining=true;fails(()=>a.act(art()),'THANKS_PAUSE');draining=false;
  assert.equal(a.mine().length,0);
  const body={...art(),hatName:' 心意小花帽 '},{work:w}=a.act(body),{id}=w;
  assert.equal(w.hatName,'心意小花帽');assert.equal(w.topic,'thanks');assert.equal(w.state,'pending');
  assert.deepEqual(a.act(list(true)).works,[w]);assert.deepEqual(b.act(list()).works,[]);
  assert.equal(b.read().works.some(v=>v.id===id),false);fails(()=>b.view(id),'MISSING');
  for(const topic of ['olympic','spring','princess'])assert.equal(a.act(list(true,topic)).works.length,0);
  assert.ok(a.act({...body,hatName:w.hatName}).replayed);
  const {period,...olympic}=body;
  for(const by of [{...body,hatName:'新样式'},{...body,period:end},{...olympic,topic:'olympic'},
      {...paint(),requestId:body.requestId},{...art(39),requestId:body.requestId}])
    fails(()=>a.act(by),'REPLAY');
  fails(()=>a.act(paint()),'DUPLICATE');fails(()=>a.act(art(34)),'THANKS_ENTERED');
  assert.equal(db.prepare('SELECT count(*) n FROM studio_works').get().n,1);
  const svg=join(tmp,'thanks.svg');
  assert.match(judge('list'),/感恩盒帽 2012-10-25/);
  judge('preview',id,svg);const preview=readFileSync(svg,'utf8');
  assert.match(preview,/感恩盒帽 · 心意小花帽/);assert.doesNotMatch(preview,/奥运|甜栗子/);
  assert.ok(!preview.includes(a.account));assert.throws(()=>judge('preview',id,svg));
  judge('approve',id);
  assert.throws(()=>judge('hat-grand',id));assert.throws(()=>judge('princess-award',id));
  assert.ok(!judge('hat-list').includes(id));assert.deepEqual(b.act(list()).works,[c.view(id).work]);
  fails(()=>b.withdraw(id),'MISSING');
  judge('reject',id);
  assert.equal(a.mine()[0].state,'rejected');assert.equal(b.act(list()).works.length,0);
  assert.equal(a.act(art(34)).work.state,'pending');
  a.withdraw(id);
  assert.equal(db.prepare('SELECT content FROM studio_works WHERE id=?').get(id).content,null);
  assert.equal(db.prepare('SELECT work_id FROM studio_thanks WHERE work_id=?').get(id),undefined);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('感恩盒帽 · 只接受展出的作品，隔站投票不记本人，双向屏蔽不展示，撤稿或退回会释放选票',t=>{
  const {a,b,c,approve,judge,db,now,move,actors}=run(t);
  const id=approve(a,31),id2=approve(c,32),pending=b.act(art(33)).work.id;
  const other=c.act(paint(51)).work.id;judge('approve',other);
  move(end-1);fails(()=>b.act(vote(id)),'THANKS_TIME');
  move(end);fails(()=>a.act(vote(id)),'THANKS_OWN');
  for(const bad of [pending,other,'lesson-leaf','missing'])fails(()=>a.act(vote(bad)),'THANKS_ENTRY');
  fails(()=>b.act(vote(id,end)),'THANKS_ENTRY');
  fails(()=>b.act({...vote(id),confirmed:false}),'THANKS_CONFIRM');
  fails(()=>b.act({...vote(id),voter:c.account}),'FIELDS');
  b.visit('book',9);fails(()=>b.act(vote(id)),'SCENE');
  b.visit('paintingRoom',9);
  actors.get(b.account).server=3;fails(()=>b.act(vote(id)),'SCENE');
  b.visit('paintingRoom',9);
  for(const [x,y] of [[a,b],[b,a]]){
    db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,?)').run(x.account,y.account,now());
    assert.ok(!b.act(list()).works.some(w=>w.id===id));fails(()=>b.view(id),'MISSING');
    fails(()=>b.act(vote(id)),'THANKS_ENTRY');
    db.prepare('DELETE FROM social_blocks WHERE actor=?').run(x.account);
  }
  const first=b.act(vote(id));
  assert.equal(first.replayed,false);assert.deepEqual(first.receipt,{id,period:start,votedAt:end});
  assert.equal(first.work.thanks.votes,1);assert.equal(first.work.thanks.ballot,'here');
  assert.equal(b.view(id2).work.thanks.ballot,'used');
  assert.equal(a.view(id).work.thanks.ballot,'open');
  assert.equal(JSON.stringify(a.view(id).work).includes(b.account),false);
  assert.equal(first.profile,undefined);fails(()=>b.act(vote(id2)),'THANKS_USED');
  b.visit('paintingRoom',7);const again=b.act(vote(id));
  assert.equal(again.replayed,true);assert.deepEqual(again.receipt,first.receipt);
  assert.equal(again.work.thanks.votes,1);
  assert.equal(c.act(vote(id)).work.thanks.votes,2);
  a.withdraw(id);assert.equal(b.view(id2).work.thanks.ballot,'open');
  fails(()=>b.act(vote(id)),'THANKS_ENTRY');
  assert.equal(b.act(vote(id2)).work.thanks.votes,1);
  judge('reject',id2);assert.equal(db.prepare('SELECT COUNT(*) n FROM studio_thanks_votes').get().n,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('感恩盒帽 · 公示前最后一毫秒有效，重开可查回，跨期选票独立，维护只读',t=>{
  let draining=false;
  const {a,b,c,approve,move}=run(t,{isDeploymentDraining:()=>draining});
  const id=approve(a,3);move(resultsAt-1);
  draining=true;fails(()=>b.act(vote(id)),'THANKS_PAUSE');draining=false;
  const first=b.act(vote(id));assert.equal(first.receipt.votedAt,resultsAt-1);
  move(resultsAt);fails(()=>c.act(vote(id)),'THANKS_TIME');
  draining=true;assert.deepEqual(b.act(vote(id)).receipt,first.receipt);draining=false;
  move(hatAt);const two=approve(a,7);move(thanksRound(hatAt).end);
  assert.equal(b.act(vote(two,hatAt)).work.thanks.votes,1);
  assert.equal(b.act(list()).works.length,2);
  assert.equal(b.view(id).work.thanks.votes,1);
  assert.equal(b.act(vote(id)).replayed,true);
});
test('感恩盒帽 · 本机 HTTP 双击只记一票，确认或来源不符时零写入',async t=>{
  const x=run(t),{a,b,approve,move}=x,send=await activityApi(t,x);
  const id=approve(a,4),path='paint/action';
  move(end);
  assert.equal((await send(null,path,vote(id))).status,401);
  assert.equal((await send(b,path,vote(id),'https://invalid.example')).status,403);
  assert.equal((await send(b,path,{...vote(id),confirmed:false})).status,400);
  assert.equal(a.view(id).work.thanks.votes,0);
  const results=await Promise.all([send(b,path,vote(id)),send(b,path,vote(id))]);
  assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
  assert.equal(a.view(id).work.thanks.votes,1);
});
