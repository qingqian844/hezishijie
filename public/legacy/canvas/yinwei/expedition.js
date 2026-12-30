/* Six branches in the recorded map, sharing the saved Kunta and battle board.
 * Only the authenticated response can unlock a depth or light its stamp. */
(function(root){
 'use strict';
 const host=root.parent!==root?root.parent:root,app=document.getElementById('tower-app');
 const query=new URLSearchParams(root.location.search),fromBook=query.get('view')==='album',fromNian=query.get('view')==='nian',fromRabbit=query.get('view')==='rabbit';
 const fromCastle=query.get('view')==='castle',fromCastleBook=query.get('view')==='castle-book';
 const fromCampus=query.get('view')==='campus';
 let campusMove=false,lesson=null;
 const fromSnowman=query.get('view')==='snowman';
 const fromDuoduo=query.get('view')==='duoduo',fromLight=query.get('view')==='light';
 const targets=query.getAll('area'),listeners=[];
 const areaId=targets.length===1&&/^[1-9]\d{0,3}$/.test(targets[0])?Number(targets[0]):null;
 const profile=()=>host.BoxAPI.getProfile();
 const request=(path,body)=>host.BoxAPI.request('/api/kunta'+path,{adoptProfile:false,...body?{method:'POST',body}:{}});
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n;};
 const listen=(target,key,fn)=>{target.addEventListener(key,fn);listeners.push(()=>target.removeEventListener(key,fn));};
 let owner,scene,server,visit,team,closed=false,serial=0,view=fromBook?'album':'route',selected=0,gate=1;
 let data=null,k=null,busy=false,hint=-1,problem='',retry=null,fetchFailed=false,sentAt=0,tick=0;
 let maskBook=false,fromChest=false,sortByLevel=false,fromRow=0;
 let arena=null,motion=false,shown=null,wake=0,airWake=0,auto=false,confirm=false,page=0;
 const board=root.BoxBattleBoard.create({app,button,render,mutate,blocked});
 const live=()=>!closed&&owner&&profile()?.account===owner&&profile()?.server===server&&profile()?.scene===scene&&
  profile()?.visitOwner===visit&&profile()?.visitTeamId===team;
 const stale=()=>hint>(k?.revision??0);
 const time=()=>sentAt+Math.max(0,performance.now()-tick);
 const route=()=>data?.areas.find(a=>a.id===areaId&&a.scene===scene);
 const stage=()=>route()?.stages[selected];
 const earned=t=>!!(t&&Object.hasOwn(k?.explored??{},t.key));
 const open=(row,i)=>i===0||earned(row.stages[i-1]);
 const heldMask=t=>k.bag.find(i=>i.itemId===t.bossMask);
 const maskFor=t=>data.masks.find(m=>m.itemId===t.bossMask);
 function bossProgress(t){
  const held=heldMask(t);
  if(held)return held.equippedSlot==='mask'?'本关面具已佩戴':'本关面具已收集';
  const left=3-(k.explored[t.key]?.misses||0);
  return left===1?'再胜一次必得本关面具':'至多再胜 '+left+' 次可得本关面具';
 }
 function validSession(w){
  if(!Number.isSafeInteger(w?.start)||!Number.isSafeInteger(w?.end))return false;
  const date=new Date(w.start+28800000),hour=w.start%86400000/3600000;
  return date.getUTCMonth()===5&&date.getUTCDate()>=6&&date.getUTCDate()<=19&&
   (hour===5&&w.end===w.start+10800000||hour===10&&w.end===w.start+7200000);
 }
 function validExperience(b,t){
  const w=b.dungeonSession,r=b.receipt;
  if(w===undefined)return r?.dungeonXp===undefined;
  if(!validSession(w)||!Number.isSafeInteger(b.startedAt)||b.startedAt<w.start||b.startedAt>=w.end||
     !t?.depth||t.key==='event:nian')return false;
  if(!r)return true;
  if(r.dungeonXp!==(r.xpAdded>0?2:undefined))return false;
  if(!r.xpAdded)return !r.cardUsed||b.card?.effect!=='xp';
  const used=b.card?.effect==='xp'&&r.xpAdded>t.xp*2;
  if(b.card?.effect==='xp'&&(b.card.used!==used||used!==(r.cardUsed?.itemId===b.card.itemId)))return false;
  return b.status==='won'&&(r.first||r.raid)&&Number.isSafeInteger(r.xpAdded)&&r.xpAdded>0&&
   r.xpAdded<=t.xp*2*(used?b.card.factor:1);
 }
 function dungeonPreview(t){
  const now=time(),eligible=t?.depth>0&&t.key!=='event:nian'&&(t.raid||!earned(t));
  const w=eligible&&k.dungeonHours?.find(s=>s.end>now),active=w&&w.start<=now;
  const factor=(active?2:1)*(k.supplies?.active?.effect==='xp'?k.supplies.active.factor:1);
  const {maxLevel,xpBase,xpPerLevel}=data.growth??{};
  const steps=maxLevel-1,limit=steps*(xpBase+xpPerLevel*(steps-1)/2);
  const left=Number.isSafeInteger(limit)?limit-k.totalXp:t.xp*factor;
  const xp=k.nextLevelXp===null?0:Math.max(0,Math.min(left,t.xp*factor));
  return {w,active,xp,rate:active&&xp<=t.xp*2?2:factor};
 }
 function dungeonBadge(t){
  const prep=app.querySelector('.tw-prepare');
  if(!prep)return;
  prep.querySelector('.ex-hours')?.remove();
  const {w,active,xp,rate}=dungeonPreview(t);
  if(!w||!xp)return;
  const tag=el('div','tw-envoy ex-hours'+(active?' live':''));
  tag.append(el('strong','',active?'副本经验 ×'+rate:'下场双倍'),
   el('span','',w.end-w.start===10800000?'13:00–16:00':'18:00–20:00'),el('b','','现在首胜 +'+xp));
  tag.title='按开战时刻结算。活动经验可与经验卡叠加，达到上限时仅扣有效卡次。';
  prep.append(tag);
 }
 function experience(b){
  const r=b.receipt,rate=r.dungeonXp===2&&b.card?.effect==='xp'&&r.cardUsed?2*b.card.factor:2;
  return (r.dungeonXp?'副本 ×'+rate+' · ':'')+'经验 +'+r.xpAdded;
 }
 function dragonField(t){
  return t?.depth===0&&t.key==='sentry:'+t.id&&(
   t.scene==='boxSchool'&&[1072,1073,1512,1513].includes(t.id)||
   t.scene==='illusionSwamp'&&[1106,1107].includes(t.id)||
   t.scene==='gravelDesert'&&[1176,1177].includes(t.id));
 }
 function validDragonTickets(b,t,growth){
  const r=b.receipt,s=r?.dragonTickets;
  if(r&&growth&&growth.id===r.id){
   const g=growth.dragonTickets;
   if(!!s!==!!g||s&&['day','quantity','before','after'].some(k=>s[k]!==g[k]))return false;
  }
  if(s===undefined)return true;
  const date=n=>Number.isSafeInteger(n)&&n>0&&n<8e15&&new Date(n+28800000).toISOString().slice(0,10);
  return dragonField(t)&&b.status==='won'&&b.enemyHp===0&&b.playerHp>0&&b.attacks>0&&b.gate===0&&b.scene===t.scene&&
   !b.target.raid&&!b.entry&&b.campusRoll===undefined&&b.endedAt<b.expiresAt&&
   r.id==='expedition:'+b.id&&r.key===t.key&&r.areaId===t.id&&r.scene===t.scene&&r.depth===0&&
   typeof s?.day==='string'&&s.day===date(b.startedAt)&&s.day===date(b.endedAt)&&b.endedAt>=b.startedAt&&
   Number.isSafeInteger(s.before)&&s.before>=0&&s.quantity===1&&Number.isSafeInteger(s.after)&&s.after===s.before+1;
 }
 function rewardText(t){
  if(dragonField(t)&&earned(t))return '本机重温 · 同日同场再胜得舞龙券，不重复加经验';
  if(t.stones&&earned(t))return '本地重温 · 再胜可得 '+t.stones+' 颗砂砾石，不再加经验';
  if(t.bossMask&&earned(t))return '已通关 · '+bossProgress(t);
  if(earned(t))return t.maskPool?'已通关 · '+maskProgress(t):t.depth?'已通关 · 可再战攒运气点':'已通关 · 再次挑战不重复发奖';
  const item=t.itemId?'，点亮图鉴':'';
  const {active,rate,xp}=dungeonPreview(t);
  return (active&&xp?'首胜 ×'+rate+' · ':'首次获胜：')+(xp?'经验 +'+xp:'昆塔已满级')+item;
 }
 function blocked(){return !live()||!k||busy||motion||!!retry||fetchFailed||stale();}
 function button(text,fn,cls='tw-button',disabled=false){
  const b=el('button',cls,text);b.type='button';b.disabled=disabled||busy;
  b.addEventListener('click',()=>{if(live()&&!busy&&!b.disabled&&app.contains(b))fn();});return b;
 }
 function art(record){
  if(record.key==='castle:king'&&record.art==='ghost-king')return '/legacy/UI/expeditions/ghost-king.svg';
  if(record.key?.startsWith('castle:book:')&&record.art==='book')return '/legacy/UI/tower/book.svg';
  if((record.key==='event:rabbit'||record.key==='event:light')&&record.art==='bunny')return '/legacy/UI/tower/bunny.svg';
  if(!/^[a-z]+$/.test(record.art))throw Error('没有找到这位守卫的画像');
  return '/legacy/UI/expeditions/'+record.art+'.svg';
 }
 function image(record){const img=el('img');img.src=art(record);img.alt=record.name;img.draggable=false;return img;}
 function stopMotion(){arena?.motion?.cancel();motion=false;shown=null;}
 function dropArena(){clearTimeout(airWake);stopMotion();arena?.motion?.destroy();arena=null;auto=false;confirm=false;}
 function stop(){
  if(closed)return;
  closed=true;serial++;clearTimeout(wake);dropArena();listeners.splice(0).forEach(off=>off());
  retry=null;k=null;app.replaceChildren();
 }
 function close(){
  if(busy||lesson?.writing()||!live())return;
  stop();
  if(fromBook)root.location.replace('kunta.html?view=bag');
  else host.postMessage({type:'box-world-close-game'},root.location.origin);
 }
 function nav(place,view){host.postMessage({type:'box-world:yinwei-mission-nav',scene:place,view},root.location.origin);}
 function selectDepth(){
  const row=route();if(!row)return;
  selected=firstUncleared(row);
  gate=row.field?0:1;
 }
 function validOxygen(b,rules){
  const o=b.oxygen;
  if(!rules)return o===undefined;
  return !!o&&Object.keys(rules).every(key=>o[key]===rules[key])&&
   Number.isSafeInteger(b.startedAt)&&Number.isSafeInteger(o.count)&&o.count>=0&&o.count<=rules.limit&&
   Number.isSafeInteger(o.lastWindow)&&(o.count?o.lastWindow>=o.count:o.lastWindow===0)&&
   b.expiresAt===b.startedAt+rules.initialMs+o.count*rules.bonusMs;
 }
 function validCounter(b,target){
  const expected=target?.counterSkill,skill=b.target?.counterSkill,hit=b.counterSkill;
  if(!expected)return !skill&&!hit;
  if(skill?.name!==expected.name||skill.period!==expected.period||skill.bonus!==expected.bonus||
     !Number.isSafeInteger(skill.period)||skill.period<2||!Number.isSafeInteger(skill.bonus)||skill.bonus<1)return false;
  // A lethal player strike ends that turn before the foe has a chance to reply.
  const turns=b.turn-(b.enemyHp===0?1:0),last=turns-turns%skill.period;
  if(last===0)return !hit;
  return hit?.name===skill.name&&hit.turn===last&&typeof hit.guarded==='boolean'&&
    (!hit.preempted||hit.preempted===true&&b.card?.effect==='first'&&b.card.used&&!hit.guarded)&&
    (b.turn!==last||hit.guarded===(b.lastMove==='defend'));
 }
 function validRaidMask(spec,prize,bag){
  if(!spec.mask)return !prize.mask&&!prize.maskResult;
  const held=bag.find(m=>m.itemId===spec.mask&&m.type==='mask');
  if(prize.maskResult==='won')return !!held&&prize.mask?.itemId===spec.mask&&prize.mask.name===held.name;
  return !prize.mask&&(prize.maskResult==='miss'||(prize.maskResult==='complete'&&!!held));
 }
 // Experimental building, 2012. Preserve the original four-stage receipt.
 const labShape=x=>x&&Number.isSafeInteger(x.hp)&&x.hp>0&&[1,2,3,4].includes(x.gate)&&
  Number.isSafeInteger(x.server)&&x.server>0&&typeof x.review==='boolean';
 const sameLab=(a,b)=>['hp','gate','server','review'].every(key=>a?.[key]===b?.[key]);
 function validLab(b,spec,progress){
  const {lab:x,receipt:r,target:t}=b;
  if(x===undefined)return r?.lab===undefined&&
   !(t?.key==='raid:5:4'&&t.combat?.maxHp!==spec?.stages[3]?.combat?.maxHp);
  const boss=spec?.stages?.[3],base=b.combat?.stats?.total?.stamina;
  if(!labShape(x)||spec?.id!==5||t.key!=='raid:5:4'||t.depth!==4||t.id!==5||!t.raid||
     b.scene!=='boxSchool'||b.server!==x.server||b.gate!==x.gate||b.entry?.orders!==0||b.entry.energy!==0||
     !Number.isSafeInteger(base)||x.hp!==base+(b.gate===2?16:0)||b.combat.maxHp!==x.hp||
     b.enemyMaxHp!==x.hp||b.playerMaxHp!==x.hp||t.combat?.maxHp!==x.hp||
     !['attackDamage','guard','strength','agility','attribute'].every(k=>t.combat[k]===boss?.combat?.[k])||
     b.playerHp<0||b.enemyHp<0||b.playerHp>x.hp||b.enemyHp>x.hp||
     b.turn===0&&(b.playerHp!==x.hp||b.enemyHp!==x.hp)||
     x.review&&(b.card||b.earnsTickets||b.dungeonSession))return false;
  const won=b.status==='won';
  if(progress.wins.length!==(x.review||won?4:3))return false;
  if(b.status==='active')return !r&&!progress.lab;
  if(r?.id!=='expedition:'+b.id||!sameLab(x,r.lab)||r.key!==t.key||r.areaId!==5||r.depth!==4||
     r.scene!==b.scene||r.first!==false||r.entry?.orders!==0||r.entry.energy!==0||
     x.review&&(r.raid||r.xpAdded!==0||r.tickets||r.cardUsed||r.drop))return false;
  if(!won)return !r.raid&&!progress.lab;
  return b.enemyHp===0&&b.playerHp>0&&b.attacks>0&&
   (x.review||r.raid?.depth===4&&r.raid.total===4&&r.raid.complete===true)&&
   progress.lab?.receiptId===r.id&&sameLab(x,progress.lab);
 }
 function validRaids(value,catalog){
  return Object.entries(value?.raids??{}).every(([id,r])=>{
   const spec=catalog.raids?.find(item=>String(item.id)===id);
   if(!spec||!r||!Number.isSafeInteger(r.enteredAt)||r.orders!==spec.orders||r.energy!==spec.energy||
     !Array.isArray(r.wins)||r.wins.length>spec.stages.length||
     !r.wins.every((w,i)=>{
      const s=spec.stages[i];
      return w.key===s.key&&Number.isSafeInteger(w.xpAdded)&&w.xpAdded>=0&&
       (s.prizeMask?!!w.drop&&validRaidMask({mask:s.prizeMask},w.drop,value.bag):!w.drop);
     }))return false;
   if(r.lab!==undefined&&(spec.id!==5||!labShape(r.lab)||r.wins.length!==4||
      !Number.isSafeInteger(r.lab.at)||typeof r.lab.receiptId!=='string'||!r.lab.receiptId.startsWith('expedition:')||
      r.lab.review===r.wins.some(w=>w.receiptId===r.lab.receiptId)||
      !r.lab.review&&r.wins[3].receiptId!==r.lab.receiptId))return false;
   const c=r.chest;
   return c===null||r.wins.length===spec.stages.length&&c?.itemId===spec.reward.itemId&&
     c.quantity===spec.reward.quantity&&c.name===spec.reward.name&&Number.isSafeInteger(c.claimedAt)&&
     Number.isSafeInteger(value.relicStock?.[c.itemId])&&value.relicStock[c.itemId]>=0&&validRaidMask(spec,c,value.bag);
  });
 }
 function validDecember(b,target,bag){
  const pair=target.decemberMasks,r=b.receipt;
  if(b.december!==true||!target.maskPool||pair?.length!==2||b.target.id!==target.id||
     !pair.every((id,i)=>id===b.target.decemberMasks?.[i])||b.gate!==0||r?.envoyPrize)return false;
  if(b.envoyUntil!==undefined&&(target.id!==2302||!Number.isSafeInteger(b.envoyUntil)||b.envoyUntil<=b.startedAt))return false;
  if(b.status!=='won')return !r?.mask&&!r?.maskResult;
  const held=id=>bag.find(m=>m.itemId===id&&m.type==='mask');
  if(r?.maskResult==='won'){
   const id=r.mask?.itemId;
   return pair.includes(id)&&(id!==target.envoyMask||b.envoyUntil>b.startedAt)&&!!held(id)&&held(id).name===r.mask.name;
  }
  if(r?.mask)return false;
  if(r?.maskResult==='complete')return pair.every(held);
  if(r?.maskResult==='envoy')return target.id===2302&&!b.envoyUntil&&!!held(pair[0]);
  return r?.maskResult==='miss';
 }
 function validEnvoy(b,target,bag){
  if(b.december!==undefined)return validDecember(b,target,bag);
  const prize=b.receipt?.envoyPrize;
  if(b.envoyUntil===undefined)return prize===undefined;
  if(!target.envoyMask||target.envoyMask!==b.target.envoyMask||!Number.isSafeInteger(b.envoyUntil)||
     !Number.isSafeInteger(b.startedAt)||b.envoyUntil<=b.startedAt)return false;
  if(b.status!=='won')return prize===undefined;
  const held=bag.find(m=>m.itemId===target.envoyMask&&m.type==='mask');
  if(prize?.maskResult==='won')return !!held&&prize.mask?.itemId===held.itemId&&prize.mask.name===held.name;
  return !prize?.mask&&(prize?.maskResult==='complete'?!!held:prize?.maskResult==='miss'&&!held);
 }
 const summerStops=['boxSchool','illusionSwamp','gravelDesert','deepSea','jurassicForest','blackHole'];
 function validSnowman(value){
  const b=value?.expedition,d=value?.snowman,challenge=b?.target?.key==='event:snowman';
  if(!challenge&&(b?.winterDay!==undefined||b?.receipt?.winter!==undefined))return false;
  if(!d)return !challenge;
  const target=t=>t?.id===0&&t.depth===0&&t.scene==='midao'&&t.name==='雪人呆呆'&&t.art==='snowman'&&
   t.key==='event:snowman'&&t.arena==='winter'&&t.xp===0&&!t.itemId&&!t.raid&&t.combat?.maxHp===44&&t.combat.attackDamage===6;
  const validWin=w=>w&&typeof w.battle==='string'&&Number.isSafeInteger(w.at)&&
   w.day===Math.floor((w.at+28800000)/86400000)&&w.item==='60032'&&[0,1].includes(w.amount);
  if(!target(d.target)||!Number.isSafeInteger(d.day)||!Number.isSafeInteger(d.stars)||d.stars<0||
     d.season!==null&&!Number.isSafeInteger(d.season)||
     d.win!==null&&(!d.season||!validWin(d.win)||d.win.day!==d.day||d.win.amount>d.stars))return false;
  if(!challenge)return true;
  if(!target(b.target)||b.scene!=='midao'||b.rules?.energy!==0||b.gate||b.card||b.bounty||b.assist||
     b.dungeonSession||b.raid||b.winterDay!==Math.floor((b.startedAt+28800000)/86400000))return false;
  const r=b.receipt;
  if(b.status==='active')return !r;
  if(!r||r.id!=='expedition:'+b.id||r.key!==d.target.key||r.scene!==b.scene||r.areaId!==0||r.depth!==0||
     r.xpAdded!==0||r.first||r.itemId||r.fortune||r.sports||r.nianPoints||r.bounty||r.material||r.mask||r.cardUsed)return false;
  if(b.status!=='won')return r.winter===undefined;
  return b.enemyHp===0&&b.attacks>0&&validWin(r.winter)&&r.winter.battle===b.id&&r.winter.day===b.winterDay&&
   r.winter.at===b.endedAt&&(d.day!==b.winterDay||d.win?.battle===b.id&&d.win.amount===r.winter.amount);
 }
 function validDuoduo(value){
  const b=value?.expedition,d=value?.duoduo;
  const challenge=b?.target?.key==='event:duoduo';
  const active=challenge&&b.status==='active';
  if(!challenge&&(b?.summerDraw!==undefined||b?.receipt?.summer!==undefined))return false;
  if(!d)return !challenge;
  const valid=t=>t?.id===0&&t.depth===0&&t.key==='event:duoduo'&&t.name==='多多'&&t.art==='duoduo'&&
   t.level===4&&t.itemId===null&&t.xp===0&&!t.raid&&t.combat?.maxHp===42&&t.combat.attackDamage===6;
  if(![d.draws,d.used,d.remaining].every(n=>Number.isSafeInteger(n)&&n>=0)||d.draws!==d.used+d.remaining||
     d.active!==active||!valid(d.target)||d.target.scene!==scene||d.nearby!==summerStops.includes(scene))return false;
  if(!challenge)return true;
  if(!valid(b.target)||!summerStops.includes(b.scene)||b.rules?.energy!==0||b.gate||b.summerDraw!==d.used||
     !d.used||b.bounty||b.card||b.assist||b.dungeonSession||b.raid)return false;
  const r=b.receipt;
  if(active)return !r;
  if(!r||r.id!=='expedition:'+b.id||r.key!==d.target.key||r.scene!==b.scene||r.areaId!==0||r.depth!==0||
     r.xpAdded!==0||r.first||r.itemId||r.fortune||r.sports||r.nianPoints||r.bounty||r.material||r.mask||r.cardUsed)return false;
  if(b.status!=='won')return r.summer===undefined;
  const m=r.summer;
  return b.enemyHp===0&&b.attacks>0&&m?.source==='duoduo:'+b.id&&m.kind==='canes'&&m.amount===16&&
   Number.isSafeInteger(b.endedAt)&&m.day===Math.floor((b.endedAt+28800000)/86400000)&&
   typeof m.lit==='boolean'&&Number.isSafeInteger(m.stars)&&m.stars>0&&m.stars<=30;
 }
 function validLight(value){
  const b=value?.expedition,t=b?.target,r=b?.receipt;
  if(t?.key!=='event:light')return r?.lights===undefined;
  if(!summerStops.includes(b.scene)||t.id!==0||t.depth!==0||t.name!=='兔子怪'||t.art!=='bunny'||
     t.scene!==b.scene||t.level!==3||t.itemId!==null||t.xp!==0||t.combat?.maxHp!==36||t.combat.attackDamage!==6||
     b.rules?.energy!==0||b.gate||b.bounty||b.card||b.assist||b.dungeonSession||b.raid||b.rabbitUntil!==undefined)return false;
  if(b.status==='active')return !r;
  if(!r||r.id!=='expedition:'+b.id||r.key!==t.key||r.scene!==b.scene||r.areaId!==0||r.depth!==0||
     r.xpAdded!==0||r.first||r.itemId||r.fortune||r.sports||r.nianPoints||r.bounty||r.material||r.mask||r.cardUsed||
     r.summer||r.tickets||r.rabbitEnvoy!==undefined)return false;
  if(b.status!=='won')return r.lights===undefined;
  const d=r.lights;
  return b.enemyHp===0&&b.attacks>0&&d?.source==='rabbit'&&d.amount===10&&d.at===b.endedAt&&
   Number.isSafeInteger(d.at)&&Number.isSafeInteger(d.babies)&&d.babies>=10&&d.babies%5===0;
 }
 function validRabbit(value){
  const b=value?.expedition,c=value?.rabbit,first=c?.first,t=c?.target;
  const rabbit=b?.target?.key==='event:rabbit';
  if(!c)return !rabbit;
  const xp=n=>Number.isSafeInteger(n)&&n>=0&&n<=200;
  const valid=t=>t?.id===0&&t.depth===0&&t.scene==='5'&&t.name==='兔子怪怪'&&t.key==='event:rabbit'&&
    t.art==='bunny'&&t.xp===100&&t.envoyXp===200&&t.level===3&&t.combat?.maxHp===50&&t.combat.attribute==='木'&&!t.raid&&!t.itemId;
  if(!valid(t)||first!==null&&(!xp(first?.xpAdded)||first.xpAdded>value.totalXp||typeof first.envoy!=='boolean'||
     first.xpAdded>(first.envoy?200:100)||value.nextLevelXp!==null&&first.xpAdded!==(first.envoy?200:100)||
     !Number.isSafeInteger(first.at)||typeof first.id!=='string'||!first.id.startsWith('expedition:')))return false;
  if(!rabbit)return b?.rabbitUntil===undefined;
  if(!valid(b.target)||b.scene!=='5'||b.gate!==0||b.rules?.energy!==0||b.card||b.dungeonSession||b.bounty||b.assist||
     !Number.isSafeInteger(b.startedAt)||b.rabbitUntil!==null&&(!Number.isSafeInteger(b.rabbitUntil)||b.rabbitUntil<=b.startedAt))return false;
  const r=b.receipt;
  if(b.status==='active')return !r&&first?.id!=='expedition:'+b.id;
  if(!r||r.id!=='expedition:'+b.id||r.key!==t.key||r.scene!=='5'||r.areaId!==0||r.depth!==0||
     !xp(r.xpAdded)||r.itemId||r.nianPoints||r.sports||r.fortune||r.mask||r.cardUsed||r.material||r.bounty||
     r.rabbitEnvoy!==(b.rabbitUntil!==null)||r.first!==(first?.id===r.id))return false;
  if(b.status!=='won')return !r.first&&!r.xpAdded;
  return !!first&&b.enemyHp===0&&b.attacks>0&&
   (r.first?first.envoy===r.rabbitEnvoy&&first.at===b.endedAt&&first.xpAdded===r.xpAdded:!r.xpAdded&&first.at<=b.startedAt);
 }
 function validStones(b,t,k){
  const s=b.receipt?.stones,demon=b.receipt?.demonStone;
  if(demon!==undefined&&(!t.stones||b.status!=='won'||demon?.quantity!==1))return false;
  if(!t.stones)return b.target.stones===undefined&&s===undefined;
  if(![2401,2402].includes(t.id)||t.stones!==5||b.target.stones!==t.stones||b.scene!==t.scene||
     !Number.isSafeInteger(k.craterStones)||k.craterStones<0)return false;
  if(b.status!=='won')return s===undefined;
  const r=b.receipt;
  return b.enemyHp===0&&b.attacks>0&&r?.areaId===t.id&&r.key===t.key&&r.scene===t.scene&&r.depth===0&&
    Number.isSafeInteger(s?.before)&&s.before>=0&&s.quantity===t.stones&&
    Number.isSafeInteger(s.after)&&s.after===s.before+s.quantity&&
    Number.isSafeInteger(s.donated??0)&&(s.donated??0)>=0&&(s.donated??0)%25===0&&
    Number.isSafeInteger(k.craterDonated)&&k.craterDonated>=(s.donated??0)&&k.craterDonated%25===0&&
    s.after+(s.donated??0)===k.craterStones+k.craterDonated;
 }
 function adopt(result,catalog){
  const value=result?.kunta;
  if(!Number.isSafeInteger(result?.serverTime)||!Array.isArray(catalog?.areas)||!Array.isArray(catalog?.gates)||
    !catalog.habitats||!catalog.rules||value!==null&&(!value||value.account!==owner||!Number.isSafeInteger(value.revision)||
    value.revision<(k?.revision??0)||!value.dojo||!value.explored||!Array.isArray(value.bag)||!value.loadout||!Array.isArray(value.slots)))
    throw Error('探险进度需要重新核对。');
  if(value?.dungeonHours!==undefined&&(!Array.isArray(value.dungeonHours)||value.dungeonHours.length!==2||
   !value.dungeonHours.every(validSession)||value.dungeonHours[1].start-value.dungeonHours[0].end!==7200000))
   throw Error('活动时间需要重新核对。');
  if(!validRaids(value,catalog))throw Error('副本探险记录需要重新核对。');
  if(castle&&!castle.valid(result))throw Error('古堡的钥匙、落点或战局需要重新核对。');
  if(!root.BoxCampus.valid(value))throw Error('麻辣课堂的券数或棋子位置需要重新核对。');
  if(!validSnowman(value))throw Error('雪人呆呆的挑战记录需要重新核对。');
  if(!validDuoduo(value))throw Error('多多挑战记录需要重新核对。');
  if(!validLight(value))throw Error('兔子怪战况或爱心宝宝数量需要重新核对。');
  if(maze&&!maze.valid(value,scene))throw Error('蘑菇迷宫的战报或通道需要重新核对。');
  if(!validRabbit(value))throw Error('小庄首胜记录需要重新核对。');
  const b=value?.expedition;
  if(b){
   const target=b.castle||b.campusRoll||b.target?.key==='event:light'?b.target:b.mushroom&&maze?b.target:b.target?.key==='event:snowman'?value.snowman.target:b.target?.key==='event:duoduo'?value.duoduo.target:b.target?.key==='event:rabbit'?value.rabbit.target:b.target?.id===0&&b.target?.depth===0?{key:'event:nian',art:'nian'}:
    (b.target?.raid?catalog.raids:catalog.areas)?.find(v=>v.id===b.target?.id)?.stages.find(t=>t.depth===b.target?.depth);
   if(b.target?.raid&&!value.raids?.[b.target.id])throw Error('未找到副本入场记录。');
   const spec=b.target?.raid&&catalog.raids?.find(r=>r.id===b.target.id);
   if(!validLab(b,spec,value.raids?.[5]))throw Error('实验楼首领体力与本场记录不符，请重新核对。');
   if(!validOxygen(b,spec?.oxygen))throw Error('随身氧气记录需要重新核对。');
   if(b.assist&&(b.target.raid||!b.target.depth||b.assist.id!==b.target.id||
      b.assist.day!==Math.floor((b.startedAt+28800000)/86400000)||typeof b.assist.assignment!=='string'||!b.assist.assignment)||
      b.receipt?.assist&&(!b.assist||b.status!=='won'||b.receipt.assist.id!==b.assist.id||
      b.receipt.assist.day!==b.assist.day))throw Error('悬赏协助记录需要重新核对。');
   if(!target||!validDragonTickets(b,target,result.growth)||!validStones(b,target,value)||!validExperience(b,target)||!validCounter(b,target)||!root.BoxBattleBoard.validSummerCase(b)||!validEnvoy(b,target,value.bag)||target.key!==b.target.key||b.target.scene!==b.scene||b.target.art!==target.art||
      !['active','won','lost','scope-left','expired','abandoned'].includes(b.status)||
      b.status==='active'&&(b.scene!==scene||b.server!==server||visit||team)||
      b.status!=='active'&&b.receipt?.outcome!==b.status||
      !Number.isSafeInteger(b.turn)||b.turn<0||!Number.isSafeInteger(b.playerHp)||!Number.isSafeInteger(b.enemyHp)||
      !Number.isSafeInteger(b.nextTurnAt)||!Number.isSafeInteger(b.expiresAt)||!b.combat||!b.ownedLoadout||!Array.isArray(b.log))
    throw Error('探险战况需要重新核对。');
  }
  const first=!data;
  const changed=JSON.stringify(k?.expedition)!==JSON.stringify(b);
  if(changed)stopMotion();
  k=value;data=catalog;sentAt=result.serverTime;tick=performance.now();fetchFailed=false;
  if(first){
   selectDepth();
   const depths=query.getAll('depth'),asked=depths.length===1&&/^[1-6]$/.test(depths[0])?Number(depths[0])-1:-1;
   const row=route();
   if(asked>=0&&row&&!row.field&&open(row,asked))selected=asked;
  }
  if(b?.status==='active'&&b.target.maskPool)december=!!b.december;
  if(!fromBook&&b?.status==='active'&&(changed||view!=='album')){
   if(view!=='battle')board.dismiss();view='battle';
  }
 }
 async function refresh(message=''){
  if(!live()||busy||retry)return;
  const n=++serial;busy=true;auto=false;stopMotion();problem=message;render();
  try{
   const [catalog,result]=await Promise.all([data??request('/catalog').then(r=>({...r.expeditions,growth:r.rules,masks:(r.items||[]).filter(i=>i.type==='mask')})),request('')]);
   if(!live()||n!==serial)return;
   adopt(result,catalog);
   if(stale())throw Error('还有更新的探险记录，请重新读取。');
   forks?.read();
   castle?.read(result);
  }catch(err){if(live()&&n===serial){problem=err.message||'暂时不能读取探险记录。';fetchFailed=true;}}
  finally{if(live()&&n===serial){busy=false;render();}}
 }
 function animate(body,before,result){
  const b=k?.expedition;
  if(body.action!=='expeditionTurn'||document.hidden||result.replayed||!arena?.motion||!before||
   b?.id!==before.id||body.turn!==before.turn||b.turn!==before.turn+1)return;
  const plan={key:b.id+':'+b.turn,snapshot:b,move:body.move,enemyDamage:Math.max(0,before.enemyHp-b.enemyHp),
   playerDamage:Math.max(0,before.playerHp-b.playerHp),playerHeal:Math.max(0,b.playerHp-before.playerHp),
   counter:b.enemyHp>0&&!(body.move==='attack'&&before.card?.effect==='first'&&!before.card.used),playerMove:body.move==='defend'?'guard':['punch','wheel','kick'][(b.turn-1)%3],
   enemyMove:b.counterSkill?.turn===b.turn?'skyKick':['spin','leaf','charge'][(b.turn-1)%3]};
  shown={me:before.playerHp,enemy:before.enemyHp};motion=true;
  const current=()=>live()&&motion&&arena?.key===b.id&&k.expedition===b;
  const played=arena.motion.playTurn(plan,{
   onImpact(side){if(current()){shown[side]=side==='me'?b.playerHp:b.enemyHp;arena.update(shown,k.avatar);}},
   onDone(){if(current()){motion=false;shown=null;render();}}
  });
  if(!played){motion=false;shown=null;}
 }
 async function submit(body){
  if(!live()||busy||motion||retry&&retry!==body)return;
  const inCastle=castle?.writing(body);
  if(inCastle)castle.remember(body);
  const scouting=forks?.writing(body);
  if(scouting)forks.remember(body);
  const n=++serial,before=k?.expedition;busy=true;problem='';render();
  try{
   const result=await request('/action',body);
   if(!live()||n!==serial)return;
   if(body.action==='openRaidChest'){
    const record=result.kunta?.raids?.[body.areaId]?.chest,r=result.chest;
    if(!record||r?.areaId!==body.areaId||r.itemId!==record.itemId||r.quantity!==record.quantity||r.claimedAt!==record.claimedAt||
      r.maskResult!==record.maskResult||r.mask?.itemId!==record.mask?.itemId)
     throw Error('宝箱记录未能核对，请重试。');
   }
   if(body.action==='takeOxygen'){
    const air=result.air,b=result.kunta?.expedition;
    if(!air||air.expeditionId!==body.expeditionId||air.window!==body.window||
       !result.replayed&&(b?.id!==body.expeditionId||air.bonusMs!==before?.oxygen?.bonusMs||
       b?.oxygen?.lastWindow!==air.window||air.count!==b.oxygen.count||air.expiresAt!==b.expiresAt))
     throw Error('氧气包记录未能核对，请重试。');
   }
   if(body.action==='startRaid'&&!result.replayed){
    const b=result.kunta?.expedition;
    if(body.braveHp!==b?.lab?.hp||body.braveHp&&
       (b.lab.gate!==body.gate||b.lab.server!==body.server||b.status!=='active'||b.turn!==0||
        b.lab.review!==(k.raids[5].wins.length===4)))
     throw Error('勇者开场体力或入场记录未能核对。');
   }
   if(body.action==='startRaid'&&!result.replayed&&
     (result.kunta?.expedition?.target?.key!==raidSpec()?.stages[body.depth-1]?.key||
      result.kunta?.expedition?.entry?.orders!==body.orders||result.kunta?.expedition?.entry?.energy!==body.energy))
    throw Error('副本入场记录未能核对，请重试。');
   if(body.action==='startTurban'&&!result.replayed){
    const b=result.kunta?.expedition;
    if(!b?.december||b.target?.id!==body.areaId||b.scene!==body.scene||b.server!==body.server||b.status!=='active'||
       b.turn!==0||body.envoy!==!!b.envoyUntil)throw Error('黄巾挑战记录未能核对，请重试。');
   }
   if((body.action==='rollCampus'||body.action==='startCampus')&&!root.BoxCampus.received(result,body,k))
    throw Error('课堂体验记录未能核对，请重试原操作。');
   if(body.action==='startSnowman'&&!result.replayed){
    const b=result.kunta?.expedition;
    if(b?.target?.key!=='event:snowman'||b.scene!==scene||b.server!==server||b.status!=='active'||b.turn!==0||
       b.winterDay!==body.day)throw Error('呆呆的入场记录没有核对上，请重试。');
   }
   if(body.action==='startDuoduo'&&!result.replayed){
    const b=result.kunta?.expedition;
    if(b?.target?.key!=='event:duoduo'||b.scene!==scene||b.server!==server||b.status!=='active'||b.turn!==0||
       b.summerDraw!==k.duoduo.used+1||result.kunta.duoduo?.draws!==k.duoduo.draws)
     throw Error('未核对挑战机会，请重试。');
   }
   if(body.action==='startLight'&&!result.replayed){
    const b=result.kunta?.expedition;
    if(b?.target?.key!=='event:light'||b.scene!==scene||b.server!==server||b.status!=='active'||b.turn!==0)
     throw Error('兔子怪挑战入场记录未能核对，请重试。');
   }
   if(body.action==='startRabbit'&&!result.replayed){
    const b=result.kunta?.expedition;
    if(b?.target?.key!=='event:rabbit'||b.scene!==scene||b.server!==server||b.status!=='active'||b.turn!==0||body.envoy!==(b.rabbitUntil!==null))
     throw Error('小庄挑战入场记录未能核对，请重试。');
   }
   if(inCastle)castle.verify(result,body);
   if(scouting)forks.verify(result,body);
   if(maze?.isAction(body.action)&&!maze.verified(result,body))throw Error('未核对迷宫的原单，请重试。');
   adopt(result,data);retry=null;board.dismiss();
   if(inCastle)castle.receive(result,body);
   if(scouting)forks.receive(result);
   if(body.action==='rollCampus'){
    campusMove=k.campus?.last?.requestId===body.requestId;
    if(k.expedition?.status!=='active')view='route';
   }
   if(body.action==='startCampus'){
    const b=k.expedition;
    if(b?.campusRoll===body.rolls&&b.scene===scene&&b.server===server)view='battle';
    else if(b?.status!=='active')view='route';
    auto=false;
   }
   if(body.action==='leaveExpedition'&&k.expedition?.status!=='active'){
    view=before?.target.raid&&raidSpec()?.id===before.target.id?'raid':'route';if(!classmate)selectDepth();classmate=null;
    if(before?.mushroom&&maze&&route()&&k.mushroom){
     maze.returnToHall(before.mushroom.mode);
     view='mushroom';
    }
   }
   if(['startLight','startRabbit','startDuoduo','startSnowman'].includes(body.action)){
    const key=body.action==='startLight'?'event:light':body.action==='startSnowman'?'event:snowman':body.action==='startRabbit'?'event:rabbit':'event:duoduo';
    if(k.expedition?.target?.key===key&&k.expedition.scene===scene&&k.expedition.server===server)view='battle';
    else problem='挑战记录已更新，请查看当前进度。';
    auto=false;
   }
   if(['startExpedition','startTurban','startNian'].includes(body.action)&&k.expedition?.id){view='battle';auto=false;}
   if(body.action==='startRaid'){
    view=k.expedition?.status==='active'||k.expedition?.target?.raid&&k.expedition.target.id===body.areaId?'battle':'raid';
    auto=false;
   }
   if(!stale())animate(body,before,result);
  }catch(err){
   if(!live()||n!==serial)return;
   if(inCastle){
    // Recover by reading the actual move or encounter. Never cast another die on a timeout.
    castle.failed(err);busy=false;auto=false;return refresh(err.status&&err.status<500?err.message:'');
   }
   if(scouting){
    // A fork has a permanent per-side receipt. Read that receipt instead
    // of resubmitting an uncertain write, even when the box was empty.
    forks.failed(err);busy=false;return refresh();
   }
   auto=false;problem=err.message||'未收到探险结果';
   // An ambiguous response may follow a committed write. Only replay the
   // identical body (including requestId); never manufacture another charge.
   retry=!err.status||err.status>=500?body:null;
   if(!retry){busy=false;board.dismiss();return refresh(problem);}
  }finally{
   if(live()&&n===serial){busy=false;if(stale()&&!retry)refresh();else render();}
  }
 }
 function mutate(action,extra={}){
  if(blocked())return;
  const needsRevision=!!maze?.isAction(action)||!!castle?.isAction(action)||['exploreFork','openForkChest','startExpedition','startTurban','startRaid','openRaidChest','startNian','startLight','startRabbit','startDuoduo','startSnowman','rollCampus','startCampus','equip','unequip'].includes(action);
  if(needsRevision&&k.busy)return;
  try{
   const id=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
   return submit({action,...extra,...needsRevision?{expectedRevision:k.revision}:{},requestId:id});
  }catch{problem='无法生成请求编号，请刷新重试。';render();}
 }
 function change(next){if(busy||retry)return;if(next!=='album'){chosenFind='';fromChest=false;sortByLevel=false;fromRow=0;}if(next!=='prepare')classmate=null;board.dismiss();problem='';view=next;render();}
 // A previous chest may have given a mask without opening the next
 // ordinary stage. Offer the earliest playable gap, then its prerequisite.
 function maskRoute(row){
  const missing=row.stages.filter(t=>!heldMask(t)),count=row.stages.length-missing.length;
  const next=missing.find(t=>open(row,t.depth-1));
  if(next)return {target:next,label:'找第 '+next.depth+' 关',count};
  if(missing.length){
   const target=row.stages.find(t=>!earned(t));
   return {target,label:'先过第 '+target.depth+' 关',count};
  }
  return {target:row.stages.find(t=>heldMask(t)?.equippedSlot==='mask')||row.stages[0],label:'已集齐',count};
 }
 function maskRow(row){
  const {target,count,label}=maskRoute(row);
  const title=button('',()=>{fromRow=row.id;chosenFind=target.key;render();},'ex-dungeon ex-hunt');
  const habitat=data.habitats[row.scene],advice=row.recommendedLevel?'推荐 '+row.recommendedLevel+' 级以上':'';
  title.dataset.area=row.id;
  title.setAttribute('aria-label',[row.name,habitat,advice,'已收集 '+count+' / '+row.stages.length,label].filter(Boolean).join('，'));
  title.append(el('b','',row.name),el('small','',habitat));
  if(advice)title.append(el('small','ex-advice',advice));
  title.append(el('span','',count+'/'+row.stages.length+' · '+label+' ›'));
  return title;
 }
 function album(){
  const book=el('section','ex-book'),areas=data.areas.filter(v=>!v.field),stages=areas.flatMap(row=>row.stages);
  const ready=stages.every(t=>t.bossMask&&maskFor(t));
  const masks=ready&&maskBook,entries=stages.filter(masks?heldMask:earned),max=Math.ceil(areas.length/4);
  book.append(el('h1','',masks?'面具图鉴':'探险图鉴'),el('p','ex-count','已收集 '+entries.length+' / '+stages.length));
  if(ready)book.append(button(masks?'查看藏品':'面具图鉴',()=>{
   if(sortByLevel)page=0;
   maskBook=!maskBook;sortByLevel=false;render();
   app.querySelector('.ex-switch-book')?.focus?.({preventScroll:true});
  },'ex-mini ex-switch-book'));
  if(masks&&areas.some(row=>row.recommendedLevel)){
   if(sortByLevel)areas.sort((a,b)=>(a.recommendedLevel??Infinity)-(b.recommendedLevel??Infinity));
   book.append(button(sortByLevel?'按地图排':'按等级排',()=>{
    sortByLevel=!sortByLevel;page=0;render();
    app.querySelector('.ex-sort-level')?.focus?.({preventScroll:true});
   },'ex-mini ex-sort-level'));
  }
  const grid=el('div','ex-collection');
  for(const row of areas.slice(page*4,page*4+4)){
   if(masks)grid.append(maskRow(row));
   else{
    const title=el('div','ex-dungeon');title.append(el('b','',row.name),el('small','',data.habitats[row.scene]));grid.append(title);
   }
   for(const t of row.stages){
    const own=masks?heldMask(t):earned(t),cell=button('',()=>{chosenFind=t.key;render();},'ex-item'+(own?' lit':''));
    cell.dataset.key=t.key;cell.dataset.rarity=t.depth;cell.title=t.name+' · '+t.grade+'　'+(own?'已收集':'通关第 '+t.depth+' 关获得');
    if(masks)cell.title=maskFor(t).name+'　'+(own?'已收集':'挑战第 '+t.depth+' 关有机会获得');
    cell.setAttribute('aria-label',cell.title);
    cell.append(masks?root.BoxKuntaCard.icon(maskFor(t)):image(t),el('span','',t.grade));
    if(masks&&own?.equippedSlot==='mask')cell.append(el('b','ex-worn','佩戴中'));
    grid.append(cell);
   }
  }
  const footer=el('nav','ex-pager');
  footer.append(button('上一页',()=>{page--;render();},'ex-mini',page===0),el('b','',(page+1)+' / '+max),
   button('下一页',()=>{page++;render();},'ex-mini',page>=max-1),button(fromBook?'返回背包':'返回探险',fromBook?close:()=>change('route'),'ex-mini'));
  book.append(grid,footer);app.append(book);
  const entry=stages.find(t=>t.key===chosenFind);
  if(entry)specimen(areas.find(a=>a.id===entry.id),entry,book);
 }
 let chosenFind='';
 function specimen(row,t,book){
  const shade=el('div','ex-page-shade'),panel=el('section','ex-specimen');
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
  panel.setAttribute('aria-label',t.name+' · '+t.grade);
  panel.dataset.rarity=String(t.depth);
  const mask=maskBook&&maskFor(t);
  const found=mask?heldMask(t):earned(t),sheet=el('div','ex-nameplate');
  sheet.append(mask?root.BoxKuntaCard.icon(mask):image(t),el('b','',found?'已收集':'未收集'));
  if(mask)panel.setAttribute('aria-label',mask.name);
  const way=titleOf(row,roomOf(row,t.depth))+' · 第 '+t.depth+' 关';
  const detail=el('div','ex-find-copy'),here=row.id===areaId;
  if(mask)detail.append(el('h2','',mask.name),el('p','',mask.description),
   el('p','ex-origin',data.habitats[row.scene]+' › '+way),
   el('p','',found?bossProgress(t):'每次战胜本关首领有 1/3 机会获得，连续两胜未得，下次胜利必得。'),
   el('small','',found?'到隐卫背包或备战页的面具栏穿戴。':open(row,t.depth-1)?bossProgress(t):'须先通关第 '+(t.depth-1)+' 关。'));
  else detail.append(el('h2','',t.name+' · '+t.grade),el('p','',row.observation),
   el('p','ex-origin',data.habitats[row.scene]+' › '+way),
   el('small','',open(row,t.depth-1)?(found?'首通奖励不重复，仍可挑战收集面具。':'首次挑战成功后，图鉴里就会有它。'):'先通过第 '+(t.depth-1)+' 关，才能挑战这一关。'));
  if(mask&&row.recommendedLevel){
   const advice=el('div','ex-recommended');
   advice.append(el('b','','2013 年六关版 · 推荐 '+row.recommendedLevel+' 级以上'),
    el('small','','建议仅供参考。'+(mask.levelReq?'本地 '+mask.levelReq+' 级可佩戴。':'')));
   detail.append(advice);
  }
  if(fromRow&&found&&row.stages.some(stage=>!heldMask(stage)))
   detail.append(el('small','ex-prereq','这枚已入手。先过本关，再去找下一枚。'));
  const buttons=el('nav');
  function back(){
   if(fromChest){
    change('raid');app.querySelector('.ex-see-mask')?.focus?.({preventScroll:true});return;
   }
   chosenFind='';
   if(fromRow){
    const id=fromRow;fromRow=0;render();
    Array.from(app.querySelectorAll('.ex-hunt')).find(b=>Number(b.dataset.area)===id)?.focus?.({preventScroll:true});return;
   }
   render();
   app.querySelectorAll('.ex-item')[Array.from(book.querySelectorAll('.ex-item')).findIndex(b=>b.dataset.key===t.key)]?.focus?.();
  }
  const cancel=button(fromChest?'返回宝箱':'返回图鉴',back,'ex-mini');
  const go=button(here?'选择此关':'前往探险',()=>{
   if(chosenFind!==t.key||blocked()||!open(row,t.depth-1)||k.busy||visit||team)return;
   if(here){selected=t.depth-1;change('route');}
   else host.postMessage({type:'box-world:journey-go',rule:'explore',destination:row.scene,target:row.id,depth:t.depth},root.location.origin);
  },'ex-start',blocked()||!open(row,t.depth-1)||!!k.busy||!!visit||!!team);
  buttons.append(cancel,go);
  detail.append(buttons);panel.append(sheet,detail);shade.append(panel);
  panel.addEventListener('keydown',e=>{
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!busy)back();}
   if(e.key==='Tab'){e.preventDefault();(go.disabled||e.target===go?cancel:go).focus?.();}
  });
  book.inert=true;app.append(shade);cancel.focus?.({preventScroll:true});
 }
 // Solo interiors stay inside the authenticated hub. Depth and receipt keys
 // belong to the server; browsing a room must never debit energy or issue loot.
 // The source maps 1054–1056 form one teaching block. Pairing two grades
 // per floor and assigning known campus sentries to old silhouettes is local.
 const interiors=new Set([1054,1055,1056,1058,1059,1061,1062,1064,1065,1067,1068,1069,1070,1071,1072,1073]);
 const classroom={
  1055:[[4,1072],[5,1512]],
  1056:[[7,1513],[9,1073]]
 };
 const floorNames=['一楼','二楼','三楼'];
 const roomOf=(row,depth)=>row?.id===1?1054+Math.floor((depth-1)/2):row?.sourceId;
 const backdrop=id=>'assets/interiors/'+id+'.svg';
 const titleOf=(row,id)=>row.name+(row.id===1?floorNames[id-1054]:'');
 // The September guide describes opening a map at the top left. This
 // diagram follows the six item grades, not coordinates from a saved map.
 const recommendations={1:'20～25',5:'20～25',2:'30～35',3:'35～40',4:'40～45'};
 function firstUncleared(row){
  const next=row.stages.findIndex(t=>!earned(t));
  return next<0?row.stages.length-1:next;
 }
 const castle=root.BoxCastle?.create({
  app,host,board,el,button,foe,profile,live,blocked,change,render,refresh,mutate,time,close,submit,
  get:()=>({owner,scene,server,view,k,visit,team,busy,problem,fetchFailed,row:route(),fromCastle,fromCastleBook}),
  setView:next=>{view=next;}
 });
 const maze=root.BoxMushroomMaze?.create({
  app,host,el,button,change,render,mutate,blocked,close,get:()=>({owner,scene,server,view,k,visit,team,busy,row:route()})
 });
 if(maze)listen(root,'keydown',maze.keys);
 const forks=root.BoxExpeditionForks?.create({
  host,app,el,button,profile,live,blocked,change,render,refresh,mutate,
  get:()=>({owner,scene,server,view,k,selected,busy,problem,fetchFailed,row:route(),next:route()?firstUncleared(route()):0}),
  go:i=>{
   const row=route();
   if(view!=='fork'||busy||!row?.stages[i]||!open(row,i))return;
   selected=i;change('route');app.querySelectorAll('.ex-track .ex-grade')[i]?.focus?.({preventScroll:true});
  }
 });
 function routeMap(){
  const row=route(),current=stage(),next=firstUncleared(row);
  const known=row.stages.filter(earned).length,complete=known===row.stages.length;
  const panel=el('section','ex-book ex-atlas'),title=row.name+'地图';
  panel.setAttribute('aria-label',title);
  const meta=el('div','ex-atlas-meta');
  meta.append(el('b','',data.habitats[row.scene]+'　/　'+row.name),
   el('span','','本地路线示意 · 选关不扣精力'),el('b','','已通过 '+known+' / '+row.stages.length+' 关'));
  const main=el('div','ex-atlas-main'),trail=el('nav','ex-trail'),side=el('section','ex-atlas-info');
  trail.setAttribute('aria-label','按路线选择关卡');
  function back(i=selected){
   if(view!=='map'||row!==route()||blocked()||!open(row,i))return;
   selected=i;change('route');
   app.querySelectorAll('.ex-track .ex-grade')[i]?.focus?.({preventScroll:true});
  }
  row.stages.forEach((t,i)=>{
   const ok=open(row,i),done=earned(t),here=i===selected;
   const status=here?'你在这里':!ok?'未解锁':done?'已通过':'下一关';
   const pin=button('',()=>back(i),'ex-pin',blocked()||!ok);
   pin.dataset.index=String(i+1);pin.dataset.done=String(done);
   pin.setAttribute('aria-label','地图第 '+t.depth+' 关 · '+status);
   if(here)pin.setAttribute('aria-current','step');
   const detail=row.id===1?floorNames[roomOf(row,t.depth)-1054]+' · '+t.grade:t.grade;
   pin.title=detail+'　'+(ok?'第 '+t.depth+' 关':'请先通过第 '+i+' 关');
   pin.append(el('strong','',String(t.depth)),el('span','',status),el('small','',detail));
   trail.append(pin);
  });
  const sign=el('strong','','第 '+current.depth+' 关 · '+current.grade);
  const place=titleOf(row,roomOf(row,current.depth));
  side.append(el('h2','',place),image(current),sign,
   el('b','',current.name+'　Lv'+current.level),el('p','',earned(current)?'本关已通过':rewardText(current)));
  const range=recommendations[row.id];
  side.append(el('small','',range?'旧攻略建议 '+range+' 级 · 仅供参考':'按顺序通关，点亮六种藏品'));
  side.append(button(complete?'回到第 '+current.depth+' 关':'前往第 '+(next+1)+' 关',()=>back(complete?selected:next),'ex-start',blocked()));
  main.append(trail,side);
  const nav=el('nav','ex-atlas-nav');
  const backButton=button('收起地图',()=>back(),'ex-mini',blocked());nav.append(backButton);
  const others=data.areas.filter(a=>!a.field&&a.scene===row.scene&&a.id!==row.id);
  raidDoor(nav,'ex-mini ex-raid-link');
  forks?.launch(nav,'map');
  maze?.launch(nav);
  if(others.length){
   nav.append(el('b','','同一地图'));
   for(const a of others)nav.append(button('去'+a.name,()=>{
    if(blocked()||view!=='map'||visit||team||k.busy||row!==route())return;
    host.postMessage({type:'box-world:journey-go',rule:'explore',destination:a.scene,target:a.id,depth:firstUncleared(a)+1},root.location.origin);
   },'ex-mini',blocked()||!!visit||!!team||k.busy));
  }
  panel.append(el('h1','',title),meta,main,nav);app.append(panel);
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();back();}});
  if(!busy)backButton.focus?.({preventScroll:true});
 }
 let classmate=null;
 function choose(){
  const row=route(),t=stage();
  if(row.field)return guard(row,t);
  const id=roomOf(row,t.depth),title=titleOf(row,id),cost=data.rules.energy;
  const allowed=!blocked()&&!k.busy&&k.dojo.energy>=cost;
  const reason=k.busy?'正在战斗':k.dojo.energy<cost?'精力不足':'前往备战';
  const scene=el('section','ex-interior');
  scene.setAttribute('aria-label',title);scene.dataset.room=String(id);
  const fallback='assets/episode2/arena-'+t.arena+'-v1.png';
  const bg=el('img','ex-landscape');
  if(interiors.has(id)){
   bg.src=backdrop(id);
   bg.onerror=()=>{bg.onerror=null;bg.src=fallback;};
  }else bg.src=fallback;
  bg.alt=title;
  const heading=el('header','ex-map-name');
  const wanted=k.bounty&&!k.bounty.done&&k.bounty.id===row.id&&k.bounty.day===Math.floor((time()+28800000)/86400000);
  const map=button('地图',()=>{if(!blocked())change('map');},'ex-open-map',blocked());
  map.setAttribute('aria-label','打开探险地图');map.title='查看当前位置和前进方向';
  heading.append(map,el('small','',data.habitats[row.scene]+(wanted?' · 悬赏目标':' · 探险')),el('h1','',title));
  const track=el('nav','ex-track');
  track.setAttribute('aria-label','选择关卡');
  function jump(i){
   if(blocked()||!open(row,i)||route()!==row)return;
   selected=i;render();app.querySelectorAll('.ex-track .ex-grade')[i]?.focus?.({preventScroll:true});
  }
  row.stages.forEach((item,i)=>{
   const ok=open(row,i),known=earned(item),label='第 '+(i+1)+' 关 · '+item.grade+(known?' · 已收集':'');
   const b=button('',()=>jump(i),'ex-grade',blocked()||!ok);
   b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(i===selected));
   b.dataset.rarity=String(item.depth);
   b.title=titleOf(row,roomOf(row,item.depth))+' · '+label+(!ok?'（先通过第 '+i+' 关）':'');
   b.append(el('b','',ok?String(item.depth):'锁'),el('span','',item.grade+(known?'✓':'')));track.append(b);
  });
  const book=button('探险图鉴',()=>{
   page=Math.max(0,Math.floor(data.areas.filter(v=>!v.field).indexOf(row)/4));change('album');
  },'ex-mini ex-view-book');
  scene.append(bg,heading,track,book);
  raidDoor(scene,'ex-mini ex-raid-door');
  forks?.launch(scene,'route');
  maze?.launch(scene);
  const doors=el('nav','ex-portals');
  doors.setAttribute('aria-label','选择入口');
  for(const option of data.gates){
   const b=button('',()=>{
    if(blocked())return;
    gate=option.id;render();app.querySelectorAll('.ex-portals button')[gate-1]?.focus?.({preventScroll:true});
   },'ex-door ex-portal',blocked());
   b.title=option.hint;b.setAttribute('aria-label',option.name);
   b.setAttribute('aria-pressed',String(gate===option.id));b.dataset.gate=String(option.id);
   const icon=el('i','ex-rune');icon.setAttribute('aria-hidden','true');
   b.append(icon,el('strong','',option.name));doors.append(b);
  }
  scene.append(doors);
  const plan=guest=>{if(!blocked()&&!k.busy&&k.dojo.energy>=cost){classmate=guest;change('prepare');}};
  const actor=el('figure','ex-walker'),canvas=el('canvas');
  canvas.width=165;canvas.height=205;canvas.setAttribute('aria-label','我的昆塔');
  if(!root.BoxKuntaCard?.paintMask?.(canvas,k.loadout?.mask,k.capMask))root.BoxKuntaAppearance?.draw(canvas,k.avatar);
  actor.append(canvas,el('figcaption','',profile().name));scene.append(actor);
  const foeButton=button('',()=>plan(null),'ex-encounter',!allowed);
  foeButton.setAttribute('aria-label','挑战'+t.name+' · 第 '+t.depth+' 关');
  foeButton.title=reason;foeButton.append(image(t),el('strong','',t.name+'　Lv'+t.level));
  if(id===1056)foeButton.dataset.actor='8';
  scene.append(foeButton);
  if(id===1068&&row.id===9)castle?.clockDoor(scene);
  for(const [number,receiver] of classroom[id]||[]){
   const guard=data.areas.find(a=>a.field&&a.scene===row.scene&&a.id===receiver);
   if(!guard)continue;
   const b=button('',()=>plan(guard.stages[0]),'ex-student',!allowed);
   b.dataset.actor=String(number);b.setAttribute('aria-label','切磋：'+guard.name);
   b.title='校园守卫切磋，不替代本关收集。';
   b.append(image(guard),el('span','',guard.name));scene.append(b);
  }
  if(row.id===1){
   const stairs=el('nav','ex-stairs');
   if(id>1054)stairs.append(button('下楼',()=>jump((id-1055)*2),'ex-mini',blocked()));
   if(id<1056){
    const next=(id-1053)*2,ready=open(row,next);
    const up=button('上楼',()=>jump(next),'ex-mini',blocked()||!ready);
    up.title=ready?'前往教学楼'+floorNames[id-1053]:'通过第 '+next+' 关后上楼';
    stairs.append(up);
   }
   scene.append(stairs);
  }
  const strip=el('footer','ex-pass'),current=data.gates.find(o=>o.id===gate);
  const detail=el('div','ex-target');
  detail.append(el('b','','第 '+t.depth+' 关　'+t.name+' · '+t.grade),
    el('p','','体力 '+t.combat.maxHp+'　攻击 '+t.combat.attackDamage+'　护甲 '+t.combat.guard));
  const bonus=el('div','ex-bonus');bonus.setAttribute('aria-live','polite');
  bonus.append(el('b','',current.name+' · '+current.hint),
   el('p','',rewardText(t)));
  const go=el('div','ex-go');
  go.append(button(reason,()=>plan(null),'ex-start',!allowed),
   el('small','','开战消耗 '+cost+' 精力 · 现有 '+k.dojo.energy+'/'+k.dojo.maxEnergy));
  const quit=button('回'+data.habitats[row.scene],close,'ex-return');
  quit.setAttribute('aria-label','回'+data.habitats[row.scene]);
  quit.title='退出这次探险，保留已收集的藏品';
  strip.append(detail,bonus,go);
  scene.append(quit,strip);app.append(scene);
 }
 let december=false;
 function decemberStatus(t){
  const missing=t.decemberMasks.filter(id=>!k.bag.some(m=>m.itemId===id));
  if(!missing.length)return '两款面具已集齐';
  if(missing.length===1&&missing[0]===t.envoyMask&&!(k.dojo.envoyUntil>time()))return '只差张飞 · 城东海报可领密使体验';
  const left=3-(k.explored[t.key]?.decemberMisses||0);
  return left===1?'再胜一次必得新面具':'至多再胜 '+left+' 次可得新面具';
 }
 function maskProgress(t){
  if(t.maskPool.every(id=>k.bag.some(i=>i.itemId===id)))return '三款面具已集齐';
  const next=3-(k.explored[t.key]?.misses||0);
  return next===1?'再胜一次必得新面具':'至多再胜 '+next+' 次可得新面具';
 }
 function envoyStatus(t){
  if(k.bag.some(m=>m.itemId===t.envoyMask))return '张飞面具已收集，可一直佩戴';
  if(!(k.dojo.envoyUntil>time()))return '张飞面具仅限密使，城东海报可领体验';
  const left=3-(k.explored[t.key]?.envoy?.misses||0);
  return left===1?'密使 · 再胜一次必得张飞面具':'密使 · 至多再胜 '+left+' 次可得张飞面具';
 }
 function maskPrizes(right,t){
  const tabs=el('nav','ex-mask-years');
  tabs.append(el('b','','勇斗黄巾怪'));
  for(const [winter,text] of [[false,'2011 夏季'],[true,'2012 冬季']]){
   const tab=button(text,()=>{december=winter;render();},'ex-mini',blocked()||!t.decemberMasks);
   tab.setAttribute('aria-pressed',String(december===winter));tabs.append(tab);
  }
  right.append(tabs);
  const rack=el('div','ex-masks'+(december?' december':''));
  for(const id of december?t.decemberMasks:[...t.maskPool,t.envoyMask]){
   const item=data.masks.find(m=>m.itemId===id);
   if(!item)continue;
   const held=k.bag.find(i=>i.itemId===id),tile=el('div',held?'obtained':'');
   const envoy=id===t.envoyMask;
   tile.title=item.description;
   if(december)tile.append(el('span','ex-odds-label',id===t.decemberMasks[0]?'较常见':'较稀有'));
   if(envoy)tile.classList.add('exclusive');
   tile.append(root.BoxKuntaCard.icon(item),el('b','',item.name.replace(/面具$/,'')),
    el('small','',held?held.equippedSlot==='mask'?'已佩戴':'已获得':envoy?'密使专属':'待收集'));
   rack.append(tile);
  }
  if(december){
   const premium=t.decemberMasks.includes(t.envoyMask);
   right.append(rack,el('p','ex-mask-odds','每场至多一副。常见 1/2，稀有 1/4。'+(premium?'张飞仍限密使。':'不再发已有面具。')+'本地概率，三胜内必得可领的新面具。'),
    el('p','ex-mask-note',decemberStatus(t)));
   return;
  }
  right.append(rack,el('p','ex-mask-odds','胜利有 1/3 机会得新面具，开战时是密使可另抽张飞。同一守卫各自三胜内必得，概率为本地规则。'),
   el('p','ex-mask-note',envoyStatus(t)));
 }
 function guard(row,t){
  const panel=el('section','ex-route');
  panel.append(el('h1','',row.name),el('p','ex-place',data.habitats[row.scene]+'　·　守卫挑战'));
  const left=el('div','ex-portrait'),sign=el('b','',t.name+'　Lv'+t.level);
  left.append(image(t),sign,el('p','','体力 '+t.combat.maxHp+'　攻击 '+t.combat.attackDamage+'　护甲 '+t.combat.guard));
  const right=el('div','ex-plan');
  if(row.scene==='boxSchool'&&k.campus){
   right.append(el('h2','','啾啾的麻辣课堂'),el('p','ex-field','战胜校园守卫可得 1 至 10 张体验券。每 6 张可在巴拉布城东掷一次骰子。'),
    button('去城东 · 现有 '+k.campus.available+' 张',()=>campusGo('east'),'ex-mini',blocked()||k.busy));
  }else if(t.stones)right.append(el('h2','','地瓜的救岛行动'),el('p','ex-field',
   '本地每胜得 '+t.stones+' 颗砂砾石，现有 '+k.craterStones+' 颗。集齐 25 颗抽奖。每胜另得 1 颗恶魔石。'));
  else if(row.maskPool)maskPrizes(right,t);
  else right.append(el('h2','','守卫切磋'),el('p','ex-field','和'+row.name+'切磋，试试你的昆塔。完成这场挑战不需要选入口，也不会消耗探险图鉴中的藏品。'));
  right.append(el('p','ex-prize',december&&t.maskPool?
   (earned(t)?'已通关 · 两季共用首胜记录':rewardText(t)+' · 两季共用一次'):rewardText(t)));
  const main=el('div','ex-main'),bar=el('div','ex-bottom');main.append(left,right);
  const cost=data.rules.energy;
  const ready=!blocked()&&!k.busy&&k.dojo.energy>=cost;
  bar.append(button('探险图鉴',()=>{page=0;change('album');},'ex-mini'),
   el('b','ex-energy','精力 '+k.dojo.energy+' / '+k.dojo.maxEnergy+'　·　每次挑战消耗 '+cost+' 点'),
   button(k.busy?'正在战斗':k.dojo.energy<cost?'精力不足':'前往备战',()=>change('prepare'),'ex-start',!ready));
  panel.append(main,bar);app.append(panel);
 }
 function foe(t){
  return {name:t.name,kind:'sentry',level:t.level,stamina:t.combat.maxHp,attribute:t.combat.attribute,
   strength:t.combat.strength,agility:t.combat.agility,art:art(t)};
 }
 function raidSpec(id=areaId){
  return data?.raids?.find(r=>r.id===id&&r.scene===scene);
 }
 function flockOrCave(spec){return spec?.dune||spec?.cave;}
 function raidDoor(parent,cls){
  const spec=raidSpec();if(!spec)return;
  const progress=k.raids?.[spec.id],count=progress?.wins.length??0;
  const text=progress?.chest?'宝箱记录':count===spec.stages.length?'领取宝箱':progress?'继续探险 '+count+'/'+spec.stages.length:spec.name;
  const link=button(text,()=>{if(!blocked())change('raid');},cls,blocked()||!!visit||!!team);
  link.title=(spec.campus?'校园探险':spec.boss||flockOrCave(spec)?'十月探险':'九月探险')+' · '+spec.name;parent.append(link);
 }
 function playground(spec){
  return spec.campus.guards.map(id=>data.areas.find(a=>a.id===id&&a.scene===spec.scene&&a.field));
 }
 function nextGuard(spec){
  return playground(spec).find(a=>!earned(a.stages[0]));
 }
 function goToSchoolArea(a){
  if(blocked()||visit||team||k.busy||!a||a.scene!==scene)return;
  host.postMessage({type:'box-world:journey-go',rule:'explore',destination:scene,target:a.id},root.location.origin);
 }
 function schoolDoor(nav,spec,available){
  const area=data.areas.find(a=>a.id===spec.id&&a.scene===scene);
  if(!area)return;
  nav.append(button('去'+area.name,()=>{if(available())goToSchoolArea(area);},
   'ex-mini ex-school-door',blocked()||k.busy||!!visit||!!team));
 }
 function guardCards(list,spec){
  playground(spec).forEach(a=>{
   const t=a.stages[0],done=earned(t);
   const cell=el('li',done?'beaten':'');
   if(a===nextGuard(spec))cell.setAttribute('aria-current','step');
   const go=button('',()=>{if(view==='raid'&&raidSpec()===spec&&!earned(t))goToSchoolArea(a);},
    'ex-guard',done||blocked()||k.busy||!!visit||!!team);
   go.append(el('b','',a.name),image(t),el('span','',done?'守卫已胜':'挑战守卫'));
   go.setAttribute('aria-label',a.name+(done?'已击败':'，挑战守卫'));cell.append(go);list.append(cell);
  });
 }
 function raidInfo(spec){
  const progress=k.raids?.[spec.id],index=progress?.wins.length??0,t=spec.stages[index];
  const need=spec.campus?nextGuard(spec):spec.requires?data.areas.find(a=>a.id===spec.requires):null;
  const missing=!progress&&need&&need.stages.some(s=>!earned(s));
  const orders=progress?0:spec.orders,energy=progress?0:spec.energy;
  const reason=visit||team?'请先回到自己的公共场景。':k.busy?'请先结束当前战斗。':
   missing&&spec.campus?'任选一位挑战，打败全部四名守卫后就能入楼。':
   missing?need.field?'先击败森林里的'+need.name+'，再回来挑战。':'先通关'+need.name+'六关，再回来挑战。':
   k.secretOrders<orders?'还差 '+(orders-k.secretOrders)+' 密令，可到隐卫道场切磋。':
   k.dojo.energy<energy?'还差 '+(energy-k.dojo.energy)+' 精力，可去道场补给或等待恢复。':'';
  return {progress,index,t,need,missing,orders,energy,reason};
 }
 function raidOverview(){
  const spec=raidSpec(),{progress,index,t,need,missing,reason}=raidInfo(spec),chest=progress?.chest;
  const panel=el('section','ex-book ex-raid'+(spec.oxygen?' ex-dive':spec.boss?' ex-boss':'')),row=route();
  panel.setAttribute('aria-label',spec.name);
  if(spec.campus)panel.className+=' ex-campus';
  const group=flockOrCave(spec);
  if(spec.cave)panel.className+=' ex-cave';
  if(spec.dune)panel.className+=' ex-dune';
  if(spec.boss&&row.scene==='deepSea')panel.className+=' ex-temple';
  const guards=spec.campus&&missing?playground(spec):null;
  const count=guards?guards.filter(a=>earned(a.stages[0])).length:index;
  const meta=el('div','ex-raid-meta');
  meta.append(el('b','',data.habitats[row.scene]+'　/　'+row.name),
   el('span','',spec.campus?'校园第 '+spec.campus.round+' 关　·　原建议 '+spec.campus.range+' 级':group?'2012 年十月　·　原建议 '+group.range+' 级':spec.boss?'2012 年十月　·　'+'★'.repeat(spec.boss.stars)+'　原建议 '+spec.boss.range+' 级':'九月探险　·　2012 年活动回看'),el('b','',(guards?'操场守卫 ':'已击败 ')+count+' / '+(guards||spec.stages).length));
  const list=el('ol','ex-raid-road');
  if(guards){list.className+=' ex-yard';guardCards(list,spec);}
  else spec.stages.forEach((item,i)=>{
   const cell=el('li',''),win=progress?.wins[i];
   if(i===index)cell.setAttribute('aria-current','step');
   if(win)cell.className='beaten';
   cell.append(el('b','',labLabel(spec,i)),image(item),el('span','',win?'已胜 · 经验 +'+win.xpAdded:i===index?'当前对手':'第 '+(i+1)+' 战'));
   if(item.prizeMask){
    const owned=k.bag.some(v=>v.itemId===item.prizeMask);
    cell.append(el('small','ex-drop',win?.drop?.mask?'获得面具':owned?'已有面具':win?'未掉落面具':'有机会得面具'));
   }
   if(spec.boss){
    const tactic=el('div','ex-boss-tip'),skill=item.counterSkill;
    tactic.append(el('strong','',skill?'绝招 · '+skill.name:'首领挑战'),
     el('p','',skill?'每 '+skill.period+' 回合发动，额外伤害 '+skill.bonus+' 点。':'戴好鲨鱼帽。神殿里无需补充氧气。'),
     el('small','',skill?'看到红色提示时点格挡，可免去额外伤害。':'可在六关地图返回选关，更换入口。'));
    cell.append(tactic);
   }
   list.append(cell);
  });
  const footer=el('div','ex-raid-footer'),card=el('section','ex-raid-chest'),info=el('section','ex-raid-summary');
  const prize=chest??spec.reward,box=el('div','ex-coffer');
  box.setAttribute('aria-hidden','true');if(chest)box.className+=' open';
  card.append(box,el('b','',chest?'宝箱已打开':'通关宝箱'),el('span','',prize.name+' ×'+prize.quantity),
   el('small','',chest?'当前持有 '+k.relicStock[prize.itemId]+' 份':'每人可领一次'));
  const cost=spec.orders+' 密令、'+spec.energy+' 精力';
  if(guards){
   info.append(el('h2','','第一关 · 操场'),el('p','',reason),
    el('small','',row.name+'首次入场需要 '+cost+'。对手为'+spec.stages.map(s=>s.name).join('、')+'。'));
  }else if(spec.campus?.maskName){
   const name=spec.campus.maskName;
   info.append(el('h2','',chest?'实验楼已夺回 · 礼包已领取':!t?'夺回实验楼，打开通关礼包吧！':
    progress?index===3?'第四战 · 勇者首领与我开场体力相同':'第 '+(index+1)+' 战 · '+t.name:'首次入场消耗 '+cost),
    el('p','',reason||(chest?chest.mask?'获得 '+chest.mask.name:chest.maskResult==='complete'?
     '已收藏'+name+'，保留原来的面具。':'这次没有抽到面具，普通第一关仍有机会获得。':
     '通关礼包有机会获得'+name+'，已有时不重复发放。')),
    el('small','',chest?'积木块已存入法宝材料。面具可在隐卫背包中佩戴。':progress?
     '入场已扣 '+cost+'。战败、撤离或重连不会再扣。':
     '当前有 '+k.secretOrders+' 密令、'+k.dojo.energy+' 精力。教学楼与实验楼分别收费。'));
  }else if(spec.boss||group){
   const name=(spec.boss||group).maskName;
   info.append(el('h2','',chest?prize.name+'已存入法宝材料':!t?'全部击败，可以打开宝箱了！':group?'第 '+(index+1)+' 战 · '+t.name:'挑战首领 · 本地 Lv.'+t.level),
    el('p','',reason||(chest?chest.mask?'获得 '+chest.mask.name:chest.maskResult==='complete'?
     '已收藏'+name+'，保留原来的面具。':'本次未抽到面具。返回六关地图，仍可继续收集。':
     '宝箱有机会获得'+name+'，已有时不再发放。')),
    el('small','',chest?'面具在隐卫背包查看，材料可用于法宝合成。':spec.dune?'沙丘不扣密令和精力，途中离开可继续挑战。':spec.cave?'地洞内不扣密令和精力，退出保留已击败的对手。':'本地开放挑战，不限等级。六关收藏进度单独保留。'));
  }else if(spec.oxygen){
   const o=spec.oxygen;
   info.append(el('h2','',chest?'玻璃珠已存入法宝材料':!t?'夺回遗迹，打开宝箱吧！':'每战自带 '+o.initialMs/1000+' 秒氧气'),
    el('p','',reason||(chest?chest.mask?('获得 '+chest.mask.name):chest.maskResult==='complete'?
     '已收藏螃蟹将军面具，保留原来的面具。':'本次未抽到面具，也能去六关地图挑战螃蟹将军。':
     !t?'有机会获得螃蟹将军面具。已持有时不重复发放。':
     '蚌壳张开时点氧气包，每包增加 '+o.bonusMs/1000+' 秒，每战最多取 '+o.limit+' 包。')),
    el('small','',chest?'面具在隐卫背包查看。材料可用于法宝合成。':
     '戴好鲨鱼帽。氧气耗尽会撤退，已击败的对手不用重打。'));
  }else info.append(el('h2','',chest?'奖励已存入法宝材料':!t?'全部击败，宝箱可以打开了！':
   progress?'已入场 · 继续挑战不再收费':'首次入场消耗 '+cost),
   el('p','',reason||(chest?'可在隐卫背包的法宝合成里查看或使用。':
    !t?'打开宝箱领取 '+prize.name+'，不扣密令和精力。':
    '当前有 '+k.secretOrders+' 密令、'+k.dojo.energy+' 精力。'+(progress?'已击败的对手无需重打。':'备战时可以先检查装备。'))),
   el('small','',progress?'入场已扣 '+cost+'。战败、离开或重连都能从原进度继续。':
   '可返回选关处更换入口，按下战斗并确认后才扣费。'));
  if(spec.id===5&&!t&&progress)labHistory(info.querySelector('h2'),progress,reason);
  footer.append(card,info);
  const nav=el('nav','ex-raid-nav');
  nav.append(button('返回六关地图',()=>change('map'),'ex-mini',blocked()),
   el('small','',spec.id===5?progress?.lab?'勇者通过 · 第 '+progress.lab.server+' 站台 · 双方起始体力 '+progress.lab.hp:!t?'补战勇者只补勋章资格，保留原礼包。':'本机重温 · 第四战可选勇者，首领人选和数值为本机设定。':spec.dune?'本地规则 · 三场对手、奖励数值及免费入场为本地设定。':spec.cave?'本地规则 · 挑战顺序、数值和宝箱内容为本地设定。':spec.boss?'本地规则 · 免费入场，技能数值与宝箱内容为本地设定。':spec.oxygen?'本地规则 · 免费入场，供氧时长和宝箱掉落为本地设定。':
    '本地规则 · 入场费只收一次，宝箱材料和数量为本地设定。'));
  if(spec.campus&&!t){
   const next=data.raids.find(s=>s.campus?.round===spec.campus.round+1&&s.scene===scene);
   if(next)schoolDoor(nav,next,()=>view==='raid'&&raidSpec()===spec);
  }
  const target=spec.mask&&row.stages.find(t=>t.bossMask===spec.mask);
  if(chest&&target&&maskFor(target)){
   const name=heldMask(target)?'查看面具':'面具去处';
   nav.append(button(name,()=>{
    if(blocked()||!k.raids?.[spec.id]?.chest||route()!==row||view!=='raid')return;
    const index=data.areas.filter(v=>!v.field).indexOf(row);
    if(index<0)return;
    page=Math.floor(index/4);chosenFind=target.key;maskBook=true;fromChest=true;change('album');
   },'ex-mini ex-see-mask',blocked()));
  }
  if(missing)nav.append(button((need.field?'去挑战':'去')+need.name,()=>{
   if(spec.campus){if(view==='raid'&&raidSpec()===spec)goToSchoolArea(need);return;}
   if(!blocked()&&!visit&&!team&&!k.busy)host.postMessage({type:'box-world:journey-go',rule:'explore',
    destination:need.scene,target:need.id,...need.field?{}:{depth:firstUncleared(need)+1}},root.location.origin);
  },'ex-start',blocked()||k.busy||!!visit||!!team));
  else if(chest)nav.append(button('查看法宝合成',()=>{if(!blocked())root.location.replace('kunta.html?view=bag#forge'+(k.relicStock[chest.itemId]>0?'-'+chest.itemId:''));},'ex-start',blocked()));
  else if(t)nav.append(button('备战'+t.name,()=>{labBrave=true;change('raidPrepare');},'ex-start',blocked()||!!reason));
  else nav.append(button('打开宝箱',()=>mutate('openRaidChest',{areaId:spec.id,scene,server,confirmed:true}),'ex-start',blocked()||!!reason));
  panel.append(el('h1','',spec.name),meta,list,footer,nav);app.append(panel);
 }
 let labBrave=true;
 function labLabel(spec,i){
  return spec.id===5&&i===3?'勇者首领 · '+spec.stages[i].name:spec.stages[i].name;
 }
 function labNav(nav,review,ours,theirs){
  nav.className+=' ex-lab-strip';
  const inBrave=review||labBrave,mode=button(review?'勇者补战':inBrave?'勇者挑战':'固定体力',()=>{
   if(!review&&!blocked()&&view==='raidPrepare'){
    labBrave=!labBrave;render();app.querySelector('.ex-lab-mode')?.focus?.({preventScroll:true});
   }
  },'ex-mini ex-lab-mode',blocked()||review);
  mode.setAttribute('aria-pressed',String(inBrave));
  if(!review)mode.setAttribute('aria-label',inBrave?'切换到固定体力':'切换到勇者挑战');
  const pair=el('section','ex-lab-pair');
  pair.setAttribute('aria-live','polite');
  pair.append(el('b','','我　'+ours),el('strong','',inBrave?'＝':'对'),el('b','','小偷　'+theirs));
  const note=el('div','ex-lab-note');
  note.append(el('b','',inBrave?'开战时双方体力相同':'沿用早期本机固定体力'),
   el('small','',review?'只补勋章资格，原奖励保留':inBrave?'换装后重算，点左侧可切换':'仍可通关，之后能补战勇者'));
  nav.append(mode,pair,note);
 }
 function labHistory(header,p,reason){
  const done=p.lab;
  header.append(button(done?'去试炼勋章':'补战勇者',()=>{
   if(blocked()||view!=='raid'||k.raids[5]!==p)return;
   if(done)host.postMessage({type:'box-world:journey-go',rule:'trial-wall',destination:'trial',
     target:{account:owner,scene,server}},root.location.origin);
   else if(!reason){labBrave=true;change('raidPrepare');}
  },'ex-mini ex-lab-history',blocked()||!!reason));
 }
 function askLab(ask,t,hp,review,option){
  ask.className+=' ex-lab-ask';
  const pair=el('section','ex-lab-pair');
  pair.append(el('b','','我　'+hp),el('strong','','＝'),el('b','',t.name+'　'+hp));
  ask.append(pair,el('p','',option.name+'　·　首领攻击 '+t.combat.attackDamage+'　护甲 '+t.combat.guard),
   el('p','',review?'只补勇者勋章资格，不重发通关奖励。':'胜利计入第四战，礼包和勋章需手动领取。'),
   el('small','','本机重温 · 以小偷为首领，只对齐开场体力。不会再扣密令和精力。'));
 }
 function raidPrepare(){
  const spec=raidSpec(),{progress,t:next,orders,energy,reason}=raidInfo(spec);
  const review=spec.id===5&&progress?.wins.length===4&&!progress.lab;
  const t=review?spec.stages[3]:next,final=spec.id===5&&t?.depth===4,brave=final&&(review||labBrave);
  if(!t||reason){view='raid';raidOverview();return;}
  const option=data.gates.find(o=>o.id===gate);
  const own={...k,stamina:k.stamina+(gate===2?16:0)};
  const air=spec.oxygen,seconds=air?.initialMs/1000;
  const start=()=>mutate('startRaid',{areaId:spec.id,depth:t.depth,scene,server,gate,orders,energy,confirmed:true,
   ...air?{airMs:air.initialMs}:brave?{braveHp:own.stamina}:{} });
  const fee=orders+' 密令、'+energy+' 精力';
  const fight=()=>{
   if(blocked()||view!=='raidPrepare'||app.querySelector('.ex-raid-confirm'))return;
   if(progress&&!air&&!brave){start();return;}
   for(const child of app.children)child.inert=true;
   const ask=root.BoxBattleBoard.panel(brave?(review?'实验楼 · 勇者补战':'实验楼 · 勇者挑战'):air?'带上氧气再下潜':'确认进入'+t.area+'？','ex-confirm ex-raid-confirm',app);
   const cancel=()=>{render();app.querySelector('.tw-start')?.focus?.({preventScroll:true});};
   const no=button('再想想',cancel,'ex-mini'),yes=button(brave?'确认挑战':air?'带上氧气出发':'确认入场',start,'ex-start');
   if(brave){askLab(ask,t,own.stamina,review,option);ask.append(no,yes);}
   else ask.append(el('p','',spec.dune?'免费进入沙丘。依次击退三只秃鹫，手动开箱。':spec.cave?'免费进入地洞。依次击败四种蜘蛛，最后手动开箱。':spec.boss?'免费挑战'+t.name+'，不扣密令和精力。击败后可开一次宝箱。':air?'免费带上 '+seconds+' 秒氧气。看到蚌壳张开就点氧气包，氧气耗尽或离场需重打本关。':
    '首次入场扣 '+fee+'，保留挑战进度。'),no,yes);
   no.focus?.({preventScroll:true});
   ask.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!blocked()){e.preventDefault();cancel();}
    if(e.key==='Tab'){e.preventDefault();(e.target===no?yes:no).focus?.();}
   });
  };
  board.prepare({own:{name:profile().name,kunta:own,avatar:k.avatar},rival:brave?{...foe(t),stamina:own.stamina}:foe(t),label:t.area+' · 第 '+t.depth+' 战',
   onFight:fight,policy:t.area+'　'+option.name+' · '+option.hint+'　'+(spec.boss||flockOrCave(spec)?'免费挑战':air?'随身氧气 '+seconds+' 秒':progress?'已入场，本战免费':'首次入场 '+fee)});
  if(!review)dungeonBadge(t);
  const nav=el('nav','ex-ready');
  nav.append(button('返回探险',()=>change('raid'),'ex-mini',blocked()));
  if(final)labNav(nav,review,own.stamina,brave?own.stamina:t.combat.maxHp);
  else nav.append(
   el('p','',t.counterSkill?t.name+'　·　每 '+t.counterSkill.period+' 回合一次'+t.counterSkill.name+'，格挡可免去额外伤害。':'第 '+t.depth+' 战　·　'+t.name+'　·　获胜后保留进度，击败全部对手可开宝箱'));
  app.append(nav);
 }
 function raidResult(b,panel,controls){
  const t=b.target,r=b.receipt,progress=k.raids[t.id],done=r.raid?.complete;
  const spec=raidSpec(t.id);
  const line=b.lab?.review?(b.status==='won'?'已通过勇者补战，可去领取勋章':'已保留旧记录，可重试勇者补战'):r.raid?experience(b)+'　已击败 '+r.raid.depth+' / '+r.raid.total:
    b.oxygen?'已保留通关记录，带上氧气再来挑战吧。':flockOrCave(spec)?'本次没有新增胜绩。':'已入场，重试不再扣密令或精力。';
  panel.append(el('p','',line));
  if(b.card?.effect==='xp')showXpCard(b,panel);
  const region=spec?.dune?'沙丘':'地洞';
  panel.append(el('p','ex-raid-paid',b.lab?'勇者挑战 · 双方起始体力 '+b.lab.hp+(b.lab.review?' · 不重发奖励':' · 不重复扣费'):flockOrCave(spec)?region+'进度已保存。'+(done?'可以打开宝箱了。':'可从尚未击败的对手继续。'):spec?.boss?(b.counterSkill?
   '第 '+b.counterSkill.turn+' 回合 · '+b.counterSkill.name+(b.counterSkill.preempted?'被打断':b.counterSkill.guarded?'已格挡':''):'本场免费挑战'):b.oxygen?'使用氧气包 '+b.oxygen.count+' 个，共补充 '+b.oxygen.count*b.oxygen.bonusMs/1000+' 秒。':
   '入场已扣 '+progress.orders+' 密令、'+progress.energy+' 精力。'));
  const drop=r.raid&&progress.wins[t.depth-1]?.drop;
  if(drop){
   const prize=el('div','ex-mask-receipt');
   const info=data.masks.find(m=>m.itemId===t.prizeMask);
   if(info)prize.append(root.BoxKuntaCard.icon(info));
   prize.append(el('b','',drop.mask?'获得'+drop.mask.name+'！可在面具栏佩戴。':
    drop.maskResult==='complete'?'已收藏这副面具，不重复发放。':'本次未掉落'+t.name+'面具。'));
   panel.append(prize);
  }
  if(done)panel.append(el('b','',progress.chest?'宝箱已领取':'宝箱可以打开了！'));
  if(raidSpec()?.id===t.id&&!fromNian)controls.append(button(done?'查看宝箱':r.raid?'下一位对手':'返回探险',()=>change('raid'),'ex-mini'));
  controls.append(button('返回场景',close,'ex-mini'));panel.append(controls);
 }
 function showXpCard(b,panel){
  const r=b.receipt,used=r.cardUsed?.itemId===b.card.itemId;
  panel.append(el('div','ex-card-used',b.card.label+(used?' · 已用 1 次，剩 '+r.cardUsed.left+' 次':' · 本场未消耗')));
 }
 function prepareRabbit(){
  const rabbit=k.rabbit,t=rabbit?.target,pass=k.towerEnvoyUntil;
  if(!rabbit||scene!=='5'||visit||team){
   const panel=el('section','ex-arrival');
   panel.append(el('h1','','兔子怪怪'),el('p','','请到妞妞小庄找兔子怪怪。'));
   app.append(panel);return;
  }
  const first=rabbit.first,envoy=pass>time(),xp=envoy?t.envoyXp:t.xp;
  const award=first?'已首胜 · 本次仅练习':k.nextLevelXp===null?'昆塔已满级':(envoy?'密使':'普通')+'首胜 +'+xp+' 经验 · 满级为止';
  board.prepare({own:{name:profile().name,kunta:k,avatar:k.avatar},rival:foe(t),label:'妞妞小庄 · 兔子怪怪备战',
   onFight:()=>{
    if(blocked()||k.busy)return;
    if(envoy&&!(pass>time()))return refresh('密使体验已到期，请重新核对首胜奖励。');
    mutate('startRabbit',{scene,server,envoy,confirmed:true});
   },policy:'5 月 24 日至 6 月 6 日 · 小庄护草　'+award+'　不扣精力，不使用补给卡'});
  const actions=el('nav','ex-ready ex-grass');
  actions.append(button('返回小庄',close,'ex-mini',blocked()),el('p','',k.busy?'请先完成其他战斗':
   first?'首胜实得 '+first.xpAdded+' 点经验　·　可再战，不重复发放':
   '兔子怪怪来偷吃青草了！普通 100，密使 200。本地重温每人奖励一次。'));
  if(!envoy&&!first)actions.append(button('查看密使体验',()=>host.postMessage({type:'box-world:journey-go',rule:'pastureRabbit',
   destination:'envoy',target:{account:owner,scene,server}},root.location.origin),'ex-mini',blocked()));
  app.append(actions);
  if(envoy)wake=setTimeout(()=>{if(live()&&!busy)render();},Math.min(2147483647,Math.ceil(pass-time())+1));
 }
 function summerGo(destination){
  if(!live()||busy||retry||visit||team||!summerStops.includes(scene))return;
  host.postMessage({type:'box-world:journey-go',rule:'fortune',destination,target:{account:owner,scene,server}},root.location.origin);
 }
 function winterGift(){
  if(!live()||busy||retry||visit||team||scene!=='midao')return;
  host.postMessage({type:'box-world:journey-go',rule:'winterGift',destination:'gold',
   target:{account:owner,scene,server}},root.location.origin);
 }
 function prepareSnowman(){
  const d=k?.snowman,here=scene==='midao'&&!visit&&!team;
  if(!here||!d?.season||d.win){
   const panel=el('section','ex-arrival ex-snowman');
   const details=!here?'请到密道找雪人呆呆。':!k?'先到密道左边找铁甲守卫，登记你的昆塔。':
    !d?.season?'每年 12 月 20 日至次年 1 月 9 日开放。':
    d.win.amount?'今天战胜了呆呆，获得 1 颗幸运星。':'今天战胜了呆呆，这次没有掉落幸运星。';
   panel.append(el('h1','','雪人呆呆'),el('p','',details));
   if(here)panel.append(button('去砸金蛋',winterGift,'ex-start',busy||!!retry));
   app.append(panel);return;
  }
  board.prepare({own:{name:profile().name,kunta:k,avatar:k.avatar},rival:foe(d.target),label:'元旦乐翻天 · 雪人呆呆',
   onFight:()=>{if(!blocked()&&!k.busy&&!d.win)mutate('startSnowman',{scene,server,day:d.day,confirmed:true});},
   policy:'每天首次战胜呆呆有一半机会得到 1 颗幸运星。请在北京时间零点前打完。'});
  const actions=el('nav','ex-ready ex-summer');
  actions.append(button('去砸金蛋',winterGift,'ex-mini',blocked()),
   el('p','',k.busy?'请先完成其他战斗':'本地设定 · 每日首胜一次，不扣精力或战斗卡'));
  app.append(actions);
 }
 function campusGo(destination){
  if(!blocked()&&!k.busy&&!visit&&!team)host.postMessage({type:'box-world:journey-go',
   rule:'campus',destination,target:{account:owner,scene,server}},root.location.origin);
 }
 function campusTarget(t){
  board.prepare({own:{name:profile().name,kunta:k,avatar:k.avatar},rival:foe(t),label:'麻辣课堂 · '+t.name+'备战',
   onFight:()=>{if(!blocked()&&!k.busy)mutate('startCampus',{scene,server,confirmed:true,
    rolls:k.campus.rolls,art:t.art});},
   policy:'本格挑战一次，退出后不能重试。不扣精力或战斗卡。'});
  const nav=el('nav','ex-ready cpReady');
  if(!problem&&!retry&&!fetchFailed)nav.append(button('返回棋盘',()=>change('route'),'ex-mini',blocked()),
   el('p','','获胜有机会拿到'+t.name+'面具，已有同款不重复领取。'));
  app.append(nav);
 }
 function experiment(){
  if(!lesson)lesson=root.BoxCampus.lesson({app,el,button,owner,server,
   request:(path,opts)=>host.BoxAPI.request(path,opts),back:()=>change('route'),
   active:()=>live()&&view==='bottle'&&scene==='4'&&!visit&&!team,
   go:destination=>{
    if(!live()||busy||retry||k?.busy||visit||team||scene!=='4'||view!=='bottle')return;
    if(destination==='enroll')return nav('midao','kunta');
    host.postMessage({type:'box-world:journey-go',rule:'campus',destination,
     target:{account:owner,scene,server}},root.location.origin);
   }});
  lesson.mount();
 }
 function campus(){
  const animate=campusMove&&!blocked();
  if(animate)campusMove=false;
  root.BoxCampus.draw({app,k,el,button,mutate,blocked,change,view,scene,server,visit,team,
   go:campusGo,prepare:campusTarget,animate});
 }
 function toLightDesk(){
  if(!live()||busy||retry||visit||team||!summerStops.includes(scene))return;
  host.postMessage({type:'box-world:journey-go',rule:'lantern',destination:'east',
   target:{account:owner,scene,server}},root.location.origin);
 }
 function prepareLight(){
  if(!summerStops.includes(scene)||visit||team){
   const panel=el('section','ex-arrival');
   panel.append(el('h1','','寻找遗失的爱'),el('p','','请先到城东找猪比特，再从探险入口挑战。'));
   app.append(panel);return;
  }
  const t={key:'event:light',name:'兔子怪',art:'bunny',level:3,combat:{maxHp:36,strength:6,agility:6,attribute:'木'}};
  board.prepare({own:{name:profile().name,kunta:k,avatar:k.avatar},rival:foe(t),label:'寻找遗失的爱 · 兔子怪备战',
   onFight:()=>{if(!blocked()&&!k.busy)mutate('startLight',{scene,server,confirmed:true});},
   policy:'城东放飞 · 本机每胜救回 10 颗爱心宝宝。本场不扣精力，不用补给卡。'});
  const actions=el('nav','ex-ready ex-summer');
  actions.append(button('回城东',toLightDesk,'ex-mini',blocked()),
   el('p','',k.busy?'请先完成其他战斗':'2012 年 11 月 · 只计本次胜利，不占小庄首胜。'));
  app.append(actions);
 }
 function prepareDuoduo(){
  const d=k.duoduo;
  if(!d?.nearby||!d.remaining||visit||team){
   const panel=el('section','ex-arrival');
   panel.append(el('h1','','战斗达人 · 多多'),el('p','','重温版每次扭蛋可挑战一次，赢了得 16 根手杖。'));
   if(!team&&!visit&&summerStops.includes(scene))panel.append(button('回扭蛋机',()=>summerGo('machine'),'ex-start',blocked()));
   app.append(panel);return;
  }
  board.prepare({own:{name:profile().name,kunta:k,avatar:k.avatar},rival:foe(d.target),label:'战斗达人 · 多多备战',
   onFight:()=>{if(!blocked()&&!k.busy&&k.duoduo.remaining)mutate('startDuoduo',{scene,server,confirmed:true});},
   policy:'点战斗用 1 次机会，退出不退。无需再付费，获胜得 16 根长老的钻石手杖。'});
  const actions=el('nav','ex-ready ex-summer');
  actions.append(button('回扭蛋机',()=>summerGo('machine'),'ex-mini',blocked()),
   el('p','',k.busy?'请先完成其他战斗':'还可挑战 '+d.remaining+' 次　·　本地重绘与数值，不扣精力或道具卡'));
  app.append(actions);
 }
 function prepareNian(){
  const n=k.nian;
  if(!n?.tickets||!n.nearby||n.target?.scene!==scene||visit||team){
   const panel=el('section','ex-arrival');
   panel.append(el('h1','','年兽来袭'),el('p','',n?.tickets?'请回隐卫道场迎战年兽。':'打赢计分副本有机会发现年兽，完成怪物悬赏必定遇见！'));
   app.append(panel);return;
  }
  const effect=n.bonus?'　爆竹助威：攻击 +'+n.bonus:'';
  board.prepare({own:{name:profile().name,kunta:k,avatar:k.avatar},rival:foe(n.target),label:'年兽来袭备战',
   onFight:()=>{if(!blocked()&&!k.busy&&k.nian.tickets)mutate('startNian',{scene,server});},
   policy:'开战消耗 1 次机会，不扣精力　获胜得 3 点运气，有机会获得年兽面具'+effect});
  const actions=el('nav','ex-ready');
  actions.append(button('稍后再战',close,'ex-mini',blocked()),
   el('p','',k.busy?'请先完成其他战斗':'已发现 '+n.tickets+' 只年兽　·　武器伤害 '+Math.max(1,k.combat.attackDamage+n.bonus-n.target.combat.guard)+
    (k.supplies?.active?'　'+k.supplies.active.label+' ×'+k.supplies.active.left:'')));
  app.append(actions);
 }
 function prepare(){
  const t=classmate||stage(),entry=classmate?0:gate,option=data.gates.find(o=>o.id===entry),cost=data.rules.energy;
  const winter=december&&!!t.decemberMasks,envoy=winter&&t.id===2302&&k.dojo.envoyUntil>time();
  const label=(winter?'冬季 · ':classmate?'校园切磋 · ':t.depth?titleOf(route(),roomOf(route(),t.depth))+' · 第 '+t.depth+' 关':'')+(t.depth?'':t.name);
  const ready=()=>!blocked()&&!k.busy&&k.dojo.energy>=cost;
  const own={...k,stamina:k.stamina+(entry===2?16:0)};
  board.prepare({own:{name:profile().name,kunta:own,avatar:k.avatar},rival:foe(t),label:label+'备战',
   onFight:()=>{
    if(!ready())return;
    if(winter)mutate('startTurban',{areaId:t.id,scene,server,envoy,confirmed:true});
    else mutate('startExpedition',{areaId:t.id,depth:t.depth,gate:entry});
   },
   policy:label+'　'+(winter?t.decemberMasks.map(id=>data.masks.find(m=>m.itemId===id)?.name.replace('面具','')+
     (id===t.envoyMask?(envoy?'（密使）':'（未开通）'):'')).join('、')+'　':t.envoyMask?envoyStatus(t)+'　':'')+(option?option.name+'：'+option.hint+'　':'')+'精力 −'+cost+(k.supplies?.active?'　'+k.supplies.active.label+' ×'+k.supplies.active.left:'')});
  dungeonBadge(t);
  const actions=el('nav','ex-ready');
  actions.append(button('重选',()=>change('route'),'ex-mini',blocked()),
    el('p','','体力 '+own.stamina+'　武器伤害 '+Math.max(1,k.combat.attackDamage+(entry===1?2:0)-t.combat.guard)+
     '　·　'+(k.busy?'请先完成其他战斗':t.bossMask?bossProgress(t):winter?decemberStatus(t):t.stones?'获胜得 '+t.stones+' 颗砂砾石':t.maskPool?maskProgress(t):dragonField(t)&&earned(t)?'同日同场再胜得舞龙券，不重复加经验':earned(t)?'已获得过本关奖励':classmate?'守卫切磋不推进教学楼关卡':'首次获胜可收录到探险记录')));
  app.append(actions);
 }
 function beginTurn(move){
  const b=k?.expedition;
  if(view!=='battle'||!b||b.status!=='active'||blocked()||confirm||document.hidden||time()<b.nextTurnAt)return;
  if(time()>=b.expiresAt){refresh();return;}
  mutate('expeditionTurn',{expeditionId:b.id,turn:b.turn,move});
 }
 function outcome(b,parent){
  const r=b.receipt,won=b.status==='won',title={won:'挑战成功',lost:'再接再厉',expired:r.reason==='oxygen'?'氧气耗尽，已撤退':'探险超时','scope-left':'已离开场景',abandoned:'已退出探险'}[b.status];
  const panel=root.BoxBattleBoard.panel(title,'ex-result',parent),controls=el('nav');
  panel.append(image(b.target),el('b','',b.target.name+(b.target.depth?' · 第 '+b.target.depth+' 关':'')));
  root.BoxBattleBoard.caseResult(panel.parentNode,b);
  if(r.dragonTickets||!won&&dragonField(b.target)){
   const line=r.dragonTickets?'舞龙券 +1　当时余 '+r.dragonTickets.after+' 张':'本场未得舞龙券';
   if(route()?.id===b.target.id&&b.scene===scene&&b.server===server&&!visit&&!team)
    panel.append(button(line+' · 回城东召唤',()=>{
     if(!blocked()&&!k.busy&&k.expedition?.id===b.id&&view==='battle')
      host.postMessage({type:'box-world:journey-go',rule:'dragonContest',destination:'summon',
       target:{account:owner,scene,server}},root.location.origin);
    },'cpTicket exDragonTicket',blocked()||k.busy));
   else if(r.dragonTickets)panel.append(el('p','',line));
  }
  if(r.tickets){
   const line='体验券 +'+r.tickets.quantity+'　共 '+r.tickets.after+' 张';
   if(scene==='boxSchool'&&route())panel.append(button(line+' · 去城东',()=>campusGo('east'),'cpTicket',blocked()));
   else panel.append(el('p','',line));
  }
  if(b.castle&&castle)return castle.outcome(b,panel,controls);
  if(b.mushroom&&maze)return maze.outcome(b,panel,controls);
  if(r.campus){
   const {mask,maskResult}=r.campus;
   panel.append(el('p','',mask?'获得'+mask.name+'，可以到隐卫背包佩戴。':
    maskResult==='miss'?'这次没有掉落面具。':maskResult==='complete'?'已经拥有这副面具。':'本次没有获得面具。'));
   if(fromCampus)controls.append(button('返回棋盘',()=>change('route'),'ex-mini',blocked()));
   controls.append(button('返回场景',close,'ex-mini'));panel.append(controls);return;
  }
  if(b.target.raid)return raidResult(b,panel,controls);
  if(r.key==='event:snowman'){
   panel.append(el('p','',!won?'未记首胜，可以再挑战。':r.winter.amount?'幸运星 +1，去打造幸运锤吧！':'这次没有掉落幸运星，试试福蛋吧！'));
   if(fromSnowman&&scene==='midao'){
    controls.className='ex-duoduo-result';
    if(!won&&k.snowman?.season&&!k.snowman.win)controls.append(button('再试一次',()=>change('route'),'ex-mini',blocked()));
    controls.append(button('去砸金蛋',winterGift,'ex-mini',!!retry));
   }
   controls.append(button('返回场景',close,'ex-mini'));panel.append(controls);return;
  }
  if(r.key==='event:light'){
   panel.append(el('p','ex-canes',won?'爱心宝宝 +10　·　现有 '+r.lights.babies+' 颗\n回城东交给猪比特，每十颗放飞一次！':'宝宝还在等你，准备好再来吧。'));
   controls.className='ex-duoduo-result';
   if(fromLight){
    controls.append(button('再战兔子怪',()=>change('route'),'ex-mini',blocked()));
    controls.append(button('回城东',toLightDesk,'ex-mini',!!retry));
   }
   controls.append(button('返回场景',close,'ex-mini'));panel.append(controls);return;
  }
  if(r.key==='event:duoduo'){
   const m=r.summer;
   const lit=m?.lit?'点亮一颗星！':m?.stars===30?'星星集齐了！':'今天已点亮';
   panel.append(el('p','ex-canes',won?'长老的钻石手杖 +16\n'+lit+'　·　活跃星 '+m.stars+' / 30':'这次没有拿到钻石手杖。'));
   if(fromDuoduo){
    controls.className='ex-duoduo-result';
    controls.append(button('看活跃星',()=>summerGo('stars'),'ex-mini',!!retry));
    if(k.duoduo.remaining)controls.append(button('再战多多',()=>change('route'),'ex-mini',blocked()));
    controls.append(button('回扭蛋机',()=>summerGo('machine'),'ex-mini',!!retry));
   }
   controls.append(button('返回场景',close,'ex-mini'));panel.append(controls);return;
  }
  if(r.key==='event:rabbit'){
   panel.append(el('p','',!won?'没能赶走兔子，下次再来！':!r.first?'练习完成 · 不重复发放经验':
    r.xpAdded?(r.rabbitEnvoy?'密使':'普通')+'首胜经验 +'+r.xpAdded:'首胜 · 昆塔已满级'));
   if(fromRabbit)controls.append(button(won?'再练一次':'再试一次',()=>change('route'),'ex-mini'));
   controls.append(button('返回场景',close,'ex-mini'));panel.append(controls);return;
  }
  const nian=r.key==='event:nian';
  if(nian)panel.append(el('p','',r.nianPoints?'年兽退散！运气点 +'+r.nianPoints:'未能赶走年兽。欢迎下次再战！'));
  else if(won&&r.stones)panel.append(el('p','',r.first?(r.xpAdded?experience(b):'昆塔已满级'):'再战成功 · 经验不重复领取'),
   el('b','','砂砾石 +'+r.stones.quantity+'　·　现有 '+r.stones.after+' 颗'),
   ...(r.demonStone?[button('恶魔石 +1 · 回城东',()=>campusGo('east'),'cpTicket',blocked()||!route())]:[]));
  else panel.append(el('p','',r.first?(r.xpAdded?experience(b):'昆塔已满级')+(r.itemId?'　图鉴新增：'+b.target.grade+'藏品'+(r.material?'　'+r.material.name+' ×'+r.material.quantity:''):'　首次击败守卫'):
   won?r.maskResult||r.fortune||r.tickets||r.dragonTickets?'已通关 · 本次不再增加经验':'本关已通关，不重复发奖。':r.fortune?'多试几次，找准格挡时机！':'本次没有获得奖励。'));
  if(b.card?.effect==='xp')showXpCard(b,panel);
  if(r.fortune)panel.append(el('b','',r.fortune.points?(r.fortune.capsules===2?'运气点 +'+r.fortune.points+'　扭蛋币 +2（密使双倍）':'昆塔 → 隐卫运气榜 · 运气点 +'+r.fortune.points+'　扭蛋币 +1'):'今日运气点计分场次已满'));
  if(won&&r.bossPrize){
   const {mask,maskResult}=r.bossPrize,strip=el('div','ex-mask-receipt ex-boss-receipt');
   const info=mask||maskFor(b.target);
   if(info)strip.append(root.BoxKuntaCard.icon(info));
   strip.append(el('b','',mask?'获得'+mask.name+'！\n到隐卫背包佩戴。':
    maskResult==='miss'?'本次未掉落 · '+bossProgress(b.target):'本关面具已收集，不重复发放。'));
   panel.append(strip);
  }
  if(won&&r.maskResult){
   const msg=r.mask?'获得'+r.mask.name+'！可在备战或隐卫背包的「面具」栏佩戴。':
    nian?(r.maskResult==='miss'?'本次未掉落年兽面具，继续加油！':'已拥有年兽面具，不重复发放。'):
    b.december?(r.maskResult==='envoy'?'普通面具已收齐，张飞面具仅限密使。':
      r.maskResult==='complete'?'本守将的两款面具已集齐。':'本次未掉落 · '+decemberStatus(b.target)):
    r.maskResult==='miss'?'本次未掉落 · '+maskProgress(b.target):'三款面具已集齐，不会重复发放。';
   const line=el('div','ex-mask-receipt');
   if(r.mask)line.append(root.BoxKuntaCard.icon(r.mask));
   line.append(el('b','',(b.december?'冬季 · ':'')+msg));panel.append(line);
  }
  if(won&&r.envoyPrize){
   const prize=r.envoyPrize,info=data.masks.find(m=>m.itemId===b.target.envoyMask);
   const line=el('div','ex-mask-receipt ex-envoy-prize');
   if(info)line.append(root.BoxKuntaCard.icon(info));
   line.append(el('b','',prize.mask?'密使奖励 · 获得张飞面具！可一直戴。':
    prize.maskResult==='miss'?'本次未得张飞面具。'+envoyStatus(b.target):'张飞面具已收集，不重复发放。'));
   panel.append(line);
  }
  if(r.nianFound){
   panel.append(button('发现年兽 · 去迎战！',()=>host.postMessage({type:'box-world:journey-go',rule:'fortune',
    destination:'nian',target:{account:owner,scene,server}},root.location.origin),'ex-mini ex-bounty-done',busy||!!retry));
  }
  if(nian){
   if(fromNian&&k.nian?.tickets)controls.append(button('再战一只',()=>change('route'),'ex-mini'));
   if(route())controls.append(button('返回副本',()=>change('route'),'ex-mini'));
   controls.append(button('返回场景',close,'ex-mini'));
   panel.append(controls);return;
  }
  if(won&&b.target.depth===1&&route()?.id===b.target.id&&b.scene===scene&&b.server===server)
   forks?.launch(panel,'result');
  controls.append(button(won&&route()?.id===b.target.id&&route().stages.length>b.target.depth&&b.target.depth?'下一关':'重新选择',()=>{
   if(!classmate)selectDepth();
   if(won&&route()?.id===b.target.id&&b.target.depth&&b.target.depth<route().stages.length)selected=b.target.depth;
   change('route');
  },'ex-mini',!route()),button('返回场景',close,'ex-mini'));
  if(won&&(b.target.maskPool||r.bossPrize&&[1,5,6,7,8,9,10].includes(b.target.id))&&b.target.depth!==6)
   controls.append(button('面具勋章',()=>host.postMessage({
    type:'box-world:journey-go',rule:'mask-wall',destination:'mask',target:{account:owner,scene,server}
   },root.location.origin),'ex-mini',busy||!!retry));
  if(won&&b.target.depth===6&&!b.target.raid)controls.append(button('试炼勋章',()=>host.postMessage({
   type:'box-world:journey-go',rule:'trial-wall',destination:'trial',target:{account:owner,scene,server}
  },root.location.origin),'ex-mini',busy||!!retry));
  if(won&&b.target.depth===0){
   const school=data.raids?.find(s=>s.scene===scene&&s.campus?.guards.includes(b.target.id));
   if(school){
    const target=nextGuard(school),current=()=>k.expedition?.id===b.id&&view==='battle';
    if(target)controls.append(button('去挑战'+target.name,()=>{
     if(current())goToSchoolArea(target);
    },'ex-mini',blocked()||k.busy||!!visit||!!team));
    else for(const spec of data.raids)if(spec.scene===scene&&spec.campus)schoolDoor(controls,spec,current);
   }
   const next=data.raids?.find(spec=>spec.requires===b.target.id&&spec.scene===scene);
   const gate=next&&data.areas.find(a=>a.id===next.id&&a.scene===scene);
   if(gate)controls.append(button('去'+gate.name,()=>{
    if(!blocked()&&!k.busy&&!visit&&!team&&k.expedition?.id===b.id)
     host.postMessage({type:'box-world:journey-go',rule:'explore',destination:scene,target:gate.id},root.location.origin);
   },'ex-mini',blocked()||k.busy||!!visit||!!team));
  }
  if(r.bounty||r.assist){
   const caption=r.bounty?(r.assist?'两份悬赏都已完成，回道场交令！':'悬赏已完成，回道场交令领奖！'):'已助好友完成悬赏！';
   panel.append(el('b','ex-bounty-done',caption));
   controls.append(button(r.bounty?'回去交令':'返回悬赏牌',()=>host.postMessage({type:'box-world:journey-go',rule:'bounty',
    destination:'desk',target:{account:owner,scene,server}},root.location.origin),'ex-mini',busy||!!retry));
  }
  panel.append(controls);
 }
 // Update only the display. Never reschedule auto attacks or replace
 // a focused combat button on each tick of the oxygen clock.
 function showOxygen(b,parent){
  const o=b.oxygen,card=el('section','ex-air'),clock=el('strong',''),track=el('div','ex-air-scale');
  const fill=el('i',''),status=el('small',''),icon=el('span','ex-shellfish'),label=el('span','');
  let activeWindow=0;
  const shell=button('',()=>{
   if(blocked()||confirm||!activeWindow||k.expedition!==b||time()>=b.expiresAt)return;
   mutate('takeOxygen',{scene,server,expeditionId:b.id,window:activeWindow});
  },'ex-air-pack',true);
  icon.setAttribute('aria-hidden','true');shell.append(icon,label);track.append(fill);
  card.setAttribute('aria-label','水下供氧');card.append(clock,track,status,shell);parent.append(card);
  function paint(){
   if(!live()||b!==k.expedition||document.hidden||!app.contains(card))return;
   const now=time(),remaining=Math.max(0,b.expiresAt-now),elapsed=Math.max(0,now-b.startedAt);
   const round=Math.floor(elapsed/o.periodMs)+1,within=elapsed%o.periodMs;
   const opens=o.periodMs-o.openMs,available=within>=opens&&round>o.lastWindow;
   const limit=o.count>=o.limit,until=opens-within+(within>=opens?o.periodMs:0);
   activeWindow=remaining>0&&available&&!limit?round:0;
   const left=Math.ceil(remaining/1000);
   clock.textContent='氧气剩余 '+left+' 秒';
   fill.style.width=Math.min(100,remaining/o.initialMs*100)+'%';
   card.className='ex-air'+(left<=10?' low':'');
   status.textContent='已补给 '+o.count+' / '+o.limit+'　每包 +'+o.bonusMs/1000+' 秒';
   shell.className='ex-air-pack'+(activeWindow?' open':'');
   label.textContent=limit?'补给已用完':activeWindow?'取氧气包':'蚌壳将在 '+Math.ceil(until/1000)+' 秒后张开';
   shell.setAttribute('aria-label',label.textContent);
   shell.disabled=!activeWindow||blocked()||confirm;
   if(remaining>0)airWake=setTimeout(paint,Math.min(250,remaining+8));
   else if(!blocked()){auto=false;confirm=false;refresh();}
  }
  paint();
 }
 function combat(){
  const b=k.expedition,t=b.target;
  if(!arena||arena.key!==b.id){
   dropArena();app.replaceChildren();
   arena=root.BoxBattleBoard.arena({app,key:b.id,battleId:b.id,label:'隐卫探险 · '+t.area,art:t.arena,alt:data.habitats[t.scene]||'隐卫道场',
    me:{name:profile().name,stamina:b.playerMaxHp,level:b.combat.level,avatar:k.avatar,loadout:b.ownedLoadout,capMask:b.combat.capMask},
    enemy:foe(t)});
   if(b.mushroom)arena.stage.classList.add('mz-battle','mz-g'+b.mushroom.guard,'mz-'+b.mushroom.mode);
   // Always derive the active artwork from the saved battle, not the
   // currently requested sign (which may be different after a reconnect).
   const row=data.areas.find(a=>a.id===t.id&&a.scene===b.scene);
   const id=row&&!row.field?roomOf(row,t.depth):null;
   if(interiors.has(id)){
    const bg=arena.stage.querySelector('.tw-arena'),fallback=bg.src;
    bg.onerror=()=>{bg.onerror=null;bg.src=fallback;};
    bg.alt=titleOf(row,id);bg.src=backdrop(id);
   }
  }
  arena.update(shown??{me:b.playerHp,enemy:b.enemyHp},k.avatar);
  if(!motion)arena.motion?.project(b);
  const live=arena.live;live.replaceChildren();
  if(b.status!=='active'){
   auto=false;if(!motion)outcome(b,live);return;
  }
  const waiting=b.nextTurnAt-time(),disabled=blocked()||waiting>0;
  const log=el('p','tw-battle-log',b.log.slice(t.counterSkill?-1:-2).join('\n'));log.setAttribute('role','log');
  const controls=el('div','tw-battle-controls'),act=move=>()=>{auto=false;beginTurn(move);};
  controls.append(button(auto?'暂停':'自动攻击',()=>{auto=!auto;render();},'tw-button primary',!!retry||fetchFailed),
   button('武器攻击',act('attack'),'tw-button',disabled),button('格挡',act('defend'),'tw-button',disabled||b.lastMove==='defend'),
   button('凝神',act('focus'),'tw-button',disabled||b.focusUsed));
  live.append(log,controls,el('span','ex-fight-label',(b.lab?'勇者 · 起始 '+b.lab.hp:t.area+(t.depth?' · 第 '+t.depth+' 关':''))+'　回合 '+(motion?b.turn:b.turn+1)+' / '+b.rules.maxTurns));
  if(t.counterSkill&&!motion){
   const skill=t.counterSkill,next=skill.period-b.turn%skill.period;
   const advice=el('output','ex-kick'+(next===1?' warning':''),next===1?
    skill.name+'！'+(b.lastMove==='defend'?'上回合已格挡':'格挡可免去额外伤害'):
    '第 '+(b.turn+next)+' 回合 · '+skill.name+(next===2?'，本回合先别格挡':''));
   advice.setAttribute('aria-live','polite');live.append(advice);
  }
  if(b.oxygen)showOxygen(b,live);
  if(confirm){
   const panel=root.BoxBattleBoard.panel('退出本场探险？','ex-confirm',live);
   panel.append(el('p','',b.castle?(b.castle.kind==='king'?'退出后，本格挑战结束。下次要重新走到面具格。':'本场不计掉落，可以再次挑战。'):b.mushroom?'已打败的守卫仍会记录，本场可从头挑战。':b.campusRoll?'本格挑战会结束，不退券，也不能再打这一格。':t.key==='event:snowman'?'这次不计首胜，可以重新挑战。':t.key==='event:light'?'本场救不到宝宝，可以重新挑战。':t.key==='event:rabbit'?'本场不会获得经验，也不会消耗首胜机会。':t.key==='event:nian'?'这次年兽挑战机会不会返还。':t.raid?'保留已通关进度，下次从当前对手重新挑战。':'已经使用的精力不会返还。'),button('继续战斗',()=>{confirm=false;render();},'ex-mini'),
    button('确认退出',()=>{confirm=false;mutate('leaveExpedition',{expeditionId:b.id});},'ex-mini'));
   return;
  }
  live.append(button('退出探险',()=>{auto=false;confirm=true;render();},'ex-retreat',blocked()));
  if(blocked()||document.hidden)return;
  const remaining=b.expiresAt-time(),delay=auto?Math.max(550,waiting+15):waiting>0?waiting+15:remaining+10;
  wake=setTimeout(()=>{
   if(closed||blocked()||!k||k.expedition!==b||document.hidden)return;
   if(time()>=b.expiresAt)refresh();else if(auto)beginTurn('attack');else render();
  },Math.max(10,Math.min(remaining+10,delay)));
 }
 function watchDungeonHours(){
  const now=time(),w=k.dungeonHours.find(s=>s.end>now);
  if(!w)return;
  const edge=now<w.start?w.start:w.end;
  wake=setTimeout(()=>{
   if(!live()||busy)return;
   if(!app.querySelector('.ex-raid-confirm')){render();return;}
   // Leave a focused fee confirmation alone while the preview changes.
   const t=raidInfo(raidSpec()).t;
   if(t)dungeonBadge(t);
   watchDungeonHours();
  },Math.ceil(edge-now));
 }
 function render(){
  clearTimeout(wake);wake=0;clearTimeout(airWake);airWake=0;
  if(!live())return;
  if(view!=='bottle')lesson=null;
  app.dataset.page=view;
  app.querySelector('.ex-shell')?.remove();
  const play=view==='battle'&&k?.expedition;
  if(!play){dropArena();app.replaceChildren();}
  if(play)combat();
  else if(castle&&castle.showing())castle.draw();
  else if(fromCampus&&view==='bottle')experiment();
  else if(k&&fromCampus)campus();
  else if(k&&fromRabbit)prepareRabbit();
  else if(data&&fromSnowman)prepareSnowman();
  else if(k&&fromLight)prepareLight();
  else if(k&&fromDuoduo)prepareDuoduo();
  else if(k&&fromNian)prepareNian();
  else if(!k||(!route()&&!fromBook)){
   const panel=el('section','ex-arrival');
   panel.append(el('h1','','隐卫探险'),el('p','',!data?(busy?'正在查找探险记录…':'探险记录暂时无法读取'):
    !k?'先到密道找铁甲守卫，登记你的昆塔。':'请从场景里的探险路牌进入。'));
   if(data&&!k&&!visit&&!team&&scene!=='dada')panel.append(button('前往密道',()=>nav('midao','kunta'),'ex-start'));
   if(data&&!k&&fromCampus&&scene==='4'&&!visit&&!team&&!fetchFailed)
    panel.append(button('趣味实验课',()=>change('bottle'),'cpLesson'));
   app.append(panel);
  }else if(view==='album')album();
  else if(view==='raid'&&raidSpec())raidOverview();
  else if(view==='raidPrepare'&&raidSpec())raidPrepare();
  else if(view==='map'&&!route()?.field)routeMap();
  else if(view==='fork'&&forks)forks.show();
  else if(view==='mushroom'&&maze&&k.mushroom)maze.draw();
  else if(view==='prepare')prepare();
  else choose();
  if(!play&&route()?.maskPool&&k?.dojo?.envoyUntil>time()){
   wake=setTimeout(()=>{if(live()&&!busy)render();},k.dojo.envoyUntil-time()+1);
  }
  if(!play&&!fromNian&&!fromRabbit&&!castle?.showing()&&route()&&!route().field&&k?.dungeonHours&&view!=='album'&&view!=='fork')watchDungeonHours();
  const shell=el('div','ex-shell');
  if(!play&&!board.showingBag&&!(view==='album'&&chosenFind))shell.append(button(fromBook?'返回背包':'关闭',close,'ex-close'));
  if(view!=='fork'&&(problem||fetchFailed||retry)){
   const error=el('div','ex-warning');error.setAttribute('role','alert');
   error.append(el('span','',problem||'探险进度尚未确认。'));
   if(retry)error.append(button('重试原操作',()=>submit(retry),'ex-mini'));
   else if(fetchFailed)error.append(button('重新读取',()=>refresh(),'ex-mini'));
   else error.append(button('知道了',()=>{problem='';render();},'ex-mini'));
   if(play&&(fetchFailed||retry))error.append(button('稍后再来',close,'ex-mini'));
   shell.append(error);
  }
  app.append(shell);
 }
 async function boot(){
  try{
   if(!profile()?.account)await host.BoxAPI.requireSession();
   if(closed)return;
   const p=profile();owner=p.account;scene=p.scene;server=p.server;visit=p.visitOwner;team=p.visitTeamId;
   await refresh();
  }catch(err){if(!closed)app.replaceChildren(el('p','ex-arrival',err.message||'请先登录。'));}
 }
 listen(root,'pagehide',stop);
 if(host!==root)listen(host,'pagehide',stop);
 listen(host,'box:logout',stop);
 listen(host,'box:profile',()=>{if(owner&&!live())stop();else if(view==='fork'&&!busy)render();});
 listen(host,'box:scenechanged',e=>{if(owner&&(e.detail?.id??e.detail?.scene)!==scene)stop();});
 listen(host,'box:kunta-updated',e=>{
  const v=e.detail;
  if(!live()||v?.account!==owner||!Number.isSafeInteger(v.revision)||v.revision<=Math.max(k?.revision??0,hint))return;
  hint=v.revision;if(!busy&&!retry)refresh();
 });
 listen(document,'visibilitychange',()=>{
  if(!live())return;
  auto=false;stopMotion();if(!document.hidden&&!busy&&!retry)refresh();else render();
 });
 root.BoxExpedition=Object.freeze({close:stop});
 boot();
})(window);
