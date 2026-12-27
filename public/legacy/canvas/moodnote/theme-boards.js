// 十佳评选的两张周榜。按发布时间回看各周的推荐，点主题号可继续读公开稿。
(function(root){
'use strict';
const path='/api/tuitui/theme-boards/action';
const nat=n=>Number.isSafeInteger(n)&&n>=0,pos=n=>nat(n)&&n>0;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const week=n=>nat(n)&&n%7===0;
const names={star:'推推明星榜',popular:'推推人气榜'};
function validBoard(d,q){
 const v=d?.chart,m=v?.mine;
 if(!v||d.profile||v.account!==q.owner||v.server!==q.server||v.scene!==q.scene||v.board!==q.board||
   !week(v.week)||!week(v.oldest)||!week(v.current)||v.week!==(q.week??v.current)||
   v.week<v.oldest||v.week>v.current)return false;
 if(m!==null&&(!m||!uuid(m.id)||!pos(m.number)||!Array.isArray(m.boards)||
   m.boards.some(k=>typeof k!=='string'||!Object.hasOwn(names,k))||new Set(m.boards).size!==m.boards.length||
   !nat(m.stars)||m.boards.includes('star')&&!m.stars))return false;
 const row=r=>r&&uuid(r.id)&&pos(r.number)&&nat(r.category)&&r.category<5&&nat(r.fans)&&pos(r.posts)&&nat(r.forwards)&&
   typeof r.title==='string'&&/^[\p{Script=Han}a-zA-Z]{2,12}$/u.test(r.title)&&typeof r.following==='boolean'&&
   r.mine===(m?.id===r.id)&&(!r.following||!r.mine&&r.fans>0)&&(!r.mine||m.number===r.number&&m.boards.includes(v.board));
 if(q.action==='visit'){
  const r=v.entry;
  return row(r)&&r.id===q.channel&&nat(r.stars)&&(v.board!=='star'||r.stars>0)&&(!r.mine||r.stars===m.stars)&&
    typeof r.text==='string'&&r.text.length>0&&[...r.text].length<=200&&!/[\p{Cc}\p{Cf}<>\u2028\u2029]/u.test(r.text);
 }
 return nat(v.total)&&v.pages===Math.max(1,Math.ceil(v.total/4))&&v.page===Math.min(v.pages,q.page)&&
   Array.isArray(v.rows)&&v.rows.length===Math.min(4,v.total-(v.page-1)*4)&&v.rows.every(row)&&
   new Set(v.rows.map(r=>r.id)).size===v.rows.length&&new Set(v.rows.map(r=>r.number)).size===v.rows.length;
}
const date=n=>{const d=new Date(n*86400000);return (d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';};
const label=r=>r.title+' · '+r.number+' 号';
const period=v=>date(v.week)+' 至 '+date(v.week+6);
function create({page,notice,profile,request,make,button,valid,back,stories}){
 const {account,scene,server}=profile();
 let open=true,serial=0,v=null,where=null,busy=false,child=null;
 const here=()=>open&&valid()&&profile()?.account===account&&profile()?.scene===scene&&profile()?.server===server;
 const close=()=>{serial++;open=false;v=where=null;child?.close();child=null;};
 function honors(leave){
  if(!root.BoxThemeHonors||child)return;
  serial++;
  child=root.BoxThemeHonors.create({page,notice,profile,request,make,button,valid:here,
   back:()=>{child=null;if(here())leave();}});
  child.open();
 }
 function medal(foot,leave){
  if(root.BoxThemeHonors)foot.append(btn('honors','十佳评选',()=>honors(leave),true));
 }
 const exit=()=>{close();back();};
 const p=(s,style='atNote')=>make('p',style,s);
 const row=(style,...kids)=>{const el=make('div',style);el.append(...kids);return el;};
 const btn=(key,label,fn,on=false,style='')=>{
  const born=serial;
  const e=button(label,()=>{if(born===serial&&here()&&!busy)fn();},(on?'primary ':'')+style);
  e.id='chart-'+key;return e;
 };
 function screen(tab,title,note){
  serial++;
  const rail=make('nav','atRail thRail'),sheet=make('section','atSheet thSheet');
  rail.append(row('atLogo',make('i','chartMark','★'),make('b','','每周推荐'),make('span','','十佳主题评选')));
  for(const [k,s,fn] of [['star',names.star,()=>read('star',1,where?.week)],
    ['popular',names.popular,()=>read('popular',1,where?.week)],['mine','我的上榜记录',()=>mine()],
    ['rules','推荐办法',rules],['back','回报名墙',exit]]){
   const el=btn(k,s,fn,k===tab);el.setAttribute('aria-pressed',String(k===tab));rail.append(el);
  }
  const area=row('atMain'),foot=row('atFoot');
  sheet.append(make('h3','',title),p(note,'atSubtitle'),area,foot);
  page.replaceChildren(row('atHouse thDesk chartDesk',rail,sheet));notice.textContent='';
  return {area,foot};
 }
 function rules(){
  const {area,foot}=screen('rules','每周推荐办法','原活动　2013 年 1 月 17 日至 2 月 17 日');
  area.append(p('推推明星榜和人气榜每周推荐有特色的主题号。'),
   p('本机由主持人分别选出当周发过公开推推的主题号，按推荐时间展示。周四换周，每个主题号每榜每周最多入选一次。','thTip'),
   p('盒粉显示当前人数。转发数只看当周被选中且仍公开的推推。原稿全部撤下后，榜单也会收起这个推荐。'));
  foot.append(btn('current','看本周明星榜',()=>read(),true));
 }
 function dates(foot,go){
  const {week,current,oldest}=v;
  if(week>oldest)foot.append(btn('earlier','上一周',()=>go(week-7)));
  if(week<current)foot.append(btn('later','下一周',()=>go(week+7)));
  if(week<current)foot.append(btn('now','本周',()=>go(null)));
 }
 function read(board='star',page=1,week=null){
  load({action:'read',board,page,week},()=>{
   where={board,page:v.page,week:v.week};
   const {area,foot}=screen(board,names[board],period(v)+'　推荐 '+v.total+' 个主题号　'+v.page+' / '+v.pages);
   if(!v.rows.length)area.append(p('这一周还没有推荐。','atCall'),
    p('换张榜看看，或去报名墙找其他主题。','atTip'));
   for(const r of v.rows){
    const el=btn('row-'+r.number,'',()=>visit(r.id),false,'chartRow');
    el.append(make('b','',label(r)),make('span','',r.posts+' 条推推'),make('span','',r.fans+' 位盒粉'),
      make('i','',r.mine?'我办的':r.following?'已关注':'查看 ›'));
    el.setAttribute('aria-label',[label(r),r.posts+' 条推推',r.fans+' 位盒粉','看本周作品'].join('，'));area.append(el);
   }
   dates(foot,n=>read(board,1,n));
   if(v.page>1)foot.append(btn('prev','上一页',()=>read(board,v.page-1,v.week)));
   if(v.page<v.pages)foot.append(btn('next','下一页',()=>read(board,v.page+1,v.week)));
   foot.append(btn('refresh','刷新',again));medal(foot,again);
  });
 }
 function again(){
  read(where?.board,where?.page,where?.week);
 }
 function visit(channel){
  const {board,week}=where;
  load({action:'visit',channel,board,week},()=>{
   const r=v.entry;
   const {area,foot}=screen(board,label(r),names[board]+'　'+period(v)+'　'+r.fans+' 位盒粉');
   area.append(p('当周 '+r.posts+' 条公开推推　'+r.forwards+' 条被转发　截至该周登明星榜 '+r.stars+' 次','atTip'),
    p(r.text,'postPaper'),p('当周最近一篇　'+(r.mine?'我办的':r.following?'已关注':'公开推推'),'atTip'));
   foot.append(btn('return','回榜单',again),btn('update','刷新',()=>visit(channel)),
    btn('stories','看主题号全部推推',()=>{
     const resume=where;close();stories(channel,resume);
    },true));
  });
 }
 function mine(week=where?.week??null){
  load({action:'read',board:where?.board||'star',page:1,week},()=>{
   where={week:v.week,page:1,board:v.board};
   const {area,foot}=screen('mine','我的上榜记录',period(v));
   const m=v.mine;
   if(m){
    const chosen=m.boards.map(k=>names[k]).join('、');
    area.append(p(m.number+' 号　'+(chosen||'这一周还没有上榜'),'atCall'),
     p('截至该周已登明星榜 '+m.stars+' 次。只统计还能查看当周公开稿的推荐。','thTip'));
   }else area.append(p('还没有正在参加的主题号。','atCall'),p('从报名墙开通、报名，再发布主题推推。'));
   dates(foot,n=>mine(n));foot.append(btn('refresh','刷新',()=>mine(v.week)));medal(foot,()=>mine(v.week));
  });
 }
 async function load(fields,next){
  if(!here()||busy)return;
  const stamp=++serial,body={owner:account,server,scene,...fields};
  busy=true;notice.textContent='';page.replaceChildren(p('正在查看榜单…','ttWaiting'));
  try{
   const d=await request(path,{method:'POST',body,adoptProfile:false});
   if(!here()||stamp!==serial)return;
   if(!validBoard(d,body))throw Error('榜单不完整');
   busy=false;v=d.chart;next();
  }catch{
   if(!here()||stamp!==serial)return;
   busy=false;where=v=null;
   const {area,foot}=screen('','重新查看推荐','每周推荐');
   area.append(p('榜单或推推已有变化，请重新打开。','atCall'));
   foot.append(btn('restart','查看本周',()=>read(),true));
  }
 }
 return {open:resume=>read(resume?.board,resume?.page,resume?.week),close};
}
root.BoxThemeBoards={create};
})(window);
