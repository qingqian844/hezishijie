import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {magicCount} from '../server/magic-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

function quest(t){
  const x=sceneActivity(t,{getPresence:id=>({...x.actors.get(id),online:true,authenticated:true})});
  const {player,store,db}=x,a=player('小溪','7'),b=player('雪梨','boomzone'),c=player('听雨','boomzone');
  const update=(p,f)=>{
    const u=p.profile();f(u);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(u),p.account);
  };
  const read=(p=a)=>store.getSummer(p.account,p.context);
  const book=(p=a)=>read(p).summer.books.frog;
  const act=(cmd,p=a)=>store.summerAction(p.account,cmd,p.context);
  const body=(action,answer,p=a)=>({action,requestId:randomUUID(),story:'frog',ticket:book(p).ticket,
    ...(answer?{answer}:{})});
  const move=(action,answer,p=a)=>act(body(action,answer,p),p);
  const battle=(p,data)=>store.worldBattleAction(p.account,{requestId:randomUUID(),...data},p.context);
  const enter=(p,suit)=>battle(p,{action:'saolei-join',suit});
  const start=()=>{enter(a,'purple');return enter(b,'red').worldBattles.saolei;};
  const open=async (key,p=a)=>{
    const ui=counter('pond',p.profile().scene,'#'+key,{},p.profile());
    await ui.reply(read(p));return ui;
  };
  const seed=(p,step,marks=20)=>update(p,u=>{u.summerStories={frog:{step,marks}};});
  const helm=()=>update(a,u=>{u.outfit.hat='space';u.inventory.caps.push(['space','太空头盔',0,'Infinity']);});
  return {...x,a,b,c,read,book,body,move,act,open,update,battle,enter,start,seed,helm};
}

test('青蛙公主 · 两次十份采集、实际双人传雷和领取魔法棒全流程互不代刷',async t=>{
  const q=quest(t),{a,b,c,book,move,act,body,open,update,store,helm,start,tick}=q;
  const api=await activityApi(t,q);
  a.mission('1001',0);const progress=a.progress();
  const press=async(key,label)=>{
    const ui=await open(key);const trigger=ui.btn(label);assert.ok(trigger,label);trigger.click();
    const cmd=ui.requests.at(-1).body,r=await api(a,'summer/action',cmd);
    assert.equal(r.status,200,label);await ui.reply(r);assert.equal(ui.adopted.length,1,label);
    return ui;
  };
  const first=await press('agua','答应帮阿瓜');
  first.btn('去城西找公主').click();assert.equal(first.messages.at(-1).destination,'west');
  a.visit('3');await press('west','记下荆棘草');assert.equal(book().step,2);
  const initial=body('thorn');assert.throws(()=>act(initial),{code:'SUMMER_PLACE'});
  assert.equal((await api(b,'summer/action',initial)).status,409);
  async function collect(rope){
    const place=rope?'blackHole':'tribe',outside=rope?'10':'dinosaur',entry=rope?'rope':'thorn';
    const action=rope?'twine':'thorn';
    for(let i=0;i<10;i++){
      a.visit(place);
      const cmd=body(action);
      assert.throws(()=>act({...cmd,count:10}),{code:'SUMMER_FIELDS'});
      const ui=await open(entry);
      const trigger=ui.btn(rope?'拾一条卷卷麻绳':'摘一棵荆棘草');
      assert.ok(trigger);trigger.click();trigger.click();assert.equal(ui.requests.length,2);
      const req=ui.requests.at(-1).body,r=act(req);
      assert.equal(act(req).replayed,true);assert.equal(book().marks,i+1+(rope?10:0));
      assert.equal(book().spent,i<9);await ui.reply(r);assert.equal(ui.adopted.length,1);
      if(i===9)break;
      ui.btn(rope?'回梦乡再进来':'回恐龙岛再进来').click();assert.equal(ui.messages[0].destination,'exit');
      a.visit(place);a.visit(place,2);a.visit(place,1);
      assert.throws(()=>move(action),{code:'SUMMER_PICKED'});
      assert.throws(()=>act(cmd),{code:'SUMMER_ORDER'});
      a.visit(outside);assert.equal(book().spent,false);
    }
  }
  await collect(false);
  a.visit('3');await press('west','交出十棵荆棘草');
  a.visit('7');assert.throws(()=>move('identify','crown'),{code:'SUMMER_ANSWER'});
  const quiz=await open('agua');quiz.btn('只看皇冠').click();assert.equal(quiz.requests.length,1);
  await press('agua','核对梅花印记');
  a.visit('blackHole');assert.throws(()=>move('twine'),{code:'SUMMER_HELMET'});
  update(a,u=>{u.outfit.hat='space';});assert.throws(()=>move('twine'),{code:'SUMMER_HELMET'});
  helm();await collect(true);
  a.visit('7');await press('pond','交出十条麻绳');
  a.visit('boomzone');await press('tiger','请他收集火花');
  assert.throws(()=>move(null),{code:'SUMMER_FIELDS'});
  assert.throws(()=>move('spark'),{code:'SUMMER_ORDER'});
  q.seed(b,8);q.seed(c,8);
  const match=start();assert.equal(match.phase,'active');
  tick(14000);store.sweepWorldBattles();
  const victim=match.holder===a.account?a:b,champ=victim===a?b:a;
  assert.equal(victim.profile().scene,'volcano');assert.equal(champ.profile().scene,'boomzone');
  victim.visit('boomzone');
  assert.equal(book(a).step,9);assert.equal(book(b).step,9);
  assert.equal(book(c).step,8);assert.equal(champ.profile().coins-victim.profile().coins,10);
  await press('tiger','收下蓝舌火');
  a.visit('7');assert.throws(()=>move('wish','stone'),{code:'SUMMER_ANSWER'});
  const ui=await press('pond','照亮荆棘草人');
  assert.ok(ui.btn('在背包查看魔法棒'));assert.equal(book().done,true);
  assert.throws(()=>move('wish','effigy'),{code:'SUMMER_ORDER'});
  assert.equal(magicCount(a.profile().inventory.items,'princessWand'),1);
  assert.equal(magicCount(b.profile().inventory.items,'princessWand'),0);
  assert.deepEqual(a.progress(),progress);
  assert.equal(q.read().summer.books.rings.step,0);
});

test('雷老虎只等承诺之后的真实对局，不补算旧胜、退队、超时和旁观',t=>{
  const {store,a,b,c,book,seed,move,start,tick,battle,enter}=quest(t);
  a.visit('boomzone');seed(a,7);seed(b,8);seed(c,8);
  start();assert.throws(()=>move('promise'),{code:'SUMMER_BATTLE'});
  battle(a,{action:'saolei-leave'});assert.equal(book().step,7);assert.equal(book(b).step,8);
  move('promise');enter(a,'purple');tick(5100);store.sweepWorldBattles();
  tick(181000);store.sweepWorldBattles();
  assert.equal(book().step,8);assert.equal(book(b).step,8);assert.equal(book(c).step,8);
  const prior=store.getWorldBattles(a.account).worldBattles.saolei;
  assert.equal(prior.phase,'rest');
  tick(5100);store.sweepWorldBattles();b.visit('6');store.sweepWorldBattles();
  assert.equal(book().step,8);assert.equal(book(b).step,8);
});

test('终章 · 满包、数据库中断和错误回执都不吞奖励或多发',async t=>{
  const q=quest(t),{a,db,book,body,update,seed,open,act}=q;seed(a,10);
  const wand=()=>magicCount(a.profile().inventory.items,'princessWand');
  update(a,u=>{u.inventory.items.push(['公主魔法棒','princessWand',3,1000000]);});
  const cmd=body('wish','effigy');
  assert.throws(()=>act(cmd),{code:'SUMMER_FULL'});assert.equal(book().step,10);
  update(a,u=>{u.inventory.items.at(-1)[3]=2;});
  db.exec("CREATE TRIGGER hold_pond BEFORE INSERT ON summer_receipts BEGIN SELECT RAISE(ABORT,'lost');END");
  assert.throws(()=>act(cmd),/lost/);assert.equal(wand(),2);assert.equal(book().step,10);
  db.exec('DROP TRIGGER hold_pond');
  const ui=await open('pond');ui.btn('照亮荆棘草人').click();
  const answer=ui.requests.at(-1).body,result=act(answer);
  result.receipt.reward.count=3;await ui.reply(result);
  assert.equal(ui.adopted.length,0);assert.equal(act(answer).replayed,true);assert.equal(wand(),3);
  a.visit('7',2);assert.throws(()=>act(answer),{code:'SUMMER_CONFLICT'});
});
