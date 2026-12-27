import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createSummerDesign,summerDesignRound} from '../server/summer-design.mjs';
import {reviewSummerStore} from '../scripts/review-summer-design.mjs';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';

const start=Date.parse('2013-07-11T00:00:00+08:00'),voteAt=Date.parse('2013-07-25T00:00:00+08:00');
const end=Date.parse('2013-08-15T00:00:00+08:00'),next=Date.parse('2014-07-11T00:00:00+08:00');
const art=n=>[['#1177aa',5,4,45,112,44,95,77],['#af59e1',12,45,80,80,n]];
const err=key=>({code:'SUMMER_DESIGN_'+key});
function write(v,action,fields={}){
  const {account:owner,server,scene,period,version,ticket}=v;
  return {owner,server,scene,period,version,ticket,action,confirmed:true,requestId:randomUUID(),...fields};
}

// 独立内存场景让服务端与离线主持人使用同一个库，无文件、监听端口或预置入围名单。
function room(t,initial=start){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  db.exec(`CREATE TABLE users(account TEXT PRIMARY KEY);
    CREATE TABLE social_blocks(actor TEXT,target TEXT,PRIMARY KEY(actor,target));`);
  let serial=7512406,clock=initial,paused=false,muted=false;
  const people=new Map(),now=()=>clock;
  const game=createSummerDesign({db,now,requireProfile:a=>people.get(a).profile,
    getLiveActor:(a,ctx)=>people.get(a).live.sessionId===ctx.sessionId?people.get(a).live:null,
    assertCanSpeak(){if(muted)throw Object.assign(Error('禁言'),{code:'MODERATION_MUTED'});},
    isDeploymentDraining:()=>paused,transaction(fn){
      db.exec('BEGIN IMMEDIATE');
      try{const v=fn();db.exec('COMMIT');return v;}catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e;}
    }});
  const host=(cmd,...args)=>reviewSummerStore(db,cmd,args,now);
  function player(scene='paintingRoom'){
    const account=String(++serial),profile={account,server:1,scene,visitOwner:''},ctx={sessionId:randomUUID()};
    const live={...profile,...ctx};
    db.prepare('INSERT INTO users VALUES(?)').run(account);
    people.set(account,{profile,live});
    const read=()=>game.getSummerDesign(account,ctx).summerDesign;
    const send=b=>game.summerDesignAction(account,b,ctx);
    const page=(period=start,page=1)=>send({action:'read',period,page}).summerDesign;
    const view=(id,period=start)=>send({action:'view',period,id}).summerDesign.entry;
    const act=(action,fields)=>send(write(read(),action,fields));
    const submit=()=>act('submit',{content:art(Number(account)%100),forReview:true});
    const enter=()=>{const {id}=submit().receipt;host('approve',id);return id;};
    const cast=id=>act('vote',{id}),remove=id=>act('withdraw',{id});
    const move=(scene,server=1)=>{Object.assign(profile,{scene,server});Object.assign(live,{scene,server});};
    const login=()=>live.sessionId=ctx.sessionId=randomUUID();
    return {account,profile,live,read,send,page,view,act,submit,enter,cast,remove,move,login};
  }
  const block=(a,b)=>db.prepare('INSERT INTO social_blocks VALUES(?,?)').run(a.account,b.account);
  return {db,player,host,block,at(ms){assert.ok(ms>=clock);clock=ms;},pause:yes=>paused=yes,mute:yes=>muted=yes};
}

test('清凉夏天 · 画室投稿独立审核，投票开放前本人可见，退稿清除笔迹且占用本期名额',t=>{
  const h=room(t,start-1),a=h.player(),b=h.player(),c=h.player('1');
  assert.equal(a.read().phase,'result');assert.equal(a.read().next,start);
  assert.throws(a.submit,err('PHASE'));
  h.at(start);assert.deepEqual(summerDesignRound(start),{period:start,voteAt,end,next});
  const fields={content:art(12),forReview:true},draft=write(a.read(),'submit',fields);
  for(const bad of [{confirmed:false},{forReview:false},{name:'自填'},{votes:1},{author:b.account},{price:1}])
    assert.throws(()=>a.send({...draft,...bad}),err('FORM'));
  for(const content of [[],[['#ffffff',5,0,1]],art(540),[['网址',9,1,2]]])
    assert.throws(()=>a.send({...draft,content}),{code:'PAINT_DRAWING'});
  assert.throws(c.submit,err('PLACE'));
  b.live.owner=b.profile.visitOwner=a.account;
  assert.throws(b.submit,err('PLACE'));b.live.owner=b.profile.visitOwner='';
  h.mute(true);assert.throws(()=>a.send(draft),{code:'MODERATION_MUTED'});h.mute(false);
  assert.deepEqual(h.host('list'),[]);
  const {summerDesign:v,receipt:r}=a.send(draft);
  assert.deepEqual(v.mine,{id:r.id,state:'pending',submitted:start,art:fields.content,votes:0,rank:null});
  assert.deepEqual([r.version,v.version],[0,1]);assert.notEqual(v.ticket,r.ticket);
  assert.throws(()=>c.view(r.id),err('GONE'));
  assert.equal(h.host('list').length,1);
  const svg=h.host('preview',r.id);
  assert.match(svg,/width="720" height="540"/);assert.match(svg,/#1177aa/);
  assert.ok(!svg.includes(a.account));
  assert.throws(()=>h.host('approve',r.id,'extra'));
  h.host('approve',r.id);
  assert.equal(a.read().mine.state,'approved');assert.equal(a.read().version,2);
  assert.throws(()=>h.host('reject',r.id));
  assert.throws(()=>a.send(write(v,'withdraw',{id:r.id})),err('STALE'));
  assert.deepEqual(c.read().rows,[]);assert.throws(()=>c.cast(r.id),err('PHASE'));
  h.at(voteAt-1);
  const rejected=b.submit().receipt;
  h.host('reject',rejected.id);assert.equal(b.read().mine.art,null);
  assert.equal(b.read().mine.state,'rejected');assert.throws(b.submit,err('ENTERED'));
  assert.throws(()=>h.host('preview',rejected.id));
  h.at(voteAt);
  assert.equal(c.read().phase,'vote');assert.equal(c.read().total,1);
  assert.deepEqual(c.view(r.id),{id:r.id,mine:false,submitted:start,art:fields.content,votes:0,rank:null});
  assert.equal(JSON.stringify(c.read()).includes(a.account),false);
  assert.throws(()=>c.view(rejected.id),err('GONE'));assert.throws(()=>c.cast(rejected.id),err('GONE'));
  assert.throws(()=>h.player().submit(),err('PHASE'));
});

test('清凉夏天 · 分页、放大和投票同时过滤双方屏蔽，不可自投或拿旧页替被屏蔽的稿件投票',t=>{
  const h=room(t),authors=Array.from({length:7},()=>h.player()),visitor=h.player('4');
  const ids=authors.map((a,i)=>{h.at(start+i);return a.enter();});
  h.at(voteAt);
  const first=visitor.read(),last=visitor.page(start,900);
  assert.deepEqual([first.total,first.page,first.pages,last.page],[7,1,2,2]);
  assert.deepEqual(first.rows.concat(last.rows).map(x=>x.id),ids);
  assert.equal(visitor.view(ids[6]).id,ids[6]);
  assert.throws(()=>authors[0].cast(ids[0]),err('SELF'));
  assert.throws(()=>visitor.page(start,0),err('FORM'));
  const stale=write(first,'vote',{id:ids[0]});
  h.block(authors[0],visitor);h.block(visitor,authors[1]);
  assert.throws(()=>visitor.send(stale),err('GONE'));
  assert.throws(()=>visitor.view(ids[0]),err('GONE'));assert.throws(()=>visitor.cast(ids[1]),err('GONE'));
  assert.equal(visitor.read().total,5);
  assert.deepEqual(visitor.page(start,2).rows.map(x=>x.id),ids.slice(6));
  const sent=visitor.cast(ids[2]);assert.equal(sent.summerDesign.vote.counted,true);
  h.block(visitor,authors[2]);assert.throws(()=>visitor.view(ids[2]),err('GONE'));
  assert.equal(authors[2].read().mine.votes,1);assert.equal(visitor.read().vote.counted,true);
  assert.throws(()=>visitor.cast(ids[3]),err('VOTED'));
});

test('清凉夏天 · 票选截止前撤稿作废票，公布后只下架，正票同名次且不给零票名次',t=>{
  const h=room(t),authors=Array.from({length:5},()=>h.player()),[a,b,c,d,e]=authors.map(p=>p.enter());
  const pending=h.player(),id=pending.submit().receipt.id;
  h.at(voteAt);
  const lost=h.player('1'),ballot=write(lost.read(),'vote',{id:e});
  const firstVote=lost.send(ballot);
  assert.equal(firstVote.summerDesign.entry,null);
  assert.throws(()=>lost.cast(id),err('VOTED'));
  assert.throws(()=>h.player('1').cast(id),err('GONE'));
  for(const target of [a,b,b,c])h.player('1').cast(target);
  h.at(end-1);
  const last=h.player('7').cast(a).summerDesign;
  assert.equal(last.best,0);assert.equal(last.winners,0);assert.ok(last.rows.every(x=>x.rank===null));
  const removed=authors[4].remove(e).summerDesign.mine;
  assert.deepEqual([removed.state,removed.art,removed.votes,removed.rank],['withdrawn',null,0,null]);
  assert.deepEqual(lost.read().vote,{id:e,at:voteAt,counted:false});
  assert.throws(()=>lost.cast(a),err('VOTED'));
  assert.deepEqual(lost.send(ballot).receipt,firstVote.receipt);
  h.at(end);
  assert.throws(()=>h.host('approve',id),/8 月 15 日/);assert.ok(h.host('list')[0].closed);
  assert.throws(()=>h.player().cast(a),err('PHASE'));
  const final=lost.read();
  assert.deepEqual([final.phase,final.best,final.winners],['result',2,2]);
  assert.deepEqual(final.rows.map(x=>[x.votes,x.rank]),[[2,1],[2,1],[1,3],[0,null]]);
  assert.equal(lost.view(d).rank,null);assert.equal(lost.view(c).rank,3);
  const retired=authors[0].remove(a).summerDesign.mine;
  assert.deepEqual([retired.art,retired.votes,retired.rank],[null,2,1]);
  assert.throws(()=>lost.view(a),err('GONE'));
  const rest=lost.read();
  assert.deepEqual([rest.total,rest.best,rest.winners],[3,2,2]);
  assert.deepEqual(rest.rows.map(r=>r.rank),[1,3,null]);
  assert.equal(pending.read().mine.state,'pending');
  assert.equal(pending.remove(id).summerDesign.mine.art,null);
});

test('清凉夏天 · 换站重登按原单核对，稿件变化、维护与迟到的重复请求不能二次入账',t=>{
  const h=room(t),a=h.player(),b=h.player('1');
  const draft=write(a.read(),'submit',{forReview:true,content:art(25)});
  const first=a.send(draft),{id}=first.receipt;
  assert.equal(first.replayed,false);
  const stale=write(first.summerDesign,'withdraw',{id});
  a.move('paintingRoom',2);
  assert.throws(()=>a.send(stale),err('ROOM'));
  a.login();h.pause(true);
  const check=a.send(draft);
  assert.ok(check.replayed);assert.deepEqual(check.receipt,first.receipt);
  assert.deepEqual([check.receipt.server,check.summerDesign.server],[1,2]);
  assert.throws(()=>a.send({...draft,content:art(26)}),err('CONFLICT'));
  assert.throws(()=>a.send({...draft,server:2}),err('CONFLICT'));
  assert.throws(()=>b.send(draft),err('ROOM'));
  assert.throws(()=>a.remove(id),err('PAUSE'));
  h.pause(false);a.move('paintingRoom');assert.throws(()=>a.send(stale),err('STALE'));
  a.live.server=3;assert.throws(()=>a.send(draft),err('ROOM'));a.live.server=1;
  a.live.owner=b.account;assert.throws(a.read,err('ROOM'));a.live.owner='';
  const removal=write(a.read(),'withdraw',{id}),out=a.send(removal);
  assert.throws(()=>h.host('approve',id));
  a.move('1',4);a.login();
  assert.deepEqual(a.send(removal).receipt,out.receipt);
  const gone=a.send(draft);
  assert.equal(gone.summerDesign.mine.art,null);assert.equal(gone.summerDesign.mine.state,'withdrawn');
  assert.deepEqual(gone.receipt,first.receipt);
  a.move('paintingRoom',4);assert.throws(a.submit,err('ENTERED'));
  const rows=h.db.prepare('SELECT digest,receipt FROM summer_design_actions').all();
  assert.equal(rows.length,2);assert.ok(!JSON.stringify(rows).includes('#1177aa'));
});

test('清凉夏天 · 换届有独立票和画，旧单只更新原届，往期不可替换当届参赛号',t=>{
  const h=room(t),a=h.player(),voter=h.player('5'),guest=h.player('4');
  const id=a.enter(),tooEarly=write(voter.read(),'vote',{id});
  h.at(voteAt);assert.throws(()=>voter.send(tooEarly),err('STALE'));
  const old=write(voter.read(),'vote',{id}),first=voter.send(old);
  h.at(next-1);
  assert.equal(voter.read().current,start);assert.equal(voter.read().winners,1);
  h.at(next);voter.login();voter.move('4',3);
  const fresh=voter.read();
  assert.deepEqual(fresh.periods,[start]);assert.equal(fresh.period,next);
  assert.equal(fresh.phase,'submit');assert.equal(fresh.vote,null);assert.equal(fresh.version,0);
  assert.deepEqual([fresh.total,fresh.pages,fresh.page],[0,1,1]);
  assert.throws(()=>guest.page(start-1),err('DATE'));
  const replay=voter.send(old);
  assert.ok(replay.replayed);assert.deepEqual(replay.receipt,first.receipt);
  assert.deepEqual([replay.summerDesign.period,replay.summerDesign.current,replay.summerDesign.phase],[start,next,'result']);
  assert.equal(replay.summerDesign.vote.id,id);assert.equal(replay.summerDesign.server,3);
  assert.throws(()=>voter.send({...old,period:next}),err('CONFLICT'));
  assert.deepEqual(guest.page().periods,[start]);
  const oldMine=a.page(),freshId=a.enter();
  a.send(write(oldMine,'withdraw',{id}));
  assert.equal(a.read().mine.id,freshId);
  assert.deepEqual(guest.read().periods,[]);assert.throws(()=>guest.page(),err('DATE'));
  assert.deepEqual(voter.read().periods,[start]);
  assert.deepEqual([voter.page().total,voter.page().best,voter.page().vote.counted],[0,1,true]);
  h.at(fresh.voteAt);assert.throws(()=>voter.cast(id),err('GONE'));
  const voted=voter.cast(freshId);
  assert.equal(voted.summerDesign.vote.id,freshId);
  assert.equal(voter.send(old).summerDesign.vote.id,id);
  assert.equal(voter.read().vote.id,freshId);
  assert.equal(summerDesignRound(Date.parse('2016-02-29T00:00:00+08:00')).next,Date.parse('2016-07-11T00:00:00+08:00'));
});

test('清凉夏天 · 收据写入失败回滚投稿或投票，仍有作品却无正票时不设冠军',t=>{
  const h=room(t),a=h.player(),b=h.player('4');
  const lock=()=>h.db.exec(`CREATE TRIGGER fail_receipt BEFORE INSERT ON summer_design_actions
    BEGIN SELECT RAISE(ABORT,'test rollback'); END`);
  const unlock=()=>h.db.exec('DROP TRIGGER fail_receipt');
  lock();assert.throws(a.submit,/test rollback/);assert.equal(a.read().mine,null);
  assert.deepEqual(h.host('list'),[]);
  unlock();const id=a.enter();
  h.at(voteAt);lock();assert.throws(()=>b.cast(id),/test rollback/);
  assert.equal(b.read().vote,null);assert.equal(a.read().mine.votes,0);
  unlock();h.at(end);
  const final=b.read();
  assert.deepEqual([final.total,final.best,final.winners,final.rows[0].rank],[1,0,0,null]);
});

test('清凉夏天 API · 画室可交完整画板，分块请求重验会话，同单并发不动原作品墙、背包或钱包',async t=>{
  const now=()=>start,live={scene:'paintingRoom',server:1};
  const store=createStore({filename:':memory:',now,accountNumber:()=> '7512407',
    getLiveActor:(a,ctx)=>live.sessionId===ctx?.sessionId&&live.account===a?live:null});
  t.after(()=>store.close());
  const {account}=store.createUser({name:'晴空小车',passwordHash:'scrypt$summer-design-fixture'});
  live.account=account;store.savePosition(account,{scene:live.scene,server:1,visitOwner:''});
  const api=createApi({store,now,rateLimits:false});
  let session;
  function login(){session=store.createSession(account);live.sessionId=session.sessionId;}
  login();
  async function route(body,status=200,suffix='',duringRead){
    const bytes=Buffer.from(JSON.stringify(body??{})),host='local.invalid';
    async function* chunks(){yield bytes.subarray(0,1);duringRead?.();yield bytes.subarray(1);}
    const req=Readable.from(chunks());
    const cookie='box_session='+session.token;
    Object.assign(req,{method:body?'POST':'GET',url:'/api/summer-design'+(body?'/action':'')+suffix,
      socket:{remoteAddress:'127.0.0.1'},headers:{cookie,host,origin:'http://'+host,
        'content-type':'application/json','content-length':String(bytes.length)}});
    let code,result;
    await api(req,{writeHead(n){code=n;},end(value){result=JSON.parse(value);this.writableEnded=true;}});
    assert.equal(code,status,result?.message);
    return result;
  }
  const {summerDesign:v}=await route();
  assert.equal((await route(null,400,'?owner=other')).code,'UNKNOWN_FIELD');
  assert.equal((await route({action:'read',period:start,page:1},400,'?page=2')).code,'UNKNOWN_FIELD');
  const content=[['#0022ff',12,...Array.from({length:12000},(_,i)=>i%2?531:710)]];
  const spent=write(v,'submit',{forReview:true,content});
  const expired=await route(spent,401,'',()=>{store.deleteSession('box_session='+session.token);login();});
  assert.equal(expired.code,'AUTH_REQUIRED');
  const nextView=(await route()).summerDesign;
  assert.equal(nextView.mine,null);
  const fresh=write(nextView,'submit',{forReview:true,content});
  assert.equal((await route({...fresh,content:'x'.repeat(71000)},413)).code,'BODY_TOO_LARGE');
  const before=store.getProfile(account),wallet=store.getBoxCrystals(account);
  const pair=await Promise.all([route(fresh),route(fresh)]);
  assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.deepEqual(pair[0].summerDesign.mine.art,content);
  assert.ok(!('profile' in pair[0]));
  assert.deepEqual(store.getProfile(account),before);
  assert.deepEqual(store.getBoxCrystals(account),wallet);
  assert.equal(store.studioAction(account,'paint',{action:'list',page:1,mine:true},session).works.length,0);
  const id=pair[0].receipt.id;
  assert.equal((await route({action:'view',period:start,id},409)).code,'SUMMER_DESIGN_GONE');
  assert.deepEqual((await route({action:'read',period:start,page:1})).summerDesign.rows,[]);
});

test('清凉夏天 · 投票期迟核准的稿可投，最后一毫秒投票算入原榜，公布后撤稿不撤旧单',t=>{
  const h=room(t),a=h.player(),b=h.player('4'),{id}=a.submit().receipt;
  h.at(voteAt);
  const old=write(b.read(),'vote',{id});
  assert.throws(()=>b.send(old),err('GONE'));
  h.at(end-1);h.host('approve',id);
  assert.equal(b.view(id).votes,0);
  const ballot=write(b.read(),'vote',{id}),late=h.player('5');
  const missed=write(late.read(),'vote',{id}),won=b.send(ballot);
  h.at(end);
  assert.throws(()=>late.send(missed),err('STALE'));
  assert.equal(b.view(id).rank,1);
  a.remove(id);b.move('home',2);b.login();
  const replay=b.send(ballot);
  assert.deepEqual(replay.receipt,won.receipt);assert.ok(replay.replayed);
  assert.deepEqual([replay.summerDesign.total,replay.summerDesign.best,replay.summerDesign.winners],[0,1,1]);
  assert.ok(replay.summerDesign.vote.counted);
  assert.equal(a.read().mine.rank,1);
});
