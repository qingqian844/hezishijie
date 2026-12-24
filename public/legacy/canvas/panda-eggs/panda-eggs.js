(function(root){
  'use strict';
  const chapter=location.hash.slice(1)||'book',egg='12801';
  const path=[
    ['acceptWisdom','treeHouse',null],['takeWisdom','volcano',egg],['giveWisdom','treeHouse',egg]
  ];
  function validReceipt(r){
    const row=path[r?.step];
    return !!row&&Number.isInteger(r.step)&&r.action===row[0]&&r.scene===row[1]&&r.item===row[2]&&
      r.confirmed===true&&Number.isSafeInteger(r.at)&&Number.isInteger(r.server)&&
      typeof r.requestId==='string'&&typeof r.id==='string';
  }
  function verify({panda:p,profile,serverTime,receipt,replayed},body,same){
    const m=profile.pandaStory;
    if(!same(p)||!Number.isSafeInteger(serverTime)||!Number.isInteger(p.step)||p.step<0||p.step>3||
       !Number.isInteger(p.correct)||p.correct<0||p.correct>3||!Number.isSafeInteger(p.nextAt)||p.nextAt<0||
       p.nextAt>serverTime+180000||p.correct===3&&p.nextAt!==0||p.step>=2&&p.correct!==3||
       p.held!==(p.step===2?egg:null)||!Array.isArray(p.delivered)||
       (p.step>=3?p.delivered.length!==1||p.delivered[0]!==egg:p.delivered.length!==0))return false;
    if(!p.step)return !body&&!p.correct&&!m&&!p.nextAt&&p.last===null;
    if(!m||m.step!==p.step||m.correct!==p.correct||m.nextAt!==p.nextAt||
       !validReceipt(p.last)||p.last.step!==p.step-1||p.last.at>serverTime)return false;
    if(!body)return true;
    return validReceipt(receipt)&&receipt.at<=serverTime&&p.step>=body.step+1&&
      ['action','step','scene','server','requestId'].every(k=>receipt[k]===body[k])&&
      (p.step===body.step+1?p.last.id===receipt.id:replayed===true);
  }
  let timer;
  function stop(){if(timer!==undefined)root.clearInterval(timer);timer=undefined;}
  root.addEventListener('pagehide',stop);
  function draw({source,scene,el,button,list,nav,check,go,note,refresh,$}){
    stop();
    const {panda:p,serverTime}=source,{correct,step,server}=p;
    const talking=chapter==='panda'&&scene==='treeHouse',found=chapter==='wisdom'&&scene==='volcano';
    const quiz=step===1&&correct<3;
    const cover=el('section',null,'cover'),leaf=el('section',null,'leaf');
    function art(url){
      const img=el('img');img.alt='';img.src=url;return img;
    }
    const red='../../UI/item/12801.svg';
    const showEgg=found&&step===1&&correct===3||!talking&&step===2;
    cover.append(art(showEgg?red:'../../map/npc/panda.png'),el('strong',showEgg?'智慧蛋':'PANDA 神'));
    const line=el('div',null,'line');
    line.append(art(red),el('strong','寻找智慧蛋　·　'+['尚未领取',quiz?'答题中':'去火焰山','已拾取','已交还'][step]));
    leaf.append(line);
    function words(title,copy,hint){
      leaf.append(el('h2',title),el('p',copy));note(hint);
    }
    function action(label,copy,text){
      button(nav,label,()=>check(copy,{action:path[step][0],scene,server,step,confirmed:true},text),'accept');
    }
    function guide(label,to){
      button(nav,label,()=>go(to,'pandaEggs',true),'accept');
    }
    const panda=()=>guide(scene==='treeHouse'?'找 PANDA 神':'去魔法树屋','panda');
    if(step===0){
      if(talking){
        words('愿意帮我一个忙吗？','我研制的三颗福蛋都不见了。听说红色的智慧蛋最喜欢聪明的孩子，快去试试知识大富翁吧！','先领下委托，再开始答题。');
        action('领取任务','接下 PANDA 神的委托，寻找智慧蛋？','每隔 3 分钟答一题，累计答对 3 道。');
      }else{
        words('失踪的三颗福蛋','干巴巴湿地的魔法树屋里，PANDA 神正为失踪的福蛋发愁。先去听听他怎么说吧！','到树屋点击 PANDA 神，选「寻找福蛋」。');
        panda();
      }
    }else if(quiz){
      words('知识大富翁','点左上角的知识大富翁，每隔 3 分钟答一题。答对 3 道后，去火焰山找红色智慧蛋。','答错也要等 3 分钟。提前答题只算普通成绩。');
      const row=el('div',null,'dots');
      for(let i=1;i<=3;i++)row.append(el('span',i<=correct?'✓':String(i),i<=correct?'done':''));
      const wait=el('b');row.append(el('strong','答对 '+correct+' / 3 道'),wait);leaf.append(row);
      const play=button(nav,'知识大富翁',()=>go('knowledge','pandaEggs',true),'accept');
      const opened=Date.now();
      function countdown(){
        if(!play.isConnected)return stop();
        const n=Math.max(0,Math.ceil((p.nextAt-serverTime-(Date.now()-opened))/1000));
        play.disabled=n>0;wait.textContent=n?'再等 '+Math.floor(n/60)+' 分 '+String(n%60).padStart(2,'0')+' 秒':'可以答题啦！';
        if(n===0)stop();
      }
      list.append(cover,leaf);countdown();
      if(play.disabled&&root.setInterval)timer=root.setInterval(countdown,500);
    }else if(step===1){
      if(found){
        words('红色的智慧蛋','你答对了三道题，岩石旁果然有一颗红彤彤的蛋！快把它带回魔法树屋。','拾取后会收进任务手册。');
        action('拾取智慧蛋','收好红色智慧蛋，带回去交给 PANDA 神？','每个小盒子只能拾取一枚。');
      }else{
        words('答对三道啦！','穿过沙漠，去火焰山找一找。留心岩石旁带着小书图案的红蛋。','在火焰山点红色的智慧蛋。');
        guide(scene==='volcano'?'查看智慧蛋':'去火焰山','volcano');
      }
    }else if(step===2){
      if(talking){
        words('就是这一颗！','谢谢你找到智慧蛋。让我把它放好，这回可不能再让它溜走啦。','任务手册里有 1 颗智慧蛋。');
        action('交还智慧蛋','把智慧蛋交给 PANDA 神？','确认后会在手册中记下这次交还。');
      }else{
        words('智慧蛋已收好','带上这颗红色智慧蛋，回魔法树屋找 PANDA 神吧。','点 PANDA 神，选择「寻找福蛋」交还。');
        panda();
      }
    }else{
      words('智慧蛋回家啦！','答对三道知识大富翁，在火焰山找回了智慧蛋。PANDA 神已经收到了你的礼物。','第一颗福蛋已经交还。');
    }
    if(!quiz)list.append(cover,leaf);
    $('rules').textContent='魔法树屋　·　PANDA 神的任务手册';
    button(nav,'刷新',()=>refresh(),'quiet');button(nav,'返回',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/panda-eggs',draw,verify,watch:p=>p.pandaStory});
})(window);
