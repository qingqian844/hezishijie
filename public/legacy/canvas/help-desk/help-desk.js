(function(root){
 'use strict';
 const {steps,wait,trigger}={
 steps:[
  ['6','meet',['teacher','miss']],['6','meet',['teacher','miss']],
  ['square','find',['doudou']],
  ['townHall','type',['lost']],
  ['townHall','subject',['hat']],
  ['townHall','detail',['square']],
  ['townHall','submit',['attach','plain']],
  ['townHall','reply',['open']],
  ['square','return',['match']],
  ['1','check',['question']],
  ['4','advice',['number','picture']],['4','advice',['number','picture']]
 ],
 wait:5200,trigger:'submit'
};
 const art={teacher:'teacher.svg',miss:'miss.svg',doudou:'doudou.svg',smile:'happy.svg',hat:'hat.svg',letter:'letter.svg',
  master:'../../map/npc/fanbupa.svg',spinach:'../summer/spinach.svg',rabbit:'../../UI/tower/bunny.svg'};
 const labels={teacher:'请教知道先生',miss:'请教问号小姐',doudou:'听豆豆说经过',lost:'选择物品丢失',hat:'写下红帽摘要',
  square:'说明时间和地点',attach:'附练习图提交',plain:'直接提交问题',open:'查看已解决回复',match:'还给豆豆红帽',
  question:'向烦不怕打听',number:'记下线索编号',picture:'保留对话画面'};
 const places={'6':['吐哈拉沙漠','sand'],square:['盒子广场','square'],townHall:['议事厅','hall'],'1':['中央车站','station'],'4':['巴拉布城东','east']};
 function paint({story,n,left,target,stage,tray,narrate,card,picture,el,choose,note,refresh,travel,button}){
  const has=id=>story.journal.some(r=>r.choice===id);
  const show=(id,extra='')=>{stage.className='stage '+places[id][1]+' '+extra;};
  const tag=text=>stage.append(el('b',text,'pin'));
  function prop(key,title,id=key){
   const b=card(stage,title,()=>choose(id),'prop '+key,has(id));
   picture(b,key,'icon');b.append(el('span',(has(id)?'✓ ':'')+title));
  }
  function pick(name,id){button(tray,name,()=>choose(id),'accept');}
  function other(name,line){button(tray,name,()=>note(line),'quiet');}
  if(target){
   const [title,copy,actor]=n<2?['两位好帮手','听说有小盒子找不着自己的东西了！知道先生和问号小姐正在沙漠等你，去问问他们吧。','miss']:
    n===2?['谁在哭呀？','广场传来一阵哭声。有个小盒子低着头坐在那儿，过去听听她怎么说。','doudou']:
    n<8?['到帮助通道去','知道先生带豆豆去议事厅。帮她把事情写清楚，再到已解决问题里读回信。','letter']:
    n===8?['帽子找回来了','“豆豆，你找的红帽子已经送到盒子广场，请核对帽檐的记号。”快把这封回信带给豆豆吧。','hat']:
    n===9?['还有谁丢了东西？','豆豆终于笑了。去车站问问烦不怕站长，看他有没有别的线索。','master']:
    ['和菠菜商量','站长有点怀疑兔子怪怪，先别着急下结论。请菠菜一起想想，怎样让工作人员看清事情的经过？','spinach'];
   show(target,'visit');picture(stage,actor,'guide');tag(places[target][0]);
   narrate('下一站 · '+places[target][0],title,copy,'到达后自动接着看。合上手册也会保留已完成的步骤。');
   travel(target,'去'+places[target][0]);return;
  }
  if(n<2){
   show('6');prop('teacher','知道先生');prop('miss','问号小姐');
   narrate('帮助中心 · 出发',n?'再听另一位说说':'沙漠里的两个问号',
    has('teacher')?'知道先生说，碰到难题可以到城东议事厅的帮助通道提问。问号小姐好像听见了什么……':
    has('miss')?'问号小姐说，盒子广场有个小盒子在哭。知道先生，你知道在哪儿能找到帮手吗？':
    '听说有小盒子的盒号被盗了。向两位好帮手打听打听，一个知道去哪儿提问，一个知道谁需要帮助。',
    '点两位好帮手听线索，先找谁都可以。');return;
  }
  if(n===2){
   show('square');picture(stage,'doudou','friend');picture(stage,'hat','keepsake');tag('豆豆的画');
   narrate('盒子广场 · 豆豆','我的红帽子呢？','“今天早上，我在盒子广场打开背包，红帽子不见了。帽檐上有一颗黄星星，是我最喜欢的那顶！”','按豆豆亲眼看到的事提问。红帽子是本机为故事补写的物品。');
   pick('陪豆豆去提问','doudou');return;
  }
  if(n<8){
   show('townHall','desk');const paper=el('section',null,'paper');
   picture(stage,'letter','badge');stage.append(paper);
   const pending=left>0,posted=n===7;
   paper.append(el('strong',posted?(pending?'待解决问题':'已解决问题'):'帮助通道 · 在线提问'));
   for(const [step,label,value] of [[4,'类型','物品丢失'],[5,'摘要','星星红帽不见了'],[6,'描述','今早在盒子广场，打开背包没找到红帽。']]){
    const line=el('div',null,step===n+1?'active':'field');line.append(el('b',label),el('span',n>=step?value:step===n+1?'从右侧选择':'……'));paper.append(line);
   }
   if(n===3){
    narrate('在线提问 · 1 / 4','选一个问题类型','知道先生说，先分清是哪一类问题。豆豆进得了广场，打开背包却找不到自己的帽子。','这里是本机练习，只使用故事卡片。');
    other('进不了游戏','豆豆能打开背包，再想想她少了什么。');pick('物品丢失','lost');
   }else if(n===4){
    narrate('在线提问 · 2 / 4','一句话说清问题','让看到摘要的人一眼就知道，豆豆要找回什么。','点一句话填进摘要栏。');
    pick('星星红帽不见了','hat');other('请快帮忙','还不知道豆豆要找什么。选一句带上物品名称的话。');
   }else if(n===5){
    narrate('在线提问 · 3 / 4','把经过讲详细','选豆豆刚才说过的那句话。把时间、地点和她看到的事情写进去。','分清亲眼看到的事情和猜测。');
    other('肯定是兔子拿的','她没看到谁拿走帽子，只知道什么时候发现它不见了。');pick('早上在广场发现','square');
   }else if(n===6){
    picture(paper,'hat','stamp');
    narrate('在线提问 · 4 / 4','要附上练习图吗？','豆豆画了顶带黄星星的红帽子。可以附上她的画，也可以直接提交。','只保存本机故事进度，不上传文件，也不会向外发送问题。');
    pick('附图提交','attach');pick('直接提交','plain');
   }else{
    if(has('attach'))picture(paper,'hat','stamp');
    if(pending){
     narrate('本机演示','等一封回信','信已经放进待解决问题。知道先生说，有了答复，这封信就会挪到已解决问题里。','原攻略写明需等一至三个工作日，本机演示约五秒。');
     tray.append(el('b','待解决问题','pending'));
     root.setTimeout(()=>{if(stage.isConnected)refresh();},left+40);
    }else{
     narrate('本机演示','豆豆，来信了！','问题已移到已解决问题。点开回信，读读里面说了什么。','本机模拟回复，不会更改真实背包。');
     pick('查看答复','open');
    }
   }
   return;
  }
  if(n===8){
   show('square');picture(stage,'doudou','friend');picture(stage,'hat','keepsake');tag('回信 · 已找回');
   narrate('已解决问题 · 回复','这是你的帽子吗？','“红帽子已经找回，请确认帽檐的记号。”豆豆的画上画的是什么？','按豆豆之前的描述核对。');
   other('蓝月亮','再看看豆豆的画，注意帽檐的黄色记号。');pick('黄星星','match');return;
  }
  if(n===9){
   show('1');picture(stage,'master','friend');picture(stage,'rabbit','suspect');tag('站长的线索');
   narrate('中央车站 · 烦不怕','一起去找菠菜吧','“好几个小盒子都来问过我。会是兔子怪怪吗？光凭猜测还不够，问问菠菜怎么办。”','豆豆拿回了红帽子，下一站去巴拉布城东。');
   pick('记下站长的线索','question');return;
  }
  if(n<12){
   show('4');picture(stage,'spinach','friend');picture(stage,'letter','keepsake');tag('菠菜的小提醒');
   narrate('巴拉布城东 · 菠菜','留好这两条线索',n===10?'“把遇到的盒号和当时的对话画面交给帮助中心的工作人员。先把两张线索卡找齐吧。”':
    has('number')?'盒号线索已经放好，还要保留能说明经过的那张卡。':'对话画面已经放好，还要留下一张能区分小盒子的卡。','只点故事里的卡片，不需要提供真实资料。');
   if(!has('number'))pick('盒号线索卡','number');
   if(!has('picture'))pick('对话画面卡','picture');
   return;
  }
  show('square','end');picture(stage,'smile','friend');picture(stage,'hat','returned');tag('豆豆的帽子');
  narrate('故事完成','谢谢你陪我！','豆豆扶了扶帽檐，黄星星又亮了起来。“下次遇到麻烦，我也知道去哪里问了！”','这段故事不扣物品、不发奖励，也不会送出真实求助。');
 }
 root.SchoolNotebook({book:'help-desk',steps,wait,trigger,art,paint,labels,
  chapters:[[0,'沙漠'],[2,'豆豆'],[3,'提问'],[7,'回信'],[9,'追查']]});
})(window);
