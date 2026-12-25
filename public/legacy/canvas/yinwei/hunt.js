import {huntRules,archer,aim,threat} from './hunt-field.mjs?v=video-357';

// Only movement and animation are local. An arrow, hit, result and prize all
// come back together in one authoritative Kunta response.
(function(root){
 'use strict';
 const R=huntRules;
 const host=root.parent!==root?root.parent:root,app=document.getElementById('tower-app');
 const profile=()=>host.BoxAPI.getProfile(),listeners=[];
 const listen=(target,key,fn)=>{target.addEventListener(key,fn);listeners.push(()=>target.removeEventListener(key,fn));};
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const pic=(src,alt,cls)=>{const img=el('img',cls);img.src='assets/'+src+'.svg';img.alt=alt;img.draggable=false;return img;};
 const prizes=[['zhangxiu','张绣'],['xushu','徐庶']];
 let owner,server,closed=false,busy=false,failed=false,retry=null,error='',hint=-1,serial=0;
 let k=null,view='notice',lane=2,confirm=false,lastTime=0,clock=0,wake=0,flight=null;
 const live=()=>{
  const p=profile();
  return !closed&&owner&&p?.account===owner&&p.server===server&&p.scene==='9'&&!p.visitOwner&&!p.visitTeamId;
 };
 const blocked=()=>!live()||busy||!!retry||failed||document.hidden;
 const field=()=>k?.hunt?.status==='active'?k.hunt:null;
 const time=()=>lastTime+Math.max(0,performance.now()-clock);
 const post=data=>host.postMessage(data,root.location.origin);
 const close=()=>post({type:'box-world-close-game'});
 function button(name,fn,cls='',disabled=false){
  const b=el('button',cls,name);
  b.type='button';b.disabled=!!disabled;
  b.addEventListener('click',e=>{if(live()&&app.contains(b)&&!b.disabled)fn(e);});
  return b;
 }
 function stop(){
  if(closed)return;
  closed=true;serial++;root.clearTimeout(wake);
  for(const remove of listeners.splice(0))remove();
  app.replaceChildren();
 }
 function heartLimit(b){return b.envoyUntil===undefined?R.hearts:R.envoyHearts;}
 function validHearts(b){
  const max=heartLimit(b);
  if(b.envoyUntil!==undefined&&(!Number.isSafeInteger(b.envoyUntil)||!Number.isSafeInteger(b.startedAt)||b.envoyUntil<=b.startedAt))return false;
  if(!Number.isSafeInteger(b.hearts)||b.hearts<0||b.hearts>max||max-b.hearts>b.turn||R.hp-b.hp>b.turn)return false;
  if(b.status==='active')return !b.receipt;
  return b.receipt?.envoyHeart===(max===R.hearts?undefined:max-R.hearts);
 }
 function validReceipt(b){
  const r=b.receipt;
  if(!r||r.kind!=='hunt'||r.outcome!==b.status||r.id!=='hunt:'+b.id||
    r.shots!==b.turn||r.hits!==R.hp-b.hp)return false;
  if(b.status!=='won')return !r.mask&&!r.maskResult;
  if(b.hp!==0||!b.hearts||r.shots<R.hp)return false;
  return r.maskResult==='won'?prizes.some(([key,name])=>r.mask?.itemId==='mask:'+key&&r.mask.name===name+'面具'):
   !r.mask&&['complete','miss'].includes(r.maskResult);
 }
 function adopt(result,body){
  const v=result?.kunta,b=v?.hunt;
  const range=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
  if(!Number.isSafeInteger(result?.serverTime)||v===null&&(k||body)||
     v!==null&&(!v||v.account!==owner||!Number.isSafeInteger(v.revision)||v.revision<(k?.revision??0)||
     !v.dojo||!Array.isArray(v.bag))||body&&!b||b&&(!b.id||b.scene!=='9'||
     !range(b.turn,R.arrows)||!range(b.lane,4)||!range(b.target,4)||!range(b.hp,R.hp)||!validHearts(b)||
     !Number.isSafeInteger(b.nextAt)||!Number.isSafeInteger(b.expiresAt)||
     !['active','won','lost','abandoned','expired','scope-left'].includes(b.status)||
     (b.status==='active'?(b.server!==server||!b.hp||!b.hearts||b.turn>=R.arrows||b.expiresAt<=result.serverTime):
      !validReceipt(b))))throw Error('战况尚未核对，请重新读取。');
  const was=field(),changed=was?.id!==b?.id||was?.turn!==b?.turn;
  k=v;lastTime=result.serverTime;clock=performance.now();
  if(field()){
   if(changed){lane=b.lane;confirm=false;}
   view='field';
  }else if(b&&(was||body)){view='receipt';confirm=false;}
  failed=false;retry=null;
 }
 async function sync(body=null,reason=''){
  if(!live()||busy||(retry&&retry!==body))return;
  const n=++serial;
  busy=true;error=reason;
  if(!flight)render();
  try{
   const result=await host.BoxAPI.request('/api/kunta'+(body?'/action':''),{adoptProfile:false,...body?{method:'POST',body}:{}});
   if(!live()||n!==serial)return;
   if(flight)await flight;
   if(!live()||n!==serial)return;
   adopt(result,body);
   if(!body&&hint>(k?.revision??0))throw Error('战况已变化，请重新读取。');
  }catch(err){
   if(!live()||n!==serial)return;
   error=err.message||'未收到战况。';
   if(!body)failed=true;
   else if(!err.status||err.status>=500)retry=body;
   else{
    // A definitive rejection (including a stale turn) needs a fresh snapshot.
    busy=false;flight=null;retry=null;confirm=false;
    return sync(null,error);
   }
  }finally{
   if(live()&&n===serial){
    busy=false;flight=null;
    if(body&&!retry&&hint>(k?.revision??0))sync();else render();
   }
  }
 }
 function act(action,extra={},animate){
  if(blocked()||!k)return;
  try{
   const requestId=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
   if(animate&&!root.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)flight=animate();
   sync({action,requestId,expectedRevision:k.revision,...extra});
  }catch{error='无法准备挑战，请重新打开招募帖。';render();}
 }
 function change(next){if(!blocked()){view=next;error='';render();}}
 function move(i){
  const b=field();
  if(!b||blocked()||confirm||i<0||i>4||Math.abs(i-b.lane)>1)return;
  if(time()>=b.expiresAt)return sync();
  lane=i;render();
 }
 function shoot(x,y){
  const b=field();
  if(!b||blocked()||confirm||time()<b.nextAt)return;
  if(time()>=b.expiresAt)return sync();
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>=R.width||y<0||y>=R.height)return;
  act('huntArrow',{huntId:b.id,turn:b.turn,lane,x,y},()=>{
   const stage=app.querySelector('.range'),arrow=el('i','arrow'),dx=x-archer(lane),dy=y-246;
   arrow.style.left=archer(lane)+'px';arrow.style.top='246px';
   arrow.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
   const shaft=el('i','shaft');shaft.style.width=Math.hypot(dx,dy)+'px';
   arrow.append(shaft);stage.append(arrow);stage.classList.add('firing');
   return new Promise(resolve=>{root.clearTimeout(wake);wake=root.setTimeout(resolve,210);});
  });
 }
 function stand(){
  const panel=el('section','notice'),copy=el('article','copy'),strip=el('div','masks'),actions=el('footer');
  panel.append(el('div','medallion','讨'),pic('hunt/huaxiong','华雄','portrait'),copy);
  const guide=view==='guide',envoy=k?.dojo?.envoyUntil>time();
  copy.append(el('span','seal',guide?(envoy?'密使助阵 · 多一颗心':'弓 手 兵 法'):'巴拉布市长 · 英雄帖'),el('h1','',guide?'大战华雄':'招募勇士'));
  if(!k){
   copy.append(el('p','','华雄来袭，昆塔堂广招隐卫！先到密道找铁甲守卫，创建自己的昆塔，再来应战吧。'));
  }else if(guide){
   copy.append(el('p','rules','① 用 ← → 或点脚下的路牌，每箭可左右挪一步。避开红色的箭雨，否则失去一颗心。'),
    el('p','rules','② 点华雄射箭，或按空格瞄准射击。'+R.arrows+' 箭内命中 '+R.hp+' 次即胜。'+(envoy?'本场四颗心':'三颗心，密使多一颗')+'，用完或超时则败。'));
  }else{
   copy.append(el('p','','华雄正向盒子世界逼近！各路隐卫，带上你的弓箭，来昆塔山洞应战吧！'));
  }
  for(const [key,name] of prizes){
   const got=k?.bag.some(item=>item.itemId==='mask:'+key);
   const card=el('div','mask'+(got?' earned':''));
   card.append(pic('kunta-equipment-v1/mask-'+key,'',''),el('strong','',name+'面具'),el('small','',got?'已收集':'待收集'));strip.append(card);
  }
  copy.append(strip);
  if(k){
   const complete=strip.querySelectorAll('.earned').length===prizes.length;
   copy.append(el('p','note',complete?'这两副面具已经集齐，继续挑战不会重复发放。':
    '每胜有 1/3 机会得到一副未收集的面具。'+(k.hunt?.misses>=2?'下次胜利必得！':'两胜未得，下次胜利必得。')));
   if(k.busy)copy.append(el('p','warn','请先完成正在进行的昆塔对战。'));
   else if(guide)copy.append(el('p','cost',(k.dojo.energy<R.energy?'精力不足：':'精力 ')+k.dojo.energy+'　·　开战消耗 '+R.energy+'　·　限时 '+(R.expiry/60000)+' 分钟'));
   actions.append(guide?button('开始挑战',()=>act('startHunt'),'primary',blocked()||k.busy||k.dojo.energy<R.energy):
    button('马上擒贼',()=>change('guide'),'primary',blocked()||k.busy));
  }else actions.append(button('前往密道',()=>post({type:'box-world:yinwei-mission-nav',scene:'midao',view:'kunta'}),'primary',blocked()));
  actions.append(button(guide?'返回招募帖':'返回山洞',guide?()=>change('notice'):close));
  copy.append(actions,el('small','foot','挑战数值与面具掉落规则为本地重建'));return panel;
 }
 function arena(b){
  const panel=el('section','battle'),top=el('header'),stage=el('div','range'),status=el('footer','controls'),q=aim(b),danger=threat(b);
  const max=heartLimit(b),hearts=el('span',max>R.hearts?'heart envoy':'heart','♥'.repeat(b.hearts)+'♡'.repeat(max-b.hearts));
  hearts.setAttribute('aria-label',(max>R.hearts?'密使加成，':'')+'剩余 '+b.hearts+' / '+max+' 颗心');
  top.append(el('h1','','大战华雄'),el('strong','hp','华雄  '+b.hp+' / '+R.hp),
   hearts,el('strong','','余箭 '+(R.arrows-b.turn)),
   el('span','clock',clockText(b)),button('退出挑战',()=>{if(!blocked()){confirm=true;render();}},'minor',blocked()||confirm));
  stage.style.width=R.width+'px';stage.style.height=R.height+'px';
  for(const which of ['far','near','sun','flag one','flag two'])stage.append(el('i',which));
  const locked=blocked()||confirm||time()<b.nextAt;
  const sky=button('',event=>shoot(Math.floor(event.offsetX),Math.floor(event.offsetY)),'sky',locked);
  sky.tabIndex=-1;sky.setAttribute('aria-label','瞄准战场');
  const foe=button('',()=>shoot(q.x,q.y),'target',locked);
  foe.setAttribute('aria-label','瞄准华雄射箭');foe.style.left=q.x+'px';foe.style.top=q.y+'px';
  foe.append(pic('hunt/huaxiong','华雄',''));stage.append(sky,foe);
  const self=el('canvas','self');self.width=177;self.height=140;self.style.left=archer(lane)+'px';
  if(!root.BoxKuntaCard.paintMask(self,k.loadout?.mask,k.capMask))root.BoxKuntaAppearance.draw(self,k.avatar);
  stage.append(self);
  for(let i=0;i<5;i++){
   const bad=danger.includes(i),off=Math.abs(i-b.lane)>1;
   const mark=button((bad?'箭雨':'安全')+(lane===i?' · 我':''),()=>move(i),'lane '+(bad?'hot':'safe')+(i===lane?' selected':''),blocked()||off||confirm);
   mark.setAttribute('aria-label','第 '+(i+1)+' 路 · '+(bad?'箭雨':'安全'));mark.setAttribute('aria-pressed',String(i===lane));
   mark.style.left=archer(i)+'px';stage.append(mark);
  }
  const text=el('div','advice');
  text.setAttribute('aria-live','polite');
  text.append(el('strong',danger.includes(lane)?'risk':'ok',danger.includes(lane)?'快躲开！左右移动到安全路。':'已躲开箭雨，点华雄射箭！'),
   el('small','',b.last?('上一箭'+(b.last.hit?'命中':'射偏')+' · '+(b.last.hurt?'受伤 −1':'成功躲避')):'也可用方向键移动，空格键射箭。'));
  status.append(button('← 左移',()=>move(lane-1),'',blocked()||confirm||lane===0||lane<b.lane),
   text,button('右移 →',()=>move(lane+1),'',blocked()||confirm||lane===4||lane>b.lane));
  panel.append(top,stage,status);return panel;
 }
 function clockText(b){
  const t=Math.max(0,Math.ceil((b.expiresAt-time())/1000));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
 }
 function schedule(b){
  if(blocked()||b!==field())return;
  const now=time(),ms=b.expiresAt-now;
  if(ms<=0){sync();return;}
  const clockTextNode=app.querySelector('.clock');
  if(clockTextNode)clockTextNode.textContent=clockText(b);
  const cool=b.nextAt-now;
  wake=root.setTimeout(()=>{
   if(blocked()||b!==field())return;
   if(time()>=b.expiresAt)sync();
   else{
    // Unlock the bow in place: rebuilding the lane controls here could eat
    // a tap that started just before the cooldown ended.
    if(!confirm&&cool>0&&time()>=b.nextAt){
     for(const button of app.querySelectorAll('.sky,.target'))button.disabled=false;
    }
    schedule(b);
   }
  },Math.min(ms,1000,cool>0?cool:1000));
 }
 function receipt(b){
  const r=b.receipt,won=b.status==='won';
  const p=el('section','result'),note=r.maskResult==='won'?'获得'+r.mask.name+'，已放进隐卫背包。':
   r.maskResult==='miss'?(b.misses>=2?'下次胜利必得一副面具！':'这次没有掉落面具，再接再厉！'):
   won?'两副面具都已收集。':'重新挑战需消耗 '+R.energy+' 精力。';
  p.append(el('h1','',{won:'击败华雄！',lost:'惜败华雄',expired:'挑战超时',abandoned:'已退出挑战','scope-left':'已离开山洞'}[b.status]),
   el('p','','射出 '+r.shots+' 箭　·　命中 '+r.hits+' 次'));
  if(r.envoyHeart)p.append(el('small','hunt-benefit','密使多一颗心　·　本场剩余 '+b.hearts+' / '+R.envoyHearts));
  const mask=prizes.find(([id])=>'mask:'+id===r.mask?.itemId);
  p.append(mask?pic('kunta-equipment-v1/mask-'+mask[0],r.mask.name,'trophy'):pic('hunt/huaxiong','华雄','trophy'),el('p','',note));
  const actions=el('footer');
  actions.append(button('再来一局',()=>change('guide'),'primary',blocked()),button('返回山洞',close));
  p.append(actions);return p;
 }
 function render(){
  root.clearTimeout(wake);
  if(!live())return;
  if(failed||retry){
   const msg=el('section','dialog');msg.append(el('p','',error),
    button(retry?'核对上次操作':'重新读取',()=>sync(retry),'primary',busy));app.replaceChildren(msg);return;
  }
  if(!k&&busy){app.replaceChildren(el('p','dialog','正在取出招募帖……'));return;}
  const b=field();
  app.replaceChildren(b?arena(b):view==='receipt'?receipt(k.hunt):stand());
  if(b&&confirm){
   const msg=el('section','dialog');
   msg.append(el('p','','退出后这一场就结束了，精力不返还。'),button('继续战斗',()=>{confirm=false;render();},'primary',blocked()),
    button('确认退出',()=>{confirm=false;act('leaveHunt',{huntId:b.id});},'',blocked()));app.append(msg);
  }
  if(error)app.append(el('p','problem',error));
  if(b)schedule(b);
  else if(view==='guide'&&k?.dojo?.envoyUntil>time())
   wake=root.setTimeout(()=>{if(!blocked())render();},k.dojo.envoyUntil-time()+1);
 }
 async function boot(){
  try{
   if(!profile()?.account)await host.BoxAPI.requireSession();
   if(closed)return;
   const p=profile();owner=p.account;server=p.server;
   if(!live())throw Error('请在昆塔山洞查看招募帖。');
   await sync();
  }catch(err){if(!closed)app.replaceChildren(el('p','dialog',err.message||'请先登录。'));}
 }
 listen(root,'keydown',e=>{
  const b=field();
  if(!b||blocked()||confirm||e.ctrlKey||e.altKey||e.metaKey||e.repeat)return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(lane+(e.key==='ArrowLeft'?-1:1));}
  else if(e.key===' '&&e.target?.tagName!=='BUTTON'){e.preventDefault();const q=aim(b);shoot(q.x,q.y);}
 });
 listen(root,'pagehide',stop);
 if(host!==root)listen(host,'pagehide',stop);
 listen(host,'box:logout',stop);
 listen(host,'box:profile',()=>{if(owner&&!live())stop();});
 listen(host,'box:scenechanged',e=>{if(owner&&(e.detail?.id??e.detail?.scene)!=='9')stop();});
 listen(host,'box:kunta-updated',e=>{
  const v=e.detail;
  if(!live()||v?.account!==owner||!Number.isSafeInteger(v.revision)||v.revision<=Math.max(k?.revision??0,hint))return;
  hint=v.revision;if(!busy&&!retry)sync();
 });
 listen(document,'visibilitychange',()=>{if(!live()||busy||retry)return;if(document.hidden)render();else sync();});
 root.BoxHunt=Object.freeze({close:stop});
 boot();
})(window);
