import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createApi} from '../server/api.mjs';
import {createServer} from 'node:http';
import {sceneActivity,activityApi,listenActivity} from './helpers/scene-activity.mjs';
import {magicCount} from '../server/magic-catalog.mjs';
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

const prize=id=>({action:'claimThanks',confirmed:true,period:start,id});
const medals=(page=1)=>({...list(),honors:true,page});
const balance=who=>[who.profile().coins,magicCount(who.profile().inventory.items,'scepter')];

test('感恩盒帽 · 15 个名次跨三页，按票数、达到时间和投稿顺序排列，零票不授奖',t=>{
  const {a,b,c,approve,move,player,db}=run(t);
  const authors=[a,b,c,...Array.from({length:13},(_,i)=>player('木匠'+('花叶果春秋冬雨云月星阳桃雪'[i])))];
  const ids=authors.map((p,i)=>approve(p,i+20));
  move(end);
  // The first fourteen are tied. The last author to receive a vote then gets a second one.
  for(let i=0;i<15;i++)authors[i+1].act(vote(ids[i]));
  move(resultsAt-1);a.act(vote(ids[14]));
  assert.deepEqual(a.act(medals()).works,[]);assert.equal(a.view(ids[0]).work.thanks.place,undefined);
  for(const body of [{...medals(),mine:true},{...medals(),honors:'yes'},{...medals(),topic:'olympic'},
    {...medals(),topic:undefined},{...art(662),honors:true}])fails(()=>b.act(body),'FIELDS');
  move(resultsAt);
  const pages=[1,2,3].map(page=>authors[15].act(medals(page)));
  assert.ok(pages.every(r=>r.pages===3&&r.honors===true&&r.topic==='thanks'));
  const rows=pages.flatMap(r=>r.works);
  assert.deepEqual(rows.map(w=>w.id),[ids[14],...ids.slice(0,14)]);
  assert.deepEqual(rows.map(w=>w.thanks.place),Array.from({length:15},(_,i)=>i+1));
  const totals=['特等奖','一等奖','二等奖','三等奖'].map(grade=>rows.filter(w=>w.thanks.grade===grade).length);
  assert.deepEqual(totals,[1,2,3,9]);
  assert.ok(rows.every(w=>w.thanks.claimed===undefined));
  assert.ok(rows.slice(3).every(w=>w.thanks.coins===0&&w.thanks.quantity===0));
  assert.deepEqual(rows.slice(0,3).map(w=>[w.thanks.coins,w.thanks.quantity]),[[5000,5],[4000,10],[4000,10]]);
  assert.equal(authors[15].view(ids[15]).work.thanks.place,null);
  for(let i=2;i<16;i++)if(i!==14)fails(()=>authors[i].act(prize(ids[i])),'THANKS_PRIZE');
  db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,?)').run(authors[14].account,b.account,resultsAt);
  assert.equal(b.act(medals()).works[0].thanks.place,2);
  assert.equal(b.act(medals()).works[0].id,ids[0]);
  assert.equal(a.act(medals()).works[0].thanks.place,1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM studio_thanks_places').get().n,15);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('感恩盒帽 · 同票先到者先得，结榜后退回或撤回都不递补，旧票和新期分开',t=>{
  const {a,b,c,approve,move,judge,db}=run(t);
  const first=approve(a,1),early=approve(c,2),late=approve(b,3);
  move(end);a.act(vote(early));move(end+100);c.act(vote(first));move(end+200);b.act(vote(first));
  move(resultsAt);
  // Rejection can be the first operation at the deadline, before anyone has opened the gallery.
  judge('reject',first);
  fails(()=>a.act(prize(first)),'THANKS_ENTRY');
  assert.equal(c.view(early).work.thanks.place,2);
  assert.equal(b.view(late).work.thanks.place,null);
  const receipt=c.act(prize(early)).receipt;
  assert.deepEqual([receipt.place,receipt.coins,receipt.quantity],[2,4000,10]);
  assert.deepEqual(balance(c),[7000,10]);
  c.withdraw(early);assert.deepEqual(a.act(medals()).works,[]);assert.deepEqual(balance(c),[7000,10]);
  assert.ok(db.prepare('SELECT receipt FROM studio_thanks_places WHERE work_id=?').get(early).receipt);
  move(hatAt);const next=approve(a,9),nextB=approve(b,10);
  move(thanksRound(hatAt).end);c.act(vote(nextB,hatAt));move(thanksRound(hatAt).end+1);b.act(vote(next,hatAt));
  move(thanksRound(hatAt).resultsAt);b.withdraw(nextB);
  assert.equal(a.act(medals()).works[0].thanks.place,2);
  assert.equal(a.act(medals()).works[0].thanks.start,hatAt);
  fails(()=>a.act(prize(next)),'THANKS_ENTRY');
  a.act({...prize(next),period:hatAt});assert.deepEqual(balance(a),[7000,10]);
});
test('感恩盒帽 · 特等奖与一等奖分别入账，跨站断线重领返回旧账，旁人看不到领取情况',async t=>{
  const x=run(t),{a,b,c,move,approve,db}=x;
  const grand=approve(a,121),silver=approve(b,125);
  const send=await activityApi(t,x),path='paint/action';
  move(end);a.act(vote(silver));b.act(vote(grand));c.act(vote(grand));
  fails(()=>a.act(prize(grand)),'THANKS_EARLY');
  move(resultsAt);
  fails(()=>b.act(prize(grand)),'THANKS_ENTRY');
  fails(()=>a.act({...prize(grand),confirmed:false}),'THANKS_CONFIRM');
  for(const more of [{place:1},{coins:5000},{quantity:4},{grade:'特等奖'},{prop:'scepter'},{account:b.account}])
    fails(()=>a.act({...prize(grand),...more}),'FIELDS');
  a.visit('book',33);fails(()=>a.act(prize(grand)),'SCENE');a.visit('paintingRoom',33);
  assert.deepEqual(balance(a),[3000,0]);
  const res=await Promise.all([send(a,path,prize(grand)),send(a,path,prize(grand))]);
  assert.deepEqual(res.map(x=>x.replayed).sort(),[false,true]);assert.deepEqual(res[0].receipt,res[1].receipt);
  const {receipt:r}=res[0];
  assert.deepEqual([r.id,r.period,r.place,r.grade,r.votes,r.claimedAt,r.station],[grand,start,1,'特等奖',2,resultsAt,33]);
  assert.deepEqual([r.coins,r.coinsBefore,r.coinsAfter,r.owned,r.quantity,r.prop],[5000,3000,8000,5,5,'scepter']);
  assert.deepEqual(balance(a),[8000,5]);assert.equal(a.view(grand).work.thanks.claimed,true);
  assert.equal(c.view(grand).work.thanks.claimed,undefined);
  assert.equal(b.view(silver).work.thanks.claimed,false);
  move(hatAt);a.visit('paintingRoom',20);b.visit('paintingRoom',12);
  const again=a.act(prize(grand));assert.equal(again.replayed,true);assert.deepEqual(again.receipt,r);
  assert.equal(again.profile.server,20);assert.deepEqual(balance(a),[8000,5]);
  const first=b.act(prize(silver));assert.equal(first.receipt.grade,'一等奖');assert.equal(first.receipt.owned,10);
  assert.deepEqual(balance(b),[7000,10]);assert.deepEqual(balance(c),[3000,0]);
  assert.equal(db.prepare('SELECT count(*) n FROM studio_thanks_places WHERE receipt IS NOT NULL').get().n,2);
  assert.equal(c.view(silver).work.thanks.claimed,undefined);
});
test('感恩盒帽 · 维护、余额或堆叠超限、落盘失败都不拆开发奖，重查不恢复花掉的物品',t=>{
  let draining=false;
  const {a,b,move,approve,db}=run(t,{isDeploymentDraining:()=>draining});
  const change=fn=>{const p=a.profile();fn(p);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);};
  const id=approve(a,64),collect=()=>a.act(prize(id));
  move(end);b.act(vote(id));move(resultsAt);draining=true;
  fails(collect,'THANKS_PAUSE');assert.equal(a.view(id).work.thanks.place,undefined);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM studio_thanks_publications').get().n,0);
  draining=false;assert.equal(a.view(id).work.thanks.place,1);
  const wand=n=>['魔法权杖','scepter',3,n];
  change(p=>{p.coins=999995001;p.inventory.items.push(wand(1));});
  fails(collect,'THANKS_LIMIT');assert.deepEqual(balance(a),[999995001,1]);
  change(p=>{p.coins=3000;p.inventory.items=[wand(999996)];});
  fails(collect,'THANKS_FULL');assert.deepEqual(balance(a),[3000,999996]);
  change(p=>{p.inventory.items=[wand(4)];});
  db.exec("CREATE TRIGGER no_cash BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'later'); END;");
  assert.throws(collect,/later/);assert.deepEqual(balance(a),[3000,4]);assert.equal(a.view(id).work.thanks.claimed,false);
  db.exec('DROP TRIGGER no_cash');
  const r=collect();assert.deepEqual(balance(a),[8000,9]);assert.equal(r.receipt.owned,9);
  change(p=>{p.coins=500;p.inventory.items=[];});draining=true;
  assert.deepEqual(collect().receipt,r.receipt);assert.deepEqual(balance(a),[500,0]);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('感恩盒帽 · SQLite 主动回滚时保留原错误，名次、盒币和权杖一起撤回后仍可重试',t=>{
  const {a,b,move,db,approve,judge}=run(t);
  const id=approve(a,33),second=approve(b,61);
  move(end);b.act(vote(id));a.act(vote(second));move(resultsAt);
  const count=()=>db.prepare('SELECT COUNT(*) n FROM studio_thanks_publications').get().n;
  db.exec("CREATE TRIGGER stop_review BEFORE UPDATE OF state ON studio_works BEGIN SELECT RAISE(ROLLBACK,'review failed'); END");
  assert.throws(()=>judge('reject',second),/review failed/);
  assert.equal(count(),0);
  db.exec("DROP TRIGGER stop_review; CREATE TRIGGER stop_prize BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ROLLBACK,'prize failed'); END");
  assert.throws(()=>a.act(prize(id)),/prize failed/);
  assert.equal(count(),0);assert.deepEqual(balance(a),[3000,0]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM studio_thanks_places').get().n,0);
  db.exec('DROP TRIGGER stop_prize');
  const result=a.act(prize(id));
  assert.equal(count(),1);assert.equal(result.replayed,false);
  assert.deepEqual(balance(a),[8000,5]);
  assert.deepEqual(a.act(prize(id)).receipt,result.receipt);assert.deepEqual(balance(a),[8000,5]);
  assert.equal(b.view(second).work.thanks.place,2);
});

const capRequest=(id,period=start)=>({action:'claimThanksHat',id,period,confirmed:true});
test('感恩盒帽 · 22 日另领本人的手绘帽，跨期跨站只追加一顶，不改盒币、权杖和穿戴',async t=>{
  const x=run(t),{a,b,c,move,approve,db,store}=x;
  const id=approve(a,22),second=approve(b,29);
  move(end);b.act(vote(id));a.act(vote(second));c.act(vote(id));move(resultsAt);
  assert.equal(a.view(id).work.thanks.hatId,null);
  assert.equal(b.view(id).work.thanks.hatId,undefined);
  assert.equal(b.view(second).work.thanks.hatId,undefined);
  const claim=capRequest(id);
  move(hatAt-1);fails(()=>a.act(claim),'THANKS_WAIT');
  move(hatAt);fails(()=>b.act(claim),'THANKS_ENTRY');fails(()=>b.act(capRequest(second)),'THANKS_HAT');
  for(const changes of [{hatId:'10353'},{picture:[]},{hatName:'爱心烛焰'},{coins:1},{account:a.account},{place:1}])
    fails(()=>a.act({...claim,...changes}),'FIELDS');
  fails(()=>a.act({...claim,confirmed:false}),'THANKS_CONFIRM');
  fails(()=>a.act(capRequest(id,hatAt)),'THANKS_ENTRY');
  a.visit('book',8);fails(()=>a.act(claim),'SCENE');a.visit('paintingRoom',18);
  assert.equal(a.profile().inventory.caps.length,0);
  const req=await activityApi(t,x);
  const both=await Promise.all([req(a,'paint/action',claim),req(a,'paint/action',claim)]);
  assert.deepEqual(both.map(x=>x.replayed).sort(),[false,true]);
  const {receipt:r,work}=both[0];
  assert.deepEqual(r,both[1].receipt);
  assert.match(r.hatId,/^thx_[0-9a-f]{24}$/);
  assert.deepEqual(r,{id,period:start,place:1,hatId:work.thanks.hatId,claimedAt:hatAt,station:18});
  assert.equal(work.thanks.claimed,false);
  assert.equal(b.view(id).work.thanks.hatId,undefined);
  assert.deepEqual(balance(a),[3000,0]);assert.equal(a.profile().outfit.hat,'default');
  assert.deepEqual(a.profile().inventory.caps,[[r.hatId,'心意小花帽',0,'Infinity','thanks-v1']]);
  assert.throws(()=>store.updateProfile(c.account,{outfit:{hat:r.hatId}}),{code:'ITEM_NOT_OWNED'});
  assert.equal(store.updateProfile(a.account,{outfit:{hat:r.hatId}}).outfit.hat,r.hatId);
  a.act(prize(id));assert.deepEqual(balance(a),[8000,5]);
  a.visit('paintingRoom',7);move(hatAt+31*86400000);
  const again=a.act(claim);assert.equal(again.replayed,true);assert.deepEqual(again.receipt,r);
  assert.equal(again.profile.inventory.caps.length,1);assert.equal(again.profile.outfit.hat,r.hatId);
  assert.equal(again.work.thanks.claimed,true);assert.deepEqual(balance(a),[8000,5]);
  assert.deepEqual(db.prepare('pragma foreign_key_check').all(),[]);
});

test('感恩盒帽 · 两次获奖同名不同画，满包、暂停与中途回滚不留下半顶帽子',t=>{
  let draining=false;
  const {a,b,move,approve,db}=run(t,{isDeploymentDraining:()=>draining});
  const id=approve(a,111),claim=()=>a.act(capRequest(id));
  move(end);b.act(vote(id));move(resultsAt);a.act(prize(id));move(hatAt);
  draining=true;fails(claim,'THANKS_PAUSE');draining=false;
  const set=caps=>db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?")
    .run(JSON.stringify(caps),a.account);
  set(Array.from({length:10000},(_,i)=>['sample-'+i,'试样',0,'Infinity']));
  fails(claim,'THANKS_FULL');set([]);
  db.exec("CREATE TRIGGER no_cap BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ROLLBACK,'no cap'); END");
  assert.throws(claim,/no cap/);assert.equal(db.prepare('SELECT count(*) n FROM studio_thanks_hats').get().n,0);
  db.exec('DROP TRIGGER no_cap');assert.deepEqual(balance(a),[8000,5]);
  const first=claim().receipt,secondId=approve(a,317);
  move(thanksRound(hatAt).end);b.act(vote(secondId,hatAt));move(thanksRound(hatAt).hatAt);
  const second=a.act(capRequest(secondId,hatAt)).receipt;
  assert.notEqual(second.hatId,first.hatId);
  const caps=a.profile().inventory.caps;assert.deepEqual(caps.map(x=>x[0]),[first.hatId,second.hatId]);
  draining=true;assert.deepEqual(claim().receipt,first);assert.deepEqual(a.profile().inventory.caps,caps);
});

test('感恩盒帽 · 图样只含缩小后的像素，屏蔽双方显示纪念图，退回或撤回同步移除原图',async t=>{
  const {a,b,c,move,approve,db,store,judge,now}=run(t);
  const id=approve(a,75);
  move(end);b.act(vote(id));move(hatAt);
  const {hatId}=a.act(capRequest(id)).receipt;
  const api=createApi({store,now,rateLimits:false}),http=createServer((req,res)=>api(req,res));
  await listenActivity(http);t.after(()=>new Promise(done=>http.close(done)));
  const path='/api/paint/hats/'+hatId+'.png',url='http://127.0.0.1:'+http.address().port;
  const get=(p,tail=path,method='GET')=>fetch(url+tail,{method,headers:{Origin:url,...(p?{Cookie:'box_session='+p.context.token}:{})}});
  const read=async(p,tail=path)=>{
    const r=await get(p,tail);assert.equal(r.status,200);
    assert.equal(r.headers.get('content-type'),'image/png');assert.match(r.headers.get('cache-control'),/no-store/);
    assert.equal(r.headers.get('cross-origin-resource-policy'),'same-origin');
    const data=Buffer.from(await r.arrayBuffer());
    assert.equal(data.readUInt32BE(0),0x89504e47);assert.equal(data.readUInt32BE(16),248);assert.equal(data.readUInt32BE(20),192);
    assert.equal(data.length,Number(r.headers.get('content-length')));return data;
  };
  assert.equal((await get()).status,401);assert.equal((await get(a,path+'?user=1')).status,400);
  assert.equal((await get(a,path,'POST')).status,405);
  assert.equal((await get(a,path.replace(hatId,'10353'))).status,404);
  const original=await read(a),neutral=await read(a,path.replace(hatId,'thx_'+'1'.repeat(24)));
  assert.deepEqual(original,await read(b));assert.notDeepEqual(neutral,original);
  for(const [u,v] of [[a,b],[b,a]]){
    db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,?)').run(u.account,v.account,now());
    assert.deepEqual(await read(b),neutral);assert.deepEqual(await read(c),original);
    db.prepare('DELETE FROM social_blocks WHERE actor=?').run(u.account);
  }
  assert.deepEqual(await read(b),original);
  store.updateProfile(a.account,{outfit:{hat:hatId}});
  assert.equal(a.withdraw(id).profile.outfit.hat,'default');
  assert.deepEqual(await read(b),neutral);assert.deepEqual(await read(a),neutral);
  const retired=a.profile().inventory.caps[0][0];
  assert.notEqual(retired,hatId);assert.deepEqual(await read(b,path.replace(hatId,retired)),neutral);
  assert.throws(()=>store.updateProfile(a.account,{outfit:{hat:hatId}}),{code:'ITEM_NOT_OWNED'});
  store.updateProfile(a.account,{outfit:{hat:retired}});
  const retry=a.withdraw(id);assert.equal(retry.replayed,true);assert.equal(retry.profile.outfit.hat,retired);
  assert.equal(a.profile().inventory.caps[0][0],retired);
  assert.equal(db.prepare('SELECT picture FROM studio_thanks_hats WHERE work_id=?').get(id).picture,null);
  const another=approve(a,99);move(thanksRound(hatAt).end);b.act(vote(another,hatAt));move(thanksRound(hatAt).hatAt);
  const second=a.act(capRequest(another,hatAt)).receipt.hatId;
  assert.notDeepEqual(await read(c,path.replace(hatId,second)),neutral);
  const before=store.updateProfile(a.account,{outfit:{hat:second}});
  judge('reject',another);
  const after=a.profile();
  assert.equal(after.revision,before.revision+1);assert.equal(after.outfit.hat,'default');
  assert.notEqual(after.inventory.caps[1][0],second);assert.equal(after.inventory.caps[0][0],retired);
  assert.deepEqual(await read(a,path.replace(hatId,after.inventory.caps[1][0])),neutral);
  assert.deepEqual(await read(c,path.replace(hatId,second)),neutral);
  assert.equal(db.prepare('SELECT count(*) n FROM studio_thanks_hats WHERE picture IS NOT NULL').get().n,0);
  assert.deepEqual(db.prepare('pragma foreign_key_check').all(),[]);
});

test('感恩盒帽 · 特等奖自创图样不进跳蚤市场，撤回后仍能戴自己的纪念帽',t=>{
  const {store,a,b,move,approve,db}=run(t);
  const id=approve(a,68);
  move(end);b.act(vote(id));move(hatAt+12*3600000);
  const {hatId}=a.act(capRequest(id)).receipt;
  const owner=a.account;
  const market=()=>{
    store.savePosition(owner,{scene:'shichang01',server:1,visitOwner:owner});
    return store.getFlea(owner,1).flea;
  };
  const sell=body=>store.fleaAction(owner,{zone:1,requestId:randomUUID(),expectedVersion:market().version,...body});
  const {stall}=sell({action:'rent',slot:1});
  const check=hatId=>{
    assert.equal(market().sellable.some(row=>row.itemId===hatId),false);
    assert.throws(()=>sell({action:'list',stallId:stall.stallId,category:'caps',itemId:hatId,quantity:1,unitPrice:100}),
      {code:'FLEA_ITEM_UNAVAILABLE'});
    assert.equal(a.profile().inventory.caps[0][0],hatId);
    assert.equal(db.prepare('SELECT count(*) n FROM flea_listings').get().n,0);
  };
  check(hatId);a.visit('paintingRoom');a.withdraw(id);
  const gift=a.profile().inventory.caps[0][0];
  assert.notEqual(gift,hatId);check(gift);
  assert.equal(store.updateProfile(owner,{outfit:{hat:gift}}).outfit.hat,gift);
});

test('感恩盒帽 · 摘帽写入失败时画稿、帽子、收据和展出状态一起回退',t=>{
  const {a,b,db,move,approve,store,judge}=run(t);
  const id=approve(a,182);move(end);b.act(vote(id));move(hatAt);
  const {hatId}=a.act(capRequest(id)).receipt;
  const orig=store.updateProfile(a.account,{outfit:{hat:hatId}});
  const details=()=>db.prepare(`SELECT w.state,h.hat_id,h.receipt,length(h.picture) AS bytes FROM studio_thanks_hats h
    JOIN studio_works w ON w.id=h.work_id WHERE h.work_id=?`).get(id);
  const before=details();assert.ok(before.bytes>0);
  db.exec("CREATE TRIGGER stop_remove BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ROLLBACK,'keep original'); END");
  for(const withdraw of [()=>a.withdraw(id),()=>judge('reject',id)]){
    assert.throws(withdraw,/keep original/);
    assert.deepEqual(details(),before);
    assert.equal(a.profile().revision,orig.revision);
    assert.equal(a.profile().outfit.hat,hatId);
    assert.equal(a.view(id).work.thanks.hatId,hatId);
  }
  db.exec('DROP TRIGGER stop_remove');
  const {profile}=a.withdraw(id);
  const after=details();assert.equal(after.state,'withdrawn');assert.equal(after.bytes,null);
  assert.notEqual(after.hat_id,hatId);assert.equal(after.receipt,before.receipt);
  assert.equal(profile.inventory.caps[0][0],after.hat_id);
  assert.equal(profile.outfit.hat,'default');
  assert.equal(a.withdraw(id).profile.revision,profile.revision);
});
