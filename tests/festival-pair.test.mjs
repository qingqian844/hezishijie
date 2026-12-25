import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture} from './helpers/flea-market-http-fixture.mjs';
import {yardDay} from '../server/home-growth.mjs';

const send=(socket,op,extra)=>socket.send({type:'gift-pair',op,...extra});
const wait=(socket,phase,from=0)=>socket.wait('gift-pair',p=>p.phase===phase,{from,timeout:6500});
import {solve} from './helpers/festival-solutions.mjs';

const season=Date.parse('2013-02-10T18:00:00+08:00');
const coats='10359',hats=['10360','10361','10362','10363','10364'];
const toys=['溜溜球','跳跳蛙','七彩风车','橡皮泥','纸飞机'];
const body=body=>({method:'POST',body});
async function pair(t,i=0,{peer=false,wild=false}={}){
 const x=await fixture(t,{users:3,time:season}),{a,b,c}=x,game=hats[i],hat=wild?coats:game;
 const scene='newYearPlaza',A=await x.ready(a,scene),B=await x.ready(b,scene),C=await x.ready(c,scene);
 const festival=async user=>(await x.ok(user,'/api/festival')).festival;
 const wear=(user,hat)=>x.ok(user,'/api/profile',{method:'PATCH',body:{outfit:{hat}}});
 const equip=async(user,index)=>{
  if(index===5){
   const socket=user===a?A:B;
   await socket.join('4');
   const {trial:{ticket,day,slot}}=await x.ok(user,'/api/dream-trial');
   await x.ok(user,'/api/dream-trial/action',body({action:'claim',ticket,day,slot,requestId:randomUUID(),confirmed:true}));
   await socket.join(scene);
  }
  const {chapters,hats}=await festival(user),h=hats[index],steps=chapters[index]?.steps||[];
  const act=b=>x.ok(user,'/api/festival/action',body(b));
  for(const [n,s] of steps.entries())assert.ok((await act(solve(s,index,n))).receipt.correct);
  const selection=steps.filter(s=>s.reward).map(s=>s.ticket);
  assert.equal((await act({action:'craftHat',ticket:h.craft.ticket,selection,hatId:h.id,requestId:randomUUID()})).receipt.changed,true);
  await wear(user,h.id);
 };
 await equip(a,wild?5:i);
 if(peer)await equip(b,5);
 const invite={target:b.account,game,hat};
 const both=async(socket,op,params,phase)=>{
  const from=A.log.length,at=B.log.length;
  send(socket,op,params);
  const [h,g]=await Promise.all([wait(A,phase,from),wait(B,phase,at)]);
  assert.equal(h.id,g.id);
  if(phase!=='end'){
   assert.equal(h.game,game);assert.equal(g.game,game);
   if(phase!=='done'){
    assert.equal(h.role,'host');assert.equal(g.role,'guest');
    if(phase==='invite')assert.equal(h.expiresAt-h.serverTime,20000);
   }
  }
  return [h,g];
 };
 const ask=async()=> (await both(A,'spring',invite,'invite'))[0].id;
 const accept=async(id,phase='play')=>(await both(B,'accept',{id},phase))[0];
 const tap=p=>({id:p.id,turn:p.turn,slot:p.slots[p.turn]});
 const advance=async(p,phase=p.turn<3?'play':'done')=>{
  const [h,g]=await both(p.turn%2?B:A,'springStep',tap(p),phase);
  if(phase==='play'){
   assert.equal(g.turn,p.turn+1);assert.equal(h.turn,g.turn);
   assert.deepEqual(h.slots,p.slots);assert.deepEqual(h.slots,g.slots);assert.equal(h.expiresAt,p.expiresAt);
   return h;
  }
  return [h,g];
 };
 const last=async()=>{
  let p=await accept(await ask());assert.equal(p.turn,0);assert.deepEqual([...p.slots].sort(),[0,1,2,3]);
  assert.equal(p.expiresAt-p.serverTime,30000);
  if(i===1||i===3)assert.deepEqual(p.slots,[0,1,2,3]);
  for(let j=0;j<3;j++)p=await advance(p);
  return p;
 };
 const no=(socket,op,extra)=>{
  const start=socket.log.length;send(socket,op,extra);return wait(socket,'error',start);
 };
 const total=()=>x.inspect(db=>db.prepare('SELECT count(*) n FROM spring_pair_stamps').get().n);
 const summary=async user=>(await festival(user)).pair;
 return {...x,A,B,C,game,hat,wear,equip,invite,ask,accept,advance,last,no,total,summary,tap,both};
}

for(const [i,name] of ['放鞭炮','鲤鱼跳龙门','挖元宝','拜大年','赏花灯'].entries()){
 test('新年互动 · '+name+'，两个会话轮流四次，只有双方收到结果',async t=>{
  const peer=i===1,x=await pair(t,i,{peer,wild:i===4}),{a,b,c,A,B,C,game,last,advance,total,summary,no,tap}=x;
  const before=[x.profile(a),x.profile(b)],p=await last();
  assert.equal(total(),0);assert.deepEqual([x.profile(a),x.profile(b)],before);
  const ai=A.log.length,bi=B.log.length;
  const [u,v]=await advance(p);
  assert.equal(total(),2);assert.deepEqual(u.reward,{fresh:true,toy:peer?toys[i]:null});
  assert.deepEqual(v.reward,{fresh:true,toy:toys[i]});
  const item='7100004'+i;
  for(const [j,person] of [a,b].entries()){
   const profile=x.profile(person),has=j===1||peer;
   await (j?B:A).wait('account-profile',m=>m.profile.revision===profile.revision,{from:j?bi:ai});
   assert.equal(profile.coins,before[j].coins+1);
   assert.equal(profile.revision,before[j].revision+1);
   assert.deepEqual(profile.inventory.items.filter(r=>r[1]===item),has?[[toys[i],item,3]]:[]);
   assert.deepEqual(await summary(person),{matches:1,today:[game],toys:has?[item]:[]});
  }
  assert.deepEqual(await summary(c),{matches:0,today:[],toys:[]});
  assert.ok(C.log.every(m=>m.type!=='gift-pair'||m.id!==p.id));
  assert.ok(!JSON.stringify(C.log).includes(item));
  await no(B,'springStep',tap(p));assert.equal(total(),2);
  const after=[x.profile(a),x.profile(b)];
  const again=await advance(await last());
  for(const result of again)assert.deepEqual(result.reward,{fresh:false,toy:null});
  assert.equal(total(),2);assert.deepEqual([x.profile(a),x.profile(b)],after);
 });
}

test('新年互动 · 拒绝自邀、借帽、别人的回合和重复点按，中途取消不发奖',async t=>{
 const {a,A,B,C,invite,ask,accept,no,total,advance,tap}=await pair(t,2);
 await no(C,'spring',invite);await no(A,'spring',{...invite,target:a.account});
 await no(A,'spring',{...invite,hat:'10359',game:'10361'});await no(A,'spring',{...invite,amount:100});
 const id=await ask();await no(A,'accept',{id});await no(C,'accept',{id});
 const first=await accept(id);
 await no(B,'springStep',tap(first));await no(C,'springStep',tap(first));
 await no(A,'springStep',{...tap(first),slot:(tap(first).slot+1)%4});
 const p=await advance(first);await no(A,'springStep',tap(first));
 assert.equal(p.turn,1);const j=A.log.length;
 send(B,'cancel',{id});await wait(A,'end',j);assert.equal(total(),0);
});
test('新年互动 · 拒绝邀请保留冷却，开局后换帽会取消',async t=>{
 const {a,A,B,ask,accept,no,total,invite,wear,setTime,now}=await pair(t,1);
 let id=await ask(),j=A.log.length;
 send(B,'decline',{id});await wait(A,'end',j);await no(A,'spring',invite);assert.equal(total(),0);
 setTime(now()+61000);id=await ask();await accept(id);j=B.log.length;
 await wear(a,'default');await wait(B,'end',j);assert.equal(total(),0);
 await no(B,'springStep',{id,turn:1,slot:1});
});
test('新年互动 · 30 秒、跨日、拉黑和换站都不能补交最后一步',async t=>{
 for(const reason of ['timeout','midnight','block','leave']){
  const x=await pair(t,3),{A,B,b,a,total,tap,last,setTime,now}=x;
  const p=await last(),i=A.log.length;
  if(reason==='leave')await B.join('newYearPlaza',4);
  if(reason==='timeout')setTime(p.expiresAt);
  if(reason==='midnight')setTime((yardDay(now())+1)*86400000-28800000+1);
  if(reason==='block')x.inspect(db=>db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(b.account,a.account,now()));
  if(reason!=='leave')send(B,'springStep',tap(p));
  const msg=await wait(A,'end',i);
  assert.equal(msg.id,p.id);assert.equal(total(),0);
 }
});
test('新年互动 · 玩具和拜年共用日记录，既有收据可复核，隔天重新领',async t=>{
 const x=await pair(t),{a,b,hat,summary,last,advance}=x;
 const post=bdy=>x.ok(b,'/api/hat-skills/action',body(bdy));
 const cmd={action:'show',target:a.account,hatId:hat};
 const q=await post(cmd);let claim,res;
 for(let i=0;i<3;i++){
  claim={...cmd,action:'answer',round:q.round,choice:i};
  res=await post(claim);if(res.correct)break;
 }
 assert.ok(res.correct);const proof=res.receiptId;
 const [,guest]=await advance(await last());assert.deepEqual(guest.reward,{fresh:true,toy:null});
 assert.equal((await post(claim)).receiptId,proof);assert.ok((await post(cmd)).claimed);
 assert.equal(x.profile(b).inventory.items.filter(r=>r[1]==='71000040').length,1);
 x.setTime(x.now()+86400000);
 assert.deepEqual(await summary(b),{matches:1,today:[],toys:[]});
 await advance(await last());assert.equal((await post(cmd)).claimed,true);
 assert.equal(x.profile(b).inventory.items.filter(r=>r[1]==='71000040').length,2);
 assert.deepEqual(await summary(b),{matches:2,today:[hat],toys:['71000040']});
 await x.restart();await x.ready(b,'newYearPlaza');
 assert.deepEqual(await summary(b),{matches:2,today:[hat],toys:['71000040']});
});
test('新年互动 · 第二份写入失败双方整组回滚，重新邀请才结算',async t=>{
 const x=await pair(t,4,{peer:true}),{a,b,advance,last,total}=x;
 const before=[x.profile(a),x.profile(b)];
 x.inspect(db=>db.exec("CREATE TRIGGER late_toy BEFORE INSERT ON hat_skill_rewards WHEN new.account='"+b.account+"' BEGIN SELECT RAISE(ABORT,'failed toy'); END;"));
 await advance(await last(),'end');
 assert.equal(total(),0);assert.deepEqual([x.profile(a),x.profile(b)],before);
 x.inspect(db=>db.exec('DROP TRIGGER late_toy'));
 await advance(await last());assert.equal(total(),2);
});

test('新年互动 · 结算前背包刚好满了或钱包到顶，两边都保留原样',async t=>{
 for(const limit of ['wallet','bag']){
  const x=await pair(t),{a,b,last,advance,total,profile}=x;
  const p=await last(),changed=profile(b);
  if(limit==='wallet')changed.coins=1_000_000_000;
  else changed.inventory.items=Array.from({length:500},()=>['跳跳蛙','71000041',3]);
  x.inspect(db=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(changed),b.account));
  const before=[profile(a),profile(b)];
  const [h,g]=await advance(p,'end');
  assert.match(g.message,limit==='wallet'?/盒币/:/背包/);assert.equal(h.message,g.message);
  assert.equal(total(),0);assert.deepEqual([profile(a),profile(b)],before);
 }
});
