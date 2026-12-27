// Two public Tuitui prompts from the 2012 Games. Only anonymous counts
// leave the server for other players. No names, comments or league points.
(function(root){
'use strict';
const gold=41894,sport=41896,weekMs=604800000;
const weekStart=t=>Math.floor((t+28800000)/weekMs)*weekMs-28800000;
const whole=n=>Number.isSafeInteger(n)&&n>=0;
const validWeek=t=>whole(t)&&t<=8e15&&t===weekStart(t);
const keys=(obj,fields)=>!!obj&&typeof obj==='object'&&Object.keys(obj).length===fields.length&&fields.every(k=>Object.hasOwn(obj,k));
// Stable numbers 1–36, grouped locally for the small stage.
const groups=[
 ['水上','游泳','跳水','花样游泳','水球','赛艇','帆船'],
 ['球场','篮球','足球','排球','沙滩排球','曲棍球','手球'],
 ['对拍与搏击','乒乓球','羽毛球','网球','拳击','柔道','跆拳道'],
 ['力量与技巧','田径','举重','摔跤','竞技体操','艺术体操','蹦床'],
 ['赛道与竞速','场地自行车','公路自行车','山地自行车','小轮车','皮划艇静水','皮划艇激流回旋'],
 ['个人与全能','射箭','射击','马术','击剑','现代五项','铁人三项']
];
const events=groups.flatMap(row=>row.slice(1));
const validChoice=(topic,n)=>whole(n)&&(topic===gold?n<=302:topic===sport&&n>0&&n<=events.length);
const display=(topic,n)=>topic===gold?n+' 枚':events[n-1];
function check(data,body,profile){
 const v=data?.london;
 if(!profile||data.profile||!keys(v,['account','server','week','pages'])||v.account!==profile.account||
    v.server!==profile.server||!validWeek(v.week)||!Array.isArray(v.pages)||v.pages.length!==4)return false;
 for(let i=0;i<4;i++){
  const x=v.pages[i],topic=i%2?sport:gold;
  const fields=['week','topic','version','choice','totals'];
  if(i===2)fields.push('answer');
  if(!keys(x,fields)||x.week!==v.week-(i>1?weekMs:0)||x.topic!==topic||!whole(x.version)||
     i===2&&x.answer!==38||x.choice!==null&&(!x.version||!validChoice(topic,x.choice))||
     !Array.isArray(x.totals)||x.totals.length>(topic===gold?303:events.length))return false;
  const choices=new Set();let prev=null,total=0;
  for(const row of x.totals){
   if(!keys(row,['choice','count'])||!validChoice(topic,row.choice)||choices.has(row.choice)||
      !whole(row.count)||!row.count||prev&&(prev.count<row.count||prev.count===row.count&&prev.choice>row.choice))return false;
   total+=row.count;choices.add(row.choice);prev=row;
  }
  if(!whole(total)||x.choice!==null&&!choices.has(x.choice))return false;
 }
 if(!body)return data.receipt===undefined&&data.replayed===undefined;
 const r=data.receipt;
 if(!keys(r,['topic','version','server','choice','requestId','action','week','at'])||typeof data.replayed!=='boolean'||
    body.owner!==v.account||r.server!==v.server||r.server!==body.server||r.week!==body.week||r.topic!==body.topic||
    r.action!==body.action||r.requestId!==body.requestId||r.version!==body.version+1||r.choice!==(body.choice??null)||
    !whole(r.at)||r.at>8e15||weekStart(r.at)>v.week||
    !(weekStart(r.at)===r.week||r.action==='remove'&&weekStart(r.at)===r.week+weekMs))return false;
 const current=v.pages.find(x=>x.topic===r.topic&&x.week===r.week);
 if(!current)return data.replayed&&r.week<v.week-weekMs;
 return r.version===current.version?r.choice===current.choice:data.replayed&&r.version<current.version;
}
const date=t=>{const d=new Date(t+28800000);return (d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';};
function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,server,scene}=profile();
 let board=null,when=null,topic=gold,busy=false,closed=false,serial=0,forum=null;
 const here=()=>!closed&&valid()&&profile()?.account===account&&profile().server===server&&profile().scene===scene;
 const el=(tag,text='',cls='')=>make(tag,cls,text);
 const btn=(label,fn,main=false)=>button(label,()=>{if(!busy&&here())fn();},main?'primary':'');
 function pick(label,on,fn){
  const b=btn(label,fn);b.setAttribute('aria-pressed',String(on));return b;
 }
 function bar(...children){
  const row=el('div','','ldActions');row.append(...children);return row;
 }
 function panel(){
  notice.textContent='';
  const arena=el('section','','ldStage');
  arena.setAttribute('aria-label','伦敦奥运话题');page.replaceChildren(arena);return arena;
 }
 const current=()=>board.pages[(topic===sport?1:0)+(when===board.week?0:2)];
 function openForum(module=root.BoxLondonForum){
  if(!here()||busy||forum)return;
  const returnToPoll=()=>{if(here()){forum?.close();forum=null;load();}};
  forum=module.create({page,notice,profile,nonce,request,make,button,valid:here,back:returnToPoll,groups});
  forum.open();
 }
 function draw(mode='view',value=null){
  const area=panel(),x=current(),open=when===board.week;
  const side=el('aside','','ldSide'),sheet=el('div','','ldSheet'),head=el('div','','ldHead');
  const question=topic===gold?'预计中国获得几块金牌？':'说说你最喜欢的奥运项目';
  const select=t=>{topic=t;draw();},week=n=>{when=board.week-n*weekMs;draw();};
  side.append(el('strong','伦敦奥运','ldTitle'),bar(pick('本周',open,()=>week(0)),pick('上周',!open,()=>week(1))),
   pick('金牌猜想',topic===gold,()=>select(gold)),pick('喜欢的项目',topic===sport,()=>select(sport)),
   el('p','推推每周四换期，不计争霸赛成绩。'));
  const style=page.ownerDocument?.getElementById?.('ttAugustStyle');
  const paired=topic===gold&&mode==='view'&&style?.sheet&&style.getAttribute?.('href')==='august-guess.css?v=video-680';
  if(!paired&&root.BoxLondonForum)side.append(btn('论坛大猜想',openForum,true));
  side.append(btn('回到成绩卡',back));
  head.append(el('h3',question),btn('刷新话题',()=>load()));
  sheet.append(head,el('p',date(when)+' — '+date(when+weekMs-1)+(open?'　·　本周可修改':'　·　上周回顾'),'ldPeriod'));
  area.append(side,sheet);
  const box=el('div','','ldPage');sheet.append(box);
  if(paired){
   const portals=el('div','','agPortals');
   if(root.BoxLondonForum)portals.append(btn('七月论坛四问',openForum));
   const august=btn('八月论坛竞猜',async()=>{
    const n=serial,live=()=>n===serial&&here()&&!forum&&august.isConnected;
    august.disabled=true;notice.textContent='正在翻开八月论坛竞猜…';
    try{
     const module=await import('./august-guess.js?v=video-680');
     if(!live())return;
     if(module.topic!==397840||typeof module.create!=='function')throw Error();
     openForum(module);
    }catch{
     if(live())notice.textContent='八月论坛暂未载入，请重试。';
    }finally{
     if(live())august.disabled=false;
    }
   },true);
   portals.append(august);sheet.append(portals);
  }
  if(mode==='share'||mode==='remove'){
   const share=mode==='share';
   box.append(el('h3',share?(x.choice===null?'要分享这个选择吗？':'用新选择替换原来的一份？'):'撤回这次选择？'),
    el('strong',display(topic,share?value:x.choice),'ldValue'),
    el('p',share?'其他小盒子只会看到各选项的人数。不会显示你的名字和账号。':'撤回后不再计入人数。'+(open?'本周仍可重新选择。':'上周已结束，不能补选。')),
    bar(btn(share?'继续修改':'保留选择',()=>draw(share?'edit':'view',value)),
     btn(share?'确认分享':'确认撤回',()=>send(mode,value),true)));
  }else if(mode==='edit'){
   if(topic===gold)numberPage(box,value);else eventPage(box,value);
  }else if(mode==='counts')counts(box,x,value??0);
  else{
   const total=x.totals.reduce((s,r)=>s+r.count,0);
   const card=el('div','','ldPaper'),mine=x.choice!==null;
   if(!open&&topic===gold){
    card.append(el('strong','闭幕时中国代表团获得 '+x.answer+' 枚金牌','ldAnswer'),
     el('p',mine?'你猜了 '+x.choice+' 枚，'+(x.choice===x.answer?'猜中了！':'相差 '+Math.abs(x.choice-x.answer)+' 枚。'):'上周你没有保留猜想。'));
   }else{
    card.append(el('strong',mine?display(topic,x.choice):topic===gold?'猜一猜金牌数':'哪项比赛最吸引你？','ldValue'),
     el('p',mine?(topic===gold?'这是你本周的猜想。':'这是你选择的项目。'):!open?'上周没有保留的选择。':
      topic===gold?'先写下一个数字，下周回来对照当年的成绩。':'从 36 个选项里，挑一项你喜欢的运动。'));
   }
   const actions=bar(btn('大家的选择 · '+total,()=>draw('counts')));
   if(mine)actions.append(btn('撤回选择',()=>draw('remove')));
   if(open)actions.append(btn(mine?'修改选择':topic===gold?'猜金牌':'选个项目',()=>draw('edit',x.choice),true));
   box.append(card,actions);
  }
 }
 function numberPage(box,value){
  const input=el('input','','ldDigits');
  input.type='text';input.inputMode='numeric';input.maxLength=3;input.autocomplete='off';
  input.value=value===null?'':String(value);input.placeholder='?';input.setAttribute('aria-label','猜金牌数');
  const minus=btn('−10',()=>change(-10)),prev=btn('−1',()=>change(-1));
  const next=btn('+1',()=>change(1)),plus=btn('+10',()=>change(10));
  const info=el('p');info.setAttribute('role','status');
  function number(){
   const s=input.value.trim();
   return /^\d{1,3}$/.test(s)&&validChoice(gold,Number(s))?Number(s):null;
  }
  function change(add){
   input.value=String(Math.max(0,Math.min(302,(number()??0)+add)));update();
  }
  const preview=btn('预览猜想',()=>{const n=number();if(n!==null&&n!==current().choice)draw('share',n);},true);
  function update(){
   const n=number();
   minus.disabled=prev.disabled=n===null||n===0;next.disabled=plus.disabled=n===302;
   preview.disabled=n===null||n===current().choice;
   info.textContent=n===null?'填入 0 到 302 之间的整数，也可以用加减按钮。':
    n===current().choice?'这是你已分享的数字。':'我猜中国代表团会获得 '+n+' 枚金牌。';
  }
  input.oninput=update;update();
  box.append(el('h3','2012 年伦敦奥运会'),bar(minus,prev,input,next,plus),info,bar(btn('返回话题',()=>draw()),preview));
 }
 function eventPage(box,value){
  let group=value===null?0:Math.floor((value-1)/6);
  function show(){
   const g=groups[group],grid=el('div','','ldGrid');
   const title=el('strong',g[0]+'　'+(group+1)+' / '+groups.length);
   const prev=btn('上一组',()=>{group--;show();}),next=btn('下一组',()=>{group++;show();});
   prev.disabled=group===0;next.disabled=group===groups.length-1;
   g.slice(1).forEach((name,i)=>{
    const id=group*6+i+1;
    grid.append(pick(name,value===id,()=>{value=id;show();}));
   });
   const preview=btn('预览项目',()=>draw('share',value),true);
   preview.disabled=value===null||value===current().choice;
   box.replaceChildren(bar(prev,title,next),grid,bar(btn('返回话题',()=>draw()),
    el('b',value===null?'请选一项':display(sport,value)),preview));
  }
  show();
 }
 function counts(box,x,offset){
  const rows=el('div','','ldBars'),total=x.totals.reduce((sum,r)=>sum+r.count,0);
  const p=offset/4+1,last=Math.max(1,Math.ceil(x.totals.length/4));
  for(const r of x.totals.slice(offset,offset+4)){
   const label=display(topic,r.choice)+(x.choice===r.choice?' · 我':''),row=el('div','','ldRow');
   const track=el('span','','ldTrack'),bar=el('i');
   bar.setAttribute('style','width:'+(100*r.count/total)+'%');track.append(bar);
   row.append(el('b',label),track,el('strong',r.count+' 人'));rows.append(row);
  }
  if(!total)rows.append(el('p','还没有人分享选择。'));
  const buttons=bar(btn('回到话题',()=>draw(),true));
  if(last>1){
   const prev=btn('上一页',()=>draw('counts',offset-4)),next=btn('下一页',()=>draw('counts',offset+4));
   prev.disabled=p===1;next.disabled=p===last;buttons.append(prev,el('span',p+' / '+last),next);
  }
  box.append(el('strong','共有 '+total+' 人参加 · 本机各站台合计'),rows,buttons);
 }
 function send(action,value){
  const x=current();
  let requestId;
  try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
  load({topic,week:when,version:x.version,owner:account,server,action,requestId,confirmed:true,
   ...(action==='share'?{choice:value}:{})});
 }
 async function load(body){
  if(!here()||busy)return;
  busy=true;const n=++serial;
  panel().append(el('p',body?'正在核对选择…':'正在翻开伦敦奥运话题…','ttWaiting'));
  try{
   const data=await request('/api/tuitui/london'+(body?'/action':''),body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
   if(!here()||serial!==n)return;
   if(!check(data,body,profile()))throw Error('话题或收据不一致，请重读。');
   board=data.london;
   const moved=when!==null&&when<board.week-weekMs;
   if(when===null||moved)when=board.week;
   draw();
   notice.textContent=moved?'已换周，显示本周选择。':!body?'':data.replayed?'已核对原收据，显示最新选择。':
    body.action==='share'?'已分享选择。':'已撤回选择。';
  }catch(e){
   if(!here()||serial!==n)return;
   const actions=bar();
   if(body&&(!e.status||e.status>=500))actions.append(btn('核对原收据',()=>load(body),true));
   actions.append(btn('重读伦敦话题',()=>{when=null;load();}),btn('回到成绩卡',back));
   const error=el('div','','ldPage');error.append(el('p',e.message||'暂时没有读到结果。'),actions);
   panel().append(error);
  }finally{busy=false;}
 }
 return {open:()=>load(),close(){closed=true;serial++;forum?.close();forum=board=null;}};
}
root.BoxLondonTopics={create};
})(window);
