import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {mkdirSync,statSync,readFileSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {spiritTopicPeriod,reviewSpiritTopic} from '../server/tuitui-spirits.mjs';
import {reviewSpiritFile} from '../server/review-spirit-topic.mjs';

const start=Date.parse('2026-08-02T00:00:00+08:00'),end=Date.parse('2026-08-09T00:00:00+08:00');
const next=Date.parse('2027-08-02T00:00:00+08:00');
const reject=(fn,code)=>assert.throws(fn,{code:'SPIRIT_TOPIC_'+code});
function setup(t){
 let paused=false;
 const x=sceneActivity(t,{isDeploymentDraining:()=>paused});
 const {store,now,tick,db,actors}=x,at=time=>tick(time-now());
 at(start);
 const people=['杏仁奶','小甜橙','早春茶','松子糖','野百合','葵花'].map((name,i)=>x.player(name,i%2?'spiritRoom':'7'));
 const [a,b,c,d,e,f]=people;
 const read=p=>store.getSpiritTopic(p.account,p.context).spiritTopic;
 const send=(p,body)=>store.spiritTopicAction(p.account,body,p.context);
 const page=(p,period=start,page=1)=>send(p,{action:'read',period,page}).spiritTopic;
 const form=(p,action,extra={},v=read(p))=>({action,owner:p.account,scene:v.scene,server:v.server,period:v.period,
  requestId:randomUUID(),version:v.version,ticket:v.ticket,confirmed:true,...extra});
 const draft=(p,extra={})=>form(p,'post',{side:people.indexOf(p)%2?'new':'old',
  reason:'一起去旅行的第'+(people.indexOf(p)+1)+'位伙伴，它会照顾我。',publish:true,...extra});
 const check=(p,r)=>send(p,{action:'check',owner:p.account,requestId:r.requestId});
 const withdraw=(p,id)=>send(p,form(p,'withdraw',{id}));
 const host=cmd=>reviewSpiritTopic(db,cmd,now());
 const post=(p,extra)=>send(p,draft(p,extra)).receipt.id;
 const approve=(p,extra)=>{const id=post(p,extra);host({action:'approve',id});return id;};
 const seal=(winners,period=start)=>host({action:'finalize',period,winners});
 const renew=p=>{
  Object.assign(p.context,store.createSession(p.account));
  actors.get(p.account).sessionId=p.context.sessionId;
 };
 return {...x,at,people,a,b,c,d,e,f,read,send,page,form,draft,check,withdraw,host,post,approve,seal,renew,pause:v=>paused=v};
}

test('新旧精灵 · 北京时间、跨年、当期新账号与窗口边界',t=>{
 const {at,a,b,c,read,post,page,send,form,host,seal}=setup(t);
 assert.deepEqual(spiritTopicPeriod(start),{start,end,announce:end+86400000,next});
 assert.equal(spiritTopicPeriod(start-1).next,start);
 assert.equal(spiritTopicPeriod(next-1).start,start);
 assert.equal(spiritTopicPeriod(next).start,next);
 at(start-1);assert.equal(read(a).open,false);reject(()=>post(a),'CLOSED');reject(()=>page(a,start),'DATE');
 at(start);assert.equal(read(a).open,true);const id=post(a);
 at(end-1);const two=post(b);host({action:'approve',id});host({action:'approve',id:two});
 reject(()=>seal([id,two]),'EARLY');
 at(end);assert.equal(read(c).open,false);reject(()=>post(c),'CLOSED');
 reject(()=>send(a,form(a,'claim')),'WAIT');
 at(end+2*86400000);assert.equal(read(a).board.final,false);
 seal([id,two]);assert.equal(read(a).ready,true);
 at(next);assert.equal(read(a).open,true);assert.deepEqual(read(a).periods,[{period:start,ready:true,claimed:false}]);
 assert.equal(page(a).ready,true);reject(()=>page(c),'DATE');
 reject(()=>page(a,start+1),'DATE');
});

test('新旧精灵 · 严格选边、理由、本人站台、禁言及旧表单',t=>{
 const {a,b,actors,draft,post,send,check,read,renew,pause,db,withdraw,form}=setup(t);
 const body=draft(a);assert.equal(read(a).entry,null);
 for(const patch of [{side:'both'},{side:1},{reason:null,publish:false},{publish:false},{winner:true},{coins:300},
  {stars:500},{state:'approved'},{requestId:'x'},{confirmed:false},{version:1.5},{ticket:''},{action:'approve'}])
  reject(()=>send(a,{...body,...patch}),'FORM');
 for(const reason of ['','1234！','ⓐ','草'.repeat(151),'我的盒号：１２３４５６７','欢迎来 www.example.invalid','<a>','话题\n换行','含\u202e控制符','我的电话13812345678','邮箱 a＠b.com'])
  reject(()=>post(a,{reason}),'TEXT');
 reject(()=>send(a,{...body,owner:b.account}),'ROOM');
 reject(()=>send(a,{action:'check',owner:b.account,requestId:body.requestId}),'ROOM');
 assert.equal(check(b,body).receipt,null);
 const actor=actors.get(a.account);actors.delete(a.account);reject(()=>read(a),'ROOM');actors.set(a.account,actor);
 a.visit('spiritRoom',20);reject(()=>send(a,body),'ROOM');a.visit('7');renew(a);reject(()=>send(a,body),'STALE');
 pause(true);reject(()=>post(a),'PAUSE');pause(false);
 const old=draft(a),id=post(a,{reason:'叶'.repeat(149)+'🌱'});
 reject(()=>send(a,old),'STALE');reject(()=>post(a),'ACTIVE');
 reject(()=>send(b,form(b,'withdraw',{id})),'POST');
 db.prepare('INSERT INTO moderation_accounts VALUES(?,?,?,?,?)').run(a.account,1,read(a).now+60000,0,read(a).now);
 withdraw(a,id);assert.throws(()=>post(a),{code:'MODERATION_MUTED'});
});

test('新旧精灵 · 原单与重发区分，退回、撤回和失格都清空正文',t=>{
 const {a,b,c,d,at,read,draft,send,check,host,post,approve,withdraw,seal,db}=setup(t);
 const reason='小树苗陪我看Ａ班的比赛。';
 const request=draft(a,{reason}),sent=send(a,request),id=sent.receipt.id;
 assert.equal(sent.receipt.state,'pending');assert.equal(sent.replayed,false);
 assert.deepEqual(send(a,request).receipt,sent.receipt);
 reject(()=>send(a,{...request,side:'new'}),'CONFLICT');
 assert.equal(read(a).disqualified,false);assert.ok(!JSON.stringify(read(b)).includes(reason));
 host({action:'reject',id});assert.equal(read(a).entry.reason,null);
 const again=send(a,draft(a,{side:'new',reason:'小树苗 陪我看a班的比赛！'}));
 assert.equal(again.receipt.state,'disqualified');assert.equal(again.spiritTopic.disqualified,true);
 assert.equal(again.spiritTopic.entry.reason,null);reject(()=>post(a),'DISQUALIFIED');
 assert.equal(check(a,request).spiritTopic.disqualified,true);
 const gone=approve(b,{reason});withdraw(b,gone);
 assert.equal(read(b).entry.state,'withdrawn');assert.equal(read(b).entry.reason,null);
 post(b,{reason});assert.equal(read(b).disqualified,true);
 const third=post(c);host({action:'reject',id:third});
 const replacement=approve(c,{side:'new',reason:'新伙伴会在我迷路时指出回家的方向。'});
 const disallowed=approve(d,{reason:'候选稿待主持人核实。'});
 host({action:'disqualify',id:disallowed});
 assert.equal(read(d).disqualified,true);assert.equal(read(d).entry.reason,null);
 assert.deepEqual(read(c).feed,[]);assert.equal(read(d).feed.length,1);
 for(const table of ['spirit_topic_posts','spirit_topic_actions']){
  const all=db.prepare('SELECT * FROM '+table).all();
  assert.ok(!JSON.stringify(all).includes(reason));assert.ok(!JSON.stringify(all).includes('候选稿待主持人核实'));
 }
 at(end);seal([replacement]);
 assert.equal(read(c).stars,500);assert.equal(read(c).coins,0);
 for(const p of [a,b,d])assert.equal(read(p).ready,false);
});

test('新旧精灵 · 只展匿名通过稿，双方屏蔽先过滤再分页，优选先展示',t=>{
 const {a,b,c,d,e,f,read,post,approve,page,host,at,seal,store}=setup(t);
 const pending=post(a),ids=[b,c,d,e,f].map(p=>approve(p));
 assert.equal(read(a).pages,2);assert.equal(read(a).feed.length,4);assert.equal(page(a,start,12).page,2);
 assert.equal(page(a,start,2).feed.length,1);assert.equal(read(b).feed.length,4);
 assert.deepEqual(Object.keys(read(a).feed[0]).sort(),['reason','side','submitted','winner']);
 for(const p of [a,b,c,d,e,f]){
  assert.ok(!JSON.stringify(read(a).feed).includes(p.account));
  assert.ok(!JSON.stringify(read(a).feed).includes(p.profile().name));
 }
 store.blockFriend(a.account,b.account);assert.equal(read(a).pages,1);
 assert.ok(!read(a).feed.some(e=>e.reason===read(b).entry.reason));
 store.blockFriend(c.account,a.account);assert.equal(read(a).feed.length,3);
 assert.equal(read(a).board.old+read(a).board.new,5);
 host({action:'reject',id:pending});at(end);seal(ids.slice(0,3));
 assert.deepEqual(read(a).board,{final:true,at:end,old:2,new:3,winners:3});
 assert.deepEqual(read(a).feed.map(e=>e.winner),[true,false,false]);
 store.unblockFriend(a.account,b.account);store.unblockFriend(c.account,a.account);
 assert.deepEqual(read(a).feed.map(e=>e.winner),[true,true,true,false]);
});

test('新旧精灵 · 本机审阅文件独占，封榜须评完并明确三位不同作者',t=>{
 const {a,b,c,d,e,at,db,filename,tmp,now,read,post,approve,host,seal}=setup(t);
 const file=(...args)=>reviewSpiritFile(filename,args,now);
 const id=post(a,{reason:'在车站第一次遇到它，就用树叶给它搭了小屋。'});
 assert.deepEqual({...file('periods')[0]},{period:start,pending:1,approved:0,sealed:null});
 assert.equal(file('list',String(start))[0].reason,undefined);
 assert.equal(host({action:'list',period:start})[0].reason,read(a).entry.reason);
 const dest=join(tmp,'仅本机审阅.txt');
 assert.throws(()=>file('preview',id,dest+'.html'));
 for(const part of ['dist','Public']){
  mkdirSync(join(tmp,part));assert.throws(()=>file('preview',id,join(tmp,part,'预览.txt')),/站点目录以外/);
 }
 file('preview',id,dest);
 assert.equal(statSync(dest).mode&0o777,0o600);
 const text=readFileSync(dest,'utf8');
 assert.ok(text.includes(read(a).entry.reason)&&!text.includes(a.account));
 assert.throws(()=>file('preview',id,dest),{code:'EEXIST'});
 file('approve',id);reject(()=>file('approve',id),'POST');
 const two=approve(b),three=approve(c),four=approve(d),pending=post(e);
 db.exec('BEGIN');try{reject(()=>host({action:'reject',id:pending}),'REVIEW');}finally{db.exec('ROLLBACK');}
 at(end);reject(()=>seal([id,two,three]),'PENDING');
 file('disqualify',pending);assert.throws(()=>file('preview',pending,join(tmp,'未通过.txt')));
 for(const winners of [[],[id],[id,two,two],[id,two,pending],[id,two,randomUUID()],[id,two,three,four]])
  reject(()=>seal(winners),'WINNERS');
 assert.equal(read(a).board.final,false);assert.equal(read(a).ready,false);
 const done=file('finalize',String(start),id,two,three);
 assert.equal(done.replayed,false);assert.equal(seal([three,id,two]).replayed,true);
 reject(()=>seal([id,two,four]),'SEALED');reject(()=>host({action:'disqualify',id:four}),'SEALED');
 assert.equal(read(e).ready,false);assert.equal(read(d).coins,300);assert.equal(read(d).stars,0);
});

test('新旧精灵 · 封榜后可撤文，话题星星和参与奖互斥，核单不改动其他库存',t=>{
 const {a,b,c,d,e,at,db,read,send,form,approve,withdraw,seal,check,pause}=setup(t);
 const profile=a.profile();
 profile.inventory.items.push(['星星','12102',3,40],['黄星星','yellowStar',3,9]);
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a.account);
 const initial=a.profile(),ids=[a,b,c,d].map(p=>approve(p));
 const outdated=form(a,'claim');at(end);seal(ids.slice(0,3));
 reject(()=>send(a,outdated),'STALE');
 const before=read(d).board;withdraw(a,ids[0]);withdraw(d,ids[3]);
 assert.deepEqual(read(d).board,before);assert.equal(read(e).feed.length,2);
 assert.equal(read(a).entry.reason,null);assert.equal(read(a).winner,true);
 for(const p of [a,b,c]){
  const req=form(p,'claim'),paid=send(p,req);
  assert.equal(paid.profile,undefined);assert.equal(paid.spiritTopic.balance,500);
  assert.deepEqual([paid.receipt.stars,paid.receipt.coins,paid.receipt.starsBefore,paid.receipt.starsAfter],[500,0,0,500]);
  assert.equal(p.profile().coins,3000);assert.equal(read(p).ready,false);
  assert.deepEqual(check(p,req).receipt,paid.receipt);
  assert.deepEqual(send(p,req).receipt,paid.receipt);assert.equal(send(p,req).replayed,true);
  reject(()=>send(p,form(p,'claim')),'CLAIMED');
 }
 assert.deepEqual(a.profile(),initial);
 const req=form(d,'claim'),gift=send(d,req);
 assert.deepEqual([gift.receipt.coins,gift.receipt.stars,gift.profile.coins,gift.spiritTopic.balance],[300,0,3300,0]);
 pause(true);assert.equal(send(d,req).profile.coins,3300);assert.equal(check(d,req).profile.coins,3300);
 pause(false);reject(()=>send(e,form(e,'claim')),'EMPTY');
 assert.equal(db.prepare('SELECT count(*) n FROM sports_wings').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM spirit_topic_awards WHERE receipt IS NOT NULL').get().n,4);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('新旧精灵 · 盒币容量与交易回滚，换站重读只找本人原单',t=>{
 const {a,b,c,d,db,at,read,form,send,check,approve,seal}=setup(t);
 const ids=[a,b,c,d].map(p=>approve(p));at(end);seal(ids.slice(0,3));
 const coins=n=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(n,d.account);
 const order=form(d,'claim');
 coins(999999701);reject(()=>send(d,order),'LIMIT');
 assert.equal(read(d).ready,true);assert.equal(check(d,order).receipt,null);
 coins(999999700);
 db.exec(`CREATE TRIGGER stop_claim BEFORE INSERT ON spirit_topic_actions
    WHEN json_extract(NEW.receipt,'$.action')='claim' BEGIN SELECT RAISE(ABORT,'force rollback'); END;`);
 assert.throws(()=>send(d,order),/force rollback/);
 assert.equal(d.profile().coins,999999700);assert.equal(check(d,order).receipt,null);
 assert.equal(read(d).ready,true);
 db.exec('DROP TRIGGER stop_claim');
 const paid=send(d,order);assert.equal(paid.profile.coins,1e9);
 d.visit('7',20);coins(3800);
 reject(()=>send(d,order),'ROOM');assert.equal(check(a,order).receipt,null);
 const recovered=check(d,order);
 assert.deepEqual(recovered.receipt,paid.receipt);
 assert.equal(recovered.profile.coins,3800);assert.equal(recovered.profile.server,20);
 assert.equal(recovered.receipt.server,1);assert.equal(recovered.spiritTopic.server,20);
 reject(()=>send(d,form(d,'claim')),'CLAIMED');
});

test('新旧精灵 · 跨年选择原期补领，重新打开合成库仍能找回两笔独立回单',t=>{
 const {a,at,approve,seal,form,send,read,page,now,actors,filename,check}=setup(t);
 const id=approve(a);at(end);seal([id]);
 at(next);const id2=approve(a);
 at(next+7*86400000);seal([id2],next);
 const one=form(a,'claim');send(a,one);
 assert.equal(page(a).balance,500);assert.equal(page(a).ready,true);
 const two=form(a,'claim',{},page(a)),result=send(a,two);
 assert.equal(result.spiritTopic.period,start);assert.equal(result.spiritTopic.current,next);
 assert.equal(result.spiritTopic.balance,1000);assert.equal(read(a).balance,1000);
 assert.equal(result.receipt.starsBefore,500);assert.equal(result.receipt.starsAfter,1000);
 assert.equal(check(a,one).receipt.starsAfter,500);assert.equal(check(a,two).spiritTopic.period,start);
 assert.deepEqual(read(a).periods,[{period:start,ready:false,claimed:true}]);
 const reopened=createStore({filename,now,getLiveActor:(account,{sessionId})=>{
  const live=actors.get(account);return live?.sessionId===sessionId?live:null;
 }});
 try{
  const response=reopened.spiritTopicAction(a.account,two,a.context);
  assert.equal(response.replayed,true);assert.deepEqual(response.receipt,result.receipt);
  assert.equal(response.spiritTopic.balance,1000);
 }finally{reopened.close();}
});

test('新旧精灵 · 本机接口验证，重复投递与领取各落一次，主持人动作不能由玩家发起',async t=>{
 const x=setup(t),{a,b,c,d,at,draft,approve,seal,renew,form,host,read,db}=x;
 const notifications=[],api=await activityApi(t,x,{onProfile:p=>notifications.push(p.account)});
 const path='tuitui/spirits',act=(p,body)=>api(p,path+'/action',body),req=draft(a);
 assert.equal((await api(null,path)).status,401);assert.equal((await act(null,req)).status,401);
 assert.equal((await api(a,path+'?period='+start)).status,400);
 assert.equal((await api(a,path+'/action',req,'https://example.invalid')).status,403);
 assert.equal((await api(a,path)).spiritTopic.ticket,req.ticket);
 for(const invalid of [{action:'approve',id:randomUUID()},{action:'finalize',period:start,winners:[]},
   {action:'read',period:start,page:0},{action:'check',owner:a.account,requestId:randomUUID(),side:'old'},
   {...req,claimed:true},{...req,stars:500}])
  assert.equal((await act(a,invalid)).status,400);
 const posted=await Promise.all([act(a,req),act(a,req)]);
 assert.deepEqual(posted.map(r=>r.replayed).sort(),[false,true]);
 assert.deepEqual(posted[0].receipt,posted[1].receipt);
 const id=posted[0].receipt.id;
 host({action:'approve',id});
 const winners=[id,approve(b),approve(c)];approve(d);at(end);seal(winners);
 renew(a);renew(d);
 for(const p of [a,d]){
  const claim=form(p,'claim'),paid=await Promise.all([act(p,claim),act(p,claim)]);
  assert.deepEqual(paid.map(r=>r.replayed).sort(),[false,true]);
  const lookup=await act(p,{action:'check',owner:p.account,requestId:claim.requestId});
  assert.deepEqual(lookup.receipt,paid[0].receipt);
  assert.equal((await act(p,form(p,'claim'))).status,409);
 }
 assert.equal(read(a).balance,500);assert.equal(d.profile().coins,3300);
 assert.deepEqual(notifications,[d.account]);
 assert.equal(db.prepare('SELECT count(*) n FROM spirit_topic_posts').get().n,4);
});
