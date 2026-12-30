import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {createStore} from '../server/store.mjs';
import {createKuntaClubStore} from '../server/kunta-club-store.mjs';
import {combatFixture} from './team-combat-fixture.mjs';

const day=86400000,itemId='60040002',tonic=['小瓶药水',itemId,3];
const denied=(fn,code)=>assert.throws(fn,{code});
const quote=c=>({action:'exchangeTonic',teamId:c.teamId,itemId,price:1,confirmed:true,ticket:c.ticket,requestId:randomUUID()});
const points=g=>[g.total,g.spent,g.balance,g.daily];

function world(t){
  let time=Date.parse('2013-01-30T12:00:00+08:00'),serial=7512406,paused=false;
  const live=new Map(),now=()=>time;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),isDeploymentDraining:()=>paused,
    getPresence:a=>({authenticated:live.has(a),online:live.has(a)}),
    getLiveActor(a,ctx){
      const row=live.get(a);
      return row&&(!ctx||ctx.sessionId===row.sessionId)?row:null;
    }});
  t.after(()=>store.close());
  function player(name,team){
    const {account:a}=store.createUser({name,passwordHash:'scrypt$test-only-hall-tonic'});
    const ctx=store.createSession(a);
    function visit(scene,server=1,owner='',teamId=null){
      store.savePosition(a,{scene,server,visitOwner:owner,visitTeamId:teamId});
      live.set(a,{scene,server,owner,teamId,sessionId:ctx.sessionId,moving:false,pose:null});
    }
    const read=()=>store.getKuntaClub(a,ctx),credit=()=>read().club.contribution;
    const send=body=>store.kuntaClubAction(a,body,ctx);
    visit('9');
    const token={action:'join',requestId:randomUUID(),ticket:read().club.ticket};
    assert.equal(send(token).club.contribution,null);
    visit('midao');
    store.yinweiMissionAction(a,{action:'guard',missionId:1});
    const me=()=>store.getKunta(a).kunta;
    const act=(action,extra={})=>store.kuntaAction(a,{action,expectedRevision:me()?.revision||0,requestId:randomUUID(),...extra},ctx);
    act('enroll');
    const id=store.teamAction(a,{action:'create',name:team,announcement:'共同训练'}).team.id;
    const home=()=>visit('tang',1,a,id);home();
    const combat=()=>store.getTeamCombat(a,ctx).combat;
    function body(action,extra={}){
      const c=combat();
      return {action,teamId:id,version:c.rules.version,requestId:randomUUID(),expectedRevision:c.revision,...extra};
    }
    const run=cmd=>store.teamCombatAction(a,cmd,ctx);
    const war=(action,extra)=>run(body(action,extra));
    const growth=()=>store.getTeamGrowth(a).growth;
    function donate(amount){
      const g=growth();
      return store.teamGrowthAction(a,{action:'donate',amount,teamId:id,version:g.rules.version,
        expectedRevision:g.revision,requestId:randomUUID()});
    }
    return {a,ctx,visit,home,read,credit,send,token,me,act,id,combat,body,run,war,growth,donate};
  }
  const left=player('小北','雪松堂'),right=player('小南','红梅堂');
  time+=day;
  function register(host=left,guest=right){
    const {warId}=host.war('declare',{rivalTeamId:guest.id}).operation.effect;
    guest.war('accept',{warId});
    for(const p of [host,guest])p.war('join',{warId});
    return warId;
  }
  return {left,right,store,live,now,register,advance:ms=>time+=ms,pause:k=>paused=k};
}

test('堂战贡献 · 两堂领令牌、登记、报名，实战双方各得一分，换药后由本人到道场使用',t=>{
  const {left:l,right:r,store,now,register}=world(t);
  const warId=register();
  for(const p of [l,r]){
    assert.equal(p.combat().war.myContribution,null);
    assert.deepEqual(points(p.credit()),[0,0,0,0]);
  }
  const cmd=l.body('settle',{warId}),won=l.run(cmd);
  assert.ok(won.combat.war.report.events.length>0);
  const mark={warId,at:now(),day:'2013-01-31',points:1};
  for(const p of [l,r]){
    assert.deepEqual(p.combat().war.myContribution,mark);
    const c=p.credit();
    assert.deepEqual(c.war,mark);assert.deepEqual(points(c),[1,0,1,1]);
    assert.deepEqual([c.teamId,c.daily,c.limit,c.itemId,c.name,c.price,c.energy,c.stock,c.full,c.latest],
      [p.id,1,10,itemId,'小瓶药水',1,3,0,false,null]);
    assert.equal(p.growth().contribution,1);
  }
  assert.equal(l.run(cmd).replayed,true);
  assert.deepEqual(store.sweepTeamCombat().settledWarIds,[]);
  const before=l.read().profile,order=quote(l.credit());
  const {profile,club,receipt,replayed}=l.send(order);
  assert.equal(replayed,false);
  assert.deepEqual(receipt,{action:'exchangeTonic',requestId:order.requestId,teamId:l.id,price:1,itemId,
    ticket:order.ticket,changed:true,server:1,scene:'tang',at:now(),before:1,after:0,stockBefore:0,stockAfter:1});
  before.inventory.items.push(tonic);before.revision++;
  assert.deepEqual(profile,before);
  assert.notEqual(club.contribution.ticket,order.ticket);
  assert.deepEqual(club.contribution.latest,receipt);
  assert.deepEqual(points(l.credit()),[1,1,0,1]);
  assert.equal(l.growth().contribution,1);assert.equal(l.growth().gold,0);
  assert.deepEqual(points(r.credit()),[1,0,1,1]);
  denied(()=>l.send(quote(l.credit())),'CLUB_POINTS');
  l.visit('meditationRoom',1,l.a);
  denied(()=>l.act('useTonic',{itemId}),'KUNTA_ENERGY_FULL');
  assert.equal(l.credit().stock,1);
  const battle=l.act('startPractice').kunta.practice;
  store.kuntaAction(l.a,{action:'abandon',battleId:battle.id,requestId:randomUUID()},l.ctx);
  const energy=l.me().dojo.energy;
  const drink={requestId:randomUUID(),expectedRevision:l.me().revision,itemId};
  const used=l.act('useTonic',drink);
  assert.equal(used.trainingReceipt.energyAdded,3);
  assert.equal(used.kunta.dojo.energy,energy+3);
  assert.equal(l.act('useTonic',drink).replayed,true);
  assert.equal(l.credit().stock,0);
  l.visit('square',2);
  const check=l.send({...order,check:true});
  assert.ok(check.replayed);assert.deepEqual(check.receipt,receipt);
  assert.equal(check.club.contribution.stock,0);
  assert.deepEqual(l.send(order),check);
  assert.ok(!check.profile.inventory.items.some(row=>row[1]===itemId));
});

test('堂战贡献 · 同日攻守两次，捐赠、在线与实战共享日限，兑换不退日额，跨日按结算日入账',t=>{
  const {left:l,right:r,store,now,register,advance}=world(t);
  l.donate(3000);
  function halfHours(n){
    store.recordTeamOnlinePresence(l.a);
    for(let i=0;i<120*n;i++){advance(15000);store.recordTeamOnlinePresence(l.a);}
  }
  halfHours(6);
  assert.equal(l.growth().onlineContribution.pointsAdded,6);
  assert.deepEqual(points(l.credit()),[9,0,9,9]);
  const first=register();
  const settled=l.body('settle',{warId:first});
  l.run(settled);
  assert.deepEqual(points(l.credit()),[10,0,10,10]);
  assert.equal(l.credit().war.points,1);
  l.send(quote(l.credit()));
  halfHours(1);
  assert.deepEqual(points(l.credit()),[10,1,9,10]);
  assert.equal(l.growth().onlineContribution.pointsAdded,6);
  const second=register(r,l);
  r.war('settle',{warId:second});
  assert.deepEqual(l.combat().war.myContribution,{warId:second,day:'2013-01-31',at:now(),points:0});
  assert.deepEqual(l.credit().war,l.combat().war.myContribution);
  assert.equal(r.combat().war.myContribution.points,1);
  assert.deepEqual(points(r.credit()),[2,0,2,2]);
  assert.equal(l.run(settled).operation.effect.warId,first);
  assert.deepEqual(points(l.credit()),[10,1,9,10]);
  assert.equal(l.growth().gold+r.growth().gold,30);
  assert.equal(l.growth().contribution,10);
  assert.equal(r.donate(1000).operation.effect.contribution,1);
  const old=quote(l.credit());
  advance(Date.parse('2013-02-01T23:59:00+08:00')-now());
  denied(()=>l.send(old),'CLUB_STALE');
  assert.deepEqual(points(l.credit()),[10,1,9,0]);
  const third=register();
  advance(1200000-1);
  assert.deepEqual(store.sweepTeamCombat().settledWarIds,[]);
  advance(1);
  assert.deepEqual(store.sweepTeamCombat().settledWarIds,[third]);
  assert.deepEqual(store.sweepTeamCombat().settledWarIds,[]);
  assert.deepEqual(l.credit().war,{warId:third,day:'2013-02-02',at:now(),points:1});
  assert.deepEqual(points(l.credit()),[11,1,10,1]);
  assert.deepEqual(points(r.credit()),[4,0,4,1]);
});

test('昆塔手册 · 只读核单不成交，兑换需本人和明确确认，入会与换药请求号不混用',t=>{
  const {left:l,right:r,live,pause,store}=world(t);
  l.donate(2000);
  const order=quote(l.credit()),initial=l.read();
  denied(()=>l.send({...order,check:true}),'CLUB_MISSING');
  for(const patch of [{confirmed:false},{check:false},{check:1},{price:0},{price:'1'},{itemId:60040002},
    {itemId:'60040000'},{teamId:String(l.id)},{requestId:'short'},{quantity:1},{balance:10},{action:'checkTonic'}])
    denied(()=>l.send({...order,...patch}),'CLUB_INPUT');
  const {confirmed,...noConfirm}=order;
  denied(()=>l.send(noConfirm),'CLUB_INPUT');
  denied(()=>l.send({...order,requestId:l.token.requestId}),'CLUB_CONFLICT');
  denied(()=>r.send(order),'CLUB_TEAM');
  denied(()=>r.send({...order,teamId:r.id}),'CLUB_STALE');
  denied(()=>r.send({...order,check:true}),'CLUB_MISSING');
  const actor=live.get(l.a);
  for(const patch of [{sessionId:'old'},{server:2},{scene:'square'},{owner:r.a},{teamId:r.id}]){
    live.set(l.a,{...actor,...patch});denied(()=>l.send(order),'CLUB_SCOPE');
  }
  live.set(l.a,actor);pause(true);denied(()=>l.send(order),'CLUB_PAUSE');pause(false);
  assert.deepEqual(l.read(),initial);
  l.visit('square',2);denied(()=>l.send(order),'CLUB_STALE');
  l.home();Object.assign(l.ctx,store.createSession(l.a));l.home();
  denied(()=>l.send(order),'CLUB_STALE');
  const current=quote(l.credit());
  l.donate(1000);denied(()=>l.send(current),'CLUB_STALE');
  const purchase=quote(l.credit()),first=l.send(purchase);
  assert.deepEqual(points(l.credit()),[3,1,2,3]);
  denied(()=>l.send({...purchase,requestId:randomUUID()}),'CLUB_STALE');
  denied(()=>l.send({...purchase,ticket:l.credit().ticket}),'CLUB_CONFLICT');
  denied(()=>l.send({...purchase,teamId:r.id,check:true}),'CLUB_CONFLICT');
  const second=l.send(quote(l.credit()));
  l.visit('9');denied(()=>l.send({...l.token,requestId:purchase.requestId}),'CLUB_CONFLICT');
  pause(true);
  for(const ask of [purchase,{...purchase,check:true}]){
    const replay=l.send(ask);
    assert.ok(replay.replayed);
    assert.deepEqual(replay.receipt,first.receipt);
    assert.deepEqual(replay.club.contribution.latest,second.receipt);
    assert.deepEqual(points(replay.club.contribution),[3,2,1,3]);
    assert.equal(replay.club.contribution.stock,2);
  }
  assert.equal(l.growth().members.find(x=>x.account===l.a).contribution,3);
});

// Use the existing in-memory hall fixture for membership churn, old bag
// rows, and deliberate transaction failures. No test writes a save file.
function isolated(t){
  const x=combatFixture(t),a=x.user(),b=x.user('2222222'),c=x.user('3333333'),d=x.user('4444444');
  for(const p of [a,b,c,d])x.enroll(p);
  const one=x.create(a),two=x.create(b,'山间堂');x.advance(day);
  for(const p of [c,d])x.join(p,one,a);
  for(const p of [a,b,c,d])x.residence(p,p===b?two:one);
  const hall=p=>x.store.getTeamGrowth(p).growth;
  const war=p=>x.combat.getTeamCombat(p).combat.war;
  const declare=()=>x.fight(a,'declare',{rivalTeamId:two}).operation.effect.warId;
  function start(...players){
    const warId=declare();
    x.fight(b,'accept',{warId});
    for(const p of players)x.fight(p,'join',{warId});
    return warId;
  }
  const settle=warId=>x.fight(a,'settle',{warId});
  function manual(){
    const service=createKuntaClubStore({db:x.db,one:x.one,run:x.run,transaction:x.transaction,now:x.now,
      requireProfile:x.profile,getGuard:p=>x.kunta.getPublicKunta(p),isListed:()=>false,hatReserved:()=>false,
      getLiveActor(p){
        const {server,scene,visitOwner:owner,visitTeamId:teamId}=x.profile(p);
        return {server,scene,owner,teamId};
      },
      persist(p){p.revision++;x.update(p.account,p);}});
    const ctx={sessionId:'manual'};
    const read=p=>service.getKuntaClub(p,ctx).club;
    const credit=p=>read(p).contribution;
    const send=(p,body)=>service.kuntaClubAction(p,body,ctx);
    function join(p){
      x.update(p,{scene:'9',visitOwner:'',visitTeamId:null});
      send(p,{action:'join',ticket:read(p).ticket,requestId:randomUUID()});
      x.residence(p,p===b?two:one);
    }
    return {credit,send,join};
  }
  return {x,a,b,c,d,one,two,hall,war,declare,start,settle,manual};
}

test('堂战贡献 · 战报中的出手者和受击者入账，后备与堂主不代领，保留官职和共同堂金',t=>{
  const {x,a,b,c,d,war,hall,start,settle}=isolated(t);
  x.act(a,'setRank',{target:c,rank:'elder'});
  x.act(a,'donate',{amount:300});x.act(b,'donate',{amount:700});
  const id=start(c,d,a,b);
  const {combat}=settle(id);
  const {events,fighters}=combat.war.report;
  assert.equal(fighters[0].length,3);
  const fought=new Set(events.filter(e=>e.damage>0).flatMap(e=>[e.account,e.target]));
  assert.ok(fought.has(b)&&fought.has(c)&&!fought.has(a));
  for(const p of [a,b,c,d]){
    assert.equal(hall(p).contribution,Number(fought.has(p)));
    assert.equal(war(p).myContribution?.points??null,fought.has(p)?1:null);
  }
  assert.equal(hall(c).rank,'elder');
  assert.equal(hall(a).gold+hall(b).gold,10);
  assert.equal(hall(a).members.find(row=>row.account===c).contribution,1);
  const count=()=>x.one('SELECT count(*) n FROM team_combat_contributions WHERE war_id=?',id).n;
  assert.equal(count(),fought.size);
  x.rebuildCombat();
  assert.equal(war(c).myContribution.warId,id);
  assert.equal(count(),fought.size);
});

test('堂战贡献 · 战书过期、撤报名、空阵、同毫秒重入及未结算即散堂均无分',t=>{
  const {x,a,b,c,one,war,hall,start,settle,declare,manual}=isolated(t);
  declare();x.advance(14400000);
  assert.equal(war(a).status,'expired');
  assert.equal(war(b).myContribution,null);
  const first=start(a,b);
  x.fight(b,'out',{warId:first,target:b});
  assert.equal(settle(first).combat.war.report.reason,'empty-roster');
  assert.equal(war(a).myContribution,null);
  x.advance(day);
  x.store.teamAction(c,{action:'leave'});x.join(c,one,a);x.residence(c,one);
  const {credit,join}=manual();join(c);
  const second=start(c,b),prior=credit(c);
  x.store.teamAction(c,{action:'leave'});x.join(c,one,a);x.residence(c,one);
  assert.notEqual(credit(c).ticket,prior.ticket);
  assert.deepEqual({...credit(c),ticket:prior.ticket},prior);
  assert.equal(settle(second).combat.war.report.reason,'empty-roster');
  assert.equal(war(c).myContribution,null);assert.equal(hall(c).contribution,0);
  x.advance(day);start(a,b);
  x.store.teamAction(b,{action:'buyDisbandToken'});x.store.teamAction(b,{action:'disband',confirmed:true});
  assert.equal(war(a).status,'expired');
  assert.equal(hall(a).contribution,0);
  assert.equal(x.one('SELECT count(*) n FROM team_combat_contributions').n,0);
});

test('堂战贡献 · 结算中第二人写入失败时双方、战报、锁与堂金一并回滚',t=>{
  const {x,a,b,start,settle,hall,war}=isolated(t);
  x.act(a,'donate',{amount:100});x.act(b,'donate',{amount:100});
  const id=start(a,b);
  x.db.exec(`CREATE TRIGGER fail_credit BEFORE INSERT ON team_combat_contributions
    WHEN NEW.account='2222222' BEGIN SELECT RAISE(ABORT,'credit failed'); END;`);
  assert.throws(()=>settle(id),/credit failed/);
  assert.equal(war(a).status,'registration');assert.equal(war(a).report,null);
  for(const p of [a,b]){
    assert.ok(x.combat.isTeamCombatBusy(p));
    assert.deepEqual([hall(p).gold,hall(p).contribution,hall(p).dailyContribution],[1,0,0]);
  }
  assert.equal(x.one('SELECT count(*) n FROM team_combat_war_settlements').n,0);
  assert.equal(x.one('SELECT count(*) n FROM team_combat_contributions').n,0);
  x.db.exec('DROP TRIGGER fail_credit');
  settle(id);
  for(const p of [a,b])assert.equal(war(p).myContribution.points,1);
  assert.equal(hall(a).gold+hall(b).gold,2);
});

test('昆塔手册 · 离堂后仍可只核原单，同毫秒重收无旧余额和战报，账号日限不重置',t=>{
  const {x,a,b,c,one,war,start,settle,manual}=isolated(t);
  const {join,credit,send}=manual();join(c);
  const joinedAt=()=>x.one('SELECT joined_at FROM team_members WHERE account=?',c).joined_at;
  const joined=joinedAt();
  x.act(c,'donate',{amount:1000});
  settle(start(c,b));
  const order=quote(credit(c)),issued=send(c,order);
  const stale=quote(credit(c));
  assert.deepEqual(points(credit(c)),[2,1,1,2]);
  x.store.teamAction(c,{action:'leave'});
  assert.equal(credit(c),null);
  denied(()=>send(c,stale),'CLUB_TEAM');
  const prior=send(c,{...order,check:true});
  assert.ok(prior.replayed);
  assert.deepEqual(prior.receipt,issued.receipt);
  assert.equal(prior.club.contribution,null);
  x.join(c,one,a);x.residence(c,one);
  assert.equal(joinedAt(),joined);
  assert.equal(war(c).myContribution,null);
  assert.deepEqual(points(credit(c)),[0,0,0,2]);
  assert.equal(credit(c).war,null);assert.equal(credit(c).latest,null);
  x.act(c,'donate',{amount:10000});
  assert.deepEqual(points(credit(c)),[8,0,8,10]);
  denied(()=>send(c,stale),'CLUB_STALE');
  assert.ok(send(c,order).replayed);
  assert.equal(credit(c).stock,1);
  const next=send(c,quote(credit(c)));
  assert.deepEqual(points(next.club.contribution),[8,1,7,10]);
  assert.equal(next.club.contribution.stock,2);
  const reopened=manual();
  assert.deepEqual(reopened.credit(c),next.club.contribution);
  assert.equal(reopened.send(c,{...order,check:true}).club.contribution.latest.requestId,next.receipt.requestId);
});

test('昆塔手册 · 旧捐赠和令牌可兑换，库存变化、满包、落单失败均不扣分，重开只读不写库',t=>{
  const {x,a,manual,hall}=isolated(t);
  const {credit,send}=manual(),items=rows=>x.update(a,{inventory:{...x.profile(a).inventory,items:rows}});
  const bag=[['昆塔会令牌',12067],['数字旧行',60040002,3]];
  items(bag);x.act(a,'donate',{amount:2000});
  assert.equal(credit(a).stock,0);
  const initial=quote(credit(a));
  items([...bag,['别的道具','12001',3]]);
  denied(()=>send(a,initial),'CLUB_STALE');
  items([...bag,...Array(9998).fill(['保留','keep',3])]);
  assert.equal(credit(a).full,true);
  denied(()=>send(a,quote(credit(a))),'CLUB_FULL');
  assert.equal(credit(a).balance,2);
  items(bag);
  const cmd=quote(credit(a)),before=x.profile(a);
  x.db.exec("CREATE TRIGGER fail_tonic BEFORE INSERT ON kunta_club_tonics BEGIN SELECT RAISE(ABORT,'tonic failed'); END");
  assert.throws(()=>send(a,cmd),/tonic failed/);
  assert.deepEqual(x.profile(a),before);
  assert.deepEqual(points(credit(a)),[2,0,2,2]);
  denied(()=>send(a,{...cmd,check:true}),'CLUB_MISSING');
  x.db.exec('DROP TRIGGER fail_tonic');
  const ok=send(a,cmd),reopen=manual();
  assert.equal(ok.club.contribution.stock,1);
  assert.deepEqual(x.profile(a).inventory.items,[...bag,tonic]);
  assert.equal(hall(a).contribution,2);
  const count=()=>x.one('SELECT total_changes() n').n,n=count();
  assert.deepEqual(reopen.credit(a),ok.club.contribution);
  assert.deepEqual(reopen.send(a,{...cmd,check:true}).receipt,ok.receipt);
  assert.deepEqual(reopen.send(a,cmd),{...ok,replayed:true});
  denied(()=>send(a,{...quote(credit(a)),check:true}),'CLUB_MISSING');
  assert.equal(count(),n);
});

test('昆塔手册 · 内存请求并发、丢单只查与跨站，首次入包才通知，读取请求期间换号不写',async t=>{
  const {left:l,right:r,store,now}=world(t);
  const notifications=[];
  const api=createApi({store,now,rateLimits:false,onProfile:p=>notifications.push(p.account)});
  async function request(p,body,during){
    const data=Buffer.from(JSON.stringify(body??{})),host='local.invalid';
    async function* parts(){yield data.subarray(0,2);during?.();yield data.subarray(2);}
    const req=Object.assign(Readable.from(parts()),{method:body?'POST':'GET',
      url:'/api/kunta-club'+(body?'/action':''),socket:{remoteAddress:'127.0.0.1'},
      headers:{host,origin:'http://'+host,cookie:'box_session='+p.ctx.token,
        'content-type':'application/json','content-length':String(data.length)}});
    let status,result;
    await api(req,{writeHead(code){status=code;},end(value){result=JSON.parse(value);this.writableEnded=true;}});
    return {status,...result};
  }
  l.donate(3000);
  const initial=await request(l),cmd=quote(initial.club.contribution);
  assert.equal(initial.status,200);
  assert.equal((await request(l,{...cmd,check:true})).code,'CLUB_MISSING');
  assert.deepEqual(notifications,[]);
  const pair=await Promise.all([request(l,cmd),request(l,cmd)]);
  assert.deepEqual(pair.map(x=>x.status),[200,200]);
  assert.deepEqual(pair.map(x=>x.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.equal(pair[0].receipt.changed,true);
  assert.deepEqual(notifications,[l.a]);
  assert.equal((await request(r,{...cmd,check:true})).code,'CLUB_MISSING');
  const s=quote(l.credit());
  const competing=await Promise.all([request(l,s),request(l,{...s,requestId:randomUUID()})]);
  assert.deepEqual(competing.map(x=>x.status).sort(),[200,409]);
  assert.equal(competing.find(x=>x.status===409).code,'CLUB_STALE');
  const stale=quote(l.credit());
  const changed=await request(l,stale,()=>{Object.assign(l.ctx,store.createSession(l.a));l.visit('square',2);});
  assert.ok([401,409].includes(changed.status));
  const old=await request(l,{...cmd,check:true});
  assert.equal(old.status,200);assert.ok(old.replayed);
  assert.deepEqual(old.receipt,pair[0].receipt);
  assert.equal(old.club.server,2);
  assert.equal(old.club.contribution.stock,2);
  assert.deepEqual(points(l.credit()),[3,2,1,3]);
  assert.deepEqual(notifications,[l.a,l.a]);
});

test('堂战贡献 · 旧版已完结战报即使写有交手记录也不追补，原胜场和个人捐赠不变',t=>{
  const {x,a,b,one,two,hall,war,manual}=isolated(t);
  const {join,credit}=manual();join(a);
  x.act(a,'donate',{amount:1000});
  const id=randomUUID(),at=x.now(),receiptId='team-war:'+id;
  const outcome={winner:one,reason:'knockout',gold:0,receiptId};
  const data={endedAt:at,outcome,report:{events:[{type:'attack',account:a,target:b,damage:10}]}};
  x.run('INSERT INTO team_combat_wars VALUES(?,?,?,?,?,?,?)',id,one,two,'completed',JSON.stringify(data),at,at);
  x.run('INSERT INTO team_combat_war_settlements VALUES(?,?,?,?,?)',id,receiptId,'old',JSON.stringify(outcome),at);
  const {version,revision,horns,hornAt,day,declared,losses,truceUntil}=x.combat.getTeamCombat(a).combat;
  x.run('INSERT INTO team_combat_halls VALUES(?,?,?)',one,
    JSON.stringify({version,revision,horns,hornAt,day,declared,losses,truceUntil,lastWarId:id}),at);
  x.rebuildCombat();
  assert.equal(war(a).id,id);assert.equal(war(a).myContribution,null);
  assert.equal(credit(a).war,null);
  assert.deepEqual(points(credit(a)),[1,0,1,1]);
  assert.equal(hall(b).contribution,0);
  assert.equal(x.combat.teamBattleRecord(one).wins,1);
  assert.deepEqual(x.combat.sweepTeamCombat().settledWarIds,[]);
  assert.equal(x.one('SELECT count(*) n FROM team_combat_contributions').n,0);
});
