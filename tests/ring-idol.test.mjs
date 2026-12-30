import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const rings=p=>p.inventory.items.filter(row=>String(row[1])==='12044');
function solution({start,masks,all}){
  for(let k=1;k<=all;k++){
    if(masks.reduce((out,m,i)=>k&(1<<i)?out^m:out,start)===all)return k;
  }
  assert.fail('九星盘无解');
}
function chamber(t,scene='pyramid'){
  const x=sceneActivity(t),p=x.player('探塔伙伴',scene);
  let serial=0;
  const read=(u=p)=>x.store.getCrystalBall(u.account,u.context);
  const post=(body,u=p)=>x.store.crystalBallAction(u.account,body,u.context);
  const cmd=(action,extra={})=>({action,...extra,expectedRevision:p.profile().revision,requestId:'idol_press_00'+(++serial)});
  const ring=(idol=true)=>{
    const {ball}=read();return cmd('ring',{presses:solution(ball.sky),...(idol?{temple:'pyramid',station:ball.server}:{})});
  };
  const seed=row=>{
    const q=p.profile();q.inventory.items.push(row);
    x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(q),p.account);
  };
  return {...x,p,read,post,cmd,ring,seed};
}
const err=code=>({code:'CRYSTAL_BALL_'+code});

test('蛇冠人像单独开九星盘，胜后本人手动领取，保留原精灵、背包和全部余额',t=>{
  const {p,read,post,cmd,ring}=chamber(t,'treeHouse');
  post(cmd('choose',{companion:'pkx'}));post(cmd('recall'));
  p.visit('6');p.visit('pyramid');
  const before=p.profile(),a=ring();
  assert.throws(()=>post({...a,presses:1}),err('STARS'));
  assert.equal(read().ball.ring,false);assert.deepEqual(p.profile(),before);
  const got=post(a),after=p.profile();
  assert.equal(got.receipt.account,p.account);assert.equal(got.receipt.itemId,'12044');
  assert.equal(got.receipt.temple,'pyramid');assert.equal(got.receipt.station,1);
  assert.equal(got.receipt.revision,a.expectedRevision+1);assert.equal(got.replayed,false);
  assert.deepEqual(rings(after),[['魔戒','12044',3,1]]);
  assert.deepEqual(after.inventory.items,[...before.inventory.items,['魔戒','12044',3,1]]);
  assert.deepEqual(after,{...before,inventory:{...before.inventory,items:after.inventory.items},revision:before.revision+1});
  assert.throws(()=>post(ring()),err('OWNED'));
  assert.equal(post(cmd('follow')).ball.following,'pkx');
  p.visit('treeHouse');assert.equal(post(cmd('choose',{companion:'yk'})).ball.following,'yk');
  assert.throws(()=>post(ring(false)),err('OWNED'));
  post(cmd('recall'));p.visit('7');assert.equal(post(cmd('follow')).ball.following,'yk');
  assert.deepEqual(rings(p.profile()),[['魔戒','12044',3,1]]);
});

test('未选精灵也可取戒，在树屋选好之前不能从人像虚构一只伙伴',t=>{
  const {p,post,cmd,ring}=chamber(t);
  const won=post(ring());
  assert.equal(won.ball.ring,true);assert.equal(won.ball.selected,null);
  assert.throws(()=>post(cmd('follow')),err('CHOOSE'));
  assert.throws(()=>post(cmd('choose',{companion:'hmz'})),err('TREE'));
  p.visit('treeHouse');
  assert.equal(post(cmd('choose',{companion:'hmz'})).ball.following,'hmz');
  assert.equal(rings(p.profile()).length,1);
});

test('旧树屋通关记录继续生效，同为唯一的 12044，旧数量省略和空格均兼容',t=>{
  const a=chamber(t,'treeHouse'),original=a.ring(false),old=a.post(original);
  a.p.visit('pyramid');
  assert.throws(()=>a.post(a.ring()),err('OWNED'));
  assert.equal(a.post(original).replayed,true);
  assert.deepEqual(rings(old.profile),rings(a.p.profile()));
  const b=chamber(t);
  b.seed(['旧信物',12044,3]);
  assert.equal(b.read().ball.ring,true);
  assert.throws(()=>b.post(b.ring()),err('OWNED'));
  assert.deepEqual(rings(b.p.profile()),[['旧信物',12044,3]]);
  const c=chamber(t);
  c.seed(['魔戒','12044',3,0]);
  assert.equal(c.read().ball.ring,false);
  assert.deepEqual(rings(c.post(c.ring()).profile),[['魔戒','12044',3,1]]);
});

test('核旧单不会补发，换站重读原地回执和当前伙伴，别人的单号无效',t=>{
  const {p,read,post,cmd,ring,player}=chamber(t);
  const request=ring(),check={...request,check:true};
  assert.throws(()=>post(check),err('MISSING'));
  assert.equal(read().ball.ring,false);
  const won=post(request);
  assert.equal(post(request).replayed,true);
  assert.throws(()=>post({...check,station:3}),err('CONFLICT'));
  const {temple,station,...tree}=request;
  assert.throws(()=>post(tree),err('CONFLICT'));
  const stranger=player('后来伙伴','pyramid');
  assert.throws(()=>post(check,stranger),err('MISSING'));
  assert.equal(read(stranger).ball.ring,false);
  p.visit('treeHouse',2);post(cmd('choose',{companion:'ppg'}));
  const before=p.profile(),got=post(check);
  assert.equal(got.replayed,true);assert.deepEqual(got.receipt,won.receipt);
  assert.equal(got.ball.server,2);assert.equal(got.ball.following,'ppg');
  assert.deepEqual(got.profile,before);assert.deepEqual(p.profile(),before);
});

test('塔外、跨站、互动中、旧盘、假分数和错过期次的操作不发戒指',t=>{
  const {p,actors,post,ring}=chamber(t),old=ring();
  assert.throws(()=>post(ring(false)),err('TREE'));
  for(const bad of [{temple:'zuma'},{station:'1'},{station:0},{check:false},{points:2500},
    {pressed:true},{award:'12044'},{presses:512},{presses:[1,2]}])
    assert.throws(()=>post({...old,...bad}),err('FIELDS'));
  actors.get(p.account).spiritInteraction=true;
  assert.throws(()=>post(old),err('BUSY'));
  p.visit('6');assert.throws(()=>post(ring()),err('PYRAMID'));
  p.visit('treeHouse');assert.throws(()=>post(ring()),err('PYRAMID'));
  p.visit('pyramid',2);assert.throws(()=>post(old),err('PYRAMID'));
  p.visit('pyramid',1);assert.throws(()=>post(old),err('STALE'));
  assert.equal(rings(p.profile()).length,0);
});

test('魔戒沿用水晶球接口，拒绝未解的盘面，只在首次取戒时通知同场',async t=>{
  const x=chamber(t),seen=[],req=await activityApi(t,x,{onProfile:p=>seen.push(p.revision)});
  const a=x.ring(),path='crystal-ball/action';
  assert.equal((await req(x.p,path,{...a,presses:1})).status,409);
  const won=await req(x.p,path,a);
  assert.equal(won.status,200);assert.equal(won.ball.ring,true);
  const check=await req(x.p,path,{...a,check:true});
  assert.equal(check.status,200);assert.equal(check.replayed,true);
  assert.equal(check.receipt.revision,won.receipt.revision);assert.equal(seen.length,1);
});
