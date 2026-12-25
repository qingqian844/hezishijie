// The notice names eight festival films. The pictures, text, guided
// movements and stamp book are local reconstructions for the supplied game.
(function(root){
  'use strict';
  const stories=[
    ['元宵节的来历',["初一","正月","十五","夜晚"],[1,2,3],[
      '一年开头的农历月份又叫元月。翻到哪一月？',
      '元月里的第一个月圆之夜，节日定在哪一天？',
      '“宵”字指一天里的什么时候？',
      '正月又叫元月，夜晚又叫宵。正月十五这晚，是农历新年头一个月圆之夜。'
    ]],
    ['做汤圆',["包入芝麻馅","下锅煮熟","和糯米面","搓成圆球"],[2,0,3,1],[
      '糯米粉和水都备好了，先和一团软软的面。',
      '把面按成小窝，把黑芝麻馅藏进去。',
      '轻轻合拢面皮，手心转呀转，把接缝藏起来。',
      '小圆球排好队，让它们在锅里翻个身。',
      '热腾腾的汤圆出锅啦！这碗用的是把馅包进糯米面皮里的做法。'
    ]],
    ['汤圆的来历',["一家团圆","浮圆子","沉在碗底","宋代"],[3,1,0],[
      '宋人周必大为煮圆子写过诗。把时光拨回他生活的朝代。',
      '看，小小的圆子浮在汤面上。猜猜它当时有个什么名字？',
      '把汤圆端给家人。一起吃汤圆，盼着什么好彩头？',
      '宋人叫它“浮圆子”。一家人围坐吃一碗，圆圆的汤圆寄托着团圆的心愿。'
    ]],
    ['舞龙',["向左绕","举高龙珠","落到右下","向右绕"],[1,0,2,1],[
      '先把龙珠举起来，让龙头看见它。',
      '龙珠领路，龙头追来啦。往左边绕一圈。',
      '从上往下摆，带着龙身游向右下角。',
      '最后抬高龙珠，来个昂首收势！',
      '领珠人引路，龙头追珠，龙身和龙尾要一个接一个跟上。'
    ]],
    ['舞狮',["采青","眨眼","行礼","抖毛"],[1,3,0,2],[
      '小狮子刚睡醒，先眨眨大眼睛。',
      '醒狮要登场了，把身上的毛抖一抖。',
      '瞧见高处的生菜了吗？跳起来采青！',
      '得手了，向观众鞠个躬吧。',
      '广东醒狮有睁眼、抖毛等动作，采青是其中一场重头戏。'
    ]],
    ['教你做桔子灯',["挂提绳","挑个桔子","点亮小灯","掏空果壳"],[1,3,0,2],[
      '从果盘里选个圆鼓鼓的桔子。',
      '取出果肉，留下橙色的小灯罩。',
      '给灯罩两边系上提绳，提起来晃一晃。',
      '里面放一盏会亮的小电灯，让花纹透出光来。',
      '提上自己的桔子灯逛灯会！画面里用的是电灯。'
    ]],
    ['点灯的传说',["挂起红灯","熄掉灯火","听老人说","抬头看天"],[2,0,3],[
      '传说，村子里有人误伤了神鸟，天帝要降下大火。先听听老人的主意。',
      '老人说，把整条街照成红色，天上看去就像已经烧过了。',
      '屋檐下红彤彤的。天上的人看到了吗？',
      '传说里，天兵把满城灯火看成了火光，村子就这样躲过一劫。'
    ]],
    ['放天灯的由来',["画中放飞","写封平安信","送往山那边","写一则灯谜"],[1,0,2],[
      '在平溪的一种传说里，山里的家人惦记着村子。挑一句报平安的口信吧。',
      '“家里都好，放心！”在画里放飞这封会发光的信。',
      '山脊后面亮起了灯。把这份好消息送到那边吧。',
      '平溪有用天灯报平安的说法。今晚我们只在画里把祝福送给远方的家人。'
    ]]
  ];
  const sameList=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every((n,i)=>a[i]===n);
  const token=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
  let topic=-1;
  function verify({book:b,receipt:r,replayed},body,same){
    if(!same(b)||b.scene!=='newYearPlaza'||!Array.isArray(b.tickets)||b.tickets.length!==8||
       !b.tickets.every(token)||new Set(b.tickets).size!==8||
       !Array.isArray(b.lit)||b.lit.length>8||!b.lit.every((n,i,a)=>
         Number.isInteger(n)&&n>=0&&n<8&&(!i||n>a[i-1])))return false;
    if(!body)return !r;
    const i=body.topic;
    return typeof replayed==='boolean'&&body.action==='light'&&topic===i&&b.lit.includes(i)&&
      r?.topic===i&&r.server===b.server&&r.ticket===body.ticket&&b.tickets[i]===body.ticket&&
      sameList(body.selection,stories[i][2])&&sameList(r.selection,body.selection);
  }

  function draw(ui){
    const {list,nav,source:{book,replayed},body,el,note,button,go,send}=ui;
    const {lit,tickets}=book;
    if(topic<0)topic=Math.max(0,stories.findIndex((_,i)=>!lit.includes(i)));
    const index=topic,[name,choices,order,lines]=stories[index],stamped=lit.includes(index);
    const moves=body?[...body.selection]:[];
    let pos=moves.length;
    ui.$('counts').textContent='已亮 '+lit.length+' / 8 盏';
    function open(i){
      topic=i;list.replaceChildren();nav.replaceChildren();draw({...ui,body:null});
    }
    const side=el('nav',null,'stories'),stage=el('section',null,'scene');
    side.setAttribute('aria-label','灯会故事');list.append(side,stage);
    for(const [i,[title]] of stories.entries()){
      const read=lit.includes(i),link=button(side,title,()=>{if(index!==i)open(i);},read?'read':'');
      link.setAttribute('aria-label',title);link.setAttribute('aria-pressed',String(index===i));
      link.setAttribute('aria-description',read?'已点亮，可重看':'还没点亮');
      link.prepend(el('b',i+1));
    }
    const screen=el('canvas'),bar=el('div',null,'curtain'),level=el('b'),caption=el('p',null,'line');
    screen.width=1360;screen.height=480;screen.setAttribute('role','img');
    bar.append(el('h2',name),level);caption.setAttribute('aria-live','polite');
    const controls=el('div',null,'moves');
    stage.append(bar,screen,caption,controls);

    function paint(previous){
      const done=pos===order.length;
      screen.setAttribute('aria-label',name+'，'+lines[pos]);
      level.textContent=done?'故事讲完啦':'第 '+(pos+1)+' / '+order.length+' 幕';
      caption.textContent=lines[pos];
      controls.replaceChildren();
      root.LanternStage(screen,index,pos,previous);
      if(done){
        if(stamped){
          const other=stories.map((_,i)=>(index+i+1)%8).find(i=>!lit.includes(i));
          const next=other??(index+1)%8;
          button(controls,'再看一遍',()=>open(index),'quiet');
          button(controls,'下一段 · '+stories[next][0],()=>open(next),'accept');
          note(lit.length===8?'八盏灯都亮啦！可以挑一段再看，也可以去年货铺猜灯谜。':
            (body?(replayed?'已核对这盏花灯。':'点亮了一盏花灯！'):'这段已经看过了。')+'还有 '+(8-lit.length)+' 盏等你点亮。');
        }else{
          button(controls,'从头再看',()=>open(index),'quiet');
          button(controls,'点亮花灯',()=>{
            note('正在把这盏灯记入手册…');
            send({action:'light',topic:index,ticket:tickets[index],selection:[...moves]});
          },'accept');
          note('点亮花灯就能记住这一段，换故事前别忘了点亮哦。');
        }
      }else{
        note(stamped?'这盏灯已经亮了，重看不会改变年货。':'按画里的提示来，讲完一段就可以点亮一盏灯。');
        for(const [i,label] of choices.entries()){
          button(controls,label,()=>{
            if(i!==order[pos]){
              note('再看看画面下面的提示，试试「'+choices[order[pos]]+'」。',true);return;
            }
            moves.push(i);const from=pos++;paint(from);
          },'move');
        }
      }
      if(previous!==undefined)controls.children[done?1:order[previous]]?.focus();
    }
    button(nav,'回新年特辑',()=>go('festival','spring',true),'quiet');
    button(nav,'上一段',()=>open((index+7)%8),'quiet');
    button(nav,'去元宵年货铺',()=>go('food','spring',true),'shop');
    button(nav,'回广场',()=>go(),'quiet');
    paint();
  }
  root.BoxCounter({path:'/api/lantern-book',verify,draw,changes:()=>false,watch:()=>null,keepWhileSending:true});
})(window);
