import {test} from 'node:test';
import assert from 'node:assert/strict';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';
import {islandItems,activities,supplies,tokens} from '../server/island-catalog.mjs';

function app(scene,key,extra={}){
  const h=counter('island',scene,'#'+key,{IslandBoard});
  const island={scene,account:h.owner.account,server:h.owner.server,rule:'local-island-v1',
    camps:[{id:'tuzhu',name:'土著阵营',points:3},{id:'konglong',name:'恐龙阵营',points:2}],
    items:islandItems.map(i=>({...i,quantity:4})),games:activities.map(a=>({...a,wins:0})),supplies,tokens,...extra};
  const data={island,profile:{...h.owner,coins:700}};
  const send=(receipt,rest)=>h.reply({...data,receipt,...rest});
  const submit=(changed,addition={})=>send({...h.requests.at(-1).body,changed,...addition});
  const payload=()=>JSON.parse(JSON.stringify(h.requests.at(-1).body));
  return {...h,island,data,send,submit,payload};
}
test('只在白蚁窝购买、银行兑换；买卖前确认，重发同一张收据',async()=>{
  const x=app('forest','shop');await x.send();assert.equal(x.btn('买 1'),undefined);
  const h=app('termitarium','shop');await h.send();
  h.btn('买 1').click();h.btn('再想想').click();assert.equal(h.requests.length,1);
  h.btn('买 1').click();const yes=h.btn('确定');yes.click();yes.click();
  assert.equal(h.requests.length,2);const body=h.payload();
  assert.deepEqual(body,{action:'buy',item:supplies[0],quantity:1,requestId:body.requestId});
  h.pending.shift().reject(new Error('中断'));await new Promise(r=>setImmediate(r));
  h.btn('核对收据').click();assert.deepEqual(body,h.payload());await h.submit(true,{coins:-200});
  assert.equal(h.adopted.length,1);assert.match(h.byId('hint').textContent,/-200/);
  const k=app('bank','bank');await k.send();k.btn('兑 4').click();k.btn('确定').click();
  assert.equal(k.payload().quantity,4);await k.submit(true,{item:'12073'});
  assert.equal(k.adopted.length,0);assert.match(k.byId('hint').textContent,/没有核对上/);
});
test('视图逐格走，开局、终局才请求；断线后凭同一题面重新挑战',async()=>{
  const h=app('forest','bird');await h.send();
  h.btn('免费开始').click();assert.equal(h.payload().boost,false);
  h.island.games.find(g=>g.key==='bird').saved={id:'round-a',board:{game:'bird',boost:false,marks:[0,1,2,3,4,5]}};
  await h.submit(false,{round:'round-a'});assert.equal(h.adopted.length,0);
  h.btn('第1行第2列 鸟').click();h.btn('重试原题').click();
  h.btn('第1行第1列 鸟').click();
  assert.equal(h.requests.length,2);
  h.btn('领取奖励').click();
  const proof=h.payload();
  assert.deepEqual(proof,{action:'finish',requestId:proof.requestId,round:'round-a',moves:[0],game:'bird'});
  await h.submit(true,{won:true,rewards:['12079','12082']});assert.equal(h.adopted.length,1);
  assert.match(h.byId('hint').textContent,/土贝.*咯吱鸟/);
  h.btn('龙牙 VS 土贝').click();h.btn('刷新').click();h.events['box:logout']();
  await h.send();assert.equal(h.adopted.length,1);
});
test('查看背包和玩法不会跨图；使用助力需确认；未授权的行为返回不消耗、不串号',async()=>{
  const h=app('tribe','12074');await h.send();assert.match(h.byId('title').textContent,/行囊/);
  h.btn('探险罗盘').click();h.btn('挑战').click();h.btn('用引力钩').click();
  assert.equal(h.requests.length,1);h.btn('确定').click();assert.equal(h.payload().boost,true);
  h.owner.scene='dinosaur';h.events['box:scenechanged']();await h.submit(true);
  assert.equal(h.adopted.length,0);assert.equal(h.messages[0].type,'box-world-close-game');
});
test('局末失手能重来、果实只能走相邻格，开局座次与服务器状态不靠本地篡改',async()=>{
  const game=async(key,room,board)=>{
    const h=app(room,key);h.island.games.find(g=>g.key===key).saved={id:'q',board};await h.send();return h;
  };
  const glue=await game('glue','dinosaur',{game:'glue',boost:false,jumps:Array(5).fill([0,-1])});
  for(let i=0;i<5;i++)glue.btn('第1行第1列 鼻涕龙').click();
  assert.ok(glue.btn('结束本局'));assert.equal(glue.btn('领取奖励'),undefined);
  const fruit=await game('fruit','tribe',{game:'fruit',boost:false,marks:[0,1,2,3,4]});
  fruit.btn('第1行第1列 果实').click();
  assert.ok(fruit.btn('第1行第3列 果实').disabled);
  assert.equal(fruit.btn('第2行第1列').disabled,false);
  assert.equal(fruit.requests.length,1);
});
