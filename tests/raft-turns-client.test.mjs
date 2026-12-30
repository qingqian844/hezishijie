import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {flotilla} from './helpers/raft-turns.mjs';
import {RACE,ITEMS} from '../public/legacy/canvas/rafts/course.mjs';
import {acting,attacker,jobAt} from '../public/legacy/canvas/rafts/turns.mjs';
import {command,validPacket} from '../public/legacy/canvas/rafts/duel-state.mjs';

const get=p=>{
  const q=p.read();assert.ok(validPacket(q,p.profile()));return q;
};
function fire(p,action,fields={}){
  const meta=get(p),body=command(meta.duel,action,fields,randomUUID());
  const q=p.post(body);assert.ok(validPacket(q,p.profile(),body));
  return {q,body};
}
function reject(p,before,bad){
  const q=structuredClone(before);
  bad(q.duel.room,q);
  assert.equal(validPacket(q,p.profile()),false);
}

test('轮流场面板 · 两种开房与对方房号均有明确玩法，开房不能被改为另一种',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;
  const old=fire(a,'create'),next=fire(c,'create',{mode:'turns'});
  assert.ok(!('mode'in old.body));assert.equal(next.body.mode,'turns');
  const list=get(b).duel.waiting;
  assert.equal(list.length,2);assert.equal(list.find(o=>o.mode).first,1);
  const wrong=structuredClone(next.q);wrong.duel.room.first=0;
  assert.equal(validPacket(wrong,c.profile(),next.body),false);
  const replay=c.post(next.body);
  delete replay.duel.room.first;delete replay.duel.room.mode;
  assert.equal(validPacket(replay,c.profile(),next.body),false);
  const l=get(b);l.duel.waiting[0].mode='other';assert.equal(validPacket(l,b.profile()),false);
  assert.equal(fire(b,'join',{roomId:next.q.duel.room.id}).body.mode,'turns');
  assert.ok(!('mode'in fire(d,'join',{roomId:old.q.duel.room.id}).body));
  for(const p of x.sailors)fire(p,'leave');
});

test('轮流场面板 · 只有当前攻方锁定才倒数，对手角度和道具不可提前公开',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;x.start();b.equip(ITEMS[1]);
  const row=fire(a,'row',{step:1});
  const fake=structuredClone(row.q);
  fake.receipt.mode='wrong';assert.equal(validPacket(fake,a.profile(),row.body),false);
  const aim=fire(b,'aim',{angle:21,item:ITEMS[1]});
  const view=get(c);get(a);get(b);get(d);
  assert.deepEqual(view.duel.room.orders,[null,null,null,null]);
  for(const mutate of [
    r=>{r.orders[1]={angle:21,item:ITEMS[1]};},r=>{r.crew[2].locked=true;},
    r=>{r.crew[0].locked=false;},r=>{r.phase='orders';},
    r=>{r.boats[1]=2;},r=>{r.first=1;},r=>{r.mode='other';}
  ])reject(c,view,mutate);
  assert.ok(validPacket(b.post(aim.body),b.profile(),aim.body));
  x.sail();
  for(const p of x.sailors)get(p);
  const report=get(b);
  for(const mutate of [
    r=>{r.last.shots[1]=r.last.shots[0];},r=>{r.last.shots[0].item=ITEMS[2];},
    r=>{r.last.shots[0].power=2;},r=>{r.last.shots[0].angle=10;},
    r=>{r.hp[0]=r.last.after[0]=1;},r=>{r.ice[1]=r.last.ice[1]=false;},
    r=>{r.last=null;},r=>{r.round=6;},r=>{r.crew[0].locked=true;}
  ])reject(b,report,mutate);
});

test('轮流场面板 · 轮到本队后换位，守方能提前看见下次的任务，不会隔一手换回原位',()=>{
  for(const first of [0,1]){
    const jobs=[0,0];
    for(let round=1;round<=15;round++){
      const r={mode:'turns',first,round},side=round%2?first:1-first;
      assert.equal(attacker(r),side);
      for(let i=0;i<4;i++){
        assert.equal(acting(r,i),(i>>1)===side);
        assert.equal(jobAt(r,i),i%2===jobs[i>>1]%2?'row':'aim');
      }
      jobs[side]++;
    }
  }
});

test('轮流场面板 · 膨胀持续至下次被投，六攻不结算，后续战报可核对',t=>{
  const x=flotilla(t),[a,b,c,d]=x.sailors;x.start();b.equip(ITEMS[2]);
  fire(a,'row',{step:0});fire(b,'aim',{angle:26,item:ITEMS[2]});x.sail();
  assert.equal(get(d).duel.room.large[1],true);
  fire(c,'row',{step:0});fire(d,'aim',{angle:10,item:ITEMS[0]});x.sail();
  const u=get(a);assert.equal(u.duel.room.large[1],true);
  reject(a,u,r=>{r.large[1]=r.last.big[1]=false;});
  const list=[[a,b],[c,d],[b,a],[d,c]];
  for(let n=3;n<8;n++){
    const [row,aim]=list[(n-1)%4];
    fire(row,'row',{step:0});fire(aim,'aim',{angle:n===3?21:n===7?26:10,item:ITEMS[0]});
    x.tick(RACE.countdown);
    const v=x.sailors.map(p=>get(p))[0].duel.room;
    assert.equal(v.last.round,n);
    if(n===3)assert.deepEqual(v.hp,[4,1]);
    if(n===6)assert.equal(v.phase,'orders');
    if(n===7)assert.equal(v.winner,0);
  }
  const done=get(c);
  reject(c,done,r=>{r.winner=1;});reject(c,done,r=>{r.reason='limit';});
});

test('轮流场面板 · 认输与普通离场区分，确认单的身份、轮次与胜方均须相符',t=>{
  const x=flotilla(t),[a,b,c]=x.sailors;
  x.start();const {q,body}=fire(c,'resign');
  assert.equal(q.duel.room.winner,0);assert.equal(q.duel.room.resigned,2);
  const ended=get(b);
  reject(b,ended,r=>{r.winner=1;});reject(b,ended,r=>{r.resigned=0;});
  reject(b,ended,r=>{delete r.resigned;});reject(b,ended,r=>{r.phase='orders';});
  for(const p of x.sailors)fire(p,'leave');
  x.start(1);assert.ok(validPacket(c.post(body),c.profile(),body));
  fire(b,'leave');assert.equal(get(a).duel.room.reason,'left');
});

test('轮流场面板 · 首选轮流入口，保留原齐发、双人和单人练习，均用交接素材',()=>{
  const text=f=>readFileSync(new URL('../public/legacy/canvas/rafts/'+f,import.meta.url),'utf8');
  const html=text('duel.html');
  assert.ok(html.indexOf('id="turns"')>0&&html.indexOf('id="turns"')<html.indexOf('id="create"'));
  for(const key of ['resign','playOn','fold','watching','turns','create','retry'])assert.equal(html.split('id="'+key+'"').length,2);
  assert.match(html,/轮流进攻/);assert.match(html,/本机实战规则/);assert.match(html,/同时投掷/);
  for(const key of ['cross','solo','create','join'])assert.ok(text('index.html').includes('id="'+key+'"'));
  for(const f of ['turns.mjs','duel.mjs','duel-state.mjs','duel-paint.mjs','duel.html','duel.css'])
    assert.doesNotMatch(text(f),/https?:\/\/|\.swf|\bAudio\b|innerHTML|localStorage/);
});
