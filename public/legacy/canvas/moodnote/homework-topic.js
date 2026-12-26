// 推推 41166。公开作品只展示本期的作业簿编号。
(function(root){
'use strict';
const day=86400000,week=7*day,zone=8*3600000;
const uint=x=>Number.isSafeInteger(x)&&x>=0,positive=x=>uint(x)&&x>0;
const instant=x=>uint(x)&&x<8e15,period=x=>instant(x)&&(x+zone)%day===0;
const id=x=>typeof x==='string'&&/^(?:[a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/i.test(x);
const ticket=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const text=s=>typeof s==='string'&&!!s.trim()&&[...s].length<=48&&!/[\p{Cc}\p{Cf}<>]/u.test(s);
const topics=['task','late'],states={approved:'已发表',pending:'待审核',rejected:'未通过'};
const pad=t=>new Date(t+zone).toISOString(),md=t=>pad(t).slice(5,10).replace('-','月')+'日';
const span=t=>md(t)+'至'+md(t+6*day);
const stamp=t=>pad(t).slice(0,16).replace('T',' ');
function prize(r,start){
 return r?.topic===41166&&r.period===start&&r.action==='claim'&&positive(r.server)&&
  ticket(r.ticket)&&id(r.requestId)&&instant(r.at)&&r.at>=start+week&&positive(r.number)&&
  uint(r.count)&&r.count>=2&&r.count<=30&&r.days===3&&
  (r.previousEnd===null||instant(r.previousEnd))&&r.from===Math.max(r.at,r.previousEnd??0)&&
  instant(r.expiresAt)&&r.expiresAt===r.from+3*day;
}
function form(v,p){
 if(!v||!p||v.account!==p.account||v.server!==p.server||v.topic!==41166||!ticket(v.ticket)||
   !instant(v.now)||!period(v.current)||!period(v.period)||v.period>v.current||v.current>v.now||
   !period(v.previous)||v.previous>=v.current||v.end!==v.period+week||
   v.open!==(v.period===v.current&&v.now<v.end)||v.limit!==30||!uint(v.remaining)||v.remaining>30||
   !['ready','waiting','blocked','won','finished'].every(k=>typeof v[k]==='boolean')||
   !['tasks','replies','pending','best'].every(k=>uint(v[k])&&v[k]<=30)||
   v.number!==null&&!positive(v.number)||v.rank!==null&&!positive(v.rank)||
   v.finished!==(!v.open&&!v.waiting)||v.won!==(v.finished&&v.rank===1)||
   v.ready!==(v.won&&!v.receipt)||v.previousEnd!==null&&!instant(v.previousEnd)||
   v.receipt!==null&&(!v.won||!prize(v.receipt,v.period)||v.receipt.number!==v.number||v.receipt.count!==v.best||
      v.receipt.expiresAt>v.previousEnd||v.receipt.at>v.now)||
   !topics.every(k=>text(v.prompts?.[k])&&Array.isArray(v.examples?.[k])&&
     v.examples[k].length===6&&v.examples[k].every(text)))return false;
 if(!['leaders','winners','periods','entries','feed'].every(k=>Array.isArray(v[k]))||
   !positive(v.page)||!positive(v.pages)||v.page>v.pages||v.feed.length>4||v.entries.length>v.limit||
   v.won&&(v.blocked||!v.tasks||!v.replies||v.best!==v.tasks+v.replies||!v.winners.includes(v.number))||
   v.entries.length>v.limit-v.remaining||v.tasks+v.replies+v.pending>v.limit-v.remaining||
   v.pending!==v.entries.filter(r=>r?.state==='pending').length||
   v.blocked!==v.entries.some(r=>r?.state==='rejected')||
   !v.finished&&v.winners.length>0||v.finished&&!!v.best!==!!v.winners.length||
   !!v.leaders.length!==!!v.best||v.best&&v.best!==v.leaders[0]?.count||
   v.leaders.length>5||!v.leaders.every(b=>positive(b?.number)&&positive(b?.count)&&b.count<=v.best)||
   !v.periods.every(d=>period(d?.period)&&d.period<v.current&&[0,1].includes(d.paid))||
   !v.winners.every(positive))return false;
 const line=r=>r&&topics.includes(r.prompt)&&instant(r.submitted)&&r.submitted>=v.period&&r.submitted<v.end;
 return v.entries.every(r=>line(r)&&id(r.id)&&Object.hasOwn(states,r.state)&&(r.state==='rejected'?r.text===null:text(r.text)))&&
   v.feed.every(r=>line(r)&&positive(r.number)&&text(r.text));
}
function received(data,b,p){
 const v=data?.homework;
 if(!form(v,p))return false;
 if(!b)return v.period===v.current&&!data.receipt;
 if(v.period!==b.period)return false;
 if(b.action==='read')return !data.receipt&&v.page===Math.min(v.pages,b.page);
 const r=data.receipt;
 if(typeof data.replayed!=='boolean'||r?.topic!==41166||!instant(r.at)||r.at>v.now||r.at<v.period||
   !['server','action','requestId','ticket','period'].every(k=>r[k]===b[k]))return false;
 if(b.action==='post'){
  const saved=v.entries.find(s=>s.id===r.id);
  return r.at<v.end&&id(r.id)&&b.prompt===r.prompt&&r.automatic===v.examples[r.prompt].includes(b.text)&&
   (data.replayed||saved?.prompt===r.prompt&&saved.text===b.text&&saved.state===(r.automatic?'approved':'pending'));
 }
 if(b.action==='withdraw')return r.id===b.id&&!v.entries.some(e=>e.id===r.id);
 return prize(r,b.period)&&v.receipt&&Object.keys(r).every(k=>r[k]===v.receipt[k]);
}

function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,server}=profile();
 const scope=root.document?.getElementById('ttScope'),original=scope?.textContent;
 if(scope)scope.textContent='本机话题 · 确认后按作业簿编号展示';
 let v=null,seq=0,busy=false,pending=null,closed=false,tab='write',prompt='task',order=0,offset=0;
 const drafts={task:'',late:''};
 const here=()=>!closed&&valid()&&profile()?.account===account&&profile()?.server===server;
 const el=(tag,s='',cls='')=>make(tag,cls,s);
 const note=(s,cls='')=>el('p',s,cls);
 function row(cls,...nodes){
  const d=el('div','',cls);d.append(...nodes);return d;
 }
 function btn(label,run,cls='',off=false){
  const n=seq,b=button(label,()=>{if(here()&&!busy&&!b.disabled&&n===seq)run();},cls);
  b.disabled=off;return b;
 }
 const next=(q,fn,off)=>btn(q,fn,'primary',off);
 function pick(label,on,run){
  const b=btn(label,run);b.setAttribute('aria-pressed',String(on));return b;
 }
 const bar=(...nodes)=>row('hwBar',...nodes);
 const mine=()=>v.number?'我的 '+v.number+' 号作业簿':'还没有交作业';
 function shell(){
  seq++;notice.textContent='';
  const side=row('hwSide',el('h3','我来给老师布置作业'),el('strong',span(v.period)),
   note(mine(),'hwNumber'),note('布置作业　'+v.tasks+' 条'),note('没做完　　'+v.replies+' 条'),
   note(v.blocked?'本期资格已取消':v.receipt?'已领三天体验':v.ready?'上榜啦，可以领奖':v.pending?'有 '+v.pending+' 条待审核':
    v.open?v.periods.some(q=>q.period===v.previous&&!q.paid)?'点「往期」查上期榜':'有效篇数最多可获奖':v.waiting?'评审中':'本期评选结束','hwMark'));
  const actions=bar(btn('返回话题',back),btn('刷新',()=>read(v.period,v.page)));
  side.append(actions);
  const nav=bar();
  for(const [key,title]of [['write','写推推'],['mine','我的'],['wall','大家的'],['rank','评选榜'],['past','往期']])
   nav.append(pick(title,tab===key,()=>show(key)));
  const area=row('hwArea');
  page.replaceChildren(row('hwLayout',side,row('hwSheet',nav,area)));
  return area;
 }
 function show(key=tab,position=0){
  tab=key;offset=position;
  if(tab==='write')write();
  else if(tab==='mine'||tab==='wall')books();
  else if(tab==='rank')ranking();
  else past();
 }
 function explain(){
  const area=shell();
  area.append(el('h3','作业换你来出'),
   note('原活动在 2012 年 7 月 19 日至 25 日举行。发推推给老师布置作业，也来说说老师没做完时你会怎么办。'),
   note('本机每年从 7 月 19 日起按七天重温。两题各有至少一条有效推推才参评，篇数最多的作业簿获三天密使体验，并列同奖。'),
   note('每期最多提交 30 次，重复文字不能再发。乱码、辱骂等违规退稿会取消资格。自写内容通过本机审核后才算有效。','hwTip'),
   bar(next('知道了',()=>show())));
 }
 function confirm(title,detail,info,yes,fn){
  const area=shell();
  area.append(el('h3',title),note(detail,'hwPaper'),note(info,'hwTip'),
    bar(btn('再想想',()=>show(tab,offset)),next(yes,fn)));
 }
 function write(){
  const area=shell();
  if(!v.open||v.blocked||!v.remaining){
   area.append(el('h3',v.blocked?'本期资格已取消':!v.open?'本期已结束':'本期已提交 30 次'),
    note('可以翻看作业簿和评选结果。'),bar(next('去看评选榜',()=>show('rank')),
      ...(v.period===v.current?[]:[btn('回到本期',()=>load())])));
   return;
  }
  const choose=bar(...topics.map(k=>pick(k==='task'?'布置作业':'没做完怎么办',k===prompt,()=>{
   prompt=k;order=0;write();
  })),btn('活动说明',explain));
  const field=el('textarea','','hwInput');
  field.rows=2;field.maxLength=96;field.value=drafts[prompt];
  field.setAttribute('aria-label','我的作业推推');
  field.placeholder='可以改写示例，也可以自己写 1 至 48 字。不要写联系方式。';
  const go=next('预览推推',()=>{
   const message=drafts[prompt].trim().normalize('NFC');
   if(!text(message)){notice.textContent='请用一行写 1 至 48 个字。';return;}
   const auto=v.examples[prompt].includes(message);
   confirm(v.prompts[prompt],message,auto?'确认后立即按本期编号展示，请勿重复投稿。':
     '自写文字先由本机审核，审核通过后按编号展示。请勿发乱码或辱骂他人。','确认发出',
     ()=>send('post',{prompt,text:message,publish:true}));
  },!field.value.trim());
  const kind=prompt;
  const update=()=>{drafts[kind]=field.value;go.disabled=!field.value.trim();};
  field.oninput=update;
  const samples=row('hwSamples');
  for(const s of v.examples[prompt].slice(order,order+2))
   samples.append(btn(s,()=>{field.value=s;update();field.focus();}));
  area.append(choose,el('h3',v.prompts[prompt]),samples,field,
   bar(btn('换两句',()=>{order=(order+2)%6;write();}),note('还可投稿 '+v.remaining+' 次','hwTip'),go));
 }

 function paging(index,pages,turn){
  if(pages<=1)return null;
  return bar(btn('上一页',()=>turn(index-1),'',index===1),
    note(index+' / '+pages,'hwTip'),btn('下一页',()=>turn(index+1),'',index>=pages));
 }
 function books(){
  const own=tab==='mine',rows=own?v.entries:v.feed;
  const area=shell();
  const index=own?Math.min(Math.floor(offset/3)+1,Math.max(1,Math.ceil(rows.length/3))):v.page;
  const pages=own?Math.ceil(rows.length/3):v.pages;
  const list=row('hwPosts');
  for(const r of own?rows.slice((index-1)*3,index*3):rows){
   const tag=r.prompt==='task'?'布置作业':'没做完';
   const label=own?states[r.state]+' · '+tag+' · '+stamp(r.submitted).slice(5):
     r.number+' 号 · '+tag;
   const line=row('hwEntry',row('hwWords',el('strong',label),note(r.text??'文字已移除。')));
   if(own&&r.state!=='rejected'){
    const hide=!v.open&&r.state==='approved';
    line.append(btn(hide?'收起':'撤回',()=>confirm(hide?'从公开页收起这条推推？':'撤回这条推推？',
     r.text,hide?'已结束的评选保留有效篇数。收起后不再显示文字。':
      '撤回后文字和篇数都会移除，投稿次数不退还，不能再提交原句。',hide?'确认收起':'确认撤回',
     ()=>send('withdraw',{id:r.id}))));
   }
   list.append(line);
  }
  if(!rows.length){
   list.append(el('h3',own?'还没有留下推推':'等大家来交作业吧'),
    note(own?'写好两道题，就能参加本机评选。':'这里只展示其他作业簿已通过的推推。'));
   if(v.open&&!v.blocked&&v.remaining)list.append(bar(next('我也来写',()=>show('write'))));
  }
  area.append(list);
  const turn=paging(index,pages,i=>own?show(tab,(i-1)*3):read(v.period,i,'wall'));
  if(turn)area.append(turn);
 }

 function ranking(){
  const area=shell();
  const published=v.finished,top=published?v.winners:[];
  area.append(el('h3',v.open?'作业簿 · 暂时排名':v.waiting?'还有推推等候审核':'本期获奖公告'));
  if(v.leaders.length){
   const list=row('hwScores');
   for(const {number,count}of v.leaders){
    const win=published&&count===v.best;
    list.append(row('hwScore'+(win?' hwGold':''),note(number+' 号'),el('strong',count+' 篇'),
     note(number===v.number?'我的':win?'优胜':'作业簿','hwSmall')));
   }
   area.append(list);
  }
  area.append(note(!v.best?'两道题都要有有效推推才能参评，目前还没有符合条件的作业簿。':
   published?'获奖作业簿共 '+top.length+' 本，每本有效推推 '+v.best+' 篇。'+
    (v.won?'你也在里面！':v.rank?'我的排名第 '+v.rank+'。':''):
   (v.rank?'我的排名第 '+v.rank+'。':'')+'两题都要答，篇数最多可获三天密使体验。并列同奖。','hwTip'));
  if(v.receipt){
   area.append(note('已领三天密使体验，'+stamp(v.receipt.from)+' 至 '+stamp(v.receipt.expiresAt)+'。','hwPaper'));
  }else if(v.ready){
   area.append(bar(next('领取三天密使体验',()=>{
    const begin=Math.max(v.previousEnd??0,v.now);
    confirm('核对密使体验',mine()+'，共 '+v.best+' 篇有效推推。',begin>v.now?
     '现有体验至 '+stamp(begin)+'，新奖励会接在后面延长 72 小时。':'确认后立即开始，持续 72 小时。','确认领取',()=>send('claim'));
   })));
  }else if(!published)area.append(bar(btn('查看我的推推',()=>show('mine')),btn('活动说明',explain)));
  if(top.length>5)area.append(bar(btn('查看全部获奖簿',()=>winners(1))));
 }
 function winners(index){
  const area=shell();
  area.append(el('h3','全部获奖作业簿'),note(v.winners.slice((index-1)*20,index*20).map(n=>n+' 号').join('、'),'hwPaper'));
  const turn=paging(index,Math.ceil(v.winners.length/20),winners);
  if(turn)area.append(turn);
  area.append(bar(btn('返回公告',ranking)));
 }
 function past(){
  const area=shell();
  area.append(bar(next('回到本期',()=>load()),btn('上期公告',()=>read(v.previous,1,'rank'))));
  if(!v.periods.length){
   area.append(note('还没有参加过往期评选。上期公告对所有人开放。','hwTip'));return;
  }
  const list=row('hwPast');
  for(const d of v.periods.slice(offset,offset+4)){
   const label=pad(d.period).slice(0,4)+' 年 '+span(d.period)+'　'+(d.paid?'已领奖':'查榜单');
   list.append(btn(label,()=>read(d.period,1,'rank')));
  }
  area.append(list);
  const turn=paging(1+offset/4,Math.ceil(v.periods.length/4),p=>show('past',(p-1)*4));
  if(turn)area.append(turn);
 }

 function read(period,page=1,key=tab){
  return load({action:'read',period,page},key);
 }
 function send(action,fields={}){
  if(!here()||busy||!v)return;
  let requestId;
  try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
  pending={action,requestId,owner:account,server,period:v.period,ticket:v.ticket,confirmed:true,...fields};
  return load(pending);
 }
 async function load(body,key){
  if(!here()||busy)return;
  busy=true;
  const n=++seq,editing=body&&body.action!=='read';
  notice.textContent='';
  page.replaceChildren(note(editing?'正在核对作业簿…':'正在翻开作业簿…','ttWaiting'));
  try{
   const data=await request('/api/tuitui/homework'+(body?'/action':''),
    {adoptProfile:false,...(body?{method:'POST',body}:{})});
   if(!here()||n!==seq)return;
   if(!received(data,body,profile()))throw Error('作业簿没有核对上，请重新查看。');
   busy=false;v=data.homework;pending=null;
   if(body?.action==='post')drafts[body.prompt]='';
   if(!body)order=0;
   show(key??(body?.action==='claim'||!body&&!v.open?'rank':editing?'mine':'write'));
   if(editing)notice.textContent=data.replayed?'已核对原收据，显示最新记录。':
    body.action==='post'?data.receipt.automatic?'推推已发表。':'已交给本机审核。':
    body.action==='claim'?'三天密使体验已入账。':'文字已移除。';
  }catch(e){
   if(!here()||n!==seq)return;
   busy=false;
   if(!editing||e.status&&e.status<500)pending=null;
   const actions=bar(btn('返回话题',back));
   if(pending)actions.append(next('核对收据',()=>load(pending)));
   if(body&&v)actions.append(btn('重读这一期',()=>{pending=null;read(body.period,1,tab);}));
   actions.append(btn('回到本期',()=>{pending=null;load();}));
   page.replaceChildren(row('hwSheet',note(pending?'还没收到确认，请核对原收据。':e.message||'作业簿暂时没有打开。','ttError'),actions));
  }
 }
 return {open:()=>load(),close(){
  closed=true;seq++;pending=v=null;drafts.task=drafts.late='';
  if(scope)scope.textContent=original;
 }};
}
root.BoxHomeworkTopic={create};
})(window);
