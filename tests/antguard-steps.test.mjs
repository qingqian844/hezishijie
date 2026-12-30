import test from 'node:test';
import assert from 'node:assert/strict';
import {painter,woods} from '../public/legacy/canvas/antguard/stump-art.mjs';
import {room,tick,buildZone,hint,FLOORS,HZ,STEP_LIFE,ROOMS} from '../public/legacy/canvas/antguard/stump-engine.mjs';

function run(s,ticks,buttons={}){
  for(let n=0;n<ticks;n++)tick(s,buttons);
}
function moveTo(s,x){
  for(let i=0;i<360&&Math.abs(s.hero.x-x)>10;i++){
    tick(s,{left:s.hero.x>x,right:s.hero.x<x});
  }
  run(s,9);
  assert.ok(Math.abs(s.hero.x-x)<16);
}

test('灭蚁小勇士 · 台阶和攻击独立，原地跳不能跳到上层',()=>{
  const s=room(),p=s.hero;
  tick(s,{step:true});
  assert.equal(s.step,null);
  assert.match(hint(s),/刻线/);
  moveTo(s,295);
  tick(s,{up:true});
  run(s,44);
  assert.equal(p.floor,0);
  const old=s.ants.map(a=>a.hp);
  tick(s,{step:true});
  assert.equal(s.step.life,STEP_LIFE);
  assert.equal(p.swing,0);
  assert.deepEqual(s.ants.map(a=>a.hp),old);
  tick(s,{up:true});
  run(s,16);
  assert.equal(p.y,(FLOORS[0]+FLOORS[1])/2);
  run(s,16);
  assert.equal(p.floor,1);
  assert.equal(p.y,FLOORS[1]);
  assert.equal(s.step,null);
  assert.equal(s.cleared,0);
});

test('灭蚁小勇士 · 只爬到最顶层不会过关，离开平台可落回底层找漏掉的白蚁',()=>{
  const s=room(),p=s.hero;
  moveTo(s,367);
  for(const n of [1,2]){
    tick(s,{step:true});tick(s,{up:true});run(s,32);
    assert.equal(p.floor,n);
  }
  assert.equal(s.phase,'play');
  assert.equal(s.cleared,0);
  assert.equal(buildZone(s),null);
  tick(s,{step:true});
  assert.match(hint(s),/顶层/);
  run(s,88,{left:true});
  assert.equal(p.floor,0);
  assert.equal(p.y,FLOORS[0]);
  assert.equal(p.x,40);
  assert.ok(!p.air);
});

test('灭蚁小勇士 · 临时台阶到期就消失，攻击只能伤到正面同层的目标',()=>{
  const s=room(),p=s.hero;
  moveTo(s,302);
  tick(s,{step:true});
  run(s,STEP_LIFE-1);assert.equal(s.step.life,1);
  tick(s);assert.equal(s.step,null);
  const [front,above,behind]=s.ants;
  front.floor=behind.floor=0;front.x=p.x+66;behind.x=p.x-55;
  above.x=front.x;
  run(s,7,{hit:true});
  assert.equal(s.step,null);
  assert.equal(front.hp,front.max-1);
  assert.equal(above.hp,above.max);
  assert.equal(behind.hp,behind.max);
  assert.equal(s.cleared,0);
});

test('灭蚁小勇士 · 倒下要等红条耗尽；攻击前会警示，白蚁绿条见底才计数',()=>{
  const s=room();
  moveTo(s,358);
  for(let i=0;i<220&&!s.ants[0].wind;i++)tick(s);
  assert.ok(s.ants[0].wind>0);
  assert.equal(s.hero.energy,100);
  run(s,18*HZ);
  assert.equal(s.phase,'lost');
  assert.equal(s.hero.energy,0);
  assert.match(hint(s),/耗尽/);
  const old=structuredClone(s);
  run(s,3,{up:true,hit:true});
  assert.deepEqual(s,old);
});

test('灭蚁小勇士 · 只用移动、搭建、上升和出击能打通三关，无需消耗背包',()=>{
  assert.equal(ROOMS,3);
  for(let n=0;n<ROOMS;n++){
    const s=room(n),p=s.hero;
    assert.equal(s.quota,3+n);
    let floors=0,old=0;
    for(let i=0;i<HZ*70&&s.phase==='play';i++){
      const target=s.ants.filter(a=>a.floor===p.floor&&a.hp)
        .sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
      if(p.air)tick(s);
      else if(target){
        const turn=target.x>p.x?1:-1;
        const away=Math.abs(target.x-p.x);
        const follow=away>60||p.face!==turn;
        tick(s,{left:follow&&turn<0,right:follow&&turn>0,hit:away<=109});
      }else{
        const [l,r]=buildZone(s);
        if(p.x<l+14||p.x>r-14)tick(s,{right:p.x<l+14,left:p.x>r-14});
        else if(Math.abs(p.vx)>0)tick(s);
        else if(!s.step)tick(s,{step:true});
        else{tick(s,{up:true});floors++;}
      }
      assert.ok(s.cleared>=old);
      assert.equal(s.cleared,s.ants.filter(a=>a.hp===0).length);
      old=s.cleared;
    }
    assert.equal(s.phase,n===ROOMS-1?'won':'cleared');
    assert.equal(s.cleared,s.quota);
    assert.match(hint(s),/守住了|已清空/);
    assert.equal(floors,2);
    assert.ok(p.energy>0);
  }
});

test('灭蚁小勇士 · 面向提示跟随键盘，挥锤收手时能转身，画面和引擎共用同一版平台',()=>{
  assert.equal(typeof painter,'function');
  assert.equal(typeof woods,'function');
  const s=room();
  tick(s,{left:true,hit:true});
  assert.match(hint(s),/向右转身/);
  run(s,6,{right:true});
  assert.equal(s.hero.face,-1);
  tick(s,{right:true});
  assert.equal(s.hero.face,1);
  assert.ok(s.hero.swing>0);
  assert.match(hint(s),/挥锤/);
});
