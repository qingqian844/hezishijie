(function(root){
 'use strict';
 const host=root.parent!==root?root.parent:root,app=document.getElementById('tower-app');
 const profile=()=>host.BoxAPI.getProfile(),listeners=[];
 const guide=new URLSearchParams(root.location.search).get('guide')==='1';
 const stages=[
  ['ranch','小妞','一','xiaoniu'],['midao','铁甲守卫','二','guard'],['1','烦不怕','三','master'],['1','烦不怕','四','master'],
  ['oasis','MOMO','五','momo'],['1','烦不怕','六','master',4],['1','烦不怕','七','master'],['1','烦不怕','八','master']
 ];
 const status={locked:'未开启',available:'可接取',active:'进行中',ready:'可领奖',claimed:'已领取'};
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const listen=(target,key,fn)=>{target.addEventListener(key,fn);listeners.push(()=>target.removeEventListener(key,fn));};
 const send=data=>host.postMessage(data,root.location.origin);
 let actor,closed=false,busy=false,failed=false,retry=null,pending=false,hint=0,info='',error='',view=null,selected=0;
 const here=p=>p&&p.account===actor.account&&p.server===actor.server&&p.scene===actor.scene;
 const live=()=>{const p=profile();return !closed&&actor&&here(p)&&
  (guide?!['dada','divingroom'].includes(actor.scene):!p.visitOwner&&!p.visitTeamId);};
 const blocked=()=>!live()||busy||!!retry||failed||document.hidden;
 function stop(){
  if(closed)return;
  closed=true;for(const off of listeners.splice(0))off();
  app.replaceChildren();
 }
 function button(label,fn,cls='',disabled=false){
  const b=el('button',cls,label);
  b.type='button';b.disabled=!!disabled;
  b.addEventListener('click',()=>{if(live()&&app.contains(b)&&!b.disabled)fn();});
  return b;
 }
 function go(key){
  if(!blocked())send({type:'box-world:journey-go',rule:'saga',destination:key,target:actor});
 }
 const uint=n=>Number.isSafeInteger(n)&&n>=0;
 const receipt=(r,s)=>r?.stage===s.id&&uint(r.at)&&uint(r.xpAdded)&&r.xpAdded<=s.xp&&r.coins===s.coins&&r.feathers===s.feathers;
 function valid(v){
  if(!here(v)||typeof v.enrolled!=='boolean'||!uint(v.revision)||v.revision<(view?.revision||0)||
     !Array.isArray(v.steps)||v.steps.length!==stages.length)return false;
  return v.steps.every((s,i)=>{
   const after=stages[i][4]??i,prior=!after||v.steps[after-1]?.status==='claimed',available=v.enrolled&&prior;
   if(s?.id!==i+1||s.after!==after||s.scene!==stages[i][0]||s.npc!==stages[i][1]||
      ![s.title,s.goal,s.place,s.description].every(v=>typeof v==='string'&&v)||
      ![s.xp,s.coins,s.feathers,s.count].every(uint)||s.need!==(i===0?2:1)||s.count>s.need||
      !Object.hasOwn(status,s.status)||available===(s.status==='locked'))return false;
   if(s.status==='claimed')return s.count===s.need&&receipt(s.receipt,s);
   return s.receipt===null&&(s.status==='ready'?s.count===s.need:s.status==='active'?s.count<s.need:s.count===0);
  });
 }
 function adopt(result,body){
  const v=body?result?.saga:result,s=body&&v?.steps?.[body.stage-1];
  if(!valid(v)||body&&(v.revision<=body.expectedRevision||
    (body.action==='startSaga'?!['active','ready','claimed'].includes(s.status):
    s.status!=='claimed'||!receipt(result.sagaReceipt,s)||s.receipt.xpAdded!==result.sagaReceipt.xpAdded||
    s.receipt.at!==result.sagaReceipt.at||!here(result.profile)||!uint(result.profile.revision)||
    !uint(result.profile.coins)||result.profile.visitOwner||result.profile.visitTeamId)))throw Error('任务回执尚未核对。');
  if(body?.action==='claimSaga'&&result.profile.revision>=profile().revision)host.BoxAPI.adopt(result.profile);
  if(!live())return;
  view=v;
  if(!selected){
   const open=v.steps.filter(s=>!['locked','claimed'].includes(s.status));
   const nearest=open.filter(s=>!guide&&s.scene===actor.scene);
   const pick=list=>list.find(s=>s.status==='ready')||list.find(s=>s.status==='active')||list[0];
   selected=!guide&&actor.scene==='oasis'?5:(pick(nearest)||pick(open)||v.steps.find(s=>s.scene===actor.scene)||v.steps.at(-1)).id;
  }
  if(body){selected=body.stage;info=body.action==='startSaga'?'任务已接取，出发吧！':'已领取奖励，进度已保存。';}
  failed=false;retry=null;
 }
 async function sync(body=null,message=''){
  if(!live()||busy||retry&&retry!==body)return;
  const readingAt=hint;
  busy=true;pending=false;error=message;info='';render();
  let refresh='';
  try{
   const result=await host.BoxAPI.request(body?'/api/kunta/action':'/api/kunta/saga',
    body?{method:'POST',body,adoptProfile:false}:{adoptProfile:false});
   if(live())adopt(result,body);
  }catch(err){
   if(!live())return;
   if(body&&err.status>=400&&err.status<500){
    retry=null;refresh=err.message||'任务已变化，请核对最新进度。';
   }else{
    failed=true;retry=body;
    error=body?'结果尚未确认，请核对后继续。':'未能读取最新进度，请重试。';
   }
  }finally{
   busy=false;
   if(live()){
    // A push may cross a read or precede our own POST reply. Refresh at most once per newer hint.
    if(refresh||!failed&&(pending||hint>Math.max(view?.revision??0,readingAt)))sync(null,refresh);
    else render();
   }
  }
 }
 function update(){
  if(!live()||retry||failed)return;
  if(busy)pending=true;
  else sync();
 }
 function act(s){
  if(guide||blocked()||s.scene!==actor.scene||!['available','ready'].includes(s.status))return;
  let requestId;
  try{
   requestId=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  }catch{error='无法生成操作编号，请使用安全连接重试。';render();return;}
  sync({action:s.status==='available'?'startSaga':'claimSaga',stage:s.id,scene:s.scene,server:actor.server,
    requestId,expectedRevision:view.revision});
 }
 function actions(s){
  const row=el('div','actions'),link=(text,key)=>row.append(button(text,()=>go(key),'primary',blocked()));
  if(!view.enrolled)link('前往密道','midao');
  else if(s.status==='locked')row.append(button('查看前置任务',()=>select(s.after),'',busy));
  else if(s.status==='claimed'){
   const open=view.steps.filter(step=>step.status!=='claimed'&&step.status!=='locked');
   const routes=open.filter(step=>step.after===s.id);
   if(!open.length)row.append(el('strong','finish','全部任务已完成！'));
   else for(const next of routes.length?routes:open){
    if(next.scene===actor.scene&&!guide||next.status==='active'||s.id>=4)
     row.append(button('查看'+next.title,()=>select(next.id),'primary',blocked()));
    else link('前往'+next.place,next.scene);
   }
  }else if(s.status==='active'){
   if(s.id===1)link('打开好友册','friends');
   if(s.id===2){link('道场切磋','sparring');link('好友对战','duels');}
   if(s.id===3)link('前往沙漠','desert');
   if(s.id===4)link('前往码头','pier');
   if(s.id===5){link('风沙怪算术战','sand');link('去沙漠领帽','desert');}
   if(s.id===6){link('前往火焰山','volcano');link('去码头乘船','quay');}
   if(s.id===7)link(actor.scene==='7'?'人工降雨':'前往湿地','rain');
   if(s.id===8){
    if(guide&&actor.scene==='forest')link('丛林捕鸟','bird');
    else if(!['matou','beach','dinosaur','stonehenge','tribe','mouth','jurassicForest'].includes(actor.scene))link('去码头乘船','quay');
    else row.append(button(actor.scene==='matou'?'去坐哒哒号':'沿路标前行',()=>send({type:'box-world-close-game'}),'primary',blocked()));
   }
  }else if(guide||s.scene!==actor.scene)link(s.scene===actor.scene?'找'+s.npc:'前往'+s.place,s.scene);
  else row.append(button(s.status==='available'?'开始任务':'领取奖励',()=>act(s),'primary',blocked()));
  return row;
 }
 function select(id){selected=id;info='';render();}
 function chapter(s,i){
  const cls='chapter '+s.status+(s.id===selected?' current':'');
  const tab=button('',()=>select(s.id),cls,busy||!!retry);
  tab.setAttribute('aria-label',s.title);tab.setAttribute('aria-pressed',String(s.id===selected));
  tab.append(el('span','num',stages[i][2]),el('strong','',s.title),el('span','sub',status[s.status]));
  return tab;
 }
 function detail(s){
  const page=el('section','page'),who=el('div','who'),route=el('div','route');
  who.append(el('div','portrait '+stages[s.id-1][3]),el('b','',s.npc));
  route.append(el('span','',s.place),el('h2','',s.title),el('span','badge '+s.status,status[s.status]));
  const bar=el('div','bar'),meter=el('div','meter');
  const fill=el('i');fill.style.width=s.count/s.need*100+'%';meter.append(fill);
  bar.append(el('strong','',s.goal),meter,el('span','count',s.count+' / '+s.need));
  const gift=el('div','gift');
  gift.append(el('b','',s.receipt?'已领取':'任务奖励'),el('span','','隐卫经验 +'+(s.receipt?.xpAdded??s.xp)),
   el('span','','盒币 +'+s.coins));
  if(s.feathers)gift.append(el('span','','流星羽毛 × '+s.feathers));
  const note=!view.enrolled?'先去密道找铁甲守卫，选择「我想当隐卫」并完成登记。':
   s.status==='locked'?'先完成「'+view.steps[s.after-1].title+'」并领取奖励。':
   s.receipt?s.id===4?'巧借东风和火烧赤壁可分别接取，不必按顺序。':'重新查看不会再次发放奖励。':
   s.status==='available'&&s.scene!==actor.scene?'到'+s.place+'找'+s.npc+'接取任务。':
   (s.status==='ready'?'现在':'完成后')+(s.scene===actor.scene?'找':'回'+s.place+'找')+s.npc+'领取奖励。';
  page.append(who,route,bar,el('p','desc',s.description),gift,el('p','note',note),actions(s));
  return page;
 }
 function render(){
  if(!live())return;
  const scroll=el('article','scroll'),foot=el('footer'),notice=el('p',error?'error':'info',
   busy?'正在核对进度……':error||info||(guide?'宝典只指路，找委托人接任务和领奖。':'任务奖励按本服规则结算'));
  notice.setAttribute('role','status');
  scroll.append(el('h1','','大闹三国'),el('p','ribbon','体 验 任 务'));
  if(view){
   const tabs=el('nav');tabs.append(...view.steps.map(chapter));
   scroll.append(tabs,detail(view.steps[selected-1]));
  }else scroll.append(el('p','empty',error||'正在展开任务卷……'));
  foot.append(button('返回场景',()=>send({type:'box-world-close-game'})),notice,
   button(retry?'核对结果':'更新进度',()=>sync(retry),retry?'primary':'',busy));
  scroll.append(foot);app.replaceChildren(scroll);
 }
 async function boot(){
  try{
   if(!profile()?.account)await host.BoxAPI.requireSession();
   if(closed)return;
   const p=profile();actor={account:p.account,server:p.server,scene:p.scene};
   if(!live()||!guide&&!stages.some(([room])=>actor.scene===room))throw Error();
   await sync();
  }catch{if(!closed)app.replaceChildren(el('p','empty','请在牧场、密道、中央车站或绿洲打开任务卷。'));}
 }
 root.BoxSaga=Object.freeze({close:stop});
 listen(host,'box:profile',()=>{if(actor&&!live())stop();});
 listen(host,'box:scenechanged',e=>{if(actor&&(e.detail?.id??e.detail?.scene)!==actor.scene)stop();});
 listen(host,'box:logout',stop);listen(root,'pagehide',stop);
 if(host!==root)listen(host,'pagehide',stop);
 listen(host,'box:social',e=>{
  if(e.detail?.type==='social-changed'&&(!view||view.steps[0].status==='active'||busy&&view.steps[0].status==='available'))update();
 });
 listen(host,'box:kunta-updated',e=>{
  const v=e.detail;
  if(!live()||v?.account!==actor.account||!uint(v.revision)||v.revision<=Math.max(view?.revision||0,hint))return;
  hint=v.revision;
  if(!busy)update();
 });
 listen(document,'visibilitychange',()=>{if(!document.hidden&&live()&&!busy&&!retry)sync();});
 boot();
})(window);
