import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

const maps=['1','square','coffee','7','6'];
const cap='10122',id='50008';
function fixture(t){
  const x=sceneActivity(t),{store,player,db}=x;
  const a=player('糖心小盒子','1'),b=player('焦糖味','1');
  const view=(p=a)=>store.getMemory(p.account,p.context);
  const sun=(p=a)=>view(p).sun;
  const wall=()=>store.getMedals(a.account,a.context).wall;
  const med=action=>({action,id,requestId:randomUUID(),ticket:wall().ticket});
  const medal=body=>store.medalsAction(a.account,body,a.context);
  const cmd=(action,p=a)=>({action,requestId:randomUUID(),ticket:sun(p).ticket});
  const play=(body,p=a)=>store.memoryAction(p.account,body,p.context);
  const win=(p=a)=>({...cmd('catch',p),order:sun(p).order});
  const seed=mutate=>{
    const profile=a.profile();mutate(profile);
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a.account);
  };
  return {...x,a,b,view,sun,wall,med,medal,cmd,play,win,seed};
}

test('记忆小太阳 · 自愿借用、换装不续时、到期、补买并戴上，同名旧帽不重扣',t=>{
  const {a,sun,cmd,win,play,now,store,tick}=fixture(t);
  assert.equal(sun().order,null);
  const loan=cmd('borrow'),p=play(loan).profile;
  assert.equal(p.coins,3000);assert.equal(p.outfit.hat,cap);
  assert.equal(sun().gear,'loan');assert.equal(sun().expires,now()+1800000);
  assert.equal(fleaItemDescriptor('caps',p.inventory.caps[0]),null);
  assert.equal(play(loan).replayed,true);
  const before=win();assert.ok(before.order.length>=3);
  assert.throws(()=>play(cmd('borrow')),{code:'MEMORY_GEAR'});
  store.updateProfile(a.account,{outfit:{hat:'default'}});tick(60000);
  assert.equal(sun().order,null);
  assert.throws(()=>play(before),{code:'MEMORY_STALE'});
  const later=play(cmd('equip'));assert.equal(later.sun.expires,now()+1740000);
  assert.equal(later.profile.outfit.hat,cap);
  tick(1740000);
  assert.equal(a.profile().outfit.hat,'default');assert.equal(sun().gear,'none');
  play(cmd('borrow'));const buy=cmd('buy'),permanent=play(buy);
  assert.equal(permanent.profile.coins,0);assert.equal(permanent.sun.gear,'owned');
  assert.equal(permanent.profile.inventory.caps.length,1);
  assert.equal(play(buy).replayed,true);assert.equal(a.profile().coins,0);
  tick(1810000);assert.equal(a.profile().outfit.hat,cap);
  assert.equal(fleaItemDescriptor('caps',a.profile().inventory.caps[0]),null);
  assert.throws(()=>play(cmd('buy')),{code:'MEMORY_GEAR'});
});

test('记忆小太阳 · 五地实走，换服不刷，跨日不丢，凭一张卡换一枚勋章，重查不再发',t=>{
  const {a,b,view,sun,cmd,win,play,tick,med,medal,wall,store,now}=fixture(t);
  assert.throws(()=>medal(med('claim')),{code:'MEDAL_CLAIM'});
  play(cmd('buy'));const base=a.profile().revision;
  const first=win(),wrong=first.order.map(i=>(i+1)%5);
  assert.throws(()=>play({...first,order:wrong}),{code:'MEMORY_ORDER'});
  assert.equal(a.profile().revision,base);assert.equal(sun().today.length,0);
  const won=play(first);
  assert.equal(won.receipt.changed,false);
  assert.deepEqual(won.sun.today,['1']);assert.equal(won.sun.order,null);
  assert.equal(play(first).replayed,true);assert.equal(a.profile().revision,base);
  assert.throws(()=>play({...first,order:wrong}),{code:'MEMORY_CONFLICT'});
  assert.throws(()=>play({...first,requestId:randomUUID()}),{code:'MEMORY_STALE'});
  a.visit('1',2);assert.equal(sun().order,null);assert.deepEqual(sun().ranks,[]);
  assert.throws(()=>play({...cmd('catch'),order:first.order}),{code:'MEMORY_DUP'});
  a.visit('townHall');assert.equal(sun().order,null);
  assert.throws(()=>play({...cmd('catch'),order:first.order}),{code:'MEMORY_ROUTE'});
  a.visit('coffee');const stale=win();a.visit('7');
  assert.throws(()=>play(stale),{code:'MEMORY_STALE'});
  play(win());assert.equal(sun().ranks[0].score,2);assert.equal(sun(b).ranks[0].mine,false);
  tick(Date.parse('2026-12-10T16:00:00Z')-now());
  assert.deepEqual(sun().today,[]);assert.equal(sun().visited.length,2);
  assert.equal(sun().ranks.length,0);
  for(const scene of ['7','1','coffee','6']){a.visit(scene);play(win());}
  assert.equal(sun().visited.length,4);assert.equal(sun().cards,0);
  a.visit('square');const last=win(),card=play(last);
  assert.ok(card.receipt.changed);assert.equal(card.sun.cards,1);
  assert.equal(fleaItemDescriptor('items',card.profile.inventory.items.at(-1)),null);
  assert.equal(play(last).replayed,true);assert.equal(view().sun.cards,1);
  assert.equal(wall().rows.find(r=>r.id===id).eligible,true);
  const get=med('claim');assert.equal(medal(get).profile.inventory.items.length,0);
  assert.equal(medal(get).replayed,true);assert.equal(sun().cards,0);
  assert.throws(()=>medal(med('claim')),{code:'MEDAL_CLAIM'});
  assert.equal(medal(med('wear')).wall.worn,id);
  assert.deepEqual(store.getPublicPlayer(b.account,a.account).user.progress.medals,[{id,name:'记忆勋章',worn:true}]);
  assert.equal(store.getMissions(a.account).missions.medalCount,1);
  tick(86400000);for(const loc of maps){a.visit(loc);play(win());}
  assert.equal(sun().cards,0);assert.equal(sun().awarded,true);assert.equal(a.profile().coins,0);
});

test('记忆小太阳 · 旧卡堆、旧帽、余额和满背包处理，最后一枚捕捉和发卡共同回滚',t=>{
  const {a,play,cmd,win,sun,med,medal,seed}=fixture(t);
  seed(p=>{p.coins=2999;});
  assert.throws(()=>play(cmd('buy')),{code:'MEMORY_MONEY'});
  seed(p=>{p.inventory.caps.push([Number(cap),'收藏帽',0,'Infinity']);});
  assert.throws(()=>play(cmd('buy')),{code:'MEMORY_GEAR'});
  play(cmd('equip'));assert.equal(a.profile().inventory.caps[0][0],cap);
  for(const loc of maps.slice(0,4)){a.visit(loc);play(win());}
  a.visit('6');seed(p=>p.inventory.items=Array(500).fill(['果实','12108',3]));
  assert.throws(()=>play(win()),{code:'MEMORY_FULL'});
  assert.equal(sun().visited.length,4);assert.equal(sun().ranks[0].score,4);
  seed(p=>p.inventory.items=[['物品','12137',3,0],['旧卡',12137,3,2],['名字相同','999',3,4]]);
  assert.equal(sun().cards,2);play(win());assert.equal(sun().cards,2);
  medal(med('claim'));assert.equal(a.profile().inventory.items[1][3],1);
  assert.equal(a.profile().coins,2999);
});

test('记忆小太阳 · HTTP 只信同场，表单与发奖封闭，双向屏蔽过滤榜单，只有改档才广播',async t=>{
  const x=fixture(t),{a,b,db,cmd,win,sun,actors}=x,events=[];
  const api=await activityApi(t,x,{onProfile:p=>events.push(p.account)});
  const post=body=>api(a,'memory/action',body);
  assert.equal((await api(null,'memory')).status,401);
  assert.equal((await api(a,'memory?user=10')).status,400);
  assert.equal((await api(a,'memory')).sun.ticket,sun().ticket);
  const loan=cmd('borrow');for(const patch of [{account:b.account},{price:-1},{card:1},{action:'grant'},{requestId:''},{order:[]}])
    assert.equal((await post({...loan,...patch})).status,400);
  assert.equal((await api(b,'memory/action',loan)).status,409);
  assert.equal((await post(loan)).sun.gear,'loan');assert.equal((await post(loan)).replayed,true);
  const w=win();
  for(const order of [[],[0,0,7],['0','1','2'],null,new Array(6).fill(0)])assert.equal((await post({...w,order})).status,400);
  assert.equal((await post(w)).sun.today.length,1);assert.deepEqual(events,[a.account]);
  const row=sun(b).ranks[0];assert.deepEqual(Object.keys(row).sort(),['mine','name','score']);
  const block=db.prepare('INSERT INTO social_blocks(actor,target,created_at) VALUES(?,?,1)');
  for(const [u,v] of [[a,b],[b,a]]){
    block.run(u.account,v.account);assert.deepEqual(sun(b).ranks,[]);assert.equal(sun().ranks.length,1);
    db.exec('DELETE FROM social_blocks');
  }
  actors.get(a.account).scene='7';
  assert.equal((await api(a,'memory')).status,409);
  actors.get(a.account).sessionId='other';assert.equal((await post(w)).status,409);
});

test('记忆小太阳 · 确认购买与取消、收起提示、依序点击、去下一站和返回兑换',async t=>{
  const {a,view,play,sun,wall}=fixture(t);
  const ui=counter('memory','1','',{},a.profile()),click=label=>{assert.ok(ui.btn(label),label);ui.btn(label).click();};
  await ui.reply(view());click('永久收藏');click('再想想');assert.equal(ui.requests.length,1);
  click('免费借戴');click('确定');await ui.reply(play(ui.requests.at(-1).body));
  click('开始捕捉');click('记住了');
  const names=['中央车站','盒子广场','咖啡馆','干巴巴湿地','吐哈拉沙漠'];
  const expected=sun().order;
  for(const i of expected)click(names[i]);click('交给小太阳');
  assert.deepEqual([...ui.requests.at(-1).body.order],expected);
  await ui.reply(play(ui.requests.at(-1).body));
  assert.equal(ui.btn('开始捕捉'),undefined);click('前往盒子广场');
  assert.equal(ui.messages.at(-1).destination,'square');assert.equal(ui.messages.at(-1).rule,'memory');
  const page=counter('medals','1','',{},a.profile());await page.reply({wall:wall(),profile:a.profile()});
  page.btn('捕捉记忆').click();assert.equal(page.messages[0].destination,'suns');
});
