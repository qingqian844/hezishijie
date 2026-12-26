// 2012 教师节 · 神秘的麻辣教师是谁？
(function(root){
'use strict';
const day=86400000,week=day*7,zone=28800000;
const people={
 mayor:['巴拉布市长','mayor-classic'],rabbit:['抱抱兔','baobaotu'],
 bird:['啾啾','jiujiu'],yambean:['地瓜','yambean-classic']
};
const choice=k=>typeof k==='string'&&Object.hasOwn(people,k);
const uint=n=>Number.isSafeInteger(n)&&n>=0,pos=n=>uint(n)&&n>0;
const token=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const id=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
const validDay=n=>pos(n)&&n<=7;
const sep=y=>Date.UTC(y,8,6)-zone;
const aliases=['10108','caomei'];
function period(t){
 const y=new Date(t+zone).getUTCFullYear(),first=t<sep(y)?sep(y-1):sep(y);
 return first+Math.min(51,Math.floor((t-first)/week))*week;
}
function date(t){
 const d=new Date(t+zone);
 return (d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';
}
const span=t=>date(t)+' — '+date(t+week-1);
function receipt(r,v){
 return r?.topic===45122&&r.period===v.period&&r.number===v.number&&pos(r.server)&&id(r.requestId)&&
  token(r.ticket)&&uint(r.at)&&r.at<=v.now;
}
function claim(r,v){
 if(!v.reward||!receipt(r,v)||r.action!=='claim'||r.at<v.end||r.reward!==v.reward||
    !uint(r.revision)||r.kept!==v.kept)return false;
 return r.reward==='10108'?r.before===undefined&&r.after===undefined:
  !r.kept&&uint(r.before)&&r.after===r.before+300&&r.after<=1e9;
}
function valid(v,p){
 if(!v||v.topic!==45122||v.account!==p.account||v.server!==p.server||!pos(v.server)||!token(v.ticket)||
  !uint(v.now)||!uint(v.period)||v.period!==period(v.period)||v.end!==v.period+week||
  v.current!==period(v.now)||v.period>v.current||v.previous!==period(v.current-1)||
  v.open!==(v.now<v.end)||v.today!==(v.open?Math.floor((v.now-v.period)/day)+1:null)||
  Object.keys(people).some(k=>v.choices?.[k]!==people[k][0]))return false;
 if(!Array.isArray(v.guesses)||v.guesses.length>7||(v.guesses.length?!pos(v.number):v.number!==null)||
  !v.guesses.every((g,i)=>validDay(g.day)&&g.day<=(v.today??7)&&(!i||g.day>v.guesses[i-1].day)&&
    choice(g.choice)&&pos(g.version)&&g.visible===g.version%2))return false;
 if(v.open?v.answer!==null||v.winners!==null:v.answer!=='bird'||!Array.isArray(v.winners)||
    v.winners.length!==7||v.guesses.some(g=>g.choice===v.answer&&!v.winners[g.day-1])||
    !v.winners.every((n,i)=>n===null||pos(n)&&(n!==v.number||
     v.guesses.some(g=>g.day===i+1&&g.choice===v.answer))))return false;
 const reward=!v.number||v.open?null:v.winners.includes(v.number)?'10108':'coins';
 if(v.reward!==reward||typeof v.kept!=='boolean'||v.kept&&reward!=='10108'||
   (reward==='coins'?!uint(v.balance)||v.balance>1e9:v.balance!==null)||
   v.receipt!==null&&!claim(v.receipt,v)||v.ready!==(!!reward&&!v.receipt))return false;
 return Array.isArray(v.periods)&&v.periods.every((q,i)=>uint(q.period)&&q.period===period(q.period)&&
  q.period<(i?v.periods[i-1].period:v.current)&&[0,1].includes(q.paid))&&
  pos(v.page)&&pos(v.pages)&&v.page<=v.pages&&Array.isArray(v.feed)&&v.feed.length<=4&&
  v.feed.every(g=>pos(g.number)&&g.number!==v.number&&choice(g.choice)&&validDay(g.day)&&g.day<=(v.today??7));
}
function received(data,b,p,before){
 const v=data?.teacher,r=data?.receipt;
 if(!valid(v,p)||v.period!==(b?b.period:v.current))return false;
 if(!b||b.action==='read')return !r&&!data.profile&&v.page===Math.min(v.pages,b?.page??1);
 if(!receipt(r,v)||r.requestId!==b.requestId||r.ticket!==b.ticket||r.server!==b.server||
  r.action!==b.action||typeof data.replayed!=='boolean'||!before||before.ticket!==b.ticket||
    before.number&&v.number!==before.number)return false;
 if(b.action==='claim'){
  const next=data.profile,q=v.receipt;
  if(!before.ready||before.reward!==v.reward||!claim(r,v)||!q||
      !['requestId','ticket','at','server','revision','kept','before','after'].every(k=>r[k]===q[k])||
      next?.account!==p.account||next.server!==p.server||next.scene!==p.scene||
      !uint(next.revision)||next.revision<r.revision||next.revision<p.revision||!data.replayed&&next.revision!==r.revision||
      !uint(next.coins)||next.coins>1e9||!Array.isArray(next.inventory?.caps))return false;
  return r.reward==='coins'?r.before===before.balance&&next.coins===v.balance&&(data.replayed||next.coins===r.after):
    r.kept===before.kept&&(data.replayed||r.kept||next.inventory.caps.some(row=>String(row[0])==='10108'));
 }
 const row=v.guesses.find(g=>g.day===b.day),prior=before.guesses.find(g=>g.day===b.day);
 if(!row||data.profile||r.day!==b.day||r.choice!==row.choice||r.visible!==(b.action!=='hide')||
    !pos(r.version)||r.version>row.version||(!data.replayed&&r.version!==row.version))return false;
 return b.action==='guess'?!prior&&r.version===1&&r.choice===b.choice&&
  r.at>=v.period+(r.day-1)*day&&r.at<v.period+r.day*day:
  prior?.choice===r.choice&&r.version===prior.version+1&&prior.visible!==+r.visible;
}

function create({page,notice,profile,nonce,request,make,button,valid:active,back}){
 const {account,server,scene}=profile();
 const scope=root.document?.getElementById('ttScope'),initial=scope?.textContent;
 if(scope)scope.textContent='本机重温 · 猜测用本期编号展示';
 let v=null,seq=0,closed=false,busy=false,pending=null,tab='guess',chosen=null,offset=0;
 const here=()=>!closed&&active()&&profile()?.account===account&&profile()?.server===server&&profile()?.scene===scene;
 const el=(tag,s='',cls='')=>make(tag,cls,s);
 const note=(s,cls='')=>el('p',s,cls);
 function box(cls,...nodes){
  const d=el('div','',cls);d.append(...nodes);return d;
 }
 const bar=(...nodes)=>box('tcBar',...nodes);
 function btn(label,fn,cls='',off=false){
  const n=seq,b=button(label,()=>{if(here()&&!busy&&!b.disabled&&seq===n)fn();},cls);
  b.disabled=off;return b;
 }
 const go=(label,fn,off)=>btn(label,fn,'primary',off);
 function pic(k){
  const img=el('img');img.alt='';
  img.src=k==='cap'?'../mall/assets/wear/custom/caomei/i.png':'../../world-atlas/assets/characters/'+people[k][1]+'.png';
  return img;
 }
 const name=k=>people[k][0];
 const words=k=>'我猜是'+name(k)+'来开麻辣课堂！';
 const when=d=>date(v.period+(d-1)*day);
 const mine=()=>v.guesses.find(g=>g.day===v.today);
 function sheet(){
  seq++;notice.textContent='';
  const side=box('tcSide',el('small','教师节 · 麻辣课堂'),pic('cap'),el('h3','神秘的麻辣教师是谁？'),
    el('b',span(v.period)),note(v.number?'我的 '+v.number+' 号猜题卡':'等待第一条猜测','tcNumber'));
  const marks=box('tcMarks');
  for(let i=1;i<=7;i++){
   const done=v.guesses.some(g=>g.day===i);
   const mark=el('span',done?'✓':String(i),done?'tcYes':v.today===i?'tcNow':'');
   mark.setAttribute('aria-label',when(i)+(done?'已猜':'未猜'));marks.append(mark);
  }
  const more=v.periods.some(a=>!a.paid);
  side.append(marks,note(v.receipt?'已领取本期奖励':v.ready?'本期可以领奖':!v.open?'开奖啦':more?'往期有奖励待领取':
   mine()?'今天已经猜过啦':'第 '+v.today+' 天 · 今天还没猜','tcHint'),bar(btn('返回话题',back),btn('刷新',()=>read(v.period,v.page))));
  const nav=bar();
  for(const [key,title]of [['guess','猜一猜'],['mine','我的'],['wall','大家的'],['draw','开奖'],['past','往期']]){
   const b=btn(title,()=>show(key));b.setAttribute('aria-pressed',String(tab===key));nav.append(b);
  }
  const area=box('tcArea');
  page.replaceChildren(box('tcLayout',side,box('tcSheet',nav,area)));return area;
 }
 function show(key=tab,index=0){
  tab=key;offset=index;const area=sheet();
  if(tab==='guess')guess(area);
  if(tab==='mine'||tab==='wall')list(area);
  if(tab==='draw')draw(area);
  if(tab==='past')past(area);
 }
 function explain(){
  const area=sheet();
  area.append(el('h3','教师节有奖竞猜'),note('原活动在 2012 年 9 月 6 至 12 日举行。每天抽出一位猜中的小盒子送草莓帽，其他参与者得 300 盒币。公告说 9 月 14 日前公布。'),
   note('本机重温每年 9 月 6 日起连开 52 期，每期七天。每天按北京时间可从四人中选一位，发出后不能改。隐藏只收起推推，抽签资格保留。'),
   note('一周后一起开奖，没人猜对的日期留空。每人每期领一次，重复中奖或已有同款不再加帽，也不另发盒币。'),
   bar(go('知道了',()=>show())));
 }
 function confirm(title,items,text,fn){
  const area=sheet();
  area.append(el('h3',title),...items,bar(btn('再想想',()=>show(tab,offset)),go(text,fn)));
 }
 function guess(area){
  if(!v.open){
   area.append(el('h3','这一期已经开奖'),note('想知道答案，可以翻到开奖页。'),bar(btn('活动说明',explain),go('去看开奖',()=>show('draw'))));return;
  }
  const own=mine();
  if(own){
   area.append(el('h3','今天的推推'),box('tcSpot',pic(own.choice),note(words(own.choice))),
    note(own.visible?'大家能看见你的编号和猜测。':'已从大家的推推中收起，抽签资格保留。'),
    bar(btn('活动说明',explain),go('看我的猜测',()=>show('mine'))));return;
  }
  const cards=box('tcCards');
  for(const k of Object.keys(people)){
   const b=btn(name(k),()=>{chosen=k;show();},'tcCard');
   b.setAttribute('aria-pressed',String(chosen===k));b.setAttribute('aria-label',name(k));
   b.textContent='';b.append(pic(k),el('span',name(k)));cards.append(b);
  }
  area.append(el('h3','谁会来开麻辣课堂？'),cards,note(chosen?words(chosen):'选一位小盒子，猜中有机会戴上草莓帽。','tcPreview'),
   bar(btn('活动说明',explain),go('预览推推',()=>{
    const k=chosen;
    confirm('发出今天的猜测吗？',[box('tcSpot',pic(k),note(words(k))),note(when(v.today)+' · 每天只有一次，发出后不能修改。'),
     note('本机其他小盒子会看到你的编号和猜测。')],'确认发出',()=>send('guess',{choice:k,day:v.today,publish:true}));
   },!chosen)));
 }

 function pages(i,n,turn){
  return bar(btn('上一页',()=>turn(i-1),'',i===0),el('b',(i+1)+' / '+n),btn('下一页',()=>turn(i+1),'',i+1>=n));
 }
 function list(area){
  const own=tab==='mine',rows=own?v.guesses.slice().reverse().slice(offset*4,offset*4+4):v.feed;
  if(!rows.length){area.append(note(own?'还没有发过猜测。':'还没有其他小盒子的推推。'));return;}
  for(const g of rows){
   const line=box('tcLine',pic(g.choice),el('b',when(g.day)),el('span',own?words(g.choice):g.number+' 号 · '+words(g.choice)));
   if(own){
    const label=g.visible?'隐藏':'公开';
    line.append(btn(label,()=>confirm(label+'这条推推？',[note(when(g.day)+' · '+words(g.choice)),
     note(g.visible?'从大家的推推里收起，仍可参加抽签。':'只展示本期编号、日期和你的猜测。')],
     '确认'+label,()=>send(g.visible?'hide':'show',{day:g.day}))));
   }
   area.append(line);
  }
  if(own&&v.guesses.length>4)area.append(pages(offset,2,i=>show('mine',i)));
  if(!own&&v.pages>1)area.append(pages(v.page-1,v.pages,i=>read(v.period,i+1)));
 }
 function draw(area){
  if(v.open){
   area.append(el('h3',date(v.end)+' 零点公布答案'),note('每天抽出一名猜中的小盒子，送一顶草莓帽。'),
    note('其他参与者可领 300 盒币。'),bar(btn('活动说明',explain),go('返回竞猜',()=>show('guess'))));return;
  }
  const chart=box('tcChart');
  v.winners.forEach((n,i)=>{
   const mine=n&&n===v.number;
   chart.append(box(mine?'tcWon':'',el('small',when(i+1)),el('b',!n?'无人猜中':mine?'我中了！':n+' 号')));
  });
  area.append(el('h3','麻辣教师是'+name(v.answer)+'！'),chart);
  if(!v.reward){area.append(note('本期没有参加，下一期再来试试吧。'),bar(btn('活动说明',explain)));return;}
  const hat=v.reward==='10108',what=hat?'草莓帽':' 300 盒币';
  if(v.ready){
   area.append(note(hat?v.kept?'已有或寄售中，原帽保留。':'你抽中了草莓帽！':'谢谢你来猜，参与奖是 300 盒币。'),
    bar(btn('活动说明',explain),go(v.kept?'确认保留原帽':'领取'+what,()=>confirm('确认本期奖励',
     [el('b',span(v.period)+' · '+v.number+' 号'),note(hat?v.kept?'保留原有草莓帽，不重复发放。':'草莓帽一顶，收到背包后可自行佩戴。':
      '盒币　'+v.balance+' → '+(v.balance+300)),note('每人每期只能领一次。')],'确认领取',()=>send('claim')))));return;
  }
  const r=v.receipt;
  const id=profile().inventory?.caps?.find(c=>aliases.includes(String(c[0])))?.[0];
  const actions=bar(btn('活动说明',explain));
  if(hat&&id!==undefined)actions.append(go('去背包看草莓帽',()=>root.parent.postMessage({
   type:'box-world:journey-go',rule:'teacherTopic',target:{account,server,scene},destination:String(id)
  },root.location.origin)));
  area.append(note(hat?r.kept?'原有草莓帽已保留。':'已领取草莓帽一顶。':'已领取 300 盒币，领取时从 '+r.before+' 增至 '+r.after+'。'),actions);
 }
 function past(area){
  const list=v.periods.slice();
  if(v.previous>=0&&!list.some(q=>q.period===v.previous))list.unshift({period:v.previous,bulletin:true});
  area.append(bar(el('h3','往期公告'),btn('回到本期',()=>load())));
  for(const row of list.slice(offset*4,offset*4+4)){
   const y=new Date(row.period+zone).getUTCFullYear();
   area.append(box('tcArchive',el('b',y+' 年 '+span(row.period)),
    el('span',row.bulletin?'上期公告':row.paid?'已领奖':'可领奖'),btn('看开奖',()=>read(row.period,1,'draw'))));
  }
  if(list.length>4)area.append(pages(offset,Math.ceil(list.length/4),i=>show('past',i)));
 }

 function read(period,page=1,key=tab){return load({action:'read',period,page},key);}
 function send(action,fields={}){
  if(!here()||busy||!v)return;
  let requestId;
  try{requestId=nonce();}catch(e){notice.textContent=e.message;return;}
  pending={action,owner:account,server,requestId,period:v.period,confirmed:true,ticket:v.ticket,...fields};
  return load(pending);
 }
 async function load(body,key){
  if(!here()||busy)return;
  const editing=body&&body.action!=='read',n=++seq;
  busy=true;notice.textContent='';
  page.replaceChildren(note(editing?'正在核对猜题卡…':'正在翻开猜题卡…','ttWaiting'));
  try{
   const data=await request('/api/tuitui/teacher'+(body?'/action':''),
    {adoptProfile:false,...(body?{method:'POST',body}:{})});
   if(!here()||seq!==n)return;
   if(!received(data,body,profile(),v))throw Error('竞猜记录未能核对，请重新查看。');
   if(body?.action==='claim')root.BoxAPI.adopt(data.profile);
   if(!here()||seq!==n)return;
   busy=false;pending=null;chosen=null;v=data.teacher;
   show(key??(body?.action==='claim'?'draw':editing?'mine':v.open?'guess':'draw'));
   if(editing)notice.textContent=data.replayed?'已核对原收据，显示最新进度。':
    body.action==='guess'?'今天的推推已发出。':body.action==='claim'?'本期奖励已确认。':'已更新显示状态。';
  }catch(e){
   if(!here()||n!==seq)return;
   busy=false;
   if(!editing||e.status&&e.status<500)pending=null;
   const actions=bar(btn('返回话题',back));
   if(pending)actions.append(go('核对收据',()=>load(pending)));
   if(body&&v)actions.append(btn('重读这一期',()=>{pending=null;read(body.period,1,tab);}));
   actions.append(btn('回到本期',()=>{pending=null;load();}));
   page.replaceChildren(box('tcError',note(pending?'还没收到确认，请核对原收据。':e.message||'暂时没有打开话题。','ttError'),actions));
  }
 }
 return {open:()=>load(),close(){
  closed=true;seq++;pending=v=chosen=null;
  if(scope)scope.textContent=initial;
 }};
}
root.BoxTeacherTopic=Object.freeze({create});
})(window);
