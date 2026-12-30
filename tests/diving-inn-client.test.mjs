import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {HOUR,DAY,YEAR,QUOTE_MS,price,earned} from '../public/legacy/canvas/diving-inn/rates.mjs';
import {validPacket,validAge,command,matches,duration,stamp,advance} from '../public/legacy/canvas/diving-inn/inn-state.mjs';

const t=Date.UTC(2026,11,30,14,0),id=randomUUID(),owner={account:'7870001',server:1,scene:'inn'};
const guest={...owner,scene:'divingroom'};
const sale={id,station:1,plan:'A',days:1,amount:30};
const offer={...sale,at:t,expiresAt:t+QUOTE_MS};
const paid={...sale,from:t,until:t+DAY,closedAt:null,offlineMs:0,creditMs:0,expired:false};
function age(online=0,inn=0,credit=0){
  const total=online+inn+credit;
  return {online,inn,credit,total,issuedAt:null,level:Math.floor(total/YEAR),
    remainingHours:Math.floor((YEAR-total%YEAR)/HOUR),nextDose:Math.max(0,Math.min(5*HOUR,16*YEAR-total))};
}
function data(actor=owner,extra={},time=t,coins=120){
  return {serverTime:time,profile:{...actor,revision:9,coins},inn:{...actor,version:1,hat:true,coins,age:age(),
    offer:null,stay:null,last:null,...extra}};
}
const packet=(d,b,extra)=>({...d,receipt:{...b,at:d.serverTime,...extra},replayed:false});
function rejects(d,actor,b,changes){
  assert.ok(validPacket(d,actor,b));
  for(const change of changes){
    const v=structuredClone(d);change(v.inn,v.receipt,v);
    assert.equal(validPacket(v,actor,b),false,String(change));
  }
}

test('客栈客户端 · 复核本人站台、场景、年龄基数，不能把报价或离线时长当成已经到账',()=>{
  const d=data();
  assert.equal(matches(owner,guest),false);
  rejects(d,owner,null,[
    x=>x.coins=122,x=>x.hat=1,x=>x.server=20,x=>x.account='7870002',x=>x.scene='divingroom',
    x=>x.age.inn=HOUR,x=>x.age.online=HOUR,x=>x.age.nextDose=0,x=>x.age.remainingHours=9,
    (_,r,x)=>x.profile.revision='new',(_,r,x)=>x.profile.scene='square',(_,r,x)=>x.replayed=true
  ]);
  assert.equal(validAge(age(YEAR-1)),true);
  assert.equal(validAge(age(0,17*YEAR,16*YEAR)),true);
  assert.equal(validAge(age(0,3*HOUR,16*YEAR+1)),false);
  assert.equal(validAge({...age(),inn:undefined}),false);
});

test('客栈客户端 · 报价必须带本机价目和真实时效，未付款订单与已住订单互斥',()=>{
  const requestId=randomUUID(),initial=data();
  const b=command(initial.inn,'offer',{plan:'A',days:1,amount:1,server:2},requestId);
  assert.deepEqual(b,{action:'offer',owner:owner.account,server:1,scene:'inn',plan:'A',days:1,read:true,requestId});
  const d=packet(data(owner,{offer}),b,{order:id,amount:30,expiresAt:offer.expiresAt});
  rejects(d,owner,b,[
    x=>x.offer.plan='B',x=>x.offer.days=0,x=>x.offer.station=20,x=>x.offer.amount=9,
    x=>x.offer.at++,x=>x.offer.expiresAt--,x=>x.offer.id='x',x=>x.stay=paid,
    (x,r)=>r.amount--,(x,r)=>r.order=randomUUID(),(x,r)=>r.owner='7870002',(x,r)=>r.read=false
  ]);
  const cancel=command(d.inn,'cancel');
  assert.equal(cancel.order,id);assert.ok(validPacket(packet(data(),cancel,{}),owner,cancel));
  assert.equal(validPacket(packet(data(owner,{offer}),cancel,{}),owner,cancel),false);
});

test('客栈客户端 · 付款只认原报价，确认前后余额、房期、订单与请求号逐一检查',()=>{
  const b=command(data(guest,{offer}).inn,'pay',{order:randomUUID(),amount:0,days:7,server:4});
  assert.equal(b.amount,30);assert.equal(b.order,id);assert.equal(b.confirmed,true);assert.equal(b.days,1);
  const d=packet(data(guest,{stay:paid},t,90),b,{before:120,after:90,until:t+DAY});
  rejects(d,guest,b,[
    x=>x.stay.from--,x=>x.stay.until++,x=>x.stay.offlineMs=2,x=>x.stay.expired=true,
    x=>x.stay.closedAt=t,x=>x.stay.id=randomUUID(),x=>x.stay.plan='C',
    (x,r)=>r.after++,(x,r)=>r.before--,(x,r)=>r.confirmed=false,(x,r)=>r.until--,
    (x,r)=>r.requestId=randomUUID(),(x,r)=>r.owner='different',(x,r)=>r.after=-1
  ]);
  assert.throws(()=>command(d.inn,'charge'));
});

test('客栈客户端 · 到期和提前结算不混淆，半小时到账不能伪装成整小时',()=>{
  const booked={...paid,plan:'C',amount:9,offlineMs:3*HOUR,creditMs:HOUR/2},time=t+3*HOUR;
  const b=command(data(guest,{stay:booked},time).inn,'checkout');
  const last={...booked,closedAt:time},d=packet(data(guest,{last,age:age(0,HOUR/2)},time),b,
    {early:true,creditMs:HOUR/2,offlineMs:3*HOUR});
  rejects(d,guest,b,[
    x=>x.last.expired=true,x=>x.last.offlineMs++,x=>x.last.creditMs+=1,
    x=>x.last.closedAt=null,x=>x.last.closedAt--,x=>x.age=age(),x=>x.stay=booked,
    (x,r)=>r.early=false,(x,r)=>r.creditMs++,(x,r)=>r.offlineMs--,(x,r)=>r.order=randomUUID()
  ]);
  const away={...owner,server:20,scene:'treeHouse'},old={...d,...data(away,{last,age:age(0,HOUR/2)},time),replayed:true};
  rejects(old,away,b,[(x,r)=>r.creditMs++,(x,r)=>r.offlineMs--,(x,r)=>r.early=false]);
  assert.equal(validPacket({...old,replayed:false},away,b),false);
});

test('客栈客户端 · 原单重查会带最新场况，不重复付款，也不把相似订单当成同笔',()=>{
  const b=command(data(guest,{offer}).inn,'pay');
  const expected=packet(data(guest,{stay:paid},t,90),b,{before:120,after:90,until:t+DAY});
  const after={...paid,expired:true,closedAt:t+DAY,offlineMs:DAY,creditMs:DAY/2};
  const d={...expected,...data(guest,{hat:false,last:after,age:age(0,DAY/2)},t+DAY,90),replayed:true};
  rejects(d,guest,b,[(x,r)=>r.amount=29,(x,r)=>r.after=95,(x,r)=>r.requestId=randomUUID(),x=>x.last.offlineMs++,
    x=>x.last.station=2,(x,r)=>{r.at--;r.until--;}
  ]);
  assert.equal(validPacket({...d,replayed:false},guest,b),false);
});

test('客栈客户端 · 九种价目，时长保留到毫秒，跨日显示沿用北京时间',()=>{
  for(const [plan,daily,divisor] of [['A',30,2],['B',18,3],['C',9,6]]){
    for(const days of [1,3,7]){
      assert.equal(price(plan,days),daily*days);assert.equal(earned(plan,days*DAY),days*DAY/divisor);
    }
  }
  assert.equal(price('D',1),null);assert.equal(price('A','3'),null);
  assert.equal(advance(12*HOUR),'1 岁，余 2 小时');
  assert.equal(advance(10*HOUR),'1 岁，余 0 小时');
  assert.equal(duration(HOUR/2),'30 分');assert.equal(duration(1),'不足 1 秒');
  assert.equal(stamp(t+3*HOUR),'12 月 31 日 01:00');
});

test('客栈客户端 · 付费入口和免费体验共存，确认提示有完整示例和退房说明',()=>{
  const read=file=>readFileSync(new URL('../public/legacy/'+file,import.meta.url),'utf8');
  const game=read('local-game.js'),ui=read('canvas/diving-inn/inn.mjs');
  assert.match(game,/是否免费入住A套餐房间/);assert.match(game,/id==='innCashier'&&scene==='inn'/);
  assert.match(game,/id==='droomBill'&&scene==='divingroom'/);
  assert.match(ui,/A 住 1 天，全程离线 24 小时，折成 12 小时。每满 10 小时长 1 岁，从零起算长 1 岁，余下 2 小时/);
  assert.match(ui,/提前退房不退余款/);assert.match(ui,/确认支付/);
  assert.match(read('canvas/growth/growth.js'),/a\.online\+a\.credit\+\(a\.inn\|\|0\)/);
  for(const key of ['inn.mjs','inn-state.mjs','inn.css','index.html','rates.mjs'])
    assert.doesNotMatch(read('canvas/diving-inn/'+key),/https?:\/\/|\.swf|innerHTML|Date\.now|localStorage|Audio\(/);
});
