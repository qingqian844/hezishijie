// 51921 十佳主题推推。按主题编号展示，获奖统计与正在变化的个人成绩分开。
(function(root){
'use strict';
const path='/api/tuitui/theme-honors/action';
const nat=n=>Number.isSafeInteger(n)&&n>=0,pos=n=>nat(n)&&n>0;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const day0=Date.UTC(2013,0,17)/86400000;
const start=n=>pos(n)&&(n-day0)%35===0;
const facts=f=>f&&nat(f.posts)&&nat(f.fans)&&nat(f.stars)&&f.stars<=5&&
 Array.isArray(f.forwards)&&f.forwards.length===5&&f.forwards.every(nat);
const named=r=>r&&uuid(r.id)&&pos(r.number)&&typeof r.title==='string'&&/^[\p{Script=Han}a-zA-Z]{2,12}$/u.test(r.title);
function validHonors(d,q){
 const v=d?.honors,m=v?.mine,a=v?.honor;
 if(!v||d.profile||v.account!==q.owner||v.server!==q.server||v.scene!==q.scene||
   !start(v.current)||!start(v.issue)||!start(v.oldest)||v.issue!==(q.issue??v.current)||
   v.issue<v.oldest||v.issue>v.current||!nat(v.day)||v.day<v.current||v.day>=v.current+35||
   v.recent!==null&&(!start(v.recent)||v.recent<v.oldest||v.recent>v.current))return false;
 if(m!==null&&(!named(m)||!facts(m.figures)))return false;
 if(a!==null&&(!a||!pos(a.number)||!pos(a.selected)||!facts(a.figures)||!a.figures.posts||
    v.recent<v.issue||v.day<v.issue+32||Math.floor((a.selected+28800000)/86400000)<v.issue+32))return false;
 if(a===null&&v.recent===v.issue)return false;
 const row=r=>named(r)&&nat(r.category)&&r.category<5&&nat(r.fans)&&typeof r.following==='boolean'&&
   r.mine===(m?.id===r.id)&&(!r.following||!r.mine&&r.fans>0)&&(!r.mine||r.number===m.number&&r.number===a?.number);
 if(q.action==='visit'){
  const r=v.entry;
  return v.day>=v.issue+32&&row(r)&&r.id===q.channel&&facts(r.figures)&&pos(r.figures.posts)&&
   typeof r.text==='string'&&r.text.length>0&&[...r.text].length<=200&&!/[\p{Cc}\p{Cf}<>\u2028\u2029]/u.test(r.text);
 }
 return nat(v.total)&&v.total<=10&&(!v.total||v.day>=v.issue+32)&&v.pages===Math.max(1,Math.ceil(v.total/4))&&
  v.page===Math.min(q.page,v.pages)&&Array.isArray(v.rows)&&v.rows.length===Math.min(4,v.total-(v.page-1)*4)&&
  v.rows.every((r,i)=>row(r)&&(!i||v.rows[i-1].number<r.number))&&new Set(v.rows.map(r=>r.id)).size===v.rows.length;
}
const date=(n,year=true)=>{const d=new Date(n*86400000);return (year?d.getUTCFullYear()+' 年 ':'')+(d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';};
const period=n=>date(n)+' 至 '+date(n+31,new Date(n*86400000).getUTCFullYear()!==new Date((n+31)*86400000).getUTCFullYear());
const label=r=>r.title+' · '+r.number+' 号';
function create({page,notice,profile,request,make,button,valid,back}){
 const {account,scene,server}=profile();
 let open=true,serial=0,v=null,where=null,busy=false;
 const here=()=>open&&valid()&&profile()?.account===account&&profile()?.scene===scene&&profile()?.server===server;
 const close=()=>{serial++;open=false;v=where=null;};
 const exit=()=>{close();back();};
 const p=(s,style='atNote')=>make('p',style,s);
 const row=(style,...kids)=>{const el=make('div',style);el.append(...kids);return el;};
 const btn=(key,label,fn,on=false,style='')=>{
  const born=serial;
  const e=button(label,()=>{if(born===serial&&here()&&!busy)fn();},(on?'primary ':'')+style);
  e.id='honor-'+key;return e;
 };
 function screen(tab,title,note){
  serial++;
  const rail=make('nav','atRail thRail'),sheet=make('section','atSheet thSheet');
  rail.append(row('atLogo',make('i','honorMark','✦'),make('b','','十佳评选'),make('span','','主题推推')));
  for(const [k,s,fn] of [
    ['list','十佳名单',again],['mine','我的成绩',()=>mine()],['prize','获奖记录',()=>prize()],
    ['rules','评选办法',rules],['back','回每周推荐',exit]]){
   const el=btn(k,s,fn,k===tab);el.setAttribute('aria-pressed',String(k===tab));rail.append(el);
  }
  const area=row('atMain'),foot=row('atFoot');
  sheet.append(make('h3','',title),p(note,'atSubtitle'),area,foot);
  page.replaceChildren(row('atHouse thDesk honorDesk',rail,sheet));notice.textContent='';
  return {area,foot};
 }
 function rules(){
  const {area,foot}=screen('rules','十佳主题推推评选','原活动　2013 年 1 月 17 日至 2 月 17 日');
  area.append(p('原活动要求平均每天至少发 5 条主题推推。评选会看数量、质量、盒粉数、各周推荐数和登明星榜次数。'),
   p('本机每五周一期，前 32 天征稿，最后一段只有 4 天。征稿结束后，主持人从有公开稿的主题号中评选，最多十位。','thTip'),
   p('名单按主题编号展示。停止运营或撤下本期所有稿件后，名单会收起该主题，主盒号保留获奖记录。'));
  foot.append(btn('current','看本期名单',()=>read(),true));
 }
 function dates(foot,go){
  const {issue,current,oldest}=v;
  if(issue>oldest)foot.append(btn('earlier','上一期',()=>go(issue-35)));
  if(issue<current)foot.append(btn('later','下一期',()=>go(issue+35)));
  if(issue<current)foot.append(btn('now','本期',()=>go(null)));
 }
 function read(page=1,issue=null){
  load({action:'read',page,issue},()=>{
   where={page:v.page,issue:v.issue};
   const {area,foot}=screen('list','十佳主题推推',period(v.issue)+'　公开 '+v.total+' 个主题　'+v.page+' / '+v.pages);
   if(v.day<v.issue+32){
    area.append(p('本期正在征稿','atCall'),p('收稿到 '+date(v.issue+31)+'，含今天还有 '+(v.issue+32-v.day)+' 天。'),
     p('先去看看「我的成绩」，也可以回报名墙，继续写主题推推。','thTip'));
   }else if(!v.rows.length)area.append(p('这期暂无公开的入选主题。','atCall'),p('可查看往期，或稍后刷新。','thTip'));
   for(const r of v.rows){
    const el=btn('row-'+r.number,'',()=>visit(r.id),false,'honorRow');
    el.append(make('i','','✦'),make('b','',label(r)),make('span','',r.mine?'我办的':r.following?'已关注':''),make('em','','读推推 ›'));
    el.setAttribute('aria-label',label(r)+'，看本期公开稿和入选记录');area.append(el);
   }
   dates(foot,n=>read(1,n));
   if(v.page>1)foot.append(btn('prev','上一页',()=>read(v.page-1,v.issue)));
   if(v.page<v.pages)foot.append(btn('next','下一页',()=>read(v.page+1,v.issue)));
   foot.append(btn('refresh','刷新',again));
  });
 }
 function again(){read(where?.page,where?.issue);}
 function figures(area,f,mode){
  area.append(p(mode+'　'+f.posts+' 条推推　'+f.fans+' 位盒粉　登明星榜 '+f.stars+' 次','honorStat'),
    p('各周被推荐　'+f.forwards.join('、')+' 条　（末周 4 天）','atTip'));
 }
 function visit(channel){
  const {issue}=where;
  load({action:'visit',channel,issue},()=>{
   const r=v.entry;
   const {area,foot}=screen('list',label(r),period(issue)+'　十佳主题推推');
   figures(area,r.figures,'入选时');
   area.append(p(r.text,'postPaper'),p('本期仍公开的推推示例','atTip'));
   foot.append(btn('return','回十佳名单',again,true),btn('update','刷新',()=>visit(channel)));
  });
 }
 function own(tab,issue){
  const go=tab==='mine'?mine:prize;
  load({action:'read',page:1,issue},()=>{
   where={issue:v.issue,page:v.issue===where?.issue?where.page:1};
   const {mine:m,honor:a}=v;
   const {area,foot}=screen(tab,tab==='mine'?'我的成绩':'主盒号获奖记录',period(v.issue));
   if(tab==='mine'){
    if(m){
     area.append(p(label(m),'atCall'));figures(area,m.figures,'目前');
     area.append(p('只计本期仍公开的稿件，盒粉按当前人数统计。各周推荐按实际转发时间计算。','thTip'));
    }else area.append(p('没有可查看的在办主题号。','atCall'),p('已经停办的主题仍可在获奖记录中查到入选情况。'));
   }else{
    if(a){
     area.append(p('✦　'+a.number+' 号入选十佳　✦','atCall'));figures(area,a.figures,'入选时');
     area.append(p('原活动奖品是明星推推大礼包。内容待考，本机保留获奖记录，暂不发放背包物品。','thTip'));
    }else area.append(p('主盒号这期还没有获奖记录。','atCall'),p('获奖记录只对运营者的主盒号可见。'));
    if(v.recent!==null&&v.recent!==v.issue)foot.append(btn('recent','最近获奖',()=>prize(v.recent),true));
   }
   dates(foot,go);foot.append(btn('refresh','刷新',()=>go(v.issue)));
  });
 }
 function mine(issue=where?.issue??null){own('mine',issue);}
 function prize(issue=where?.issue??null){own('prize',issue);}
 async function load(fields,next){
  if(!here()||busy)return;
  const stamp=++serial,body={owner:account,server,scene,...fields};
  busy=true;notice.textContent='';page.replaceChildren(p('正在查看十佳名单…','ttWaiting'));
  try{
   const d=await request(path,{method:'POST',body,adoptProfile:false});
   if(!here()||stamp!==serial)return;
   if(!validHonors(d,body))throw Error('十佳名单不完整');
   busy=false;v=d.honors;next();
  }catch{
   if(!here()||stamp!==serial)return;
   busy=false;where=v=null;
   const {area,foot}=screen('','重新查看名单','十佳主题推推');
   area.append(p('名单或推推已有变化，请重新打开。','atCall'));
   foot.append(btn('restart','查看本期',()=>read(),true));
  }
 }
 return {open:()=>read(),close};
}
root.BoxThemeHonors={create};
})(window);
