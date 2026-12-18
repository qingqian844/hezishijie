import {validTicket,replay,waves,span,tracks,capacity} from './orbit.mjs?v=video-180';

(function(root){
  'use strict';
  function verify({defense:r,profile,receipt:out,replayed},body,same){
    if(!same(r)||r.scene!=='10'||!validTicket(r.ticket)||!Number.isSafeInteger(r.day)||
      typeof r.claimed!=='boolean'||!Array.isArray(profile.inventory.gems))return false;
    if(!body)return !out;
    const result=replay(body.ticket,body.shots);
    return body.action==='finish'&&result?.done&&out.server===r.server&&out.ticket===body.ticket&&
      typeof out.changed==='boolean'&&typeof replayed==='boolean'&&
      JSON.stringify(out.shots)===JSON.stringify(body.shots)&&out.hearts===result.hearts&&out.hits===result.hits&&
      out.won===result.won&&(!out.changed||out.won)&&(!out.won||r.claimed||replayed&&r.ticket!==out.ticket);
  }
  let fire=null;
  root.addEventListener('keydown',e=>{
    if(!fire||e.isComposing||e.metaKey||e.ctrlKey||e.altKey||!/^[0-5]$/.test(e.key))return;
    e.preventDefault();if(!e.repeat)fire(Number(e.key));
  });
  function draw({source,el,button,nav,note,list,send,go}){
    const {defense:r,receipt:out}=source;
    const prize=r.claimed?'今日樱桃石已领':'今日还可得 1 颗樱桃石';
    const leave=()=>button(nav,'返回梦乡',()=>go(),'quiet');
    function summary(){
      fire=null;list.replaceChildren();nav.replaceChildren();
      const card=el('article',null,'brief'),portrait=el('img'),intro=el('div');
      portrait.src='twins.svg';portrait.alt='小樱桃';
      intro.append(el('strong',out?out.won?'小樱桃得救了！':'哎呀，防线被冲破了！':'赶走外星虫，加入战斗！'));
      if(out){
        intro.append(el('p','赶走 '+out.hits+' 只外星虫 · 剩余 '+out.hearts+' 颗爱心'));
        if(out.changed){
          const stone=el('img',null,'gem');stone.alt='樱桃石';stone.src='../dig_mine/assets/item/9.png';
          intro.append(stone,el('b','樱桃石 × 1 · '+(source.replayed?'本轮已结算':'背包 → 材料 → 宝石')));
        }else intro.append(el('p',out.won?'这次没有重复发放。':'红圈里的虫子马上就到，优先瞄准它们。'));
      }else{
        intro.append(el('p','点一条星轨，赶走整条轨道上的虫子。每射一次，剩下的虫子都会靠近一步。'),
          el('p','红圈的虫子再走一步就会撞上小樱桃，每漏一只少一颗心。命中三次，按 0 可以齐射清场。'));
      }
      card.append(portrait,intro);list.append(card);
      note((source.replayed?'已核对原收据，没有重复结算。':'')+prize+'。\n三波最多 '+span*waves+' 回合，不限时。'+(out?'可以再练一轮。':'还有爱心就算胜利。'));
      leave();button(nav,out?'再战一轮':'加入战斗',start,'accept');
    }
    function start(){
      const shots=[],board=el('div',null,'board'),bar=el('div',null,'dashboard'),field=el('div',null,'sky');
      list.replaceChildren(board);nav.replaceChildren();board.append(bar,field);
      function shoot(lane){
        const next=[...shots,lane],state=replay(r.ticket,next);
        if(!state)return;
        shots.push(lane);
        if(state.done){fire=null;send({action:'finish',ticket:r.ticket,shots});}
        else paint(state,lane);
      }
      const beams=Array.from({length:tracks},(_,i)=>{
        const trigger=button(field,'',()=>shoot(i+1),'beam');
        trigger.setAttribute('aria-label','第 '+(i+1)+' 轨');
        return trigger;
      });
      leave();
      const burst=button(nav,'星光齐射',()=>shoot(0),'accept');
      button(nav,'从头再来',start,'quiet');
      function paint({turn,hits,active,energy,hearts,strikes},lane){
        const wave=Math.floor(turn/span)+1,urgent=[];
        bar.replaceChildren(el('span','第 '+wave+' / '+waves+' 波'),el('span','回合 '+(turn+1)+' / '+span*waves),
          el('span','♥'.repeat(hearts)+'♡'.repeat(3-hearts),'lives'),el('span','赶走 '+hits+' 只'),
          el('span','星光 '+energy+' / '+capacity,'energy'));
        for(const [index,b] of beams.entries()){
          const n=index+1;
          b.replaceChildren();
          for(let d=2;d>=0;d--){
            const target=active.some(v=>v.lane===n&&v.due===turn+d);
            const cell=el('span',null,'cell'+(target?' bug':'')+(target&&!d?' danger':''));
            if(target){cell.setAttribute('aria-label',d?'还差 '+d+' 步':'马上到达');if(!d)urgent.push(n);}
            b.append(cell);
          }
          if(lane===0||lane===n)b.append(el('i',null,'trail'));
          b.append(el('span',String(n),'cannon'));
        }
        burst.disabled=energy!==capacity;
        const last=turn?'上轮赶走 '+strikes+' 只。':'看清再发射！';
        const alert=urgent.length?'优先拦截：第 '+urgent.join('、')+' 轨！':'红圈表示下一步会撞上，瞄准整条星轨。';
        note(last+' '+alert+'\n点整条星轨或按 1 至 5 发射。'+(burst.disabled?'命中三次就可以齐射。':'星光已满！点「星光齐射」或按 0 清场。'));
      }
      fire=n=>(n?beams[n-1]:burst).click();
      paint(replay(r.ticket,[]));beams[2].focus();
    }
    summary();
  }
  root.BoxCounter({path:'/api/cherry',verify,draw,watch:p=>[p.outfit?.hat,p.inventory?.gems],changes:r=>r.receipt.changed});
})(window);
