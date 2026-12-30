(function(root){
 'use strict';
 const validId=v=>typeof v==='string'&&/^[a-f0-9-]{32,36}$/.test(v);
 const ticket=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
 function verify(data,body,same){
  const {profile:p,cupid:c,serverTime:now,receipt,replayed}=data;
  const timestamp=t=>Number.isSafeInteger(t)&&t<=now&&t>=0;
  const valid=(r,action)=>r?.action===action&&validId(r.id)&&validId(r.requestId)&&ticket(r.ticket)&&timestamp(r.at);
  if(!same(c)||!timestamp(now)||c.goal!==3||!Array.isArray(c.finds)||c.finds.length>3||
     !Array.isArray(p.inventory.caps)||typeof c.enrolled!=='boolean'||typeof c.listed!=='boolean'||!ticket(c.ticket)||
     c.held!==p.inventory.caps.some(r=>String(r[0])==='10272')||
     c.home!==((!p.visitOwner||p.visitOwner===p.account)&&p.visitTeamId==null))return false;
  if(c.join===null?c.finds.length||c.claim:!valid(c.join,'join'))return false;
  if(!c.finds.every((r,i)=>r?.slot===i+1&&['tower','farm'].includes(r.source)&&timestamp(r.at)&&
    r.at>=(i===0?c.join.at:c.finds[i-1].at)))return false;
  if(c.claim!==null&&(!valid(c.claim,'claim')||c.claim.itemId!=='10272'||c.claim.name!=='爱之翼'||
    !c.held||c.finds.length!==3||c.claim.at<c.finds[2].at))return false;
  if(typeof c.lights?.active!=='boolean'||c.lights.gift&&c.claim)return false;
  if(c.available!==(c.home&&!c.teamWings&&!c.lights.active&&!c.lights.gift&&!!c.join&&!c.claim&&c.finds.length===3&&!c.held&&!c.listed))return false;
  if(!body)return receipt===undefined;
  const saved=c[body.action];
  return typeof replayed==='boolean'&&!!saved&&receipt?.ticket===body.ticket&&
   ['id','requestId','ticket','action','at','itemId','name'].every(k=>saved[k]===receipt[k]);
 }
 function draw({source,list,nav,el,button,check,note,go,refresh}){
  const {cupid:c,replayed,receipt}=source,found=c.finds.length;
  const friend=el('article',null,'pig'),progress=el('section',null,'shelf');
  friend.append(el('h2','爱神 · 猪比特'),el('div',null,'portrait'),
   el('p',c.lights.gift?'你已收下放飞路线的种子礼包。快线的记录一直留在这儿。':c.claim?'谢谢你把它们都找回来了！':found===3?'爱心瓶全亮啦，快来看看爱神大礼包！':'爱心宝宝走散了。有的被怪物抓走了，有的躲在田里。你能帮帮我吗？'));
  const row=el('div',null,'jars');
  for(let i=0;i<c.goal;i++){
   const find=c.finds[i],jar=el('div',null,find?'jar lit':'jar');
   jar.append(el('i'),el('b',find?find.source==='farm'?'农场收获':'使命之塔':'第 '+(i+1)+' 瓶'));
   row.append(jar);
  }
  const prize=el('div',null,'prize');
  prize.append(el('i'),el('strong','爱神大礼包'),el('span',c.lights.gift?'已选放飞种子包':'爱之翼盒帽 × 1'),el('b',c.claim||c.lights.gift?'已领':found+' / 3'));
  progress.append(el('h2','点亮爱心瓶'),row,prize);list.append(friend,progress);
  const confirm=(action,label,text)=>button(nav,label,()=>check(text,
   {action,confirmed:true,ticket:c.ticket},action==='join'?'接下求助后开始计数，离开活动页也能继续收集。':'免费领取，不替换当前装扮。'),'accept');
  if(!c.home){
   note('在别人家或堂驻地只能查看。回自己的农场就能继续。');
   button(nav,'去我的农场',()=>go('farm','cupid',true));
  }else if(c.teamWings){
   note('爱之翼已由团队奖励发放，快线不会再发一顶。原三瓶记录保留。');
   if(c.held)button(nav,'去背包试戴',()=>go('10272','cupid',true));
  }else if(c.lights.active){
   note('正在走城东放飞路线。快线已暂停，旧瓶保留。爱心宝宝还剩 '+c.lights.babies+' 颗，已放飞 '+c.lights.flights+' 次。');
   if(c.claim)button(nav,'去背包试戴',()=>go('10272','cupid',true));
  }else if(c.lights.gift){
   note('你在城东领过个人种子包。两条路线的礼包只能选一份。仍可放飞领每次的小礼物。');
  }else if(!c.join){
   note('接下求助后，收获自己种的成熟作物，或在使命之塔打赢怪物。两种方式都能点亮爱心瓶。');
   confirm('join','帮帮猪比特','接下猪比特的求助，一起找回爱心宝宝吗？');
  }else if(found<3){
   note((receipt?.action==='join'?'已接下求助。':'')+'还差 '+(3-found)+' 瓶。收获一块成熟作物，或新开一场塔战并取胜。随时从往期盒报回来。');
   button(nav,'去我的农场',()=>go('farm','cupid',true),'accept');
   button(nav,c.enrolled?'去使命之塔':'去密道当隐卫',()=>go(c.enrolled?'tower':'guard','cupid',true));
  }else if(c.claim){
   const message=receipt?.action==='claim'?(replayed?'已核对原收据。':'礼包已打开！'):'三只爱心宝宝都回家了。';
   note(message+'爱之翼已经放入背包，试戴后可以在场景里看看。');
   button(nav,'去背包试戴',()=>go('10272','cupid',true),'accept');
  }else if(c.available){
   note('三瓶已亮！收下猪比特的礼物吧。');
   confirm('claim','领取爱神大礼包','选快线的爱之翼盒帽？确认后不再领城东的个人种子礼包。');
  }else note('已经拥有爱之翼，礼包不会再发一顶。');
  button(nav,'去城东放飞',()=>go('east','lantern',true),c.lights.active?'accept':'');
  button(nav,'刷新',()=>refresh(),'quiet');button(nav,'返回场景',()=>go(),'quiet');
 }
 root.BoxCounter({path:'/api/cupid',verify,draw,changes:(_,body)=>body.action==='claim',
  watch:p=>[p.visitOwner,p.visitTeamId,p.inventory?.caps]});
})(window);
