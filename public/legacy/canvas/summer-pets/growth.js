(function(root){
 'use strict';
 const $=id=>document.getElementById(id),host=root.parent,life=new AbortController();
 const profile=()=>host!==root&&host.BoxAPI?.getProfile?.(),base=profile();
 const target=base&&{scene:base.scene,server:base.server,account:base.account};
 const count=n=>Number.isSafeInteger(n)&&n>=0,positive=n=>count(n)&&n>0;
 const key=s=>typeof s==='string'&&/^[\w-]{12,80}$/.test(s);
 const seat=p=>target&&p?.scene==='spiritRoom'&&p.scene===target.scene&&p.server===target.server&&
  p.account===target.account&&count(p.revision);
 const owner=p=>seat(p)&&p.visitOwner===p.account&&!p.visitTeamId;
 const here=()=>!closed&&owner(profile())&&host.BoxScenes?.current==='spiritRoom';
 const tabs=['routes','ranking','rules'],size=6;
 const routes={
  mirror:['打怪精灵','seedBaby','精灵情报','去地图上的精灵光点'],
  course:['试炼场','numbMonkey','去闯关','在试炼场每日闯关'],
  mino:['营救米诺','dropBaby','去山洞','跟随营救手册战斗'],
  friendship:['好友切磋','thunderMice','去拜访','找好友开放的陪练']
 };
 let closed=false,busy=false,asking=false,pending=null,view,tab='routes',page=0,timer,offset=0;
 const now=()=>performance.now()+offset;
 const boundary=()=>view.phase==='waiting'?view.start:view.phase==='active'?view.end:view.next;
 function close(){
  if(closed)return;
  closed=true;life.abort();clearInterval(timer);pending=view=null;
  root.removeEventListener('keydown',escape);
  host.removeEventListener('box:logout',close);
  for(const type of ['box:scenechanged','box:profile'])host.removeEventListener(type,changed);
 }
 function leave(destination){
  if(closed)return;
  const go=destination&&here()&&!busy&&!asking&&!pending&&view,eggId=view?.eggId;
  close();
  if(host!==root)host.postMessage(go?{type:'box-world:journey-go',rule:'growthSeason',target,destination,
    ...destination==='egg'&&{eggId}}:{type:'box-world-close-game'},location.origin);
 }
 function changed(){
  if(!here())return leave();
  if(!busy&&!pending&&view&&profile().revision!==view.revision)read();
 }
 function escape(e){
  if(e.key!=='Escape'||e.isComposing||e.repeat)return;
  e.preventDefault();
  if(asking){asking=false;render();}else leave();
 }
 function validPrize(r){
  const start=Date.UTC(r?.year,4,30)-28800000,next=Date.UTC(r?.year+1,4,16)-28800000;
  return r?.version===1&&r.action==='prize'&&r.id==='teddyBear'&&key(r.requestId)&&key(r.eggId)&&
   positive(r.year)&&r.year>=2013&&positive(r.server)&&positive(r.stars)&&
   positive(r.place)&&r.place<=100&&count(r.at)&&r.at>=start&&r.at<next;
 }
 function validResults(v){
  if(!Array.isArray(v.rows)||v.rows.length>100||!v.summary||typeof v.summary!=='object'||Array.isArray(v.summary))return false;
  const mine=v.mine;
  if(mine!==null&&(!positive(mine?.place)||!positive(mine.stars)||
    (mine.place>100?(v.rows.length!==100||mine.stars>v.rows[99]?.stars):v.rows[mine.place-1]?.stars!==mine.stars)))return false;
  if(!v.rows.every((r,i)=>r?.place===i+1&&r.mine===(mine?.place===i+1)&&positive(r.stars)&&
     (!i||v.rows[i-1].stars>=r.stars)&&(r.name===null||typeof r.name==='string'&&!!r.name)))return false;
  let wins=0,stars=0;
  for(const [kind,r] of Object.entries(v.summary)){
   if(!Object.hasOwn(routes,kind)||!positive(r?.wins)||!count(r.stars))return false;
   wins+=r.wins;stars+=r.stars;
  }
  if(stars!==(mine?.stars??0))return false;
  const last=v.last;
  if(!wins)return last===null;
  return key(last?.source)&&Object.hasOwn(v.summary,last.kind)&&positive(last.level)&&positive(last.opponent)&&
   count(last.stars)&&last.stars<=v.summary[last.kind].stars&&count(last.at)&&last.at>=v.start&&last.at<v.end&&
   (last.opponent<last.level?last.stars<=1:last.stars===1+last.opponent-last.level);
 }
 function verify(data,body){
  const {profile:p,growthSeason:v,serverTime:t}=data||{};
  if(!owner(p)||!seat(v)||p.revision!==v.revision||p.revision<profile().revision||!count(t)||
     v.version!==1||v.id!=='teddyBear'||v.limit!==100||!positive(v.year)||v.year<2013||
     v.start!==Date.UTC(v.year,4,16)-28800000||v.end!==v.start+14*86400000||
     v.next!==Date.UTC(v.year+1,4,16)-28800000||t>=v.next||t<v.start&&v.year!==2013||
     v.phase!==(t<v.start?'waiting':t<v.end?'active':'finished')||!validResults(v)||v.last?.at>t||
     typeof v.space!=='boolean'||v.ready!==(v.phase==='finished'&&!v.prize&&v.mine?.place<=100)||
     v.prize!==null&&(!validPrize(v.prize)||v.prize.at>t||v.prize.year!==v.year||v.prize.place!==v.mine?.place||
      v.prize.stars!==v.mine.stars)||v.eggId!==null&&(!key(v.eggId)||v.eggId!==v.prize?.eggId))throw Error();
  if(body){
   const r=data.receipt;
   if(typeof data.replayed!=='boolean'||!validPrize(r)||r.requestId!==body.requestId||r.year!==body.year||
      r.at>t||r.server!==body.server||r.stars!==body.expectedStars||r.place!==body.expectedPlace||
      (r.year===v.year?(!v.prize||v.prize.requestId!==r.requestId||v.prize.eggId!==r.eggId||
       v.prize.at!==r.at||v.prize.server!==r.server):(!data.replayed||r.year>v.year))||
      !data.replayed&&v.eggId!==r.eggId)throw Error();
  }
  return v;
 }
 async function read(body=null){
  if(!here()||busy||pending&&pending!==body)return;
  asking=false;busy=true;if(body)pending=body;
  render(body?'正在核对领取记录…':'正在读取成长季手册…');
  let message='';
  try{
   const data=await root.BoxAPI.request('/api/spirits/growth-season'+(body?'/action':''),{
    ...body&&{method:'POST',body},signal:life.signal,adoptProfile:false
   });
   if(!here())return;
   const verified=verify(data,body);
   if(data.profile.revision>profile().revision)host.BoxAPI.adopt(data.profile);
   if(!here())return;
   if(profile().revision!==verified.revision)throw Error();
   view=verified;offset=data.serverTime-performance.now();pending=null;
   if(body)message=view.eggId===data.receipt.eggId?'领到泰迪熊熊蛋！去孵化箱开始孵化吧。':'已核对原领取记录，当前成绩已更新。';
  }catch(e){
   if(!here())return;
   view=null;
   if(body&&e.status>=400&&e.status<500&&e.status!==408){pending=null;message=e.message||'未能领取，请重新读取。';}
   else message=pending?'还没核对到结果，请重试原操作。':'未能核对成长季成绩，请重新读取。';
  }finally{
   busy=false;if(here())render(message);
  }
 }
 function submit(){
  if(!here()||!asking||busy||pending||!view?.ready||!view.space)return;
  if(profile().revision!==view.revision||now()>=boundary())return read();
  if(!root.crypto?.randomUUID){asking=false;render('无法生成确认单，请重新打开成长季。');return;}
  const {year,server,version,mine,revision:expectedRevision}=view;
  read({action:'prize',requestId:root.crypto.randomUUID(),confirmed:true,year,server,version,
   expectedStars:mine.stars,expectedPlace:mine.place,expectedRevision});
 }
 function node(tag,cls,text){
  const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;
 }
 function button(label,fn,disabled=false,cls=''){
  const b=node('button',cls,label);
  b.type='button';b.disabled=disabled;
  b.addEventListener('click',()=>{if(!b.disabled&&here()&&!busy)fn();});return b;
 }
 function tabsTo(key,n=0){
  if(!view||busy||asking||pending||!here())return;
  tab=key;page=n;render();
 }
 function routesPage(sheet,lock){
  for(const [id,[title,pet,label,hint]] of Object.entries(routes)){
   const row=node('div','route'),art=node('img'),record=view.summary[id],text=node('div');
   art.alt='';art.src='../../map/spirit/'+pet+'.png';
   text.append(node('h2','',title),node('p','',record?'胜利 '+record.wins+' 场':hint));
   row.append(art,text,node('span','sum',(record?.stars??0)+' 星'),button(label,()=>leave(id),lock));
   sheet.append(row);
  }
 }
 function rankPage(sheet,lock){
  const rows=view.rows,table=node('div','table'),top=node('div','row-title');
  const pages=Math.max(1,Math.ceil(rows.length/size));
  page=Math.max(0,Math.min(page,pages-1));
  for(const text of ['排名','小盒子','成长星'])top.append(node('b','',text));
  table.append(top);
  if(!rows.length)table.append(node('p','empty',view.phase==='finished'?'本届还没有上榜记录。':'还没有小盒子上榜。快去收集第一颗成长星吧！'));
  for(const r of rows.slice(page*size,page*size+size)){
   const row=node('div',r.mine?'row active':'row');
   row.append(node('b','',r.place),node('span','player',r.name===null?'已隐藏':r.name+(r.mine?'（我）':'')),node('b','',r.stars));
   table.append(row);
  }
  const pager=node('div','pager');
  pager.append(button('上一页',()=>tabsTo('ranking',page-1),lock||!page),node('span','',page+1+' / '+pages),
   button('下一页',()=>tabsTo('ranking',page+1),lock||page===pages-1));
  if(view.mine?.place<=100)pager.append(button('我的名次',()=>tabsTo('ranking',Math.floor((view.mine.place-1)/size)),
   lock||page===Math.floor((view.mine.place-1)/size)));
  sheet.append(table,pager);
 }
 function guide(sheet){
  const box=node('div','guide');
  for(const [title,desc] of [
   ['第一届 · 2013 年 5 月 16 日至 29 日','打怪精灵、试炼场、营救米诺、好友切磋都能收集成长星。击败更高级的对手能得到更多星。'],
   ['本地重温 · 北京时间每年同日开放','开战和胜利都要在活动期内。打怪算地图精灵光点，重复寻蛋和教学不计。米诺需从营救手册开战。'],
   ['本地计分 · 看双方开战时的等级','同级得 1 星。对手每高 1 级多得 1 星。比自己低的对手有 25% 的机会掉 1 星。同分先达到的排在前面。'],
   ['百强奖 · 免费领取泰迪熊熊蛋','跨站台合榜。5 月 30 日起至下届开始前，每位百强小盒子可领一枚。请留一个蛋位，再去孵化箱手动孵化。']
  ])box.append(node('h2','',title),node('p','',desc));
  sheet.append(box);
 }
 function render(message=''){
  const v=view,sheet=$('sheet'),lock=!v||busy||asking||!!pending;
  const action=(label,fn,primary=false)=>$('actions').append(button(label,fn,false,primary?'primary':''));
  sheet.replaceChildren();$('actions').replaceChildren();
  for(const key of tabs){$(key).setAttribute('aria-pressed',String(key===tab));$(key).disabled=lock;}
  $('period').textContent=v?v.year+' 年 · '+({waiting:'待开始',active:'收集中',finished:'已结束'})[v.phase]:'本地重温';
  $('total').textContent=v?String(v.mine?.stars??0):'—';
  $('place').textContent=v?.mine?'我的排名　第 '+v.mine.place+' 名':v?'暂未上榜':'正在读取排名';
  $('mine').disabled=lock;
  $('mine').textContent=v?.eggId?'去孵化箱':v?.ready?v.space?'领取泰迪熊熊蛋':'去整理仓库':'查看我的排名';
  $('status').textContent=v?.prize?v.eggId?'已领取，等待手动孵化':'本届奖励已取出':v?.ready?
    v.space?'领奖截止至下届开始前':'请留出一个精灵蛋位':v?.phase==='finished'?'本届百强榜已结算':'结束后前 100 名可领蛋';
  if(v){
   if(tab==='routes')routesPage(sheet,lock);
   else if(tab==='ranking')rankPage(sheet,lock);
   else guide(sheet);
  }else sheet.append(node('p','empty',busy?'正在核对本届记录…':'请在下方核对记录'));
  if(!busy){
   if(!v){
    if(pending)action('重试原操作',()=>read(pending),true);
    else action('重新读取',()=>read(),true);
   }else if(asking){
    message='确认免费领取一颗泰迪熊熊蛋？将放入孵化箱。';
    action('再想想',()=>{asking=false;render();});action('确认领取',submit,true);
   }else{
    const r=v.last;
    if(!message)message=v.phase==='active'?
     r?'上次'+routes[r.kind][0]+' · 我方 '+r.level+' 级，对手 '+r.opponent+' 级，'+(r.stars?'成长星 +'+r.stars:'未掉落成长星')+'。':
      '本地重温中，战胜更高等级的精灵能得到更多成长星。':
     v.phase==='waiting'?'北京时间 5 月 16 日开始。':'本届已结束。'+(v.year+1)+' 年 5 月 16 日再来挑战吧，平时练习不计星。';
    action('刷新记录',()=>read());
   }
  }
  $('hint').textContent=message;
 }
 $('exit').onclick=()=>leave();
 $('mine').onclick=()=>{
  if(!here()||busy||pending||asking||!view)return;
  if(view.eggId)return leave('egg');
  if(!view.ready)return tabsTo('ranking',view.mine?.place<=100?Math.floor((view.mine.place-1)/size):0);
  if(!view.space)return leave('storage');
  asking=true;render();
 };
 for(const key of tabs)$(key).onclick=()=>tabsTo(key);
 root.addEventListener('pagehide',close,{once:true});
 if(!here()){$('hint').textContent='请回自己的精灵小屋打开成长季。';return;}
 for(const type of ['box:scenechanged','box:profile'])host.addEventListener(type,changed);
 host.addEventListener('box:logout',close);root.addEventListener('keydown',escape);
 timer=setInterval(()=>{if(here()&&!busy&&!pending&&view&&now()>=boundary())read();},500);
 read();
})(window);
