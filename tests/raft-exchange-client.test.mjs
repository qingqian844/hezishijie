import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {customers} from './helpers/raft-pair.mjs';
import {validExchange,ticket,query} from '../public/legacy/canvas/rafts/exchange-state.mjs';

const owner=p=>({account:p.account,scene:'beach',server:p.station});
function validate(p,d=p.read(),b=null){
  assert.equal(validExchange(d,owner(p),b),true,'应接受本人回信 '+(b?.action||'read'));
  return d;
}
function reject(p,d,b,...mutations){
  for(const act of mutations){
    const data=structuredClone(d);
    act(data,data.exchange,data.receipt);
    assert.equal(validExchange(data,owner(p),b),false,String(act));
  }
}
test('海滩换物客户端 · 只有本地有效身份才看到对方自愿挂牌的名字和物品',t=>{
  const x=customers(t),{a,b,c,d}=x;
  for(const p of [a,b,c,d])validate(p);
  const ad=x.offer(),v=validate(c);
  assert.equal(v.exchange.offers[0].swapId,ad.swapId);
  for(const field of [a.ticket,a.account,x.actors.get(a.account).warVisit])assert.ok(!JSON.stringify(v.exchange).includes(field));
  c.invite(ad);
  for(const p of [a,b,c,d])validate(p);
  for(const peer of [a,c]){
    const msg=JSON.stringify(peer.market());
    for(const p of [a,c])for(const key of [p.ticket,x.actors.get(p.account).warVisit])assert.ok(!msg.includes(key));
  }
  reject(c,v,null,(_,e)=>e.offers.push(e.offers[0]),(_,e)=>e.offers[0].credit=99,
    (_,e)=>e.offers[0].give='12080',(_,e)=>e.offers[0].peer='',(_,e)=>e.offers[0].expires=0,
    (_,e)=>e.offers[0].swapId='x',(_,e)=>e.station++,(_,e)=>e.can='camp',(_,e)=>e.owner=a.account);
  reject(a,validate(a),null,(_,e)=>e.current.hosting=1,(_,e)=>e.current.pair=null,
    (_,e)=>e.current.before++,(_,e)=>e.current.want='12096',(_,e)=>e.current.expires+=120000,
    (_,e)=>e.current.stage='posted',(_,e)=>e.current.visit='no',(_,e)=>e.current.peer=55);
});
test('海滩换物客户端 · 同意与确认分开，旧单只查，跨站时核对原站原数和当前数量',t=>{
  const x=customers(t),{a,c}=x;
  a.ready();c.ready();
  function perform(p,op,fields={}){
    const outer=p.pairCmd(op,fields);
    const cmd=ticket(p.loot(),op,outer,outer.requestId);
    assert.deepEqual(cmd,outer);
    const v=validate(p,p.post(cmd),cmd);
    if(op!=='readSwap'){
      const q=query(cmd);assert.deepEqual(query(q),q);
      const d=validate(p,p.post(q),q);
      assert.deepEqual(d.receipt,v.receipt);
      assert.equal(validExchange(v,owner(p),q),false);
    }
    return [v,cmd];
  }
  let ad=perform(a,'postSwap')[0].exchange.current;
  perform(a,'cancelSwap',{swapId:ad.swapId,pair:null});
  validate(a);
  ad=perform(a,'postSwap')[0].exchange.current;
  const swapId=ad.swapId;
  const [ask]=perform(c,'askSwap',{swapId});
  const [seal,b]=perform(a,'sealSwap',{swapId,pair:ask.receipt.pair});
  for(const p of [a,c])validate(p);
  assert.equal(seal.exchange.last.swapId,swapId);
  a.go('beach',2);a.equip('12094');
  const checked=validate(a,a.post(query(b)),query(b));
  assert.equal(checked.profile.server,2);assert.equal(checked.receipt.station,1);
  const [bill]=perform(a,'readSwap',{swapId});
  assert.equal(bill.receipt.station,2);assert.equal(bill.receipt.settlement.station,1);
  assert.equal(bill.receipt.settlement.received,1);assert.equal(bill.spoils.stock['12094'],2);
  perform(c,'readSwap',{swapId});
});
test('海滩换物客户端 · 拒收串人、串单、串站、背包不符、计数倒置的成交回执',t=>{
  const x=customers(t),{a,c}=x;
  const ad=x.match(),cmd=a.finishCard(ad),ok=validate(a,a.post(cmd),cmd);
  reject(a,ok,cmd,(d)=>d.profile=c.profile(),(d)=>d.profile.inventory.items=[],(d)=>d.profile.revision--,
    (d)=>d.profile.server++,(_,e)=>e.last=null,(_,e)=>e.last.swapId=randomUUID(),(_,e)=>e.last.received++,
    (_,e,o)=>o.give='12079',(_,e,o)=>o.code='123',(_,e,o)=>o.pair=randomUUID(),(_,e,o)=>o.owner=c.account,
    (_,e,o)=>o.settlement.station++,(_,e,o)=>o.settlement.revision--,(_,e,o)=>o.settlement.before--,
    (_,e,o)=>o.settlement.give='12094',(_,e,o)=>o.settlement.want='12096',(_,e,o)=>o.settlement.after++,
    (_,e,o)=>o.settlement.received--,(_,e,o)=>o.settlement.at++);
});
test('海滩换物客户端 · 换物入口、两次明确同意、拒绝和成交单均为可聚焦的按钮',()=>{
  const src=f=>readFileSync(new URL('../public/legacy/canvas/rafts/'+f,import.meta.url),'utf8');
  const page=src('duel.html');
  for(const id of ['swapBtn','swapWalk','hangOffer','skipOffer','agreeSwap','cancelSwap','sealSwap','readTrade','traceSwap']){
    assert.ok(page.includes('<button id="'+id+'"')||page.includes(' id="'+id+'" hidden>查成交单'));
  }
  assert.match(page,/本机要求/);assert.match(page,/120 秒/);assert.match(page,/45 秒/);
  for(const f of ['shells.mjs','exchange-desk.mjs','exchange-state.mjs'])
    assert.doesNotMatch(src(f),/https?:\/\/|\.swf|\bAudio\b|innerHTML|localStorage|warVisit|sessionId/);
});
