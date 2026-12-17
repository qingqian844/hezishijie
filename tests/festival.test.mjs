import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const solutions=[
  ["红豆 小米 糯米","挑米 淘洗 小火煮","红枣"],
  ["红灯笼 红包 红春联","扫屋顶 擦桌子 拖地","财 祥 意","摊皮 放馅 捏紧"],
  ["红包","对折 剪花纹 展开","白菜 冬笋 萝卜","福 门"],
  ["帆 飞 泰","牛 虎 兔","竹笋","行礼 采青 谢幕"],
  ["满月","玉兔灯 鲤鱼灯 小虎灯","加水和面 包馅 煮熟","洋"]
];
const names=['红枣','鲜肉','白菜','冬笋','猪蹄'];
function solve(card,i,j){
  const selection=solutions[i][j].split(' ').map(piece=>card.choices.indexOf(piece));
  assert.equal(selection.length,card.need);assert.ok(selection.every(n=>n>=0));
  return {action:'finish',requestId:randomUUID(),ticket:card.ticket,selection};
}
function fixture(t){
  const x=sceneActivity(t),p=x.player('欢欢','newYearPlaza');
  const read=()=>x.store.getFestival(p.account,p.context);
  const act=body=>x.store.festivalAction(p.account,body,p.context);
  const cards=()=>read().festival.chapters;
  const cmd=(i=0,j=0)=>solve(cards()[i].steps[j],i,j);
  return {x,p,act,read,cmd,cards};
}

test('欢乐闹新年：原物品表五章十九步，仅十五个指定步骤首次得材料；重访及重启不补发',t=>{
  const {x,p,act,read,cmd,cards}=fixture(t),before=p.profile(),plan=cards(),items=[];
  assert.deepEqual(plan.map(ch=>ch.name),['过腊八喽','准备过大年','合家欢乐','正月闹新春','喜闹元宵']);
  assert.deepEqual(plan.map(ch=>ch.steps.length),[3,4,4,4,4]);
  assert.equal(new Set(plan.flatMap(ch=>ch.steps.map(q=>q.ticket))).size,19);
  assert.deepEqual(cards(),plan);
  for(const [i,ch] of [...plan.entries()].reverse()){
    assert.deepEqual(ch.material,{name:names[i],id:'710000'+(35+i)});
    for(const [j,card] of ch.steps.entries()){
      assert.equal(card.done,false);assert.ok(!('answer' in card)&&!('hint' in card));
      assert.equal(new Set(card.choices).size,card.choices.length);
      assert.ok(card.need>0&&card.need<card.choices.length);
      const gain=i===0||j!==1,choice=cmd(i,j);
      assert.equal(card.reward,gain);
      if(card.kind==='find')choice.selection.reverse();
      if(card.kind==='sort'||card.kind==='word'){
        const a=act({...choice,selection:[...choice.selection].reverse(),requestId:randomUUID()});
        assert.equal(a.receipt.correct,false);assert.equal(a.receipt.changed,false);
      }
      const a=act(choice);assert.equal(a.receipt.changed,gain);assert.equal(a.receipt.correct,true);
      assert.equal(a.replayed,false);assert.equal(a.festival.chapters[i].steps[j].done,true);
      if(gain)items.push([names[i],ch.material.id,3]);
      assert.deepEqual(p.profile().inventory.items,items);
      assert.deepEqual(act(choice).receipt,a.receipt);assert.equal(act(choice).replayed,true);
      const redo=act({...choice,requestId:randomUUID()});
      assert.equal(redo.receipt.correct,true);assert.equal(redo.receipt.changed,false);
      assert.deepEqual(redo.profile,a.profile);
    }
  }
  const after=p.profile();
  assert.equal(after.revision,before.revision+15);
  assert.deepEqual(after,{...before,inventory:{...before.inventory,items},revision:before.revision+15});
  x.tick(86400000*366);const v=read();
  assert.ok(v.festival.chapters.every(ch=>ch.steps.every(q=>q.done)));
  const s2=createStore({filename:x.filename,now:x.now,getLiveActor:a=>x.actors.get(a)});
  try{
    assert.deepEqual(s2.getFestival(p.account,p.context),v);
    assert.equal(s2.festivalAction(p.account,cmd(4,3),p.context).receipt.changed,false);
  }finally{s2.close();}
});

test('欢乐闹新年：同章按顺序；背包满或写入失败，进度和库存一起回滚',t=>{
  const {x,p,act,read,cmd}=fixture(t),before=read(),first=cmd();
  assert.throws(()=>act(cmd(0,2)),{code:'FESTIVAL_ORDER'});
  const bad=act({...first,selection:[0,1,2]});
  assert.equal(bad.receipt.correct,false);assert.ok(bad.receipt.feedback);assert.deepEqual(read(),before);
  const set=a=>x.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(a),p.account);
  const full=p.profile();full.inventory.items=Array.from({length:500},()=>['嫩树叶','71000015',3]);set(full);
  assert.throws(()=>act(first),{code:'FESTIVAL_FULL'});assert.deepEqual(p.profile(),full);
  set(before.profile);
  x.db.exec("CREATE TRIGGER stop_year BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'rollback');END;");
  assert.throws(()=>act(first),/rollback/);assert.deepEqual(read(),before);
  x.db.exec('DROP TRIGGER stop_year');
  assert.equal(act(first).receipt.changed,true);assert.equal(p.profile().inventory.items.length,1);
  assert.equal(x.db.prepare('SELECT COUNT(*) n FROM festival_steps').get().n,1);
});

test('欢乐闹新年 HTTP：检查会话、广场、分服、票据和实际选择；并发只入库一次',async t=>{
  const {x,p,cmd}=fixture(t),mate=x.player('岁岁','newYearPlaza'),events=[];
  const send=await activityApi(t,x,{onProfile:p=>events.push(p.revision)});
  const b=cmd(),path='festival/action';
  assert.equal((await send(null,'festival')).status,401);
  assert.equal((await send(p,'festival?chapter=1')).status,400);
  assert.equal((await send(p,'festival')).festival.chapters[0].steps[0].ticket,b.ticket);
  assert.equal((await send(p,path,b,'https://other.invalid')).status,403);
  assert.equal((await send(mate,path,b)).status,409);
  for(const patch of [{requestId:' '},{action:'get'},{material:'红枣'},{count:3},{selection:[]},{selection:null},
    {selection:[3,4,99]},{selection:[0,'1',2]},{selection:[0,1.1,2]},{selection:[0,1,0]},{selection:[1,1]},{ticket:24}])
    assert.equal((await send(p,path,{...b,...patch})).status,400,JSON.stringify(patch));
  assert.equal((await send(p,path,{...b,selection:[0,1,2]})).receipt.correct,false);
  assert.deepEqual(events,[]);
  const both=await Promise.all([send(p,path,b),send(p,path,b)]);
  assert.ok(both.every(r=>r.status===200));assert.equal(both.filter(r=>r.replayed).length,1);
  assert.equal((await send(p,path,{...cmd(0,1),requestId:b.requestId})).status,409);
  assert.equal((await send(p,path,cmd())).receipt.changed,false);
  const granted=p.profile().revision;assert.deepEqual(events,[granted]);assert.deepEqual(mate.profile().inventory.items,[]);
  p.visit('newYearPlaza',2);assert.equal((await send(p,path,b)).status,409);
  assert.equal((await send(p,path,cmd())).receipt.changed,false);
  p.visit('1');assert.equal((await send(p,'festival')).status,409);
  p.visit('newYearPlaza');x.actors.get(p.account).sessionId='away';
  assert.equal((await send(p,path,b)).status,409);assert.deepEqual(events,[granted]);
});
