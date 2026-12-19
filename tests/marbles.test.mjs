import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import * as MarbleTrack from '../public/legacy/canvas/marbles/track.mjs';
import {useMedicine} from '../server/spirit-medicines.mjs';

const {replay,courses,trace,maxAngle}=MarbleTrack;
const wins=[[0,-40,40],[-43,43,-14],[-58,58,-38,38]];
const read=(x,p)=>x.store.getMarbles(p.account,p.context);
const shot=(m,id=1,shots=wins[id-1])=>({action:'finish',id,requestId:randomUUID(),ticket:m.ticket,shots});
const submit=(x,p,body)=>x.store.marbleAction(p.account,body,p.context);

test('密道三张弹珠台有解，铜钉、边框退回与已经点亮的星不重复计分',()=>{
  for(const c of courses){
    const win=wins[c.id-1],result=replay(c.id,win);
    assert.equal(result.won,true);assert.equal(result.lit.length,c.stars.length);
    assert.equal(result.remaining,5-win.length);assert.equal(replay(c.id,win.concat(0)),null);
    assert.equal(replay(c.id,win.slice(1)).done,false);
    for(let i=-maxAngle;i<=maxAngle;i++){
      const line=trace(c.id,i);
      assert.ok(line.points.length>1&&line.points.length<=511);
      assert.equal(new Set(line.hits.map(([,j])=>j)).size,line.hits.length);
      assert.ok(line.points.every(([x,y])=>x>=12&&x<=628&&y>=12&&y<=414));
    }
    assert.ok(readFileSync(new URL('../public/legacy/UI/spirit-learning/candy-'+c.prize+'.svg',import.meta.url),'utf8').includes('<svg'));
  }
  assert.equal(trace(2,0).contacts[0][1],0);
  assert.deepEqual(replay(1,[0,0,0,0,0]),{lit:[0,1],best:2,done:true,remaining:0,won:false});
  for(const q of [null,{},[0,0,0,0,0,0],[1.2],[true],[80],[-79],['0'],[null],[Infinity]])
    assert.equal(replay(1,q),null);
});

test('柜台只在同会话同服密道开放，客户端不能指定奖品、星数或数量',async t=>{
  const x=sceneActivity(t),api=await activityApi(t,x),p=x.player('铜钉','midao'),other=x.player('回旋','midao');
  assert.equal((await api(null,'marbles')).status,401);
  const first=await api(p,'marbles');assert.equal(first.status,200);
  const body=shot(first.marbles);
  for(const bad of [{shots:[0]},{stars:4},{prize:'20001'},{count:1},{id:'1'},{id:4},{action:'claim'},{shots:[...body.shots,0]}])
    assert.equal((await api(p,'marbles/action',{...body,...bad})).status,400);
  assert.equal((await api(other,'marbles/action',body)).status,409);
  assert.throws(()=>x.store.getMarbles(p.account,other.context),{code:'MARBLES_ROOM'});
  x.actors.get(p.account).server=2;
  assert.equal((await api(p,'marbles')).status,409);
  p.visit('7');assert.equal((await api(p,'marbles/action',body)).status,409);
  p.visit('midao',2);assert.equal((await api(p,'marbles/action',body)).status,409);
  p.visit('midao');
  assert.equal((await api(p,'marbles/action',body,'https://example.invalid')).status,403);
  const result=await api(p,'marbles/action',body);
  assert.equal(result.status,200);assert.equal(result.receipt.changed,true);
  assert.equal(result.receipt.prize,'20001');
  assert.equal((await api(p,'marbles/action',body)).replayed,true);
  assert.deepEqual(read(x,other).marbles.counts,[0,0,0]);
});

test('三种宠物糖果写入真实药品存量；跨服不重领、午夜重置、旧收据幂等',t=>{
  const x=sceneActivity(t),p=x.player('甜橙','midao'),first=read(x,p),m=first.marbles;
  const loss=submit(x,p,shot(m,1,[0,0,0,0,0]));
  assert.equal(loss.receipt.changed,false);assert.deepEqual(loss.profile,first.profile);
  const wins=courses.map(c=>shot(m,c.id));
  for(const body of wins){
    const data=submit(x,p,body);
    assert.equal(data.receipt.changed,true);assert.equal(data.replayed,false);
    assert.equal(data.profile.coins,first.profile.coins);
    assert.equal(data.profile.revision,first.profile.revision+body.id);
    assert.deepEqual(data.marbles.cleared,Array.from({length:body.id},(_,i)=>i+1));
    assert.equal(submit(x,p,shot(m,body.id)).receipt.changed,false);
    assert.equal(submit(x,p,body).replayed,true);
  }
  const now=p.profile();
  assert.equal(now.revision,first.profile.revision+3);
  assert.throws(()=>submit(x,p,{...wins[0],shots:[0,0,-40,40]}),{code:'MARBLES_CONFLICT'});
  const meds=x.store.getBackpack(p.account).book.stock.medicine;
  assert.deepEqual(meds.map(v=>[v.id,v.count]),courses.map(c=>[c.prize,1]));
  for(const row of meds){
    const bag={medicines:{[row.id]:1}},unit={hp:5,mp:5,stats:{maxHp:90,maxMp:90}};
    const result=useMedicine(bag,unit,row.id);
    assert.equal(result.hp,row.hp);assert.equal(result.mp,row.mp);assert.equal(result.remaining,0);
    assert.throws(()=>useMedicine(bag,unit,row.id),{code:'MEDICINE_EMPTY'});
  }
  p.visit('midao',2);assert.equal(submit(x,p,shot(read(x,p).marbles)).receipt.changed,false);
  p.visit('midao');
  x.tick(Date.parse('2026-12-10T15:59:59.999Z')-x.now());
  assert.deepEqual(read(x,p).marbles.cleared,[1,2,3]);
  x.tick();const next=read(x,p).marbles;assert.deepEqual(next.cleared,[]);
  assert.notEqual(next.ticket,m.ticket);
  assert.throws(()=>submit(x,p,shot(m)),{code:'MARBLES_STALE'});
  const check=submit(x,p,wins[0]);assert.equal(check.replayed,true);
  assert.deepEqual(check.marbles.counts,[1,1,1]);assert.deepEqual(check.marbles.cleared,[]);
  assert.deepEqual(submit(x,p,shot(next,2)).marbles.counts,[1,2,1]);
});

test('药品和首胜必须同时写入；结算失败后可用原发射记录继续',t=>{
  const x=sceneActivity(t),p=x.player('星河','midao'),start=read(x,p),body=shot(start.marbles);
  x.db.exec("CREATE TRIGGER stop_win BEFORE INSERT ON marble_wins BEGIN SELECT RAISE(ABORT,'rollback'); END;");
  assert.throws(()=>submit(x,p,body),/rollback/);
  assert.deepEqual(read(x,p),start);
  x.db.exec('DROP TRIGGER stop_win');
  assert.equal(submit(x,p,body).receipt.changed,true);
});

async function open(x,p){
  const ticks=[];
  const e=counter('marbles','midao','',{MarbleTrack,requestAnimationFrame:fn=>ticks.push(fn)},p.profile());
  await e.reply(read(x,p));
  const key=value=>e.events.keydown({key:value,preventDefault(){}});
  const clock=()=>{assert.ok(ticks.length);ticks.shift()(100);ticks.shift()?.(3100);};
  const board=()=>e.byId('list').children[0];
  const touch=(target,n,at='tap')=>{
    const el=board(),coords=MarbleTrack.course(n).stars[target];
    el.getBoundingClientRect=()=>({left:58,top:95,width:320,height:202});
    const pt=([x,y])=>({pointerId:7,clientX:x*.5+58,clientY:y*.5+95,button:0,preventDefault(){}});
    el.onpointerdown(pt(at==='tap'?coords:MarbleTrack.origin));
    if(at==='cancel'){el.onpointercancel(pt(coords));el.onpointerup(pt(coords));return;}
    el.onpointerup(pt(coords));
  };
  return {...e,ticks,clock,key,touch,board};
}

test('缩放后点星、拖放与空格键共用一局；掉线重查只入账一次，跳转只定位本人的药品',async t=>{
  const x=sceneActivity(t),p=x.player('瞄准','midao'),e=await open(x,p);
  assert.equal(e.byId('list').children.length,3);
  e.btn('第 1 关 甜橙星河').click();
  e.touch(0,1,'cancel');assert.equal(e.ticks.length,0);
  e.key(' ');e.key(' ');assert.equal(e.ticks.length,1);e.clock();
  assert.match(e.byId('hint').textContent,/连中 2/);
  e.touch(2,1);assert.equal(e.ticks.length,0);e.btn('发射弹珠').click();e.clock();
  e.touch(3,1,'drag');e.clock();
  const request=e.requests.at(-1);assert.equal(request.url,'/api/marbles/action');
  const saved=submit(x,p,request.body);assert.equal(saved.receipt.changed,true);
  e.pending.shift().reject(Error('连接中断'));await new Promise(resolve=>setImmediate(resolve));
  e.btn('核对收据').click();assert.deepEqual(e.requests.at(-1).body,request.body);
  await e.reply(submit(x,p,request.body));
  assert.equal(e.adopted.length,1);
  assert.match(e.byId('list').children[0].children.at(-1).textContent,/甜橙/);
  e.btn('查看糖果').click();assert.equal(e.messages[0].rule,'marbles');
  assert.equal(e.messages[0].destination,[p.account,1,'20001'].join(':'));
});

test('未过关、首胜后练习、重摆及换图都不申请新奖励',async t=>{
  const x=sceneActivity(t),p=x.player('练习','midao');
  submit(x,p,shot(read(x,p).marbles));
  const e=await open(x,p);
  e.btn('第 1 关 甜橙星河').click();
  for(const i of [0,2,3]){e.touch(i,1,'drag');e.clock();}
  assert.match(e.byId('hint').textContent,/只领一次/);
  e.btn('下一关').click();
  for(let i=0;i<5;i++){e.key(' ');e.clock();}
  assert.match(e.byId('title').textContent,/差一点/);
  e.btn('再来一局').click();e.key(' ');e.btn('重新摆台').click();e.clock();
  e.key('ArrowRight');e.key('Home');e.key(' ');
  e.root.parent.BoxScenes.current='1';e.events['box:scenechanged']();e.clock();
  assert.equal(e.requests.length,1);assert.equal(e.messages[0].type,'box-world-close-game');
});

test('回包的盒号、星数、奖品或角度不对时不能冒领或刷新父页',async t=>{
  const x=sceneActivity(t),p=x.player('收据','midao');
  const e=await open(x,p);e.btn('第 1 关 甜橙星河').click();
  for(const i of [0,2,3]){e.touch(i,1,'drag');e.clock();}
  const body=e.requests.at(-1).body,data=submit(x,p,body);
  for(const bad of [{marbles:{...data.marbles,account:'67890'}},...[
    {stars:50},{prize:'20003'},{shots:[0]}].map(fields=>({receipt:{...data.receipt,...fields}}))]){
    await e.reply({...data,...bad});assert.equal(e.adopted.length,0);
    e.btn('核对收据').click();
  }
  await e.reply(data);assert.equal(e.adopted.length,1);
});
