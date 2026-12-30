const test=require('node:test'),assert=require('node:assert/strict');
const counter=require('./helpers/scene-counter.cjs');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const art='yk hmz ppg xxx hhh xlg llk pkx xlx mll bhz mxx'.split(' ');
const board={all:511,start:511^11^89^416,masks:[11,23,38,89,186,308,200,464,416]};
function view(x,ring=false,op){
  const profile=structuredClone(x.owner),{account,server,scene}=profile;
  if(ring)profile.inventory.items=[['魔戒','12044',3,1]];
  const ball={account,server,scene,companions:art,following:null,selected:null,ring,sky:board};
  if(!op)return {ball,profile};
  const receipt={...op,account,itemId:'12044',revision:op.expectedRevision+1};
  profile.revision=Math.max(receipt.revision,profile.revision);
  return {ball,profile,receipt,replayed:false};
}
function storage(){
  const values=new Map();
  return {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k),values};
}
const idol=(sessionStorage=storage(),initial)=>counter('crystal','pyramid','#pyramid',{sessionStorage},initial);
async function solve(x){
  await x.reply(view(x));
  x.btn('挑战九星盘').click();assert.ok(x.btn('领取魔戒').disabled);
  for(const i of [4,9,1])x.btn('第'+i+'颗星').click();
  assert.equal(x.btn('领取魔戒').disabled,false);
  assert.equal(x.requests.length,1);
  x.btn('领取魔戒').click();return x.requests.at(-1).body;
}

test('金字塔新增蛇冠人像，旧门、赛特魔球、拍卖行与张角原有标记都在',()=>{
  const read=f=>readFileSync(join(__dirname,'../public/legacy',f),'utf8');
  const scene=JSON.parse(read('scene-data.json')).find(s=>s.id==='pyramid');
  assert.ok(['pyramidO','zuma','auctionHall','expedition2302','ringIdol'].every(id=>scene.signs.some(s=>s.id===id)));
  assert.equal(scene.signs.filter(s=>s.id==='ringIdol').length,1);
  assert.equal(scene.doors.find(d=>d.id==='pyramidO').to,'6');
  assert.match(read('local-game.js'),/if\(id==='ringIdol'\)\{\s*if\(scene!=='pyramid'\)return;\s*stop\(\);return openYinweiFrame\('canvas\/crystal\/index\.html\?v=video-\d+#pyramid'/);
  assert.match(read('canvas/crystal/ring-idol.svg'),/本机自绘/);
});

test('树屋原盘与沙漠指路同在，从普通背包不会直接进入关卡',async()=>{
  const x=counter('crystal','treeHouse');await x.reply(view(x));
  assert.ok(x.btn('寻找魔戒'));x.btn('去吐哈拉沙漠').click();
  assert.equal(x.requests.length,1);assert.equal(x.messages[0].destination,'6');
  assert.equal(x.messages[0].target.scene,'treeHouse');
  const bag=counter('crystal','pyramid');await bag.reply(view(bag));
  assert.equal(bag.btn('挑战九星盘'),undefined);assert.ok(bag.btn('回场景找人像'));
  const wrong=counter('crystal','1','#pyramid');await wrong.reply(view(wrong));
  assert.equal(wrong.btn('挑战九星盘'),undefined);
});

test('蛇冠人像沿用九星盘，提示、重置、退出和重新解题都不自动领戒',async()=>{
  const x=idol();await x.reply(view(x));x.btn('挑战九星盘').click();
  x.btn('第2颗星').click();x.btn('重新点亮').click();x.btn('提示').click();
  assert.equal(x.btn('第1颗星').focused,true);
  x.btn('返回').click();assert.equal(x.requests.length,1);
  x.btn('挑战九星盘').click();
  for(const i of [4,9,1])x.btn('第'+i+'颗星').click();
  assert.equal(x.requests.length,1);x.btn('领取魔戒').click();
  const op=x.requests.at(-1).body;
  assert.deepEqual(Object.keys(op).sort(),['action','expectedRevision','presses','requestId','station','temple']);
  assert.equal(op.temple,'pyramid');assert.equal(op.station,1);assert.equal(op.presses,265);
  await x.reply(view(x,true,op));
  assert.equal(x.owner.inventory.items.length,1);assert.equal(x.btn('挑战九星盘'),undefined);
  x.btn('去背包找魔戒').click();assert.equal(x.messages[0].destination,'ringPack');
  assert.equal(x.messages[0].target.account,x.owner.account);
});

test('旧持有人去树屋换伙伴，不会再出现领戒按钮',async()=>{
  const x=idol(),old=view(x,true);
  old.profile.inventory.items=[['旧戒指',12044,3]];
  await x.reply(old);assert.equal(x.btn('挑战九星盘'),undefined);assert.equal(x.btn('领取魔戒'),undefined);
  x.btn('去魔法树屋').click();
  assert.equal(x.messages[0].destination,'treeHouse');assert.equal(x.messages[0].target.scene,'pyramid');
  assert.equal(x.requests.length,1);
});

test('错站、错盘、多枚或缺件的回执不采纳，只能查原单',async()=>{
  for(const corrupt of [
    packet=>packet.receipt.account='7444444',packet=>packet.receipt.itemId='12045',
    packet=>packet.receipt.station=2, packet=>packet.receipt.temple='treeHouse',
    packet=>packet.receipt.presses=10, packet=>packet.ball.sky={...board,masks:board.masks.slice().reverse()},
    packet=>packet.profile.inventory.items[0][3]=2,packet=>packet.profile.inventory.items=[],
    packet=>packet.profile.inventory.items.push(['魔戒','12044',3,1])
  ]){
    const x=idol(),op=await solve(x),bad=view(x,true,op);corrupt(bad);await x.reply(bad);
    assert.equal(x.adopted.length,0);x.btn('核对收据').click();
    assert.deepEqual({...x.requests.at(-1).body},{...op,check:true});
    await x.reply({...view(x,true,op),replayed:true});
    assert.equal(x.adopted.length,1);assert.ok(x.btn('去背包找魔戒'));
  }
});

test('断线重进和换站在同一页签只查本人原单，不影响其他账号',async()=>{
  const s=storage(),x=idol(s),op=await solve(x);
  assert.equal(s.values.size,1);x.root.BoxSceneCounter.close();
  const other=idol(s,{...x.owner,account:'7370002'});await other.reply(view(other));
  assert.equal(other.btn('核对原单'),undefined);
  const y=idol(s,{...x.owner,server:2,revision:9});await y.reply(view(y,true));
  assert.equal(y.btn('挑战九星盘'),undefined);y.btn('核对原单').click();
  assert.deepEqual({...y.requests.at(-1).body},{...op,check:true});
  await y.reply({...view(y,true,op),replayed:true});
  assert.equal(y.adopted.length,1);assert.equal(s.values.size,0);
  assert.match(y.byId('hint').textContent,/第 1 站.*第 2 站/);
  assert.equal(y.owner.revision,9);assert.equal(y.owner.server,2);
});
