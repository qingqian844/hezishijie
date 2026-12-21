(function(root){
  'use strict';
  const entry=location.hash.slice(1);
  const items={agua:'../../map/npc/agua.svg',west:'nini.svg',pond:'nini.svg',thorn:'briar.svg',
    rope:'twine.svg',tiger:'../../map/npc/leiTiger.png',spark:'spark.svg',crown:'crown.svg'};
  // action, entry, scene, short title, journal hint, at the actual stop, button
  const pages=[
    ['call','agua','7','阿瓜的号召','到干巴巴湿地找阿瓜，问问他为什么今天连跳绳都顾不上了。','昨天去银行时，我在城西看见了阿花！一转眼她就不见了。你能帮我在咖啡馆旁边找找吗？','答应帮阿瓜'],
    ['meet','west','3','城西的小皇冠','到巴拉布城西，找咖啡馆门前戴着皇冠的青蛙。','阿花？我可是一位公主！我愿意去见阿瓜，不过能不能先帮我采十棵荆棘草？它们只在恐龙岛的土著部落生长。','记下荆棘草'],
    ['thorn','thorn','tribe','去部落采荆棘草','去城东码头乘哒哒号，或召唤魅影飞往恐龙岛。在土著部落左边的小路上找荆棘草。','草叶上开着粉色的小花。别碰到尖刺，轻轻摘下这一棵。','摘一棵荆棘草'],
    ['bundle','west','3','交给青蛙公主','把十棵荆棘草带到巴拉布城西的咖啡馆门前。','十棵都找齐了！我先把它们扎成一束。说好要去见阿瓜的，我们一起去湿地吧。','交出十棵荆棘草'],
    ['identify','agua','7','她是阿花吗？','回到干巴巴湿地，再点阿瓜打个招呼。','阿瓜记得，阿花的背上有朵小梅花。眼前这位公主的背上却没有。该怎么告诉他？'],
    ['twine','rope','blackHole','寻找卷卷麻绳','公主说还差十条绳子。戴太空头盔去梦乡的黑洞，找红色机械臂上方的麻绳。','红丝带裹着一卷麻绳，正绕着星球打转。趁它没飞走，快把它拾起来！','拾一条卷卷麻绳'],
    ['plait','pond','7','绳结里的秘密','公主已经在湿地等你了。到阿瓜旁边，把十条卷卷麻绳交给她。','十条麻绳刚好够我编一个草人！只差传 TT 雷时迸出的蓝舌火了。去沙漠雷区，问问雷老虎吧。','交出十条麻绳'],
    ['promise','tiger','boomzone','雷老虎的条件','去吐哈拉沙漠，进入雷区，先找雷老虎，再穿扫雷服。','我可以替你接住那一簇蓝光。你得先答应我，和另一位盒子分队传一局 TT 雷！','请他收集火花'],
    [null,'tiger','boomzone','玩一局 TT 雷','雷区左边有红、紫两件扫雷服。和朋友分穿两色开局，把雷泡泡传给对方。','真实对局中爆炸出局或留到胜利都算。出局会到火山，记得回来找我。自己离场、脱下队服或断线都不算哦。'],
    ['spark','tiger','boomzone','取回蓝舌火','雷老虎已经收好了火花。回到沙漠雷区找他吧！','接好这簇蓝光。快回湿地找青蛙公主，她一定等急了！','收下蓝舌火'],
    ['wish','pond','7','解除魔法','带着蓝舌火回湿地，找阿瓜旁边的青蛙公主。','我叫妮妮，来自纽曼国。巫婆把我变成了青蛙。用蓝舌火照亮绳子扎成的荆棘草人，就能解除魔法。该选哪个？']
  ];
  const ticketOK=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
  function verify({profile:p,summer:v,receipt:r,replayed},body,same){
    const b=v?.books?.frog,q=p.summerStories?.frog;
    if(!same(v)||!b||!ticketOK(b.ticket)||typeof v.helmet!=='boolean'||typeof b.spent!=='boolean'||
       !Number.isInteger(b.step)||b.step<0||b.step>11||b.done!==(b.step===11)||
       b.step!==(q?.step??0)||b.spent!==(q?.spent??false)||!Number.isInteger(b.marks)||b.marks!==(q?.marks??0))return false;
    const {step:s,marks:m}=b;
    if(s<2?m!==0:s===2?m<0||m>=10:s<5?m!==10:s===5?m<10||m>=20:m!==20)return false;
    if(b.spent&&!(s===2&&m>0&&p.scene==='tribe'||s===5&&m>10&&p.scene==='blackHole'))return false;
    if(!body)return !r;
    const previous=pages[b.spent?s:s-1];
    return typeof replayed==='boolean'&&r.story==='frog'&&r.ticket===body.ticket&&r.after!==r.ticket&&
      r.after===b.ticket&&r.changed===true&&s===r.step&&m===r.marks&&!!previous?.[0]&&previous[0]===r.action&&
      previous[2]===v.scene&&r.answer===body.answer&&r.answer===({identify:'plum',wish:'effigy'})[r.action]&&
      (b.done?r.reward?.id==='princessWand'&&r.reward.count===1:!r.reward);
  }
  function draw({source:{summer:v,profile:p},scene,list,nav,note,el,button,go,send,refresh}){
    const {step:s,marks:m,spent,done,ticket}=v.books.frog;
    const [action,key,room,title,hint,line,caption]=pages[s]||[];
    const onSite=scene===room&&key===entry;
    const helmet=s===5&&!v.helmet,active=onSite&&!helmet;
    const art=el('article'),img=el('img'),memo=el('section');
    const chapter=s>=4?'下篇 · 帮助青蛙公主':'上篇 · 阿瓜的号召';
    img.src=items[done?'crown':s===10&&!active?'spark':key];img.alt='';
    const count=el('aside');
    const token=(what,label,total)=>{
      const chip=el('span',label+' '+total+(what==='spark'?'':'/10'),total===(what==='spark'?1:10)?'lit':'');
      const icon=el('img');icon.src=items[what];icon.alt='';chip.prepend(icon);count.append(chip);
    };
    token('thorn','荆棘草',Math.min(10,m));token('rope','卷卷麻绳',Math.max(0,m-10));token('spark','蓝舌火',s>=10?1:0);
    art.append(img,el('b',chapter));
    memo.append(el('h2',done?'妮妮公主回来了！':title));
    list.append(art,memo,count);
    const travel=(key,label,cls='accept')=>button(nav,label,()=>go(key,'pond',true),cls);
    const submit=answer=>send({story:'frog',action,ticket,...(answer?{answer}:{})});
    const side=()=>button(nav,'返回场景',()=>go(),'quiet');
    if(done){
      memo.append(el('p','蓝光一闪，皇冠下的公主恢复了原样。阿瓜收到了纽曼国的邀请函，他还想带上跳绳去做客呢！'));
      const have=p.inventory.items.some(row=>row?.[1]==='princessWand');
      note('两章完成 · 已领取公主魔法棒 × 1。'+(have?'在背包中选中后再施放。':''));
      if(have)travel('wand','在背包查看魔法棒');
      return side();
    }
    const harvested=spent&&['thorn','twine'].includes(action);
    const field=s===2?'部落':'黑洞',outside=s===2?'恐龙岛':'梦乡';
    memo.append(el('p',harvested?'这一趟已经拾过了。先离开'+field+'，再进来找下一份，已经找到的都记在册子上。':
      active?line:hint));
    if(harvested){
      note('一趟拾一份 · 走出'+field+'再进来，刷新页面不算。');
      travel('exit','回'+outside+'再进来');return side();
    }
    if(active&&[4,10].includes(s)){
      const quiz=el('div',null,'choices');
      const answers=s===4?[['crown','只看皇冠'],['plum','核对梅花印记']]:[['effigy','照亮荆棘草人'],['stone','照亮石头']];
      for(const [value,label] of answers)button(quiz,label,()=>{
        if(value!==(s===4?'plum':'effigy'))return note(s===4?'别看装扮，看看她背上有什么。':'再看看公主用麻绳编了什么。',true);
        submit(value);
      });
      memo.append(quiz);note(s===4?'上篇已完成 · 阿瓜记得一处特别的印记。':'剧情道具只在本章中使用。');
    }else if(s===8&&scene==='boomzone'){
      note('两位玩家各穿一种颜色 · 一局结算后找雷老虎取火。');
      travel('play','回雷区选队服');button(nav,'查看对局结果',refresh,'quiet');
    }else if(active){
      note(s===2||s===5?'每次进图可拾一份，走出再进就能继续。':s===9?'蓝舌火会记在手册中，不占背包。':'会自动保存进度，下一站可在手册中查看。');
      button(nav,caption,()=>submit(),'accept');
    }else if(s===2){
      const at={beach:'登上恐龙岛',tribe:'找到荆棘草',dinosaur:'进土著部落',matou:'指向哒哒号',
        forest:'走回恐龙岛',mouth:'走回恐龙岛',stonehenge:'回到海滩',4:'前往码头'};
      note(scene==='dada'?'等船靠岸，再从海滩进入恐龙岛。':scene==='matou'?'穿好救生圈，按班次登船。':'下船后从海滩走进恐龙岛，再点土著部落。');
      if(!['dada','divingroom'].includes(scene))travel('thorn',at[scene]||'前往恐龙岛');
    }else{
      const names={agua:'去湿地找阿瓜',west:'去城西找公主',pond:'去湿地找公主',tiger:'去雷区找雷老虎',rope:helmet?'准备太空头盔':scene==='blackHole'?'找卷卷麻绳':scene==='10'?'进入黑洞':'从梦乡出发'};
      note(helmet?'去盒子商城左侧展台领头盔，戴好后再出发。':s===4?'上篇完成 · 阿瓜在湿地等你们。':s===9?'已完成传雷 · 在雷区找雷老虎。':'到场景里找到相应的人或物，再继续这段故事。');
      travel(key,names[key]);
    }
    side();
  }
  root.BoxCounter({path:'/api/summer',draw,verify,watch:p=>[p.summerStories?.frog,p.outfit?.hat,
    p.inventory?.caps,p.inventory?.items]});
})(window);
