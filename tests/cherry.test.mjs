import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {MINING_RULES} from '../server/mining-catalog.mjs';
import counter from './helpers/scene-counter.cjs';
import * as CherryOrbit from '../public/legacy/canvas/cherry/orbit.mjs';
const {schedule,replay}=CherryOrbit;

function aim(ticket,win=true){
  const shots=[];
  for(let i=0;i<18;i++){
    const state=replay(ticket,shots);
    if(state.done)break;
    shots.push(win?state.energy===3&&state.active.length>1?0:state.active[0]?.lane||1:
      [1,2,3,4,5].find(lane=>!state.active.some(b=>b.lane===lane))||1);
  }
  return {ticket,action:'finish',requestId:randomUUID(),shots};
}
function setup(t){
  const x=sceneActivity(t),p=x.player('星子','10'),{db,store}=x;
  function patch(hat='space',gems=[],caps=[[hat,'太空头盔',0,'Infinity']]){
    const profile=p.profile();
    profile.inventory.caps=caps;profile.outfit.hat=hat;profile.inventory.gems=gems;
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),p.account);
  }
  patch();
  const view=()=>store.getCherry(p.account,p.context);
  return {...x,p,patch,view,act:b=>store.cherryAction(p.account,b,p.context)};
}
test('拯救小樱桃 · 三波可过关，空炮不蓄能，清屏需三次命中，出局不能续打',()=>{
  for(let i=0;i<500;i++){
    const ticket=randomUUID().replaceAll('-',''),{shots}=aim(ticket),loss=aim(ticket,false);
    const result=replay(ticket,shots);
    assert.equal(result.won,true);assert.equal(result.turn,18);
    assert.ok(shots.length<18);
    for(let k=0;k<shots.length;k++)assert.ok(replay(ticket,shots.slice(0,k)).active.length>0);
    assert.equal(result.hits+3-result.hearts,24);
    assert.equal(replay(ticket,loss.shots).hearts,0);
    assert.equal(replay(ticket,[...loss.shots,1]),null);
    assert.equal(replay(ticket,[...shots,1]),null);
    const lane=[1,2,3,4,5].find(n=>!schedule(ticket).some(b=>b.born<=1&&b.lane===n));
    assert.equal(replay(ticket,[lane,lane]).energy,0);
  }
  for(const shots of [[-1],[0],[1.1],['1'],[6],[null],{},true])assert.equal(replay('a'.repeat(32),shots),null);
  assert.equal(replay('123',[]),null);
});
test('拯救小樱桃 · 持有且佩戴头盔，核对在场、本人星轨和跨日，失败无奖励',t=>{
  const {view,p,store,act,patch,tick,actors}=setup(t);
  const ticket=view().defense.ticket;
  const invalid=fn=>assert.throws(fn,e=>e.status===409);
  invalid(()=>store.getCherry(p.account,{}));
  patch('space',[],[]);invalid(view);
  patch('default',[],[['space','太空头盔',0,'Infinity']]);invalid(view);
  patch('10007');assert.equal(view().defense.ticket,ticket);
  actors.get(p.account).scene='1';invalid(()=>act(aim(ticket)));
  p.visit('1');invalid(view);
  p.visit('10',2);invalid(()=>act(aim(ticket)));p.visit('10');
  const rev=p.profile().revision,loss=act(aim(ticket,false));
  assert.equal(loss.receipt.won,false);assert.equal(loss.receipt.changed,false);
  assert.equal(loss.profile.revision,rev);
  patch('space',Array(MINING_RULES.maxInventory).fill(['12037','樱桃石']));
  invalid(()=>act(aim(ticket)));assert.equal(view().defense.claimed,false);
  patch();const win=aim(ticket);
  assert.equal(act(win).receipt.changed,true);tick(86400000);
  assert.equal(act(win).replayed,true);assert.equal(view().defense.claimed,false);
  invalid(()=>act(aim(ticket)));assert.equal(act(aim(view().defense.ticket)).profile.inventory.gems.length,2);
});
test('拯救小樱桃 · 双请求只得一颗樱桃石，不接受自报胜利、附送数量或未终局的记录',async t=>{
  const x=setup(t),{p,view}=x,events=[],send=await activityApi(t,x,{onProfile:p=>events.push(p.revision)});
  const path='cherry/action',b=aim(view().defense.ticket);
  assert.equal((await send(null,'cherry')).status,401);
  assert.equal((await send(p,'cherry')).defense.ticket,b.ticket);
  assert.equal((await send(p,'cherry?score=9')).status,400);
  for(const patch of [{action:'grant'},{shots:[]},{shots:[0]},{shots:[2,2]},{won:true},{count:3},{ticket:'a'},{requestId:0}])
    assert.equal((await send(p,path,{...b,...patch})).status,400);
  const balance=p.profile().coins;
  const pair=await Promise.all([send(p,path,b),send(p,path,b)]);
  assert.ok(pair.every(s=>s.status===200&&s.receipt.won&&s.receipt.changed&&s.defense.claimed));
  assert.equal(pair.filter(r=>r.replayed).length,1);
  assert.equal((await send(p,path,{...b,shots:aim(b.ticket,false).shots})).status,409);
  assert.equal((await send(p,path,aim(b.ticket))).receipt.changed,false);
  assert.equal(events.length,1);assert.equal(p.profile().coins,balance);
  assert.deepEqual(p.profile().inventory.gems,[['12037','樱桃石']]);
});
test('拯救小樱桃 · 消息与实战同步，键盘与点按混用、断线核对、旧炮台失效',async t=>{
  const {p,view,act}=setup(t),ui=counter('cherry','10','',{CherryOrbit},p.profile());
  const tap=name=>{const b=ui.btn(name);assert.ok(b&&!b.disabled,name);b.click();};
  const initial=view();await ui.reply(initial);tap('加入战斗');
  const shot=ui.btn('第 1 轨'),key=(n,repeat=false)=>ui.events.keydown({key:String(n),repeat,preventDefault(){}});
  assert.equal(ui.btn('星光齐射').disabled,true);
  key(1,true);key(0);
  const b=aim(initial.defense.ticket);
  for(const [i,v] of b.shots.entries()){
    if(i%2)key(v);else tap(v?'第 '+v+' 轨':'星光齐射');
  }
  const sent=ui.requests.at(-1).body;
  assert.deepEqual([...sent.shots],b.shots);act(sent);
  ui.pending.shift().reject(Error('离线'));await new Promise(r=>setImmediate(r));
  tap('核对收据');await ui.reply(act(ui.requests.at(-1).body));
  assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/原收据/);
  tap('再战一轮');shot.click();ui.owner.scene='7';ui.events['box:scenechanged']();key(1);
  assert.equal(ui.requests.length,3);assert.equal(ui.messages.at(-1).type,'box-world-close-game');
});
