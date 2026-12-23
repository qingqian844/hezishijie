(function(root){
  'use strict';
  const story='horn',stages=['电视购物','看练习','广场试吹'],actions=['advert','practice','quiet'];
  const faces={imp:'../../UI/tower/imp.svg',mino:'../../UI/spirit-learning/mino-v1.svg',spinach:'../summer/spinach.svg'};
  // Each elbow opens onto two edges. Trace the input through the lower pair,
  // then back out to the right. These four turns are local replay rules.
  const shapes=['sw','wn','ne','es'],readings=['左下','左上','右上','右下'];
  const start=[3,1,1,0],turns=start.slice();
  const order=[0,2,3,1],needed=['sw','ne','wn','es'];
  const valid=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  let replay=false;
  function verify({profile:p,summer:v,receipt:r,replayed},b,same){
    const h=v?.books?.horn,stored=p.summerStories?.horn;
    if(!same(v)||!valid(h?.ticket)||!Number.isSafeInteger(h.step)||h.step<0||h.step>3||
      h.step!==(stored?.step??0)||h.marks!==0||(stored?.marks??0)!==0||h.done!==(h.step===3))return false;
    if(!b)return !r;
    return !!r&&v.scene==='square'&&b.story===story&&r.story===story&&typeof replayed==='boolean'&&
      b.action===actions[h.step-1]&&b.answer===r.answer&&b.ticket===r.ticket&&r.after===h.ticket&&
      r.after!==r.ticket&&r.step===h.step&&r.marks===0&&r.changed===true&&r.reward===undefined;
  }
  function draw({$,source,scene,list,nav,go,button,el,note,send,redisplay}){
    const {step,done,ticket}=source.summer.books.horn;
    const here=scene==='square'&&location.hash==='#show';
    const page=el('div',null,'show'),text=el('article'),move={story,action:actions[step],ticket};
    const picture=(src,style)=>{const image=el('img',null,style);image.src=src;image.alt='';return image;};
    function show(label,...images){
      const tv=el('div',null,'tv');
      for(const [src,style] of images)tv.append(picture(src,style));
      tv.append(el('b',label));page.append(tv,text);
    }
    function tell(title,body){text.append(el('h2',title),el('p',body));}
    const reset=()=>{for(let i=0;i<turns.length;i++)turns[i]=start[i];};
    const toSquare=()=>button(nav,scene==='square'?'查看金喇叭':'去盒子广场',()=>go('square',story,true),'accept');
    const leave=()=>button(nav,'返回场景',()=>go(),'quiet');
    $('counts').textContent=done?(replay?'自由练习':'故事完成'):(step+1)+' / 3　'+stages[step];
    list.append(page);
    if(done&&!replay){
      show('广场恢复安静',[faces.spinach,'duo'],[faces.mino,'next']);
      tell('谁也没跟着走','菠菜和米诺好端端地站在原地。大眼小鬼放下喇叭，挠挠头，终于明白电视里的话不能全信。');
      note('迷音喇叭 · 三步完成。可以再玩消声管。');
      button(nav,'再玩消声管',()=>{reset();replay=true;redisplay();},'accept');
    }else if(!here&&!replay){
      show('广场小剧场',[faces.imp],['horn.svg','small']);
      tell(stages[step],['大眼小鬼看了电视购物，买下一件奇怪的东西。他想让小盒子们都跟着他走。这件东西究竟是什么？',
        '菠菜和米诺看见大眼小鬼拿着喇叭，一会儿转身，一会儿挥手。去看看他到底练成什么样了。',
        '大眼小鬼准备在广场试吹。趁他还没动手，和菠菜、米诺一起把消声管接好！'][step]);
      note('从巴拉布城东进入盒子广场，点帐篷下方的金喇叭。');
      if(scene!=='dada'&&scene!=='divingroom')toSquare();
    }else if(step===0){
      show('电视购物 · 正在播出',['horn.svg']);
      tell('大眼小鬼的包裹','广告里说，对准别人喊一声，就能让大家乖乖跟着走。瞧瞧屏幕，大眼小鬼订了哪一件？');
      const ad=el('div',null,'ad');
      for(const [label,answer] of [['望远镜','scope'],['迷音喇叭','horn'],['照相机','camera']])
        button(ad,label,()=>send({...move,answer}));
      text.append(ad);note('选出屏幕上的东西，和菠菜、米诺去看看。');
    }else if(step===1){
      show('试吹练习',[faces.imp],['horn.svg','small']);
      tell('他要去人多的地方！','大眼小鬼举高喇叭，朝空地上练了好几回。米诺看见他正往人群里钻，菠菜拿来四段弯管和一个消声箱。');
      note('赶在试吹之前，把声音引到右边的消声箱。');
      button(nav,'跟他们去接弯管',()=>send(move),'accept');
    }else{
      page.className='show puzzle';
      const board=el('div',null,'board'),input=el('div',null,'origin'),sink=el('div',null,'sink'),pipes=el('div',null,'pipes');
      const indicator=el('b','?'),status=el('strong');
      input.append(picture('horn.svg'),el('span','喇叭'));
      sink.append(indicator,el('span','消声箱'));
      board.append(input,pipes,sink);page.append(board,text);
      tell('让广场静一静','每点一下，弯管就向右转一格。先接左边的喇叭，绕过下排，再接到右边的消声箱。');
      text.append(status);
      const pieces=[],marks=[];
      const finish=button(nav,replay?'完成练习':'请大眼小鬼试吹',()=>{
        if(replay){replay=false;redisplay();}
        else send({...move,answer:turns.map(n=>shapes[n]).join('')});
      },'accept',true);
      function update(){
        let n=0;
        while(n<4&&shapes[turns[order[n]]]===needed[n])n++;
        for(const [i,b] of pieces.entries()){
          const live=order.indexOf(i)<n;
          b.className='pipe '+shapes[turns[i]]+(live?' live':'');
          b.setAttribute('aria-label',positions[i]+'弯管，开口朝'+readings[turns[i]]+(live?'，已接通':''));
          marks[i].textContent=live?'✓':String(i+1);
        }
        finish.disabled=n!==4;
        status.textContent='已接通 '+n+' / 4 段';
        sink.className=n===4?'sink on':'sink';indicator.textContent=n===4?'✓':'?';
        note(n===4?'接通了！声音会沿着四段弯管进到消声箱。':'下一段在'+positions[order[n]]+'。让两个开口分别对准'+['左边和下边','上边和右边','左边和上边','下边和右边'][n]+'。');
      }
      const positions=['左上','右上','左下','右下'];
      for(const i of turns.keys()){
        const piece=button(pipes,'',()=>{turns[i]=(turns[i]+1)%4;update();});
        const mark=el('b');piece.append(picture('bend.svg'),mark);
        pieces.push(piece);marks.push(mark);
      }
      update();
      button(nav,'重置弯管',()=>{reset();update();});
      if(replay)button(nav,'回看故事',()=>{replay=false;redisplay();},'quiet');
    }
    leave();
  }
  root.BoxCounter({path:'/api/summer',verify,draw,watch:p=>p.summerStories?.horn});
})(window);
