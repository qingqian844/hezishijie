// Read-only dojo ledger. A visit passes only a public opponent number and
// a bounded return location. Starting a fight still requires its own action.
(function(root){
 'use strict';
 const host=root.parent||root,api=host.BoxAPI||root.BoxAPI,app=document.getElementById('records');
 const categories=[['history','挑战记录'],['levels','等级排名'],['wins','场次排名']];
 const filters=[['all','全部'],['sent','我发起的'],['received','收到的']];
 const gifts=[['xp','经验'],['orders','密令'],['coins','盒币'],['luck','运气点'],['capsules','扭蛋币'],['hearts','快乐之心'],['pieces','藏宝图碎片']];
 const labels={won:'胜',lost:'负',draw:'平'},listeners=[];
 const query=new URLSearchParams(root.location.search),idOK=s=>typeof s==='string'&&/^[1-9]\d{6}$/.test(s);
 const natural=n=>Number.isSafeInteger(n)&&n>=0;
 const pick=(pairs,id)=>pairs.find(row=>row[0]===query.get(id))?.[0]||pairs[0][0];
 let account,server,closed=false,epoch=0,tab=pick(categories,'tab'),direction=pick(filters,'direction');
 let page=/^[1-9]\d{0,5}$/.test(query.get('page'))?Number(query.get('page')):1;
 function node(tag,cls='',text){
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(text!==undefined)n.textContent=String(text);
  return n;
 }
 function here(){
  const p=api.getProfile();
  return !closed&&idOK(account)&&String(p?.account)===account&&p?.server===server&&
   p?.scene==='meditationRoom'&&!p.visitTeamId&&(!p.visitOwner||String(p.visitOwner)===account)&&
   (!host.BoxScenes?.current||host.BoxScenes.current==='meditationRoom');
 }
 function listen(target,key,fn){
  target.addEventListener(key,fn);listeners.push(()=>target.removeEventListener(key,fn));
 }
 function stop(){
  closed=true;epoch++;
  for(const remove of listeners.splice(0))remove();
  app.replaceChildren();
 }
 function leave(data={type:'box-world-close-game'}){
  if(!here())return;
  host.postMessage(data,root.location.origin);stop();
 }
 function go(peer){
  if(!here()||peer&&!idOK(peer))return;
  const url='sparring.html?records='+tab+'&page='+page+'&direction='+direction+(peer?'&target='+peer:'');
  stop();root.location.replace(url);
 }
 function button(label,fn,cls='small',disabled=false){
  const b=node('button',cls,label);
  b.type='button';b.disabled=disabled;
  b.addEventListener('click',()=>{if(here()&&app.contains(b)&&!b.disabled)fn();});
  return b;
 }
 function valid(view){
  if(!view||view.account!==account||view.scene!=='meditationRoom'||view.server!==server||view.tab!==tab||
     !natural(view.total)||!Array.isArray(view.rows))return false;
  const history=tab==='history',size=history?5:8,start=(view.page-1)*size;
  if(view.pages!==Math.max(1,Math.ceil(view.total/size))||view.page!==Math.min(view.pages,page)||
     view.rows.length!==Math.min(size,view.total-start))return false;
  if(history?view.direction!==direction:view.total>1000||view.rank!==null&&(!natural(view.rank)||!view.rank||view.rank>view.total))return false;
  return view.rows.every((row,i)=>{
   if(!row||!history&&row.rank!==start+i+1)return false;
   if(row.hidden)return !history&&row.hidden===true&&!row.name&&!row.account&&view.rank!==row.rank;
   if(!idOK(row.account)||typeof row.name!=='string'||!row.name||!natural(row.level)||row.level<1||row.level>31)return false;
   if(!history)return (row.rank===view.rank)===(row.account===account)&&(tab!=='wins'||natural(row.wins));
   return row.account!==account&&natural(row.at)&&row.at<8640000000000000&&['duel','dojo'].includes(row.kind)&&
    typeof row.sent==='boolean'&&(direction==='all'||row.sent===(direction==='sent'))&&Object.hasOwn(labels,row.outcome)&&
    gifts.every(([field])=>natural(row.rewards?.[field]))&&
    (!Object.hasOwn(row.rewards,'wingTenths')||row.kind==='dojo'&&row.sent&&row.outcome!=='draw'&&
     row.rewards.xp>0&&row.rewards.wingTenths===row.rewards.xp);
  });
 }
 function header(){
  const bar=node('header');bar.append(node('h1','','隐卫战绩'));
  for(const [key,title] of categories){
   const b=button(title,()=>{tab=key;page=1;load();},'tab');
   b.setAttribute('aria-pressed',String(tab===key));bar.append(b);
  }
  bar.append(button('关闭战绩',()=>leave(),'dismiss'));return bar;
 }
 function line(text,action){
  const box=node('div','message',text);box.setAttribute('role','status');
  if(action)box.append(action);
  return box;
 }
 function when(at){
  const date=new Date(at+28800000),two=n=>String(n).padStart(2,'0');
  return date.getUTCFullYear()+'-'+two(date.getUTCMonth()+1)+'-'+two(date.getUTCDate())+
   ' '+two(date.getUTCHours())+':'+two(date.getUTCMinutes());
 }
 function visit(row,label){
  const b=button(label,()=>go(row.account),'visit');
  b.title='拜访'+row.name+'的道场';return b;
 }
 function match(row){
  const card=node('article'),person=node('div','who'),reward=node('div','reward');
  const name=node('b','',(row.sent?'我挑战 ':'挑战我 · ')+row.name);
  if(row.name.length>=9)name.className='long';
  name.title=name.textContent;
  person.append(name,node('small','','Lv'+row.level),node('time','',(row.kind==='dojo'?'道场':'联机')+'　'+when(row.at)));
  reward.setAttribute('aria-label','我的奖励');
  let count=0;
  for(const [field,title] of gifts)if(row.rewards[field]){
   reward.append(node('span',field,title+' +'+row.rewards[field]));count++;
  }
  if(row.rewards.wingTenths){
   reward.append(node('span','wings','勇气之翼 +'+row.rewards.wingTenths/10));count++;
  }
  if(!count)reward.append(node('span','none',row.kind==='dojo'&&!row.sent?'守方不发奖励':'本场无奖励'));
  card.append(node('span','stamp '+row.outcome,labels[row.outcome]),person,reward,visit(row,row.sent?'去看看':'回访'));
  return card;
 }
 function leader(row){
  const own=row.account===account,card=node('article',own?'mine':'');
  card.append(node('span','place '+(['','first','second','third'][row.rank]||''),row.rank));
  if(row.hidden){card.append(node('span','name','隐卫资料已隐藏'));return card;}
  const name=node('b','name',row.name);name.title=row.name;
  card.append(name,node('span','score',tab==='levels'?'Lv'+row.level:row.wins+' 胜'),
   own?node('span','visit','我'):visit(row,'去看看'));
  return card;
 }
 function show(view){
  page=view.page;
  const tools=node('nav','tools'),history=tab==='history';
  if(history){
   for(const [key,label] of filters){
    const b=button(label,()=>{direction=key;page=1;load();});
    b.setAttribute('aria-pressed',String(direction===key));tools.append(b);
   }
   tools.append(button('查好友勋章',()=>leave({type:'box-world:journey-go',rule:'challenge-wall',
    destination:'challenge',target:{account,server,scene:'meditationRoom'}})));
   tools.append(node('span','summary','共 '+view.total+' 场'));
  }else{
   tools.append(node('strong','',view.rank?'我的名次　 第 '+view.rank+' 名':'我的名次　 未进前 1000 名'));
   if(view.rank)tools.append(button('找到我',()=>{page=Math.ceil(view.rank/8);load();}));
   tools.append(node('span','summary',tab==='levels'?'按当前隐卫等级排列':'按获胜总场次排列'));
  }
  tools.append(button('刷新',load));
  const list=node('section',history?'list history':'list leaders');
  for(const row of view.rows)list.append(history?match(row):leader(row));
  const foot=node('footer');
  function turn(label,to,disabled){
   foot.append(button(label,()=>{page=to;load();},'page',disabled));
  }
  turn('首页',1,page===1);turn('上一页',page-1,page===1);
  foot.append(node('span','page-number',page+' / '+view.pages));
  turn('下一页',page+1,page===view.pages);turn('末页',view.pages,page===view.pages);
  const hint=history?'北京时间　·　只显示自己的奖励。点击对手旁的按钮可拜访道场。':
   tab==='levels'?'仅列前 1000 名。同级按经验排列，经验相同按账号排列。':
   '仅列前 1000 名。统计道场挑战和昆塔联机对战的胜场，胜场相同按账号排列。';
  const empty=line(direction==='received'?'还没有人来挑战你。':'还没有挑战记录，去其他隐卫的道场看看吧。',
   button('选择道场',()=>go(),'primary'));
  empty.classList.add('small-empty');
  app.replaceChildren(header(),tools,view.rows.length?list:empty,foot,node('p','hint',hint));
 }
 async function load(){
  if(!here())return;
  const n=++epoch;
  app.replaceChildren(header(),line('正在翻阅战绩…'));
  const url='/api/kunta/records?tab='+tab+'&page='+page+(tab==='history'?'&direction='+direction:'');
  try{
   const data=await api.request(url,{adoptProfile:false});
   if(n!==epoch||!here())return;
   if(!valid(data?.records))throw Error('战绩需要重新核对。');
   show(data.records);
  }catch(err){
   if(n!==epoch||!here())return;
   const enroll=err?.code==='KUNTA_VISIT_ENROLL';
   const action=enroll?button('前往密道',()=>leave({type:'box-world:yinwei-mission-nav',scene:'midao',view:'kunta'}),'primary'):
    button('重新读取',load,'primary');
   app.replaceChildren(header(),line(enroll?'先到密道找铁甲守卫，登记成为隐卫吧。':err?.message||'战绩暂时无法读取。',action));
  }
 }
 async function boot(){
  if(!api.getProfile()?.account)await api.requireSession();
  const p=api.getProfile();account=String(p?.account);server=p?.server;
  if(!here()){stop();return;}
  for(const event of ['pagehide','box:logout'])listen(host,event,stop);
  if(root!==host)listen(root,'pagehide',stop);
  listen(host,'box:profile',()=>{if(!here())stop();});
  listen(host,'box:scenechanged',e=>{if(!here()||e.detail?.id&&e.detail.id!=='meditationRoom')stop();});
  listen(host,'box:social',e=>{if(e.detail?.type==='social-changed')load();});
  listen(document,'visibilitychange',()=>{if(!document.hidden)load();});
  listen(root,'keydown',e=>{if(e.key==='Escape'){e.preventDefault();leave();}});
  await load();
 }
 boot().catch(()=>stop());
})(window);
