import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {yardDay} from '../server/home-growth.mjs';
import counter from './helpers/scene-counter.cjs';

function setup(t){
  const x=sceneActivity(t),{store,player,actors}=x;
  const a=player('太阳芽','townHall'),b=player('云宝宝','townHall');
  const view=(p=a)=>store.getMedals(p.account,p.context);
  const act=(body,p=a)=>store.medalsAction(p.account,body,p.context);
  const cmd=(action,id,p=a)=>({action,id,ticket:view(p).wall.ticket,requestId:randomUUID()});
  const read=(p=a,id='rules')=>store.readArticle(p.account,{publication:'hall',id},p.context);
  const card=(p=a)=>store.getPublicPlayer(p===a?b.account:a.account,p.account).user;
  const home=(p,o=p)=>{
    store.savePosition(p.account,{server:1,scene:'home',visitOwner:o.account});
    actors.set(p.account,{account:p.account,sessionId:p.context.sessionId,server:1,owner:o.account,scene:'home'});
  };
  function pollinate(){
    const yard=(p,action,data={})=>store.yardAction(p.account,{action,day:yardDay(x.now()),owner:actors.get(p.account).owner,...data},p.context);
    store.respondFriend(b.account,store.requestFriend(a.account,b.account).request.id,'accept');
    for(const p of [a,b]){home(p);yard(p,'claimBee');yard(p,'claimShare');}
    home(a,b);store.updateProfile(a.account,{outfit:{hat:'share'}});yard(a,'exchange',{partner:b.account});
    yard(b,'nurture',{level:0});store.updateProfile(a.account,{outfit:{hat:'bee'}});yard(a,'pollinate');
  }
  return {...x,a,b,view,act,cmd,read,card,pollinate,home};
}
const row=(data,id)=>data.wall.rows.find(r=>r.id===id);
const id='50005';

test('荣誉墙 · 守则原文、任务旧记录、只点目录、真实交换与本人授粉各自判定',t=>{
  const {a,b,store,read,view,act,cmd,pollinate,db}=setup(t);
  assert.equal(store.getMissions(a.account).missions.medalCount,0);
  store.getReader(a.account,'hall',a.context);read(a,'protection');
  assert.equal(row(view(),id).eligible,false);assert.throws(()=>act(cmd('claim',id)),e=>e.status===409);
  const rev=a.profile().revision;
  assert.equal(read().advanced,false);assert.equal(row(view(),id).eligible,true);
  assert.equal(a.profile().revision,rev);
  b.mission('1022',1);assert.equal(read(b).advanced,true);
  db.prepare('DELETE FROM medal_wall WHERE account=?').run(b.account);
  assert.equal(row(view(b),id).eligible,true);
  pollinate();
  for(const p of [a,b])assert.equal(row(view(p),'50004').eligible,true);
  assert.equal(row(view(),'50006').eligible,true);assert.equal(row(view(b),'50006').eligible,false);
  assert.throws(()=>act(cmd('claim','50006',b),b),e=>e.status===409);
  const inventory=a.profile().inventory;
  for(const key of ['50004','50006'])act(cmd('claim',key));
  assert.deepEqual(a.profile().inventory.items,inventory.items);
  assert.equal(store.getMissions(a.account).missions.medalCount,2);
});
test('荣誉墙 · 领取和佩戴分开，重复请求、旧票、不同盒号、名片与隐私',async t=>{
  const x=setup(t),{a,b,cmd,card,read,store}=x,events=[];
  const request=await activityApi(t,x,{onProfile:p=>events.push(p.revision)});
  const post=body=>request(a,'medals/action',body);
  assert.equal((await request(null,'medals')).status,401);
  assert.equal((await request(a,'medals?account=1')).status,400);
  const before=a.profile();
  read();read(b);
  const claim=cmd('claim',id);
  for(const patch of [{id:'50019'},{action:'push'},{qty:1},{ready:true},{account:b.account},{requestId:null}])
    assert.equal((await post({...claim,...patch})).status,400);
  assert.equal((await post(cmd('wear',id))).status,409);
  assert.equal((await request(b,'medals/action',claim)).status,409);
  assert.equal((await request(a,'medals')).wall.ticket,claim.ticket);
  assert.equal(card().progress.medals,undefined);assert.equal(events.length,0);
  const both=await Promise.all([post(claim),post(claim)]);
  assert.ok(both.every(s=>s.status===200&&s.wall.rows.find(r=>r.id===id).owned));
  assert.equal(both.filter(s=>s.replayed).length,1);
  assert.equal((await post({...claim,action:'wear'})).status,409);
  assert.equal((await post(cmd('claim',id))).status,409);
  assert.equal((await post({...claim,requestId:randomUUID()})).status,409);
  const wear=cmd('wear',id);
  assert.equal((await post(wear)).wall.worn,id);
  assert.deepEqual(card().progress.medals,[{id,name:'公民勋章',worn:true}]);
  assert.equal((await post(cmd('remove',id))).wall.worn,'');
  assert.equal((await post(wear)).status,409);
  assert.equal(card().progress.medals[0].worn,false);
  assert.equal(a.profile().coins,before.coins);assert.deepEqual(a.profile().citizen,before.citizen);
  assert.equal(events.length,3);
  assert.throws(()=>store.updateProfile(a.account,{medal:id}));
  const old=cmd('wear',id);a.visit('1');assert.equal((await post(old)).status,409);
});
test('荣誉墙 · 旧勋章不丢失，未知条目和只有佩戴标记的不公开、不计数',t=>{
  const {a,db,card,view,store,act,cmd}=setup(t);
  const p=a.profile();p.medal='50004';p.inventory.medals=[[50005,'旧名'],['50005','副本'],null,50006,'?'];
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),p.account);
  assert.equal(view().wall.worn,'');assert.equal(store.getMissions(a.account).missions.medalCount,2);
  assert.deepEqual(card().progress.medals.map(v=>v.id).sort(),[id,'50006']);
  act(cmd('wear','50006'));
  assert.deepEqual(a.profile().inventory.medals,p.inventory.medals);
});
test('荣誉墙 · 客户端不自动领取，重试和过期页面不能改变当前装扮',async t=>{
  const {a,read,view,act}=setup(t);
  read();
  const ui=counter('medals','townHall','',{},a.profile());
  assert.equal(ui.requests[0].url,'/api/medals');
  await ui.reply(view());const claim=ui.btn('领取公民勋章');assert.ok(claim);
  claim.click();claim.click();assert.equal(ui.requests.length,2);
  await ui.reply(act(ui.requests.at(-1).body));assert.equal(ui.adopted.length,1);
  const wear=ui.btn('佩戴公民勋章');wear.click();
  const original=ui.requests.at(-1).body;act(original);
  ui.pending.shift().reject(Error('离线'));await new Promise(r=>setImmediate(r));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,original);
  await ui.reply(act(original));assert.equal(ui.adopted.at(-1).medal,id);
  const remove=ui.btn('摘下公民勋章');assert.ok(remove);
  ui.owner.scene='1';ui.events['box:scenechanged']();remove.click();wear.click();assert.equal(ui.requests.length,4);
});

test('龙虎勋章 · 实际交仓与加油跨站累计，不能借用队友成绩或领取另一队勋章',async t=>{
  const {a,b,player,view,act,cmd,card,store,db}=setup(t);
  const c=player('小木屋','1');
  const rally=(p,action)=>store.rallyAction(p.account,{
    ticket:store.getRally(p.account,p.context).rally.ticket,requestId:randomUUID(),action
  },p.context);
  const cheer=p=>store.energyAction(p.account,{
    ticket:store.getEnergy(p.account,p.context).energy.ticket,requestId:randomUUID(),action:'cheer'
  },p.context);
  const claim=(p,key)=>act(cmd('claim',key,p),p);
  assert.deepEqual(view().wall.camp,{side:0,delivered:0,given:0});
  assert.throws(()=>claim(a,'50000'),e=>e.code==='MEDAL_CLAIM');
  rally(c,'dragon');
  for(const [p,side,key,other,scene] of [[a,'dragon','50002','50001','snowMount'],[b,'tiger','50001','50002','treeHouse']]){
    p.visit('1');rally(p,side);
    const profile=p.profile();
    profile.inventory.items.push(['油桶','16025',3],['油桶','16025',3]);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
    p.visit(scene);rally(p,'gather');p.visit(side+'Tent');
    const stale=cmd('claim','50000',p);
    assert.equal(row(view(p),'50000').eligible,false);
    if(p===a)rally(p,'deliver');else cheer(p);
    assert.throws(()=>act(stale,p),e=>e.code==='MEDAL_STALE');
    assert.equal(row(view(p),'50000').eligible,true);
    claim(p,'50000');
    if(p===a)cheer(p);else rally(p,'deliver');
    assert.throws(()=>claim(p,key),e=>e.code==='MEDAL_CLAIM');
    p.visit(side+'Tent',2);cheer(p);
    assert.equal(row(view(p),key).eligible,true);
    assert.equal(row(view(p),other).eligible,false);
    assert.throws(()=>claim(p,other),e=>e.code==='MEDAL_CLAIM');
    const before=p.profile(),body=cmd('claim',key,p);
    act(body,p);assert.equal(act(body,p).replayed,true);
    assert.throws(()=>claim(p,key),e=>e.code==='MEDAL_CLAIM');
    act(cmd('wear',key,p),p);
    assert.deepEqual(p.profile().inventory.items,before.inventory.items);
    assert.deepEqual(p.profile().inventory.medals,['50000',key]);
    assert.equal(p.profile().coins,before.coins);
    assert.equal(card(p).progress.medals.find(m=>m.worn).id,key);
    assert.equal(card(p).progress.camp,undefined);
    assert.equal(store.getMissions(p.account).missions.medalCount,2);
  }
  assert.equal(row(view(c),'50000').eligible,false);
  assert.equal(row(view(c),'50002').eligible,false);
  assert.deepEqual(view(c).wall.camp,{side:1,delivered:0,given:0});
});

test('龙虎勋章 · 荣誉墙分册，佩戴后不跳页；切页后老按钮无效，另一队不出现领取操作',async t=>{
  const {a,view,act,db}=setup(t);
  db.prepare("INSERT INTO rally_camp VALUES(?,1,0,0,1,1,'{}')").run(a.account);
  db.prepare("INSERT INTO rally_energy VALUES(?,0,0,2,1,'{}')").run(a.account);
  const ui=counter('medals','townHall','',{},a.profile());
  await ui.reply(view());
  const stale=ui.btn('读公民守则');
  ui.btn('龙虎勋章').click();stale.click();
  assert.equal(ui.messages.length,0);
  assert.match(ui.byId('hint').textContent,/龙队.*交仓 1 份.*加油 2 次/);
  assert.ok(!ui.btn('领取威虎勋章'));
  for(const label of ['领取傲龙勋章','佩戴傲龙勋章']){
    ui.btn(label).click();await ui.reply(act(ui.requests.at(-1).body));
  }
  assert.ok(ui.btn('摘下傲龙勋章'));
  ui.btn('公民勋章册').click();assert.ok(ui.btn('读公民守则'));
  ui.btn('龙虎勋章').click();ui.btn('龙争虎斗').click();
  assert.equal(ui.messages.at(-1).destination,'rally');
  const second=counter('medals','townHall','#rally',{},a.profile());
  await second.reply(view());assert.ok(second.btn('摘下傲龙勋章'));
});

test('荣誉墙装扮：免费预览、原票核对、公开名片只含已保存编号；旧票和误用家具均不落盘',async t=>{
  const x=setup(t),{a,b,store,view,card,read,cmd,act}=x;
  const api=await activityApi(t,x),post=body=>api(a,'medals/action',body);
  read();act(cmd('claim','50005'));act(cmd('wear','50005'));
  const p=a.profile(),initial=view().wall.ticket;
  const look={paper:'56001',trim:'53004'};
  const input={action:'decorate',requestId:randomUUID(),ticket:initial,...look};
  assert.equal(card().progress.honorWall,undefined);
  for(const patch of [{paper:'56004'},{paper:56002},{paper:'53004'},{trim:'56001'},{trim:'53006'},
    {trim:'constructor'},{trim:null},{id:'50005'},{prices:[]},{action:'wear'}]){
    assert.equal((await post({...input,...patch})).status,400);
  }
  assert.equal((await api(b,'medals/action',input)).status,409);
  assert.equal(a.profile().revision,p.revision);
  const [a1,a2]=await Promise.all([post(input),post(input)]);
  assert.notEqual(a1.replayed,a2.replayed);
  assert.deepEqual(a1.wall.look,look);assert.equal(a1.wall.worn,'50005');
  assert.equal(a.profile().revision,p.revision+1);assert.equal(a.profile().coins,p.coins);
  assert.deepEqual(a.profile().inventory,p.inventory);
  assert.deepEqual(card().progress.honorWall,look);assert.equal(card(b).progress.honorWall,undefined);
  assert.equal((await post({...input,trim:'53005'})).code,'MEDAL_CONFLICT');
  assert.equal((await post({...input,requestId:randomUUID()})).code,'MEDAL_STALE');
  const save=patch=>post({...input,ticket:view().wall.ticket,requestId:randomUUID(),...patch});
  assert.equal((await save({})).code,'MEDAL_SAME');
  assert.deepEqual((await save({trim:'',paper:'56002'})).wall.look,{paper:'56002',trim:''});
  assert.deepEqual((await save({trim:'53003',paper:''})).wall.look,{paper:'',trim:'53003'});
  assert.equal((await save({trim:'',paper:''})).wall.look,null);
  assert.ok(!Object.hasOwn(a.profile(),'honorWall'));assert.equal(card().progress.honorWall,undefined);
  assert.throws(()=>store.updateProfile(a.account,{honorWall:look}));
  assert.equal(store.getMissions(a.account).missions.medalCount,1);
});

test('荣誉墙装扮：试换不自动保存，切换和撤销使旧按钮失效，掉线后复用收据',async t=>{
  const {a,view,act}=setup(t),ui=counter('medals',a.profile().scene,'',{},a.profile());
  await ui.reply(view());
  ui.btn('装扮荣誉墙').click();assert.equal(ui.btn('保存装扮').disabled,true);
  const pick=ui.btn('墙纸 · 满天繁星');pick.click();ui.btn('挂饰 · 小叮当').click();
  assert.equal(pick.attrs['aria-pressed'],'true');
  ui.btn('撤销预览').click();assert.equal(ui.btn('保存装扮').disabled,true);
  const old=ui.btn('保存装扮');pick.click();ui.btn('返回勋章册').click();old.click();
  assert.equal(ui.requests.length,1);assert.equal(view().wall.look,null);
  ui.btn('装扮荣誉墙').click();ui.btn('墙纸 · 粉色格调').click();ui.btn('挂饰 · 圣诞袜').click();
  ui.btn('保存装扮').click();const body=ui.requests.at(-1).body;
  assert.equal(body.action,'decorate');assert.equal(body.paper,'56003');assert.equal(body.trim,'53003');
  act(body);ui.pending.shift().reject(new Error('网络断开'));await new Promise(r=>setImmediate(r));
  ui.btn('核对收据').click();assert.equal(ui.requests.at(-1).body.requestId,body.requestId);
  await ui.reply(act(body));
  assert.equal(ui.adopted.at(-1).honorWall.paper,'56003');
  assert.equal(ui.byId('title').attrs['data-trim'],'53003');assert.equal(ui.byId('list').attrs['data-paper'],'56003');
  ui.btn('擂台勋章').click();ui.btn('装扮荣誉墙').click();ui.btn('恢复原木').click();
  ui.btn('保存装扮').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.match(ui.byId('title').textContent,/擂台勋章/);assert.equal(ui.byId('list').attrs['data-paper'],'');
  assert.equal(ui.byId('title').attrs['data-trim'],'');
});

test('车站文明岗 · 报名条件与重复收据、容量、跨图和帽子切换，领旗不换装',async t=>{
  const {a,b,act,cmd,db,view,store}=setup(t);
  const signup=()=>({...cmd('signup','10035'),answers:['queue','kind','guide']});
  assert.throws(()=>act(signup()),{code:'MEDAL_SCENE'});
  a.visit('1');b.visit('1');
  for(const patch of [{answers:['push','kind','guide']},{answers:null},{answers:['queue','kind']},{answers:1},{id:'50015'},{ready:true}]){
    assert.throws(()=>act({...signup(),...patch}),e=>e.status===400);
  }
  assert.throws(()=>act(cmd('uniform','10035')),{code:'MEDAL_UNIFORM'});
  assert.throws(()=>act(cmd('claim','50015')),{code:'MEDAL_CLAIM'});
  const p=a.profile(),req=signup();
  p.inventory.caps=Array.from({length:10000},(_,i)=>['old-'+i,'盒帽']);
  const update=()=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
  update();assert.throws(()=>act(req),{code:'MEDAL_BAG'});
  p.inventory.caps=[];update();
  assert.throws(()=>act(req,b),{code:'MEDAL_STALE'});
  const data=act(req);
  assert.equal(act(req).replayed,true);assert.equal(a.profile().revision,data.profile.revision);
  assert.throws(()=>act(signup()),{code:'MEDAL_REGISTERED'});
  assert.equal(data.profile.outfit.hat,'default');assert.equal(data.profile.coins,p.coins);
  assert.deepEqual(data.profile.inventory.caps,[['10035','小红旗',0,'Infinity','traffic-v1']]);
  const {fleaItemDescriptor}=await import('../server/flea-catalog.mjs');
  assert.equal(fleaItemDescriptor('caps',data.profile.inventory.caps[0]),null);
  const wear=cmd('uniform','10035');act(wear);assert.equal(act(wear).replayed,true);
  assert.equal(a.profile().outfit.hat,'10035');assert.ok(!row(view(),'50015').eligible);
  store.updateProfile(a.account,{outfit:{hat:'default'}});
  assert.throws(()=>act(wear),{code:'MEDAL_CONFLICT'});
  assert.throws(()=>store.updateProfile(b.account,{outfit:{hat:'10035'}}),{code:'ITEM_NOT_OWNED'});
});
test('小交警报名页 · 答错重试、报名确认、佩戴与上岗入口，只接受真实收据',async t=>{
  const {a,act,view}=setup(t);a.visit('1');
  const ui=counter('medals','1','#traffic',{},a.profile());
  await ui.reply(view());assert.equal(ui.btn('我要上岗'),undefined);
  const wrong=ui.btn('挤到队伍前面');wrong.click();
  ui.btn('请大家排队上车').click();wrong.click();
  ui.btn('提醒他们好好说话').click();ui.btn('耐心帮他指路').click();
  assert.equal(ui.requests.length,1);
  ui.btn('确定').click();const order=ui.requests.at(-1).body;
  assert.deepEqual([...order.answers],['queue','kind','guide']);
  await ui.reply(act(order));
  assert.equal(ui.adopted[0].outfit.hat,'default');ui.btn('戴上小红旗').click();
  await ui.reply(act(ui.requests.at(-1).body));
  assert.equal(ui.adopted.at(-1).outfit.hat,'10035');
  ui.btn('去指路台').click();assert.equal(ui.messages.at(-1).destination,'station-duty');
});

test('宝典勋章 · 从职业页直接进四枚，起步与实操分开，领取后再佩戴，缺课可去厨师页',async t=>{
  const {store,view,act,a,b}=setup(t);
  store.professionAction(a.account,{action:'chefPractice',skill:'cut',steps:['3','4','1','2']});
  const ui=counter('medals','townHall','#chefBook',{},a.profile());
  await ui.reply(view());
  assert.ok(ui.btn('领取小李飞刀勋章'));assert.equal(ui.btn('去学妙手小厨师'),undefined);
  for(const name of ['不偏食','洗碗','五谷杂粮'])assert.ok(ui.btn('去学'+name));
  ui.btn('职业起步').click();assert.ok(ui.btn('去学妙手小厨师'));
  assert.equal(ui.btn('领取小李飞刀勋章'),undefined);
  ui.btn('宝典本领 (1)').click();ui.btn('领取小李飞刀勋章').click();
  await ui.reply(act(ui.requests.at(-1).body));assert.equal(view().wall.worn,'');
  ui.btn('佩戴小李飞刀勋章').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.equal(view().wall.worn,'chef-cut');assert.ok(ui.btn('摘下小李飞刀勋章'));
  ui.btn('摘下小李飞刀勋章').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.equal(view().wall.worn,'');assert.ok(ui.btn('佩戴小李飞刀勋章'));
  const peer=counter('medals','townHall','#career',{},b.profile());
  await peer.reply(view(b));peer.btn('宝典本领').click();
  assert.equal(peer.btn('领取小李飞刀勋章'),undefined);
  peer.btn('去学切菜').click();assert.equal(peer.messages.at(-1).destination,'career-chef');
  const broken=counter('medals','townHall','#chefBook',{},a.profile());
  const data=view();data.wall.rows.find(r=>r.id==='chef-cut').skill='diet';
  await broken.reply(data);assert.equal(broken.btn('佩戴小李飞刀勋章'),undefined);
});

test('五枚职业勋章只认本人完整第一步，重连后能领取、佩戴和摘下，不改学习或盒帽',async t=>{
  const {practiceSolution}=await import('../server/profession-practice.mjs');
  const {store,view,act,a,b,cmd,tick,card}=setup(t);
  const first=store.professionCatalog().courses.filter(r=>!r.prerequisite);
  assert.equal(first.length,5);
  for(const course of first){
    const id='career-'+course.professionId;
    const stale=cmd('claim',id);assert.throws(()=>act(stale),{code:'MEDAL_CLAIM'});
    for(let i=0;i<course.total;i++){
      const session=store.professionAction(a.account,{action:'start',courseId:course.id}).session;
      assert.equal(row(view(),id).eligible,false);
      tick(180000);
      store.professionAction(a.account,{action:'finish',sessionId:session.id,
        ...(course.practice?{choice:practiceSolution(course.id,i).choice}:{})});
    }
    assert.equal(row(view(),id).eligible,true);assert.throws(()=>act(stale),{code:'MEDAL_STALE'});
    assert.throws(()=>act(cmd('claim',id,b),b),{code:'MEDAL_CLAIM'});
    const saved=store.getProfessions(a.account),input=cmd('claim',id);
    assert.equal(act(input).wall.worn,'');assert.equal(act(input).replayed,true);
    assert.throws(()=>act(cmd('claim',id)),{code:'MEDAL_CLAIM'});
    assert.equal(act(cmd('wear',id)).wall.worn,id);
    assert.deepEqual(card().progress.medals.filter(m=>m.worn).map(m=>m.id),[id]);
    assert.equal(act(cmd('remove',id)).wall.worn,'');
    const after=store.getProfessions(a.account);
    assert.deepEqual(saved.professions,after.professions);assert.equal(saved.profile.coins,after.profile.coins);
    assert.deepEqual(saved.profile.inventory.caps,after.profile.inventory.caps);
  }
  assert.equal(store.getMissions(a.account).missions.medalCount,5);
  const ui=counter('medals','townHall','#career',{},a.profile());await ui.reply(view());
  ui.btn('佩戴追风少年勋章').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.ok(ui.btn('摘下追风少年勋章'));assert.ok(ui.btn('佩戴智趣高手勋章'));
  ui.btn('佩戴车库新星勋章').click();await ui.reply(act(ui.requests.at(-1).body));
  assert.ok(ui.btn('摘下车库新星勋章'));assert.equal(view().wall.worn,'career-racer');
  const peer=counter('medals','townHall','',{},b.profile());
  await peer.reply(view(b));peer.btn('职业勋章').click();assert.ok(peer.btn('去学妙手小厨师'));peer.btn('去学小赛车手').click();
  const msg=peer.messages.at(-1);assert.equal(msg.destination,'career-racer');
  assert.equal(msg.target.account,b.account);assert.equal(msg.target.scene,'townHall');
});
