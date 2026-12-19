(function(root){
  'use strict';
  const host=root.parent,start=host!==root&&host.BoxAPI?.getProfile?.();
  const target=start&&{account:start.account,server:start.server,scene:start.scene};
  const book=['lens','chimes','letter','gate'];
  const chapter=location.hash.slice(1),index=book.indexOf(chapter);
  const names=['寻星镜','鸟语铃','爷爷的信','星光之门'];
  const seals=['星','音','信'];
  const places=['左上 · 寻星镜','右上 · 鸟语铃','右下 · 爷爷的信'];
  const notes=[
    '探险队里，有个伙伴能看见别人看不见的东西。望远镜里藏着三颗双环星，你也来找找看。',
    '会听懂动物说话的伙伴听见了鸟儿的暗号。点一下「听一遍」，记下四只铃铛的先后顺序。',
    '豆翘翘为寻找爷爷发起了这次旅程。这里有一封写给他的信，能帮忙送到吗？',
    '三枚星印能唤醒沉睡的门。按你自己的探险顺序，把星印放回书脊。'
  ];
  const get=id=>document.getElementById(id);
  const title=get('title'),story=get('stock'),counts=get('counts'),tabs=get('toolbar');
  const list=get('list'),hint=get('hint'),nav=get('nav');
  const same=p=>target&&target.scene==='lightyear'&&p?.scene===target.scene&&p.account===target.account&&p.server===target.server;
  const current=()=>!stopped&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===target.scene;
  const shapes=['☀','☾','★'],labels=['太阳','月亮','星星'],tones=['叽','咕','啾','啼'];
  let page=null,answer=[],stopped=false,controller=null,timer=null,audio=null;
  const el=(tag,cls='',text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
  function button(text,handler,cls='',label='',disabled=false){
    const b=el('button',cls,text);b.type='button';b.disabled=disabled;
    if(label)b.setAttribute('aria-label',label);
    b.onclick=()=>{
      if(stopped||b.disabled||!b.isConnected||controller)return;
      if(!current())return leave();
      handler();
    };
    return b;
  }
  function close(){
    if(stopped)return;
    stopped=true;controller?.abort();controller=null;
    silence();audio?.close?.()?.catch(()=>{});audio=null;
    for(const [type,fn] of listeners)host.removeEventListener(type,fn);
    root.removeEventListener('pagehide',close);root.removeEventListener('keydown',key);
    page=null;answer=[];list.replaceChildren();tabs.replaceChildren();nav.replaceChildren();
    hint.textContent=counts.textContent=story.textContent='';
  }
  function leave(){
    if(stopped)return;
    close();
    if(host!==root)host.postMessage({type:'box-world-close-game'},location.origin);
  }
  function key(e){
    if(e.key==='Escape'){e.preventDefault();leave();}
  }
  function changed(){if(!current())leave();}
  const listeners=[['box:profile',changed],['box:scenechanged',leave],['box:logout',leave]];
  function valid(data,solving){
    const row=(v,n,m)=>Array.isArray(v)&&v.length===n&&v.every(x=>Number.isSafeInteger(x)&&x>=0&&x<m);
    const j=data?.journal;
    return same(data)&&typeof data.ticket==='string'&&/^[a-f0-9]{32}$/.test(data.ticket)&&
      row(data.lens,16,6)&&data.lens.filter(v=>v===5).length===3&&row(data.chimes,5,4)&&
      typeof data.letter==='string'&&/^[SLG.#]{25}$/.test(data.letter)&&
      [...'SLG'].every(c=>data.letter.split(c).length===2)&&
      Array.isArray(j)&&j.length<=4&&new Set(j).size===j.length&&
      j.every((v,i)=>book.includes(v)&&(v==='gate')===(i===3))&&
      (!solving||data.ticket===page.ticket&&typeof data.correct==='boolean'&&(!data.correct||j.includes(chapter)));
  }
  async function fetchPage(solve=false){
    if(controller||!current())return;
    silence();
    const ctrl=controller=new AbortController(),options={adoptProfile:false,signal:ctrl.signal};
    if(solve)Object.assign(options,{method:'POST',body:{ticket:page.ticket,chapter,answer:[...answer]}});
    hint.textContent=solve?'正在核对星页…':'正在翻开你的星页…';
    nav.replaceChildren();list.replaceChildren();
    try{
      const data=await root.BoxAPI.request(solve?'/api/lightyear/solve':'/api/lightyear',options);
      if(controller!==ctrl)return;
      if(!current())return leave();
      if(!valid(data,solve))throw Error('星页没有对上，请再翻一次。');
      page=data;answer=[];
      host.BoxLightyear?.update(data,root);
      mark();
      if(solve&&!data.correct)play('没有对上，再试一次吧。');
      else if(page.journal.includes(chapter)||index===3&&page.journal.length<3)finish();
      else play();
    }catch(e){
      if(controller!==ctrl)return;
      if(!current())return leave();
      page=null;answer=[];tabs.replaceChildren();list.replaceChildren();
      counts.textContent='星印册';story.textContent='星页记在你的盒号下，重新翻开就能查看进度。';
      hint.textContent=e.message||'没有收到星页。';
      nav.replaceChildren(button('重新翻开',()=>fetchPage()),button('返回场景',leave));
    }finally{if(controller===ctrl)controller=null;}
  }
  function mark(){
    const order=page.journal.slice(0,3);
    title.textContent=names[index];
    counts.textContent='星印册　'+order.length+' / 3';
    story.textContent=notes[index];
    tabs.replaceChildren();
    for(const [i,k] of [...order,...book.slice(0,3).filter(x=>!order.includes(x))].entries()){
      const found=order.includes(k),pos=book.indexOf(k),item=el('li',found?'ink':'blank');
      item.append(el('b','seal',found?seals[pos]:'？'),el('span','',found?'第'+(i+1)+'枚 · '+names[pos]:places[pos]));
      tabs.append(item);
    }
  }
  function finish(){
    const ending=page.journal.includes('gate'),guide=index===3&&page.journal.length<3;
    const next=book.findIndex(v=>!page.journal.includes(v));
    list.replaceChildren();nav.replaceChildren();
    const card=el('section','keepsake');
    if(guide){
      hint.textContent='星光之门还在等你收齐三枚星印。';
      story.textContent='在摊开的绘本上找到三处线索。哪一枚先拿到，由你来决定。找齐后再回到中间的星门。';
      card.append(el('div','rosette','✧'),el('h3','','探险从这里开始'),el('p','','下一站可以去'+places[next]+'。'));
    }else if(index===3){
      hint.textContent='星门已点亮，纪念页已收进你的星印册。城东银行还有一张魅影卡！';
      story.textContent='书页上的三枚印记依次发亮，一条灿烂的星河从书脊延伸到你脚下。';
      card.append(el('div','rosette','✦'),el('h3','','星河旅人'),el('p','','致一路同行的你：\n星光要走很久，才能落到一封信里。\n谢谢你替我，把信送到孩子手上。\n—— 爷爷'));
    }else{
      hint.textContent='已收好「'+seals[index]+'」字星印。';
      const trail=ending?'星门已点亮，去中间重读纪念页吧。':next===3?'三印齐了！去中间的星光之门吧。':'试试下一处：'+places[next]+'。';
      card.append(el('div','rosette',seals[index]),el('h3','',names[index]+' · 星印'),el('p','',trail));
    }
    list.append(card);
    if(index===3&&ending)nav.append(button('查看魅影卡',()=>host.postMessage({type:'box-world:journey-go',rule:'phantom',destination:'kiosk',target},location.origin)));
    if(!guide)nav.append(button('再玩一次',()=>play(),'quiet'));
    nav.append(button('返回场景',leave));
  }
  function silence(){if(timer!==null)root.clearTimeout(timer);timer=null;}
  function sound(i){
    // A user gesture wakes audio. A blocked or muted device still gets
    // the same numbered, captioned sequence and can replay it at will.
    try{
      const Audio=root.AudioContext||root.webkitAudioContext;
      if(!Audio||root.BoxAudio?.muted||host.BoxAudio?.muted)return;
      audio??=new Audio();
      if(audio.state==='suspended')audio.resume()?.catch(()=>{});
      const tone=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime;
      tone.frequency.value=[392,494,587,784][i];gain.gain.setValueAtTime(.001,now);
      gain.gain.exponentialRampToValueAtTime(.09,now+.02);gain.gain.exponentialRampToValueAtTime(.001,now+.43);
      tone.connect(gain);gain.connect(audio.destination);tone.start(now);tone.stop(now+.45);
    }catch{}
  }
  function listen(){
    silence();answer=[];nav.replaceChildren();
    let n=0;
    function beat(){
      timer=null;
      if(!current())return leave();
      if(n===5)return play('按刚才的顺序点五下铃铛。');
      const i=page.chimes[n++];sound(i);
      hint.textContent='第 '+n+' 声：'+(i+1)+' 号铃 · '+tones[i];
      list.replaceChildren(el('div','echo bell'+i,(i+1)+'　'+tones[i]));
      timer=root.setTimeout(beat,860);
    }
    beat();
  }
  function play(message=''){
    answer=[];silence();mark();nav.replaceChildren();list.replaceChildren();
    const undo=button(index===0?'清空':'退一步',()=>{if(index===0)answer=[];else answer.pop();refresh();},'quiet');
    const submit=button(index===3?'点亮星门':'盖上星印',()=>fetchPage(true));
    const grid=el('div','grid '+chapter),buttons=[],line=el('p','selection');
    const row=el('div','field');
    const finish=index===2?page.letter.indexOf('G'):-1,startAt=index===2?page.letter.indexOf('S'):-1;
    let text='';
    function refresh(msg){
      undo.disabled=!answer.length;
      submit.disabled=index===2?answer.at(-1)!==finish:answer.length!==(index===1?5:3);
      hint.textContent=msg||text;
      if(index===0){
        buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(answer.includes(i))));
        line.textContent='已找出 '+answer.length+' / 3 颗';
      }else if(index===2){
        const pos=answer.at(-1)??startAt,letter=answer.includes(page.letter.indexOf('L'));
        buttons.forEach((b,i)=>{
          const cell=page.letter[i];
          b.className='tile t'+(cell==='#'?'wall':cell==='.'?'blank':cell)+(answer.includes(i)?' visited':'')+(pos===i?' here':'');
          b.setAttribute('aria-current',pos===i?'step':'false');
          b.textContent=cell==='.'?(answer.includes(i)?String(answer.indexOf(i)+1):'·'):({S:'起',L:'信',G:'家','#':'▲'})[cell];
        });
        line.textContent='走了 '+answer.length+' 步 · '+(letter?'已拿到信':'还没取信');
      }else{
        const max=index===1?5:3;
        line.textContent=Array.from({length:max},(_,i)=>answer[i]===undefined?'○':index===1?(answer[i]+1)+' '+tones[answer[i]]:seals[answer[i]]).join('  ›  ');
        if(index===3)buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(answer.includes(i))));
      }
    }
    if(index===0){
      text='找出三颗有两圈圆环的五角星，点错可以取消。';
      page.lens.forEach((v,i)=>{
        const b=button(shapes[v%3],()=>{
          if(answer.includes(i))answer=answer.filter(x=>x!==i);
          else if(answer.length===3)return refresh('已经选了三颗，点一下可以取消。');
          else answer.push(i);
          refresh();
        },v>=3?'ring double':'ring',(i+1)+' 号 · '+(v>=3?'双环':'单环')+labels[v%3]);
        buttons.push(b);
      });
    }else if(index===1){
      text='听或看五声鸟语，再依次点响四只铃。';
      nav.append(button('听一遍',listen,'listen'));
      tones.forEach((v,i)=>buttons.push(button((i+1)+'\n'+v,()=>{
        if(answer.length===5)return refresh('五声已齐，盖上星印或退一步。');
        sound(i);answer.push(i);refresh();
      },'bell bell'+i,(i+1)+' 号铃 · '+v)));
    }else if(index===2){
      text='从「起」取「信」再到「家」。上下左右走，不走回头路。';
      [...page.letter].forEach((cell,i)=>{
        const name=({S:'起点',L:'信',G:'家','#':'山','.':'路'})[cell];
        buttons.push(button('',()=>{
          const pos=answer.at(-1)??startAt;
          if(pos===finish)return refresh('已到家，盖上星印吧。');
          if(i===startAt||answer.includes(i))return refresh('脚印不能重叠，可以退一步。');
          if(Math.abs(i%5-pos%5)+Math.abs(Math.floor(i/5)-Math.floor(pos/5))!==1)return refresh('只能走到旁边一格哦。');
          if(i===finish&&!answer.includes(page.letter.indexOf('L')))return refresh('还没取信呢，先走到「信」。');
          answer.push(i);refresh();
        },'tile',(Math.floor(i/5)+1)+' 行 '+(i%5+1)+' 列 · '+name,cell==='#'));
      });
    }else{
      text='按左页的获得顺序，依次按下三枚星印。';
      seals.forEach((v,i)=>buttons.push(button(v,()=>{
        if(answer.includes(i))return refresh('每一枚星印只能放一次，可以退一步。');
        answer.push(i);refresh();
      },'token','放入'+v+'字星印')));
    }
    grid.append(...buttons);row.append(grid,line);list.append(row);
    nav.append(undo,button('返回场景',leave,'quiet'),submit);refresh(message);
  }
  root.BoxSceneCounter={close};
  if(!current()||index<0){hint.textContent='请从不死光年的场景中打开线索。';return;}
  for(const [type,fn] of listeners)host.addEventListener(type,fn);
  root.addEventListener('keydown',key);root.addEventListener('pagehide',close,{once:true});
  fetchPage();
})(window);
