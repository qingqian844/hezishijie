import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';

const cards=ui=>ui.elements.filter(el=>el.isConnected&&el.className.startsWith('round-entry'));
const guide=['疯狂打造','勇往直前','精灵大作战','勤劳农场主','我是耐力王','能工巧匠','友谊PK赛','送货小行家','隐卫的使命','勤学苦练','寻宝之旅','梦想爆爆','隐卫冲冲冲','勇闯试炼场','花粉大采集'];
const items=['活力丝带','快乐之心','团结圈圈','友谊之钻','勇气之翼'];
const topics=[396894,396896,396898,396970,396972,396974,397292,397294,397296,397298,397300,397302,397304,397306,397308];
const day=86400000;
function book(t){
 const g=sceneActivity(t),{store,tick,now}=g,a=g.player('小队导游','1');
 const read=()=>store.getSports(a.account,a.context),week=read().sports.wings.now.week;
 const at=offset=>tick(week+offset-now());
 const join=()=>store.sportsAction(a.account,{action:'join',ticket:read().sports.ticket,requestId:randomUUID(),answers:[1,2,1]},a.context);
 const open=async(hash='#guide')=>{
   const ui=counter('sports','1',hash,{},a.profile());
   await ui.reply(read());return ui;
 };
 return {a,open,at,read,join};
}

test('论坛总攻略 · 五季十五个分帖顺序、上周和本周分榜、提示与返回，未报名也能看',async t=>{
 const {open,at,read}=book(t);at(5*day+1);
 const ui=await open(),before=read().sports;
 for(const old of [false,true]){
  if(old)ui.btn('看上周').click();
  assert.equal(cards(ui).length,15);
  assert.equal(cards(ui).filter(b=>b.className.endsWith('live')).length,old?0:5);
  for(const [i,name] of guide.entries()){
   const btn=ui.btn(name+'攻略');
   assert.equal(cards(ui)[i],btn);assert.ok(btn.title.endsWith(String(topics[i])));
   assert.ok(btn.attrs['aria-description'].includes(String(topics[i])));
   if(old)assert.match(btn.attrs['aria-description'],/已结束/);
   btn.click();
   assert.equal(ui.btn(name).attrs['aria-pressed'],'true');
   assert.ok(ui.byId('title').textContent.includes(items[Math.floor(i/3)]+'分榜'));
   assert.ok(ui.btn(old?'看本周':'看上周'));assert.ok(ui.btn('我要加入'));
   if(name==='花粉大采集')assert.match(ui.byId('hint').textContent,/本地重温/);
   ui.btn('五季攻略').click();
  }
 }
 ui.btn('看本周').click();ui.btn('返回分榜').click();
 assert.ok(ui.btn('看本周'));assert.equal(ui.btn('花粉大采集').attrs['aria-pressed'],'true');
 assert.equal(ui.requests.length,1);assert.deepEqual(ui.messages,[]);
 assert.deepEqual(read().sports,before);
});

test('论坛总攻略 · 刷新后只按服务端时间标明赛段，切周和旧按钮都不会报名或自己进场',async t=>{
 const {open,at,read,join}=book(t);join();at(day-1);
 const ui=await open('');ui.btn('五季攻略').click();
 assert.equal(cards(ui).filter(b=>b.className.endsWith('live')).length,4);
 const stale=ui.btn('花粉大采集攻略');
 for(const [n,live] of [[1,'隐卫冲冲冲'],[3,'勇闯试炼场'],[5,'花粉大采集'],[7,null]]){
  at(n*day);ui.btn('刷新赛程').click();await ui.reply(read());
  const active=cards(ui).slice(-3).filter(b=>b.className.endsWith('live'));
  assert.equal(active.length,live?1:0);
  if(live)assert.equal(active[0],ui.btn(live+'攻略'));
 }
 stale.click();assert.ok(ui.btn('刷新赛程'));assert.equal(ui.requests.length,5);
 assert.deepEqual(ui.messages,[]);
 ui.btn('花粉大采集攻略').click();
 assert.match(ui.byId('hint').textContent,/现在不计分/);
 ui.btn('去蝴蝶之家').click();
 assert.equal(ui.messages.length,1);assert.equal(ui.messages[0].destination,'pollen');
 assert.ok(read().sports.wings.now.matches.every(row=>row.me.points===0));
});

test('论坛总攻略 · 赛程缺项、伪造场次或更换本人时不显示可点的赛事列表',async t=>{
 const {a,read}=book(t);
 for(const change of [v=>v.wings.now.matches.pop(),v=>v.happy.now.matches[2].id='pollen',
    v=>v.diamonds.now.matches[1].state='invalid',v=>v.wings.last.matches[2].start=v.wings.last.ends,v=>v.account='wrong']){
  const ui=counter('sports','1','#guide',{},a.profile()),data=read();
  change(data.sports);
  await ui.reply(data);assert.equal(cards(ui).length,0);assert.ok(ui.btn('刷新'));
  assert.deepEqual(ui.messages,[]);
 }
});

test('论坛总攻略 · 小屋周日保留同场切换，选中上周的寻宝之旅后返回不跳到试炼场',async t=>{
 const {a,at,read,join}=book(t);join();at(3*day+5000);a.visit('spiritRoom');
 const payload=read(),p=payload.profile;
 p.visitOwner=p.account;
 const ui=counter('sports','spiritRoom','#spiritRoom',{},p);
 await ui.reply(payload);
 assert.equal(ui.btn('勇闯试炼场').attrs['aria-pressed'],'true');
 assert.ok(ui.btn('同场 · 寻宝之旅'));ui.btn('五季攻略').click();
 ui.btn('看上周').click();ui.btn('寻宝之旅攻略').click();
 assert.equal(ui.btn('寻宝之旅').attrs['aria-pressed'],'true');
 assert.ok(ui.btn('看本周'));assert.equal(ui.btn('去精灵寻宝'),undefined);
 ui.btn('看本周').click();assert.ok(ui.btn('同场 · 勇闯试炼场'));
 ui.btn('去精灵寻宝').click();
 assert.equal(ui.messages.at(-1).destination,'treasure');assert.equal(ui.requests.length,1);
});
