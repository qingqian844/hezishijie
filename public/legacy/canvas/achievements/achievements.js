(function(root){
 'use strict';
 const host=root.parent,api=root.BoxAPI,life=new AbortController();
 const start=host!==root&&host.BoxAPI?.getProfile?.();
 const target=start&&{account:start.account,server:start.server,scene:start.scene};
 const $=id=>document.getElementById(id),sheets=$('sheets'),groups=$('groups'),prize=$('prize'),actions=$('actions'),status=$('status');
 const rows=[
  ['school','盒子校园',[1,5],'relic:61020043','60040005'],
  ['swamp','蘑菇沼泽',[2,11,3],'local:rabbit-tooth','60040007'],
  ['desert','热刺迷城',[4,12,7],'relic:61020036','60040011'],
  ['sea','诺亚遗迹',[6,13,10],'relic:61020033','60040012'],
  ['hero','英雄套装',[8,14,9],'10372']
 ];
 const friend=['friends','挑战好友',[1,2,3,4],'relic:61020038','60040006'];
 const names=['牛刀小试','磨刀擦枪','越战越勇','坚甲利兵'];
 const all=v=>v.challenge===undefined?v.groups:[...v.groups,v.challenge];
 const definition=i=>i===rows.length?friend:rows[i];
 const allowed=new Set([...rows,friend].map(r=>r[0]));
 const pic=r=>r.hat?'10372-0.svg':r.itemId==='local:rabbit-tooth'?
   '../yinwei/assets/kunta-equipment-v1/rabbit-tooth.svg':'../yinwei/assets/relics/'+r.itemId.slice(6)+'.svg';
 const same=p=>!!target&&p?.account===target.account&&p.server===target.server&&p.scene===target.scene;
 const valid=()=>!closed&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===target.scene;
 const count=row=>row.needs.filter(n=>n.owned&&n.eligible).length;
 const owns=(p,id)=>Array.isArray(p.inventory?.medals)&&p.inventory.medals.some(r=>(Array.isArray(r)?r[0]:r)===id);
 const stamp=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
 const number=n=>Number.isSafeInteger(n)&&n>=0;
 const label=s=>typeof s==='string'&&s.length>0&&s.length<=14;
 let trialIndex=0;
 let closed=false,busy=false,view=null,index=location.hash==='#friends'?rows.length:0,asking=false,pending=null;
 function close(){
  if(closed)return;
  closed=true;life.abort();view=null;pending=null;
  root.removeEventListener('keydown',key);
  host.removeEventListener('box:logout',close);
  for(const event of ['box:profile','box:scenechanged'])host.removeEventListener(event,changed);
 }
 function go(destination){
  if(closed)return;
  const leave=destination&&valid();
  close();
  if(host!==root)host.postMessage(leave?{type:'box-world:journey-go',target,rule:'achievements',destination}:
   {type:'box-world-close-game'},location.origin);
 }
 function key(e){
  if(e.key!=='Escape'||e.isComposing||e.repeat)return;
  e.preventDefault();
  if(asking&&!busy)show(index);else go();
 }
 function changed(){
  if(!valid())return go();
  if(!busy&&!pending&&view&&!synced(view,host.BoxAPI.getProfile()))request();
 }
 function synced(v,p){
  return same(p)&&all(v).every(row=>row.needs.every(m=>owns(p,m.id)===m.owned)&&
    (!row.reward.hat||p.inventory?.caps?.some(c=>String(c[0])===row.reward.hat)===row.owned));
 }
 function reward(r,k){
  if(!label(r?.name))return false;
  if(k===friend)return r.name==='沙葫芦'&&r.itemId===k[3]&&r.amount===10&&r.orders===150&&
    r.tonicId===k[4]&&r.tonic==='苦石莲'&&r.quantity===5&&!r.hat;
  return k[4]?r.itemId===k[3]&&r.tonicId===k[4]&&label(r.tonic)&&r.amount===10&&r.quantity===3&&r.orders===100&&!r.hat:
   r.hat===k[3]&&r.amount===1&&!r.itemId;
 }
 function receipt(s,k){
  return s?.action==='collect'&&s.id===k[0]&&s.confirmed===true&&number(s.at)&&stamp(s.ticket)&&
   typeof s.requestId==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(s.requestId)&&
   number(s.server)&&s.server>0&&typeof s.scene==='string'&&!!s.scene&&s.at<8640000000000000-28800000&&reward(s.reward,k)&&
   (k[4]?number(s.before)&&number(s.after)&&s.after-s.before===s.reward.orders:s.hat===k[3]);
 }
 function verify(v,p){
  return same(v)&&same(p)&&number(v.revision)&&p.revision===v.revision&&number(v.orders)&&
   typeof v.enrolled==='boolean'&&Array.isArray(v.groups)&&v.groups.length===rows.length&&
   all(v).every((r,i)=>{
    const k=definition(i);
    if(r?.id!==k[0]||!allowed.has(r.id)||!reward(r.reward,k)||typeof r.owned!=='boolean'||typeof r.listed!=='boolean'||
       !Array.isArray(r.needs)||r.needs.length!==k[2].length||
       r.receipt&&(!receipt(r.receipt,k)||JSON.stringify(r.receipt.reward)!==JSON.stringify(r.reward)))return false;
    if(k===friend){
     if(r.owned||r.listed||!r.needs.every((m,j)=>m?.id==='challenge-friend-'+(j+1)&&m.name===names[j]+'勋章'&&
       m.required===j+1&&number(m.count)&&m.count<=4&&m.count===r.needs[0].count&&
       m.eligible===(m.count>=m.required)&&typeof m.owned==='boolean'))return false;
     if(r.receipt&&count(r)!==4)return false;
    }else if(!r.needs.every((m,j)=>m?.id==='trial-area-'+k[2][j]&&label(m.name)&&number(m.count)&&m.count<=6&&
       m.eligible===(m.count===6)&&typeof m.owned==='boolean'))return false;
    const ready=v.enrolled&&!r.owned&&!r.listed&&!r.receipt&&count(r)===r.needs.length;
    return r.ready===ready&&(ready?stamp(r.ticket):k===friend?r.ticket===undefined:!r.ticket);
   })&&synced(v,p);
 }
 async function request(body){
  if(!valid()||busy)return;
  const expected=body||pending;
  busy=true;asking=false;
  draw(body?'正在保存组合奖励…':'正在核对勋章记录…');
  let message='',bad=false;
  try{
   const data=await api.request('/api/achievements'+(body?'/action':''),{
    ...(body?{method:'POST',body}:{}),signal:life.signal,adoptProfile:false});
   if(!valid())return;
   const {achievements:v,profile:p}=data;
   if(!verify(v,p)||p.revision<host.BoxAPI.getProfile().revision)throw Error();
   const unavailable=index===rows.length&&!v.challenge;
   if(unavailable){
    if(expected)throw Error();
    index=0;message='本版暂无挑战好友，仍可查看原五组试炼。';
   }
   const row=all(v)[index],s=row.receipt;
   const found=expected&&s&&Object.keys(expected).every(k=>s[k]===expected[k]);
   if(body&&(!found||!receipt(data.receipt,definition(index))||JSON.stringify(s)!==JSON.stringify(data.receipt)||
      (s.hat?!row.owned:v.orders!==s.after&&!(row.id==='friends'&&data.replayed===true))))throw Error();
   if(body&&row.id==='friends'&&(typeof data.replayed!=='boolean'||!data.replayed&&
      (s.before!==view.orders||!Array.isArray(p.inventory?.items)||p.inventory.items.length<5||
       !p.inventory.items.slice(-5).every(item=>Array.isArray(item)&&item.length===3&&
        item[0]==='苦石莲'&&item[1]==='60040006'&&item[2]===3))))throw Error();
   if(p.revision>host.BoxAPI.getProfile().revision)host.BoxAPI.adopt(p);
   if(!valid())return;
   if(!synced(v,host.BoxAPI.getProfile()))throw Error();
   view=v;pending=null;
   if(found)message=(body&&!data.replayed?'领取成功。':'已经核对原单。')+(s.hat?'已放进盒帽栏，原装扮不变。':'法宝在隐卫背包，精力道具在公民背包。');
   else if(expected){message='没查到这次领取，没有重复提交。请核对组合状态。';bad=true;}
  }catch(e){
   if(!valid())return;
   bad=true;view=null;
   if(body&&e.status>=400&&e.status<500&&e.status!==408)message=e.message;
   else{
    pending=expected||null;
    message=pending?'没收到完整回单，请先核对本组记录。':'没有读到勋章记录，请稍后再试。';
   }
  }finally{busy=false;if(valid())draw(message,bad);}
 }
 function confirm(row){
  if(!asking||!view||row!==all(view)[index]||!row.ready)return;
  const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  request({action:'collect',id:row.id,server:view.server,scene:view.scene,ticket:row.ticket,requestId,confirmed:true});
 }
 function node(tag,text,cls){
  const e=document.createElement(tag);
  if(text!=null)e.textContent=text;
  if(cls)e.className=cls;
  return e;
 }
 function art(src){const image=node('img');image.src=src;image.alt='';return image;}
 function button(parent,label,cb,cls='',disabled=false){
  const b=node('button',label,cls);
  b.type='button';b.disabled=disabled;b.onclick=()=>{if(valid()&&!busy&&b.isConnected&&!b.disabled)cb();};
  parent.append(b);return b;
 }
 const act=(label,cb,cls,disabled)=>button(actions,label,cb,cls,disabled);
 function show(i){index=i;asking=false;draw();}
 function draw(message='',bad=false){
  sheets?.replaceChildren();groups.replaceChildren();prize.replaceChildren();actions.replaceChildren();
  status.textContent=message;status.className=bad?'bad':'';
  $('orders').textContent=view&&view.enrolled?'密令 '+view.orders:'';
  if(!view||busy){
   prize.className='empty';prize.append(art('star.svg'),node('h2',busy?'请稍等…':pending?'核对组合奖励':'成就达人'));
   if(!busy)act(pending?'核对记录':'重新读取',()=>request(),'yes');
   return;
  }
  const isFriend=index===rows.length;
  prize.className=isFriend?'friend-prize':'';
  groups.className=isFriend&&sheets?'friend-menu':view.challenge&&!sheets?'six-groups':'';
  if(sheets){
   if(!isFriend)trialIndex=index;
   for(const [i,title] of [[trialIndex,'隐卫试炼'],[rows.length,'隐卫挑战']]){
    if(i===rows.length&&!view.challenge)continue;
    const b=button(sheets,title,()=>show(i),index===i?'yes':'',asking);
    b.setAttribute('aria-pressed',String(index===i));
   }
  }
  if($('guide'))$('guide').textContent=isFriend?
   '本机重温 · 新局跨日累计，1 至 4 场各解锁一枚。先在荣誉墙领齐，组合限领一次，保留勋章。':
   '每组限领一次，保留原勋章。先打完每处试炼的六关，再到荣誉墙领章。';
  for(const [i,g] of all(view).entries()){
   if(sheets&&(i===rows.length)!==isFriend)continue;
   const tab=button(groups,null,()=>show(i),'',asking);
   tab.setAttribute('aria-label','查看'+definition(i)[1]+'组合');
   tab.setAttribute('aria-pressed',String(index===i));
   const label=g.receipt?'已领取':g.listed?'寄售中':g.owned?'已拥有':g.ready?'可以领取':
     '已收集 '+count(g)+' / '+g.needs.length+' 枚';
   tab.append(art(pic(g.reward)),node('b',definition(i)[1]),node('small',label));
  }
  if(isFriend&&sheets){
   const box=node('aside'),n=view.challenge.needs[0].count;
   box.append(node('b','主动切磋 '+n+' / 4 场'),node('p','道场 → 好友 → 拜访 → 挑战。'),
    node('p','每天最多切磋 6 场，同一好友每天一次，可次日再战。'),
    node('p','本机图样 · 只计新战局，跨站保留进度。'));
   groups.append(box);
  }
  const group=all(view)[index],r=group.reward,receipt=group.receipt;
  const rewardBox=node('div',null,'reward'),detail=node('div');
  const title=asking?'确认领取'+r.name+'？':r.name+' × '+r.amount;
  detail.append(node('h2',title),node('p',r.hat?'专属盒帽 · 领到背包后手动穿戴':'密令 × '+r.orders+'　'+r.tonic+' × '+r.quantity));
  if(receipt){
   const d=new Date(receipt.at+28800000).toISOString().slice(0,10);
   detail.append(node('small',d+' 已领取'+(r.hat?'':'　当时密令 '+receipt.before+' → '+receipt.after)));
  }else if(isFriend)detail.append(node('small','沙葫芦需昆塔 8 级装备。苦石莲每份最多补 30 精力。'));
  else if(r.hat)detail.append(node('small','恐龙岛两处试炼，再去黑洞的发条星球。'));
  else if(group.id==='swamp')detail.append(node('small','大白兔牙 · 本机法宝，体力 +6'));
  else detail.append(node('small','法宝收进隐卫背包，精力道具收进公民背包。'));
  rewardBox.append(art(pic(r)),detail);prize.append(rewardBox);
  const list=node('div');list.id='needs';
  for(const m of group.needs){
   const done=m.eligible&&m.owned,name=m.name.replace(/勋章$/,'');
   const label=done?'已收藏':m.eligible?'去领章':isFriend?'去切磋 · '+m.count+'/'+m.required:'去试炼 · '+m.count+'/6';
   const b=button(list,null,()=>go(isFriend?(m.eligible?'challenge':'friend-spar'):m.eligible?'trial':m.id),done?'earned':m.eligible?'ready':'missing',
    asking||done||!view.enrolled);
   b.setAttribute('aria-label',name+' · '+label);
   b.append(art('../medals/'+m.id+'.svg'),node('b',name),node('span',label));
  }
  prize.append(list);
  if(asking){
   status.textContent=r.hat?'确认后领取一顶英雄套装盒帽。不会自动换下当前盒帽。':
     '确认后领取 '+r.amount+' 件法宝、'+r.orders+' 枚密令和 '+r.quantity+' 份'+r.tonic+'。';
   act('再想想',()=>show(index));act('确认领取',()=>confirm(group),'yes');return;
  }
  if(!message)status.textContent=!view.enrolled?'还没加入隐卫，先去密道找隐卫教官。':
   receipt?isFriend?'昆塔 8 级可装备沙葫芦。回道场行囊使用苦石莲，每份最多补 30 精力。':'这组奖励已领取，所需勋章仍在荣誉墙。':
   group.owned?'已有同款盒帽。':group.listed?'同款盒帽仍在寄售。':
   group.ready?'勋章齐了，核对奖励后就能领取！':
   isFriend?'仅计结算时仍为好友的主动普通切磋，胜负均计。收徒、反抗和应战不计。':'点还没集齐的勋章，前往对应地点或领取试炼勋章。';
  if(!view.enrolled)act('去密道',()=>go('guard'),'yes');
  else{
   act('荣誉墙',()=>go(isFriend?'challenge':'trial'),'cool');
   if(isFriend&&!receipt)act('去切磋',()=>go('friend-spar'));
   if(group.ready)act('组合领奖',()=>{asking=true;draw();},'yes');
   if(group.owned)act('去试戴',()=>go(r.hat),'yes');
   if(receipt&&!r.hat){
    act('隐卫背包',()=>go('equipment'),'yes');
    act('去道场',()=>go('dojo'));
   }
  }
  if(!isFriend)act('暑期活跃星',()=>go('summer'),'cool');
  act('刷新记录',()=>request());
 }
 $('leave').onclick=()=>go();
 root.BoxSceneCounter={close};
 if(!valid()){status.textContent='请从游戏右上角打开成就达人。';return;}
 root.addEventListener('keydown',key);
 root.addEventListener('pagehide',close,{once:true});
 host.addEventListener('box:logout',close);
 for(const event of ['box:profile','box:scenechanged'])host.addEventListener(event,changed);
 request();
})(window);
