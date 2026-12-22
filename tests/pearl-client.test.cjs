const {test}=require('node:test'),assert=require('node:assert/strict');
const counter=require('./helpers/scene-counter.cjs');
function environment(scene='coffee',hash=''){
  const x=counter('pearls',scene,hash);
  const {owner,requests}=x;
  const names=['小力菠菜','马马哈鱼','木木龙果','珊瑚','白珍珠','黑珍珠'];
  const items=['12041','12042','12043','12040','16013','16014'].map((id,i)=>({id,name:names[i],
    icon:'/legacy/'+(i<3?'canvas/alchemy/assets/items/'+['xiaolibocai','mamahayu','mumilongguo'][i]+'.png':'UI/item/'+id+'.svg'),
    ...(i<3?{materials:['测试','食材','配方']}:{}),quantity:i<3||i===3&&scene==='ditch'?1:0}));
  const pack=rows=>rows.filter(it=>it.quantity).map(it=>[it.name,['xiaolibocai','12042','mumilongguo'][items.findIndex(r=>r.id===it.id)]||it.id,3,it.quantity]);
  owner.inventory.items=pack(items);
  const data={profile:structuredClone(owner),pearls:{items,rules:{blackIn:4},account:owner.account,server:owner.server,scene}};
  const reply=(value=data)=>x.reply(value);
  const complete=(prize,spent)=>{
    const value=structuredClone(data);
    value.receipt={...requests.at(-1).body,spent,prize};value.profile.revision++;
    for(const row of value.pearls.items){if(row.id===prize)row.quantity++;if(spent.includes(row.id))row.quantity--;}
    value.profile.inventory.items=pack(value.pearls.items);
    return value;
  };
  return {...x,reply,complete,data};
}
test('抱抱兔收到三样食材再交珊瑚，取消、重复点击与查收同一笔测试',async()=>{
 const x=environment();await x.reply();assert.equal(x.requests[0].adoptProfile,false);
 x.btn('换珊瑚').click();assert.equal(x.requests.length,1);x.btn('再想想').click();assert.equal(x.requests.length,1);
 x.btn('换珊瑚').click();const yes=x.btn('确定');yes.click();yes.click();assert.equal(x.requests.length,2);
 assert.deepEqual(Object.keys(x.requests[1].body).sort(),['action','requestId']);
 const spent=['12041','12042','12043'];await x.reply(x.complete('16014',spent));assert.equal(x.adopted.length,0);
 x.btn('核对收据').click();assert.deepEqual(x.requests.at(-1).body,x.requests[1].body);
 await x.reply({...x.complete('12040',spent),replayed:true});assert.equal(x.adopted.length,1);
 assert.ok(x.btn('食材不足').disabled);assert.match(x.byId('hint').textContent,/没有再次扣除/);
 x.btn('码头租鲨鱼帽').click();assert.equal(x.messages[0].destination,'ditch');assert.equal(x.messages[0].rule,'pearl');
});
test('选贝壳不指定掉落，核对珍珠收据；无珊瑚不可开壳且可返回咖啡馆',async()=>{
 const x=environment('ditch');await x.reply();
 x.btn('打开第 2 枚贝壳').click();x.btn('确定').click();assert.deepEqual(Object.keys(x.requests.at(-1).body).sort(),['action','requestId']);
 await x.reply(x.complete('16013',['12040']));
 assert.ok(x.btn('打开第 1 枚贝壳').disabled);assert.match(x.byId('hint').textContent,/白珍珠.*一半/);
 x.btn('找抱抱兔').click();assert.equal(x.messages[0].destination,'coffee');
});
test('离开场景、换盒号、关面板后迟到的收据不能更新界面',async()=>{
 for(const kind of ['scene','account','close']){
  const x=environment('ditch');await x.reply();x.btn('贝壳 1').click();x.btn('确定').click();
  if(kind==='close')x.root.BoxSceneCounter.close();
  else {x.owner[kind]='different';x.events['box:profile']();}
  assert.equal(x.requests.at(-1).signal.aborted,true);await x.reply(x.complete('16014',['12040']));
  assert.equal(x.adopted.length,0);assert.equal(x.events['box:profile'],undefined);
 }
});

test('房间广播抢先到达时保留珊瑚收据；如有后续背包变化，仅发一次不带请求体的读取',async()=>{
  for(const newer of [false,true]){
    const x=environment();await x.reply();x.btn('换珊瑚').click();x.btn('确定').click();
    const v=x.complete('12040',['12041','12042','12043']);
    Object.assign(x.owner,structuredClone(v.profile));
    if(newer){x.owner.revision++;x.owner.inventory.items.push(['白珍珠','16013',3,1]);}
    x.events['box:profile']();assert.equal(x.requests.length,2);await x.reply(v);
    if(newer){
      assert.equal(x.requests[2].method,'GET');assert.equal(x.requests[2].body,undefined);
      v.profile=structuredClone(x.owner);v.pearls.items[4].quantity++;await x.reply(v);
      assert.equal(x.adopted.length,0);
    }
    assert.equal(x.requests.length,newer?3:2);assert.match(x.byId('hint').textContent,/珊瑚已经放入背包/);
  }
});
test('珍珠数量与背包不一致的响应不能覆盖本地资料',async()=>{
  const x=environment('ditch');await x.reply();x.btn('贝壳 1').click();x.btn('确定').click();
  const v=x.complete('16013',['12040']);v.pearls.items[4].quantity++;
  await x.reply(v);assert.equal(x.adopted.length,0);assert.ok(x.btn('核对收据'));
});

const token=n=>'46274348-88dd-46aa-949b-00000000000'+n;
function hunting(scene,entry,phase='select',spot=undefined){
 const x=environment(scene,'#'+entry),d=x.data;
 const h={phase,turn:phase==='idle'?null:token(1)};
 if(phase==='search')Object.assign(h,{id:'12041',picked:0,spot});
 if(phase!=='idle')d.profile.pearlHunt=h;
 d.pearls.hunt={phase,cap:5,turn:h.turn,...(spot?{id:h.id,picked:0,found:scene===spot,full:false}:{})};
 return x;
}
test('找珍珠 · 接委托需要确认，只有美人鱼处可以选，手记仅导航',async()=>{
 const x=hunting('coffee','rabbit','idle');await x.reply();x.btn('接下委托').click();x.btn('再想想').click();
 assert.equal(x.requests.length,1);x.btn('接下委托').click();x.btn('确定').click();
 const order=x.requests[1].body;assert.equal(order.action,'accept');assert.equal(order.turn,null);
 const d=structuredClone(x.data),step={phase:'select',turn:token(1)};
 d.profile.pearlHunt=step;d.profile.revision++;d.pearls.hunt={...step,cap:5};
 d.receipt={...order,after:step.turn};d.replayed=false;
 await x.reply(d);x.btn('去找咪咪美人鱼').click();assert.equal(x.messages[0].destination,'mimi');
 const view=hunting('ballRoom','guide');await view.reply();assert.equal(view.btn('选择小力菠菜'),undefined);
 const e=hunting('ballRoom','mimi');await e.reply();e.btn('选择小力菠菜').click();e.btn('确定').click();
 const cmd=e.requests[1].body;
 assert.equal(cmd.action,'choose');assert.equal(cmd.id,'12041');assert.equal(cmd.spot,undefined);
 const next=hunting('ballRoom','mimi','search','nongshe').data;
 next.profile.pearlHunt.turn=next.pearls.hunt.turn=token(2);next.profile.revision++;
 next.receipt={...cmd,after:token(2)};next.replayed=false;
 await e.reply(next);e.btn('农舍').click();assert.equal(e.messages[0].destination,'nongshe');
 assert.equal(e.messages[0].target.scene,'ballRoom');assert.equal(e.messages[0].rule,'pearl-search');
});
test('找珍珠 · 到场点实物才可捡，检查错食材和数量，断线重试只发原单',async()=>{
 const guide=hunting('nongshe','guide','search','nongshe');await guide.reply();
 assert.equal(guide.btn('拾取小力菠菜'),undefined);assert.ok(guide.btn('回场景找食材'));
 const e=hunting('nongshe','gather','search','nongshe');await e.reply();
 const go=e.btn('拾取小力菠菜');go.click();go.click();assert.equal(e.requests.length,2);
 const cmd=e.requests[1].body;
 assert.equal(cmd.action,'gather');assert.equal(cmd.scene,'nongshe');assert.equal(cmd.id,undefined);
 const next=structuredClone(e.data);
 next.profile.pearlHunt={phase:'search',turn:token(2),picked:1,spot:'baozipu',id:'12041'};
 next.pearls.hunt={...next.pearls.hunt,turn:token(2),picked:1,found:false};
 next.profile.inventory.items[0][3]=next.pearls.items[0].quantity=2;next.profile.revision++;
 next.receipt={...cmd,after:token(2),prize:'12041',before:1,quantity:2,picked:1};next.replayed=false;
 for(const change of [r=>r.receipt.prize='12042',r=>r.receipt.quantity=4,r=>r.pearls.hunt.full=true,
    r=>r.pearls.hunt.found=true,r=>r.profile.pearlHunt.spot='7',r=>r.receipt.turn=null]){
   const bad=structuredClone(next);change(bad);await e.reply(bad);
   assert.equal(e.adopted.length,0);e.btn('核对收据').click();assert.deepEqual(e.requests.at(-1).body,cmd);
 }
 await e.reply({...next,replayed:true});assert.equal(e.adopted.length,1);
 assert.equal(e.btn('拾取小力菠菜'),undefined);assert.match(e.byId('hint').textContent,/没有重复拾取/);
});

test('珍珠手记 · 选食材后可以去邮局，只导航不发送',async()=>{
 const e=hunting('nongshe','guide','search','nongshe');await e.reply();
 e.btn('邮寄食材').click();
 assert.equal(e.messages[0].destination,'mail');assert.equal(e.messages[0].rule,'pearl-search');assert.equal(e.requests.length,1);
 const choose=hunting('ballRoom','mimi');await choose.reply();assert.equal(choose.btn('邮寄食材'),undefined);
});
