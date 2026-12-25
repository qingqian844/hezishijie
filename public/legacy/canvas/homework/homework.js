(function(root){
 'use strict';
 const copies=['word-copy','math-copy','art-copy'],dishes=['buns','soup','melon'];
 const steps=[
  ['5','invite',['milk']],...Array(3).fill(['nongshe','sort',copies]),
  ['5','track',['hay']],['5','wand',['panda']],['5','decoy',['book']],
  ...Array(3).fill(['nongshe','supper',dishes])
 ];
 const art={
  milk:'../../map/npc/restored/park-snack.svg',spinach:'../summer/spinach.svg',
  mino:'../../UI/spirit-learning/mino-v1.svg',bunny:'../../UI/tower/bunny.svg',
  grandma:'../../map/npc/gourmand.png',panda:'../../map/npc/panda.png',
  buns:'buns.svg',soup:'soup.svg',melon:'melon.svg',hay:'hay.svg',book:'book.svg',wand:'wand.svg'
 };
 function paint({story,n,scene,left,target,stage,tray,nav,narrate,note,card,button,picture,el,choose,redisplay,refresh,travel}){
  const found=id=>story.journal.some(r=>r.choice===id);
  function set(cls){stage.className='stage '+cls;}
  function prop(key,label,fn,disabled=false){
   const b=card(stage,label,fn,'prop '+key,disabled);picture(b,key,'icon');b.append(el('span',label));
  }
  function chase(ms,replay){
   stage.replaceChildren();set('outside chase');
   picture(stage,'hay');picture(stage,'book');
   picture(stage,'bunny','bunny','兔子怪怪');picture(stage,'wand','wand','魔法教鞭');
   stage.style.setProperty('--start',Math.min(0,ms-3500)+'ms');
   narrate('妞妞小庄 · 魔法生效','嗖！追上去啦','兔子怪怪刚想再添一本作业，教鞭就从书里飞了出来。长耳朵一闪，捣蛋鬼逃远啦！',
    replay?'重看这一幕不会改动进度。':'魔法教鞭自动出击，等兔子怪怪跑远……');
   if(replay)button(tray,'回到结局',redisplay,'accept');
   else root.setTimeout(()=>{
    if(!stage.isConnected)return;
    if(scene==='nongshe')return refresh();
    note('兔子怪怪已经跑远，奶泡怎么还不出来？');
    travel('nongshe','去农舍看看');
   },ms);
  }
  function dinner(){
   set('inside dinner');
   picture(stage,'grandma','grandma','食神奶奶');picture(stage,'milk','milk','奶泡');
   stage.append(el('div',null,'table'));
   for(const [i,key] of dishes.entries()){
    const label=['小笼包','鲜菇汤','甜西瓜'][i];
    if(found(key))picture(stage,key,'dish '+key,label);
    else prop(key,'摆'+label,()=>choose(key));
   }
  }
  if(story.done){
   dinner();
   narrate('农舍 · 全篇完','再吃一口就走！','原来食神奶奶做了满桌好吃的。作业写完了，兔子怪怪也跑了，奶泡的嘴巴还忙着呢。',
    '作业手册已收好，十条线索都能在下次打开时保留。');
   button(tray,'重看魔法教鞭',()=>{tray.replaceChildren();chase(3500,true);},'accept');return;
  }
  if(left)return chase(left,false);
  if(target){
   const [title,copy,label]=({
    0:['放假啦，去找谁玩？','暑假就快过完了。菠菜站在妞妞小庄的草垛边，一个劲儿地往农舍方向看。','去妞妞小庄'],
    1:['奶泡去哪儿了？','菠菜和米诺等了好久。听说奶泡整天躲在农舍，连门也不出，快去看看吧。','去农舍找奶泡'],
    2:['桌子还没收好','你已经找到 '+(n-1)+' 份带长耳朵印的作业。回农舍接着找，别碰奶泡的原稿。','回农舍分作业'],
    4:['作业怎么越写越多？','先让奶泡安心写作业。三张多出来的作业上都有长耳朵印，回小庄找找是谁留下的。','回妞妞小庄'],
    5:['小庄里的捣蛋鬼','你在草垛后面发现了兔子怪怪。PANDA 神有办法让奶泡的作业不再变多。','回妞妞小庄'],
    6:['魔法教鞭准备好了','作业本还在小庄，等兔子怪怪再露头，教鞭就能大显身手啦。','回妞妞小庄'],
    8:['好香啊！','桌上已经摆了 '+(n-7)+' 道好吃的，快去把剩下的也端上桌吧。','回农舍摆盘'],
    7:['怎么还不出来？','兔子怪怪已经跑得没影了，可奶泡还是没来。农舍的窗口飘出一阵香味……','去农舍看看']
   })[n===3?2:n===9?8:n];
   const farm=target==='nongshe',where=farm?'农舍':'妞妞小庄';
   set((farm?'inside':'outside')+' visit');
   picture(stage,n===5?'panda':n===6?'wand':n>7?'grandma':farm?'milk':'spinach','guide');
   stage.append(el('strong',where,'pin'));
   narrate('下一站 · '+where,title,copy,'换场景后会自动打开手册，合上后也能从剧情任务接着看。');
   travel(target,label);return;
  }
  if(n===0){
   set('outside friends');
   picture(stage,'spinach');picture(stage,'mino');
   stage.append(el('div','？','missing'));
   narrate('妞妞小庄 · 菠菜','还差一个小伙伴','说好了今天一起玩，我和米诺都到了。唉，有个家伙好久没露面了……','看看草地上的两个小伙伴，选出没来的人。');
   for(const [id,label] of [['spinach','菠菜'],['milk','奶泡'],['mino','米诺']])
    button(tray,label,()=>id==='milk'?choose(id):note(label+'就在草地上，再想想。'));
  }else if(n<=3){
   set('inside desk');
   narrate('农舍 · 奶泡','分出多写的那一份','我明明只领了三份作业！看，语文、算术和画画都多了一份，右上角还有奇怪的印子。',
    '挑出三份带长耳朵印的作业，已找到 '+(n-1)+' / 3。');
   for(const key of ['math-copy','art','word-copy','word','math','art-copy']){
    const subject=key.split('-')[0],fake=copies.includes(key),saved=found(key);
    const [symbol,name]=({word:['字','语文'],math:['7+2','算术'],art:['✿','画画']})[subject];
    const b=card(stage,name+(fake?'兔印':'原稿'),()=>fake?choose(key):note('这份没有长耳朵印，留给奶泡。找找另一份'+name+'作业。'),
     'sheet '+subject+(saved?' saved':''),saved);
    b.append(el('strong',symbol),el('span',name));
    if(fake)b.append(el('i',saved?'✓':'••',saved?'tick':'ears'));
   }
   picture(tray,'milk','reader','奶泡');
   tray.append(el('strong',(n-1)+' / 3 份','score'));
  }else if(n===4){
   set('outside hide');
   narrate('妞妞小庄 · 踪迹','长耳朵藏在哪儿？','草地上落了几张碎纸，风吹过来，有一对耳朵跟着动了一下！','找一找，哪里露出了两只长耳朵？');
   prop('book','翻开书本',()=>note('书本里只有碎纸。听，是不是有干草在响？'));
   picture(stage,'bunny','hiding');
   prop('hay','拨开草垛',()=>choose('hay'));
   prop('melon','看看西瓜',()=>note('这只西瓜又圆又甜，没长耳朵。'));
  }else if(n===5){
   set('outside meeting');picture(stage,'bunny');picture(stage,'panda');picture(stage,'wand');
   narrate('妞妞小庄 · PANDA 神','又是兔子怪怪！','原来多出来的作业都是他的恶作剧。拿好这支魔法教鞭，只要他再出现，教鞭就会自己飞出来。',
    '魔法教鞭只在这个故事里使用。');
   button(tray,'接过魔法教鞭',()=>choose('panda'),'accept');
  }else if(n===6){
   set('outside lure');picture(stage,'hay');picture(stage,'wand');
   prop('book','放下作业本',()=>choose('book'));
   narrate('妞妞小庄 · 引蛇出洞','嘘，别出声','把作业本放在草垛边，藏好魔法教鞭。听，脚步声越来越近了。','点草地上的作业本，看看教鞭的本事。');
  }else{
   dinner();
   narrate('农舍 · 食神奶奶','趁热吃，别凉了','奶泡，作业写完了，快来尝尝奶奶给你准备的好吃的！小盒子也来帮忙摆盘吧。','把三样好吃的摆上桌，已摆好 '+(n-7)+' / 3。');
   tray.append(el('strong',(n-7)+' / 3 盘','score'));
  }
 }
 root.SchoolNotebook({book:'homework',steps,art,paint,trigger:'decoy',wait:3500,
  labels:{milk:'奶泡没有来','word-copy':'分出语文兔印','math-copy':'分出算术兔印','art-copy':'分出画画兔印',
   hay:'草垛后藏着兔子怪怪',panda:'拿到魔法教鞭',book:'放下作业本',buns:'摆小笼包',soup:'摆鲜菇汤',melon:'摆甜西瓜'},
  chapters:[[0,'等伙伴'],[1,'分作业'],[4,'找耳朵'],[5,'魔法教鞭'],[7,'开饭啦']]});
})(window);
