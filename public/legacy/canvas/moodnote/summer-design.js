// 清凉夏天 · 2013 年交通工具设计赛。只读画室已公开的笔迹，投票再次确认。
import {validDesign} from '../paint/summer-check.js?v=video-679';

export const contest='summer-design';
const path='/api/summer-design';
const year=t=>new Date(t+28800000).getUTCFullYear();
const phases={submit:'画室征稿中',vote:'投票中',result:'本机结果'};
const states={pending:'待审核',approved:'已通过审核',withdrawn:'已撤回',rejected:'未通过审核'};

export function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,scene,server,visitOwner,visitTeamId}=profile(),who={account,scene,server};
 const doc=page.ownerDocument,win=doc.defaultView,scope=doc.getElementById('ttScope');
 const previous=scope.textContent,caption='清凉夏天 · 本机匿名画展';
 let closed=false,serial=0,busy=false,v=null,received=0,place=1,timer;
 function here(){
  const p=!closed&&valid()&&profile();
  return p?.account===account&&p.scene===scene&&p.server===server&&p.visitOwner===visitOwner&&p.visitTeamId===visitTeamId;
 }
 const el=(tag,text='',cls='')=>make(tag,cls,text);
 const box=(cls,...items)=>{const b=el('div','',cls);b.append(...items);return b;};
 const p=(text,cls='')=>el('p',text,cls);
 const btn=(label,fn,cls='')=>{
  const b=button(label,()=>{if(here()&&!busy&&b.isConnected&&!b.disabled)fn();},cls);return b;
 };
 const primary=(s,f)=>btn(s,f,'primary');
 const read=(period,n=1)=>load({action:'read',period,page:n});
 const goBack=()=>read(v.period,place);
 const paper=(row,label)=>win.BoxStrokes.paper(row.art,label);
 function close(){
  closed=true;serial++;win.clearTimeout?.(timer);v=null;
  if(scope.textContent===caption)scope.textContent=previous;
 }
 function exit(){close();back();}
 function swap(node){
  page.replaceChildren(node);
  const dialog=page.closest?.('dialog');
  if(dialog)dialog.scrollTop=0;
 }
 function periodChoice(){
  const select=el('select');select.setAttribute('aria-label','查看设计赛年份');
  for(const t of [v.current,...v.periods]){
   const option=el('option',year(t)+' 年 · '+(t===v.current?'本期':'往届'));
   option.value=String(t);option.selected=t===v.period;select.append(option);
  }
  select.onchange=()=>{
   const t=Number(select.value);
   if(select.isConnected&&here()&&!busy&&t!==v.period&&(t===v.current||v.periods.includes(t)))read(t);
  };
  return select;
 }
 function screen(tab,title){
  win.clearTimeout?.(timer);
  notice.textContent='';
  const main=el('section','','svStage'),nav=el('nav','','svNav'),pane=el('article','','svPane');
  main.setAttribute('aria-label','清凉夏天 · 交通工具设计赛');
  const tabButton=(text,key,fn)=>{
   const b=btn(text,fn);b.setAttribute('aria-pressed',String(key===tab));return b;
  };
  nav.append(el('strong','清凉夏天','svSign'),periodChoice(),
   tabButton(v.phase==='result'?'本机结果':'匿名画展','show',goBack),
   tabButton('赛程与投稿','rules',rules),tabButton('当年冠军','champion',champion),
   btn('返回话题',exit,'svBack'));
  pane.append(box('svTop',el('h3',title),el('span',tab==='champion'?'历史作品 · 40034':year(v.period)+' 年 · '+phases[v.phase])));
  main.append(nav,pane);swap(main);
  return pane;
 }
 const personal=()=>!v.mine?'本期还没有投稿。':
  '你的画稿'+states[v.mine.state]+(v.mine.state==='approved'&&v.phase!=='submit'?' · '+score(v.mine):'')+'。';
 function rules(){
  const pane=screen('rules','交通工具设计赛');
  const steps=box('svSteps');
  for(const [label,copy] of [
   ['7 月 11—24 日','设计一辆适合夏天出行的交通工具。到巴拉布城东 → 盒子书屋 → 画室，点「清凉夏天」投稿。'],
   ['7 月 25 日起','通过审核的画作在这里匿名展出。点小图放大，确认后投给其他作者。每人每期一稿一票，撤稿不补名额。'],
   ['8 月 15 日起','按票数公布本机名次，同票并列，零票不排名。没有额外奖品，冠军车仍展示当年原作。']
  ])steps.append(box('svStep',el('b',label),p(copy)));
  pane.append(steps,p('每年按北京时间零点换阶段。赛期重温、审核与票规均为本机安排。','svSoft'),
   p(personal(),'svMine'),box('svBar',btn('刷新赛期',()=>load()),primary('查看画展',goBack)));
 }
 function champion(){
  const pane=screen('champion','2013 年原冠军');
  const image=el('img');image.src='../mall/assets/wear/teacup.png';image.alt='飞翔的茶杯';
  pane.append(box('svCup',image,box('svStory',el('strong','飞翔的茶杯'),
   p('2013 年「清凉夏天」交通工具设计赛的冠军作品。8 月 15 日，盒子商城曾以 100 盒币限时发售。'),
   p('去商城只打开试乘预览。购买需另行确认，实际乘坐需要驾驶证。'))),
   p('离开面包机前请留意未发布的草稿。当前价格以商城为准。','svSoft'),
   box('svBar',btn('回到画展',goBack),primary('去商城试乘',mall)));
 }
 function mall(){
  try{
   const host=win.parent;
   if(host!==win&&host.BoxGame?.summerDesign===true){
    host.postMessage({type:'box-world:journey-go',rule:'summerDesign',destination:'40034',target:who},win.location.origin);
    notice.textContent='正在打开飞翔的茶杯预览…';return;
   }
  }catch{}
  notice.textContent='可从盒子商城的交通工具页选择飞翔的茶杯。';
 }
 function score(r){
  return (r.rank?'第 '+r.rank+' 名 · ':'')+r.votes+' 票';
 }
 function status(){
  if(v.phase==='result')return !v.winners?'本机没有作品得票，不设第一名。':
   '全场最高 '+v.best+' 票 · '+(v.winners===1?'1 幅第一名':v.winners+' 幅并列第一');
  if(v.phase==='submit')return '7 月 25 日起，已通过审核的画作将匿名展出。';
  if(v.vote)return v.vote.counted?'你已投出本期的一票。':'所投作品已撤回，本期投票名额已用。';
  return '点画作放大后投票，每期一票，不能投自己。';
 }
 const left=()=>v.end-v.now-Math.max(0,Date.now()-received);
 function gallery(){
  const pane=screen('show','交通工具设计赛');
  place=v.page;
  pane.append(p(status(),'svPitch'));
  if(v.rows.length){
   const grid=box('svGrid');
   v.rows.forEach((row,i)=>{
    const n=(v.page-1)*4+i+1;
    const label=row.mine?'我的画':v.vote?.id===row.id?'已投这幅':'放大看';
    const tile=btn('',()=>load({action:'view',period:v.period,id:row.id}),'svTile');
    tile.setAttribute('aria-label','放大第 '+n+' 幅作品 · '+score(row)+' · '+label);
    tile.append(paper(row,'第 '+n+' 幅作品'),box('svTag',el('b',score(row)),el('span',label)));
    grid.append(tile);
   });
   pane.append(grid);
  }else{
   const empty=box('svBlank',el('strong',v.phase==='submit'?'夏天出门，你想坐什么？':'本期暂时没有可见画作'));
   empty.append(p(v.phase==='submit'?'到城东盒子书屋的画室，点「清凉夏天」画一辆车。':
    '只展示已审核且仍可见的作品。可在左侧切换年份或查看当年冠军。'),p(personal()));
   pane.append(empty);
  }
  const prev=btn('上一页',()=>read(v.period,v.page-1)),next=btn('下一页',()=>read(v.period,v.page+1));
  prev.disabled=v.page===1;next.disabled=v.page===v.pages;
  pane.append(box('svBar',prev,el('span',v.page+' / '+v.pages),next,btn('刷新画展',goBack)));
  // A boundary refresh is read-only. Never replace a confirmation or an unverified receipt.
  const delay=(v.phase==='submit'?v.voteAt:v.phase==='vote'?v.end:v.next)-v.now-Math.max(0,Date.now()-received);
  if(v.period===v.current&&delay<86400000&&delay>=0){
   const token=serial;
   timer=win.setTimeout?.(()=>{if(here()&&!busy&&token===serial&&pane.isConnected)load();},delay+50);
  }
 }
 function canVote(){
  return v.phase==='vote'&&v.period===v.current&&!v.vote&&v.entry&&!v.entry.mine;
 }
 function detail(confirm=false){
  const e=v.entry;
  const pane=screen('show',confirm?'确认投给这幅作品？':'匿名作品 · '+score(e));
  const frame=box('svFrame',paper(e,'交通工具设计稿'));
  const bar=box('svBar',btn(confirm?'再想想':'回到画展',confirm?()=>detail():goBack));
  const label=e.mine?'这是你自己的画，不能自投。':v.vote?.id===e.id?'你已经投给这幅画了。':
   confirm?'本期仅此一票。投出后不能改，作品若在揭晓前撤回，票作废且不补。':status();
  pane.append(frame,p(label,'svSoft'),bar);
  if(canVote())bar.append(primary(confirm?'确认投票':'投这幅画',()=>{
   if(left()<=0)return goBack();
   if(!confirm)return detail(true);
   let requestId;
   try{requestId=nonce();}catch{notice.textContent='无法生成本次票号，请重新打开话题。';return;}
   load({action:'vote',owner:account,scene,server,period:v.period,version:v.version,
    ticket:v.ticket,id:e.id,requestId,confirmed:true});
  }));
 }
 async function load(body){
  if(!here()||busy)return;
  win.clearTimeout?.(timer);
  const n=++serial,voting=body?.action==='vote';
  busy=true;notice.textContent='';
  swap(el('p',voting?'正在核对你的选票…':'正在翻开夏日画展…','ttWaiting'));
  try{
   const data=await request(path+(body?'/action':''),body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
   if(!here()||n!==serial)return;
   if(!validDesign(data,who,body))throw Error('画展记录没有核对上，请重新读取。');
   v=data.summerDesign;received=Date.now();busy=false;
   if(body?.action==='view')detail();
   else if(!body&&v.phase==='submit')rules();
   else gallery();
   if(voting)notice.textContent=!v.vote.counted?'已核对原单，所投画稿已撤回。':
    data.replayed?'已核对原单，未重复计票。':'投票成功，本期一票已用。';
  }catch(error){
   if(!here()||n!==serial)return;
   busy=false;
   const retry=voting&&(!error.status||error.status>=500);
   const actions=box('svBar',btn('返回话题',exit),btn('重读画展',()=>load()));
   if(retry)actions.append(primary('核对原票',()=>load(body)));
   swap(box('svProblem',p(retry?'选票结果待确认。请用原票号核对，不会重复投票。':
    error.message||'画展暂时无法打开，请再试一次。','ttError'),actions));
  }
 }
 return {open(){if(here()){scope.textContent=caption;return load();}},close};
}
