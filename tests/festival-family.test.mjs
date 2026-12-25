import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {solve} from './helpers/festival-solutions.mjs';
import counter from './helpers/scene-counter.cjs';

const wrap=n=>[n,2,1,3,0,4],round=n=>[n,3,2,1,0,3];
const meal=[2,1,3,0],lights=[3,0,0,3];
function feast(t){
  const x=sceneActivity(t),{store}=x,p=x.player('团团','newYearPlaza'),{account:id,context:ctx}=p;
  const read=()=>store.getFamilyFeast(id,ctx).family;
  const book=()=>store.getFestival(id,ctx).festival;
  const cmd=(action,selection=[])=>({action,selection,ticket:read().ticket,requestId:randomUUID()});
  const send=b=>store.familyFeastAction(id,b,ctx);
  const act=(...args)=>send(cmd(...args));
  const old=j=>store.festivalAction(id,solve(book().chapters[2].steps[j],2,j),ctx);
  const stock=()=>p.profile().inventory.items.filter(row=>row[1]==='71000037').length;
  const dumplings=()=>[0,2,1].map(n=>act('wrap',wrap(n)));
  const sweets=()=>[2,1,0].map(n=>act('sweet',round(n)));
  return {...x,id,p,ctx,book,read,cmd,act,send,old,stock,dumplings,sweets};
}

test('团圆饭由三种饺子、三种汤圆、布菜和成对灯笼组成，第一、三、四步各得一份白菜，重玩只换摆法',t=>{
  const {p,store,id,ctx,book,read,act,stock,dumplings,sweets,old}=feast(t);
  const before=p.profile(),untouched=book();
  assert.equal(read().step,0);assert.deepEqual(read().stamps,[false,false,false,false]);
  const trays=dumplings();
  assert.deepEqual(trays.map(r=>r.receipt.changed),[false,false,true]);
  assert.deepEqual(read().wraps,[0,2,1]);assert.equal(read().task,'sweet');assert.equal(stock(),1);
  assert.equal(old(0).receipt.changed,false);assert.equal(stock(),1);
  sweets();assert.equal(stock(),1);assert.deepEqual(read().stamps,[true,true,false,false]);
  assert.equal(act('serve',meal).receipt.changed,true);assert.equal(stock(),2);
  assert.equal(book().hats[2].status,'locked');
  assert.equal(act('hang',lights).receipt.changed,true);assert.equal(stock(),3);
  const end=read(),f=book();assert.equal(end.step,4);assert.equal(end.completed,1);
  assert.deepEqual(end.places,meal);assert.deepEqual(end.lights,lights);assert.deepEqual(f.family,{step:4,completed:1});
  assert.equal(f.hats[2].craft.status,'ready');assert.equal(f.hats[2].name,'小小财神');
  for(const i of [0,1,3,4])assert.deepEqual(f.chapters[i],untouched.chapters[i]);
  const hat=f.hats[2],selection=f.chapters[2].steps.filter(row=>row.reward).map(row=>row.ticket);
  const crafted=store.festivalAction(id,{action:'craftHat',requestId:randomUUID(),ticket:hat.craft.ticket,selection,hatId:hat.id},ctx);
  assert.equal(crafted.receipt.changed,true);assert.equal(stock(),3);
  const already=store.festivalAction(id,{action:'craftHat',requestId:randomUUID(),ticket:hat.craft.ticket,selection,hatId:hat.id},ctx);
  assert.equal(already.receipt.changed,false);assert.equal(p.profile().inventory.caps.filter(c=>c[0]===hat.id).length,1);
  const done=p.profile();act('again');assert.equal(read().step,0);assert.ok(read().stamps.every(Boolean));
  assert.ok(book().chapters[2].steps.every(row=>row.done));
  dumplings();sweets();act('serve',[2,0,3,1]);act('hang',[2,1,1,2]);
  assert.equal(read().completed,2);assert.equal(done.coins,before.coins);
  assert.deepEqual(p.profile(),done);assert.equal(book().hats[2].status,'owned');
});

test('新旧两条路线交错也只发一次，旧角色和半途退出者可重开同一存档继续',t=>{
  const {old,book,read,act,cmd,stock,send,dumplings,sweets,filename,now,id,actors,ctx}=feast(t);
  const stale=cmd('wrap',wrap(1));old(0);
  assert.throws(()=>send(stale),{code:'FAMILY_STALE'});
  assert.equal(read().step,0);assert.deepEqual(read().stamps,[true,false,false,false]);
  dumplings();sweets();assert.equal(stock(),1);
  assert.equal(old(2).receipt.changed,true);assert.equal(stock(),2);
  assert.equal(act('serve',meal).receipt.changed,false);
  assert.equal(old(3).receipt.changed,true);const last=cmd('hang',lights);
  const other=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    assert.deepEqual(other.getFamilyFeast(id,ctx).family,read());
    const pair=other.familyFeastAction(id,last,ctx);assert.equal(pair.receipt.changed,false);
    assert.deepEqual(send(last).receipt,pair.receipt);assert.ok(send(last).replayed);
    assert.equal(stock(),3);assert.equal(book().hats[2].status,'ready');
  }finally{other.close();}
});

test('包错边、馅重复、圈没闭合、盘子不全、两边不配对都不能过关',t=>{
  const {read,act,stock}=feast(t);
  const invalid=(action,a)=>assert.throws(()=>act(action,a),{code:'FAMILY_INPUT'});
  invalid('hang',lights);invalid('again',[]);
  for(const a of [[0,2,0,1,3,4],[0,2,1,3,0,0],[2,2,1,3,0],[2,2,1,3,0,5],wrap(3),wrap('2'),wrap(0.5)])invalid('wrap',a);
  act('wrap',wrap(1));assert.throws(()=>act('wrap',wrap(1)),{code:'FAMILY_FILLING'});
  act('wrap',[0,2,3,4,1,0]);act('wrap',wrap(2));
  for(const a of [[1,0,1,2,3,2],[1,1,0,1,2,1],[1,0,2,0,2,0],[1,0,1,2,3,4]])invalid('sweet',a);
  act('sweet',[0,0,1,2,3,0]);act('sweet',round(1));act('sweet',round(2));
  for(const a of [[1,2,3,0],[2,0,3,0],[2,0,3,4],meal.slice(1)])invalid('serve',a);
  act('serve',meal);
  for(const a of [[0,0,0,0],[2,1,1,0],[0,1,2,0],[4,1,1,4]])invalid('hang',a);
  assert.equal(read().step,3);assert.equal(stock(),2);
});

test('年货满仓或写收据中断，整步撤销，保留已包好的两只',t=>{
  const {db,p,id,act,read,send,cmd,stock}=feast(t);
  act('wrap',wrap(1));act('wrap',wrap(0));
  const start=p.profile(),req=cmd('wrap',wrap(2)),before=read();
  const write=db.prepare('UPDATE users SET profile=? WHERE account=?');
  const full=structuredClone(start);full.inventory.items=Array(500).fill(['红枣','71000035',3]);
  write.run(JSON.stringify(full),id);assert.throws(()=>send(req),{code:'FAMILY_FULL'});
  assert.deepEqual(read(),before);write.run(JSON.stringify(start),id);
  db.exec("CREATE TRIGGER busy BEFORE INSERT ON festival_family_receipts BEGIN SELECT RAISE(ABORT,'busy'); END");
  assert.throws(()=>send(req),/busy/);assert.deepEqual(p.profile(),start);assert.deepEqual(read(),before);
  db.exec('DROP TRIGGER busy');assert.equal(send(req).receipt.changed,true);assert.equal(stock(),1);
  assert.equal(send(req).replayed,true);assert.equal(stock(),1);
});

test('合家欢乐只接受本场本人的选择，同一张收据并发、变更选择和换站都不重复做菜',async t=>{
  const x=feast(t),{player,p,read,cmd,send}=x,other=player('圆圆','newYearPlaza'),api=await activityApi(t,x);
  const path='family-feast/action',req=cmd('wrap',wrap(0)),stale=cmd('wrap',wrap(1));
  assert.equal((await api(null,'family-feast')).status,401);
  assert.deepEqual((await api(p,'family-feast')).family,read());
  assert.equal((await api(p,path,req,'https://other.invalid')).status,403);
  assert.equal((await api(other,path,req)).status,409);
  for(const patch of [{changed:true},{stamps:[]},{server:1},{requestId:'?'},{selection:null},{ticket:undefined}]){
    assert.equal((await api(p,path,{...req,...patch})).status,400);
  }
  const replies=await Promise.all([api(p,path,req),api(p,path,req)]);
  assert.deepEqual(replies.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(replies[0].receipt,replies[1].receipt);
  assert.equal((await api(p,path,stale)).status,409);
  assert.throws(()=>send({...req,selection:wrap(2)}),{code:'FAMILY_CONFLICT'});
  p.visit('1');assert.throws(()=>read(),{code:'FESTIVAL_ROOM'});assert.throws(()=>send(req),{code:'FESTIVAL_ROOM'});
  p.visit('newYearPlaza',20);assert.throws(()=>send(req),{code:'FAMILY_CONFLICT'});
  p.visit('newYearPlaza');assert.equal(send(req).replayed,true);assert.deepEqual(read().wraps,[0]);
});


test('团圆饭面板逐只装盘、两种方向搓圆、摆菜取回、配灯、再做一桌，领取白菜后才通知背包',async t=>{
  const {p,store,id,ctx,send,stock}=feast(t);
  const c=counter('family-feast','newYearPlaza','',{},p.profile());
  assert.equal(c.requests[0].url,'/api/family-feast');
  const press=s=>{const b=c.btn(s);assert.ok(b&&!b.disabled,s+' 应能操作');b.click();};
  const act=async s=>{press(s);const req=c.requests.at(-1);assert.equal(req.url,'/api/family-feast/action');await c.reply(send(req.body));};
  await c.reply(store.getFamilyFeast(id,ctx));
  for(const label of ['猪肉馅','白菜馅','韭菜馅']){
    assert.ok(c.btn(label).disabled);press('擀面皮');press(label);
    press('捏右褶');assert.ok(c.btn('饺子装盘').disabled);
    for(const n of ['中间','右褶','左褶','右边','左边'])press('捏'+n);
    await act('饺子装盘');
  }
  assert.match(c.byId('hint').textContent,/白菜 ×1/);assert.equal(c.adopted.length,1);
  for(const label of ['花生馅','红豆馅','黑芝麻馅']){
    press(label);
    for(const n of label==='花生馅'?['右','上','左','下','右']:['左','上','右','下','左'])press('搓到'+n);
    await act('放进甜碗');
  }
  assert.equal(c.adopted.length,1);press('饺子');press('上席');assert.match(c.byId('hint').textContent,/鱼放上席/);
  for(const b of ['汤圆','左席','饺子','右席','八宝饭','下席','鲫鱼','上席'])press(b);
  press('下席');assert.ok(c.btn('开席').disabled);press('下席');await act('开席');
  for(const b of ['福字灯','左外侧','鲤鱼灯','右外侧','春字灯','左内侧','春字灯','右内侧'])press(b);
  assert.ok(c.btn('点亮花灯').disabled);press('福字灯');press('右外侧');await act('点亮花灯');
  assert.ok(c.btn('小小财神'));assert.equal(c.adopted.length,3);assert.equal(stock(),3);
  press('再摆一桌');press('再想想');press('再摆一桌');await act('确定');
  assert.equal(c.byId('counts').textContent,'白菜 3 / 3');assert.ok(c.btn('擀面皮'));
  press('去年货铺');assert.equal(c.messages[0].destination,'food');assert.equal(c.messages[0].target.account,id);
});

test('客户端拒绝错单、串站、少物品和虚报的白菜，丢回执后仍按原请求核对',async t=>{
  const {p,store,id,ctx,send,act,stock}=feast(t);
  act('wrap',wrap(0));act('wrap',wrap(1));
  const c=counter('family-feast','newYearPlaza','',{},p.profile());
  const load=()=>store.getFamilyFeast(id,ctx);
  const malformed=load();malformed.family.wraps=[0,0];await c.reply(malformed);
  assert.ok(!c.btn('擀面皮'));c.btn('刷新').click();await c.reply(load());
  for(const s of ['擀面皮','白菜馅','捏中间','捏右褶','捏右边','捏左褶','捏左边','饺子装盘'])c.btn(s).click();
  const first=c.requests.at(-1).body;
  for(const change of [r=>r.family.stamps[0]=false,r=>r.receipt.server=20,r=>r.receipt.changed=false,
    r=>r.receipt.selection[0]=1,r=>r.profile.inventory.items.pop(),r=>r.family.rev+=1]){
    assert.deepEqual(c.requests.at(-1).body,first);
    const data=send(first);change(data);await c.reply(data);
    assert.equal(c.adopted.length,0);assert.ok(!c.btn('黑芝麻馅'));c.btn('核对收据').click();
  }
  await c.reply(send(first));assert.ok(c.btn('黑芝麻馅'));assert.equal(stock(),1);assert.equal(c.adopted.length,1);
  c.btn('新年特辑').click();assert.equal(c.messages[0].destination,'festival');
});

test('特辑和年货铺都能到团圆饭，完桌后能按同一章的旧年货记录直接去做小小财神',async t=>{
  const {p,id,store,ctx,dumplings,sweets,act}=feast(t);
  const enter=async(hash,button)=>{
    const c=counter('festival','newYearPlaza',hash,{},p.profile());
    await c.reply(store.getFestival(id,ctx));c.btn(button).click();
    assert.equal(c.messages[0].destination,'family');assert.equal(c.messages[0].rule,'spring');
  };
  await enter('#special','合家欢乐');await enter('#family','摆团圆饭');
  dumplings();sweets();act('serve',meal);act('hang',lights);
  const page=counter('family-feast','newYearPlaza','',{},p.profile());
  await page.reply(store.getFamilyFeast(id,ctx));page.btn('小小财神').click();
  assert.equal(page.messages[0].destination,'craft');
  const c=counter('festival','newYearPlaza','#familyHat',{},p.profile());
  await c.reply(store.getFestival(id,ctx));assert.ok(c.btn('打造小小财神'));
});
