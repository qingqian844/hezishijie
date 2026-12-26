// 开学季 · 三期已找回公告的推推话题。日期均为北京时间。
(function(root){
'use strict';
const day=86400000,week=7*day,zone=8*3600000;
const topics={
 term:{label:'开学寄语',title:'新学期想对自己说……',month:8,date:23,limit:1,
  time:'8 月 23 至 29 日',prompt:'给新学期的自己留一句话吧。',
  awards:'参与得公主魔法棒 10 个。连续投稿至少五天的优秀作者中，五人另得炸弹 10 个。',
  rules:'每天可留一条。连续天数只算已通过的日期，有违规退稿就取消本期资格。名额不够时由本机评选。'},
 firstnet:{label:'第一次上网',title:'分享你的第一次上网',month:9,date:13,limit:3,
  time:'9 月 13 至 19 日',prompt:'还记得第一次上网时做了什么吗？',
  awards:'投稿最多的一位得可爱小红帽，其他参与者各得 500 盒币。',
  rules:'每天可留三条。只算已通过的不同投稿，数量相同时，先达到这个数量的作者入选。',hat:'可爱小红帽',ids:['10241'],coins:500},
 fun:{label:'校园趣事',title:'关于新学期的趣事',month:9,date:20,limit:1,
  time:'9 月 20 至 26 日',prompt:'新学期，身边发生了什么趣事？',
  awards:'内容最有趣的一位得薄荷帽，其他参与者各得 300 盒币。',
  rules:'每期可留一件趣事。自己的、别人的都可以，记得隐去真实姓名。多人投稿时由本机评选。',hat:'薄荷帽',ids:['10107','bohemao'],coins:300}
};
const props={princessWand:'公主魔法棒',partyBomb:'炸弹'};
const uint=n=>Number.isSafeInteger(n)&&n>=0,pos=n=>uint(n)&&n>0;
const uuid=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const exact=(a,b)=>!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>a[k]===b[k]);
const phrase=s=>typeof s==='string'&&s.trim()!==''&&Array.from(s).length<=80;
function date(t){
 const d=new Date(t+zone);
 return (d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';
}
const span=t=>date(t)+' — '+date(t+week-1);
const year=t=>new Date(t+zone).getUTCFullYear();
function period(k,t){
 const s=topics[k],start=y=>Date.UTC(y,s.month-1,s.date)-zone;
 const y=year(t),first=t<start(y)?start(y-1):start(y);
 return first+Math.min(51,Math.floor((t-first)/week))*week;
}
function expected(v){
 const win=v.winners.includes(v.number),s=topics[v.topic];
 if(v.topic==='term')return {kind:'term',wands:10,bombs:win?10:0};
 return win?{kind:'hat',id:s.ids[0]}:{kind:'coins',coins:s.coins};
}
function stamp(r,v){
 return r?.topic===v.topic&&r.period===v.period&&pos(r.server)&&uuid(r.requestId)&&
  uint(r.at)&&r.at>=v.period&&r.at<=v.now;
}
function paid(r,v){
 const prize=expected(v);
 if(!stamp(r,v)||r.action!=='claim'||r.at<v.finished||!exact(r.prize,prize))return false;
 if(prize.kind==='hat')return typeof r.kept==='boolean'&&r.changed===!r.kept;
 if(!r.changed)return false;
 if(prize.kind==='coins')return uint(r.before)&&r.after===r.before+prize.coins&&r.after<=1e9;
 const ids=prize.bombs?['princessWand','partyBomb']:['princessWand'];
 return Array.isArray(r.stacks)&&r.stacks.length===ids.length&&r.stacks.every((s,i)=>s?.id===ids[i]&&
  uint(s.before)&&s.after===s.before+10&&s.after<=1e6);
}
function valid(v,p,k){
 const q=v?.school,s=topics[k];
 if(!q||!s||k!==v.topic||v.account!==p?.account||v.server!==p.server||s.title!==q.title||q.limit!==s.limit||
   !Array.isArray(q.examples)||!q.examples.length||!q.examples.every(phrase)||!uint(v.now)||!uint(v.period)||
   period(k,v.now)!==v.current||v.period>v.current||period(k,v.period)!==v.period||v.end!==v.period+week||
   v.open!==(v.now<v.end)||!uint(v.rejected)||q.excluded!==(k==='term'&&v.rejected>0)||
   !uint(q.streak)||q.streak>7||(v.number!==null&&!pos(v.number)))return false;
 const sent=e=>e&&uint(e.submitted)&&e.submitted>=v.period&&e.submitted<v.end&&e.submitted<=v.now&&phrase(e.text);
 if(!Array.isArray(v.entries)||v.entries.length>(k==='fun'?1:s.limit*7)||
   v.entries.length&&!v.number||!v.entries.every(e=>sent(e)&&uuid(e.id)&&['pending','approved'].includes(e.state))||
   !pos(v.pages)||!pos(v.page)||v.page>v.pages||!Array.isArray(v.feed)||v.feed.length>4||
   !v.feed.every(e=>sent(e)&&pos(e.number)&&!e.id&&!e.account)||
   !Array.isArray(v.dates)||v.dates[0]?.period!==v.current||!v.dates.some(d=>d.period===v.period)||
   !v.dates.every((d,i)=>uint(d.period)&&period(k,d.period)===d.period&&(!i||v.dates[i-1].period>d.period)))return false;
 const winners=v.winners;
 if(!Array.isArray(winners)||!winners.every(pos)||new Set(winners).size!==winners.length)return false;
 if(v.finished===null)return !winners.length&&v.result===null&&
  (v.open?q.status==='open':['review','ready','jury','absent','empty'].includes(q.status));
 if(!uint(v.finished)||v.finished<v.end||v.finished>v.now||q.status!=='published'||
    (k==='term'?winners.length>5:winners.length!==1))return false;
 if(!v.result)return v.result===null&&!winners.includes(v.number);
 return !q.excluded&&!!v.number&&pos(v.result.total)&&v.result.total<=(k==='fun'?1:7*s.limit)&&
  exact(v.result.prize,expected(v))&&(v.result.claim===null||paid(v.result.claim,v));
}
const count=(p,id)=>p.inventory.items.reduce((n,row)=>n+(row[1]===id?(row[3]??1):0),0);
function received(data,b,p,before){
 const v=data?.autumn,r=data?.receipt;
 if(!valid(v,p,b.topic)||v.period!==(b.period??v.current))return false;
 if(['current','read'].includes(b.action))return !r&&!data.profile&&v.page===Math.min(v.pages,b.page??1);
 if(!before||before.period!==b.period||before.topic!==b.topic||before.number&&before.number!==v.number||
    !stamp(r,v)||r.requestId!==b.requestId||r.action!==b.action||r.server!==b.server||typeof data.replayed!=='boolean')return false;
 if(b.action==='claim'){
  const stored=v.result?.claim,next=data.profile;
  if(!stored||!before.result||before.result.claim||!exact(before.result.prize,r.prize)||!paid(r,v)||
    JSON.stringify(stored)!==JSON.stringify(r)||next?.account!==p.account||next.scene!==p.scene||next.server!==p.server||
    !uint(next.revision)||next.revision<p.revision||!uint(next.coins)||next.coins>1e9||
    !Array.isArray(next.inventory?.caps)||!Array.isArray(next.inventory?.items))return false;
  if(data.replayed)return true;
  if(r.prize.kind==='hat')return r.kept||next.inventory.caps.some(row=>String(row[0])===r.prize.id);
  if(r.prize.kind==='coins')return next.coins===r.after;
  return r.stacks.every(s=>count(next,s.id)===s.after);
 }
 if(data.profile||r.changed!==false)return false;
 if(b.action==='reveal')return before.school.status==='ready'&&v.finished===r.at&&!!v.result;
 if(b.action==='withdraw')return r.id===b.id&&!v.entries.some(e=>e.id===b.id);
 return b.action==='post'&&uuid(r.id)&&r.at<v.end&&(data.replayed||
  v.entries.some(e=>e.id===r.id&&e.submitted===r.at&&e.text===b.text.trim().normalize('NFC')));
}

function create({page,notice,profile,nonce,request,make,button,valid:active,back}){
 const {account,server,scene}=profile();
 const scope=root.document?.getElementById('ttScope'),initial=scope?.textContent;
 if(scope)scope.textContent='开学季 · 自写内容经本机审核后按编号展示';
 let v=null,seq=0,closed=false,busy=false,pending=null,tab='write',offset=0;
 const drafts=new Map();
 const here=()=>!closed&&active()&&profile()?.account===account&&profile()?.server===server&&profile()?.scene===scene;
 const el=(tag,s='',cls='')=>make(tag,cls,s);
 const note=(s,cls='')=>el('p',s,cls);
 function box(cls,...nodes){
  const d=el('div','',cls);d.append(...nodes);return d;
 }
 const bar=(...nodes)=>box('skBar',...nodes);
 function btn(label,fn,cls='',off=false){
  const n=seq,b=button(label,()=>{if(here()&&!busy&&!b.disabled&&seq===n)fn();},cls);
  b.disabled=off;return b;
 }
 const go=(label,fn,off)=>btn(label,fn,'primary',off);
 const key=()=>v.topic+'/'+v.period;
 const spec=()=>topics[v.topic];
 const approved=()=>v.entries.filter(e=>e.state==='approved');
 const today=()=>Math.floor((v.now-v.period)/day);
 const used=()=>v.entries.filter(e=>v.topic==='fun'||Math.floor((e.submitted-v.period)/day)===today()).length;
 function sheet(){
  seq++;notice.textContent='';
  const side=box('skSide',el('h3','开学季'),el('small','2012 · 推推话题'));
  for(const [k,s] of Object.entries(topics)){
   const b=btn('',()=>load({topic:k,action:'current'}),'skSwitch');
   b.setAttribute('aria-pressed',String(v.topic===k));b.setAttribute('aria-label',s.label);
   b.append(el('span','','skIcon sk'+k),el('b',s.label));side.append(b);
  }
  const more=v.dates.slice(1).some(d=>d.unclaimed);
  side.append(note(more?'往期有奖励待领取':v.number?'我的编号　'+v.number+' 号':'发出后取得本期编号'),
   bar(btn('返回话题',back),btn('刷新',()=>read(v.period,v.page))));
  const nav=bar();
  for(const [k,label]of [['write','写推推'],['mine','我的'],['wall','大家的'],['draw','领奖'],['past','往期']]){
   const b=btn(label,()=>show(k));b.setAttribute('aria-pressed',String(tab===k));nav.append(b);
  }
  const title=box('skHead',el('h3',v.school.title),btn('活动说明',explain));
  const area=box('skArea');
  page.replaceChildren(box('skLayout',side,box('skSheet',nav,title,
   el('b',year(v.period)+' 年 '+span(v.period)+(v.open?' · 第 '+(today()+1)+' 天':v.finished?' · 已公布':' · 已截稿'),'skWhen'),area)));
  return area;
 }
 function show(k=tab,i=0){
  tab=k;offset=i;
  const area=sheet();
  if(tab==='write')write(area);
  if(tab==='mine'||tab==='wall')list(area,tab==='mine');
  if(tab==='draw')draw(area);
  if(tab==='past')past(area);
 }
 function explain(){
  const s=spec(),area=sheet();
  area.append(note('原活动　2012 年 '+s.time+'。'+s.awards),
    note('本机重温　每年从原开题日按北京时间连开 52 期，每期七天。'+s.rules),
    note('只展示编号。原样使用本机短句可直接展示，自写先审核。截稿后没有待审或待评的内容就能公布。每期领一次，同款帽子只保留一顶。'),
    bar(go('知道了',()=>show(tab,offset))));
 }
 function confirm(title,items,label,fn){
  const area=sheet();
  area.append(el('b',title,'skHeading'),...items,bar(btn('再想想',()=>show(tab,offset)),go(label,fn)));
 }
 function pages(i,n,turn){
  return bar(btn('上一页',()=>turn(i-1),'',i<=0),el('b',(i+1)+' / '+n),btn('下一页',()=>turn(i+1),'',i+1>=n));
 }
 function past(area){
  const all=v.dates;
  const dates=box('skRows');
  for(const d of all.slice(offset*4,offset*4+4)){
   const label=year(d.period)+' 年 '+span(d.period);
   const state=d.unclaimed?'待领取':d.finished?'已公布':d.period===v.current?'本期':'查进度';
   dates.append(btn(label+'　'+state,()=>read(d.period,1,d.period===v.current?'write':'draw'),'skDate'));
  }
  area.append(dates);
  if(all.length===1)area.append(note('参加过的轮次和最近三期公告会出现在这里。'));
  if(all.length>4)area.append(pages(offset,Math.ceil(all.length/4),i=>show('past',i)));
 }
 function list(area,own){
  const entries=own?v.entries:v.feed,rows=box('skRows');
  if(own){
   const total=approved().length;
   area.append(note('已通过 '+total+' 条　待审核 '+(entries.length-total)+' 条'+(v.rejected?'　已退回 '+v.rejected+' 条':'')+
    (v.topic==='term'?'　最长连续 '+v.school.streak+' 天':''),'skProgress'));
  }
  if(!entries.length)area.append(note(own?'这一期还没有留下推推。':'这里会显示审核通过的推推。'));
  for(const e of own?entries.slice(offset*3,offset*3+3):entries){
   const row=box('skLine',el('b',own?(e.state==='approved'?'已展示':'待审核'):e.number+' 号'),
    box('skStory',el('small',date(e.submitted)),note(e.text)));
   if(own)row.append(btn('撤回',()=>confirm('要撤回这条推推吗？',[note(e.text,'skQuote'),note(v.finished?
     '撤回将清除文字，已公布的结果保留。':'撤回将清除文字，这条不再参与评奖。')],'确认撤回',()=>send('withdraw',{id:e.id}))));
   rows.append(row);
  }
  if(entries.length)area.append(rows);
  if(own&&entries.length>3)area.append(pages(offset,Math.ceil(entries.length/3),i=>show('mine',i)));
  if(!own&&v.pages>1)area.append(pages(v.page-1,v.pages,i=>read(v.period,i+1)));
 }

 function write(area){
  const s=spec();
  area.append(note(s.awards,'skAward'));
  if(!v.open||v.school.excluded){
   area.append(note(v.school.excluded?'这期有违规退稿，已取消本期资格。':'本期已经截稿，去看看结果吧。'),
    bar(go('查看结果',()=>show('draw')),btn('回到本期',()=>current(v.topic))));return;
  }
  if(used()>=s.limit){
   area.append(note(v.topic==='term'?'今天已留过寄语。审核通过的寄语最长连续 '+v.school.streak+' 天。':
    v.topic==='fun'?'本期已经分享过一件趣事。':'今天已留满三条。'),
    note('要修改可以先到「我的」撤回。'),bar(go('查看我的推推',()=>show('mine')),btn('去看大家的',()=>show('wall'))));return;
  }
  const input=el('textarea','','skInput'),keyNow=key();
  input.rows=2;input.maxLength=160;input.setAttribute('aria-label',s.prompt);input.placeholder='写一句自己的话，或点「换一句」试试。';
  input.value=drafts.get(keyNow)||'';
  const examples=v.school.examples.filter(t=>!v.entries.some(e=>e.text===t));
  const hint=note('','skHint'),meter=el('b');
  const preview=go('预览推推',()=>{
   const text=input.value.trim().normalize('NFC');
   if(!phrase(text)||/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(text)||!/\p{L}/u.test(text)){
    hint.textContent='请写一行 1 至 80 字的寄语或故事。';input.focus();return;
   }
   if(v.entries.some(e=>e.text===text)){hint.textContent='这条推推已经写过了。';input.focus();return;}
   drafts.set(keyNow,text);
   confirm('确认按本期编号展示？',[note(text,'skQuote'),note(v.school.examples.includes(text)?
    '使用本机原创短句，发出后会直接展示。':'自写内容先交本机审核。请去掉真实姓名、地址和联系方式。')],
    '确认发出',()=>send('post',{text,publish:true}));
  });
  function change(){
   drafts.set(keyNow,input.value);
   const text=input.value.trim(),n=Array.from(text).length;
   meter.textContent=n+' / 80';preview.disabled=!n||n>80;
   hint.textContent=n>80?'最多写 80 个字。':v.school.examples.includes(text)?
     '本机原创短句，可直接展示。修改后须审核。':'自写须审核。请勿填写姓名和联系方式。';
  }
  input.oninput=change;change();
  const next=btn('换一句',()=>{
   const i=(examples.indexOf(input.value)+1)%examples.length;
   input.value=examples[i];change();
  },'',!examples.length);
  area.append(box('skPrompt',el('b',s.prompt),meter),input,hint,bar(next,btn('自己写',()=>{input.value='';change();input.focus();}),preview));
 }
 function locationButton(label,id){
  return go(label,()=>root.parent.postMessage({type:'box-world:journey-go',rule:'schoolTopic',
   target:{account,server,scene},destination:String(id)},root.location.origin));
 }
 function draw(area){
  const s=spec(),q=v.school;
  if(!v.finished){
   const msg={
    open:'截稿后再来这里查看结果。',review:'本期还有推推待审核。',ready:'本期投稿已审完，可以公布结果了。',
    jury:'本期正等待本机评选。',absent:q.excluded?'本期有违规退稿，不能领奖。':'你在本期没有有效投稿。',empty:'本期没有符合要求的投稿。'
   };
   area.append(note(s.awards,'skAward'),note(msg[q.status],'skHeading'));
   const actions=bar(btn('查看我的推推',()=>show('mine')));
   if(q.status==='ready')actions.append(go('公布结果',()=>confirm('确认公布本期结果？',
    [note('按已经通过审核的投稿为所有参与者结算，公布后无法重新评选。')],'确认公布',()=>send('reveal'))));
   else if(!v.open)actions.append(btn('查看往期',()=>show('past')));
   if(v.dates.some(d=>d.unclaimed))area.append(go('领取往期奖励',()=>show('past')));
   area.append(actions);return;
  }
  const list=v.winners.map(n=>n+' 号').join('、');
  area.append(el('b',v.topic==='term'?(list?'连续五天入选　'+list:'本期没有连续五天入选的作者'):
   (v.topic==='fun'?'最有趣的推推　':'投稿最多　')+list,'skHeading'));
  if(!v.result){area.append(note('本期没有你的奖励。'),bar(btn('查看往期',()=>show('past'))));return;}
  const {total,prize,claim}=v.result;
  const label=prize.kind==='coins'?prize.coins+' 盒币':prize.kind==='hat'?s.hat+'一顶':
    '公主魔法棒 10 个'+(prize.bombs?'、炸弹 10 个':'');
  area.append(note('结算时通过 '+total+' 条　'+(claim?'已领取':'可领取'),'skProgress'),note(label,'skAward'));
  if(!claim){
   area.append(bar(go('领取奖励',()=>confirm('确认领取本期奖励？',[note(label,'skQuote'),note(prize.kind==='hat'?
    '背包或寄售中已有同款时保留原帽，不重复发放。':'每人每期只能领一次。')],'确认领取',()=>send('claim')))));return;
  }
  const actions=bar();
  const p=profile();
  if(prize.kind==='hat'){
   const id=p.inventory?.caps?.find(row=>s.ids.includes(String(row[0])))?.[0];
   if(claim.kept)area.append(note('原有的'+s.hat+'已保留。'));
   if(id!==undefined)actions.append(locationButton('去背包看'+s.hat,id));
  }else if(prize.kind==='coins')area.append(note('领取前 '+claim.before+'　领取后 '+claim.after+' 盒币'));
  else{
   area.append(note(claim.stacks.map(r=>props[r.id]+' '+r.before+' → '+r.after).join('　')));
   for(const r of claim.stacks)if(count(p,r.id)>0)actions.append(locationButton('查看'+props[r.id],r.id));
  }
  actions.append(btn('查看往期',()=>show('past')));area.append(actions);
 }

 function current(topic='term'){return load({topic,action:'current'});}
 function read(period,page=1,k=tab){return load({topic:v.topic,action:'read',period,page},k);}
 function send(action,fields={}){
  if(!here()||busy||!v)return;
  let requestId;
  try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
  pending={topic:v.topic,period:v.period,action,owner:account,server,requestId,confirmed:true,...fields};
  return load(pending);
 }
 async function load(body,k){
  if(!here()||busy)return;
  const editing=!!body.requestId,n=++seq;
  busy=true;notice.textContent='';page.replaceChildren(note(editing?'正在核对推推…':'正在翻开开学季…','ttWaiting'));
  try{
   const data=await request('/api/tuitui/autumn/action',{method:'POST',body,adoptProfile:false});
   if(!here()||seq!==n)return;
   if(!received(data,body,profile(),v))throw Error('未能核对开学季记录，请重新查看。');
   if(body.action==='claim')root.BoxAPI.adopt(data.profile);
   if(!here()||seq!==n)return;
   busy=false;pending=null;v=data.autumn;
   if(body.action==='post')drafts.delete(key());
   show(k??(['post','withdraw'].includes(body.action)?'mine':v.open?'write':'draw'));
   if(editing)notice.textContent=data.replayed?'已核对原收据，显示最新进度。':{
    post:'推推已交出。',withdraw:'已撤回并清除文字。',reveal:'本期结果已公布。',claim:'已确认本期奖励。'
   }[body.action];
  }catch(e){
   if(!here()||n!==seq)return;
   busy=false;
   if(!editing||e.status&&e.status<500)pending=null;
   const actions=bar(btn('返回话题',back));
   if(pending)actions.append(go('核对收据',()=>load(pending)));
   if(v&&v.topic===body.topic&&body.period)actions.append(btn('重读这一期',()=>{pending=null;read(body.period,1,k??tab);}));
   actions.append(btn('回到本期',()=>{pending=null;current(body.topic);}));
   page.replaceChildren(box('skError',note(pending?'还没收到确认，请核对原收据。':e.message||'暂时没有打开话题。','ttError'),actions));
  }
 }
 return {open:()=>current(),close(){
  closed=true;seq++;pending=v=null;drafts.clear();
  if(scope)scope.textContent=initial;
 }};
}
root.BoxSchoolTopics=Object.freeze({create});
})(window);
