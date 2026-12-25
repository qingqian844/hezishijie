const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {setup,button,settle}=require('./helpers/home-client-fixture.cjs');
const source=fs.readFileSync('public/legacy/local-room-fair.js','utf8');
const period=Date.UTC(2012,9,10,16),end=period+7*86400000;
const preview={room:'mushroom1',wall:null,pieces:[{itemId:'14021'}]};
const mine={number:10,card:preview,grade:'pending',receipt:null};
const awards={first:{title:'一等奖',coins:10000,hat:'10038'},second:{title:'二等奖',coins:5000,pencils:80},
  third:{title:'三等奖',coins:2000,pencils:50},participant:{title:'参与奖',coins:1000}};
const round=extra=>({period,end,annual:true,open:true,current:period,serverTime:end-1200,dates:[period],due:[],
  locked:false,ready:true,ticket:'a'.repeat(32),mine:null,preview,total:0,entries:[],page:1,pages:1,awards,...extra});
async function open(extra){
  const e=setup({}),{context,get,requests}=e,{document}=context;
  vm.runInNewContext(source,context);
  const fair=context.BoxRoomFair,last=()=>requests.at(-1),press=text=>{
    const b=button(e,text,'.rf-book');assert.ok(b,'找不到 '+text);b.click();
  };
  const draw=(card,width)=>{const pic=document.createElement('span');pic.dataset.width=width;return pic;};
  const opening=fair.open({target:get('#mapContainer'),render:draw});
  e.ack(last(),{...round(),endsAt:end,server:1,order:'stars'});await opening;
  press('萌小家大赛');assert.equal(last().url,'/api/home/fair/cute?page=1');
  e.ack(last(),{cute:round(extra)});await settle();
  return {...e,last,press,fair,readProfile:()=>e.profile};
}
test('萌小家展册 · 预览取消不交稿，点击两次只交一次，回包中断带原收据重查',async()=>{
  const e=await open(),{press,get,last,requests}=e;
  assert.match(get('.rf-prizes').textContent,/2B 铅笔 × 80/);
  press('用这间参赛');press('取消');assert.equal(requests.length,2);
  press('用这间参赛');press('确认展示并参赛');press('确认展示并参赛');
  assert.equal(requests.length,3);const body=last().options.body;
  assert.deepEqual(Object.keys(body).sort(),['action','confirm','period','requestId','ticket']);
  last().reject(Error('中断'));await settle();press('核对原收据');
  assert.deepEqual(last().options.body,body);
  const cute=round({mine,total:1,entries:[{...mine,mine:true}]});
  e.ack(last(),{receipt:{...body,number:10},cute,replayed:true});await settle();
  assert.match(get('.rf-tip').textContent,/已找到原收据/);
  assert.ok(get('.rf-featured'));press('撤下作品');press('取消');assert.equal(requests.length,4);
  press('返回周展');assert.match(last().url,/fair\?order=stars/);assert.equal(get('.rf-cute'),null);
});
test('萌小家展册 · 切期废止旧确认，加载中关闭不再挂回，未摆指定家具可回家居店',async()=>{
  const e=await open();e.press('用这间参赛');
  const [id]=e.timers.keys();assert.ok(id);e.fireTimer(id);
  assert.equal(e.last().url,'/api/home/fair/cute?page=1');
  e.ack(e.last(),{cute:round({ready:false})});await settle();
  assert.equal(button(e,'确认展示并参赛','.rf-book'),undefined);
  assert.ok(button(e,'家居店','.rf-book'));
  e.press('刷新');e.fair.close();e.ack(e.last(),{cute:round({mine})});await settle();
  assert.equal(e.get('.rf-book'),null);assert.equal(e.timers.size,0);
});
test('萌小家展册 · 未核对作品号、期次或本人账号的回执不改余额，按原单找回后才收奖',async()=>{
  const result={...mine,grade:'first'};
  const past={mine:result,open:false,published:end+1,due:[period],total:1,entries:[{...result,mine:true}]};
  const e=await open(past),{last,readProfile,get,press}=e;
  press('领取奖励');const q=last().options.body,before=readProfile();
  const receipt={action:'claim',number:10,requestId:q.requestId,grade:'first',period,coins:10000,before:3000,after:13000,hat:'10038'};
  const profile={...before,coins:13000,revision:before.revision+1};
  const cute=round({...past,mine:{...result,receipt},due:[]});
  for(const bad of [{receipt:{...receipt,number:11}},{receipt:{...receipt,period:end}},
    {profile:{...profile,account:'foreign'}},{receipt:{...receipt,requestId:'other'}}]){
    e.ack(last(),{cute,receipt,profile,...bad});await settle();assert.equal(readProfile().coins,3000);
    assert.ok(get('.rf-blank'));press('核对原收据');assert.deepEqual(last().options.body,q);
  }
  e.ack(last(),{cute,receipt,profile,replayed:true});await settle();
  assert.equal(readProfile().coins,13000);assert.match(get('.rf-side').textContent,/已领取/);
  assert.equal(get('.rf-cute-claim'),null);
});
