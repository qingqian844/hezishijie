import test from 'node:test';
import assert from 'node:assert/strict';
import counter from './helpers/scene-counter.cjs';

// Pure UI fixtures. The wire clock is deliberately unrelated to the local clock.
const day=86400000,week=Date.parse('2012-08-09T00:00:00+08:00');
const teams=['10247','10248','10249','10250'];
const programme=[
 ['craft','race','mirror'],['harvest','endurance','research'],['friendship','delivery','tower'],
 ['training','treasure','bubbles'],['rush','course','pollen']
];
const names={rush:'隐卫冲冲冲',course:'勇闯试炼场',pollen:'花粉大采集',treasure:'寻宝之旅',endurance:'我是耐力王'};
const prize={eligible:false,claimed:false,needsStarter:false};
function payload(profile,time){
 const start=time>=week+7*day?week+7*day:week;
 const ids=['season','happy','unity','diamonds','wings'];
 const sports={account:profile.account,scene:profile.scene,server:profile.server,
  team:teams[0],ticket:'a'.repeat(32),teams:teams.map(id=>({id,name:'队'+id,count:1,color:'绿',spirit:'勇敢'})),
  questions:Array.from({length:3},()=>({title:'选择',choices:['春','夏','秋','冬'],teams:[0,1,2,3]})),
  cups:{},prizes:{wheel:[100,1,5,2,20,3,10,8].map((amount,i)=>({amount,odds:[1,38,10,24,2,16,3,6][i]}))},
  finale:{week:start-7*day,...prize,via:null},
  closing:{day:Math.floor((time+28800000)/day)*day-28800000,original:time>=week+7*day&&time<week+12*day,
   started:false,next:'30020001',today:null}};
 for(const [i,id] of ids.entries()){
  const bounds=i===4?[1,3,5,7]:[0,2,4,7];
  const table=from=>{
   const matches=programme[i].map((type,j)=>{
    const begin=from+bounds[j]*day,end=from+bounds[j+1]*day;
    return {id:type,name:names[type]||type,start:begin,end,state:time>=end?'closed':time>=begin?'live':'waiting',
     days:'赛程',place:'赛场',me:{points:0,plays:0,rank:null,streak:0},
     rows:teams.map(id=>({id,rank:null,points:0}))};
   });
   return {week:from,ends:from+7*day,finished:from!==start,winners:[],matches,
    board:teams.map(id=>({id,rank:null,points:0,cups:[0,0,0]}))};
  };
  const now=table(start),last=table(start-7*day);
  sports[id]={time,season:i+1,itemId:String(60011+i),now,last,
   current:now.matches.find(m=>m.state==='live')?.id??null,
   closes:bounds.map(n=>start+n*day).find(t=>t>time)};
 }
 for(const key of ['now','last']){
  const {matches,week:from,ends,finished,board}=sports.season[key];
  sports.cups[key]={week:from,ends,finished,board,winners:[],total:15,
   closed:ids.flatMap(id=>sports[id][key].matches).filter(m=>m.state==='closed').length};
  sports.prizes[key]={week:from,entered:false,slot:null,champion:prize,
   awards:matches.map(m=>({id:m.id,amount:0,claimed:false}))};
 }
 return {profile,sports};
}
async function setup(scene,time,hash='#board',owner={}){
 const profile={account:'7001',scene,server:2,revision:3,inventory:{items:[],caps:[],furniture:[]},...owner};
 const ui=counter('sports',scene,hash,{},profile);
 const read=t=>ui.reply(payload(profile,t));
 const tap=label=>{const b=ui.btn(label);assert.ok(b&&!b.disabled,label+' · '+ui.byId('hint').textContent);b.click();return b;};
 await read(time);
 return {...ui,read,tap};
}

test('试炼场内点奖杯 · 只有闯关赛期默认打开第五季，专门链接和手动选择保留',async()=>{
 for(const [elapsed,active] of [[3*day-1,false],[3*day,true],[5*day-1,true],[5*day,false]]){
  const e=await setup('spriteTrial',week+elapsed);
  assert.equal(e.btn('第五季').attrs['aria-pressed'],String(active));
  if(active){
   assert.equal(e.btn('勇闯试炼场').attrs['aria-pressed'],'true');
   assert.ok(!e.btn('同场 · 寻宝之旅'));
  }
  e.tap('第二季');e.tap('刷新分榜');await e.read(week+elapsed);
  assert.equal(e.btn('第二季').attrs['aria-pressed'],'true');
  e.tap('返回场景');assert.equal(e.messages.at(-1).type,'box-world-close-game');
 }
 const direct=await setup('spriteTrial',week+3*day,'#first');
 assert.equal(direct.btn('第一季').attrs['aria-pressed'],'true');
});

test('试炼场默认赛季只用于自家闯关，访客、团队和外场景不覆盖旧入口',async()=>{
 for(const [scene,owner,expected]of [
  ['spriteTrial',{visitOwner:'7001'},true],
  ['spriteTrial',{visitOwner:'other'},false],
  ['spriteTrial',{visitTeamId:7},false],
  ['1',{},false],['trialCave',{},false],['trialFire',{},false]
 ]){
  const e=await setup(scene,week+4*day,'#board',owner);
  assert.equal(e.btn('第五季').attrs['aria-pressed'],String(expected));
  assert.equal(e.requests.length,1);assert.equal(e.messages.length,0);
 }
});
