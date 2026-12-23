(function(root){
  'use strict';
  const story='crater';
  const clues=[
    {scene:'townHall',entry:'mayor',action:'rumble',name:'市长',place:'议事厅',portrait:'../../map/npc/mayor.png',
      guide:'奶泡一大早就往议事厅跑。昨晚地板抖了三下，窗玻璃也哐哐直响，吓得他一宿没睡好。陪他去见市长吧。',
      direction:'从巴拉布城东进入议事厅，找市长问「巨坑之谜」。',
      line:'“我也听见那声巨响了。今天一早，路易88就在城西打听去恐龙岛的船。问问他，也许能找到线索。”',
      ask:'下一站要找谁？',answers:[['淘店长','tao'],['路易88','louis'],['小妞','niuniu']]},
    {scene:'3',entry:'louis',action:'inquire',name:'路易88',place:'巴拉布城西',portrait:'../../map/npc/lu88.png',
      guide:'市长也听到了巨响。他说路易88一早就在打听去恐龙岛的船。先把这条消息记下来，再去城西。',
      direction:'在城西点路易88或他的寄售箱，选择「巨坑之谜」。',
      line:'“昨晚有东西落在恐龙岛的沙滩上，砸出好大一个坑！菠菜已经去看过了。你快去码头接他下船。”',
      ask:'要去哪儿接菠菜？',answers:[['码头','pier'],['盒子书屋','book'],['昆塔山洞','cave']]},
    {scene:'matou',entry:'spinach',action:'witness',name:'菠菜',place:'码头',portrait:'../summer/spinach.svg',
      guide:'路易88说恐龙岛上砸出了一个巨坑。菠菜刚从岛上回来，带着一幅沙滩速写，快去听听他发现了什么。',
      direction:'从巴拉布城东去码头，在草船左下方找菠菜。',
      line:'“我照着海滩画了一张图。我们沿着水边，绕到坑口，再往坑底看。你发现什么了？”',
      ask:'菠菜亲眼见到了哪件事？',answers:[['坑里有蛋','egg'],['路易88藏了东西','hidden'],['坑里是空的','empty']]}
  ];
  const points=[['shore','海边','海水只漫到沙滩边，离巨坑还有一段。'],
    ['sand','坑口','坑口的沙子都翻了起来。这里确实有东西砸下来过。'],
    ['base','坑底','坑底看得清清楚楚，只有一层细沙。落下来的东西呢？']];
  const seen=new Set();
  let focus=-1;
  const valid=t=>typeof t==='string'&&/^[0-9a-f]{32}$/.test(t);
  function verify({profile:p,summer:v,receipt:r,replayed},b,same){
    const h=v?.books?.crater,saved=p.summerStories?.crater;
    if(!same(v)||!valid(h?.ticket)||!Number.isSafeInteger(h.step)||h.step<0||h.step>clues.length||
       h.step!==(saved?.step??0)||h.marks!==0||(saved?.marks??0)!==0||h.done!==(h.step===clues.length))return false;
    if(!b)return !r;
    const clue=clues[h.step-1];
    return !!clue&&!!r&&v.scene===clue.scene&&typeof replayed==='boolean'&&
      b.story===story&&r.story===story&&clue.action===b.action&&b.answer===r.answer&&
      b.ticket===r.ticket&&r.after===h.ticket&&r.after!==r.ticket&&r.step===h.step&&
      r.marks===0&&r.changed===true&&r.reward===undefined;
  }
  function draw({$,source,scene,list,nav,go,button,el,note,send,redisplay}){
    const {step,done,ticket}=source.summer.books.crater;
    const clue=clues[step],here=!done&&clue.scene===scene&&location.hash==='#'+clue.entry;
    const sketch=here&&step===2;
    const picture=el('figure'),text=el('article'),route=el('div',null,'route');
    list.append(picture,text);
    for(const [n,row] of clues.entries()){
      route.append(el('span',(step>n?'✓ ':n+1+' · ')+row.name,n===step?'here':n<step?'done':''));
    }
    text.append(route);
    $('counts').textContent=done?'三份证词齐了':step+' / 3 份证词';
    const heading=(label,title,body)=>{
      picture.append(el('strong',label));
      text.append(el('h2',title),el('p',body));
    };
    const actor=()=>{
      const image=el('img',null,'face');image.src=clue.portrait;image.alt=clue.name;picture.append(image);
    };
    if(done){
      heading('恐龙岛 · 海滩','落下来的东西去哪儿了？','奶泡把三份证词摊在桌上。那声巨响传到了城里，沙滩上也留下了大坑。可是菠菜赶到时，坑里已经空了。');
      text.append(el('p','“会不会是路易88收起来了？”奶泡在这句话旁边画了一个大问号。','ask'));
      note('巨坑之谜 · 调查完成。地瓜正召集隐卫去找浮石小怪，带回砂砾石填坑。');
      if(!['dada','divingroom'].includes(scene)){
        for(const [spot,name] of [['gravelDesert','砂砾荒漠'],['illusionSwamp','迷幻沼泽']])
          button(nav,'去'+name,()=>go(spot,story,true),'accept');
      }
    }else if(!here){
      actor();
      heading('下一站 · '+clue.place,step?('去找'+clue.name):'昨夜的巨响',clue.guide);
      note(clue.direction);
      if(!['dada','divingroom'].includes(scene)){
        button(nav,scene===clue.scene?'找'+clue.name:'去'+clue.place,()=>go(clue.entry,story,true),'accept');
      }
    }else{
      if(!sketch)actor();
      heading(sketch?'菠菜的速写':clue.place,sketch?'找出速写里的三处线索':clue.name+'的口信',
        sketch&&focus>=0?points[focus][2]:clue.line);
      if(sketch){
        points.forEach(([key,name],i)=>{
          const mark=button(picture,seen.has(i)?'✓':String(i+1),()=>{
            seen.add(i);focus=i;redisplay();
            list.querySelector?.('.pin.'+key)?.focus?.({preventScroll:true});
          },'pin '+key+(seen.has(i)?' found':''));
          mark.setAttribute('aria-label','查看'+name);mark.setAttribute('aria-pressed',String(seen.has(i)));
        });
      }
      if(sketch&&seen.size<3){
        text.append(el('p','已经查看 '+seen.size+' / 3 处。','ask'));
        note('点图中的圆标查看海边、坑口和坑底，再判断哪句话是真实的。');
      }else{
        const choices=el('div',null,'choices');
        text.append(el('p',clue.ask,'ask'),choices);
        for(const [name,answer] of clue.answers){
          button(choices,name,()=>send({story,action:clue.action,ticket,answer}));
        }
        note(sketch?'可以返回任意一个圆标再看一次。':'选对后记入手册，随时可以接着调查。');
      }
    }
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/summer',verify,draw,watch:p=>p.summerStories?.crater});
})(window);
