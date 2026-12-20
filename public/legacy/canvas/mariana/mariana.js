(function(root){
  'use strict';
  const entry=location.hash.slice(1);
  const actors=['stationMaster','alarmPrint','mayor'];
  const actions=['alert','pick','hand'];
  const shots=['/legacy/map/npc/fanbupa.svg','/legacy/world-atlas/assets/characters/zuozuo.png','/legacy/map/npc/mayor.png'];
  const photo='/legacy/UI/item/12124.svg';
  function verify({mariana:v,profile:p,receipt:r,replayed},body,same){
    if(!same(v)||!Number.isInteger(v.step)||v.step<0||v.step>3||v.step!==(p.marianaAlert??0)||
      typeof v.ticket!=='string'||!/^[a-f0-9]{32}$/.test(v.ticket)||typeof v.shark!=='boolean'||
      !Number.isSafeInteger(v.cameras)||v.cameras<0)return false;
    if(!body)return !r;
    return typeof replayed==='boolean'&&r.ticket===body.ticket&&r.after===v.ticket&&v.ticket!==body.ticket&&
      r.step===v.step&&r.action===actions[v.step-1]&&r.changed===true&&
      (v.step!==2||p.inventory.items.some(row=>String(row?.[1])==='12124'))&&
      (v.step!==3||r.reward?.coins===100&&r.reward.honor===1&&r.reward.cameras===5);
  }
  function draw({source:{mariana:v},scene,list,nav,el,button,go,check,send,note}){
    const {step,shark,ticket}=v,action=actions[step],key=actors[step];
    const labels=['烦不怕站长','土鱼沟告急照片','巴拉布市长'];
    const path=el('div',null,'path');
    labels.forEach((name,i)=>{
      const stop=el('div',null,i<step?'done':i===step?'current':'');
      stop.append(el('i',i<step?'✓':i+1),el('b',name));path.append(stop);
    });
    const box=el('article'),envelope=el('figure'),img=el('img');
    img.src=step===2?photo:step===1&&entry==='alarmPrint'?photo:shots[Math.min(2,step)];img.alt='';
    envelope.append(img,el('figcaption',['中央车站','马里亚纳 · 土鱼沟','请市长亲启','巴拉布城东 · 议事厅'][step]));
    const here=key===entry&&scene===['1','ditch','townHall'][step];
    const msg=el('div',null,'letter');
    const copy=[
      here?'作作托我捎个信：土鱼沟里冒出了岩浆！他拍下了一张告急照片，快戴上鲨鱼帽，去帮他找一找！':'海底出了怪事！作作急着找人帮忙，先去中央车站向烦不怕站长问个明白吧。',
      here?'这就是作作拍下的岩浆！角落里有一行字：请亲手把这张照片交给巴拉布市长。':'照片落在作作身旁了。沿着海底冒出气泡的裂缝找，看到白边照片就点一下。',
      here?'原来土鱼沟已经冒出这么多岩浆了！快给我看看作作的照片，大家要早点做准备。':'市长先生，海水越来越热，石缝里还冒出了岩浆。请看这张照片，想想办法吧！　—— 作作',
      '照片收到！有了这份证据，就能把消息传到各地了。请收好照相机，以后也别忘了帮大家记录重要的事。'
    ];
    msg.append(el('h2',['车站的口信','海底寻物','作作的告急信','市长的回信'][step]),el('p',copy[step]),
      el('strong',(step===3?'已领取':'任务奖励')+'　100 盒币　1 荣誉　照相机 × 5'));
    box.append(envelope,msg);list.append(path,box);
    if(step===3){
      note('已完成 · 带上照相机去采访吧，当前剩余 '+v.cameras+' 个。');
      button(nav,'盒子通讯员',()=>go('press','mariana',true),'accept');
    }else if(here&&(step!==1||shark)){
      note(['接受后，土鱼沟将重现告急时的景象。','不用消耗照相机，请给任务照片留一个空位。','只交出这一张任务照片，不会发布任何照片。'][step]);
      if(step===2)button(nav,'交给市长',()=>check('交出土鱼沟告急照片，领取市长的谢礼？',{action,ticket},'每个盒号只能领取一次。'),'accept');
      else button(nav,step===0?'我去帮忙':'捡起照片',()=>send({action,ticket}),'accept');
    }else{
      const clues=[
        ['去中央车站找烦不怕站长，再选「马里亚纳告急」。',scene==='1'?'找烦不怕':'马上去'],
        shark?['从马里亚纳走进土鱼沟，照片就在作作左边。',scene==='ditch'?'查看照片':scene==='8'?'进入土鱼沟':'去马里亚纳']:
          ['进入马里亚纳要戴鲨鱼帽。已有的去背包戴上，没有的可到码头租。','准备鲨鱼帽'],
        ['从巴拉布城东进入议事厅，找市长选「马里亚纳告急」。',scene==='townHall'?'找市长':scene==='4'?'进入议事厅':'去巴拉布城东']
      ];
      note(clues[step][0]);button(nav,clues[step][1],()=>go(key,'mariana',true),'accept');
    }
    button(nav,'返回',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/mariana',draw,verify,watch:p=>[p.marianaAlert,p.outfit?.hat,p.inventory?.items]});
})(window);
