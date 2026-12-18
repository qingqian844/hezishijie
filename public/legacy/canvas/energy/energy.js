import {circle,token,prizes,stock} from './rings.mjs?v=video-184';

(function(root){
  'use strict';
  const teams=['','龙队','虎队'],tents=['','dragonTent','tigerTent'];
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  function verify({profile:p,energy:s,receipt:r,replayed},body,same){
    if(!same(s)||!token(s.ticket)||![0,1,2].includes(s.side)||!count(s.day)||
      !count(s.wins)||s.wins>3||!count(s.given)||!Array.isArray(p.inventory.caps)||
      !Array.isArray(s.totals)||s.totals.length!==2||!s.totals.every(count)||
      s.side&&s.totals[s.side-1]<s.given||!Array.isArray(s.owned))return false;
    const {oil,stars}=stock(p.inventory.items);
    const owned=prizes.filter(x=>p.inventory.caps.some(row=>String(row?.[0])===x.id)).map(x=>x.id);
    if(s.oil!==oil||s.stars!==stars||s.owned.join()!==owned.join())return false;
    if(!body)return !r;
    if(!s.side||typeof replayed!=='boolean'||r.ticket!==body.ticket||r.after!==s.ticket||
      ![r.wins,r.given,r.oil,r.stars].every(count))return false;
    if(body.action==='finish'){
      const inc=Number(r.wins<3);
      return s.scene===tents[3-s.side]&&circle(body.ticket,body.steps)?.won&&
        r.steps?.join()===body.steps.join()&&r.changed===!!inc&&s.given===r.given&&
        s.oil===r.oil+inc&&s.wins===r.wins+inc&&s.stars===r.stars;
    }
    if(r.changed!==true||s.wins!==r.wins)return false;
    if(body.action==='cheer')return s.scene===tents[s.side]&&s.oil===r.oil-1&&s.given===r.given+1&&s.stars===r.stars+1;
    const prize=prizes.find(x=>x.action===body.action);
    return s.scene==='square'&&s.oil===r.oil&&s.given===r.given&&prize&&s.stars===r.stars-prize.cost&&
      s.owned.includes(prize.id)&&p.outfit?.hat===prize.id;
  }
  let step=null;
  root.addEventListener('keydown',e=>{
    if(!step||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||!/^[0-8]$/.test(e.key))return;
    e.preventDefault();if(!e.repeat)step(Number(e.key));
  });
  function draw({source,scene,nav,list,el,button,note,send,refresh,go,check,$}){
    const {energy:s,receipt:r}=source,host=tents.indexOf(scene);
    const fromStars=location.hash==='#12102'&&scene!=='square';
    const home=host>0&&s.side===host,enemy=host>0&&s.side&&s.side!==host;
    const prize=prizes.find(x=>x.action===r?.action);
    const reset=(title,cls)=>{
      step=null;list.replaceChildren();list.className=cls;list.scrollTop=0;nav.replaceChildren();$('title').textContent=title;
    };
    const tag=action=>({action,ticket:s.ticket});
    const close=()=>button(nav,'关闭',()=>go(),'quiet');
    const market=()=>button(nav,'去找七大大',()=>go('volcano','energySale'),'quiet');
    const square=()=>button(nav,'前往盒子广场',()=>go('square','energy'));
    const header=()=>{
      const row=el('header');
      row.append(el('b','我的油桶 × '+s.oil,'oil'),el('b','我的星星 × '+s.stars,'star'),
        el('strong','我已加油 '+s.given+' 桶'));list.append(row);
    };
    function start(){
      const steps=[];
      function drawRing(){
        reset('圈油 · '+teams[host]+'能量中心','game');
        const view=circle(s.ticket,steps),ring=el('section',null,'circle');
        const advice=el('aside');
        const dir=view.direction===1?'顺时针 ↻':'逆时针 ↺';
        if(view.done&&view.won){send({...tag('finish'),steps:steps.slice()});return;}
        const frozen=view.done;
        const advance=key=>{if(!frozen&&step===advance){steps.push(key);drawRing();}};
        if(!frozen)step=advance;
        for(let i=1;i<=8;i++){
          const lit=view.lit.includes(i);
          const b=button(ring,String(i),()=>advance(i),'lamp lamp'+i+(lit?' lit':!view.alert&&view.next===i?' next':''));
          b.setAttribute('aria-label','灯 '+i);
        }
        const face=el('div',null,view.alert||frozen?'awake':'asleep');
        face.append(el('span',frozen?'被发现了':view.alert?'守卫醒了':'打盹中'),
          el('strong',frozen?'！':view.alert?'躲':'圈 '+view.next));
        ring.append(face);
        advice.append(el('h2','第 '+(view.lamps<8?1:2)+' 圈 · '+dir),
          el('p','沿灯圈收集能量　'+view.lamps+' / 16'),
          el('p','打盹时点亮金色灯，守卫睁眼就躲一下。第二圈反向，走错会被发现。'));
        if(!frozen)button(advice,'躲一下',()=>advance(0),view.alert?'danger':'quiet');
        list.append(ring,advice);
        button(nav,'返回能量中心',()=>lobby(false),'quiet');
        if(frozen){
          button(nav,'再试一次',start,'accept');
          note('守卫发现你了！'+(view.alert?'它醒了，要先躲一下。':'它正在打盹，应该选灯 '+view.next+'。')+
            '\n这次没有扣道具，也不计次数。',true);
        }else note('鼠标、触屏或数字键 1～8 选灯，0 躲一下。不计时。\n'+
          (s.wins<3?'今日还可获得 '+(3-s.wins)+' 桶油。':'今日油桶已领完，本局为练习。'));
      }
      drawRing();
    }
    function gifts(feedback){
      reset('盒子广场 · 星星兑换礼品','exchange');
      header();
      const cards=el('div',null,'cards');
      for(const entry of prizes){
        const card=el('article',null,entry.action),owned=s.owned.includes(entry.id);
        card.append(el('span',null,'hat'),el('h2',entry.name),el('b',entry.cost+' 颗星星'));
        if(owned)card.append(el('strong','已收藏'));
        else button(card,'兑换'+entry.name,()=>check(
          '用 '+entry.cost+' 颗星星兑换'+entry.name+'并戴上吗？\n兑换后还剩 '+(s.stars-entry.cost)+' 颗。',
          tag(entry.action),'永久放进背包，不扣盒币，不可交易。'),'accept',!s.side||s.stars<entry.cost);
        cards.append(card);
      }
      list.append(cards);
      note((feedback&&prize?'已兑换并戴上'+prize.name+'，花费 '+prize.cost+' 颗星星。':
        '到敌方帐篷圈油，再回自己队的帐篷加油，每桶换一颗星星。')+'\n'+
        (s.side?'关闭后点广场的'+teams[3-s.side]+'帐篷圈油，点'+teams[s.side]+'帐篷加油。':'先到中央车站选队。'));
      close();if(!s.side)button(nav,'前往中央车站',()=>go('1','energy'),'accept');
      if(s.oil)market();
      button(nav,'刷新',()=>refresh(),'quiet');
    }
    function lobby(feedback){
      if(scene==='square'&&location.hash!=='#16025')return gifts(feedback);
      reset((host>0?teams[host]+' · ':'龙虎对抗赛 · ')+'能量中心','lobby');
      header();
      const panel=el('article'),copy=el('div',null,'copy');
      panel.append(el('div',null,host===1?'captain blue':host===2?'captain orange':'captain neutral'));
      const title=fromStars?'星星兑换礼品':!s.side?'在中央车站加入龙队或虎队':enemy?'守卫要打盹了！':home?'为'+teams[s.side]+'加油！':'带着油桶回营吧！';
      const desc=fromStars?'带上星星，去盒子广场点「星星兑换」。\n亮晶晶 2 颗星星，小松果 3 颗星星。':enemy?'趁守卫打盹，沿着发光的灯圈走两圈。\n守卫醒来就躲一下，不要被它发现。':
        !s.side?'参加龙争虎斗后可去敌方帐篷圈油。':(home?'给本队加油 1 桶，获得 1 颗星星。':'从盒子广场进'+teams[s.side]+'帐篷给队伍加油。')+
          '\n还可以卖给七大大，每桶 10 盒币。';
      copy.append(el('h2',title),el('p',desc),el('b',s.wins===3?'今天已得 3 桶，仍可免费练习。':'今日圈油奖励　'+s.wins+' / 3'));
      panel.append(copy);list.append(panel);
      const bar=el('div',null,'meter');
      bar.append(el('b','龙队加油 '+s.totals[0]+' 桶'),el('b','虎队加油 '+s.totals[1]+' 桶'));list.append(bar);
      close();
      if(fromStars){
        square();note('星星可在广场兑换永久盒帽，也可在跳蚤市场摆摊。\n前往广场不会消耗星星。');return;
      }
      if(!s.side)button(nav,'前往中央车站',()=>go('1','energy'),'accept');
      if(enemy)button(nav,s.wins<3?'开始圈油':'练习圈油',start,'accept');
      if(home&&s.oil)button(nav,'加油 1 桶',()=>check('为'+teams[s.side]+'加油 1 桶吗？\n可得到 1 颗星星。',
        tag('cheer'),'用掉的这桶油就不能再卖了，星星可在盒子广场兑换礼品。'),'accept');
      if(s.oil)market();
      if(s.side)button(nav,'龙虎勋章',()=>go('wall','energy'));
      if(scene!=='square')square();else button(nav,'兑换星星礼品',()=>gifts(false));
      const text=r&&feedback?(r.action==='finish'?(r.changed?'成功圈到 1 桶油，已经放进普通道具！':'两圈完成！练习局不重复发奖。'):
        r.action==='cheer'?'加油成功，得到 1 颗星星！':''):'';
      note((text||'去敌方营地圈油，在自己队的营地加油。')+'\n'+
        (s.side?'从广场点'+teams[3-s.side]+'帐篷圈油，点'+teams[s.side]+'帐篷加油，点「星星兑换」换礼物。':'点中央车站的龙虎队旗报名。'));
    }
    lobby(true);
  }
  root.BoxCounter({path:'/api/energy',verify,draw,changes:data=>data.receipt.changed,
    watch:p=>[p.outfit?.hat,stock(p.inventory.items),p.inventory.caps.filter(x=>prizes.some(v=>v.id===x[0]))]});
})(window);
