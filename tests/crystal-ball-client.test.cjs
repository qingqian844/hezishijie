const test=require('node:test'),assert=require('node:assert/strict');
const counter=require('./helpers/scene-counter.cjs');
const companions='yk hmz ppg xxx hhh xlg llk pkx xlx mll bhz mxx'.split(' ');
function view(x,id=null,following=null,ring=false,op){
  const profile=structuredClone(x.owner);
  const {account,server,scene}=profile;
  if(id)profile.personalSpirit=id;
  profile.spirit=following;
  profile.spiritInstance=null;
  if(ring)profile.inventory.items=[['魔戒','12044',3,1]];
  const masks=[11,23,38,89,186,308,200,464,416],sky={start:511^11^89^416,masks,all:511};
  const ball={account,server,scene,selected:id,following,ring,sky,companions};
  return {profile,ball,...(op?{receipt:{...op,revision:++profile.revision}}:{})};
}
test('点选月份只预览，确认只交伙伴编号；核对回执、拒绝错领，关掉页面不采纳迟到的结果',async()=>{
  const x=counter('crystal','treeHouse');
  assert.equal(x.requests[0].url,'/api/crystal-ball');
  await x.reply(view(x));
  assert.equal(x.btn('召唤精灵').disabled,true);
  for(let i=1;i<=12;i++){
    x.btn('选择'+i+'月').click();
    assert.equal(x.btn('选择'+i+'月').attrs['aria-pressed'],'true');
    assert.equal(x.byId('list').querySelector('.stand').querySelector('.orb').children[0].src,'../../map/spirit/'+companions[i-1]+'.png');
  }
  assert.equal(x.requests.length,1);
  const b=x.btn('召唤精灵');b.click();b.click();
  assert.equal(x.requests.length,2);
  const op=x.requests.at(-1).body;
  assert.deepEqual(Object.keys(op).sort(),['action','companion','expectedRevision','requestId']);
  assert.equal(op.companion,'mxx');assert.equal(op.action,'choose');
  await x.reply(view(x,'hhh','hhh',false,op));
  assert.equal(x.adopted.length,0);x.btn('核对收据').click();
  assert.equal(x.requests.at(-1).body.requestId,op.requestId);
  await x.reply({...view(x,'mxx','mxx',false,op),replayed:true});
  assert.equal(x.adopted.length,1);assert.equal(x.owner.spirit,'mxx');
  assert.equal(x.btn('正在跟随').disabled,true);x.btn('收回伙伴').click();
  const recall=x.requests.at(-1);assert.equal(recall.body.action,'recall');
  x.root.BoxSceneCounter.close();assert.ok(recall.signal.aborted);
  await x.reply(view(x,'mxx',null,false,recall.body));
  assert.equal(x.adopted.length,1);assert.equal(x.owner.spirit,'mxx');
});

test('九星盘可重置、提示并领取一次，点亮操作不会边玩边记账',async()=>{
  const x=counter('crystal','treeHouse');await x.reply(view(x));x.btn('寻找魔戒').click();
  assert.ok(x.btn('领取魔戒').disabled);
  x.btn('第4颗星').click();x.btn('重新点亮').click();x.btn('提示').click();
  assert.equal(x.btn('第1颗星').focused,true);
  for(const n of [4,9,1])x.btn('第'+n+'颗星').click();
  assert.equal(x.requests.length,1);
  assert.equal(x.btn('提示').disabled,true);assert.equal(x.btn('领取魔戒').disabled,false);x.btn('领取魔戒').click();
  const op=x.requests.at(-1).body;assert.equal(op.presses,265);assert.equal(op.action,'ring');
  await x.reply(view(x,null,null,true,op));
  assert.equal(x.owner.inventory.items.length,1);assert.equal(x.btn('寻找魔戒'),undefined);
  assert.match(x.byId('hint').textContent,/获得魔戒/);
});

test('在外可用信物召唤、收回，未领取时有回树屋和精灵背包的入口',async()=>{
  const x=counter('crystal','7');await x.reply(view(x,'llk',null,true));
  assert.equal(x.btn('选择7月'),undefined);x.btn('用魔戒召唤').click();
  const f=x.requests.at(-1).body;
  assert.equal(f.action,'follow');await x.reply(view(x,'llk','llk',true,f));
  x.btn('收回伙伴').click();await x.reply(view(x,'llk',null,true,x.requests.at(-1).body));
  assert.equal(x.owner.spirit,null);assert.equal(x.owner.personalSpirit,'llk');
  x.btn('精灵背包').click();assert.equal(x.messages[0].destination,'spiritBook');
  const y=counter('crystal','1');await y.reply(view(y,'ppg'));
  assert.equal(y.btn('用魔戒召唤'),undefined);y.btn('去魔法树屋').click();
  assert.equal(y.messages[0].destination,'treeHouse');assert.equal(y.messages[0].rule,'crystal');
});

test('魔戒数量为零不能召唤；树屋内提示与重新召唤按钮一致',async()=>{
  const a=counter('crystal','1'),bad=view(a,'yk');
  bad.profile.inventory.items=[['魔戒','12044',3,0]];
  await a.reply(bad);
  assert.equal(a.btn('用魔戒召唤'),undefined);
  const b=counter('crystal','treeHouse');await b.reply(view(b,'yk'));
  b.btn('选择1月').click();
  assert.equal(b.btn('召唤回来').disabled,false);
  assert.match(b.byId('hint').textContent,/召唤回来/);
});
