const test=require('node:test'),assert=require('node:assert/strict');
const counter=require('./helpers/scene-counter.cjs');
function view(x,qty=5,bottles=0,hours=155,credit=0,issuedAt=null){
  const {scene,account,server}=x.owner,profile=structuredClone(x.owner),hour=3600000;
  const kinds=['水葱','火鸡','风蜜','土豆'].map((name,i)=>({
    id:String(12055+i),key:['shuicong','huoji','fengmi','tudou'][i],name,quantity:i?0:qty,
    potion:String(16016+i),label:'水火风土'[i]+'像成长剂',bottles:i?0:bottles
  }));
  profile.inventory.items=[...(qty?[['水葱','shuicong',3,qty]]:[]),...(bottles?[['水像成长剂','16016',3,bottles]]:[]),
    ...(issuedAt?[['身份证','12052',3]]:[])];
  const age={total:hours*hour,online:(hours-credit)*hour,credit:credit*hour,level:Math.floor(hours/10),nextDose:Math.min(5,Math.max(0,160-hours))*hour,issuedAt};
  const rules={id:'local-growth-v1',price:10,perYear:10,perBottle:5,hoursPerBottle:5,required:16};
  return {growth:{account,server,scene,kinds,rules,age,hasCard:!!issuedAt},profile};
}
test('从合成到使用再去领证；不让客户端更改剂量，收据不符时能重查',async()=>{
 const x=counter('growth','treeHouse');await x.reply(view(x));
 x.btn('合成一瓶').click();x.btn('再想想').click();x.btn('合成一瓶').click();
 const yes=x.btn('确定');yes.click();yes.click();assert.equal(x.requests.length,2);
 const op=x.requests[1].body;
 assert.deepEqual(Object.keys(op).sort(),['action','item','requestId']);
 assert.equal(op.item,'12055');assert.equal(op.action,'brew');
 const v=view(x,0,1);v.profile.revision++;v.receipt={...op,spent:5,reward:'16018',at:1};await x.reply(v);
 assert.equal(x.adopted.length,0);x.btn('核对收据').click();assert.equal(x.requests.at(-1).body.requestId,op.requestId);
 v.receipt.reward='16016';await x.reply(v);assert.equal(x.adopted.length,1);
 x.btn('成长手册').click();x.btn('使用一瓶').click();x.btn('确定').click();
 const after=view(x,0,0,160,5);after.profile.revision++;
 after.receipt={...x.requests.at(-1).body,at:5,credit:5*3600000};
 assert.equal(after.receipt.item,'16016');await x.reply(after);
 assert.match(x.byId('hint').textContent,/去议事厅/);
 assert.ok(x.btn('已满16岁').disabled);
 x.btn('去领证').click();assert.equal(x.messages[0].destination,'townHall');assert.equal(x.messages[0].rule,'growth');
});
test('神叨叨测试不发写请求，不给奖励，只引导合成；刷新不提交选择',async()=>{
 const x=counter('growth','treeHouse','#quiz');await x.reply(view(x));
 for(const label of ['等老朋友一起坐船','马上跑去探路','一盆刚发芽的小树'])x.btn(label).click();
 assert.match(x.byId('hint').textContent,/土豆/);
 x.btn('去合成').click();assert.ok(x.btn('合成一瓶'));assert.equal(x.requests.length,1);
 assert.equal(x.adopted.length,0);x.btn('去捕捉').click();assert.equal(x.messages[0].destination,'blackHole');
});
test('食品机按件结算并在数量变动时刷新；离开房间后不采纳迟到的收据',async()=>{
 const x=counter('growth','coffee2');await x.reply(view(x));
 x.btn('卖 5 件').click();x.owner.inventory.items.push(['水葱','12055',3,1]);x.owner.revision++;x.events['box:profile']();
 x.btn('再想想').click();await x.reply(view(x,6));
 x.btn('卖 6 件').click();x.btn('确定').click();
 const r=x.requests.at(-1);assert.equal(r.body.quantity,6);assert.equal(r.body.coins,undefined);
 const v=view(x,0);v.profile.coins+=60;v.profile.revision++;v.receipt={...r.body,coins:60,at:1};
 x.owner.scene='coffee';x.events['box:scenechanged']();await x.reply(v);
 assert.ok(r.signal.aborted);assert.equal(x.adopted.length,0);
});
test('身份证未到盒龄只预览，验证收据后从道具回看、不能重复打印',async()=>{
 const x=counter('growth','townHall');await x.reply(view(x));assert.ok(x.btn('盒龄不足').disabled);
 x.btn('刷新').click();await x.reply(view(x,0,0,160));
 x.btn('打印身份证').click();x.btn('确定').click();
 const op=x.requests.at(-1).body;assert.deepEqual(Object.keys(op).sort(),['action','requestId']);
 const done=view(x,0,0,160,0,1);done.profile.revision++;done.receipt={...op,reward:'12052',at:1};
 await x.reply(done);assert.equal(x.btn('打印身份证'),undefined);assert.match(x.byId('hint').textContent,/公民背包/);
 const y=counter('growth','coffee','#card');await y.reply(view(y,0,0,160,0,1));
 assert.equal(y.byId('title').textContent,'盒子身份证');assert.equal(y.btn('打印身份证'),undefined);
 assert.ok(y.elements.some(n=>n.textContent.includes('1970-01-01')));
});

test('神叨叨剪报簿覆盖 20 期：同一期三封回信均能读、重选、回目录，不上报答案',async()=>{
 const catalog=require('../public/legacy/news-collection/issues.json').issues.map(x=>x.issue).sort();
 const first=counter('growth','treeHouse','#quiz');await first.reply(view(first));
 const entries=first.root.BoxPandaSheets;
 assert.equal(entries.length,20);
 assert.deepEqual(Array.from(entries,e=>e.issue).sort(),catalog);
 first.btn('盒报趣题').click();
 assert.equal(first.btn('上一页').disabled,true);
 first.btn('下一页').click();assert.equal(first.btn('下一页').disabled,true);
 first.btn('第 46 期 · 长假去哪儿').click();
 assert.ok(first.btn('手鼓声和欢呼声'));
 first.btn('趣题目录').click();assert.equal(first.btn('下一页').disabled,true);
 first.btn('上一页').click();first.btn('第 27 期 · 小记者出发').click();
 first.btn('魔法属性测试').click();assert.ok(first.btn('等老朋友一起坐船'));
 for(const {issue,title,options} of entries){
   const x=counter('growth','treeHouse','#paper-'+issue);await x.reply(view(x));
   assert.ok(x.byId('title').textContent.endsWith(title));assert.equal(options.length,3);
   assert.match(x.byId('rules').textContent,/不上传/);
   for(const [label,letter] of options){
     const stale=x.btn(label);stale.click();
     assert.ok(x.elements.some(el=>el.isConnected&&el.textContent===letter));
     stale.click();x.btn('重新选').click();assert.ok(x.btn(label));
   }
   assert.equal(x.requests.length,1);assert.equal(x.requests[0].url,'/api/growth');
   assert.equal(x.messages.length,0);assert.equal(x.adopted.length,0);
 }
});
test('树屋测试不接管成长剂、领证和收购；长假目的地与踢球须在回信后主动选择，离场不发消息',async()=>{
 for(const [scene,label] of [['townHall','盒龄不足'],['coffee2','卖 5 件']]){
   const x=counter('growth',scene,'#paper-46');await x.reply(view(x));
   assert.ok(x.btn(label));assert.ok(!x.btn('趣题目录'));
 }
 for(const [issue,i,label,dest] of [['28',0,'去感恩合影','thanks'],['43',0,'去湿地踢球','pitch'],['46',0,'去乐园','park'],['46',1,'去湿地','wetland'],['46',2,'去书屋','library']]){
   const x=counter('growth','treeHouse','#paper-'+issue);await x.reply(view(x));
   x.btn(x.root.BoxPandaSheets.find(row=>row.issue===issue).options[i][0]).click();
   assert.equal(x.messages.length,0);
   const next=x.btn(label);next.click();next.click();
   assert.equal(x.messages.length,1);assert.deepEqual({...x.messages[0]},{type:'box-world:journey-go',destination:dest,rule:'panda'});
 }
 const x=counter('growth','treeHouse','#paper-45');await x.reply(view(x));
 x.btn('找月亮里的兔子').click();x.btn('下一题').click();x.btn('球落在草地上的声音').click();
 x.owner.account='old';x.btn('去湿地').click();assert.equal(x.messages.length,0);
});
function civic(x,status='ready',number=1){
 const q=view(x,0,0,status==='young'?150:160,0,status==='issued'?123:null);
 const passed=['passed','issued'].includes(status),ready=status==='ready';
 const n=number-Number(ready);
 const questions=['哪儿换站','哪儿合成','证件在哪'].map((prompt,i)=>({prompt,choices:['甲','乙','丙'].map(k=>k+i)}));
 q.growth.paper={state:status,attempt:status==='young'?0:number,
  last:n>0&&status!=='young'?{attempt:n,at:95,score:passed?3:2,
    review:questions.map((r,i)=>({prompt:r.prompt,chosen:['甲0','乙1','丙2'][i],note:'题解'+i,right:passed||i!==1}))}:null,
  questions:ready?questions:[]};
 return q;
}
function fillAndSubmit(x){
 x.btn('2012 版考试').click();x.btn('开始考试').click();
 assert.ok(x.btn('下一题').disabled);
 for(const label of ['甲0','下一题','甲1','下一题','丙2','检查答案','甲1','乙1','下一题','检查答案'])x.btn(label).click();
 assert.equal(x.requests.length,1);
 x.btn('交卷').click();x.btn('再想想').click();
 assert.equal(x.requests.length,1);
 x.btn('交卷').click();
 const old=x.btn('确定');old.click();old.click();
 assert.equal(x.requests.length,2);
 const body=x.requests.at(-1).body;
 assert.equal(body.action,'exam');assert.equal(body.picks,'012');
 assert.equal(body.attempt,1);assert.equal(body.owner,x.owner.account);
 assert.equal(body.server,1);assert.ok(body.confirmed);
 return body;
}
test('身份证考试 · 不到龄先读须知，改答案再交卷，答错换卷不跳过领证条件',async()=>{
 const x=counter('growth','townHall','#card');
 await x.reply(civic(x,'young'));
 x.btn('2012 版考试').click();assert.ok(x.btn('开始考试').disabled);
 x.btn('回证件页').click();x.btn('刷新').click();
 await x.reply(civic(x));
 const request=x.requests.shift();
 const answer=fillAndSubmit(x);
 assert.equal(request.method,'GET');
 const marked=civic(x,'ready',2);
 marked.receipt={...answer,at:95,score:2};
 await x.reply(marked);
 assert.ok(x.btn('换卷再试'));assert.ok(!x.btn('凭成绩领证'));
 x.btn('换卷再试').click();
 assert.ok(x.btn('下一题').disabled);
 x.btn('放下试卷').click();
 assert.ok(x.btn('回证件页'));
});
test('身份证考试 · 回执中断只核原单，通过后另行确认，离场丢弃迟到的领证回执',async()=>{
 const x=counter('growth','townHall','#card');await x.reply(civic(x));
 const answer=fillAndSubmit(x);
 async function lost(){
   x.pending.shift().reject(Error('未收到回单'));
   await new Promise(done=>setImmediate(done));
   x.btn('核对收据').click();
 }
 await lost();
 assert.deepEqual({...x.requests.at(-1).body},{...answer,check:true});
 const good=civic(x,'passed');
 good.receipt={...answer,at:95,score:3};good.replayed=true;
 await x.reply(good);
 x.btn('回证件页').click();assert.equal(x.btn('打印身份证'),undefined);
 x.btn('考试已通过').click();x.btn('凭成绩领证').click();x.btn('再想想').click();
 x.btn('凭成绩领证').click();x.btn('确定').click();
 const print=x.requests.at(-1).body;
 assert.equal(print.action,'examPrint');assert.equal(print.attempt,1);
 await lost();assert.deepEqual({...x.requests.at(-1).body},{...print,check:true});
 const issued=civic(x,'issued');issued.profile.revision++;issued.receipt={...print,at:123,reward:'12052'};issued.replayed=true;
 x.owner.server=20;x.events['box:profile']();
 await x.reply(issued);
 assert.ok(x.requests.at(-1).signal.aborted);
 assert.equal(x.owner.inventory.items.length,0);
});
test('身份证考试 · 不采纳夹带答案、别人的试卷、错分或错领证回执',async()=>{
 for(const bad of ['answers','owner','grade','stamp','mismatch']){
   const x=counter('growth','townHall','#card');
   if(bad==='answers'){
     const data=civic(x);data.growth.paper.questions[0].right=0;
     await x.reply(data);
   }else{
     await x.reply(civic(x));
     const a=fillAndSubmit(x),data=civic(x,'passed');
     data.receipt={...a,score:3,at:95};
     if(bad==='owner')data.receipt.owner='9000101';
     if(bad==='grade')data.receipt.score=1;
     if(bad==='mismatch')data.growth.paper.last.review[1].chosen='丙1';
     await x.reply(data);
     if(bad==='stamp'){
       x.btn('凭成绩领证').click();x.btn('确定').click();
       const b=x.requests.at(-1).body,forged=civic(x,'issued');
       forged.receipt={...b,at:123,reward:'12053'};
       await x.reply(forged);
     }
   }
   assert.match(x.byId('hint').textContent,/核对/);
   assert.ok(!x.btn('凭成绩领证'));assert.ok(!x.btn('开始考试'));
   assert.equal(x.owner.inventory.items.length,0);
 }
});
