(function(root){
  'use strict';
  const entry=location.hash.slice(1);
  const friends=[
    ['yambean','地瓜','square','盒子广场','/legacy/map/npc/yambean.png','太好了！外面天冷，快把我的祝福送到海底吧。'],
    ['xiaoma','小马枪枪','inn','潜水客栈','/legacy/world-atlas/assets/characters/qiangqiang-classic.png','客栈的灯会一直亮着。新年记得常来坐坐！'],
    ['lonelyGhost','寂寞的小幽灵','colaShip','可乐飞船','/legacy/canvas/mall/assets/wear/ghost.png','谢谢你还记得我！有这张贺卡，飞船里就不冷清了。'],
    ['mimi','咪咪美人鱼','ballRoom','章鱼歌舞城','/legacy/world-atlas/assets/characters/mermaid-mimi.png','听，连章鱼也在打拍子！这支新年舞曲送给你。'],
    ['zuozuo','作作','ditch','土鱼沟','/legacy/world-atlas/assets/characters/zuozuo.png','替我谢谢地瓜，也祝你新年顺顺利利！']
  ];
  const actions=['book','meet',...friends.slice(1).map(f=>f[0]),'claim','open'];
  const verses=['平安喜乐','万事如意','年年有余','笑口常开'];
  const treats='蔬菜、水果、坚果、海鲜、点心年货各一份';
  const valid=c=>Number.isInteger(c)&&c>=0&&c<4;
  function verify({blessing:v,receipt:r,replayed,profile:p},body,same){
    if(!same(v)||!Number.isInteger(v.step)||v.step<0||v.step>8||typeof v.ticket!=='string'||!/^[a-f0-9]{32}$/.test(v.ticket)||
      !Array.isArray(v.cards)||v.cards.length!==Math.min(4,Math.max(0,v.step-2))||!v.cards.every(valid))return false;
    if(!body)return !r;
    return typeof replayed==='boolean'&&r.ticket===body.ticket&&r.after===v.ticket&&v.ticket!==body.ticket&&
      r.step===v.step&&r.action===actions[v.step-1]&&r.changed===(v.step>=7)&&body.card===r.card&&
      (v.step<3||v.step>6||v.cards.at(-1)===body.card)&&
      (v.step!==7||p.inventory.items.some(row=>String(row?.[1])==='12013'));
  }
  function draw({source:{blessing:v},scene,list,nav,el,button,go,check,send,note,body}){
    const {step,cards,ticket}=v,action=actions[step],dest=step>=2&&step<=5?step-1:0;
    const [key,name,room,place]=friends[dest],here=room===scene&&entry===key;
    const msg=el('div',null,'banner'),portrait=el('img');
    portrait.src=friends[0][4];portrait.alt='地瓜';
    msg.append(portrait,el('b',[
      '我备了四张贺卡，你愿意帮忙送给海底的朋友吗？',
      '来盒子广场找我，咱们把送福的路线商量好！',
      '第一站，给潜水客栈的老朋友捎个好。','别让小幽灵独自在飞船里过年！',
      '下一位是爱跳舞的咪咪美人鱼。','最后一张，送给土鱼沟的作作吧！',
      '四张贺卡都送到了！来盒子广场找我领福袋吧。',
      '福袋送给你啦！现在拆，或留在背包里慢慢拆。','年货收好啦！谢谢你让大家过了个暖暖的新年。'
    ][step]),el('strong',cards.length+' / 4'));
    const row=el('div',null,'route');
    friends.slice(1).forEach(([id,who,,where,art,line],i)=>{
      const done=i<cards.length,active=dest===i+1;
      const paper=el('article',null,done?'sent':active?'next':'');
      const image=el('img');image.src=art;image.alt='';
      paper.append(el('small',where),image,el('b',who));
      if(done)button(paper,verses[cards[i]],()=>note(who+'：'+line),'seal').setAttribute('aria-label','听'+who+'的回信');
      else paper.append(el('em',active?'送往这里':'第 '+(i+1)+' 站'));
      row.append(paper);
    });
    list.append(msg,row);
    if(step===0){
      note('从任务书接下委托，再当面找地瓜。记得准备一顶鲨鱼帽。');
      button(nav,'接下委托',()=>send({action,ticket}),'accept');
    }else if(step===7){
      note(treats+'。拆开前请再留四个空位。');
      button(nav,'拆福袋',()=>check('拆开 1 个福袋，收下'+treats+'？',{action,ticket},'也可以下次再拆。'),'accept');
    }else if(step===8){
      note('年货可以去火焰山卖给七大大，每份 5 盒币。点红印听朋友们的回信。');
    }else if(here){
      if(dest){
        note('选一句新年祝福，当面送给'+name+'。');
        verses.forEach((line,card)=>button(nav,line,()=>check('写上「'+line+'」，把贺卡送给'+name+'？',
          {action,card,ticket},'确认后会贴上送达印章。'),'verse'));
      }else{
        note(step===1?'地瓜：送完记得回来，我给你留了份小礼物！':'福袋会放入背包的普通物品，请留一个空位。');
        button(nav,step===1?'拿好四张贺卡':'领取福袋',()=>send({action,ticket}),'accept');
      }
    }else{
      const area=dest?'8':'4',same=scene===room,near=scene===area;
      const route=same?'找'+name:near?'进入'+place:dest?'去马里亚纳':'去巴拉布城东';
      const reply=body&&step>=3&&step<=6?friends[step-2][1]+'：'+friends[step-2][5]+'\n':'';
      const how=dest?'戴好鲨鱼帽，从马里亚纳前往':'从巴拉布城东前往';
      note(reply+(same?'你已到达':how)+place+'，点'+name+'的「新年送祝福」。');
      button(nav,route,()=>go(key,'blessings',true),'accept');
    }
    button(nav,'返回',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/blessings',verify,draw,changes:d=>d.receipt.changed,
    watch:p=>[p.outfit?.hat,p.inventory?.items?.length]});
})(window);
