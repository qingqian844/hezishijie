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
 const palm='local:big-palm',armor='10373';
 const hasPalm=p=>Array.isArray(p?.inventory?.items)&&p.inventory.items.some(r=>Array.isArray(r)&&r[1]===palm&&r[2]===3);
 const friendSets=[
  ['friends','挑战好友',[1,2,3,4],'relic:61020038','60040006','沙葫芦','苦石莲',30],
  ['friends2','挑战好友第二组',[5,6,7,8],'relic:61020037','60040011','狼头喇叭','枸杞',40],
  ['friends3','挑战好友第三组',[9,10,11,12],palm,'60040010','大手巴掌','金银花',35],
  ['friends4','挑战好友第四组',[13,14,15,16],armor]
 ];
 const names=['牛刀小试','磨刀擦枪','越战越勇','坚甲利兵','百战不跆','身经百战','无往不利','好战之徒',
  '渐露锋芒','十战十胜','兵强马壮','精锐之师','百战百胜','骁勇善战','武艺超群','战无不胜'];
 const all=v=>v.challenge===undefined?v.groups:[...v.groups,v.challenge,...(v.challengeMore||[])];
 const definition=i=>i>=rows.length?friendSets[i-rows.length]:rows[i];
 const allowed=new Set([...rows,...friendSets].map(r=>r[0]));
 const pic=r=>r.itemId===palm?'big-palm.svg':r.hat?r.hat+'-0.svg':r.itemId==='local:rabbit-tooth'?
   '../yinwei/assets/kunta-equipment-v1/rabbit-tooth.svg':'../yinwei/assets/relics/'+r.itemId.slice(6)+'.svg';
 const same=p=>!!target&&p?.account===target.account&&p.server===target.server&&p.scene===target.scene;
 const valid=()=>!closed&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===target.scene;
 const count=row=>row.needs.filter(n=>n.owned&&n.eligible).length;
 const owns=(p,id)=>Array.isArray(p.inventory?.medals)&&p.inventory.medals.some(r=>(Array.isArray(r)?r[0]:r)===id);
 const stamp=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
 const number=n=>Number.isSafeInteger(n)&&n>=0;
 const label=s=>typeof s==='string'&&s.length>0&&s.length<=14;
 const requested=friendSets.findIndex(set=>location.hash==='#'+set[0]);
 let trialIndex=0,friendIndex=rows.length+Math.max(requested,0);
 let closed=false,busy=false,view=null,index=requested>=0?friendIndex:0,asking=false,pending=null;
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
    (!row.reward.hat||Array.isArray(p.inventory?.caps)&&
     p.inventory.caps.some(c=>Array.isArray(c)&&String(c[0])===row.reward.hat)===row.owned));
 }
 function reward(r,k){
  if(!label(r?.name)||(k[3]===palm?r.souvenir!==true:r.souvenir!==undefined))return false;
  if(k[3]===armor)return Object.keys(r).length===3&&r.hat===armor&&r.name==='隐卫战甲'&&r.amount===1;
  if(friendSets.includes(k))return r.name===k[5]&&r.itemId===k[3]&&r.amount===10&&r.orders===150&&
    r.tonicId===k[4]&&r.tonic===k[6]&&r.quantity===5&&!r.hat;
  return k[4]?r.itemId===k[3]&&r.tonicId===k[4]&&label(r.tonic)&&r.amount===10&&r.quantity===3&&r.orders===100&&!r.hat:
   r.hat===k[3]&&r.amount===1&&!r.itemId;
 }
 // Public inventory stores one row per object. Verify the whole grant only on
 // a fresh collection. A past receipt may outlive the spent tonics.
 function received(items,r){
  const souvenirs=r.souvenir?r.amount:0,size=souvenirs+r.quantity;
  if(!Array.isArray(items)||items.length<size)return false;
  return items.slice(-size).every((row,i)=>Array.isArray(row)&&row.length===3&&row[2]===3&&
    (i<souvenirs?row[0]===r.name&&row[1]===r.itemId:row[0]===r.tonic&&row[1]===r.tonicId));
 }
 function armorReceived(p){
  const caps=p.inventory?.caps,row=caps?.at(-1);
  return Array.isArray(caps)&&caps.filter(c=>Array.isArray(c)&&String(c[0])===armor).length===1&&
    Array.isArray(row)&&row.length===5&&row[0]===armor&&row[1]==='隐卫战甲'&&row[2]===0&&
    row[3]==='Infinity'&&row[4]==='achievement-v1';
 }
 function receipt(s,k){
  if(k[3]===armor&&(!s||Object.keys(s).length!==10||s.hat!==armor||'before' in s||'after' in s))return false;
  return s?.action==='collect'&&s.id===k[0]&&s.confirmed===true&&number(s.at)&&stamp(s.ticket)&&
   typeof s.requestId==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(s.requestId)&&
   number(s.server)&&s.server>0&&typeof s.scene==='string'&&!!s.scene&&s.at<8640000000000000-28800000&&reward(s.reward,k)&&
   (k[4]?number(s.before)&&number(s.after)&&s.after-s.before===s.reward.orders:s.hat===k[3]);
 }
 function verify(v,p){
  return same(v)&&same(p)&&number(v.revision)&&p.revision===v.revision&&number(v.orders)&&
   typeof v.enrolled==='boolean'&&Array.isArray(v.groups)&&v.groups.length===rows.length&&
   (v.challengeMore===undefined||Array.isArray(v.challengeMore)&&v.challengeMore.length<friendSets.length&&
    (!v.challengeMore.length||!!v.challenge))&&
   all(v).every((r,i)=>{
    const k=definition(i);
    if(r?.id!==k[0]||!allowed.has(r.id)||!reward(r.reward,k)||typeof r.owned!=='boolean'||typeof r.listed!=='boolean'||
       !Array.isArray(r.needs)||r.needs.length!==k[2].length||
       r.receipt&&(!receipt(r.receipt,k)||JSON.stringify(r.receipt.reward)!==JSON.stringify(r.reward)))return false;
    if(friendSets.includes(k)){
     const cap=k[2][3],total=r.needs[0]?.count;
     if(k[3]!==armor&&(r.owned||r.listed)||!number(total)||total>cap||!r.needs.every((m,j)=>{
       const n=k[2][j];
       return m?.id==='challenge-friend-'+n&&m.name===names[n-1]+'勋章'&&m.required===n&&m.count===total&&
        m.eligible===(total>=n)&&typeof m.owned==='boolean';
     }))return false;
     if(r.receipt&&count(r)!==4)return false;
     if(i>rows.length){
      const prior=all(v).slice(rows.length,i);
      if(prior.at(-1).needs[0].count!==Math.min(total,cap-4)||
        prior.some(p=>r.ticket&&r.ticket===p.ticket||r.receipt&&r.receipt.requestId===p.receipt?.requestId))return false;
     }
    }else if(!r.needs.every((m,j)=>m?.id==='trial-area-'+k[2][j]&&label(m.name)&&number(m.count)&&m.count<=6&&
       (m.mushroom===undefined||m.id==='trial-area-2'&&m.mushroom===true)&&
       (m.lab===undefined||m.id==='trial-area-5'&&m.lab===true)&&
       m.eligible===(m.count===6||m.mushroom===true||m.lab===true)&&typeof m.owned==='boolean'))return false;
    const ready=v.enrolled&&!r.owned&&!r.listed&&!r.receipt&&count(r)===r.needs.length;
    return r.ready===ready&&(ready?stamp(r.ticket):friendSets.includes(k)?r.ticket===undefined:!r.ticket);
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
   if(friendIndex>=all(v).length)friendIndex=rows.length;
   if(index>=all(v).length){
    if(expected)throw Error();
    index=v.challenge?rows.length:0;
    message=v.challengeMore?.length===2?'本版仅有前三组挑战好友。':
      v.challengeMore?.length?'本版仅有前两组挑战好友。':
      v.challenge?'本版仅有第一组挑战好友。':'本版暂无挑战好友，仍可查看原五组试炼。';
   }
   const row=all(v)[index],s=row.receipt;
   const found=expected&&s&&Object.keys(expected).every(k=>s[k]===expected[k]);
   if(body){
    if(!found||!receipt(data.receipt,definition(index))||JSON.stringify(s)!==JSON.stringify(data.receipt))throw Error();
    if(index>=rows.length&&typeof data.replayed!=='boolean')throw Error();
    if(s.hat===armor){
     // Only a newly issued hat must be present. Old receipts never regrant it.
     if(!data.replayed&&(!row.owned||row.listed||v.orders!==view.orders||!armorReceived(p)))throw Error();
    }else{
     if(s.hat?!row.owned:v.orders!==s.after&&!(index>=rows.length&&data.replayed===true))throw Error();
     if(index>=rows.length&&!data.replayed&&(s.before!==view.orders||!received(p.inventory?.items,s.reward)))throw Error();
    }
   }
   if(p.revision>host.BoxAPI.getProfile().revision)host.BoxAPI.adopt(p);
   if(!valid())return;
   if(!synced(v,host.BoxAPI.getProfile()))throw Error();
   view=v;pending=null;
   if(found)message=(body&&!data.replayed?'领取成功。':'已经核对原单。')+(s.hat===armor&&!row.owned?
     '原记录保留，当前盒帽栏没有战甲。':s.hat?'已放进盒帽栏，原装扮不变。':
     s.reward.souvenir?'大手巴掌放在普通道具里，可到道场行囊使用金银花。':'法宝在隐卫背包，精力道具在公民背包。');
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
 // Follow the same five-view mirror rule as the live avatar. Turning this
 // illustration is local to the prize page and never changes the worn hat.
 function previewArmor(box){
  let dir=0;
  const image=art(armor+'-0.svg'),turn=button(box,null,()=>{
   dir=(dir+1)%8;
   image.src=armor+'-'+Math.min(dir,8-dir)+'.svg';
   image.setAttribute('data-mirror',String(dir>4));
   turn.setAttribute('aria-label','转动隐卫战甲预览 · '+(dir+1)+' / 8');
  },'armor-turn',asking);
  turn.setAttribute('aria-label','转动隐卫战甲预览 · 1 / 8');
  turn.append(image,node('span','点图转向'));
 }
 function draw(message='',bad=false){
  sheets?.replaceChildren();groups.replaceChildren();prize.replaceChildren();actions.replaceChildren();
  status.textContent=message;status.className=bad?'bad':'';
  $('orders').textContent=view&&view.enrolled?'密令 '+view.orders:'';
  if(!view||busy){
   prize.className='empty';prize.append(art('star.svg'),node('h2',busy?'请稍等…':pending?'核对组合奖励':'成就达人'));
   if(!busy)act(pending?'核对记录':'重新读取',()=>request(),'yes');
   return;
  }
  const isFriend=index>=rows.length,more=(view.challengeMore?.length||0)>0;
  const wall=index>rows.length?'challenge'+(index-rows.length+1):'challenge';
  const k=definition(index);
  prize.className=isFriend?'friend-prize':'';
  groups.className=isFriend&&sheets?'friend-menu'+(more?' multi':''):view.challenge&&!sheets?'six-groups'+(more?' multi':''):'';
  if((isFriend||!sheets)&&view.challengeMore?.length>1)groups.className+=' stacked';
  const four=view.challengeMore?.length===3;
  if(isFriend&&sheets&&four)groups.className+=' four-sets';
  if(sheets){
   if(isFriend)friendIndex=index;else trialIndex=index;
   for(const [i,title] of [[trialIndex,'隐卫试炼'],[friendIndex,'隐卫挑战']]){
    if(i>=rows.length&&!view.challenge)continue;
    const b=button(sheets,title,()=>show(i),index===i?'yes':'',asking);
    b.setAttribute('aria-pressed',String(index===i));
   }
  }
  if($('guide'))$('guide').textContent=isFriend?
   '本机门槛 · 主动切磋累计 '+k[2][0]+' 至 '+k[2][3]+' 场逐枚解锁。荣誉墙领齐后，本组可单独组合一次，保留勋章。':
   '每组限领一次，保留原勋章。先打完每处试炼的六关，再到荣誉墙领章。';
  for(const [i,g] of all(view).entries()){
   if(sheets&&(i>=rows.length)!==isFriend)continue;
   const tab=button(groups,null,()=>show(i),'',asking);
   tab.setAttribute('aria-label','查看'+definition(i)[1]+'组合');
   tab.setAttribute('aria-pressed',String(index===i));
   const label=g.receipt?'已领取':g.listed?'寄售中':g.owned?'已拥有':g.ready?'可以领取':
     '已收集 '+count(g)+' / '+g.needs.length+' 枚';
   const name=more&&i>=rows.length?'第 '+(i-rows.length+1)+' 组 · '+g.reward.name:definition(i)[1];
   tab.append(art(pic(g.reward)),node('b',name),node('small',label));
   if(!sheets&&index===i)tab.scrollIntoView?.({block:'nearest'});
  }
  if(isFriend&&sheets){
   const box=node('aside'),last=all(view).at(-1),cap=last.needs[3].required;
   box.append(node('b','主动切磋 '+last.needs[0].count+' / '+cap+' 场'),
    node('p','道场 → 好友 → 拜访 → 挑战'),
    node('p',four?'每日 6 场，每位好友 1 场。':'每天最多 6 场，每位好友每天一次。进度跨站保留。'),
    node('p',four?['本机图样，胜负均计。','“百战不跆”原名待核。','“十战十胜”无需连胜。','胜负均计，无需连胜。'][index-rows.length]:
     index===rows.length+2?'“十战十胜”是勋章名，胜负均计。':index===rows.length+1?'“百战不跆”沿用攻略写法，原名待核。':'徽章为本机图样。胜负均计。'));
   groups.append(box);
  }
  const group=all(view)[index],r=group.reward,receipt=group.receipt;
  const rewardBox=node('div',null,'reward'),detail=node('div');
  const title=asking?'确认领取'+r.name+'？':r.name+' × '+r.amount;
  detail.append(node('h2',title),node('p',r.hat===armor?'盒帽 · 本机示意，外观不加战力':r.hat?'专属盒帽 · 领到背包后手动穿戴':'密令 × '+r.orders+'　'+r.tonic+' × '+r.quantity));
  if(receipt){
   const d=new Date(receipt.at+28800000).toISOString().slice(0,10);
   detail.append(node('small',d+' 已领取'+(r.hat?'':'　当时密令 '+receipt.before+' → '+receipt.after)));
  }else if(r.hat===armor)detail.append(node('small','点图可转向。领取后到公民背包手动试戴。'));
  else if(r.souvenir)detail.append(node('small','掌印为本机示意，原用途待核。请留 15 个道具空位。'));
  else if(isFriend)detail.append(node('small',r.name+'需昆塔 8 级装备。'+r.tonic+'每份最多补 '+k[7]+' 精力。'));
  else if(r.hat)detail.append(node('small','恐龙岛两处试炼，再去黑洞的发条星球。'));
  else if(group.id==='swamp')detail.append(node('small','大白兔牙 · 本机法宝，体力 +6'));
  else detail.append(node('small','法宝收进隐卫背包，精力道具收进公民背包。'));
  if(r.hat===armor)previewArmor(rewardBox);else rewardBox.append(art(pic(r)));
  rewardBox.append(detail);prize.append(rewardBox);
  const list=node('div');list.id='needs';
  for(const m of group.needs){
   const done=m.eligible&&m.owned,name=m.name.replace(/勋章$/,'');
   const label=done?'已收藏':m.eligible?'去领章':isFriend?'去切磋 · '+m.count+'/'+m.required:'去试炼 · '+m.count+'/6';
   const b=button(list,null,()=>go(isFriend?(m.eligible?wall:'friend-spar'):m.eligible?'trial':m.id),done?'earned':m.eligible?'ready':'missing',
    asking||done||!view.enrolled);
   b.setAttribute('aria-label',name+' · '+label);
   b.append(art('../medals/'+m.id+'.svg'),node('b',name),node('span',label));
  }
  prize.append(list);
  if(asking){
   status.textContent=r.hat?'确认后领取一顶'+r.name+'盒帽。不会自动换下当前盒帽。':
     r.souvenir?'确认领取 10 件本机纪念物大手巴掌、150 枚密令、5 份金银花。需 15 个道具空位。':
     '确认后领取 '+r.amount+' 件法宝、'+r.orders+' 枚密令和 '+r.quantity+' 份'+r.tonic+'。';
   act('再想想',()=>show(index));act('确认领取',()=>confirm(group),'yes');return;
  }
  if(!message)status.textContent=!view.enrolled?'还没加入隐卫，先去密道找隐卫教官。':
   receipt&&r.hat===armor?(group.owned?'战甲已领，可去背包手动试戴。':
    group.listed?'战甲已领，同款正在寄售。':'战甲已领，当前盒帽栏没有同款。'):
   receipt&&r.souvenir?'掌印是本机纪念物示意。金银花每份最多补 35 精力，去道场行囊使用。':
   receipt?isFriend?'昆塔 8 级可装备'+r.name+'。回道场行囊使用'+r.tonic+'，每份最多补 '+k[7]+' 精力。':'这组奖励已领取，所需勋章仍在荣誉墙。':
   group.owned?'已有同款盒帽。':group.listed?'同款盒帽仍在寄售。':
   group.ready&&r.souvenir?'本机仅收藏大手巴掌，不可装备或使用。金银花每份最多补 35 精力。':
   group.ready?'勋章齐了，核对奖励后就能领取！':
   isFriend?'仅计结算时仍为好友的主动普通切磋，胜负均计。收徒、反抗和应战不计。':'点还没集齐的勋章，前往对应地点或领取试炼勋章。';
  if(!view.enrolled){
   act('去密道',()=>go('guard'),'yes');
   if(group.owned&&r.hat===armor)act('去试戴',()=>go(armor),'cool');
  }else{
   act('荣誉墙',()=>go(isFriend?wall:'trial'),'cool');
   if(isFriend&&!receipt)act('去切磋',()=>go('friend-spar'));
   if(group.ready)act('组合领奖',()=>{asking=true;draw();},'yes');
   if(group.owned)act('去试戴',()=>go(r.hat),'yes');
   if(receipt&&!r.hat){
    if(r.souvenir)act('看大手巴掌',()=>go(palm),'yes',!hasPalm(host.BoxAPI.getProfile()));
    else act('隐卫背包',()=>go('equipment'),'yes');
    if(index>rows.length)act('道场行囊',()=>go('pack'));
    else act('去道场',()=>go('dojo'));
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
