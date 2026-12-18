import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import * as KungFu from '../public/legacy/canvas/kung-fu/training.mjs';
import counter from './helpers/scene-counter.cjs';
const {replay,lessons}=KungFu;
const kinds=['breath','brick','step'];
function solve(kind,ticket,path=[]){
  const state=replay(kind,ticket,path);
  if(!state)return null;
  if(state.done)return state.won?path:null;
  for(const n of [0,1,2]){
    const found=solve(kind,ticket,[...path,n]);
    if(found)return found;
  }
  return null;
}

test('木人桩 · 三种练法都有可解路线，不接收乱序、越界、越终点或单调猛按',()=>{
  for(const kind of kinds){
    const paths=new Set();assert.equal(lessons[kind].stats.length,2);
    for(let k=0;k<48;k++){
      const ticket=randomUUID().replaceAll('-',''),path=solve(kind,ticket);
      paths.add(path.join());assert.ok(replay(kind,ticket,path).won);
      assert.equal(replay(kind,ticket,[...path,1]),null);
      assert.ok(!replay(kind,ticket,[0,0,0,0,0,0,0,0])?.won);
      for(const bad of [[null],[-1],[3],[true],['1'],{},'012',Array(14).fill(0)])assert.equal(replay(kind,ticket,bad),null);
    }
    assert.ok(paths.size>3);assert.equal(replay(kind,'invalid',[]),null);
  }
  assert.equal(replay('constructor','0'.repeat(32),[]),null);
  assert.equal(replay('breath','a'.repeat(32),[1,1]),null);
  assert.equal(replay('brick','b'.repeat(32),[0,0]),null);
});

function setup(t){
  const x=sceneActivity(t),p=x.player('学徒','9');
  const view=()=>x.store.getKungFu(p.account,p.context);
  const submit=body=>x.store.kungFuAction(p.account,body,p.context);
  const command=kind=>{
    const ticket=view().training.ticket;
    return {action:'train',kind,requestId:randomUUID(),ticket,moves:solve(kind,ticket)};
  };
  return {...x,p,view,submit,command};
}

test('木人桩 · 每日每种首胜才进步，六项独立记录，反复练习不改战斗与钱包',async t=>{
  const x=setup(t),{p,actors,view,submit,command,db,tick}=x,req=await activityApi(t,x);
  const pre=p.profile(),stale=command('brick'),c=command('breath');
  const post=o=>req(p,'kung-fu/action',o);
  assert.equal((await req(null,'kung-fu')).status,401);
  assert.equal((await req(p,'kung-fu')).training.ticket,c.ticket);
  for(const data of [{points:1000},{kind:'constructor'},{moves:[]},{moves:Array(8).fill(0)},{moves:[5]},{action:'prize'}])
    assert.equal((await post({...c,...data})).status,400);
  const r=await post(c);assert.equal(r.status,200);assert.equal(r.receipt.advanced,true);
  assert.equal(r.training.totals.breath,1);assert.equal(r.training.totals.brick,0);
  assert.ok((await post(c)).replayed);
  assert.equal((await post(stale)).status,409);
  assert.equal((await post({...c,kind:'brick'})).status,409);
  const again=submit(command('breath'));assert.equal(again.receipt.advanced,false);assert.equal(again.training.totals.breath,1);
  submit(command('brick'));
  const step=command('step'),data=view();
  db.exec("CREATE TRIGGER no_train BEFORE UPDATE ON kung_fu BEGIN SELECT RAISE(ABORT,'decline training'); END;");
  assert.throws(()=>submit(step),/decline training/);assert.deepEqual(view(),data);
  db.exec('DROP TRIGGER no_train');submit(step);
  assert.deepEqual(view().training.today,kinds);assert.deepEqual(p.profile(),pre);
  const late=command('step');tick(86400000);
  assert.equal((await post(late)).status,409);assert.deepEqual(view().training.today,[]);
  const next=submit(command('step'));assert.equal(next.training.totals.step,2);assert.deepEqual(next.training.today,['step']);
  p.visit('tang');assert.equal((await req(p,'kung-fu')).status,409);
  p.visit('9');actors.get(p.account).server=7;assert.equal((await req(p,'kung-fu')).status,409);
});

test('木人桩 · 从招式页练完三项、回退一步、确认入册，默认不提交其他改动',async t=>{
  const {p,view,submit}=setup(t),ui=counter('kung-fu','9','',{KungFu},p.profile());
  await ui.reply(view());
  for(const k of kinds){
    const names=lessons[k],moves=solve(k,view().training.ticket),prev=ui.requests.length;
    ui.btn('练'+names.name).click();
    ui.btn(names.choices[moves[0]]).click();ui.btn('退一步').click();
    for(const m of moves)ui.btn(names.choices[m]).click();
    assert.equal(ui.requests.length,prev);
    ui.btn('记入练功册').click();
    const body=ui.requests.at(-1).body;assert.equal(body.kind,k);assert.deepEqual([...body.moves],moves);
    await ui.reply(submit(body));
    assert.match(ui.byId('hint').textContent,/\+1/);
  }
  assert.equal(ui.adopted.length,0);assert.deepEqual(view().training.today,kinds);
});
