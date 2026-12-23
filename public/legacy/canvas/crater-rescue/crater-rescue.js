(function(root){
 'use strict';
 const prizes=[['60040004','露水酸奶',10],['60040003','大旺红枣',15],['60040005','人参叶',20]];
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const matches=(gift,[id,name,energy])=>gift?.itemId===id&&gift.name===name&&gift.energy===energy;
 const valid=v=>v&&[v.stones,v.donated,v.chances,v.draws].every(count)&&v.donated/25===v.chances+v.draws;
 function verify({profile,rescue:v,receipt:r,replayed},body,same){
  if(!same(v)||!valid(v)||v.cost!==25||!/^[a-f0-9]{32}$/.test(v.ticket)||
     ![v.full,v.here,v.enrolled].every(x=>typeof x==='boolean')||
     !Array.isArray(v.gifts)||v.gifts.length!==prizes.length||!prizes.every((g,i)=>matches(v.gifts[i],g))||
     !v.enrolled&&(v.stones||v.donated)||
     (v.draws===0?v.last!==null:v.last?.number!==v.draws||!prizes.some(([id])=>id===v.last.itemId)))return false;
  if(!body)return !r;
  if(!v.enrolled||!v.here||typeof replayed!=='boolean'||r?.scene!==v.scene||r.server!==v.server||
     r.ticket!==body.ticket||v.ticket===body.ticket||!valid(r.before)||!valid(r.after))return false;
  const a=r.after,b=r.before,g=r.gift;
  const current=a.donated===v.donated&&a.draws===v.draws&&a.stones===v.stones;
  if(!current&&(!replayed||a.donated>v.donated||a.draws>v.draws||a.stones+a.donated>v.stones+v.donated))return false;
  if(r.action==='donate')return !g&&a.stones===b.stones-25&&a.donated===b.donated+25&&a.draws===b.draws;
  return r.action==='draw'&&a.stones===b.stones&&a.donated===b.donated&&a.draws===b.draws+1&&
   prizes.some(item=>matches(g,item))&&count(g.held)&&g.held>0&&
   (a.draws!==v.draws||v.last.itemId===g.itemId)&&
   (replayed||profile.inventory.items.filter(row=>row[1]===g.itemId).length===g.held&&
    profile.inventory.items.some(row=>row[1]===g.itemId&&row[0]===g.name&&row[2]===3));
 }
 function draw({source:{rescue:v,receipt:r,replayed},list,nav,note,button,el,check,refresh,go}){
  const travel=to=>go(to,'crater-rescue',true);
  const beach=el('article',null,'beach'),board=el('article',null,'board');
  const actions=el('div',null,'actions'),rewards=el('div',null,'rewards');
  const ready=v.enrolled&&v.here;
  list.append(beach,board);
  beach.append(el('strong','恐龙岛 · 海滩'),el('span','我已贡献 '+v.donated+' 颗'));
  if(v.donated)beach.append(el('i',null,'pile'));
  board.append(el('h2','地瓜的填坑行动'));
  const values=el('div',null,'values');
  values.append(el('b','砂砾石　'+v.stones+' 颗'),el('b','可抽奖　'+v.chances+' 次'));
  const meter=el('progress');
  meter.max=25;meter.value=Math.min(25,v.stones);meter.setAttribute('aria-label','下一份砂砾石');
  board.append(values,meter,actions);
  button(actions,'贡献 25 颗',()=>check('把 25 颗砂砾石交给地瓜？\n交出后还剩 '+(v.stones-25)+' 颗，可抽 '+(v.chances+1)+' 次。',
    {action:'donate',ticket:v.ticket},'确定后才会交石。抽奖机会可以留着下次用。'),'accept',!ready||v.stones<25);
  button(actions,'抽奖 1 次',()=>check('用 1 次机会抽取地瓜的礼物？\n三种精力补给机会相同，抽到的补给直接放入背包。',
    {action:'draw',ticket:v.ticket},'这次只用抽奖机会，不再扣砂砾石。'),'',!ready||v.full||!v.chances);
  board.append(el('h3','地瓜的礼物　·　已抽 '+v.draws+' 次'),rewards);
  for(const [i,g] of v.gifts.entries()){
   const won=v.last?.itemId===g.itemId,card=el('div',null,'prize'+(won?' won':''));
   card.append(el('i',null,'supply s'+i),el('strong',g.name),el('small','精力 +'+g.energy));rewards.append(card);
  }
  const gift=v.gifts.find(g=>g.itemId===v.last?.itemId);
  const result=r?.gift;
  if(result)note((replayed?'原抽奖收据 · ':'抽到了')+result.name+'！可在道场行囊使用，恢复 '+result.energy+' 点精力。');
  else if(r)note((replayed?'原交石收据 · ':'')+'已贡献 25 颗，获得 1 次抽奖机会。');
  else if(!v.here)note('回到公共场景后再来找地瓜。');
  else if(!v.enrolled)note('先去密道找铁甲守卫，成为隐卫后就能挑战浮石小怪。');
  else if(v.full&&v.chances)note('请先留出一个背包空位，抽奖机会会保留。');
  else if(v.chances)note('还有 '+v.chances+' 次抽奖机会，地瓜的礼物等你来拿！');
  else if(v.stones>=25)note('砂砾石够了，交给地瓜帮忙填坑吧！');
  else note((gift?'上次抽到'+gift.name+'。':'')+'去两处找浮石小怪，再收集 '+(25-v.stones)+' 颗就能贡献一次。');
  if(v.here){
   if(v.enrolled){
    button(nav,'去砂砾荒漠',()=>travel('gravelDesert'));
    button(nav,'去迷幻沼泽',()=>travel('illusionSwamp'));
    if(gift)button(nav,'道场行囊',()=>travel('pack'),'accept');
   }else button(nav,'去密道',()=>travel('midao'),'accept');
  }
  button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
 }
 root.BoxCounter({path:'/api/crater-rescue',verify,draw,changes:data=>data.receipt?.action==='draw'});
})(window);
