import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {actors,pages,whereabouts,select,ready,verify,validPending} from '../public/legacy/canvas/father-gift/model.mjs';
const actor={account:'1111111',server:2,scene:'treeHouse'};
const body=step=>({account:actor.account,scene:actors[whereabouts(step)].scene,server:1,step,
  action:pages[step][0],pick:pages[step][1],at:16945000+step,requestId:'socks-order-'+step});
function packet(step=3){
  return {story:{...actor,step,via:'8',ticket:'b'.repeat(32),cheese:step>=3?'12832':null,
    socks:step>=7?'returned':step>=6?'mouse':null,done:step===8,history:pages.slice(0,step).map((_,i)=>body(i))}};
}

test('父亲节手记 · 来客可按任意顺序点，取消、点错和错序脚印不提交',()=>{
  const choose=(i,seq)=>seq.reduce((s,key)=>select(i,s,key).selection,[]);
  for(const seq of [['pandaGod','cheeseMouse'],['cheeseMouse','pandaGod']]){
    const result=choose(1,seq);
    assert.ok(ready(1,result));
    assert.equal(ready(1,select(1,result,'pandaGod').selection),false);
    assert.deepEqual(result,pages[1][1]);
  }
  for(const [i,wrong,correct] of [[1,['candy','pandaGod'],pages[1][1]],[2,['candy'],['12832']],[4,[2,1,3],[1,2,3]],[5,['hat'],['sock']]]){
    assert.equal(ready(i,choose(i,wrong)),false);
    assert.ok(ready(i,choose(i,correct)));
  }
  assert.equal(ready(8,[]),false);
  assert.deepEqual(pages.map((_,i)=>whereabouts(i)),['lonelyGhost','lonelyGhost','lonelyGhost','pandaGod','pandaGod','pandaGod','lonelyGhost','lonelyGhost']);
});

test('父亲节手记 · 换站可读原站回单，身份、地点、页码、线索、读者和回单不一致都拒绝',()=>{
  for(let i=0;i<=8;i++)assert.ok(verify(packet(i),actor));
  const p=packet(),slip=body(2);
  assert.ok(validPending(slip,actor.account));
  assert.equal(validPending(slip,'9999999'),false);
  assert.equal(validPending({...slip,scene:'8'},actor.account),false);
  assert.equal(validPending({...slip,requestId:'x'},actor.account),false);
  const checked={...p,receipt:body(2),replayed:true};
  assert.ok(verify(checked,actor,slip));
  assert.equal(verify(checked,actor),false);
  for(const patch of [{scene:'colaShip'},{account:'9999999'},{server:1},{step:8},{done:true},{via:'here'},{cheese:null},{socks:'returned'},{ticket:''}]){
    assert.equal(verify({story:{...p.story,...patch}},actor),false);
  }
  for(const patch of [{step:4},{requestId:'socks-order-0'},{at:99},{pick:'12006'},{action:'return'},{server:2}]){
    assert.equal(verify({...checked,receipt:{...checked.receipt,...patch}},actor,slip),false);
  }
  assert.equal(verify(checked,actor,{...slip,server:2}),false);
  assert.equal(verify(checked,actor,body(3)),false);
  p.story.history[2].requestId=p.story.history[1].requestId;
  assert.equal(verify(p,actor),false);
});

test('父亲节手记 · 角色对话与剧情任务书分开，沿用两扇登船门，保留原有活动',()=>{
  const read=path=>readFileSync(new URL('../public/legacy/'+path,import.meta.url),'utf8');
  const game=read('local-game.js'),book=read('local-missions.js'),app=read('canvas/father-gift/gift.mjs');
  assert.ok(game.includes("choices.push('新年送祝福')"));
  assert.ok(game.includes("choices.push('父亲节礼物')"));
  assert.ok(game.includes("if(!takeChoice('fatherGift'))return;"));
  assert.ok(game.includes("if(rule==='father-gift')"));
  assert.ok(game.includes("space?'colaShip2':'colaShip'"));
  assert.ok(game.includes("followClue([v,'7','treeHouse','treeHouse',v]"));
  assert.ok(book.includes("['fatherGift','父亲节礼物','openFatherGift'"));
  assert.ok(app.includes("action:'check'"));
  assert.doesNotMatch(app,/12006|updateProfile|\/api\/inventory|\/api\/blessings/);
});
