import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';

const layouts=[
  ['dawn',[4,5,0,2,3,1]],
  ['lotus',[3,8,7,6,1,2,4,5,0]],
  ['orbit',[9,7,10,2,8,11,1,4,3,6,0,5]]
];
function steps(page){
  const pieces=layouts[page][1].slice(),moves=[];
  for(let i=0;i<pieces.length;i++){
    if(pieces[i]===i)continue;
    const j=pieces.indexOf(i);
    moves.push([i,j]);[pieces[i],pieces[j]]=[pieces[j],pieces[i]];
  }
  return moves;
}
const rings=p=>p.inventory.items.filter(v=>String(v[1])==='12044');
const err=code=>({code:'CRYSTAL_BALL_'+code});
function crate(t){
  const x=sceneActivity(t),p=x.player('星砂画匠','pyramid');
  let serial=0;
  const read=(who=p)=>x.store.getCrystalBall(who.account,who.context);
  const post=(body,who=p)=>x.store.crystalBallAction(who.account,body,who.context);
  const order=(action,fields)=>({action,expectedRevision:p.profile().revision,requestId:'mural-turn-00'+(++serial),...fields});
  const sheet=i=>order('restorePicture',{temple:'pyramid',station:p.profile().server,plate:layouts[i][0],account:p.account,swaps:steps(i)});
  const stars=()=>{
    const {ball:{sky:{start,masks,all}}}=read();
    for(let presses=1;presses<=all;presses++)if(masks.reduce((v,m,i)=>presses&(1<<i)?v^m:v,start)===all)
      return order('ring',{presses,...(p.profile().scene==='pyramid'?{temple:'pyramid',station:p.profile().server}:{})});
    assert.fail('没有找到九星盘解法');
  };
  const seed=row=>{
    const old=p.profile();old.inventory.items.push(row);
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(old),p.account);
  };
  return {...x,p,read,post,order,sheet,stars,seed};
}

test('金字塔木匣 · 三幅图按序复原，前两次不改背包或伙伴，第三次共用唯一魔戒',t=>{
  const x=crate(t),{read,post,p,sheet,stars,order}=x;
  p.visit('treeHouse');post(order('choose',{companion:'yk'}));post(order('recall'));
  assert.equal(read().pictures,undefined);
  p.visit('pyramid');
  const old=p.profile(),first=sheet(0);
  assert.deepEqual(read().pictures,{edition:'may2012',pages:[]});
  assert.throws(()=>post(sheet(1)),err('ORDER'));
  assert.throws(()=>post(sheet(2)),err('ORDER'));
  const one=post(first);
  assert.equal(one.receipt.changed,false);assert.equal(one.receipt.itemId,null);
  assert.deepEqual(one.profile,old);assert.equal(one.pictures.pages.length,1);
  assert.equal(post(first).replayed,true);
  assert.throws(()=>post(sheet(0)),err('ORDER'));
  assert.throws(()=>post(sheet(2)),err('ORDER'));
  const two=post(sheet(1));assert.deepEqual(two.profile,old);assert.equal(two.ball.ring,false);
  assert.equal(two.pictures.pages.length,2);assert.deepEqual(two.pictures.pages[0],one.receipt);
  const third=sheet(2),three=post(third);
  assert.equal(three.receipt.changed,true);assert.equal(three.receipt.itemId,'12044');
  assert.deepEqual(three.pictures.pages.map(r=>r.plate),['dawn','lotus','orbit']);
  assert.deepEqual(three.profile,{...old,inventory:{...old.inventory,items:[...old.inventory.items,['魔戒','12044',3,1]]},revision:old.revision+1});
  assert.equal(post(third).replayed,true);
  assert.throws(()=>post(sheet(2)),err('ORDER'));assert.throws(()=>post(stars()),err('OWNED'));
  p.visit('treeHouse');assert.throws(()=>post(stars()),err('OWNED'));
  p.visit('7');assert.equal(post(order('follow')).ball.following,'yk');
  assert.deepEqual(rings(p.profile()),[['魔戒','12044',3,1]]);
});

test('金字塔木匣 · 逐次复算换位，拒绝漏步、越界、同格、伪造结算和串图',t=>{
  const {p,read,post,sheet,stars}=crate(t),old=p.profile();
  for(let i=0;i<3;i++){
    const q=sheet(i),pairs=q.swaps;
    for(const invalid of [null,{},'0',[],[0,1],[[0]],[['0',3]],[[1,1]],[[0,1,2]],[[0,-1]],[[0,layouts[i][1].length]],Array(129).fill([0,1])])
      assert.throws(()=>post({...q,swaps:invalid}),err('SWAPS'));
    for(const extras of [{itemId:'12044'},{award:true},{plate:1},{account:'other'},{station:'1'},{station:0},
        {presses:stars().presses},{temple:'treeHouse'},{requestId:'1'},{check:0},{expectedRevision:null}])
      assert.throws(()=>post({...q,...extras}),err('FIELDS'));
    assert.throws(()=>post({...q,swaps:pairs.slice(0,-1)}),err('PICTURE'));
    assert.throws(()=>post({...q,swaps:pairs.concat([[0,1]])}),err('PICTURE'));
    assert.deepEqual(p.profile(),old);assert.equal(read().pictures.pages.length,i);
    const alt={...q,swaps:[[0,1],[1,0],...pairs]};
    assert.equal(post(alt).replayed,false);assert.throws(()=>post(q),err('CONFLICT'));
  }
});

test('金字塔木匣 · 只在本人的已连金字塔交图，现场、站台和背包发生变化先重新看',t=>{
  const {actors,post,sheet,p,read}=crate(t),first=sheet(0);
  const actor=actors.get(p.account),old={...actor};
  for(const extra of [{owner:'somebody'},{teamId:'1000'},{account:'nobody'}]){
    actors.set(p.account,{...old,...extra});assert.throws(()=>post(first),err('PYRAMID'));
  }
  actors.set(p.account,{...old,spiritInteraction:true});assert.throws(()=>post(first),err('BUSY'));
  p.visit('6');assert.throws(()=>post(sheet(0)),err('PYRAMID'));
  p.visit('treeHouse');assert.throws(()=>post(sheet(0)),err('PYRAMID'));
  p.visit('pyramid',2);assert.throws(()=>post(first),err('PYRAMID'));
  p.visit('pyramid');assert.throws(()=>post(first),err('STALE'));
  assert.equal(read().pictures.pages.length,0);
  actors.get(p.account).sessionId='different';assert.throws(()=>post(sheet(0)),err('ROOM'));
});

test('金字塔木匣 · 丢单只查原号，重开存档和换站后读原站与本人背包，另一人不能借单推进',t=>{
  const x=crate(t),{p,player,post,sheet,read}=x;
  const a=sheet(0),check={...a,check:true};
  assert.throws(()=>post(check),err('MISSING'));const one=post(a);
  const other=player('路过画师','pyramid');
  assert.throws(()=>post(check,other),err('FIELDS'));
  assert.throws(()=>post({...check,account:other.account},other),err('MISSING'));
  assert.equal(read(other).pictures.pages.length,0);
  p.visit('pyramid',2);
  assert.throws(()=>post({...check,station:2}),err('CONFLICT'));
  const same=post(check);
  assert.equal(same.replayed,true);assert.equal(same.ball.server,2);
  assert.deepEqual(same.receipt,one.receipt);
  const b=post(sheet(1));assert.equal(b.ball.ring,false);
  p.visit('pyramid',3);
  const reopened=createStore({filename:x.filename,now:x.now,getLiveActor:id=>x.actors.get(id)});
  try{
    const before=reopened.getCrystalBall(p.account,p.context);
    assert.equal(before.ball.ring,false);assert.deepEqual(before.pictures.pages.map(v=>v.station),[1,2]);
    const last=sheet(2);
    const got=reopened.crystalBallAction(p.account,last,p.context);
    p.visit('pyramid',20);
    const recovered=post({...last,check:true});
    assert.equal(recovered.receipt.station,3);assert.deepEqual(recovered.receipt,got.receipt);
    assert.equal(recovered.ball.server,20);assert.equal(recovered.replayed,true);
    assert.equal(rings(p.profile()).length,1);
  }finally{reopened.close();}
});

test('金字塔木匣 · 树屋与人像先发、旧数字行、缺省数量或原空格只沿用同一枚',t=>{
  for(const route of ['树屋','人像','旧档','空格']){
    const {p,post,read,seed,sheet,stars}=crate(t);
    if(route==='旧档')seed(['旧魔戒',12044,3]);
    if(route==='空格')seed(['魔戒','12044',3,0]);
    post(sheet(0));
    if(route==='树屋'){p.visit('treeHouse');post(stars());p.visit('pyramid');}
    if(route==='人像')post(stars());
    const old=p.profile();post(sheet(1));const r=post(sheet(2));
    assert.equal(read().ball.ring,true);assert.equal(r.receipt.changed,route==='空格');
    assert.equal(r.receipt.itemId,'12044');
    assert.equal(rings(r.profile).length,1);
    if(route!=='空格')assert.deepEqual(r.profile,old);
    else assert.deepEqual(rings(r.profile),[['魔戒','12044',3,1]]);
    assert.throws(()=>post(stars()),err('OWNED'));
  }
});

test('金字塔木匣 · 原盘和拼图不可借用彼此回单号，最后入包失败能保留前两幅',t=>{
  const x=crate(t),{p,post,sheet,stars,read}=x;
  const a=sheet(0);post(a);
  assert.throws(()=>post({...stars(),requestId:a.requestId}),err('CONFLICT'));
  post(sheet(1));
  x.db.exec("CREATE TRIGGER temp_mural BEFORE INSERT ON temple_picture_pages WHEN NEW.page=2 BEGIN SELECT RAISE(ABORT,'hold'); END");
  const final=sheet(2),old=p.profile();
  assert.throws(()=>post(final),/hold/);
  assert.deepEqual(p.profile(),old);assert.equal(read().pictures.pages.length,2);
  x.db.exec('DROP TRIGGER temp_mural');
  const owned=stars();post(owned);
  assert.throws(()=>post({...sheet(2),requestId:owned.requestId}),err('CONFLICT'));
  assert.equal(post(sheet(2)).receipt.changed,false);
});

test('金字塔木匣 HTTP · 连击同号和异号，只有真正入包时向同场发布一次',async t=>{
  const x=crate(t),{p,sheet,stars}=x,seen=[];
  const req=await activityApi(t,x,{onProfile:q=>seen.push(q.revision)});
  const post=b=>req(p,'crystal-ball/action',b);
  const a=sheet(0),b=sheet(1);
  assert.equal((await req(p,'crystal-ball')).pictures.edition,'may2012');
  assert.equal((await post({...a,swaps:[[0,1]]})).status,409);
  const first=await Promise.all([post(a),post(a)]);
  assert.deepEqual(first.map(r=>r.replayed).sort(),[false,true]);
  const second=await Promise.all([post(b),post(sheet(1))]);
  assert.deepEqual(second.map(r=>r.status).sort(),[200,409]);assert.deepEqual(seen,[]);
  const last=sheet(2),final=await Promise.all([post(last),post(last)]);
  assert.deepEqual(final.map(r=>r.replayed).sort(),[false,true]);
  assert.equal((await post({...last,check:true})).replayed,true);
  assert.equal((await post(stars())).status,409);
  assert.deepEqual(seen,[p.profile().revision]);assert.equal(rings(p.profile()).length,1);
});

test('金字塔木匣 HTTP · 末图和旧星盘在同一版本交卷，双方共用唯一背包格',async t=>{
  const x=crate(t),seen=[],req=await activityApi(t,x,{onProfile:q=>seen.push(q.revision)});
  const post=b=>req(x.p,'crystal-ball/action',b);
  x.post(x.sheet(0));x.post(x.sheet(1));
  const pair=await Promise.all([post(x.stars()),post(x.sheet(2))]);
  assert.deepEqual(pair.map(v=>v.status).sort(),[200,409]);
  if(pair[1].status===409){
    assert.equal(x.read().pictures.pages.length,2);
    const third=await post(x.sheet(2));
    assert.equal(third.status,200);assert.equal(third.receipt.changed,false);
  }
  assert.deepEqual(seen,[x.p.profile().revision]);
  assert.deepEqual(rings(x.p.profile()),[['魔戒','12044',3,1]]);
  assert.equal(x.read().pictures.pages.length,3);
});
