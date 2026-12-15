(function(root){
 'use strict';
 let profile={},settings={},layer=null,panel=null,state=null,revision=0,request=null,claimId=null,claimPending=null,timer=null,listening=false,boundAccount='',latestTime=-1,notice='';
 const tracks=new Map(),lessons=new Set(['hatch','bag','battle']);
 const bonuses=new Map();
 function celebrate(value){
  const receipt=value?.receipt;
  if(!receipt||value.replayed||bonuses.has(receipt.receiptId))return;
  const banner=make('div','spirit-lesson-winnings');
  banner.setAttribute('role','status');
  const icon=(src,name,count)=>{
   const image=make('img','');image.src='/legacy/UI/spirit-learning/'+src;image.alt=name;
   const row=make('span','');row.append(image,make('b','','+'+count));banner.append(row);
  };
  icon('coins-v1.png','盒币',receipt.coins);
  const icons={leaf:'leaf-v1.svg',spring:'spring-v1.svg',vitality:'pink-bottle-native-v1.png'};
  for(const item of receipt.items||[receipt.item]){
   if(item&&Object.hasOwn(icons,item.id))icon(icons[item.id],item.name,item.count);
  }
  document.body.append(banner);
  bonuses.set(receipt.receiptId,{banner,timer:setTimeout(()=>{
   banner.remove();bonuses.delete(receipt.receiptId);
  },3000)});
 }
 const actor=()=>String(root.BoxAPI?.getProfile?root.BoxAPI.getProfile()?.account||'':profile.account||'');
 const make=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
 const button=(label,fn)=>{const el=make('button','',label);el.type='button';el.setAttribute('aria-label',label);el.addEventListener('click',e=>{e.stopPropagation();fn();});return el;};
 function accept(value,account){
  if(actor()!==account||String(value?.profile?.account||'')!==account||!value.spiritLearning)return false;
  const actual=root.BoxAPI.getProfile?.(),oldRevision=actual?.account===account?actual.revision:undefined;
  if(Number.isInteger(oldRevision)&&Number.isInteger(value.profile.revision)&&value.profile.revision<oldRevision)return false;
  const stamp=Number(value.serverTime);if(Number.isFinite(stamp)&&stamp<latestTime)return false;
  root.BoxAPI.adopt(value.profile);
  // Equal-time overlapping replies cannot rewind this one-time task.
  const next=value.spiritLearning;state={...next,completed:Math.max(state?.completed||0,next.completed||0),claimed:!!(state?.claimed||next.claimed)};
   for(const session of next.sessions||[]){
    const row=tracks.get(session.lesson);
    if(session.paid&&row?.id===session.id)row.paid=true;
   }
  if(state.claimed)state.canClaim=false;if(Number.isFinite(stamp))latestTime=stamp;return true;
 }
 async function read(){
  const account=actor(),view=revision;if(!account)return false;
  if(request?.account===account&&request.view===view)return request.promise;
  const pending={account,view,promise:null};request=pending;
  pending.promise=root.BoxAPI.request('/api/spirits/learning',{adoptProfile:false}).then(value=>{if(view===revision&&actor()===account&&accept(value,account))render();return value;})
   .catch(error=>{if(view===revision&&actor()===account&&panel)render(error.message);return null;}).finally(()=>{if(request===pending)request=null;});return pending.promise;
 }
 function close(){revision++;request=null;clearInterval(timer);timer=null;layer?.remove();layer=null;panel=null;}
 function clearTracks(){
   for(const {banner,timer} of bonuses.values()){banner.remove();clearTimeout(timer);}
   bonuses.clear();
   for(const row of tracks.values()){clearTimeout(row.retryTimer);clearTimeout(row.finishTimer);}
   tracks.clear();
 }
 function reset(){close();clearTracks();claimId=null;claimPending=null;state=null;latestTime=-1;notice='';boundAccount=actor();}
 function open(){
  if(boundAccount!==actor())reset();if(!actor())return;settings.stopMovement?.();close();layer=make('div','spirit-learning-layer');layer.id='spiritLearningLayer';panel=make('section','spirit-learning-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-label','好好学习');layer.append(panel);(document.getElementById('mapContainer')||document.body).append(layer);layer.addEventListener('click',e=>e.stopPropagation());layer.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape')close();});render();read();timer=setInterval(read,3000);
 }
 function render(error=''){
  if(!panel)return;panel.replaceChildren();const dismiss=button('关闭',close);dismiss.className='spirit-learning-close';dismiss.setAttribute('aria-label','关闭精灵任务');dismiss.title='关闭精灵任务';panel.append(make('h2','','精灵任务'),dismiss,make('strong','spirit-learning-ribbon','好好学习'),make('p','spirit-learning-intro','精灵攻略会教你怎么玩精灵，要好好学习哦！'));
  const lesson=button('',()=>{close();root.BoxCompanions?.openGuide();});lesson.setAttribute('aria-label','观看1个精灵动画');lesson.className='spirit-learning-lesson';const icon=make('img','spirit-learning-scroll');icon.src='/legacy/UI/spirit-learning/scroll-v1.png';icon.alt='';lesson.append(icon,make('span','spirit-learning-lesson-label','观看1个精灵动画'),make('span','spirit-learning-progress','已完成 '+(state?.completed||0)+'/1'));
  const original=state?.claimed&&state.reward?.item===null;
  const rewards=make('div','spirit-learning-reward');rewards.setAttribute('aria-label',original?'已领取：100盒币':'任务奖励：100盒币、精灵活力瓶1瓶');
  const coins=make('div','spirit-learning-coins'),coinIcon=make('img','');coinIcon.src='/legacy/UI/spirit-learning/coins-v1.png';coinIcon.alt='盒币';coins.append(coinIcon,make('span','','×100'));
  rewards.append(coins);
  if(!original){
   const bottle=make('div','spirit-learning-bottle'),bottleIcon=make('img','');
   bottleIcon.src='/legacy/UI/spirit-learning/pink-bottle-native-v1.png';bottleIcon.alt='精灵活力瓶';bottle.title='精灵活力瓶：HP +40，MP +20';
   bottle.append(bottleIcon,make('span','','×1'));rewards.append(bottle);
  }
  panel.append(lesson,make('h3','','任务奖励'),rewards,make('p','spirit-learning-note',original?'旧版任务已领取100盒币。':'精灵活力瓶可在精灵背包或战斗中使用。'));
  const claim=button(state?.claimed?'已经领取':claimPending?'正在领取……':'完成任务',claimReward);claim.disabled=!state?.canClaim||!!claimPending;claim.className='spirit-learning-claim';panel.append(claim);
  if(error||notice)panel.append(make('p','spirit-learning-error',error||notice));if([...tracks.values()].some(row=>row.failed))panel.append(button('重新同步教学',retryTutorial));
 }
 async function claimReward(){
  if(!state?.canClaim||claimPending)return false;const account=actor();if(!account)return false;claimId??=root.crypto.randomUUID();const pending={account,id:claimId};claimPending=pending;render();
  try{const value=await root.BoxAPI.request('/api/spirits/learning/action',{method:'POST',body:{action:'claim',requestId:pending.id},adoptProfile:false});if(actor()!==account||claimPending!==pending)return false;
   if(accept(value,account)){claimId=null;celebrate(value);if(root.BoxCompanions?.visible)root.BoxCompanions.refresh?.();notice=value.message||'';return true;}return false;
  }catch(error){if(actor()===account&&claimPending===pending){notice=error.message||'领取失败，请重试';await read();}return false;}
  finally{if(claimPending===pending){claimPending=null;render();}}
 }
 const current=row=>actor()===row.account&&tracks.get(row.lesson)===row;
 function failTrack(row){
  if(!current(row))return;row.failed=true;row.attempts++;notice='教学进度尚未同步，请稍后重试。';render();
  if(row.attempts<=3)row.retryTimer=setTimeout(()=>{row.retryTimer=null;drain(row);},Math.min(2000,250*2**(row.attempts-1)));
 }
 function progress(row,value){
  const session=value.spiritLearning?.sessions?.find(s=>s.lesson===row.lesson&&s.id===row.id);
  if(session){
   row.ack=Math.max(row.ack,session.step);
   row.paid=!!(row.paid||session.paid);
   row.total=session.total;
   if(Number.isFinite(session.readyAt)&&Number.isFinite(value.serverTime))
    row.finishAt=Date.now()+Math.max(0,session.readyAt-value.serverTime);
  }
  accept(value,row.account);
 }
 // Seeing a guide card or skipping a lesson never sends a reward request.
 // Wait for the final ordered acknowledgement and the server's time gate.
 async function settle(row){
  if(!row.watched||row.paid||row.ack!==row.total||!Number.isFinite(row.finishAt)||row.finishTimer)return;
  const remaining=row.finishAt-Date.now();
  if(remaining>0){
   row.finishTimer=setTimeout(()=>{row.finishTimer=null;row.finishAt=0;drain(row);},remaining+50);
   return;
  }
  const value=await root.BoxAPI.request('/api/spirits/learning/action',{method:'POST',body:{action:'finish',sessionId:row.id},adoptProfile:false});
  if(!current(row))return;
  if(value?.receipt?.lesson!==row.lesson||String(value?.profile?.account||'')!==row.account)throw Error('missing lesson receipt');
  row.paid=true;
  if(accept(value,row.account))celebrate(value);
  if(root.BoxCompanions?.visible)root.BoxCompanions.refresh?.();
 }
 async function drain(row){
  if(!current(row)||row.running)return;clearTimeout(row.retryTimer);row.retryTimer=null;row.running=true;
  try{
   if(!row.id){const value=await root.BoxAPI.request('/api/spirits/learning/action',{method:'POST',body:{action:'begin',lesson:row.lesson},adoptProfile:false});if(!current(row))return;row.id=value.sessionId;if(!row.id)throw Error('missing session');
    progress(row,value);
   }
   while(current(row)&&row.pending.length){const index=row.pending[0];if(index<=row.ack){row.pending.shift();continue;}
    const value=await root.BoxAPI.request('/api/spirits/learning/action',{method:'POST',body:{action:'step',sessionId:row.id,index},adoptProfile:false});if(!current(row))return;row.ack=index;row.pending.shift();progress(row,value);
   }
   if(current(row))await settle(row);
   if(current(row)){row.failed=false;row.attempts=0;if(![...tracks.values()].some(r=>r.failed))notice='';render();}
  }catch(error){failTrack(row);}
  finally{row.running=false;if(current(row)&&!row.failed&&row.pending.length)drain(row);}
 }
 function begin(lesson,collectOnly=false){
  const account=actor();if(!account||!lessons.has(lesson))return;if(boundAccount!==account)reset();let row=tracks.get(lesson);
  if(!row){row={account,lesson,id:null,ack:0,pending:[],running:false,failed:false,attempts:0,retryTimer:null};tracks.set(lesson,row);}if(collectOnly===true&&unpaid(lesson))row.watched=true;row.attempts=0;drain(row);
 }
 function step(lesson,index){
  const row=tracks.get(lesson);
  if(!row||!current(row)||!Number.isInteger(index)||index<1)return;
  if(index===(lesson==='hatch'?10:5))row.watched=true;
  if(index>row.ack&&!row.pending.includes(index))row.pending.push(index);
  drain(row);
 }
 function unpaid(lesson){
  return state?.sessions?.find(s=>s.lesson===lesson&&s.step===s.total&&!s.paid&&!tracks.get(lesson)?.paid);
 }
 function collect(lesson){
  if(actor()!==boundAccount||!unpaid(lesson))return;
  begin(lesson,true);
 }
 function paid(lesson){
  return actor()===boundAccount&&!!(tracks.get(lesson)?.paid||state?.sessions?.some(s=>s.lesson===lesson&&s.paid));
 }
 function retryTutorial(){for(const row of tracks.values()){row.attempts=0;drain(row);}}
 function init(options={}){
  settings={...settings,...options};profile=options.profile||root.BoxAPI?.getProfile?.()||profile;if(boundAccount!==actor())reset();boundAccount=actor();if(listening)return;listening=true;
  root.addEventListener('box:profile',e=>{if(boundAccount!==actor())reset();profile=e.detail||profile;});root.addEventListener('box:scenechanged',()=>{close();clearTracks();});root.addEventListener('pagehide',()=>{close();clearTracks();});
 }
 root.BoxSpiritLearning={init,open,close,begin,step,read,claimReward,retryTutorial,unpaid,paid,collect,get visible(){return !!layer;}};
})(window);
