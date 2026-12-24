(function(root){
  'use strict';
  const chapter=location.hash.slice(1)||'book',egg='12801',luck='12803',health='12802';
  const path=[
    ['acceptWisdom','treeHouse',null],['takeWisdom','volcano',egg],['giveWisdom','treeHouse',egg],
    ['acceptLuck','treeHouse',null],['takeLuck','mouth',luck],['giveLuck','treeHouse',luck],
    ['acceptHealth','treeHouse',null],['takeHealth','5',health],['giveHealth','treeHouse',health]
  ];
  function validReceipt(r){
    const row=path[r?.step];
    return !!row&&Number.isInteger(r.step)&&r.action===row[0]&&r.scene===row[1]&&r.item===row[2]&&
      (r.step===8?r.gift?.id==='14316'&&r.gift.name==='派派福熊猫沙发'&&r.gift.quantity===1:r.gift===undefined)&&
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
  function ownsSofa(profile){
    return profile.inventory?.furniture?.some(row=>row?.[0]==='14316'&&row[1]==='派派福熊猫沙发');
  }
  function validHunt(p,m,time){
    const h=p.hunt;
    if(h===null)return !m?.hunt&&p.step<8;
    if(!h||p.step<7||!Number.isInteger(h.server)||h.server<1||typeof h.scene!=='string'||
        !/^(?:volcano|ditch|dinosaur|hmos|mos(?:0[1-9]|1[0-2]))$/.test(h.scene)||
        ![0,1].includes(h.fireball)||![0,1].includes(h.icebomb)||!(h.fireball||h.icebomb)||
        !['server','scene','fireball','icebomb','won'].every(k=>h[k]===m?.hunt?.[k]))return false;
    if(h.won===null)return p.step===7;
    return h.fireball===1&&h.icebomb===1&&Number.isSafeInteger(h.won)&&h.won>0&&h.won<=time;
  }
  function verify({panda:p,profile,serverTime,receipt,replayed},body,same){
    const m=profile.pandaStory;
    if(!same(p)||!Number.isSafeInteger(serverTime)||!Number.isInteger(p.step)||p.step<0||p.step>9||!validTrip(p,m,serverTime)||
       !validHunt(p,m,serverTime)||typeof p.roomForGift!=='boolean'||
       !Number.isInteger(p.correct)||p.correct<0||p.correct>3||!Number.isSafeInteger(p.nextAt)||p.nextAt<0||
       p.nextAt>serverTime+180000||p.correct===3&&p.nextAt!==0||p.step>=2&&p.correct!==3||
       p.held!==(p.step===2?egg:p.step===5?luck:p.step===8?health:null)||!Array.isArray(p.delivered)||
       (p.step===9?p.delivered.length!==3||p.delivered[0]!==egg||p.delivered[1]!==luck||p.delivered[2]!==health:
        p.step>=6?p.delivered.length!==2||p.delivered[0]!==egg||p.delivered[1]!==luck:
        p.step>=3?p.delivered.length!==1||p.delivered[0]!==egg:p.delivered.length!==0))return false;
    if(!p.step)return !body&&!p.correct&&!m&&!p.nextAt&&p.last===null;
    if(!m||m.step!==p.step||m.correct!==p.correct||m.nextAt!==p.nextAt||
       !validReceipt(p.last)||p.last.step!==p.step-1||p.last.at>serverTime)return false;
    if(!body)return true;
    if(body.step===8&&!replayed&&!ownsSofa(profile))return false;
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
    const lucky=step>3,icon='../../UI/item/'+(step>6?health:lucky?luck:egg)+'.svg';
    const name=step>6?'健康蛋':lucky?'幸运蛋':'智慧蛋';
    const showEgg=found&&step===1&&correct===3||!talking&&[2,5,8].includes(step)||
      chapter==='health'&&scene==='5'&&step===7&&p.hunt?.won||
      chapter==='luck'&&scene==='mouth'&&step===4&&p.passage?.climbed;
    if(step===9)cover.append(art('../../life/showroom/panda-sofa.svg'),el('strong','派派福熊猫沙发'));
    else cover.append(art(showEgg?icon:'../../map/npc/panda.png'),el('strong',showEgg?name:'PANDA 神'));
    const line=el('div',null,'line');
    const stages=['尚未领取',quiz?'答题中':'去火焰山','已拾取','已交还',
      p.passage?.climbed?'已登上龙嘴':p.passage?.server===p.server?'已靠岸':'去乘船','已拾取','已交还',
      p.hunt?.won?'去妞妞小庄':'迎战巨蚊兽','已拾取','已交还'];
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
    function quay(wearing){
      if(wearing)return guide('登上哒哒号','ship');
      if(source.profile.inventory?.caps?.some(r=>['swim','10040'].includes(String(r?.[0]))))return guide('去戴救生圈','ring');
      guide('租用救生圈','swim');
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
        if(scene==='matou')quay(swim);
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
    }else if(step===6){
      if(talking){
        words('两颗福蛋回家啦！','巨蚊兽来捣乱了！用冰弹和火球打败它，再到妞妞小庄找回健康蛋。三颗福蛋齐了，我有一份礼物送给你。','同一场里，冰弹和火球都要亲自命中。');
        action('领取健康蛋任务','接下最后一份委托？','接下任务后再打巨蚊兽。单人和组队都可以。');
      }else{
        words('两颗福蛋都回来了！','PANDA 神还在寻找最后一颗健康蛋。到魔法树屋看看，这次要做些什么呢？','已交还智慧蛋和幸运蛋。');panda();
      }
    }else if(step===7){
      const caps=['konglong','tuzhu'],cap=source.profile.inventory?.caps?.find(r=>caps.includes(r?.[0]))?.[0];
      const hat=source.profile.outfit?.hat;
      if(chapter==='health'&&scene==='5'&&p.hunt?.won){
        words('一颗暖暖的健康蛋','巨蚊兽被打败了！草地里这颗有一对小翅膀的蛋，正是 PANDA 神要找的健康蛋。','这是第三颗福蛋。');
        action('拾取健康蛋','把健康蛋收进手册？','到魔法树屋交还最后一颗福蛋。');
      }else if(p.hunt?.won){
        words('巨蚊兽被打败啦！','去妞妞小庄走一走，在草地里找一颗有小翅膀和爱心的蛋。','健康蛋和祈祷用的福蛋各有用途。');
        guide(scene==='5'?'查看健康蛋':'去妞妞小庄','health');
      }else if(scene==='dada'){
        words('去海滩找巨石阵','哒哒号到达海滩后，去巨石阵的头骨前选一个阵营。航行时遇见章鱼，记得鸣笛哦！','点返回继续航行。');
      }else if(!cap){
        const swim=['swim','10040'].includes(String(hat));
        words('先领一顶阵营帽','乘哒哒号到海滩，进巨石阵找头骨，选恐龙阵营或土著阵营。戴好阵营帽，去迎战巨蚊兽！','选好阵营，24 小时后才能更换。');
        const next={beach:'前往巨石阵',stonehenge:'选择阵营',dinosaur:'回到海滩',mouth:'回恐龙岛',forest:'回恐龙岛',tribe:'回恐龙岛'}[scene];
        if(next)guide(next,'camp');
        else if(scene==='matou')quay(swim);
        else guide('去城东码头','quay');
      }else if(cap!==hat){
        words('戴好阵营帽','你已经加入了'+(cap==='konglong'?'恐龙':'土著')+'阵营。戴上本阵营的帽子才能参战。','打开背包，选中阵营帽并戴上。');
        guide('找阵营帽','cap');
      }else{
        const fight=['volcano','dinosaur','ditch','hmos'].includes(scene)||/^mos\d{2}$/.test(scene);
        words('两种弹药都试一试','补给冰弹和火球，再召集巨蚊兽。普通时两种都能用，蓝色用火球，红色用冰弹。和大家一起打败它吧！','同一场里两种弹药都要命中，击败时留在现场。');
        if(fight)guide('查看战场','fight');
        else if(scene==='stonehenge'||scene==='beach')guide(scene==='beach'?'前往恐龙岛':'回到海滩','isleFight');
        else guide('去火焰山','lava');
      }
    }else if(step===8){
      if(talking){
        words('三颗福蛋找齐啦！','谢谢你找回健康蛋。把它交给我，带上这件派派福熊猫沙发回家吧！',p.roomForGift?'家具仓库会收到 1 件沙发。':'家具仓库已满，请留出一个位置。');
        if(p.roomForGift)action('交还健康蛋','交还健康蛋，收下派派福熊猫沙发？','智慧、幸运、健康，三颗福蛋都回到树屋啦！');
      }else{
        words('带着健康蛋回去吧','PANDA 神在湿地的魔法树屋等你。交还最后一颗福蛋，就能收到一份礼物。','健康蛋已经收进任务手册。');panda();
      }
    }else{
      words('三颗福蛋都回来了！','智慧、幸运和健康，愿它们一直陪着你。回家摆好派派福熊猫沙发，选中它，试试让小熊猫睡个好觉。','已交还三颗福蛋　·　已获派派福熊猫沙发 × 1');
      if(ownsSofa(source.profile))guide('回家摆沙发','sofa');
    }
    if(!quiz)list.append(cover,leaf);
    $('rules').textContent='魔法树屋　·　PANDA 神的任务手册';
    button(nav,'刷新',()=>refresh(),'quiet');button(nav,'返回',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/panda-eggs',draw,verify,watch:p=>p.pandaStory});
})(window);
