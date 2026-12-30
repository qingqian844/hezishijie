import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {createApi} from '../server/api.mjs';
import {createStore} from '../server/store.mjs';
import {createKuntaClubStore} from '../server/kunta-club-store.mjs';
import {combatFixture} from './team-combat-fixture.mjs';

import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {legacyClubScarf} from '../server/club-scarves.mjs';
import {publicOutfit} from '../server/transport-rules.mjs';

const names=['黄色头巾','绿色头巾','蓝色头巾','紫色头巾','橙色头巾','红色头巾','黑色头巾'];
const ids=['10199','10200','10201','10202','10203','10204','10205'];
const select=(s,i=0)=>({action:'claimScarf',confirmed:true,itemId:ids[i],teamId:s.teamId,ticket:s.ticket,requestId:randomUUID()});
const potion=c=>({action:'exchangeTonic',confirmed:true,teamId:c.teamId,itemId:'60040002',price:1,ticket:c.ticket,requestId:randomUUID()});
const denied=(fn,code)=>assert.throws(fn,{code});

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
  function player(name){
    const {account:a}=store.createUser({name,passwordHash:'scrypt$test-only-club-scarf'});
    const ctx=store.createSession(a);
    function visit(scene,server=1,owner='',teamId=null){
      store.savePosition(a,{scene,server,visitOwner:owner,visitTeamId:teamId});
      live.set(a,{scene,server,owner,teamId,sessionId:ctx.sessionId,moving:false,pose:null});
    }
    const read=()=>store.getKuntaClub(a,ctx),menu=()=>read().club.scarves;
    const send=body=>store.kuntaClubAction(a,body,ctx);
    function join(){
      visit('9');
      return send({action:'join',requestId:randomUUID(),ticket:read().club.ticket});
    }
    const team=(action,fields)=>store.teamAction(a,{action,...fields});
    function found(name){
      const id=team('create',{name,announcement:'一起练功'}).team.id;
      visit('tang',1,a,id);return id;
    }
    const growth=()=>store.getTeamGrowth(a).growth;
    function donate(amount){
      const g=growth();
      store.teamGrowthAction(a,{action:'donate',teamId:g.teamId,version:g.rules.version,
        expectedRevision:g.revision,requestId:randomUUID(),amount});
    }
    const wear=hat=>store.updateProfile(a,{outfit:{hat}});
    visit('9');
    return {a,ctx,visit,read,menu,send,join,team,found,growth,donate,wear};
  }
  return {store,player,live,now,advance:ms=>time+=ms,pause:b=>paused=b};
}

test('堂员头巾 · 已有堂籍和贡献须另领令牌，白巾保留，确认后再自行佩戴，不代登记',t=>{
  const {player,now,store}=world(t),p=player('小松');
  const id=p.found('山松堂');p.donate(1000);
  denied(p.read,'CLUB_PASS');p.visit('9');
  assert.equal(p.menu(),null);
  denied(()=>p.send(select({teamId:id,ticket:'a'.repeat(32)})),'CLUB_PASS');
  const joined=p.join(),s=p.menu();
  assert.ok(joined.club.scarf&&joined.club.member);
  assert.equal(joined.club.guard,null);
  assert.equal(s.total,1);assert.equal(s.teamId,id);
  assert.notEqual(s.ticket,joined.club.ticket);
  assert.notEqual(s.ticket,joined.club.contribution.ticket);
  assert.deepEqual(s.rows.map(r=>r.itemId),ids);assert.deepEqual(s.rows.map(r=>r.name),names);
  assert.deepEqual(s.rows.map(r=>r.required),[1,2,3,4,5,6,7]);
  assert.deepEqual(s.rows.map(r=>r.canClaim),[true,false,false,false,false,false,false]);
  assert.deepEqual(s.rows.map(r=>r.eligible),s.rows.map(r=>r.canClaim));
  denied(()=>p.wear(ids[0]),'ITEM_NOT_OWNED');
  const before=p.wear('scarfw'),cmd=select(s);
  assert.deepEqual(p.menu(),s);assert.deepEqual(store.getProfile(p.a),before);
  const {profile,club,receipt,replayed}=p.send(cmd);
  assert.equal(replayed,false);
  assert.deepEqual(receipt,{action:'claimScarf',itemId:ids[0],teamId:id,name:names[0],required:1,total:1,
    ticket:s.ticket,requestId:cmd.requestId,changed:true,server:1,scene:'9',at:now(),before:1,after:2});
  before.inventory.caps.push([ids[0],names[0],0,'Infinity','club-v1']);before.revision++;
  assert.deepEqual(profile,before);assert.equal(profile.outfit.hat,'scarfw');
  assert.equal(fleaItemDescriptor('caps',profile.inventory.caps.at(-1)),null);
  assert.deepEqual(club.contribution,joined.club.contribution);
  assert.equal(store.getKunta(p.a).kunta,null);
  assert.notEqual(s.ticket,club.scarves.ticket);
  assert.equal(club.scarves.rows[0].canClaim,false);
  assert.ok(club.scarves.rows[0].claimed&&club.scarves.rows[0].owned);
  denied(()=>p.send(select(p.menu())),'CLUB_OWNED');
  assert.deepEqual(publicOutfit(p.wear(ids[0])),{hat:ids[0]});
  assert.equal(p.wear('scarfw').outfit.hat,'scarfw');
  denied(()=>p.wear(ids[1]),'ITEM_NOT_OWNED');
});

test('堂员头巾 · 双方战后均可先换药再领黄头巾，剩余为零不降低累计或自动发物',t=>{
  const {player,store,advance}=world(t),l=player('冬青'),r=player('夏草');
  function prepare(p,name){
    assert.equal(p.join().club.scarves,null);
    p.visit('midao');
    store.yinweiMissionAction(p.a,{action:'guard',missionId:1});
    store.kuntaAction(p.a,{action:'enroll',requestId:randomUUID(),expectedRevision:0});
    return p.found(name);
  }
  function war(p,action,extra){
    const c=store.getTeamCombat(p.a).combat;
    return store.teamCombatAction(p.a,{action,version:c.rules.version,expectedRevision:c.revision,requestId:randomUUID(),teamId:c.team.id,...extra},p.ctx);
  }
  prepare(l,'冬青堂');const rivalTeamId=prepare(r,'夏草堂');advance(86400000);
  const {warId}=war(l,'declare',{rivalTeamId}).operation.effect;
  war(r,'accept',{warId});for(const p of [l,r])war(p,'join',{warId});
  for(const p of [l,r])assert.equal(p.menu().rows[0].eligible,false);
  war(l,'settle',{warId});
  for(const p of [l,r]){
    const {club}=p.read(),s=club.scarves;
    assert.equal(club.contribution.war.warId,warId);
    assert.ok(s.rows[0].canClaim);
    assert.equal(p.read().profile.inventory.caps.length,1);
    const drug=p.send(potion(club.contribution));
    assert.equal(drug.club.contribution.balance,0);
    assert.deepEqual(drug.club.scarves,s);
    const taken=p.send(select(s));
    assert.equal(taken.receipt.total,1);
    assert.deepEqual(taken.club.contribution,drug.club.contribution);
    assert.equal(taken.club.contribution.stock,1);
    assert.equal(p.growth().contribution,1);
  }
});

test('堂员头巾 · 逐点开放七色，可从黑色开始自选，不动贡献、堂金或装扮',t=>{
  const {player,store,advance}=world(t),p=player('小舟');p.join();p.found('泛舟堂');
  const halfHour=()=>{
    store.recordTeamOnlinePresence(p.a);
    for(let i=0;i<120;i++){advance(15000);store.recordTeamOnlinePresence(p.a);}
  };
  for(let n=0;n<7;n++){
    const s=p.menu();
    assert.equal(s.total,n);
    assert.equal(s.rows.filter(r=>r.canClaim).length,n);
    denied(()=>p.send(select(s,n)),'CLUB_LEVEL');
    if(n<3)p.donate(1000);else halfHour();
  }
  const initial=p.growth(),old=p.read();
  assert.equal(initial.onlineContribution.pointsAdded,4);
  const order=[6,0,2,5,1,3,4];
  for(const i of order){
    const s=p.menu();
    assert.ok(s.rows[i].canClaim);
    const cmd=select(s,i),result=p.send(cmd);
    assert.equal(result.receipt.required,i+1);
    assert.deepEqual(result.profile.inventory.caps.at(-1),[ids[i],names[i],0,'Infinity','club-v1']);
    assert.ok(p.send(cmd).replayed);
    denied(()=>p.send({...cmd,requestId:randomUUID()}),'CLUB_STALE');
    denied(()=>p.send(select(p.menu(),i)),'CLUB_OWNED');
  }
  assert.deepEqual(p.growth(),initial);
  const after=p.read();
  assert.equal(after.profile.coins,old.profile.coins);
  assert.deepEqual(after.profile.outfit,old.profile.outfit);
  assert.deepEqual(after.club.contribution,old.club.contribution);
  assert.deepEqual(after.profile.inventory.caps.map(row=>row[0]),['scarfw',...order.map(i=>ids[i])]);
  for(const item of after.club.scarves.rows){
    assert.ok(item.claimed&&item.eligible&&item.owned&&!item.canClaim);
    assert.deepEqual(publicOutfit(p.wear(item.itemId)),{hat:item.itemId});
  }
});

test('堂员头巾 · 同毫秒重入、换堂与散堂只保留已经发下的物品，旧票作废，原单可查',t=>{
  const {player,store}=world(t),p=player('小禾'),a=player('小月'),b=player('小宁');
  p.join();
  const one=a.found('月牙堂'),two=b.found('紫藤堂');
  function enter(host,teamId){
    const request=p.team('apply',{teamId}).request;
    host.team('respond',{decision:'accept',requestId:request.id});
    p.visit('tang',1,host.a,teamId);
  }
  enter(a,one);p.donate(1000);
  const old=p.menu(),stale=select(old);
  p.team('leave');enter(a,one);p.donate(1000);
  const second=p.menu();
  assert.deepEqual({...second,ticket:old.ticket},old);assert.notEqual(second.ticket,old.ticket);
  denied(()=>p.send(stale),'CLUB_STALE');
  const cmd=select(second),grant=p.send(cmd);
  p.team('leave');p.visit('square');
  assert.equal(p.menu(),null);
  assert.deepEqual(p.send({...cmd,check:true}).receipt,grant.receipt);
  assert.equal(p.wear(ids[0]).outfit.hat,ids[0]);
  p.wear('default');enter(b,two);
  const row=p.menu().rows[0];
  assert.ok(row.owned&&row.claimed&&!row.canClaim&&!row.eligible);
  assert.equal(p.menu().total,0);
  denied(()=>p.send(stale),'CLUB_TEAM');
  p.donate(1000);denied(()=>p.send(select(p.menu())),'CLUB_OWNED');
  b.team('buyDisbandToken');b.team('disband',{confirmed:true});
  p.visit('square',2);assert.equal(p.menu(),null);
  Object.assign(p.ctx,store.createSession(p.a));p.visit('square',2);
  const audit=p.send({...cmd,check:true});assert.equal(audit.replayed,true);
  assert.deepEqual(audit.receipt,grant.receipt);assert.equal(audit.club.scarves,null);
  assert.deepEqual(audit.profile.inventory.caps,grant.profile.inventory.caps);
  assert.equal(p.wear(ids[0]).outfit.hat,ids[0]);
});

test('堂员头巾 · 核当次票、同号同房、同意与七色白名单，入会和换药请求号互斥',t=>{
  const {player,store,live,pause,advance}=world(t),p=player('小河'),other=player('小花');
  const token=p.join().receipt;p.found('滨水堂');p.donate(3000);
  other.join();other.found('花圃堂');other.donate(1000);
  const before=p.read(),cmd=select(p.menu());
  for(const change of [{confirmed:false},{itemId:10199},{itemId:'10028'},{itemId:'10206'},{itemId:'__proto__'},
    {price:0},{check:false},{total:77},{required:0},{wear:true},{requestId:1},{teamId:'1'},{ticket:'a'}])
    denied(()=>p.send({...cmd,...change}),'CLUB_INPUT');
  denied(()=>p.send({...cmd,requestId:token.requestId}),'CLUB_CONFLICT');
  denied(()=>other.send(cmd),'CLUB_TEAM');
  denied(()=>other.send({...cmd,teamId:other.menu().teamId}),'CLUB_STALE');
  denied(()=>other.send({...cmd,check:true}),'CLUB_MISSING');
  const room=live.get(p.a);
  for(const changed of [{server:2},{owner:other.a},{teamId:other.menu().teamId},{sessionId:'old'}]){
    live.set(p.a,{...room,...changed});denied(()=>p.send(cmd),'CLUB_SCOPE');
  }
  live.set(p.a,room);pause(true);
  denied(()=>p.send(cmd),'CLUB_PAUSE');
  denied(()=>p.send({...cmd,check:true}),'CLUB_MISSING');pause(false);
  assert.deepEqual(p.read(),before);
  const drug=potion(p.read().club.contribution);p.send(drug);
  denied(()=>p.send({...cmd,requestId:drug.requestId}),'CLUB_CONFLICT');
  p.visit('square',2);denied(()=>p.send(cmd),'CLUB_STALE');
  const switched=select(p.menu());Object.assign(p.ctx,store.createSession(p.a));p.visit('square',2);
  denied(()=>p.send(switched),'CLUB_STALE');
  const dated=select(p.menu());advance(86400000);denied(()=>p.send(dated),'CLUB_STALE');
  const pay=select(p.menu()),got=p.send(pay);
  denied(()=>p.send({...pay,itemId:ids[1]}),'CLUB_CONFLICT');
  denied(()=>p.send({...pay,ticket:p.menu().ticket,check:true}),'CLUB_CONFLICT');
  denied(()=>p.send({...potion(p.read().club.contribution),requestId:pay.requestId}),'CLUB_CONFLICT');
  p.visit('9');denied(()=>p.send({action:'join',requestId:pay.requestId,ticket:p.read().club.ticket}),'CLUB_CONFLICT');
  pause(true);assert.deepEqual(p.send({...pay,check:true}).receipt,got.receipt);
});

function legacy(t){
  const x=combatFixture(t),a=x.user(),id=x.create(a);
  x.residence(a,id);x.act(a,'donate',{amount:7000});
  x.update(a,{scene:'9',visitOwner:'',visitTeamId:null});
  const reserved=new Set();
  const caps=(rows,token=true)=>x.update(a,{inventory:{...x.profile(a).inventory,
    items:token?[['昆塔会令牌',12067]]:[],caps:rows}});
  function open(){
    const api=createKuntaClubStore({db:x.db,one:x.one,run:x.run,transaction:x.transaction,now:x.now,
      requireProfile:x.profile,getGuard:()=>null,isListed:()=>false,hatReserved:(_,itemId)=>reserved.has(itemId),
      getLiveActor:()=>({server:1,scene:'9',owner:'',teamId:null}),
      persist(p){p.revision++;x.update(a,p);}});
    const ctx={sessionId:'legacy-session'},read=()=>api.getKuntaClub(a,ctx);
    return {read,menu:()=>read().club.scarves,send:b=>api.kuntaClubAction(a,b,ctx)};
  }
  return {x,a,caps,reserved,open,...open()};
}

test('堂员头巾 · 旧数字、字符串及重复行原样保留，旧白巾不重发，寄售中的同款不发',t=>{
  const {x,a,caps,reserved,menu,send,read}=legacy(t);
  const rows=[[10028,'白头巾',0,'Infinity'],[10199,'旧黄巾',0,'Infinity'],
    ['10199','另一条旧黄巾',0,'Infinity'],['10200','旧绿巾',0,'Infinity']];
  caps(rows,false);
  assert.equal(menu(),null);
  const joined=send({action:'join',ticket:read().club.ticket,requestId:randomUUID()});
  assert.equal(joined.receipt.addedHat,false);
  assert.deepEqual(joined.profile.inventory.caps,rows);
  for(const i of [0,1]){
    const s=menu(),row=s.rows[i];
    assert.ok(row.owned&&!row.claimed&&row.eligible&&!row.canClaim);
    denied(()=>send(select(s,i)),'CLUB_OWNED');
  }
  const blue=select(menu(),2);
  reserved.add('10201');
  assert.ok(menu().rows[2].reserved&&!menu().rows[2].canClaim);
  denied(()=>send(blue),'CLUB_STALE');
  denied(()=>send(select(menu(),2)),'CLUB_RESERVED');
  reserved.clear();
  assert.deepEqual(x.profile(a).inventory.caps,rows);
  const added=send(select(menu(),2));
  assert.deepEqual(added.profile.inventory.caps,[...rows,['10201','蓝色头巾',0,'Infinity','club-v1']]);
  for(const id of ['10028',...ids])assert.equal(legacyClubScarf([[Number(id),'旧巾']],id),true);
  for(const id of ['10074','10027','010199','40029','10206','61020001'])
    assert.equal(legacyClubScarf([[Number(id),'旧行']],id),false);
});

test('堂员头巾 · 满仓和写入失败不留半单，重开可查，历史发放记录即使缺行也不重发',t=>{
  const {x,a,caps,open,read,menu,send}=legacy(t);
  const old=[['scarfw','白头巾',0,'Infinity']];
  caps([...old,...Array(9999).fill(['old','旧帽',0,'Infinity'])]);
  const full=menu();
  assert.ok(full.full&&full.rows.every(r=>r.eligible&&!r.canClaim));
  denied(()=>send(select(full)),'CLUB_FULL');
  caps(old);
  const before=read(),cmd=select(menu(),6);
  x.db.exec("CREATE TRIGGER no_scarf BEFORE INSERT ON kunta_club_scarves BEGIN SELECT RAISE(ABORT,'no scarf'); END");
  assert.throws(()=>send(cmd),/no scarf/);
  assert.deepEqual(read(),before);
  denied(()=>send({...cmd,check:true}),'CLUB_MISSING');
  x.db.exec('DROP TRIGGER no_scarf');
  const result=send(cmd),second=open();
  assert.deepEqual(second.read().club.scarves,result.club.scarves);
  const changes=()=>x.one('SELECT total_changes() n').n,n=changes();
  assert.deepEqual(second.send({...cmd,check:true}),{...result,replayed:true});
  assert.equal(changes(),n);
  caps(old);
  const current=menu().rows[6];
  assert.ok(current.claimed&&!current.owned&&!current.canClaim);
  denied(()=>send(select(menu(),6)),'CLUB_OWNED');
  assert.deepEqual(send(cmd).profile.inventory.caps,old);
  assert.deepEqual(x.profile(a).inventory.caps,old);
});

test('堂员头巾 · 内存手册请求重发和并发只到一件，查无不发，换号或读包中换站无权提交',async t=>{
  const {player,store,now}=world(t),l=player('小薇'),r=player('小梦');
  l.join();l.found('晨星堂');l.donate(3000);
  r.join();r.found('落月堂');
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
  const s=(await request(l)).club.scarves,first=select(s);
  assert.equal((await request(l,{...first,check:true})).code,'CLUB_MISSING');
  assert.deepEqual(notifications,[]);
  const pair=await Promise.all([request(l,first),request(l,first)]);
  assert.deepEqual(pair.map(x=>x.status),[200,200]);
  assert.deepEqual(pair.map(x=>x.replayed).sort(),[false,true]);
  assert.deepEqual(pair[0].receipt,pair[1].receipt);
  assert.deepEqual(notifications,[l.a]);
  assert.equal((await request(r,{...first,check:true})).code,'CLUB_MISSING');
  assert.equal((await request(r,first)).code,'CLUB_TEAM');
  const second=select(l.menu(),1);
  const duplicate=await Promise.all([request(l,second),request(l,{...second,requestId:randomUUID()})]);
  assert.deepEqual(duplicate.map(r=>r.status).sort(),[200,409]);
  assert.equal(duplicate.find(r=>r.status===409).code,'CLUB_STALE');
  const third=select(l.menu(),2);
  assert.equal((await request(l,third,()=>l.visit('square',2))).code,'CLUB_STALE');
  assert.equal((await request(l,{...third,check:true})).code,'CLUB_MISSING');
  const check=await request(l,{...first,check:true});
  assert.equal(check.replayed,true);
  assert.deepEqual(check.receipt,pair[0].receipt);
  assert.equal(check.club.server,2);
  assert.deepEqual(check.profile.inventory.caps.map(row=>row[0]),['scarfw','10199','10200']);
  assert.deepEqual(notifications,[l.a,l.a]);
});
