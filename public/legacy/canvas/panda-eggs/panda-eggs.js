(function(root){
  'use strict';
  const chapter=location.hash.slice(1)||'book',egg='12801',luck='12803';
  const path=[
    ['acceptWisdom','treeHouse',null],['takeWisdom','volcano',egg],['giveWisdom','treeHouse',egg],
    ['acceptLuck','treeHouse',null],['takeLuck','mouth',luck],['giveLuck','treeHouse',luck]
  ];
  function validReceipt(r){
    const row=path[r?.step];
    return !!row&&Number.isInteger(r.step)&&r.action===row[0]&&r.scene===row[1]&&r.item===row[2]&&
      r.confirmed===true&&Number.isSafeInteger(r.at)&&Number.isInteger(r.server)&&
      typeof r.requestId==='string'&&typeof r.id==='string';
  }
  function validTrip(p,m,time){
    const b=p.passage;
    if(b===null)return !m?.passage&&p.step<5;
    if(!b||p.step<4||!Number.isInteger(b.server)||b.server<1||!Number.isSafeInteger(b.departure)||
       !Number.isSafeInteger(b.landed)||b.landed<b.departure+300000||b.landed>time||
       !['server','departure','landed','climbed','score'].every(k=>b[k]===m?.passage?.[k]))return false;
    if(b.climbed===null)return p.step===4&&b.score===null;
    return Number.isSafeInteger(b.climbed)&&b.climbed>=b.landed+5000&&b.climbed<=time&&
      Number.isSafeInteger(b.score)&&b.score>20000&&b.score<=100000;
  }
  function verify({panda:p,profile,serverTime,receipt,replayed},body,same){
    const m=profile.pandaStory;
    if(!same(p)||!Number.isSafeInteger(serverTime)||!Number.isInteger(p.step)||p.step<0||p.step>6||!validTrip(p,m,serverTime)||
       !Number.isInteger(p.correct)||p.correct<0||p.correct>3||!Number.isSafeInteger(p.nextAt)||p.nextAt<0||
       p.nextAt>serverTime+180000||p.correct===3&&p.nextAt!==0||p.step>=2&&p.correct!==3||
       p.held!==(p.step===2?egg:p.step===5?luck:null)||!Array.isArray(p.delivered)||
       (p.step>=6?p.delivered.length!==2||p.delivered[0]!==egg||p.delivered[1]!==luck:
        p.step>=3?p.delivered.length!==1||p.delivered[0]!==egg:p.delivered.length!==0))return false;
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
    const lucky=step>3,icon='../../UI/item/'+(lucky?luck:egg)+'.svg',name=lucky?'幸运蛋':'智慧蛋';
    const showEgg=found&&step===1&&correct===3||!talking&&[2,5].includes(step)||
      chapter==='luck'&&scene==='mouth'&&step===4&&p.passage?.climbed;
    cover.append(art(showEgg?icon:'../../map/npc/panda.png'),el('strong',showEgg?name:'PANDA 神'));
    const line=el('div',null,'line');
    const stages=['尚未领取',quiz?'答题中':'去火焰山','已拾取','已交还',
      p.passage?.climbed?'已登上龙嘴':p.passage?.server===p.server?'已靠岸':'去乘船','已拾取','已交还'];
    line.append(art(icon),el('strong','寻找'+name+'　·　'+stages[step]));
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
    }else if(step===3){
      if(talking){
        words('智慧蛋回家啦！','下一颗是幸运蛋。乘哒哒号去恐龙岛，再登上龙嘴，帮我看看那儿有没有一颗带四叶草的蛋。','第一颗福蛋已经交还。愿意再帮一次忙吗？');
        action('领取幸运蛋任务','领取寻找幸运蛋的委托？','接下任务后，乘船抵达海滩才计入本次航程。');
      }else{
        words('智慧蛋回家啦！','PANDA 神还在打听幸运蛋的下落。到魔法树屋听一听他的新线索吧。','去树屋找 PANDA 神，选「寻找福蛋」。');
        panda();
      }
    }else if(step===4){
      const {passage:trip}=p;
      const aboard=trip?.server===server||!!trip?.climbed;
      const ready=['zztest','10110'].includes(String(source.profile.outfit?.hat));
      if(chapter==='luck'&&scene==='mouth'&&trip?.climbed){
        words('四叶草带来好运！','你乘哒哒号抵达海滩，又以 '+trip.score+' 分登上龙嘴。快把沙地里的幸运蛋带回去吧！','拾取后收进任务手册。');
        action('拾取幸运蛋','收好幸运蛋，带回去交给 PANDA 神？','每个小盒子只能拾取一枚。');
      }else if(scene==='dada'){
        words('哒哒号出发啦！','留心海面。章鱼出现时，和船上的小伙伴一起鸣笛，护送哒哒号抵达海滩。','靠岸前不能离开，点返回继续航行。');
      }else if(!aboard){
        const swim=['swim','10040'].includes(String(source.profile.outfit?.hat));
        words('乘哒哒号去恐龙岛','在城东码头戴好救生圈，乘哒哒号抵达海滩。白天要留心章鱼，夜里可以平安航行。',
          trip?'你在 '+trip.server+' 号站靠过岸。可回原站继续，或在本站重新乘船。':'坐船到海滩，使用岛上沉睡器，再从恐龙丛林登上龙嘴。');
        if(scene==='matou')guide(swim?'登上哒哒号':'租用救生圈',swim?'ship':'swim');
        else guide('去城东码头','quay');
      }else if(scene==='mouth'){
        if(trip.climbed){
          words('在龙嘴找一找','你已经登顶。看一看沙滩上的绿蛋，蛋壳上有金色的四叶草。','点幸运蛋，把它收进任务手册。');
          guide('查看幸运蛋','luck');
        }else{
          words('还差一次攀登','这次乘船后，还要从恐龙丛林完成「登上龙嘴」挑战。','从出口回到恐龙岛，再去丛林。');
          guide('回恐龙岛','return');
        }
      }else{
        const to={beach:'从海滩上岛',dinosaur:ready?'前往恐龙丛林':'找沉睡器',forest:'挑战登上龙嘴',
          tribe:'回恐龙岛',stonehenge:'回到海滩'}[scene];
        words(trip.climbed?'回龙嘴找幸运蛋':'顺利靠岸！','在恐龙岛用沉睡器变身，走进恐龙丛林。踩着云朵向上跳，超过 20000 分就能登上龙嘴。',
          '哒哒号已靠岸　·　'+(trip.climbed?'登顶 '+trip.score+' 分':'还要从恐龙丛林完成挑战'));
        if(to)guide(to,'island');
        else if(scene==='matou')guide('登船去海滩','ship');
        else guide('去城东码头','quay');
      }
    }else if(step===5){
      if(talking){
        words('找到幸运蛋啦！','原来幸运蛋藏在龙嘴！你一定遇到了不少新鲜事，快让我看看这颗蛋。','手册里有 1 颗幸运蛋。');
        action('交还幸运蛋','把幸运蛋交给 PANDA 神？','智慧蛋和幸运蛋会分别记录。');
      }else{
        words('幸运蛋已收好','四叶草的光芒闪个不停。带上幸运蛋，回干巴巴湿地的魔法树屋吧！','和 PANDA 神对话，选择「寻找福蛋」交还。');
        panda();
      }
    }else{
      words('两颗福蛋都回来了！','你在火焰山找回了智慧蛋，又从龙嘴带回了幸运蛋。PANDA 神已经妥善收好了它们。','已交还智慧蛋和幸运蛋。');
    }
    if(!quiz)list.append(cover,leaf);
    $('rules').textContent='魔法树屋　·　PANDA 神的任务手册';
    button(nav,'刷新',()=>refresh(),'quiet');button(nav,'返回',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/panda-eggs',draw,verify,watch:p=>p.pandaStory});
})(window);
