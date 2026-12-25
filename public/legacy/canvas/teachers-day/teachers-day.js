(function(root){
 'use strict';
 const {steps,wait,trigger}={
 steps:[
  ...Array(2).fill(['2','train',['flower','card']]),
  ['volcano','open',['scroll']],
  ['volcano','identify',['rabbit']],
  ...['left','hop','right'].map(move=>['5','dance',[move]]),
  ['raceTrack','signal',['squirrel']],
  ['raceTrack','fetch',['portrait']],
  ...Array(3).fill(['2','present',['frame','bouquet','greeting']])
 ],
 wait:4200,trigger:'fetch'
};
 const art={
  milk:'../../map/npc/restored/park-snack.svg',spinach:'../summer/spinach.svg',
  mino:'../../UI/spirit-learning/mino-v1.svg',rabbit:'../../UI/tower/bunny.svg',
  qi:'../../map/npc/collection/qiDada-210.png',squirrel:'squirrel.svg',flower:'flower.svg',
  card:'card.svg',nut:'nut.svg',scroll:'scroll.svg',frame:'frame.svg',ribbon:'ribbon.svg'
 };
 const locations={'2':'BOX 乐园',volcano:'火焰山','5':'妞妞小庄',raceTrack:'赛车场'};
 const places={'2':'garden',volcano:'lava','5':'green',raceTrack:'race'};
 const gifts=[['bouquet','flower','献花'],['frame','frame','挂画像'],['greeting','card','送贺卡']];
 function paint({story,n,scene,left,target,stage,tray,narrate,note,card,button,picture,el,choose,redisplay,refresh,travel}){
  const has=key=>story.journal.some(row=>row.choice===key);
  function set(cls){stage.className='stage '+cls;stage.replaceChildren();tray.replaceChildren();}
  function token(key,label,run,disabled=false){
   const b=card(stage,label,run,'prop '+key,disabled);
   picture(b,key,'icon');b.append(el('span',label));return b;
  }
  function visit(id){
   const [title,copy,actor]=n<2?['米诺去哪儿了？','听说米诺在 BOX 乐园偷偷训练一只小松鼠。教师节就要到了，她究竟准备了什么礼物？','mino']:
    n<4?['奶泡也准备了礼物','松鼠学会了拿花和贺卡。听说奶泡请七大大帮忙画了一幅画，快去火焰山看看。','milk']:
    n<7?['谁能找回画像？','画卷上竟然是兔子怪怪。菠菜的主意最多，一起去找他帮帮忙！','spinach']:
    n<9?['刚刚学会的小本领','松鼠既然能捧起贺卡，一定也能帮忙拿回画像。兔子怪怪躲在赛车场，快去看看。','squirrel']:
    ['老师的画像回来了！','奶泡总算松了一口气。回到乐园，把画像、鲜花和贺卡摆好，给老师开个班会吧。','frame'];
   set(places[id]+' visit');picture(stage,actor,'guide');
   stage.append(el('strong',locations[id],'pin'));
   narrate('下一站 · '+locations[id],title,copy,'换场景后自动接续，随时可从剧情任务再打开。');
   travel(id,n>=9?'回乐园开班会':'去'+locations[id]);
  }
  function run(ms,replay){
   set('race rescue');
   picture(stage,'rabbit','rabbit','兔子怪怪');picture(stage,'squirrel','runner','小松鼠');
   picture(stage,'frame','picture','松鼠取回画像');
   stage.style.setProperty('--start',Math.min(0,ms-wait)+'ms');
   narrate('赛车场 · 松鼠出动','走，拿回来！','小松鼠蹿过跑道，抱起画像，一溜烟地跑了回来。看，画上的老师正抱着书冲我们笑呢。',
    replay?'回放不会改变手册里的记录。':'小松鼠正在取画，等它跑回来。');
   if(replay)button(tray,'回到结局',redisplay,'accept');
   else root.setTimeout(()=>{
    if(!stage.isConnected)return;
    if(scene==='2')return refresh();
    note('取画成功，带上礼物回乐园开班会吧！');
    travel('2','回乐园开班会');
   },ms);
  }
  function present(){
   set('party'+(story.done?' happy':''));
   stage.append(el('div','老师，节日快乐！','board'));
   for(const [id,key,label] of gifts){
    if(has(id))picture(stage,key,'gift '+key,label);
    else token(key,label,()=>choose(id));
   }
   if(story.done){
    picture(stage,'ribbon','bow');
    for(const key of ['mino','spinach','milk','squirrel'])picture(stage,key,'guest '+key);
    narrate('BOX 乐园 · 班会','老师，节日快乐！','米诺的小松鼠捧来了花和贺卡，奶泡送上了画像。菠菜的街舞一亮相，大家都笑开了花。',
     '十二条线索已记下，回看时可以再看松鼠取画。');
    button(tray,'重看松鼠取画',()=>run(wait,true),'accept');
   }else{
    narrate('BOX 乐园 · 布置班会','把心意送给老师','先送哪一样好呢？老师的画像放在中间，旁边正好摆上米诺的花和贺卡。','摆好三份礼物，已完成 '+(n-9)+' / 3。');
    tray.append(el('strong',(n-9)+' / 3 份','score'));
   }
  }
  if(story.done)return present();
  if(left)return run(left,false);
  if(target)return visit(target);
  if(n<2){
   set('garden train');
   picture(stage,'mino','mino','米诺');
   const hands=card(stage,'交给小松鼠',give,'hands');
   picture(hands,'squirrel','pupil');
   hands.append(el('span','小松鼠'));
   const choices=[['card','贺卡'],['nut','松果'],['flower','鲜花']],buttons=[];
   let pick='';
   function give(){
    if(!pick)return note('先挑一件礼物，再交给小松鼠。');
    if(pick==='nut')return note('松果是小松鼠的零食。选一件给老师的礼物吧。');
    choose(pick);
   }
   narrate('BOX 乐园 · 米诺','小松鼠，接好！','一手捧花，一手拿贺卡，这就是我想送给老师的惊喜。来帮我的小松鼠练一练吧。','先选一件礼物，再点小松鼠。已学会 '+n+' / 2。');
   for(const [key,label] of choices){
    if(has(key)){picture(stage,key,'held '+key,'学会拿'+label);continue;}
    const b=token(key,label,()=>{
     pick=key;
     for(const other of buttons)other.setAttribute('aria-pressed',String(other===b));
     note('选好了'+label+'，点小松鼠让它接住。');hands.focus();
    });
    b.setAttribute('aria-pressed','false');buttons.push(b);
   }
  }else if(n===2){
   set('lava open');
   picture(stage,'qi','qi','七大大');picture(stage,'milk','milk','奶泡');
   token('scroll','展开画卷',()=>choose('scroll'));
   narrate('火焰山 · 七大大','送给语文老师的画','我给奶泡帮了个小忙。画里是我们最喜欢的语文老师，戴着圆眼镜，手里还拿着一本书。','解开红绳，看看画上的人。');
  }else if(n===3){
   set('lava reveal');
   picture(stage,'milk','milk','奶泡');
   const easel=el('div',null,'easel');stage.append(easel);picture(easel,'rabbit','model','一对兔耳朵');
   narrate('火焰山 · 奶泡','哎，我的画呢？','画里的圆眼镜和课本都不见了，怎么只剩下一对长耳朵？这画肯定让谁换过了！','认认画中的家伙。');
   button(tray,'语文老师',()=>note('再看看耳朵。语文老师的画像里还有一本书。'));
   button(tray,'兔子怪怪',()=>choose('rabbit'));
  }else if(n<7){
   const moves=[['left','向左','←'],['hop','跳起','↑'],['right','向右','→']];
   set('green dance step'+(n-4));
   picture(stage,'spinach','dance-kid','菠菜');picture(stage,'milk','audience','奶泡');
   const row=el('div',null,'counts');stage.append(row);
   narrate('妞妞小庄 · 菠菜','我的街舞怎么样？','向左、跳起、向右！奶泡，你怎么说我跳得像肚皮舞？跟我来一遍，顺便想想怎么把画拿回来。','按顺序和菠菜跳舞，下一步是「'+moves[n-4][1]+'」。');
   for(const [i,[id,label,arrow]] of moves.entries()){
    const passed=i<n-4;
    row.append(el('b',passed?'✓':arrow,passed?'past':i===n-4?'beat':''));
    button(tray,label,()=>i===n-4?choose(id):note('还没到这一步，先'+moves[n-4][1]+'。'),'',passed);
   }
  }else if(n===7){
   set('race call');picture(stage,'rabbit','rabbit','兔子怪怪');
   narrate('赛车场 · 奶泡','兔子怪怪在那边！','画像就在跑道对面，找谁帮忙呢？还记得米诺在乐园里训练过谁吗？','选一个能帮忙捧回画像的小伙伴。');
   token('spinach','菠菜',()=>note('菠菜还在练舞。找找会捧花和贺卡的小家伙。'));
   token('squirrel','小松鼠',()=>choose('squirrel'));
   token('mino','米诺',()=>note('米诺的好帮手已经来了，就在她旁边。'));
  }else if(n===8){
   set('race pick');picture(stage,'squirrel','spotter','小松鼠');
   narrate('赛车场 · 指路','拿哪一幅？','小松鼠竖起耳朵，等着你给它指路。找一找，哪个才是奶泡和七大大准备的礼物？','七大大说，老师戴着圆眼镜，手里还有一本书。');
   token('rabbit','兔子画像',()=>note('这幅画被调过包了，找抱着书的老师。'));
   token('card','爱心贺卡',()=>note('这是米诺的贺卡。找找有圆眼镜的那幅画。'));
   token('frame','老师画像',()=>choose('portrait'));
  }else present();
 }
 root.SchoolNotebook({book:'teachers-day',steps,art,paint,trigger,wait,
  chapters:[[0,'练松鼠'],[2,'换画记'],[4,'学街舞'],[7,'取画像'],[9,'开班会']],
  labels:{flower:'练习捧花',card:'练习拿贺卡',scroll:'展开画卷',rabbit:'认出兔子怪怪',left:'街舞向左',hop:'街舞跳起',
   right:'街舞向右',squirrel:'请松鼠帮忙',portrait:'取回老师画像',frame:'挂起画像',bouquet:'献上鲜花',greeting:'送上贺卡'}});
})(window);
