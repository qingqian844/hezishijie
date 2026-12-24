(function(root){
 'use strict';
 const host=root.parent,life=new AbortController();
 const profile=()=>host!==root&&host.BoxAPI?.getProfile?.(),initial=profile();
 const target=initial&&{account:initial.account,scene:initial.scene,server:initial.server};
 const $=id=>document.getElementById(id),status=$('status'),actions=$('actions');
 const int=v=>Number.isSafeInteger(v)&&v>=0;
 const here=p=>!!target&&p?.scene==='spiritRoom'&&target.scene===p.scene&&target.account===p.account&&
  target.server===p.server&&p.visitOwner===p.account&&!p.visitTeamId&&int(p.revision);
 const valid=()=>!closed&&here(profile())&&host.BoxScenes?.current===target.scene;
 const id='frostDrop';
 let closed=false,busy=false,sheet=null,asking=false,pending=null;
 function close(){
  if(closed)return;
  closed=true;life.abort();sheet=null;pending=null;
  root.removeEventListener('keydown',key);
  host.removeEventListener('box:logout',close);
  for(const type of ['box:profile','box:scenechanged'])host.removeEventListener(type,changed);
 }
 function leave(destination){
  if(closed)return;
  const jump=destination&&valid();
  close();
  if(host!==root)host.postMessage(jump?{type:'box-world:journey-go',rule:'summerEgg',target,destination}:
    {type:'box-world-close-game'},location.origin);
 }
 function key(e){
  if(e.key!=='Escape'||e.repeat||e.isComposing)return;
  e.preventDefault();if(asking){asking=false;draw();}else leave();
 }
 function changed(){
  if(!valid())return leave();
  if(!busy&&sheet&&profile().revision!==sheet.revision)request();
 }
 function verify(result,body){
  const {profile:p,spirits:s,serverTime}=result||{},offer=s?.summerEgg,r=offer?.claimed;
  if(!here(p)||p.revision<profile().revision||!int(serverTime)||offer?.id!==id||typeof offer.space!=='boolean'||
     typeof offer.starter!=='boolean'||offer.starter!==s.canChooseStarter||!Array.isArray(s.eggs)||
     !Array.isArray(s.owned)||!Array.isArray(s.discovered))throw Error();
  if(r!==null&&(offer.starter||r?.id!==id||!int(r.claimedAt)||r.claimedAt>serverTime||
     !int(r.expectedRevision)||r.expectedRevision>=p.revision||!int(r.server)||r.server<1||
     typeof r.eggId!=='string'||!r.eggId||typeof r.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(r.requestId)))throw Error();
  const egg=r&&s.eggs.find(e=>e.eggId===r.eggId);
  if(r&&(egg?(egg.id!==id||egg.starter!==false||!egg.manual):!s.discovered.includes(id)))throw Error();
  if(body&&(!matches(r,body)||typeof result.replayed!=='boolean'||
     !Object.keys(r).every(k=>r[k]===result.claimed?.[k])||
     !result.replayed&&(!egg||egg.startedAt!==null||egg.readyAt!==null)))throw Error();
  return {...offer,egg,revision:p.revision};
 }
 function matches(receipt,body){
  return !!receipt&&['requestId','expectedRevision','server'].every(k=>receipt[k]===body[k]);
 }
 async function request(body){
  if(!valid()||busy)return;
  busy=true;asking=false;actions.replaceChildren();status.className='';
  status.textContent=body?'正在把暑期蛋放入孵化箱…':'正在读取领取记录…';
  if(body)pending=body;
  let error='';
  try{
   const result=await root.BoxAPI.request('/api/spirits'+(body?'/action':''),{
    ...(body&&{method:'POST',body}),adoptProfile:false,signal:life.signal});
   if(!valid())return;
   const next=verify(result,body);
   if(next.revision>profile().revision)host.BoxAPI.adopt(result.profile);
   if(!valid())return;
   if(profile().revision!==next.revision)throw Error();
   sheet=next;
   if(pending&&!next.claimed)error='没有查到入库记录，请核对后重新领取。';
   pending=null;
  }catch(e){
   if(!valid())return;
   sheet=null;
   if(body&&e.status>=400&&e.status<500&&e.status!==408){
    pending=null;error=e.message||'资料有变化，请重新读取。';
   }else error=pending?'还没收到完整回执，请核对领取记录。':'暂时无法读取孵化箱。';
  }finally{busy=false;if(valid())draw(error);}
 }
 function claim(){
  if(!asking||!sheet||sheet.claimed||sheet.starter||!sheet.space)return;
  if(profile().revision!==sheet.revision)return request();
  const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  request({action:'claimSummerEgg',requestId,server:target.server,expectedRevision:sheet.revision,confirmed:true});
 }
 function button(label,fn,main=true){
  const b=document.createElement('button');b.type='button';b.textContent=label;
  if(main)b.className='main';
  b.onclick=()=>{if(valid()&&!busy&&b.isConnected)fn();};actions.append(b);
 }
 function draw(error=''){
  actions.replaceChildren();status.className=error?'bad':'';
  if(!sheet){
   status.textContent=error;
   button(pending?'核对领取记录':'重新读取',()=>request());return;
  }
  if(asking){
   status.textContent='免费领取一枚暑期蛋？\n不花盒币，不会自动孵化。';
   button('再想想',()=>{asking=false;draw();},false);button('确认领取',claim);return;
  }
  if(sheet.claimed){
   status.textContent=sheet.egg?(sheet.egg.startedAt===null?'已经领到啦！这枚蛋正在等你孵化。':
    sheet.egg.ready?'已经孵好，去孵化箱接它吧！':'正在孵化，可以去看看进度。'):'你已经领过并孵化了这枚蛋。\n可以在精灵图鉴里查看冰冰小不点。';
   button(sheet.egg?'去孵化箱':'查看精灵图鉴',()=>leave(sheet.egg?'eggs':'album'));return;
  }
  if(sheet.starter){
   status.textContent='请先选择初始精灵蛋。\n选好后再来领取，两个礼物都能拿。';
   button('选初始精灵蛋',()=>leave('starter'));return;
  }
  if(!sheet.space){
   status.textContent='仓库位置满了，整理好再来领取吧。';
   button('去精灵仓库',()=>leave('storage'));return;
  }
  status.textContent=error||'免费领一枚暑期蛋，带它去试炼吧！\n无需达到 10 级。';
  button('免费领取',()=>{asking=true;draw();});
 }
 $('leave').onclick=()=>leave();
 root.BoxSceneCounter={close};
 if(!valid()){status.textContent='请从自己的精灵小屋进入。';return;}
 root.addEventListener('keydown',key);root.addEventListener('pagehide',close,{once:true});
 host.addEventListener('box:logout',close);
 for(const type of ['box:profile','box:scenechanged'])host.addEventListener(type,changed);
 request();
})(window);
