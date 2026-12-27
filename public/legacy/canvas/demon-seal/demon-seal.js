// The two May 3 guides leave the lamp locations and cotton source unknown.
// Keep both inside the notebook. Nothing here edits a farm or a backpack.
(function(root){
  'use strict';
  const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i+1));
  const chapters=['寻找笑脸灯','安放笑脸灯'];
  const scenes={1:'中央车站',2:'BOX 乐园',5:'妞妞小庄',10:'梦乡',dinosaur:'恐龙岛',
    treeHouse:'魔法树屋',mouth:'龙嘴',ditch:'土鱼沟',volcano:'火焰山'};
  const stages=[
    ['start',null,'一盏灯，一张笑脸','有五盏笑脸灯能封印恶魔蛋。它们的线索，散在恐龙岛的九张羊皮卷里。','先接下第一章，再上恐龙岛找羊皮卷。','接取第一章'],
    ...repeat(9,i=>['scroll','dinosaur','第 '+i+' 张羊皮卷','岛上的风吹开了卷轴的一角。仔细看看，羊皮卷藏在哪儿？',
      i===9?'收齐九张后，去干巴巴湿地的魔法树屋。':'本机每趟收一张。下次可以从海滩回来，不用再坐船。','收下羊皮卷']),
    ['restore','treeHouse','还原九张羊皮卷','Panda 神把卷轴摊开，九张羊皮卷在桌上拼成了一幅图。','图上的线索指向 BOX 乐园，去问问 BOBO 兄弟。','请 Panda 神还原'],
    ['bobo','2','两兄弟的线索','BOBO 左数了数图上的灯影。BOBO 右笑起来，正好五盏！','五盏灯的原位置尚未查到。本机把灯画在这一页，依次点亮。','问 BOBO 兄弟'],
    ...repeat(5,i=>['lamp','2','第 '+i+' 盏笑脸灯','伸手点一点这盏灯，让它的笑脸亮起来。点亮的灯会留在手记里。',
      i===5?'收好第五盏灯就读完第一章了。':'本机寻灯只在这页进行，不用去地图上找。','收好这盏灯']),
    ['continue',null,'把灯带到五个地方','五盏灯都亮了！它们应该放在哪里？先去中央车站向烦不怕打听。','从这里接取第二章。已收好的灯会跟着你。','接取第二章'],
    ['master','1','烦不怕的五行路标','先去龙嘴，再去土鱼沟。接着是千年大榕树、火焰山口，最后一盏要放到太空舱顶部。','先去恐龙岛，在恐龙丛林挑战登上龙嘴。','请烦不怕指路'],
    ['peak','mouth','第一盏 · 龙嘴','站在龙嘴，岛上的风就在脚下。把第一盏笑脸灯放稳吧。','接下来戴上鲨鱼帽，从马里亚纳去土鱼沟找作作。','在龙嘴安灯'],
    ['ask','ditch','作作还有个请求','作作请你去巨蚊兽的老巢打一回，再回土鱼沟找他。','先答应作作。本机在编号洞亲自命中一次就算，不必击败巨蚊兽。','答应作作'],
    ['return','ditch','第二盏 · 土鱼沟','你从巨蚊兽的巢穴回来了！作作接过灯，水底也有了一张亮闪闪的笑脸。','接下来到妞妞小庄找克拉妈妈。','把灯交给作作'],
    ['cotton','5','做香囊的棉花','克拉妈妈要给香囊填些棉花。找找手记里那团蓬松的白棉花吧。','棉花的原始来源和用量尚未查到。本机只用手记里的任务棉花。','收下任务棉花'],
    ['tree','5','第三盏 · 千年大榕树','有了棉花，克拉妈妈就能做香囊了。她会替你把灯送到大榕树上。','只交出手记里的棉花和灯，农场仓库不变。','把棉花和灯交给克拉妈妈'],
    ['heat','volcano','七大大的请求','火焰山太热了。七大大想要三个融化的冰淇淋，可以去 BOX 乐园找找。','先记下请求，再进出 BOX 乐园三次。','答应七大大'],
    ...repeat(3,i=>['ice','2','第 '+i+' 个融化冰淇淋','冰淇淋开始滴了，趁它还没全化，赶紧把它收好。',i===3?'三个凑齐后回火焰山。':'每趟收一个，去城西走一圈再回来。','收下冰淇淋']),
    ['crater','volcano','第四盏 · 火焰山口','七大大收下三个冰淇淋，答应代你把灯放到火焰山口。','最后一站在梦乡。戴好太空头盔，去找呼噜大侠。','把冰淇淋和灯交给七大大'],
    ['space','10','第五盏 · 太空舱顶','呼噜大侠伸手接过最后一盏灯。太空舱最上方，也亮起了一张笑脸。','五处都点亮了，回到手记读完结尾。','把灯交给呼噜大侠'],
    ['smile',null,'留住笑脸','龙嘴、土鱼沟、大榕树、火焰山和太空舱，五盏灯都安放好了。','最后别忘了，自己也要常常微笑。','微笑，完成封印'],
    ['end',null,'恶魔蛋封印成功','羊皮卷合上了，笑脸还亮着。你可以翻回去看看一路遇到的朋友。','两章故事都已完成。翻阅旧页不会再取物或安灯。']
  ];
  const end=stages.length-1;
  const tabs=[[0,'委托'],[1,'卷轴'],[10,'树屋'],[11,'BOBO'],[12,'寻灯'],[17,'五行'],
    [19,'龙嘴'],[20,'作作'],[22,'榕树'],[24,'火山'],[29,'梦乡'],[30,'微笑']];
  const uint=n=>Number.isSafeInteger(n)&&n>=0;
  const atPublicSite=scene=>typeof scene==='string'&&/^[\w-]{1,40}$/.test(scene)&&!['dada','divingroom'].includes(scene);
  const blocked=p=>!atPublicSite(p.scene)||!!p.visitOwner||p.visitTeamId!=null;
  const cave=id=>typeof id==='string'&&/^mos(0[1-9]|1[0-2])$/.test(id);
  const perVisit=n=>['scroll','peak','ice'].includes(stages[n][0]);
  const lit=n=>[20,22,24,29,30].filter(step=>n>=step).length;
  function fields(obj,keys){
    const names=keys.split(' ');
    return !!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===names.length&&names.every(k=>Object.hasOwn(obj,k));
  }
  function verify(data,body,same){
    if(!fields(data,body?'profile story receipt replayed':'profile story'))return false;
    const {profile:p,story:s,receipt:r,replayed}=data;
    if(!same(s)||!fields(s,'account scene server step done ticket scrolls lamps placed cotton ice visitReady hit history'))return false;
    const n=s.step;
    if(!uint(n)||n>end||s.done!==(n===end)||(p.demonSeal?.step??0)!==n||
       typeof s.ticket!=='string'||!/^[a-f0-9]{32}$/.test(s.ticket)||
       s.scrolls!==(n>=2&&n<=10?n-1:0)||s.placed!==lit(n)||s.lamps!==Math.min(5,Math.max(0,n-12))-s.placed||
       s.cotton!==(n===23)||s.ice!==(n>=26&&n<=28?n-25:0)||typeof s.visitReady!=='boolean'||
       s.visitReady&&(!perVisit(n)||stages[n][1]!==s.scene||blocked(p)))return false;
    if(s.hit===null?n>=22:n<21||!fields(s.hit,'scene server at')||!cave(s.hit.scene)||
      !uint(s.hit.server)||!s.hit.server||!uint(s.hit.at))return false;
    if(!Array.isArray(s.history)||s.history.length!==n)return false;
    for(let i=0;i<n;i++){
      const h=s.history[i],[action,scene]=stages[i];
      if(!fields(h,'action scene server at')||h.action!==action||
        !(scene?h.scene===scene:atPublicSite(h.scene))||!uint(h.server)||!h.server||!uint(h.at))return false;
    }
    if(!body)return true;
    const h=s.history[body.step];
    return !!h&&fields(r,'action scene server at step ticket requestId')&&typeof replayed==='boolean'&&
      r.requestId===body.requestId&&r.action===body.action&&r.step===body.step+1&&r.ticket===body.ticket&&r.ticket!==s.ticket&&
      ['action','at','scene','server'].every(k=>r[k]===h[k])&&
      (replayed||r.step===n&&r.scene===s.scene&&r.server===s.server&&!s.visitReady);
  }
  const gear=(p,...ids)=>ids.includes(String(p.outfit?.hat))&&p.inventory?.caps?.some(row=>ids.includes(String(row?.[0])));
  function route(s,p){
    const {scene,step,visitReady}=s,[action,place]=stages[step];
    const gate=(label,detail)=>['gate',label,detail];
    if(!place)return;
    if(action==='scroll'||action==='peak'){
      if(scene===place&&visitReady)return;
      if(scene==='mouth')return gate('回恐龙岛',action==='scroll'?'从龙嘴回岛，在岛上找下一张羊皮卷。':'从龙嘴回岛，再去恐龙丛林登顶。重新进场后才能安灯。');
      if(scene==='dinosaur'){
        if(action==='scroll')return gate('从岛上回海滩','这趟还不能再取。回海滩，点恐龙岛重新上岛，再打开手记。');
        const hat=['zztest','10110'].includes(String(p.outfit?.hat));
        return ['mouth',hat?'进恐龙丛林':'去沉睡器变身','用沉睡器变身，进右边的恐龙丛林，挑战登上龙嘴。'];
      }
      if(scene==='forest')return action==='scroll'?gate('回恐龙岛','从恐龙丛林回到岛上，找下一张羊皮卷。'):
        ['mouth','挑战登上龙嘴','从丛林挑战登上龙嘴。登顶后再打开手记安放第一盏灯。'];
      if(scene==='beach')return ['mouth','上恐龙岛','从海滩进恐龙岛，到岛上再翻开手记。'];
      if(scene==='stonehenge'||scene==='tribe')return ['mouth','回到岛上路线','先回海滩或恐龙岛，再翻开手记。'];
      return ['mouth',scene==='matou'?'回码头乘船':'去城东码头','到码头戴救生圈，乘哒哒号到海滩，再上岛。也可从地图骑魅影直飞。'];
    }
    if(action==='ice'&&scene==='2'&&!visitReady)
      return ['3','先去城西','这趟没有可取的冰淇淋。去城西再回 BOX 乐园，刷新不会多一个。'];
    if(action==='return'&&!s.hit){
      if(cave(scene)||scene==='mosNest')return [null,'回巢穴参战','在选洞大厅挑一个编号洞。戴本阵营帽，用火球或冰弹打出一次伤害，再换鲨鱼帽回土鱼沟。'];
      if(scene==='ditch'||scene==='volcano')return gate('去巨蚊兽巢穴','从路牌进巢穴，再选编号洞。先在巨石阵选阵营，戴本队帽后参战。');
      return ['volcano','去火焰山找洞口','从火焰山或土鱼沟进巨蚊兽巢穴。需要阵营帽，可从恐龙岛海滩进巨石阵选阵营。'];
    }
    if(place==='ditch'){
      if(!gear(p,'shark','10033'))return ['8','准备鲨鱼帽','先戴鲨鱼帽，再从马里亚纳进土鱼沟。没有帽子可以到城东码头借。'];
      if(scene==='8')return gate('进土鱼沟','在马里亚纳点土鱼沟入口，进场后打开手记找作作。');
      if(scene!=='ditch')return ['8','去马里亚纳','戴鲨鱼帽去马里亚纳，进土鱼沟找作作。'];
      return;
    }
    if(place==='10'&&!gear(p,'space','10007'))
      return ['10','准备太空头盔','戴好太空头盔才能去梦乡。没有头盔可去城西盒子商城左侧展台领取。'];
    if(scene!==place)return [place,(place==='2'?'去 ':'去')+scenes[place],({
      treeHouse:'去干巴巴湿地的魔法树屋，请 Panda 神帮忙还原羊皮卷。',
      volcano:'去吐哈拉沙漠的火焰山，找七大大。',1:'到中央车站向烦不怕请教。',
      2:action==='ice'?'进 BOX 乐园，找融化的冰淇淋。':'去 BOX 乐园，问问 BOBO 兄弟。',
      5:'去妞妞小庄找克拉妈妈。',10:'戴好头盔去梦乡，找呼噜大侠代放最后一盏灯。'
    })[place]];
  }
  const pictures={
    panda:'../../map/npc/panda.png',left:'../../map/npc/boboleft.png',right:'../../map/npc/boboright.png',
    master:'../../map/npc/fanbupa.svg',friend:'../../world-atlas/assets/characters/zuozuo.png',
    mother:'../../map/npc/kela.png',seven:'../../map/npc/collection/qiDada-210.png',
    hulu:'../../map/npc/hulu.svg',lamp:'lamp.svg'
  };
  const actors={restore:'panda',master:'master',ask:'friend',return:'friend',tree:'mother',
    heat:'seven',crater:'seven',space:'hulu',peak:'lamp',start:'lamp',continue:'lamp',smile:'lamp',end:'lamp'};
  const objects={scroll:'羊皮卷',lamp:'笑脸灯',cotton:'任务棉花',ice:'冰淇淋'};
  const spots=[[26,35],[68,48],[46,67],[71,29],[26,64],[50,40],[76,66],[34,48],[52,28]];
  function stock(n){
    if(n<11)return '羊皮卷 '+Math.max(0,n-1)+' / 9';
    if(n<17)return '笑脸灯 '+Math.max(0,n-12)+' / 5';
    const task=n===23?' · 已取任务棉花':n>=25&&n<=28?' · 冰淇淋 '+(n-25)+' / 3':'';
    return '已安放 '+lit(n)+' / 5'+task;
  }
  let review=null,found=null;
  function draw({$,source,scene,list,nav,note,button,el,go,send,refresh,redisplay}){
    const {story:s,profile:p}=source;
    if(review!==null&&review>=s.step)review=null;
    const reading=review!==null,n=review??s.step,done=n===end;
    const [action,place,title,line,cue,label]=stages[n];
    const held=blocked(p),trip=!reading&&!held&&route(s,p);
    const needed=!reading&&!held&&!trip&&!!objects[action]&&found!==s;
    const shown=n+Number(reading);
    const select=i=>{review=i<s.step?i:null;found=null;redisplay();};
    const image=(box,key,cls)=>{
      const img=el('img',null,cls);img.src=pictures[key];img.alt='';box.append(img);
    };
    $('counts').textContent=s.done?'两章已读完':'已记录 '+s.step+' / '+end;
    const chaptersBar=el('nav',null,'stops');
    chaptersBar.setAttribute('aria-label','点击已读书签回顾，再点继续故事返回');
    for(const [i,[index,name]] of tabs.entries()){
      const active=index<=n&&(tabs[i+1]?.[0]??Infinity)>n;
      const tab=button(chaptersBar,name,()=>select(index),active?'here':index<s.step?'read':'',index>s.step);
      if(index<s.step)tab.setAttribute('aria-label','回顾'+name);
      if(active)tab.setAttribute('aria-current','step');
    }
    const spread=el('div',null,'spread'),stage=el('figure',null,'stage '+action),words=el('article',null,'words');
    list.append(chaptersBar,spread);spread.append(stage,words);
    const backdrop=place||(n===0?'dinosaur':n===17?'1':'10');
    const map=el('img',null,'map');map.src='/map/'+backdrop+'.jpg';map.alt='';stage.append(map);
    const caption=el('figcaption',scenes[backdrop]);stage.append(caption);
    if(action==='bobo'){image(stage,'left','actor left');image(stage,'right','actor right');}
    if(actors[action])image(stage,actors[action],'actor '+actors[action]);
    if(action==='lamp'){
      const lights=el('div',null,'lights');stage.append(lights);
      for(let i=0;i<5;i++){
        const current=n-12===i;
        const lamp=current&&needed?button(lights,'',()=>{found=s;redisplay();},'target'):el('span');
        if(current&&needed)lamp.setAttribute('aria-label','点亮第 '+(i+1)+' 盏灯');
        else{lamp.className=i<shown-12||current&&found===s?'bright':'dim';lights.append(lamp);}
        image(lamp,'lamp','light');lamp.append(el('b',String(i+1)));
      }
    }else if(objects[action]){
      const pick=needed?button(stage,'',()=>{found=s;redisplay();},'target pickup'):el('div',null,'sample pickup');
      if(needed)pick.setAttribute('aria-label','找到'+objects[action]);
      else stage.append(pick);
      const [left,top]=action==='scroll'?spots[n-1]:action==='ice'?[[25,47],[70,33],[59,63]][n-25]:[58,49];
      pick.style.left=left+'%';pick.style.top=top+'%';
      pick.append(el('i',null,'piece '+action));
    }
    const strip=el('div',null,'strip');
    for(let i=0;i<5;i++)image(strip,'lamp',i<lit(shown)?'placed':i<Math.min(5,shown-12)?'bright':'dim');
    strip.append(el('b',stock(shown)));stage.append(strip);
    words.append(el('b',(reading?'回顾 · ':'')+(n<17?'第一章 · ':'第二章 · ')+chapters[Number(n>=17)],'chapter'),el('h2',title));
    function explain(main,sub){words.append(el('p',main),el('p',sub,'cue'));}
    if(n===21&&s.hit)words.append(el('b',s.hit.server+' 号站台 · '+Number(s.hit.scene.slice(3))+' 号洞已命中','proof'));
    if(reading){
      explain(line,cue);
      note('第 '+(n+1)+' 页 · 在 '+s.history[n].server+' 号站台记录。回顾不会重新收取或安放。');
      if(n>0)button(nav,'上一幕',()=>select(n-1));
      if(n+1<s.step)button(nav,'下一幕',()=>select(n+1));
      button(nav,s.done?'回到结局':'继续故事',()=>select(s.step),'accept');
    }else if(done){
      explain(line,cue);note('五盏笑脸灯都亮着。上方书签可以回顾任一段。');
      button(nav,'从头回顾',()=>select(0),'accept');
    }else if(held){
      explain('此处只能翻看已记录的故事。','回到公共场景后再打开剧情任务书，就能接着读。');
      note(scene==='dada'?'等船靠岸再继续。':scene==='divingroom'?'请从潜水客栈舱门退房。':'请先结束拜访或离开团队房间。');
    }else if(trip){
      const [destination,where,directions]=trip;
      const trail=action==='return'&&!s.hit?'本人在编号洞造成伤害才算。野外或堂洞不计。':
        perVisit(n)?'本机按实际进场记录，断线后请重新进场。':'到达后，在手记里与这里的朋友见面。';
      explain(directions,trail);
      note('途中可从公民任务书 → 剧情任务 → 封印恶魔蛋，重新翻到这一页。');
      button(nav,where,()=>destination?go(destination,'demon-seal',true):go(),'accept');
    }else if(needed){
      explain(line,cue);
      note(action==='lamp'?'点亮左边带金框的灯，再按下方按钮收好它。':'请先点左图中的'+objects[action]+'，再确认收下。');
    }else{
      explain(found===s?'找到'+objects[action]+'了！确认后会记在手册里。':line,cue);
      note(action==='return'?'这一回的命中已记录，交灯不消耗弹药。':'确认后记录这一步。离开时保留已经确认的进度。');
      const accept=button(nav,label,()=>send({action,step:n,ticket:s.ticket,confirmed:true}),'accept');
      if(found===s)accept.focus();
    }
    if(!reading&&source.replayed)note('原收据已核对，显示最新进度，没有重复记录。');
    if(!reading&&!done)button(nav,'刷新',refresh,'quiet');
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/demon-seal',verify,draw,
    watch:p=>[p.demonSeal?.step,p.visitOwner,p.visitTeamId,p.outfit?.hat,p.inventory?.caps]});
})(window);
