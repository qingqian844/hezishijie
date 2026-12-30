const test=require('node:test');
const assert=require('node:assert/strict');
const {clone,setup,settle}=require('./helpers/tower-client-fixture.cjs');

function ui(a,options={}){
 return setup({script:'canvas/yinwei/expedition.js',scene:'boxSchool',account:a,
  search:'?area=1',secureRandomOnly:true,...options});
}
const press=(e,label)=>{
 const button=e.button(label);assert.ok(button,'missing '+label+' on '+e.app.textContent.slice(0,160));
 assert.ok(!button.disabled,label+' should be active');button.click();return button;
};
const actions=e=>e.requests.filter(r=>r.url==='/api/kunta/action');
function posted(e){
 const last=actions(e).at(-1);assert.ok(last,'expected an expedition request');
 assert.equal(last.options.method,'POST');assert.equal(last.options.adoptProfile,false);return last;
}
async function game(t,{enrolled=true,...options}={}){
 const {kuntaFixture}=await import('./helpers/kunta-fixture.mjs');
 const x=kuntaFixture(t),a=x.user();if(enrolled)x.enroll(a);
 x.scene(a,options.scene||'boxSchool');
 const read=()=>x.world.getKunta(a),act=body=>x.act(a,clone(body));
 const boot=async(override={})=>{const e=ui(a,{...options,...override});await e.boot(read());return e;};
 const accept=async e=>{const post=posted(e),result=act(post.options.body);e.ack(post,result);await settle();return result;};
 const advance=(e,t=430)=>{x.advance(t);e.tick(t);};
 const e=await boot();return {x,a,e,boot,act,accept,read,advance};
}

test('clicking the second door updates the honest pre-battle preview, gear changes persist, unrelated data is never submitted',async t=>{
 const {e,accept,read}=await game(t);
 assert.equal(e.app.dataset.page,'route');assert.equal(actions(e).length,0);
 assert.equal(e.button('第 2 关 · 优良').disabled,true);
 press(e,'坚韧');assert.match(e.app.textContent,/体力上限增加 16/);
 press(e,'前往备战');assert.equal(e.app.dataset.page,'prepare');
 assert.match(e.all('.tw-info')[0].textContent,new RegExp('体力 '+(read().kunta.stamina+16)));
 assert.match(e.all('.tw-info')[1].textContent,/萤火虫/);assert.equal(e.all('.tw-photo')[1].querySelector('img').alt,'萤火虫');
 const old=e.get('.tw-main-slot');old.click();press(e,'卸下');
 const remove=posted(e).options.body;assert.equal(remove.slot,'weapon');assert.equal(remove.action,'unequip');await accept(e);
 assert.equal(read().kunta.loadout.weapon,null);
 old.click();assert.equal(e.get('.tw-mask'),null);
 const start=press(e,'战斗');start.click();assert.equal(actions(e).length,2);
 const body=posted(e).options.body;
 assert.deepEqual(Object.keys(body).sort(),['action','areaId','depth','expectedRevision','gate','requestId']);
 assert.equal(body.gate,2);assert.equal(body.depth,1);assert.equal(body.expectedRevision,read().kunta.revision);
 const result=await accept(e);assert.equal(result.kunta.expedition.playerHp,result.kunta.stamina+16);
 assert.equal(e.app.dataset.page,'battle');assert.equal(e.saveAccess,0);assert.equal(e.get('.tw-skip-entry'),null);
});

test('a real six-depth route starts at the next unearned find and a reload during the encounter resumes it',async t=>{
 const {e,accept,read,advance,boot}=await game(t);
 press(e,'反击');press(e,'前往备战');press(e,'战斗');await accept(e);
 assert.equal(e.button('凝神').disabled,false);
 press(e,'格挡');await accept(e);assert.equal(e.button('武器攻击').disabled,true);
 advance(e);assert.equal(e.button('格挡').disabled,true);assert.ok(e.button('凝神'));
 const after=await boot({search:'?area=5'});
 assert.equal(after.app.dataset.page,'battle');assert.match(after.app.textContent,/教学楼/);
 assert.equal(actions(after).length,0);
 while(read().kunta.expedition.status==='active'){
  press(after,'武器攻击');await accept(after);advance(after);
 }
 assert.match(after.app.textContent,/挑战成功/);assert.match(after.app.textContent,/图鉴新增：普通/);
 assert.equal(read().kunta.dojo.energy,95);
 press(after,'重新选择');assert.match(after.app.textContent,/实验楼/);
 const first=await boot();assert.equal(first.button('第 2 关 · 优良').getAttribute('aria-pressed'),'true');
 assert.equal(first.button('第 1 关 · 普通 · 已收集').disabled,false);
 press(first,'探险图鉴');assert.equal(first.all('.ex-item').length,24);
 assert.equal(first.all('.lit').length,1);assert.match(first.app.textContent,/已收集 1 \/ 84/);
 for(let n=0;n<3;n++)press(first,'下一页');
 assert.equal(first.all('.ex-item').length,12);assert.equal(first.button('下一页').disabled,true);
 const book=await boot({search:'?view=album'});assert.equal(book.app.dataset.page,'album');press(book,'返回背包');
 assert.deepEqual(book.replacements,['kunta.html?view=bag']);assert.equal(actions(book).length,0);
});

test('an uncertain acknowledgement replays the exact committed debit; duplicate click, new tab hint and stale result do not charge again',async t=>{
 const {e,act,accept,read}=await game(t);press(e,'前往备战');press(e,'战斗');
 const pending=posted(e),body=pending.options.body,result=act(body);
 const before=e.requests.length;
 e.emit('box:kunta-updated',{account:e.profile.account,revision:result.kunta.revision});
 assert.equal(e.requests.length,before);
 pending.reject(Error('interrupt'));await settle();
 assert.ok(e.button('战斗').disabled);
 press(e,'重试原操作');assert.deepEqual(posted(e).options.body,body);
 const replay=await accept(e);assert.equal(replay.replayed,true);assert.equal(read().kunta.dojo.energy,95);
 assert.equal(e.app.dataset.page,'battle');
 press(e,'退出探险');press(e,'继续战斗');assert.equal(actions(e).length,2);
 press(e,'退出探险');press(e,'确认退出');await accept(e);
 assert.equal(read().kunta.expedition.status,'abandoned');assert.equal(e.app.dataset.page,'route');
 press(e,'关闭');assert.equal(e.messages[0].data.type,'box-world-close-game');
});

test('field guards need no doors; automatic moves pause on document hide and scene changes invalidate outstanding work',async t=>{
 const {e,accept,read,advance}=await game(t,{search:'?area=1072',motion:true,reducedMotion:true});
 assert.equal(e.all('.ex-door').length,0);
 press(e,'前往备战');press(e,'战斗');assert.equal(posted(e).options.body.gate,0);assert.equal(posted(e).options.body.depth,0);await accept(e);
 press(e,'自动攻击');advance(e,570);
 assert.equal(posted(e).options.body.move,'attack');await accept(e);
 assert.equal(e.button('武器攻击').disabled,true);assert.equal(e.all('.tw-fighter')[1].querySelector('img').alt,'怪学生');
 e.document.hidden=true;e.document.emit('visibilitychange');advance(e,20000);assert.equal(actions(e).length,2);
 e.document.hidden=false;e.document.emit('visibilitychange');
 e.ack(e.requests.at(-1),read());await settle();advance(e);
 assert.equal(e.button('自动攻击').disabled,false);
 press(e,'武器攻击');const pending=posted(e);e.emit('box:scenechanged',{id:'square'});
 e.ack(pending,read());await settle();advance(e,2400);
 assert.equal(e.app.children.length,0);assert.equal(e.timerCount,0);
});

test('no enrollment, malformed target or inactive scene can spend energy; switch, logout and stale controls drop late responses',async t=>{
 const {e,boot}=await game(t,{enrolled:false});
 assert.ok(!e.button('战斗'));press(e,'前往密道');assert.equal(e.messages.at(-1).data.scene,'midao');
 const guest=await boot({profilePatch:{visitOwner:'9999999'}});assert.ok(!guest.button('前往密道'));
 const x=await game(t);for(const search of ['', '?area=6','?area=0','?area=1.2','?area=1.0','?area=01','?area=1e0','?area=1&area=5','?area=%201','?area=unknown']){
  const invalid=await x.boot({search});assert.equal(invalid.button('前往备战'),undefined);assert.equal(actions(invalid).length,0);
 }
 for(const action of [a=>a.update({account:'other'}),a=>a.update({server:2}),a=>a.emit('box:logout'),a=>a.context.emit('pagehide')]){
  const current=await x.boot();const old=press(current,'前往备战');press(current,'战斗');action(current);
  current.ack(posted(current),x.read());await settle();old.click();assert.equal(current.app.children.length,0);
  assert.equal(current.timerCount,0);assert.equal(actions(current).length,1);
 }
});

test('private records never render under a different identity; bad payloads, missing randomness and wrong battle scope fail closed',async t=>{
 const {e,read,boot,a}=await game(t);
 e.emit('box:kunta-updated',{account:'other',revision:900});assert.equal(e.requests.length,2);
 e.emit('box:kunta-updated',{account:a,revision:15});assert.equal(e.requests.length,3);
 const wrong=read();wrong.kunta.account='someone-else';e.ack(e.requests.at(-1),wrong);await settle();
 assert.ok(e.button('前往备战').disabled);assert.ok(e.button('重新读取'));assert.equal(actions(e).length,0);
 const crypto=await boot({nonceUnavailable:true});press(crypto,'前往备战');press(crypto,'战斗');
 assert.equal(actions(crypto).length,0);assert.match(crypto.app.textContent,/无法生成请求编号/);
});

test('十四条探险路线使用各自的底图和出口，切换入口与预览不扣精力',async t=>{
 const {catalog}=require('./helpers/tower-client-fixture.cjs');
 const {existsSync}=require('node:fs'),path=require('node:path');
 const records=(await catalog()).expeditions;
 const {boot}=await game(t);
 const sources=new Set();
 for(const row of records.areas.filter(a=>!a.field)){
  const e=await boot({scene:row.scene,search:'?area='+row.id});
  const bg=e.get('.ex-landscape');assert.ok(bg,row.name);
  assert.equal(bg.src,'assets/interiors/'+row.sourceId+'.svg');
  assert.ok(existsSync(path.resolve(__dirname,'../public/legacy/canvas/yinwei',bg.src)));
  sources.add(bg.src);
  assert.equal(e.all('.ex-door').length,4);assert.equal(e.all('.ex-grade').length,6);
  for(const gate of records.gates){
   press(e,gate.name);
   assert.equal(e.button(gate.name).getAttribute('aria-pressed'),'true');
   assert.ok(e.app.textContent.includes(gate.hint));
  }
  press(e,'挑战'+row.stages[0].name+' · 第 1 关');
  assert.equal(e.app.dataset.page,'prepare');
  press(e,'重选');assert.equal(e.get('.ex-landscape').src,bg.src);
  press(e,'回'+records.habitats[row.scene]);assert.equal(e.messages.at(-1).data.type,'box-world-close-game');
  assert.equal(actions(e).length,0);
 }
 assert.equal(sources.size,14);
});

test('教学楼按关卡解锁上下楼，楼层的额外守卫不能代替藏品，也不借用选中的入口增益',async t=>{
 const {e,accept,advance,read,boot}=await game(t),win=async()=>{
  press(e,'战斗');await accept(e);
  while(read().kunta.expedition.status==='active'){
   press(e,'武器攻击');await accept(e);advance(e);
  }
  assert.match(e.app.textContent,/挑战成功/);
 };
 assert.equal(e.get('.ex-interior').dataset.room,'1054');
 assert.ok(e.button('上楼').disabled);assert.equal(e.all('.ex-student').length,0);
 const wrong=await boot({search:'?area=1&depth=5'});
 assert.equal(wrong.get('.ex-interior').dataset.room,'1054');
 for(let depth=1;depth<=4;depth++){
  press(e,'前往备战');await win();
  assert.equal(e.get('.tw-arena').src,'assets/interiors/'+(1054+Math.floor((depth-1)/2))+'.svg');
  press(e,'下一关');
  if(depth===2){
   assert.equal(e.get('.ex-interior').dataset.room,'1055');
   assert.ok(e.button('上楼').disabled);assert.equal(e.all('.ex-student').length,2);
   press(e,'坚韧');press(e,'切磋：外语老师');await win();
   const b=read().kunta.expedition;
   assert.equal(b.target.id,1512);assert.equal(b.gate,0);assert.equal(b.target.depth,0);assert.equal(b.receipt.itemId,null);
   assert.equal(Object.keys(read().kunta.explored).length,3);
   press(e,'重新选择');assert.equal(e.get('.ex-interior').dataset.room,'1055');
   assert.equal(e.button('第 3 关 · 精致').getAttribute('aria-pressed'),'true');
   assert.ok(e.button('第 4 关 · 稀有').disabled);
  }
 }
 assert.equal(e.get('.ex-interior').dataset.room,'1056');
 assert.ok(e.button('切磋：数学老师'));assert.ok(e.button('切磋：教导主任'));assert.ok(!e.button('上楼'));
 press(e,'下楼');assert.equal(e.get('.ex-interior').dataset.room,'1055');
 press(e,'下楼');assert.equal(e.get('.ex-interior').dataset.room,'1054');
 press(e,'上楼');press(e,'上楼');assert.equal(e.get('.ex-interior').dataset.room,'1056');
 assert.equal(actions(e).filter(x=>x.options.body.action==='startExpedition').length,5);
 assert.equal(read().kunta.dojo.energy,75);
 const again=await boot({search:'?area=1&depth=2'});assert.equal(again.get('.ex-interior').dataset.room,'1054');
 const invalid=await boot({search:'?area=1&depth=1&depth=2'});assert.equal(invalid.get('.ex-interior').dataset.room,'1056');
});

test('图鉴详情复用物品表的描述，跨地图带路保留关卡，未解锁项和旧按钮不发起跳转',async t=>{
 const {e,boot}=await game(t);
 press(e,'探险图鉴');
 const first=e.all('.ex-item')[0];first.click();
 assert.match(e.get('.ex-specimen').textContent,/装满一瓶就能照亮整间屋子/);
 assert.match(e.get('.ex-specimen').textContent,/教学楼一楼/);
 press(e,'选择此关');assert.equal(e.app.dataset.page,'route');first.click();assert.equal(e.app.dataset.page,'route');
 press(e,'探险图鉴');e.all('.ex-item')[4].click();assert.ok(e.button('选择此关').disabled);
 assert.match(e.get('.ex-specimen').textContent,/教学楼三楼/);
 press(e,'返回图鉴');e.all('.ex-item')[6].click();assert.match(e.app.textContent,/臭氧层/);
 const old=e.button('前往探险');press(e,'返回图鉴');old.click();assert.equal(e.messages.length,0);
 e.all('.ex-item')[12].click();press(e,'前往探险');
 assert.deepEqual(e.messages[0].data,{type:'box-world:journey-go',destination:'illusionSwamp',target:2,rule:'explore',depth:1});
 const book=await boot({search:'?view=album'});
 book.all('.ex-item')[7].click();assert.ok(book.button('前往探险').disabled);
 press(book,'返回图鉴');press(book,'返回背包');assert.equal(book.messages.length,0);
 assert.equal(actions(e).length+actions(book).length,0);
});

test('探险在接近或达到等级上限时按实际可得经验预告，满级仍能点亮图鉴',async t=>{
 const {x,a,boot,advance,accept,read}=await game(t);
 const {maxLevel,xpBase,xpPerLevel}= (await require('./helpers/tower-client-fixture.cjs').catalog()).rules;
 const max=Array.from({length:maxLevel-1},(_,i)=>xpBase+i*xpPerLevel).reduce((s,n)=>s+n,0);
 const set=x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?");
 set.run(max-3,a);
 const near=await boot();
 assert.match(near.app.textContent,/首次获胜：经验 \+3，点亮图鉴/);
 set.run(max,a);
 const e=await boot();
 assert.match(e.app.textContent,/首次获胜：昆塔已满级，点亮图鉴/);
 press(e,'前往备战');press(e,'战斗');await accept(e);
 let steps=0;
 while(read().kunta.expedition.status==='active'){
  assert.ok(++steps<65);advance(e);press(e,'武器攻击');await accept(e);
 }
 assert.equal(read().kunta.totalXp,max);
 assert.equal(read().kunta.expedition.receipt.xpAdded,0);
 assert.match(e.app.textContent,/昆塔已满级.*图鉴新增/);
 assert.doesNotMatch(e.app.textContent,/经验 \+0/);
});

test('勇斗黄巾怪 · 密使奖励说明、挑战确认、掉落、面具栏装备及卸下',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),p=x.player('守城小将','midao'),a=p.account;
 x.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 const act=body=>x.store.kuntaAction(a,clone(body),p.context);
 act({action:'enroll',requestId:'recruit-first',expectedRevision:0});p.visit('6');
 const e=ui(a,{search:'?area=2301',scene:'6'}),read=()=>x.store.getKunta(a).kunta;
 const accept=async()=>{const req=posted(e);e.ack(req,act(req.options.body));await settle();};
 await e.boot(x.store.getKunta(a));
 for(const line of [/张梁/,/黄巾/,/管亥/,/程志远/,/张燕/,/张飞.*密使/,/消耗 5 点/])assert.match(e.app.textContent,line);
 assert.equal(actions(e).length,0);
 for(let i=0;i<3;i++){
  press(e,'前往备战');press(e,'战斗');assert.equal(posted(e).options.body.gate,0);await accept();
  assert.equal(e.get('.tw-arena').src,'assets/arena-meadow.svg');
  for(let n=0;read().expedition.status==='active'&&n<10;n++){
   x.tick(480);e.tick(480);press(e,'武器攻击');await accept();
  }
  assert.equal(read().expedition.status,'won');
  if(read().expedition.receipt.mask){assert.match(e.app.textContent,/获得.*面具/);break;}
  assert.match(e.app.textContent,/未掉落/);press(e,'重新选择');assert.doesNotMatch(e.app.textContent,/不重复发奖/);
 }
 const mask=read().bag.find(v=>v.type==='mask');assert.ok(mask);
 press(e,'重新选择');press(e,'前往备战');press(e,'面具');
 const pick=()=>e.all('.tw-bag-item').find(b=>b.getAttribute('aria-label')?.startsWith(mask.name));
 pick().click();press(e,'戴上面具');assert.equal(posted(e).options.body.slot,'mask');await accept();
 assert.equal(read().loadout.mask.name,mask.name);
 assert.ok(e.get('.tw-photo').querySelector('canvas').style.background.includes(mask.artKey+'.svg'));
 pick().click();press(e,'卸下');await accept();
 assert.equal(read().loadout.mask,null);assert.equal(e.saveAccess,0);
});

test('面具图鉴与首胜藏品分栏，翻页、选关及定位掉落不写存档',async t=>{
 const {e}=await game(t);
 press(e,'探险图鉴');press(e,'面具图鉴');
 assert.match(e.app.textContent,/已收集 0 \/ 84/);
 e.all('.ex-item')[0].click();
 assert.match(e.get('.ex-specimen').textContent,/萤火虫面具 · 普通/);
 assert.match(e.get('.ex-specimen').textContent,/至多再胜 3 次/);
 assert.match(e.get('.ex-specimen').querySelector('img').src,/mask-boss-1-1\.svg$/);
 press(e,'返回图鉴');press(e,'下一页');e.all('.ex-item')[1].click();
 assert.ok(e.button('前往探险').disabled);press(e,'返回图鉴');press(e,'查看藏品');
 press(e,'上一页');press(e,'面具图鉴');e.all('.ex-item')[6].click();
 press(e,'前往探险');assert.deepEqual(e.messages[0].data,{type:'box-world:journey-go',destination:'boxSchool',rule:'explore',target:5,depth:1});
 assert.equal(actions(e).length,0);
});

test('密使黄巾奖励以开战时刻为准。到期后保留回执和装备，不接受错发或无对应背包的张飞面具',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),p=x.player('木叶武将','midao'),a=p.account;
 x.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 const act=body=>x.store.kuntaAction(a,clone(body),p.context);
 act({action:'enroll',requestId:'guard-yellow',expectedRevision:0});p.visit('4');
 const {day,slot,ticket}=x.store.getDreamTrial(a,p.context).trial;
 const {expiresAt}=x.store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:'yellow-trial-now',confirmed:true},p.context).trial;
 p.visit('6');x.tick(expiresAt-x.now()-100);
 x.db.prepare(`UPDATE kunta_state SET data=json_set(data,'$.explored',json(?)) WHERE account=?`)
   .run(JSON.stringify({'sentry:2301':{misses:2,envoy:{misses:2},at:100,itemId:null,receiptId:'earlier'}}),a);
 const read=()=>x.store.getKunta(a),create=()=>ui(a,{search:'?area=2301',scene:'6'}),e=create();
 const accept=async()=>{const req=posted(e);e.ack(req,act(req.options.body));await settle();};
 await e.boot(read());
 assert.equal(e.all('.exclusive').length,1);assert.match(e.get('.ex-mask-note').textContent,/必得张飞/);
 press(e,'前往备战');assert.match(e.get('.tw-policy').textContent,/必得张飞/);press(e,'战斗');await accept();
 while(read().kunta.expedition.status==='active'){x.tick(480);e.tick(480);press(e,'武器攻击');await accept();}
 assert.match(e.get('.ex-envoy-prize').textContent,/获得张飞面具/);
 assert.equal(e.all('.ex-mask-receipt').length,2);press(e,'重新选择');
 assert.match(e.get('.exclusive').textContent,/已获得/);
 assert.equal(read().kunta.dojo.envoyUntil,undefined);
 for(const patch of [
  k=>delete k.expedition.envoyUntil,k=>k.expedition.envoyUntil=k.expedition.startedAt,
  k=>k.expedition.receipt.envoyPrize.mask.itemId='mask:guanhai',
  k=>k.bag=k.bag.filter(m=>m.itemId!=='mask:zhangfei')
 ]){
  const bad=create(),result=read();patch(result.kunta);await bad.boot(result);
  assert.match(bad.app.textContent,/需要重新核对/);assert.equal(actions(bad).length,0);
 }
});

test('探险经验卡 · 战前按卡预告经验，战后只显示战报中的实际消耗和剩余次数',async t=>{
 const {x,a,boot,advance,accept,read}=await game(t);
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.activeCard','60000001','$.cardStock',json(?)) WHERE account=?")
  .run(JSON.stringify({'60000001':1}),a);
 const e=await boot();
 assert.match(e.app.textContent,/首次获胜：经验 \+30/);
 press(e,'前往备战');assert.match(e.app.textContent,/双倍经验卡 ×1/);
 press(e,'战斗');await accept(e);
 let steps=0;
 while(read().kunta.expedition.status==='active'){
  assert.ok(++steps<65);advance(e);press(e,'武器攻击');await accept(e);
 }
 assert.equal(read().kunta.expedition.receipt.xpAdded,30);
 assert.match(e.get('.ex-card-used').textContent,/双倍经验卡 · 已用 1 次，剩 0 次/);
 assert.equal(read().kunta.supplies.active,null);
});

test('左上角地图 · 十四条路线、同一地区互访、旧键与场景守卫，均不代扣精力',async t=>{
 const {catalog}=require('./helpers/tower-client-fixture.cjs');
 const areas=(await catalog()).expeditions.areas;
 const {boot,read}=await game(t);
 const initial=read().kunta;
 for(const row of areas.filter(a=>!a.field)){
  const e=await boot({scene:row.scene,search:'?area='+row.id});
  press(e,'凝神');const opener=press(e,'打开探险地图');
  assert.equal(e.app.dataset.page,'map');
  assert.equal(e.all('.ex-pin').length,6);
  assert.equal(e.all('.ex-pin').filter(b=>b.disabled).length,5);
  assert.equal(e.button('地图第 1 关 · 你在这里').getAttribute('aria-current'),'step');
  assert.match(e.app.textContent,/已通过 0 \/ 6 关/);
  assert.equal(e.get('.ex-atlas').getAttribute('aria-label'),row.name+'地图');
  const side=areas.find(a=>!a.field&&a.scene===row.scene&&a.id!==row.id);
  const previous=side?e.button('去'+side.name):null;
  press(e,'前往第 1 关');opener.click();previous?.click();
  assert.equal(e.app.dataset.page,'route');assert.equal(e.messages.length,0);
  assert.equal(e.button('凝神').getAttribute('aria-pressed'),'true');
  press(e,'打开探险地图');
  if(side){
   press(e,'去'+side.name);
   assert.deepEqual(e.messages[0].data,{type:'box-world:journey-go',rule:'explore',destination:side.scene,target:side.id,depth:1});
  }else press(e,'收起地图');
  assert.equal(actions(e).length,0);
 }
 const guard=areas.find(a=>a.scene==='illusionSwamp'&&a.field);
 const e=await boot({scene:guard.scene,search:'?area='+guard.id});
 assert.equal(e.get('.ex-open-map'),null);
 assert.deepEqual(read().kunta,initial);
});

test('毒蝎巢穴地图 · 通关后回读当前点，选已打过的关卡再按箭头前进，跨区带路保留首个未通过的关卡',async t=>{
 const {e,boot,accept,advance,read}=await game(t,{scene:'illusionSwamp',search:'?area=2'});
 press(e,'前往备战');press(e,'战斗');await accept(e);
 for(let i=0;read().kunta.expedition.status==='active';i++){
  assert.ok(i<40);advance(e);press(e,'武器攻击');await accept(e);
 }
 const saved=read().kunta;assert.equal(saved.expedition.status,'won');
 const other=await boot({scene:'illusionSwamp',search:'?area=3'});
 press(other,'打开探险地图');assert.match(other.app.textContent,/旧攻略建议 35～40 级/);
 press(other,'去蘑菇沼泽');assert.equal(other.messages[0].data.depth,2);
 const back=await boot();press(back,'打开探险地图');
 assert.match(back.app.textContent,/已通过 1 \/ 6 关/);
 assert.equal(back.button('地图第 3 关 · 未解锁').disabled,true);
 press(back,'地图第 1 关 · 已通过');assert.equal(back.get('.ex-grade').getAttribute('aria-pressed'),'true');
 press(back,'打开探险地图');assert.ok(back.button('地图第 2 关 · 下一关'));
 press(back,'前往第 2 关');assert.equal(back.all('.ex-grade')[1].getAttribute('aria-pressed'),'true');
 assert.deepEqual(read().kunta,saved);assert.equal(actions(back).length,0);
});

test('毒蝎巢穴 · 未过蘑菇沼泽时提供带路，足额才可确认，错单不误报，退场可续战',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const g=sceneActivity(t),p=g.player('苜蓿','midao'),a=p.account;
 const read=()=>g.store.getKunta(a);
 const act=body=>g.store.kuntaAction(a,clone(body),p.context);
 g.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 act({action:'enroll',expectedRevision:0,requestId:'raid-client-enroll'});p.visit('illusionSwamp');
 const boot=async()=>{const e=ui(a,{scene:'illusionSwamp',search:'?area=3'});await e.boot(read());return e;};
 const first=await boot();press(first,'打开探险地图');press(first,'勇闯毒蝎巢穴');
 assert.match(first.app.textContent,/先通关蘑菇沼泽/);press(first,'去蘑菇沼泽');
 assert.deepEqual(first.messages[0].data,{type:'box-world:journey-go',rule:'explore',destination:'illusionSwamp',target:2,depth:1});
 const {expeditionStages}=await import('../server/expedition-catalog.mjs');
 const cleared=Object.fromEntries(expeditionStages(2).map(t=>[t.key,{itemId:t.itemId,at:g.now()}]));
 g.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.explored',json(?),'$.secretOrders',49) WHERE account=?")
  .run(JSON.stringify(cleared),a);
 const short=await boot();press(short,'勇闯毒蝎巢穴');assert.match(short.app.textContent,/还差 1 密令/);
 assert.ok(short.button('备战白蝎子').disabled);assert.equal(actions(short).length,0);
 g.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',50) WHERE account=?").run(a);
 const e=await boot();
 press(e,'坚韧');press(e,'勇闯毒蝎巢穴');press(e,'备战白蝎子');press(e,'战斗');press(e,'再想想');
 assert.equal(actions(e).length,0);press(e,'战斗');const yes=press(e,'确认入场');yes.click();
 assert.equal(actions(e).length,1);const req=posted(e),body=clone(req.options.body);
 assert.deepEqual(body,{action:'startRaid',requestId:body.requestId,areaId:3,depth:1,gate:2,scene:'illusionSwamp',server:1,
  orders:50,energy:50,confirmed:true,expectedRevision:1});
 const start=act(body);start.kunta.expedition.entry.orders=60;e.ack(req,start);await settle();
 assert.ok(e.button('重试原操作'));assert.equal(e.get('.tw-arena'),null);
 press(e,'重试原操作');assert.deepEqual(clone(posted(e).options.body),body);
 e.ack(posted(e),act(body));await settle();assert.equal(read().kunta.secretOrders,0);
 const resumed=await boot();assert.match(resumed.app.textContent,/白蝎子/);
 press(resumed,'退出探险');press(resumed,'确认退出');
 const quit=posted(resumed);resumed.ack(quit,act(quit.options.body));await settle();
 assert.match(resumed.app.textContent,/已入场.*继续挑战不再收费/);
 press(resumed,'备战白蝎子');press(resumed,'战斗');assert.equal(actions(resumed).length,2);
 assert.equal(posted(resumed).options.body.orders,0);assert.equal(posted(resumed).options.body.energy,0);
});

test('通关宝箱 · 只提交本场编号，收到完整记录后才可查看配方，重试不另发一份',async t=>{
 const {read,boot}=await game(t,{scene:'illusionSwamp',search:'?area=3'});
 const {catalog}=require('./helpers/tower-client-fixture.cjs');
 const spec=(await catalog()).expeditions.raids.find(r=>r.id===3);
 const make=()=>{
  const data=read();
  data.kunta.raids={3:{orders:50,energy:50,enteredAt:1,wins:spec.stages.map(t=>({key:t.key,xpAdded:t.xp})),chest:null}};
  return data;
 };
 const broken=make();broken.kunta.raids[3].wins[0].key='raid:3:5';
 const fresh=async data=>{const e=ui(data.kunta.account,{scene:'illusionSwamp',search:'?area=3'});await e.boot(data);return e;};
 const bad=await fresh(broken);assert.ok(bad.button('重新读取'));assert.equal(bad.button('领取宝箱'),undefined);
 const e=await fresh(make());press(e,'领取宝箱');press(e,'打开宝箱');
 const req=posted(e),body=clone(req.options.body);
 assert.deepEqual(body,{action:'openRaidChest',areaId:3,scene:'illusionSwamp',server:1,confirmed:true,expectedRevision:1,requestId:body.requestId});
 const paid=make(),reward={...spec.reward,claimedAt:400};
 paid.kunta.revision++;paid.kunta.raids[3].chest=reward;paid.kunta.relicStock[reward.itemId]=3;
 e.ack(req,{...paid,chest:{...reward,areaId:4}});await settle();assert.equal(e.button('查看法宝合成'),undefined);
 press(e,'重试原操作');assert.deepEqual(clone(posted(e).options.body),body);
 e.ack(posted(e),{...paid,chest:{...reward,areaId:3},replayed:true});await settle();
 assert.match(e.app.textContent,/宝箱已打开.*五色叶.*当前持有 3 份/);
 assert.equal(e.button('打开宝箱'),undefined);press(e,'查看法宝合成');
 assert.deepEqual(e.replacements,['kunta.html?view=bag#forge-64000006']);
});

test('突袭火焰山 · 地图检查精力、备战确认、独立核对热刺迷城与钻石砂用完后的合成入口',async t=>{
 const opts={scene:'gravelDesert',search:'?area=4'};
 const {read}=await game(t,opts);
 const {catalog}=require('./helpers/tower-client-fixture.cjs');
 const spec=(await catalog()).expeditions.raids.find(r=>r.id===4);
 const packet=read(),dto=packet.kunta;dto.secretOrders=50;dto.dojo.energy=29;
 const boot=async()=>{const e=ui(dto.account,opts);await e.boot(packet);return e;};
 const low=await boot();press(low,'打开探险地图');press(low,'突袭火焰山');
 assert.match(low.app.textContent,/仙人球.*秃仙人掌.*倒刺仙人掌.*钢盔仙人掌.*机甲仙人掌.*还差 1 精力/);
 assert.ok(low.button('备战仙人球').disabled);assert.equal(actions(low).length,0);
 dto.dojo.energy=30;
 const e=await boot();press(e,'突袭火焰山');press(e,'备战仙人球');press(e,'战斗');
 assert.match(e.app.textContent,/50 密令.*30 精力/);press(e,'确认入场');
 const {body}=posted(e).options;assert.equal(body.areaId,4);assert.equal(body.energy,30);assert.equal(body.orders,50);
 dto.raids={4:{orders:50,energy:30,enteredAt:5,wins:spec.stages.map(t=>({key:t.key,xpAdded:t.xp})),
  chest:{...spec.reward,claimedAt:150}}};
 for(const n of [3,0]){
  dto.relicStock[spec.reward.itemId]=n;
  const paid=await boot();press(paid,'宝箱记录');
  assert.match(paid.app.textContent,/钻石砂 ×3/);
  press(paid,'查看法宝合成');
  assert.deepEqual(paid.replacements,['kunta.html?view=bag#forge'+(n?'-64000007':'')]);
  assert.equal(actions(paid).length,0);
 }
});

test('海底探险 · 手动带上氧气，开蚌取包不提交攻击或秒数，错单重试，隐藏再回到前台按服务端时钟撤退',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const g=sceneActivity(t),p=g.player('海底旅人','midao'),a=p.account;
 const read=()=>g.store.getKunta(a);
 const act=body=>g.store.kuntaAction(a,clone(body),p.context);
 g.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 act({action:'enroll',expectedRevision:0,requestId:'dive-client-enroll'});
 p.visit('matou');g.store.rentQuayGear(a,{item:'shark',days:1,requestId:'dive-client-rent'},p.context);
 p.visit('deepSea');
 const boot=async(packet=read())=>{const e=ui(a,{scene:'deepSea',search:'?area=6'});await e.boot(packet);return e;};
 const e=await boot();
 const step=ms=>{g.tick(ms);e.tick(ms);};
 press(e,'夺回诺亚遗迹');assert.match(e.app.textContent,/蟹将.*深海虾兵.*每战自带 36 秒氧气/);
 press(e,'备战蟹将');press(e,'战斗');press(e,'再想想');assert.equal(actions(e).length,0);
 press(e,'战斗');press(e,'带上氧气出发');const first=posted(e);
 assert.equal(first.options.body.airMs,36000);assert.equal(first.options.body.orders,0);assert.equal(first.options.body.energy,0);
 e.ack(first,act(first.options.body));await settle();
 assert.match(e.get('.ex-air').textContent,/氧气剩余 36 秒/);
 assert.ok(e.get('.ex-air-pack').disabled);
 const bad=read();bad.kunta.expedition.expiresAt+=60000;
 const blocked=await boot(bad);assert.ok(blocked.button('重新读取'));assert.equal(blocked.get('.ex-air'),null);
 step(4999);assert.equal(e.button('取氧气包'),undefined);
 step(1);const take=press(e,'取氧气包');take.click();
 assert.equal(actions(e).length,2);
 const req=posted(e),body=clone(req.options.body);
 assert.deepEqual(body,{action:'takeOxygen',expeditionId:read().kunta.expedition.id,scene:'deepSea',server:1,window:1,requestId:body.requestId});
 const taken=act(body);taken.air.window=3;e.ack(req,taken);await settle();
 assert.ok(e.button('重试原操作'));step(8000);
 press(e,'重试原操作');assert.deepEqual(clone(posted(e).options.body),body);
 e.ack(posted(e),act(body));await settle();
 assert.match(e.get('.ex-air').textContent,/氧气剩余 35 秒.*已补给 1/);
 assert.equal(read().kunta.expedition.turn,0);
 const attack=e.button('武器攻击');
 step(4050);assert.ok(e.button('取氧气包'));assert.equal(e.button('武器攻击'),attack);
 e.document.hidden=true;e.document.emit('visibilitychange');step(36000);
 assert.equal(actions(e).length,3);
 e.document.hidden=false;e.document.emit('visibilitychange');e.ack(e.requests.at(-1),read());await settle();
 assert.match(e.get('.ex-result').textContent,/氧气耗尽，已撤退.*使用氧气包 1 个/);
 assert.equal(e.get('.ex-air'),null);
 press(e,'返回探险');press(e,'备战蟹将');press(e,'战斗');assert.ok(e.button('带上氧气出发'));
 assert.equal(actions(e).length,3);
});

test('诺亚遗迹宝箱 · 核对面具持有信息。未抽到时说明常规入口，之后收集也可回看',async t=>{
 const opt={scene:'deepSea',search:'?area=6'};
 const {read}=await game(t,opt);
 const {catalog}=require('./helpers/tower-client-fixture.cjs');
 const book=await catalog(),spec=book.expeditions.raids.find(r=>r.id===6);
 const mask=book.items.find(i=>i.itemId===spec.mask),prize={itemId:mask.itemId,name:mask.name};
 const packet=read(),dto=packet.kunta;
 const chest={...spec.reward,claimedAt:20,maskResult:'won',mask:prize};
 dto.raids={6:{orders:0,energy:0,enteredAt:1,wins:spec.stages.map(t=>({key:t.key,xpAdded:t.xp})),chest}};
 dto.relicStock[spec.reward.itemId]=3;
 const boot=async()=>{const e=ui(dto.account,opt);await e.boot(packet);return e;};
 assert.ok((await boot()).button('重新读取'));
 dto.bag.push({...mask,instanceId:'diving-mask'});
 const e=await boot();press(e,'宝箱记录');assert.match(e.app.textContent,/获得 螃蟹将军面具/);
 delete chest.mask;chest.maskResult='complete';
 const seen=await boot();press(seen,'宝箱记录');assert.match(seen.app.textContent,/已收藏螃蟹将军面具/);
 chest.maskResult='miss';
 const later=await boot();press(later,'宝箱记录');assert.match(later.app.textContent,/未抽到面具.*六关地图/);
 assert.equal(actions(later).length,0);
});

test('十月首领 · 太空头盔入场、跳踢提示、格挡、刷新和回包校验',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const g=sceneActivity(t),p=g.player('发条星旅','midao'),a=p.account;
 const read=()=>g.store.getKunta(a),act=body=>g.store.kuntaAction(a,clone(body),p.context);
 g.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 act({action:'enroll',expectedRevision:0,requestId:'planet-client-enroll'});
 p.visit('blackHole');
 g.db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?),'$.outfit.hat','10007') WHERE account=?")
  .run(JSON.stringify([['10007','10007',0,'Infinity']]),a);
 const boot=async(packet=read())=>{const e=ui(a,{scene:'blackHole',search:'?area=9'});await e.boot(packet);return e;};
 const accept=async e=>{const m=posted(e);e.ack(m,act(m.options.body));await settle();g.tick(480);e.tick(480);};
 const e=await boot();
 press(e,'挑战发条芭蕾熊');assert.match(e.app.textContent,/★★★★.*70–75.*发条芭蕾熊.*凌空跳踢.*好奇号舰长面具/);
 press(e,'备战发条芭蕾熊');press(e,'战斗');press(e,'再想想');assert.equal(actions(e).length,0);
 press(e,'战斗');press(e,'确认入场');assert.equal(posted(e).options.body.orders,0);
 await accept(e);
 assert.match(e.get('.ex-kick').textContent,/第 3 回合/);
 for(let i=0;i<2;i++){press(e,'武器攻击');await accept(e);}
 const live=await boot();
 assert.match(live.app.textContent,/凌空跳踢！格挡可免去额外伤害/);
 press(live,'格挡');await accept(live);
 assert.match(live.app.textContent,/跳踢被格挡.*第 6 回合/);
 for(const change of [b=>b.target.counterSkill.period++,b=>b.counterSkill.turn++,b=>b.counterSkill.guarded=false,b=>delete b.counterSkill]){
  const packet=read();change(packet.kunta.expedition);
  const broken=await boot(packet);assert.ok(broken.button('重新读取'));
  assert.equal(broken.button('武器攻击'),undefined);
 }
});

test('通关宝箱 · 实验楼、沙丘、地洞、神殿、星球与遗迹的收据都能查对应面具，选关和返回不自动开战',async t=>{
 const {catalog}=require('./helpers/tower-client-fixture.cjs');
 const book=await catalog();
 for(const id of [5,6,7,8,9,10]){
  const spec=book.expeditions.raids.find(r=>r.id===id),opt={scene:spec.scene,search:'?area='+id};
  const {read,x}=await game(t,opt),mask=book.items.find(i=>i.itemId===spec.mask);
  using isolated=x;
  for(const result of ['miss','won','complete']){
   const packet=read(),dto=packet.kunta;
   const held=result!=='miss',button=held?'查看面具':'面具去处';
   const chest={...spec.reward,claimedAt:50,maskResult:result};
   if(held)dto.bag.push({...mask,instanceId:'from-chest'});
   if(result==='won')chest.mask={itemId:mask.itemId,name:mask.name};
   dto.raids={[id]:{orders:spec.orders,energy:spec.energy,enteredAt:1,wins:spec.stages.map(t=>({key:t.key,xpAdded:t.xp})),chest}};
   dto.relicStock[spec.reward.itemId]=3;
   const e=ui(dto.account,opt);await e.boot(packet);press(e,'宝箱记录');
   const old=press(e,button);
   const detail=e.get('.ex-specimen');
   assert.ok(detail.textContent.includes(mask.name));assert.match(detail.textContent,/第 1 关/);
   assert.match(detail.textContent,held?/已收集/:/未收集/);
   press(e,'返回宝箱');assert.match(e.app.textContent,/宝箱已打开/);
   press(e,button);press(e,'选择此关');
   old.click();assert.equal(e.app.dataset.page,'route');assert.equal(e.get('.ex-specimen'),null);
   assert.ok(e.button('前往备战'));assert.equal(actions(e).length,0);
   press(e,'探险图鉴');assert.equal(e.button('返回宝箱'),undefined);
  }
 }
});

test('侏罗森林 · 先指路给现场酋长，守卫战后能回地洞，不冒领、不代扣精力',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const g=sceneActivity(t),p=g.player('森林旅人','midao'),a=p.account;
 const read=()=>g.store.getKunta(a),act=body=>g.store.kuntaAction(a,clone(body),p.context);
 g.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 act({action:'enroll',expectedRevision:0,requestId:'forest-client-enroll'});
 p.visit('jurassicForest');
 const open=async area=>{
  const e=ui(a,{scene:'jurassicForest',search:'?area='+area});await e.boot(read());return e;
 };
 const pressAndAccept=async(e,label)=>{
  press(e,label);const req=posted(e);e.ack(req,act(req.options.body));await settle();g.tick(480);e.tick(480);
 };
 const first=await open(8);press(first,'勇闯远古地洞');
 assert.match(first.app.textContent,/60–65.*先击败森林里的部落酋长/);
 assert.equal(first.button('备战草蜘蛛'),undefined);press(first,'去挑战部落酋长');
 assert.deepEqual(first.messages[0].data,{type:'box-world:journey-go',rule:'explore',destination:'jurassicForest',target:1277});
 assert.equal(actions(first).length,0);
 const guard=await open(1277);press(guard,'前往备战');await pressAndAccept(guard,'战斗');
 for(let i=0;i<6&&!guard.button('去远古地洞');i++)await pressAndAccept(guard,'武器攻击');
 press(guard,'去远古地洞');
 assert.deepEqual(guard.messages[0].data,{type:'box-world:journey-go',rule:'explore',destination:'jurassicForest',target:8});
 const cave=await open(8);press(cave,'勇闯远古地洞');press(cave,'备战草蜘蛛');press(cave,'战斗');
 press(cave,'再想想');assert.equal(actions(cave).length,0);
 press(cave,'战斗');await pressAndAccept(cave,'确认入场');
 assert.equal(read().kunta.expedition.target.key,'raid:8:1');assert.equal(read().kunta.dojo.energy,95);
});

test('守卫教学楼 · 操场显示四位守卫，自选或按提示前往，真实战胜后再看资格与差额',async t=>{
 const {e,boot,read,accept,advance}=await game(t);
 press(e,'守卫教学楼');assert.equal(e.all('.ex-guard').length,4);
 assert.match(e.app.textContent,/操场守卫 0 \/ 4/);assert.equal(e.button('备战脑电波怪'),undefined);
 e.all('.ex-guard')[2].click();
 assert.deepEqual(e.messages.at(-1).data,{type:'box-world:journey-go',rule:'explore',destination:'boxSchool',target:1513});
 assert.equal(actions(e).length,0);
 const enemies=[1513,1073,1512,1072],next=['去挑战教导主任','去挑战外语老师','去挑战怪学生','去教学楼'];
 for(const [i,id] of enemies.entries()){
  const guard=await boot({search:'?area='+id});
  press(guard,'前往备战');press(guard,'战斗');await accept(guard);
  while(read().kunta.expedition.status==='active'){
   press(guard,'武器攻击');await accept(guard);advance(guard);
  }
  press(guard,next[i]);assert.equal(guard.messages.at(-1).data.target,enemies[i+1]??1);
  const building=await boot();press(building,'守卫教学楼');
  assert.equal(actions(building).length,0);
  if(i<3){
   assert.equal(building.all('.ex-guard').filter(b=>b.disabled).length,i+1);
   press(building,next[i]);assert.equal(building.messages.at(-1).data.target,enemies[i+1]);
  }else{
   assert.match(building.app.textContent,/还差 25 密令/);assert.ok(building.button('备战脑电波怪').disabled);
   assert.equal(building.all('.ex-guard').length,0);
  }
 }
 assert.equal(read().kunta.dojo.energy,80);assert.equal(read().kunta.raids,undefined);
});

test('实验楼 · 守卫齐了可以直达，也能从教学楼收据切换，取消不扣费',async t=>{
 const {catalog}=require('./helpers/tower-client-fixture.cjs');
 const {read,a}=await game(t),book=await catalog();
 const school=book.expeditions.raids.find(r=>r.id===1),lab=book.expeditions.raids.find(r=>r.id===5);
 const packet=read(),dto=packet.kunta;
 dto.secretOrders=25;dto.explored=Object.fromEntries(school.campus.guards.map(id=>['sentry:'+id,{at:1}]));
 dto.raids={1:{enteredAt:1,orders:25,energy:15,wins:school.stages.map(t=>({key:t.key,xpAdded:t.xp,drop:{maskResult:'miss'}})),
  chest:{...school.reward,claimedAt:100}}};dto.relicStock[school.reward.itemId]=3;
 const e=ui(a);await e.boot(packet);press(e,'宝箱记录');press(e,'去实验楼');
 assert.deepEqual(e.messages.at(-1).data,{type:'box-world:journey-go',rule:'explore',destination:'boxSchool',target:5});
 assert.equal(actions(e).length,0);
 const labPage=ui(a,{search:'?area=5'});await labPage.boot(packet);press(labPage,lab.name);
 assert.match(labPage.app.textContent,/第 3 关.*25–30.*氟利昂面具/);
 press(labPage,'备战二氧化碳');press(labPage,'战斗');press(labPage,'再想想');
 assert.equal(actions(labPage).length,0);
 press(labPage,'战斗');press(labPage,'确认入场');
 const req=posted(labPage).options.body;
 assert.deepEqual([req.areaId,req.depth,req.orders,req.energy,req.confirmed],[5,1,25,15,true]);
 dto.raids[1].wins[0].drop={maskResult:'won',mask:{itemId:'mask:cicada',name:'知了了面具'}};
 const wrong=ui(a);await wrong.boot(packet);
 assert.equal(wrong.button('宝箱记录'),undefined);assert.equal(actions(wrong).length,0);
});

test('六月两场 · 从首胜预估到备战依次切换四个整点，刷新提示不自动开战',async t=>{
 const {x,boot}=await game(t);
 x.advance(Date.parse('2013-06-06T12:59:59+08:00')-x.now());
 const e=await boot();assert.match(e.get('.ex-pass').textContent,/经验 \+15/);
 press(e,'前往备战');assert.match(e.get('.ex-hours').textContent,/下场双倍.*13:00.*\+15/);
 e.tick(1000);assert.match(e.get('.ex-hours').textContent,/副本经验 ×2.*13:00.*\+30/);
 e.tick(10800000);assert.match(e.get('.ex-hours').textContent,/下场双倍.*18:00.*\+15/);
 e.tick(7200000);assert.match(e.get('.ex-hours').textContent,/副本经验 ×2.*18:00.*\+30/);
 e.tick(7200000);assert.equal(e.get('.ex-hours'),null);
 assert.equal(actions(e).length,0);assert.equal(e.timerCount,0);
});

test('六月副本 · 备战后跨界按开战时段结算，获胜记录和次数必须与时段一致',async t=>{
 const {x,boot,advance,accept,read,a}=await game(t);
 x.advance(Date.parse('2013-06-19T19:59:59.999+08:00')-x.now());
 const e=await boot();assert.match(e.get('.ex-pass').textContent,/首胜 ×2.*经验 \+30/);
 press(e,'前往备战');press(e,'战斗');await accept(e);
 while(read().kunta.expedition.status==='active'){
  advance(e);press(e,'武器攻击');await accept(e);
 }
 advance(e);
 assert.match(e.get('.ex-result').textContent,/副本 ×2.*经验 \+30/);
 for(const modify of [v=>v.dungeonHours[0].end++,v=>v.expedition.startedAt++,
  v=>delete v.expedition.receipt.dungeonXp,v=>v.expedition.receipt.xpAdded++,
  v=>delete v.expedition.dungeonSession]){
  const packet=read(),bad=ui(a);modify(packet.kunta);await bad.boot(packet);
  assert.ok(bad.get('.ex-warning'));assert.equal(bad.button('前往备战'),undefined);
 }
 press(e,'下一关');press(e,'第 1 关 · 普通 · 已收集');
 press(e,'前往备战');assert.equal(e.get('.ex-hours'),null);
});

test('六月实验楼 · 换活动时段保留确认弹窗，不替玩家确认',async t=>{
 const {x,read,a}=await game(t);x.advance(Date.parse('2013-06-07T15:59:59+08:00')-x.now());
 const packet=read(),dto=packet.kunta;
 dto.secretOrders=25;dto.explored=Object.fromEntries([1072,1073,1512,1513].map(id=>['sentry:'+id,{at:1}]));
 const e=ui(a,{search:'?area=5'});await e.boot(packet);
 press(e,'夺回实验楼');press(e,'备战二氧化碳');press(e,'战斗');
 const yes=e.button('确认入场');assert.ok(yes);
 assert.match(e.get('.ex-hours').textContent,/副本经验 ×2/);
 e.tick(1000);assert.equal(e.button('确认入场'),yes);
 assert.match(e.get('.ex-hours').textContent,/下场双倍/);
 e.tick(7200000);assert.equal(e.button('确认入场'),yes);
 assert.match(e.get('.ex-hours').textContent,/副本经验 ×2.*18:00/);
 assert.equal(actions(e).length,0);
 press(e,'再想想');assert.equal(actions(e).length,0);
});

test('龙骨沙丘 · 地图、备战与确认均写明免费，返回六关或取消后无入场请求',async t=>{
 const opts={scene:'gravelDesert',search:'?area=7'};
 const {read}=await game(t,opts),packet=read(),e=ui(packet.kunta.account,opts);
 packet.kunta.secretOrders=0;
 await e.boot(packet);
 assert.equal(e.button('突袭火焰山'),undefined);
 press(e,'勇闯龙骨沙丘');
 assert.match(e.app.textContent,/45–50.*沙羽秃鹫.*赤领秃鹫.*大嘴秃鹫.*钻石砂.*大嘴秃鹫面具.*沙丘不扣密令和精力/);
 press(e,'返回六关地图');press(e,'勇闯龙骨沙丘');press(e,'备战沙羽秃鹫');
 press(e,'战斗');assert.match(e.app.textContent,/免费进入沙丘/);press(e,'再想想');
 assert.equal(actions(e).length,0);press(e,'战斗');press(e,'确认入场');
 const {body}=posted(e).options;assert.equal(body.areaId,7);assert.equal(body.depth,1);
 assert.equal(body.orders,0);assert.equal(body.energy,0);assert.equal(body.scene,'gravelDesert');
});

test('2013 年六关版只列出十地推荐等级，其他四地、野怪和旧远征不借用推荐值',async()=>{
 const {expeditionCatalog,expeditionTarget,bossMasks}=await import('../server/expedition-catalog.mjs');
 const {areas,raids}=expeditionCatalog(),stages=areas.filter(a=>!a.field);
 const advice=Object.fromEntries(areas.filter(a=>Object.hasOwn(a,'recommendedLevel')).map(a=>[a.name,a.recommendedLevel]));
 assert.deepEqual(advice,{教学楼:21,实验楼:21,蘑菇沼泽:23,野蛮花园:23,毒蝎巢穴:23,龙骨沙丘:25,荒芜之地:25,海底神殿:27,发条星球:29,荆棘虫谷:29});
 assert.deepEqual(stages.filter(a=>!a.recommendedLevel).map(a=>a.name),['热刺迷城','诺亚遗迹','迷失隧道','远古地洞']);
 assert.ok(raids.every(r=>!Object.hasOwn(r,'recommendedLevel')));
 assert.equal(bossMasks.length,84);assert.ok(bossMasks.every(m=>m.levelReq===1));
 for(const row of stages){
  assert.equal(row.stages.length,6);
  for(const stage of row.stages){
   assert.equal(stage.level,stage.depth*2);
   assert.deepEqual(stage,expeditionTarget(row.id,stage.depth));
  }
 }
 stages[0].recommendedLevel=100;assert.equal(expeditionCatalog().areas[0].recommendedLevel,21);
});

test('按推荐等级找面具保留 84 格，返回原地图与藏品不串页，跳转使用真实副本和关卡',async t=>{
 const {boot}=await game(t),e=await boot({search:'?view=album'});
 assert.equal(e.get('.ex-hunt'),null);press(e,'面具图鉴');press(e,'按等级排');
 const first=e.get('.ex-hunt'),ids=[],levels=[],keys=[];
 for(let page=0;page<4;page++){
  ids.push(...e.all('.ex-hunt').map(b=>Number(b.dataset.area)));
  levels.push(...e.all('.ex-advice').map(b=>b.textContent));
  keys.push(...e.all('.ex-item').map(b=>b.dataset.key));
  if(page<3)press(e,'下一页');
 }
 assert.deepEqual(ids,[1,5,2,3,11,7,12,10,14,9,4,6,13,8]);
 assert.deepEqual(levels,[21,21,23,23,23,25,25,27,29,29].map(n=>'推荐 '+n+' 级以上'));
 assert.equal(keys.length,84);assert.equal(new Set(keys).size,84);
 first.click();assert.equal(e.get('.ex-specimen'),null);
 e.all('.ex-hunt')[1].click();assert.doesNotMatch(e.get('.ex-specimen').textContent,/推荐/);
 press(e,'返回图鉴');press(e,'按地图排');assert.match(e.app.textContent,/1 \/ 4/);
 press(e,'下一页');assert.equal(Number(e.all('.ex-hunt')[1].dataset.area),4);
 press(e,'按等级排');press(e,'下一页');e.all('.ex-hunt')[1].click();
 assert.match(e.get('.ex-specimen').textContent,/大嘴秃鹫面具.*推荐 25 级以上.*1 级可佩戴/);
 press(e,'返回图鉴');assert.match(e.app.textContent,/2 \/ 4/);
 press(e,'查看藏品');assert.equal(e.get('.ex-sort-level'),null);assert.equal(e.get('.ex-hunt'),null);
 assert.match(e.app.textContent,/1 \/ 4/);press(e,'面具图鉴');press(e,'下一页');
 e.all('.ex-hunt')[2].click();press(e,'前往探险');
 assert.deepEqual(e.messages[0].data,{type:'box-world:journey-go',destination:'gravelDesert',rule:'explore',target:7,depth:1});
 assert.equal(actions(e).length,0);
});

test('补齐面具按持有和通关分别导航。宝箱先给普通、首胜没抽到、已集齐都能回到正确关卡',async t=>{
 const {a,read}=await game(t);
 const {catalog}=require('./helpers/tower-client-fixture.cjs');
 const cat=await catalog(),row=cat.expeditions.areas.find(r=>r.id===1);
 async function book(held,cleared){
  const e=ui(a),packet=read();
  for(const d of held)packet.kunta.bag.push({itemId:row.stages[d-1].bossMask,equippedSlot:d===3?'mask':null});
  packet.kunta.explored=Object.fromEntries(row.stages.slice(0,cleared).map(s=>[s.key,{misses:2}]));
  await e.boot(packet);press(e,'探险图鉴');press(e,'面具图鉴');
  e.get('.ex-hunt').click();assert.equal(actions(e).length,0);return e;
 }
 const chest=await book([1],0);
 assert.match(chest.get('.ex-specimen').textContent,/普通.*这枚已入手/);
 assert.match(chest.get('.ex-hunt').textContent,/1\/6 · 先过第 1 关/);
 press(chest,'返回图鉴');chest.all('.ex-item')[1].click();
 assert.ok(chest.button('选择此关').disabled);assert.doesNotMatch(chest.get('.ex-specimen').textContent,/这枚已入手/);
 const second=await book([1,3],3);
 assert.match(second.get('.ex-specimen').textContent,/优良.*再胜一次必得/);
 assert.match(second.get('.ex-hunt').textContent,/2\/6 · 找第 2 关/);
 press(second,'选择此关');assert.equal(second.app.dataset.page,'route');
 assert.equal(second.button('第 2 关 · 优良 · 已收集').getAttribute('aria-pressed'),'true');
 assert.equal(actions(second).length,0);
 const full=await book([1,2,3,4,5,6],6);
 assert.match(full.get('.ex-hunt').textContent,/6\/6 · 已集齐/);
 assert.match(full.get('.ex-specimen').textContent,/精致.*本关面具已佩戴/);
 assert.doesNotMatch(full.get('.ex-specimen').textContent,/这枚已入手/);
});

test('偷吃青草的兔子怪怪 · 体验入口、备战、战报、练习、重试和异常首胜记录',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),p=x.player('牧场守卫','midao'),a=p.account;
 x.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 const act=body=>x.store.kuntaAction(a,clone(body),p.context);
 act({action:'enroll',requestId:'rabbit-guard',expectedRevision:0});p.visit('5');
 const read=()=>x.store.getKunta(a),create=()=>ui(a,{search:'?view=rabbit',scene:'5'});
 const guide=create();await guide.boot(read());assert.match(guide.get('.tw-policy').textContent,/普通首胜 .100/);press(guide,'查看密使体验');
 assert.equal(guide.messages.at(-1).data.destination,'envoy');assert.equal(actions(guide).length,0);
 p.visit('4');const {day,slot,ticket}=x.store.getDreamTrial(a,p.context).trial;
 x.store.dreamTrialAction(a,{action:'claim',day,slot,ticket,requestId:'rabbit-trial',confirmed:true},p.context);
 p.visit('5');
 const e=create();await e.boot(read());
 const accept=async()=>{const req=posted(e);e.ack(req,act(req.options.body));await settle();};
 assert.match(e.get('.tw-policy').textContent,/首胜.*200/);
 press(e,'战斗');const request=posted(e),res=act(request.options.body);
 assert.equal(request.options.body.action,'startRabbit');assert.equal(request.options.body.confirmed,true);
 res.kunta.expedition.rabbitUntil=0;e.ack(request,res);await settle();
 assert.match(e.app.textContent,/需要重新核对/);
 press(e,'重试原操作');assert.deepEqual(posted(e).options.body,request.options.body);await accept();
 const fight=async()=>{
  while(read().kunta.expedition.status==='active'){x.tick(550);e.tick(550);press(e,'武器攻击');await accept();}
 };
 await fight();
 assert.match(e.app.textContent,/首胜经验 .200/);
 for(const patch of [
  k=>delete k.rabbit.first,k=>k.rabbit.first.xpAdded=0,k=>k.expedition.receipt.xpAdded=400,
  k=>k.expedition.receipt.first=false,k=>k.expedition.receipt.cardUsed={left:2},
  k=>k.expedition.target.art='nian',k=>k.expedition.scene='ranch',k=>k.expedition.rules.energy=5
 ]){
  const bad=create(),result=read();patch(result.kunta);await bad.boot(result);
  assert.match(bad.app.textContent,/需要重新核对/);assert.equal(actions(bad).length,0);
 }
 press(e,'再练一次');assert.match(e.get('.tw-policy').textContent,/仅练习/);
 press(e,'战斗');await accept();await fight();
 assert.match(e.app.textContent,/不重复发放经验/);assert.equal(read().kunta.totalXp,200);
});

test('冬季黄巾 · 夏季与冬季切换不扣费，冬季开战明确确认，收据中的面具必须属于该守将',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),p=x.player('新兵蛋','midao'),a=p.account;
 x.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 const act=body=>x.store.kuntaAction(a,clone(body),p.context);
 act({action:'enroll',requestId:'winter-guard-first',expectedRevision:0});p.visit('6');
 const create=()=>ui(a,{search:'?area=2301',scene:'6'}),e=create(),read=()=>x.store.getKunta(a);
 const accept=async()=>{const req=posted(e);e.ack(req,act(req.options.body));await settle();};
 await e.boot(read());
 press(e,'2012 冬季');
 assert.match(e.app.textContent,/较常见.*管亥.*较稀有.*程志远/);
 assert.doesNotMatch(e.get('.ex-masks').textContent,/张燕|张飞/);
 press(e,'2011 夏季');assert.match(e.app.textContent,/密使专属/);
 press(e,'2012 冬季');press(e,'前往备战');press(e,'重选');
 assert.equal(actions(e).length,0);
 press(e,'前往备战');press(e,'战斗');
 const body=posted(e).options.body;
 assert.equal(body.action,'startTurban');assert.equal(body.areaId,2301);assert.equal(body.envoy,false);assert.equal(body.confirmed,true);
 assert.equal(body.maskPool,undefined);assert.equal(body.scene,'6');
 await accept();
 while(read().kunta.expedition.status==='active'){
  x.tick(480);e.tick(480);press(e,'武器攻击');await accept();
 }
 assert.match(e.app.textContent,/冬季 · /);
 press(e,'重新选择');assert.doesNotMatch(e.get('.ex-masks').textContent,/张燕|张飞/);
 const other=create(),bad=read();
 bad.kunta.expedition.receipt.mask={name:'张燕面具',itemId:'mask:zhangyan'};
 bad.kunta.expedition.receipt.maskResult='won';
 await other.boot(bad);assert.match(other.app.textContent,/核对/);
 assert.equal(actions(other).length,0);
});

test('救岛 · 浮石小怪提示重打掉石，材料数量、来源和回执不一致时停止展示',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),p=x.player('阿石','midao'),a=p.account;
 x.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 const act=body=>x.store.kuntaAction(a,clone(body),p.context);
 act({action:'enroll',requestId:'pumice-enroll',expectedRevision:0});p.visit('illusionSwamp');
 const create=()=>ui(a,{search:'?area=2402',scene:'illusionSwamp',reducedMotion:true});
 const e=create(),read=()=>x.store.getKunta(a);
 const accept=async()=>{const req=posted(e);e.ack(req,act(req.options.body));await settle();};
 await e.boot(read());assert.match(e.app.textContent,/每胜得 5 颗.*现有 0 颗/);
 press(e,'前往备战');press(e,'战斗');await accept();
 while(read().kunta.expedition.status==='active'){
  x.tick(1200);e.tick(1200);await settle();
  press(e,'武器攻击');await accept();
 }
 assert.match(e.app.textContent,/砂砾石 \+5.*现有 5 颗/);
 press(e,'重新选择');assert.match(e.app.textContent,/再胜可得 5 颗砂砾石，不再加经验/);
 for(const patch of [
  k=>delete k.expedition.receipt.stones,k=>k.expedition.receipt.stones.quantity=25,
  k=>k.expedition.receipt.stones.before=-1,k=>k.expedition.target.stones=50,k=>k.craterStones=0,
  k=>k.expedition.receipt.areaId=2401,k=>k.expedition.receipt.scene='gravelDesert',k=>k.expedition.attacks=0
 ]){
  const bad=create(),value=read();patch(value.kunta);await bad.boot(value);
  assert.match(bad.app.textContent,/战况需要重新核对/);assert.equal(actions(bad).length,0);
 }
});

test('城东放飞 · 兔子怪备战，首回包重查，核对十颗和战局一致才回城东',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),p=x.player('小灯笼','4'),a=p.account;
 x.store.cupidAction(a,{action:'lightStart',ticket:x.store.getCupid(a,p.context).cupid.ticket,
  requestId:require('node:crypto').randomUUID(),confirmed:true},p.context);
 p.visit('midao');x.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 const act=body=>x.store.kuntaAction(a,clone(body),p.context);
 act({action:'enroll',requestId:'light-guard',expectedRevision:0});p.visit('boxSchool');
 const read=()=>x.store.getKunta(a),create=()=>ui(a,{search:'?view=light',scene:'boxSchool'});
 const intro=create();await intro.boot(read());assert.match(intro.get('.tw-policy').textContent,/10 颗/);
 press(intro,'回城东');assert.equal(intro.messages.at(-1).data.destination,'east');assert.equal(actions(intro).length,0);
 const e=create();await e.boot(read());
 const accept=async()=>{const req=posted(e);e.ack(req,act(req.options.body));await settle();};
 press(e,'战斗');const request=posted(e),res=act(request.options.body);
 assert.equal(request.options.body.action,'startLight');assert.equal(request.options.body.confirmed,true);
 res.kunta.expedition.target.name='多多';e.ack(request,res);await settle();
 assert.match(e.app.textContent,/需要重新核对/);
 press(e,'重试原操作');assert.deepEqual(posted(e).options.body,request.options.body);await accept();
 while(read().kunta.expedition.status==='active'){x.tick(550);e.tick(550);press(e,'武器攻击');await accept();}
 assert.match(e.app.textContent,/爱心宝宝 \+10/);
 for(const patch of [
  k=>delete k.expedition.receipt.lights,k=>k.expedition.target.art='nian',k=>k.expedition.rules.energy=1,
  k=>k.expedition.receipt.lights.amount++,k=>k.expedition.receipt.lights.at--,k=>k.expedition.attacks=0,
  k=>k.expedition.receipt.lights.source='farm',k=>k.expedition.receipt.xpAdded=1
 ]){
  const bad=create(),result=read();patch(result.kunta);await bad.boot(result);
  assert.match(bad.app.textContent,/需要重新核对/);assert.equal(actions(bad).length,0);
 }
 press(e,'回城东');assert.equal(e.messages.at(-1).data.rule,'lantern');
});

test('战斗达人 · 备战退回不扣次数，入场断线查原单，只呈现核对过的十六根手杖',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),p=x.player('树下拾星','midao'),a=p.account;
 x.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 const act=body=>x.store.kuntaAction(a,clone(body),p.context);
 act({action:'enroll',requestId:'duoduo-guard',expectedRevision:0});p.visit('boxSchool');
 const read=()=>x.store.getKunta(a),create=()=>ui(a,{search:'?view=duoduo',scene:'boxSchool'});
 x.db.prepare("UPDATE kunta_state SET data=json_set(data,'$.capsules',json(?)) WHERE account=?")
  .run(JSON.stringify({draws:1,wealth:1,blessing:0}),a);
 const intro=create();await intro.boot(read());assert.match(intro.get('.tw-policy').textContent,/16 根/);
 press(intro,'回扭蛋机');assert.equal(intro.messages.at(-1).data.destination,'machine');assert.equal(actions(intro).length,0);
 const e=create();await e.boot(read());
 const accept=async()=>{const req=posted(e);e.ack(req,act(req.options.body));await settle();};
 press(e,'战斗');const request=posted(e),res=act(request.options.body);
 assert.equal(request.options.body.action,'startDuoduo');assert.equal(request.options.body.confirmed,true);
 res.kunta.duoduo.remaining=99;e.ack(request,res);await settle();
 assert.match(e.app.textContent,/需要重新核对/);
 press(e,'重试原操作');assert.deepEqual(posted(e).options.body,request.options.body);await accept();
 while(read().kunta.expedition.status==='active'){x.tick(550);e.tick(550);press(e,'武器攻击');await accept();}
 assert.match(e.app.textContent,/钻石手杖 .16/);assert.equal(read().kunta.duoduo.used,1);
 for(const patch of [
  k=>delete k.duoduo,k=>k.duoduo.used++,k=>k.expedition.summerDraw--,k=>k.expedition.target.art='nian',
  k=>k.expedition.rules.energy=1,k=>k.expedition.receipt.summer.amount++,k=>k.expedition.receipt.summer.day--,
  k=>k.expedition.receipt.summer.source='duoduo:other',k=>k.expedition.receipt.summer.stars=31,
  k=>k.expedition.receipt.fortune={points:1},k=>k.expedition.receipt.xpAdded=100
 ]){
  const bad=create(),result=read();patch(result.kunta);await bad.boot(result);
  assert.match(bad.app.textContent,/需要重新核对/);assert.equal(actions(bad).length,0);
 }
 press(e,'看活跃星');assert.equal(e.messages.at(-1).data.destination,'stars');
});

test('雪人呆呆 · 备战不领星，重查失败回包，战后和再进都能回到金蛋',async t=>{
 const {sceneActivity}=await import('./helpers/scene-activity.mjs');
 const x=sceneActivity(t),p=x.player('冬日团团','midao'),a=p.account;
 x.tick(Date.parse('2013-01-08T11:00:00+08:00')-x.now());
 const act=body=>x.store.kuntaAction(a,clone(body),p.context);
 const read=()=>x.store.getKunta(a),create=()=>ui(a,{search:'?view=snowman',scene:'midao'});
 const rookie=create();await rookie.boot(read());
 assert.match(rookie.app.textContent,/铁甲守卫/);assert.equal(actions(rookie).length,0);
 x.store.yinweiMissionAction(a,{action:'guard',missionId:1});
 act({action:'enroll',requestId:'snowman-guard',expectedRevision:0});
 const intro=create();await intro.boot(read());assert.match(intro.get('.tw-policy').textContent,/每天首次/);
 press(intro,'去砸金蛋');assert.equal(intro.messages.at(-1).data.destination,'gold');assert.equal(actions(intro).length,0);
 const e=create();await e.boot(read());press(e,'战斗');
 const request=posted(e),res=act(request.options.body);
 assert.equal(request.options.body.action,'startSnowman');assert.equal(request.options.body.confirmed,true);
 res.kunta.expedition.winterDay++;e.ack(request,res);await settle();
 assert.match(e.app.textContent,/需要重新核对|记录没有核对上/);
 press(e,'重试原操作');assert.deepEqual(posted(e).options.body,request.options.body);
 const accept=async()=>{const req=posted(e);e.ack(req,act(req.options.body));await settle();};
 await accept();assert.equal(e.get('.tw-arena').src,'assets/arena-winter.svg');
 while(read().kunta.expedition.status==='active'){x.tick(550);e.tick(550);press(e,'武器攻击');await accept();}
 const n=read().kunta.snowman.win.amount;
 assert.match(e.app.textContent,n?/幸运星 .1/:/没有掉落幸运星/);
 for(const patch of [
  k=>k.expedition.target.arena='meadow',k=>delete k.snowman,k=>delete k.snowman.win,k=>k.snowman.win.amount=1-n,
  k=>k.expedition.target.art='nian',k=>k.expedition.receipt.winter.amount=2,
  k=>k.expedition.receipt.winter.battle='other',k=>k.expedition.receipt.xpAdded=100
 ]){
  const bad=create(),result=read();patch(result.kunta);await bad.boot(result);
  assert.match(bad.app.textContent,/需要重新核对/);assert.equal(actions(bad).length,0);
 }
 press(e,'去砸金蛋');assert.equal(e.messages.at(-1).data.rule,'winterGift');
 const again=create();await again.boot(read());assert.equal(again.button('战斗'),undefined);
 press(again,'去砸金蛋');assert.equal(again.messages.at(-1).data.target.scene,'midao');
});
