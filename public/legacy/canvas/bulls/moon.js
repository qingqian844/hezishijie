(function(root){
  'use strict';
  // 第45期盒报有一封求助信，没有留下寻兔玩法；三张路签是本地推理游戏。
  // 只读答题成绩，不给客户端写入总数的路径，不授予虚拟货币或物品。
  const places={
    '1':'中央车站','2':'BOX乐园','3':'巴拉布城西','4':'巴拉布城东',
    '5':'妞妞小庄',book:'盒子书屋',coffee:'咖啡馆',baozipu:'包子铺',
    beach:'海滩',treeHouse:'魔法树屋','10':'梦乡'
  };
  const stamps=[
    [
      ['白耳朵把第 45 期盒报塞回了报柜，转头问啾啾借了一支笔。','book','treeHouse','2'],
      ['烦不怕看见一团白影跳过了铁轨，还捡到半张车票。','1','beach','4'],
      ['Panda 神在炼金锅旁找到一小撮白毛，炉火还热着呢。','treeHouse','book','10']
    ],[
      ['抱抱兔说，两只长耳朵从通往二楼的台阶后面探了出来。','coffee','baozipu','book'],
      ['包一笼掀开蒸笼，发现少了一只包子，多了两只长耳朵。','baozipu','coffee','5'],
      ['地上有两行小爪印，一行走向 DIY 创意工厂，一行又绕回了盒子商城。','3','4','2']
    ],[
      ['最后一点月饼屑落在了坏芝麻脚边。书屋、邮局和银行都在这条街上。','4','3','book'],
      ['坏芝麻提着一篮月饼，从议事厅跑到玩乐汇，身后跟着一双小脚印。','4','2','5']
    ]
  ];
  function shuffle(a){
    const copy=[...a];
    for(let i=copy.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [copy[i],copy[j]]=[copy[j],copy[i]];
    }
    return copy;
  }
  function picture(el,url,alt=''){
    const img=el('img','');
    img.alt=alt;img.src=url;img.draggable=false;return img;
  }
  root.BoxMoonTrail=function({main,el,control,go,read,current,target}){
    let data=null,riddle=null,turn=-1,errors=0;
    const title=el('h1','','万题寻兔'),subtitle=el('span','old','第 45 期盒报　·　中秋特刊');
    document.title='万题寻兔';
    main.className='moon';main.setAttribute('aria-label','万题寻兔');
    const head=el('header',''),sky=el('section','sky'),bar=el('section','total'),tail=el('footer','');
    const count=el('strong',''),note=el('span',''),meter=el('progress',''),how=el('p','how');
    const back=control('返回',()=>go(),'back'),reload=control('刷新进度',read),
      board=control('牛盒榜',()=>go('board')),quiz=control('去答题',()=>go('knowledge'),'enter');
    head.append(title,subtitle);
    meter.setAttribute('aria-label','本服答对进度');
    bar.setAttribute('role','status');bar.append(count,note,meter);
    sky.setAttribute('aria-label','寻兔手记');
    tail.append(back,reload,board,quiz);
    main.append(head,bar,sky,tail,how);
    function valid(p){
      return p.goal===10000&&[p.total,p.mine].every(n=>Number.isSafeInteger(n)&&n>=0)&&p.mine<=p.total;
    }
    function reset(message){
      data=null;count.textContent=message;note.textContent='';meter.hidden=true;
      sky.replaceChildren(el('p','reading','一封来自广寒宫的信'));
      how.textContent='只统计本服共享答题。查看进度不会发题。';
    }
    function busy(wait){
      reload.disabled=board.disabled=quiz.disabled=wait;
    }
    function ready(){return data.total>=data.goal;}
    function show(packet){
      data=packet;
      count.textContent='第 '+target.server+' 服合力　'+data.total+' / '+data.goal+' 题';
      note.textContent='我答对 '+data.mine+' 题　·　'+(ready()?'月桥已通！':'还差 '+(data.goal-data.total)+' 题');
      meter.hidden=false;meter.max=data.goal;meter.value=Math.min(data.total,data.goal);
      how.textContent='本地重温 · 共享题答对就算，奖次用完也计入。寻兔不扣币，不额外发奖。';
      if(turn===3)finish();
      else if(turn>=0)clue();
      else letter();
    }
    function art(file,label){
      const scene=el('div','clouds');
      scene.setAttribute('aria-hidden','true');
      scene.append(el('div','orb'),picture(el,'../../life/showroom/'+file+'.svg'),el('span','seal',label));
      return scene;
    }
    function start(){
      if(!data||!current())return;
      turn=0;errors=0;riddle=stamps.map(pool=>shuffle(pool)[0]);clue();
    }
    function letter(){
      turn=-1;riddle=null;
      const paper=el('div','paper'),action=control(ready()?'出发找玉兔':'预演寻兔',start,'start');
      paper.append(el('h2','','嫦娥姐姐的来信'),
        el('p','','小盒子，玉兔下凡偷吃月饼，三天没回广寒宫了。昆塔大师说，大家在知识大富翁合力答对一万题，我就能下凡找它。'),
        el('p','time','旧报相约：2010 年中秋夜 19:30'),
        el('div','invite',ready()?'月桥亮了，沿三张路签把玉兔接回来吧！':'可以先认路，万题达成后再看团圆结局。'),action);
      sky.replaceChildren(paper,art('jade-bunny','广寒宫'));
      action.focus();
    }
    function clue(){
      const [hint,where,...others]=riddle[turn];
      const row=el('div','riddle'),route=el('div','route'),say=el('p','hint','选一张场景图，找找玉兔留下的线索。');
      const previous=el('div','past'),line=el('div','riddle-top');
      line.append(el('strong','',(ready()?'寻兔':'预演')+' · 第 '+(turn+1)+' 站 / 3'),previous);
      previous.textContent=riddle.slice(0,turn).map(r=>places[r[1]]).join('　→　');
      say.setAttribute('role','status');
      for(const id of shuffle([where,...others])){
        const name=places[id];
        const b=control('',()=>{
          if(!data||!current())return;
          if(id!==where){
            errors++;b.disabled=true;say.textContent=name+'没有新脚印。换一张路签试试！';
            Array.from(route.children).find(choice=>!choice.disabled)?.focus();
            return;
          }
          turn++;if(turn===3)finish();else clue();
        },'location');
        b.setAttribute('aria-label',name);
        b.append(picture(el,'../../../map/'+id+'.jpg'),el('span','',name));
        route.append(b);
      }
      const text=el('p','puzzle',hint);text.tabIndex=-1;
      row.append(line,text,route,say);
      sky.replaceChildren(row);text.focus();
    }
    function finish(){
      const paper=el('div','paper'),again=control('再走一次',start);
      const actions=el('div','options');
      actions.append(again,control('去找坏芝麻',()=>go('sesame')),control('中秋投稿',()=>go('story')));
      paper.append(el('h2','',ready()?'月圆了，玉兔回家了！':'预演完成，路签收齐了！'),
        el('p','past',riddle.map(r=>places[r[1]]).join(' → ')),
        el('p','',ready()?'月光照亮城东的小路，玉兔从坏芝麻的篮子后跳出来，跟着嫦娥姐姐回到了广寒宫。它留下的半块月饼，刚好拼成一轮圆月。':'脚印消失在坏芝麻的月饼篮旁。再答对 '+(data.goal-data.total)+' 题，月桥就能接到这里。'),
        el('p','time',errors?'绕了 '+errors+' 次路，还是找到了！':'三站全对，一步也没绕远。'),actions);
      sky.replaceChildren(paper,art(ready()?'bunny':'jade-bunny',ready()?'花好月圆':'路签齐了'));
      again.focus();
    }
    return {valid,show,reset,busy,back};
  };
})(window);
