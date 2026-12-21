import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createStore} from '../server/store.mjs';
import {createApi} from '../server/api.mjs';
import {hashPassword} from '../server/auth.mjs';
let passwordHash;
async function fixture(t){
  let time=2000000000000,number=2500000;const notifications=[],store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++number)}),api=createApi({store,now:()=>time,rateLimits:false,onProfile:p=>notifications.push(p)}),server=createServer((req,res)=>api(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));
  server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;passwordHash??=await hashPassword('local-Profession-Test-12345');
  function user(name='学习盒子'){const p=store.createUser({name,passwordHash}),session=store.createSession(p.account);return {account:p.account,cookie:'box_session='+session.token};}
  async function request(user,path,{method='GET',body,headers={}}={}){const r=await fetch(origin+path,{method,headers:{...(user?{Cookie:user.cookie}:{}),...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
  const action=(user,body)=>request(user,'/api/professions/action',{method:'POST',body});t.after(async()=>{await new Promise(done=>server.close(done));store.close();});return {store,user,request,action,notifications,advance:ms=>time+=ms};
}
test('profession HTTP routes expose public catalog but private state/actions retain Cookie identity, origin and field validation',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('其他职业盒子');assert.equal((await x.request(null,'/api/professions/catalog')).status,200);assert.equal((await x.request(null,'/api/professions')).status,401);assert.equal((await x.action(null,{action:'start',courseId:'chef-food'})).status,401);
  assert.equal((await x.request(a,'/api/professions/action',{method:'POST',body:{action:'start',courseId:'chef-food'},headers:{Origin:'https://elsewhere.invalid'}})).status,403);
  assert.equal((await x.action(a,{action:'start',courseId:'chef-food',owner:b.account})).status,400);const own=(await x.request(a,'/api/professions?owner='+b.account)).body;assert.equal(own.professions.owner.account,a.account);assert.equal(own.profile.account,a.account);assert.equal(own.professions.active,null);
});
test('all ten cooking clips settle once per acknowledged segment even with concurrent finishes',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('旁观者'),receipts=new Set();let lastId;
  for(let lesson=0;lesson<10;lesson++){
    const start=await x.action(a,{action:'start',courseId:'chef-food'});assert.equal(start.status,200);
    assert.equal(start.body.session.lesson,lesson);assert.equal(start.body.profile.coins,3000+lesson*27);lastId=start.body.session.id;
    if(lesson===0){
      assert.equal((await x.action(a,{action:'finish',sessionId:lastId})).status,409);
      assert.equal((await x.action(b,{action:'finish',sessionId:lastId})).status,404);
      for(const extra of [{stars:2},{honor:99},{completed:10},{id:'71000030'}]){
        assert.equal((await x.action(a,{action:'finish',sessionId:lastId,...extra})).status,400);
      }
    }
    x.advance(8000);
    const results=await Promise.all([x.action(a,{action:'finish',sessionId:lastId}),x.action(a,{action:'finish',sessionId:lastId})]);
    assert.ok(results.every(r=>r.status===200));assert.equal(results.filter(r=>r.body.replayed).length,1);
    assert.equal(results[0].body.receiptId,results[1].body.receiptId);receipts.add(results[0].body.receiptId);
    const {outcome,profile}=results[0].body;
    assert.equal(outcome.completed,lesson+1);assert.equal(outcome.rewards.coins,27);assert.equal(outcome.rewards.honor,15);
    assert.equal(profile.coins,3000+(lesson+1)*27);assert.equal(profile.citizen.honor,(lesson+1)*15);
    assert.equal(x.store.getPublicPlayer(b.account,a.account).user.professions.find(c=>c.id==='chef').level,lesson===9?2:1);
  }
  assert.equal(receipts.size,10);
  const final=(await x.request(a,'/api/professions')).body;
  assert.equal(final.profile.coins,3270);
  const materials=[['三叶草','71000011',3],['三叶草','71000011',3],['彩色玻璃(碎)','71000008',3],['面团','71000030',3]];
  assert.deepEqual(final.profile.inventory.items,[...materials,...materials]);
  assert.equal(final.professions.careers.find(c=>c.id==='chef').level,2);
  assert.equal(final.professions.active,null);assert.equal(x.store.getProfile(b.account).coins,3000);
  const replay=await x.action(a,{action:'finish',sessionId:lastId});
  assert.equal(replay.body.receiptId,[...receipts].at(-1));assert.equal(x.store.getProfile(a.account).inventory.items.length,8);
  assert.ok(x.notifications.some(p=>p.account===a.account&&p.coins===3270));
});
test('HTTP stop and continue preserve real progress and free enrollment while future football courses remain locked',async t=>{
  const x=await fixture(t),a=x.user();assert.equal((await x.action(a,{action:'start',courseId:'football-stop'})).body.code,'COURSE_LOCKED');const session=(await x.action(a,{action:'start',courseId:'football-juggle',continuous:true})).body.session;
  const result=await x.action(a,{action:'stop',sessionId:session.id});assert.equal(result.body.professions.active,null);assert.equal(result.body.professions.continuous,true);const resume=await x.action(a,{action:'start',courseId:'football-juggle'});assert.equal(resume.body.profile.coins,3000);assert.equal(resume.body.session.lesson,0);assert.notEqual(resume.body.session.id,session.id);assert.equal((await x.action(a,{action:'finish',sessionId:session.id})).body.code,'LEARNING_CANCELLED');
});

test('足球进阶：停球→传球→任意球→带球→铲球→头球→射门，跨请求的进度、奖励、重放与职业等级一致',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('普通访客');
  const rows=(await x.request(null,'/api/professions/catalog')).body.courses.filter(o=>o.professionId==='football');
  assert.deepEqual(rows.map(r=>r.title),['颠球','停球','传球','任意球','带球','铲球','头球','射门']);
  const amounts=[6,5,5,5,5,5,5,5];
  assert.deepEqual(rows.map(o=>o.total),amounts);
  let balance=3000;
  for(const [i,row] of rows.entries()){
    if(i>=4){
      assert.equal(row.prerequisite,rows[i-1].id);assert.equal(row.source.title,'announcement');
      assert.equal(row.source.video,null);assert.deepEqual(row.materials,[]);
      assert.equal((await x.action(b,{action:'start',courseId:row.id})).status,409);
    }
    for(let k=0;k<amounts[i];k++){
      const start=await x.action(a,{action:'start',courseId:row.id});
      assert.equal(start.status,200);
      const body={action:'finish',sessionId:start.body.session.id};
      x.advance(180000);
      const rs=await Promise.all([x.action(a,body),x.action(a,body)]);
      const actual=rs.find(r=>!r.body.replayed)?.body,again=rs.find(r=>r.body.replayed)?.body;
      assert.ok(actual&&again);assert.equal(actual.receiptId,again.receiptId);
      const last=k===amounts[i]-1;
      if(i===0||last)balance+=27;
      assert.equal(actual.profile.coins,balance);assert.equal(again.profile.coins,balance);
      if(i>0)assert.deepEqual(actual.outcome.rewards.items,last?row.materials:[]);
      const level=i+1+Number(last);
      assert.equal(actual.professions.careers[0].level,level);
      if(i===3&&last){assert.equal(actual.profile.coins,3243);assert.equal(level,5);}
      if(i+1<rows.length)assert.equal(actual.professions.careers[0].courses[i+1].unlocked,last);
    }
  }
  const fresh=(await x.request(a,'/api/professions')).body;
  assert.equal(fresh.profile.coins,3351);
  assert.equal(fresh.professions.careers[0].level,9);
  assert.equal(x.store.getPublicPlayer(b.account,a.account).user.professions[0].level,9);
  assert.equal((await x.request(b,'/api/professions')).body.professions.careers[0].level,1);
});

test('小厨师进阶的五十段课程按本人的进度结算；其他人只能在名片上看到真实等级',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('小食客');
  const rows=(await x.request(null,'/api/professions/catalog')).body.courses.filter(c=>c.professionId==='chef');
  assert.equal(rows.length,9);
  for(const [i,row] of rows.entries()){
    for(let k=0;k<row.total;k++){
      const start=await x.action(a,{action:'start',courseId:row.id});
      assert.equal(start.status,200);x.advance(180000);
      const body={action:'finish',sessionId:start.body.session.id};
      const [r,s]=await Promise.all([x.action(a,body),x.action(a,body)]);
      assert.equal(r.status,200);assert.equal(s.status,200);
      assert.ok(r.body.receiptId&&r.body.receiptId===s.body.receiptId);
      assert.equal(Number(!!r.body.replayed)+Number(!!s.body.replayed),1);
      if(i>0)assert.deepEqual(r.body.outcome.rewards.items,k===4?row.materials:[]);
    }
    const seen=x.store.getPublicPlayer(b.account,a.account).user.professions.find(c=>c.id==='chef');
    assert.equal(seen.level,i+2);assert.equal(seen.courses,undefined);
  }
  assert.equal((await x.action(b,{action:'start',courseId:rows.at(-1).id})).status,409);
  const final=(await x.request(a,'/api/professions')).body;
  assert.equal(final.profile.coins,3486);
  assert.equal(final.profile.inventory.items.filter(o=>o[1]==='71000033').length,2);
  assert.deepEqual(final.professions.careers[1].courses.map(o=>o.completed),[10,5,5,5,5,5,5,5,5]);
});

test('职业帽须本人明确领取，游戏服不通过警察赠礼发厨师帽；只从背包选择后才佩戴',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('客人');
  const read=async()=> (await x.request(a,'/api/professions')).body;
  const rows=(await x.request(null,'/api/professions/catalog')).body;
  assert.equal(rows.hats.length,5);
  assert.equal((await x.request(a,'/api/claims',{method:'POST',body:{claim:'police'}})).status,409);
  const claim=hatId=>x.action(a,{action:'claimHat',hatId});
  assert.equal((await claim('10318')).status,409);
  const {fleaItemDescriptor}=await import('../server/flea-catalog.mjs');
  const {practiceSolution}=await import('../server/profession-practice.mjs');
  for(const row of rows.courses){
    for(let k=0;k<row.total;k++){
      const started=await x.action(a,{action:'start',courseId:row.id});x.advance(180000);
      const response=await x.action(a,{action:'finish',sessionId:started.body.session.id,
        ...(row.practice?{choice:practiceSolution(row.id,k).choice}:{})});
      assert.equal(response.status,200);assert.equal(response.body.outcome.completed,k+1);
    }
    const cap=rows.hats.find(h=>h.courseId===row.id);if(!cap)continue;
    const before=(await read()).profile;
    assert.ok(!before.inventory.caps.some(r=>r[0]===cap.id));
    const pair=await Promise.all([claim(cap.id),claim(cap.id)]);
    assert.deepEqual(pair.map(r=>r.status),[200,200]);
    assert.equal(pair.filter(r=>!r.body.replayed).length,1);
    assert.equal(pair[0].body.receiptId,pair[1].body.receiptId);
    const after=(await read()).profile;
    assert.deepEqual(after.outfit,before.outfit);assert.equal(after.coins,before.coins);
    assert.equal(after.inventory.caps.length,before.inventory.caps.length+1);
    assert.equal(fleaItemDescriptor('caps',after.inventory.caps.at(-1)),null);
    const worn=await x.request(a,'/api/profile',{method:'PATCH',body:{outfit:{hat:cap.id}}});
    assert.equal(worn.status,200);assert.equal(worn.body.profile.outfit.hat,cap.id);
    const seen=x.store.getPublicPlayer(b.account,a.account).user;
    assert.equal(seen.outfit.hat,cap.id);assert.equal(seen.hats,undefined);
  }
  const final=await read();
  assert.deepEqual(final.profile.inventory.caps.map(r=>r[0]),rows.hats.map(h=>h.id));
  assert.ok(final.professions.hats.every(h=>h.status==='owned'));
  assert.equal((await x.request(b,'/api/professions')).body.profile.inventory.caps.length,0);
});

test('实习通过 HTTP 完成、并发结算和跨账号查看，非本人只有职业等级',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('伙伴');
  const units=(await x.request(null,'/api/professions/catalog')).body.courses.filter(c=>c.practice);
  assert.equal(units.length,9);assert.doesNotMatch(JSON.stringify(units),/"(?:choice|why|review)":/);
  for(const q of units.flatMap(unit=>unit.lessons))for(const url of q.images||[]){
    assert.ok(url.startsWith('/legacy/'));assert.ok(existsSync('public'+url),url);
  }
  const first=(await x.request(a,'/api/professions')).body.profile;
  let last;
  for(const [i,choice] of [0,1,2,1,0].entries()){
    const {session}= (await x.action(a,{action:'start',courseId:'angel-care'})).body;
    const body={action:'finish',sessionId:session.id,choice};
    assert.equal((await x.action(b,body)).status,404);
    assert.equal((await x.action(a,{action:'finish',sessionId:session.id})).status,400);
    assert.equal((await x.action(a,{...body,choice:(choice+1)%3})).body.practiceCorrect,false);
    const [r,s]=await Promise.all([x.action(a,body),x.action(a,body)]);
    assert.equal(r.status,200);assert.equal(s.status,200);assert.equal(r.body.receiptId,s.body.receiptId);
    assert.notEqual(!!r.body.replayed,!!s.body.replayed);
    assert.equal(r.body.outcome.completed,i+1);last=r.body;
  }
  assert.equal(last.profile.coins,first.coins+27);
  const seen=x.store.getPublicPlayer(b.account,a.account).user.professions.find(c=>c.id==='angel');
  assert.deepEqual(seen,{id:'angel',name:'白衣小天使',level:2});
  assert.equal(last.professions.careers[3].courses[0].review.length,5);
  assert.equal((await x.action(b,{action:'start',courseId:'angel-kit'})).status,409);
  assert.equal((await x.action(a,{action:'start',courseId:'angel-kit'})).status,200);
});

test('职业开课按小节校验，双端并发开课扣一次，过时的开始请求不能吃掉下一点',async t=>{
  const x=await fixture(t),u=x.user(),v=x.user('小厨师'),start={action:'start',courseId:'chef-food',lesson:0};
  const [a,b]=await Promise.all([x.action(u,start),x.action(u,start)]);
  assert.equal(a.status,200);assert.equal(b.status,200);
  assert.equal(a.body.session.id,b.body.session.id);
  assert.equal(a.body.professions.vitality.value,19);assert.equal(b.body.professions.vitality.value,19);
  x.advance(8000);assert.equal((await x.action(u,{action:'finish',sessionId:b.body.session.id})).status,200);
  assert.equal((await x.action(u,start)).status,409);
  assert.equal((await x.request(u,'/api/professions')).body.professions.vitality.value,19);
  assert.equal((await x.request(v,'/api/professions')).body.professions.vitality.value,20);
  const pub=await x.request(v,'/api/players/'+u.account+'/public');
  assert.equal(pub.status,200);assert.doesNotMatch(JSON.stringify(pub.body),/vitality|prepaid|recoveryMs/);
});

test('公民活力购买只花指定盒晶，核对数量、账户、会话和时间；并发及断线重试不重复扣',async t=>{
  const x=await fixture(t),a=x.user(),b=x.user('第二用户');
  const send=(body,u=a)=>x.action(u,body),balance=u=>x.store.getBoxCrystals(u.account).boxCrystals.balance;
  const charge=u=>x.store.exchangeBoxCrystals(u.account,{requestId:randomUUID(),coinsPerCrystal:1000,quantity:3});
  const read=()=>x.store.getProfessions(a.account).professions,quote=()=>read().vitality.refill;
  const start=async()=>{const r=await send({action:'start',courseId:'chef-food'});assert.equal(r.status,200);return r.body.session.id;};
  const finish=async sessionId=>{x.advance(8000);assert.equal((await send({action:'finish',sessionId})).status,200);};
  const buy=()=>({action:'refill',ticket:quote().ticket,price:1,currency:'crystals',requestId:randomUUID()});
  assert.equal(quote(),null);
  const id=await start(),first=buy();
  assert.equal((await send(first)).status,409);assert.equal(balance(a),0);
  charge(a);charge(b);
  assert.equal((await send(first)).status,409);assert.equal(balance(a),3);
  await finish(id);await finish(await start());
  assert.equal(quote().quantity,2);assert.equal((await send(first)).status,409);
  const valid=buy();
  for(const bad of [{price:0},{currency:'coins'},{requestId:'oops'},{quantity:20},{ticket:'wrong'},{account:b.account}]){
    assert.equal((await send({...valid,...bad})).status,400);
  }
  assert.equal((await send(valid,b)).status,409);assert.equal(balance(b),3);
  assert.equal(balance(a),3);assert.equal(read().vitality.value,18);
  const [r,s]=await Promise.all([send(valid),send(valid)]);
  assert.equal(r.status,200);assert.equal(s.status,200);assert.notEqual(r.body.replayed,s.body.replayed);
  assert.equal(r.body.receipt.id,s.body.receipt.id);assert.equal(r.body.receipt.crystalsSpent,1);
  assert.equal(r.body.boxCrystals.balance,2);assert.equal(r.body.boxCrystals.mallPoints,0);
  assert.equal(r.body.profile.coins,54);assert.equal(r.body.professions.vitality.value,20);
  assert.equal(quote(),null);assert.equal(balance(a),2);
  assert.equal((await send({...valid,requestId:randomUUID()})).status,409);
  await finish(await start());const next=buy();
  assert.equal((await send({...next,requestId:valid.requestId})).status,409);
  assert.equal((await send(valid)).body.professions.vitality.value,19);
  x.advance(180000);assert.equal((await send(next)).status,409);
  assert.equal(balance(a),2);assert.equal(read().vitality.value,20);
  x.advance(86400000);assert.equal((await send(valid)).body.receipt.id,r.body.receipt.id);assert.equal(balance(a),2);
});

test('小赛车手按车库实况模拟，不代玩家领车、训练或开赛；运动记录与名片分开',async t=>{
  const x=await fixture(t),a=x.user().account,b=x.user('好友').account;
  const garage=()=>x.store.getGarage(a).garage;
  const before=garage(),lessons=x.store.professionCatalog().courses.find(row=>row.id==='racer-garage').lessons;
  for(const [i,name] of ['苹果车','简易工具箱','LV2','基础训练','0 把'].entries()){
    const {session}=x.store.professionAction(a,{action:'start',courseId:'racer-garage'});
    const {outcome}=x.store.professionAction(a,{action:'finish',sessionId:session.id,choice:lessons[i].choices.indexOf(name)});
    assert.equal(outcome.completed,i+1);
  }
  const view=x.store.getProfessions(a).professions;
  assert.deepEqual(view.citizen.daily,{sport:5,skill:0,care:0});
  assert.deepEqual(view.careers[4].courses.map(c=>c.unlocked),[true,true,false]);
  assert.deepEqual(x.store.getPublicPlayer(b,a).user.professions[4],{id:'racer',name:'小赛车手',level:2});
  assert.deepEqual(garage(),before);
});
