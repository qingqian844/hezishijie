import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {solve} from './helpers/festival-solutions.mjs';
import {fixture} from './helpers/flea-market-http-fixture.mjs';

const path='/api/hat-skills/action';
const show=(target,hatId)=>({action:'show',target,hatId});
const answer=(r,choice)=>({action:'answer',target:r.target,hatId:r.hatId,round:r.round,choice});
const body=(body,opts={})=>({method:'POST',body,...opts});
const put=(x,user,p)=>x.inspect(db=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),user.account));
const ledger=(x,a)=>x.inspect(db=>db.prepare('SELECT day,item,receipt_id FROM hat_skill_rewards WHERE account=? ORDER BY item').all(a.account));
const challenge=async(x,a,b,id)=>x.ok(a,path,body(show(b.account,id)));
async function earn(x,user,ids){
  const data=await x.ok(null,'/api/professions/catalog');
  const act=b=>x.ok(user,'/api/professions/action',body(b));
  const claimed=new Set();
  for(const c of data.courses){
    if(!ids.some(id=>!claimed.has(id)&&data.hats.find(h=>h.id===id)?.courseId.startsWith(c.professionId+'-')))continue;
    for(let k=0;k<c.total;k++){
      const {session}=await act({action:'start',courseId:c.id});x.setTime(x.now()+180000);
      await act({action:'finish',sessionId:session.id});
    }
    for(const h of data.hats.filter(h=>ids.includes(h.id)&&h.courseId===c.id)){
      await act({action:'claimHat',hatId:h.id});claimed.add(h.id);
    }
  }
  assert.equal(claimed.size,ids.length);
}
const wear=(x,user,id)=>x.ok(user,'/api/profile',{method:'PATCH',body:{outfit:{hat:id}}});
const post=(x,user,b)=>x.api(user,path,body(b));
async function attempt(x,user,question){
  const saved=x.profile(user);
  for(let i=0;i<question.choices.length;i++){
    const r=await x.ok(user,path,body(answer(question,i)));
    if(r.correct)return {i,r};
    assert.equal(r.correct,false);assert.ok(r.feedback);
    assert.equal(r.receiptId,undefined);assert.equal(r.profile,undefined);assert.deepEqual(x.profile(user),saved);
  }
  assert.fail('没有可答对的选项');
}

test('同场职业盒帽：两个真实 WS + HTTP，课程领帽后才可学；红牌、夸奖有正确路线，同日重试不重复发',async t=>{
  const x=await fixture(t),{a,b}=x,s=x.game.store;
  const A=await x.ready(a,'coffee2'),B=await x.ready(b,'coffee2');
  const hats=['10315','10316','10317','10318','10319'];
  await earn(x,b,hats);const before=x.profile(a),career=s.getProfessions(a.account).professions;
  for(const [i,id] of hats.entries()){
    const from=A.log.length;await wear(x,b,id);
    await A.wait('profile',r=>r.player?.account===b.account&&r.player.hat===id,{from});
    const p=x.profile(a),peer=x.profile(b);
    const q=await challenge(x,a,b,id);
    assert.equal(q.target,b.account);assert.equal(q.hatId,id);
    assert.equal(q.hatName,peer.inventory.caps.find(c=>c[0]===id)[1]);
    assert.deepEqual(q.material,{id:'710000'+[25,27,29,34,34][i],name:['喇叭','海报','红牌','夸奖','夸奖'][i]});
    assert.equal(q.choices.length,3);assert.ok(q.prompt);assert.ok(q.title);
    assert.equal(q.answer,undefined);assert.equal(q.profile,undefined);assert.equal(q.owner,undefined);
    assert.equal(q.claimed,i===4);assert.deepEqual(x.profile(a),p);
    const {i:choice,r}=await attempt(x,a,q);
    assert.ok(r.correct);assert.ok(r.receiptId);assert.ok(r.feedback);
    const after=x.profile(a);
    if(i<4){
      assert.deepEqual(r.profile,s.getProfile(a.account));
      assert.deepEqual(after.inventory.items.slice(p.inventory.items.length),[[q.material.name,q.material.id,3]]);
    }else{assert.equal(r.replayed,true);assert.deepEqual(after,p);}
    const again=await x.ok(a,path,body(answer(q,choice)));
    assert.equal(again.replayed,true);assert.equal(again.receiptId,r.receiptId);
    assert.deepEqual(x.profile(a),after);assert.deepEqual(x.profile(b),peer);
    assert.equal((await challenge(x,a,b,id)).claimed,true);
  }
  assert.equal(ledger(x,a).length,4);
  const profile=x.profile(a);
  assert.equal(profile.coins,before.coins);assert.deepEqual(profile.citizen,before.citizen);
  assert.deepEqual(s.getProfessions(a.account).professions,career);
  assert.deepEqual(profile.inventory.caps,[]);
  assert.equal(A.log.some(packet=>packet.type==='profile'&&packet.player.inventory),false);
  B.ws.terminate();await A.wait('left',m=>m.account===b.account);
  assert.equal((await post(x,a,show(b.account,'10319'))).status,409);
});

test('同场职业盒帽：同一场景的不同房主、不同服、未进房、换帽、缺少库存、黑名单和过期题目均不发物',async t=>{
  const x=await fixture(t),{a,b}=x,id='10315',s=x.game.store;
  const start=show(b.account,id);
  assert.equal((await post(x,null,start)).status,401);
  assert.equal((await x.api(a,path,body(start,{headers:{Origin:'https://other.invalid'}}))).status,403);
  assert.equal((await x.api(a,path+'?hatId='+id,body(start))).status,400);
  for(const input of [{...start,account:b.account},{...start,material:'71000029'},{...start,choice:1},
    {...start,action:['show']},{...start,target:a.account},{...start,target:1},{...start,hatId:10315},{...start,hatId:'toString'}]){
    assert.equal((await post(x,a,input)).status,400);
  }
  await earn(x,b,[id]);await wear(x,b,id);
  const denied=async(obj=start)=>{const r=await post(x,a,obj);assert.equal(r.status,409,r.data.message);assert.equal(r.data.profile,undefined);assert.equal(r.data.material,undefined);};
  await denied();const A=await x.ready(a,'coffee2');await denied();
  const B=await x.ready(b,'coffee2',2);await denied();
  await B.join('coffee',1);await denied();
  await A.join('home',1);await B.join('home',1);await denied();
  await A.join('coffee2',1);await B.join('coffee2',1);
  const q=await challenge(x,a,b,id),input=answer(q,0);
  const untouched=x.profile(a);
  for(const choice of [-1,3,null,'1',1.25,{}])assert.equal((await post(x,a,{...input,choice})).status,400);
  await denied({...input,round:'f'.repeat(32)});
  s.blockFriend(b.account,a.account);await denied();await denied(input);s.unblockFriend(b.account,a.account);
  await wear(x,b,'default');await denied(input);await wear(x,b,id);
  const peer=x.profile(b);put(x,b,{...peer,inventory:{...peer.inventory,caps:[]}});await denied(input);put(x,b,peer);
  const other=s.createSession(a.account);
  await assert.rejects(async()=>s.hatSkillAction(a.account,input,other),{code:'HAT_SKILL_UNAVAILABLE'});
  assert.deepEqual(x.profile(a),untouched);assert.deepEqual(ledger(x,a),[]);
  assert.ok(A.ws&&B.ws);
});

test('同场职业盒帽：北京时间零点换题，跨日旧题不能领；满包和事务失败可重试，并发只入库一份，重启保留',async t=>{
  const x=await fixture(t),{a,b}=x,id='10315';
  await earn(x,b,[id]);await wear(x,b,id);
  await x.ready(a,'1');await x.ready(b,'1');
  x.setTime(Date.parse('2026-10-07T15:59:35Z'));
  const old=await challenge(x,a,b,id),result=await attempt(x,a,old);
  const oldRow=ledger(x,a);x.setTime(Date.parse('2026-10-07T16:00:01Z'));
  assert.equal((await post(x,a,answer(old,result.i))).data.code,'HAT_SKILL_EXPIRED');
  const q=await challenge(x,a,b,id);assert.notEqual(q.round,old.round);assert.notEqual(q.prompt,old.prompt);assert.equal(q.claimed,false);
  const p=x.profile(a);put(x,a,{...p,inventory:{...p.inventory,items:Array(500).fill(['占位','71000010',3])}});
  let correct;
  for(let i=0;i<3;i++){
    const v=await post(x,a,answer(q,i));
    if(v.status===409){assert.equal(v.data.code,'HAT_SKILL_FULL');correct=answer(q,i);}
    else{assert.equal(v.status,200);assert.equal(v.data.correct,false);}
  }
  assert.ok(correct);assert.deepEqual(ledger(x,a),oldRow);
  put(x,a,{...p,revision:Number.MAX_SAFE_INTEGER});
  assert.equal((await post(x,a,correct)).data.code,'REVISION_LIMIT');assert.deepEqual(ledger(x,a),oldRow);
  put(x,a,p);
  const both=await Promise.all([post(x,a,correct),post(x,a,correct)]);
  assert.equal(both.filter(v=>v.data.replayed).length,1);assert.equal(both[0].data.receiptId,both[1].data.receiptId);
  assert.notEqual(both[0].data.receiptId,result.r.receiptId);
  const proof=ledger(x,a);assert.equal(proof.length,1);
  const items=x.profile(a).inventory.items;assert.equal(items.length,p.inventory.items.length+1);
  await x.restart();await x.ready(a,'1');await x.ready(b,'1');
  const replay=await challenge(x,a,b,id);assert.equal(replay.claimed,true);
  assert.deepEqual(ledger(x,a),proof);assert.deepEqual(x.profile(a).inventory.items,items);
});

test('新春拜年：新春广场实获六款帽，五种玩具进拜年者背包；棉袄补缺，同题重试不会跳到下一种',async t=>{
  const x=await fixture(t),{a,b}=x;
  const A=await x.ready(a,'newYearPlaza'),B=await x.ready(b,'newYearPlaza');
  const {festival}=await x.ok(b,'/api/festival'),act=data=>x.ok(b,'/api/festival/action',body(data));
  for(const [i,ch] of festival.chapters.entries())for(const [j,card] of ch.steps.entries()){
    assert.ok((await act(solve(card,i,j))).receipt.correct);
  }
  for(const h of festival.hats){
    assert.ok((await act({action:'claimHat',hatId:h.id,ticket:h.ticket,requestId:randomUUID()})).receipt.changed);
  }
  const equip=async id=>{
    const from=A.log.length;await wear(x,b,id);
    await A.wait('profile',r=>r.player?.account===b.account&&r.player.hat===id,{from});
    return challenge(x,a,b,id);
  };
  const names=['溜溜球','跳跳蛙','七彩风车','橡皮泥','纸飞机'];
  const toys=names.map((name,i)=>({id:'7100004'+i,name}));
  const coat='10359',before=x.profile(a);
  const start=await equip('10362');
  assert.deepEqual(start.material,toys[2]);assert.equal(start.claimed,false);
  assert.equal((await post(x,a,{...answer(start,0),item:'71000044'})).status,400);
  await attempt(x,a,start);
  const first=await equip(coat),peer=x.profile(b);
  assert.deepEqual(first.material,toys[0]);assert.equal(first.claimed,false);
  assert.equal((await post(x,a,answer(start,0))).status,409);
  assert.equal((await post(x,a,{...answer(first,0),hatId:'10362'})).status,409);
  const receipts=[];
  for(const [n,i] of [0,1,3,4].entries()){
    const q=await challenge(x,a,b,coat);
    assert.equal(q.hatId,coat);assert.deepEqual(q.material,toys[i]);assert.equal(q.claimed,false);
    assert.ok(q.prompt);assert.ok(q.title);assert.equal(q.answer,undefined);
    assert.equal(new Set(q.choices).size,3);
    const {r,i:choice}=await attempt(x,a,q);
    assert.equal(r.more,n<3);assert.notEqual(r.replayed,true);receipts.push([q,choice,r.receiptId]);
    for(const [question,k,receipt] of receipts){
      const replay=await x.ok(a,path,body(answer(question,k)));
      assert.ok(replay.replayed);assert.equal(replay.receiptId,receipt);
      assert.deepEqual(replay.material,question.material);assert.equal(replay.more,n<3);
    }
  }
  assert.equal((await challenge(x,a,b,coat)).claimed,true);
  assert.deepEqual(x.profile(b),peer);
  const after=x.profile(a);
  assert.deepEqual(after.inventory.items.slice(before.inventory.items.length),[2,0,1,3,4].map(i=>[names[i],toys[i].id,3]));
  assert.equal(before.coins,after.coins);assert.equal(before.bankCoins,after.bankCoins);
  for(const [i,toy] of toys.entries()){
    const q=await equip('1036'+i);
    assert.deepEqual(q.material,toy);assert.ok(q.claimed);
    const {r}=await attempt(x,a,q);assert.ok(r.replayed);assert.ok(!r.more);
  }
  assert.deepEqual(x.profile(a),after);assert.equal(ledger(x,a).length,5);
  const old=await equip(coat);x.setTime(x.now()+86400000);
  assert.equal((await post(x,a,answer(old,0))).data.code,'HAT_SKILL_EXPIRED');
  const next=await challenge(x,a,b,coat);
  assert.equal(next.claimed,false);assert.deepEqual(next.material,toys[0]);
  await B.join('1',1);assert.equal((await post(x,a,answer(next,0))).status,409);
  await A.join('1',1);assert.equal((await post(x,a,answer(next,0))).status,409);
  await attempt(x,a,await challenge(x,a,b,coat));
  assert.equal(ledger(x,a).length,5);assert.equal(x.profile(a).inventory.items.length,after.inventory.items.length+1);
});
