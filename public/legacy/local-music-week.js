/* 欢乐音乐周：第一集的奇幻之旅、气球公告，第二集的车站舞台，第三集的歌舞城。
 * Audio and stage lights are local. Only the room server can grant a drop. */
(function(root){
  'use strict';
  const byId=id=>document.getElementById(id), scene=()=>root.BoxScenes?.current;
  const account=()=>root.BoxAPI?.getProfile?.()||{};
  const notes=['1','2','3','4','5','6','7','8'], pitch=[262,294,330,349,392,440,494,523];
  const rocker='UI/music-week/rocker.svg', smile='UI/emoji/emoji1.svg';
  let stage=null, sheet=null, audio=null;
  const node=(tag,cls,text)=>{
    const el=document.createElement(tag);el.className=cls;
    if(text!==undefined)el.textContent=text;
    return el;
  };
  function picture(url){
    const el=node('img','');el.alt='';el.draggable=false;el.src=url;return el;
  }
  function button(cls,name,action,text){
    const el=node('button','mw-button '+cls,text);
    el.type='button';el.title=name;el.setAttribute('aria-label',name);
    el.addEventListener('click',e=>{e.stopPropagation();if(el.isConnected)action(e);});
    return el;
  }
  function after(view,run,ms){
    const id=setTimeout(()=>{view.timers.delete(id);if(view.el.isConnected)run();},ms);
    view.timers.add(id);return id;
  }
  function dispose(view){
    if(!view)return;
    view.timers.forEach(clearTimeout);view.timers.clear();
    for(const badge of view.awards||[])badge.remove();
    if(view.backdrop)view.backdrop.removeEventListener('load',view.align);
    if(view.film){view.film.onended=view.film.onerror=null;view.film.pause();view.film.removeAttribute('src');view.film.load();}
    view.el.remove();
  }
  function close(){
    const active=sheet;sheet=null;dispose(active);
    if(active?.origin?.isConnected)active.origin.focus?.({preventScroll:true});
  }
  function dialog(cls,name){
    root.BoxGame?.closePanels();root.BoxGame?.stop();close();
    const el=node('section','mw-sheet scene-extra '+cls),view={el,timers:new Set(),origin:document.activeElement};
    el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label',name);
    el.addEventListener('click',e=>e.stopPropagation());
    byId('mapContainer').append(el);sheet=view;return view;
  }

  // Only a local gesture unlocks audio. A peer's packet may light a key but
  // must not turn on sound in a tab that the user has never interacted with.
  function unlock(){
    try{
      const Context=root.AudioContext||root.webkitAudioContext;
      if(!audio&&Context&&!root.BoxAudio?.muted)audio=new Context();
      if(audio?.state==='suspended')audio.resume().catch(()=>{});
    }catch{}
  }
  function sound(key){
    if(!audio||audio.state!=='running'||root.BoxAudio?.muted||document.hidden)return;
    const chords={guitar:[196,247,294],drums:[165],stereo:[262,330,392],mic:[523,659]};
    const tones=chords[key]||[pitch[notes.indexOf(key)]];
    if(!tones[0])return;
    const volume=root.BoxAudio?.volume??.55;
    if(!volume)return;
    tones.forEach((freq,index)=>{
      const osc=audio.createOscillator(),env=audio.createGain(),start=audio.currentTime+index*.055;
      osc.type=key==='drums'?'sine':'triangle';osc.frequency.setValueAtTime(freq,start);
      if(key==='drums')osc.frequency.exponentialRampToValueAtTime(48,start+.15);
      env.gain.setValueAtTime(.0001,start);env.gain.exponentialRampToValueAtTime(.21*volume,start+.012);
      env.gain.exponentialRampToValueAtTime(.0001,start+(key==='drums'?.23:.62));
      osc.connect(env);env.connect(audio.destination);osc.start(start);osc.stop(start+.65);
    });
  }
  function flash(view,key){
    const el=view.keys.get(key);if(!el)return;
    el.classList.remove('mw-lit');void el.offsetWidth;el.classList.add('mw-lit');
    if(el.flash){clearTimeout(el.flash);view.timers.delete(el.flash);}
    el.flash=after(view,()=>el.classList.remove('mw-lit'),300);
    sound(key);
  }
  function play(view,key){
    if(stage!==view||scene()!==view.scene)return;
    unlock();flash(view,key);
    const sent=root.BoxOnline?.playMusic(key,view.scene==='ballRoom'&&Object.hasOwn(albums,key));
    if(key==='mic')byId('actionDance')?.click();
    if(!sent&&view.scene==='ballRoom')hint(view,'正在连接舞台，连好后再试一次。');
  }
  function hint(view,text){
    view.info.hidden=false;view.info.textContent=text;
    if(view.hide){clearTimeout(view.hide);view.timers.delete(view.hide);}
    view.hide=after(view,()=>{view.info.hidden=true;},4400);
  }
  function instrument(view,key,name,cls){
    const el=button('mw-instrument '+cls,name,event=>{
      if(view.scene==='ballRoom'&&Object.hasOwn(albums,key))entertainment(view,key,event);
      else{hideChoice(view);play(view,key);}
    });
    view.keys.set(key,el);view.el.append(el);return el;
  }
  function keyboard(view,fn){
    const board=node('div','mw-keys');
    notes.forEach(key=>{
      const control=button('mw-note','琴键 '+key,()=>fn(key),key);
      view.keys.set(key,control);board.append(control);
    });
    return board;
  }
  function station(view){
    const marquee=node('div','mw-sign');
    marquee.append(node('b','','盒子世界'),node('b','','欢乐音乐周'));
    const rig=node('div','mw-rig');
    rig.append(node('i','mw-beam'),node('i','mw-beam'),node('i','mw-beam'));
    const stand=node('div','mw-stand');
    for(let i=0;i<9;i++){
      const bulb=node('i','mw-lamp');
      bulb.style.left=(7+i*10.5)+'%';bulb.style.top=(78-(4-i)**2*2.3)+'%';bulb.style.animationDelay=(i%2*.5)+'s';stand.append(bulb);
    }
    view.el.append(rig,stand,marquee,node('span','mw-notes','♫ ♩'),node('span','mw-notes mw-right','♪ ♬'));
    const singer=button('mw-singer','欢乐音乐周 · 打开气球公告',()=>{play(view,'guitar');bulletin();});
    singer.append(picture(rocker));view.keys.set('guitar',singer);view.el.append(singer);
    view.el.append(keyboard(view,key=>play(view,key)));
    instrument(view,'drums','击鼓','mw-beat').textContent='♪';
    view.el.append(button('mw-test','音乐记忆挑战',challenge,'挑战'));
  }
  const ballroomArt='UI/music-week/',albums={
    drums:{instrument:'架子鼓',side:'mw-at-drums',left:632,top:179,outline:'drums-outline.svg'},
    stereo:{instrument:'音响',side:'mw-at-stereo',left:192,top:158,outline:'amp-outline.svg'}
  };
  const icons={fitness:ballroomArt+'fitness.svg',coins:'UI/spirit-learning/coins-v1.png',honor:'UI/missions/honor-60002-v1.png'};
  const labels={fitness:'体力',coins:'盒币',honor:'奖章'};
  function hideChoice(view,restore=false){
    const choice=view.choice;if(!choice)return;
    view.choice=null;choice.origin.setAttribute('aria-expanded','false');choice.el.remove();
    if(restore)choice.origin.focus?.({preventScroll:true});
  }
  function entertainment(view,key,event){
    if(view!==stage||scene()!=='ballRoom')return;
    const origin=view.keys.get(key),album=albums[key];
    if(view.choice?.origin===origin){hideChoice(view,true);return;}
    hideChoice(view);
    // 15:59, 16:02, 16:57: the little windmill appears just over the
    // place clicked. A second gesture chooses the actual entertainment.
    const control=button('mw-entertain',album.instrument+' · 娱乐',()=>{
      if(view.choice?.el!==control||stage!==view)return;
      hideChoice(view,true);
      for(const current of view.drops.values()){
        if(current.key!==key)continue;
        hint(view,current.items.size?'先捡起上次演奏的奖励吧！':'这场演奏还没结束呢！');
        return;
      }
      play(view,key);
    });
    control.append(picture(ballroomArt+'pinwheel.svg'),node('span','','娱乐'));
    let x=album.left,y=album.top;
    if(event.detail&&Number.isFinite(event.clientX)&&Number.isFinite(event.clientY)){
      const r=view.el.getBoundingClientRect();
      if(r.width&&r.height){
        x=Math.round(1024*(event.clientX-r.left)/r.width)-27;
        y=Math.round(630*(event.clientY-r.top)/r.height)-75;
      }
    }
    control.style.left=Math.max(0,Math.min(x,965))+'px';
    control.style.top=Math.max(50,Math.min(y,470))+'px';
    origin.setAttribute('aria-expanded','true');view.el.append(control);view.choice={origin,el:control};
    control.focus({preventScroll:true});
  }
  function ballroom(view){
    const lights=node('div','mw-floor');
    for(let i=0;i<24;i++)lights.append(node('i',''));
    view.el.append(lights);
    for(const key of ['stereo','drums']){
      const album=albums[key],target=instrument(view,key,key==='drums'?'敲击架子鼓':'打开音响','mw-'+key);
      target.setAttribute('aria-expanded','false');
      const line=picture(ballroomArt+album.outline);line.className='mw-outline';view.el.append(line);
    }
    instrument(view,'mic','对着话筒跳舞','mw-mic');
    const mimi=button('mw-mimi','咪咪美人鱼',()=>{
      hideChoice(view);
      const p=account();
      const text='点音响或架子鼓，选「娱乐」。架子鼓另有初级黑水晶，点话筒跳舞！\n舞台体力 '+(p.musicFitness||0)+' · 荣誉 '+(p.citizen?.honor||0)+' · 演完记得捡盒币和奖章！';
      if(view!==stage||scene()!=='ballRoom')return;
      if(root.BoxGame?.openBlessings&&root.onSceneHotspot){
        root.BoxGame.stop();
        return root.onSceneHotspot('mimi','咪咪美人鱼',{dialogue:{name:'咪咪美人鱼',
          text,buttons:[],portrait:'world-atlas/assets/characters/mermaid-mimi.png'}});
      }
      hint(view,text);
    });
    mimi.id='mimi';mimi.append(picture('world-atlas/assets/characters/mermaid-mimi.png'),node('span','','咪咪美人鱼'));view.el.append(mimi);
    view.info=node('div','mw-hint');view.info.setAttribute('role','status');view.info.hidden=true;view.el.append(view.info);
  }
  function performer(key){
    const el=node('span','mw-player '+albums[key].side);
    el.setAttribute('aria-hidden','true');
    const face=node('span','mw-soloist'),wand=node('span','mw-wand');
    face.append(picture(ballroomArt+'busker.svg'));wand.append(picture(ballroomArt+'pinwheel.svg'));
    el.append(node('i','mw-spring'),node('i','mw-shoe'),face,wand,node('i','mw-glove'));return el;
  }
  function removeDrop(view,id){
    const ticket=view.drops.get(id);
    if(!ticket)return;
    ticket.el.remove();view.drops.delete(id);
    for(const timer of ticket.timers){clearTimeout(timer);view.timers.delete(timer);}
    ticket.timers.clear();
  }
  function later(view,ticket,fn,ms){
    const timer=after(view,()=>{
      ticket.timers.delete(timer);
      if(view===stage&&view.drops.get(ticket.id)===ticket)fn();
    },ms);ticket.timers.add(timer);
  }
  function collect(view,ticket,part){
    const {id}=ticket;
    if(view!==stage||scene()!==view.scene||view.drops.get(id)!==ticket||ticket.done.has(part))return;
    const pending=ticket.pending.get(part),item=ticket.items.get(part);
    if(pending&&!pending.retry)return;
    if(!item&&part!=='fitness')return;
    if(item)item.disabled=true;
    const request={};ticket.pending.set(part,request);
    if(!root.BoxOnline?.collectMusic(id,part==='legacy'?undefined:part)){
      removeDrop(view,id);hint(view,'舞台已断开，请重新演奏。');return;
    }
    later(view,ticket,()=>{
      if(ticket.pending.get(part)!==request||request.wait)return;
      // Let a slow acknowledgement through until the user actually retries.
      if(item){item.disabled=false;request.retry=true;hint(view,'没收到拾取结果，可以再点一次。');}
      else{removeDrop(view,id);hint(view,'暂时未收到演奏结果，请重新进入歌舞城。');}
    },5000);
  }
  function land(view,ticket){
    const {key}=ticket,album=albums[key],drum=key==='drums';
    const tray=node('div','mw-prizes '+album.side);
    tray.style.setProperty('--fall',ticket.fall+'ms');
    ticket.el.remove();ticket.el=tray;view.el.append(tray);
    for(const part of ticket.split?['coins','honor']:['legacy']){
      const name=part==='legacy'?(drum?'拾取奖章和体力':'拾取奖章和盒币'):album.instrument+' · 拾取'+labels[part];
      const item=button('mw-drop mw-'+part,name,()=>collect(view,ticket,part));
      if(part==='legacy')item.append(picture(icons.honor),picture(drum?icons.fitness:icons.coins));
      else item.append(picture(icons[part]));
      tray.append(item);ticket.items.set(part,item);
    }
  }
  function showDrop(view,packet){
    const {id,key,delay,lifetime,split}=packet;
    if(!Object.hasOwn(albums,key)||typeof id!=='string'||!id||id.length>64||view.drops.has(id)||
       !Number.isInteger(delay)||delay<0||delay>10000||!Number.isInteger(lifetime)||lifetime<=delay||lifetime>60000||
       split!==undefined&&split!==true)return;
    // One instrument has at most one live ticket. Ignore timers and detached
    // controls belonging to a previous performance, even after a tab sleeps.
    for(const other of view.drops.values())if(other.key===key)removeDrop(view,other.id);
    const ticket={id,key,split,delays:0,el:performer(key),done:new Set(),pending:new Map(),timers:new Set(),items:new Map(),
      fall:Number.isInteger(packet.fall)&&packet.fall>0&&packet.fall<=1000?packet.fall:500};
    view.el.append(ticket.el);view.drops.set(id,ticket);
    later(view,ticket,()=>split?collect(view,ticket,'fitness'):land(view,ticket),delay);
    later(view,ticket,()=>removeDrop(view,id),lifetime);
  }
  function earned(view,ticket,part){
    const fitness=part==='fitness';
    const el=node('span','mw-earned mw-'+part+' '+albums[ticket.key].side);
    el.setAttribute('role','status');el.setAttribute('aria-label',labels[part]+' +1');
    el.append(picture(icons[part]),node('b','',fitness?'体 +1':'+1'));
    if(fitness){
      view.awards.add(el);byId('mapContainer').append(el);
    }else view.el.append(el);
    after(view,()=>{view.awards.delete(el);el.remove();},fitness?1700:1100);
  }
  function receive(packet){
    const view=stage;
    if(!view||packet?.scene!==view.scene||packet.scene!==scene()||packet.server!==account().server)return;
    if(packet.type==='music-note'){flash(view,packet.key);return;}
    if(view.scene!=='ballRoom')return;
    if(packet.type==='music-drop'){showDrop(view,packet);return;}
    const ticket=view.drops.get(packet.id),part=ticket?.split?packet.part:'legacy';
    if(packet.type!=='music-result'||!ticket||ticket.key!==packet.key||!ticket.pending.has(part))return;
    if(packet.reason==='wait'){
      const attempt=ticket.pending.get(part);
      if(attempt.wait)return;attempt.wait=true;attempt.retry=false;
      if(part==='fitness'&&++ticket.delays>3){
        removeDrop(view,ticket.id);hint(view,'这场演奏未能结束，请稍后再试。');return;
      }
      const ms=Number.isSafeInteger(packet.retryMs)?Math.min(2400,Math.max(100,packet.retryMs)):2200;
      later(view,ticket,()=>{
        if(ticket.pending.get(part)!==attempt)return;
        ticket.pending.delete(part);
        if(part==='fitness')collect(view,ticket,part);
        else ticket.items.get(part).disabled=false;
      },ms);
      if(part!=='fitness')hint(view,'过两秒再捡，奖励还在！');
      return;
    }
    const reward=packet.reward;
    if(!reward){
      if(packet.reason==='full'&&ticket.split&&part!=='fitness'){
        finishPart(view,ticket,part);hint(view,labels[part]+'已满。');return;
      }
      removeDrop(view,packet.id);
      hint(view,({limit:'今日舞台奖励已领满，还可以继续演奏。',full:'背包已满。'})[packet.reason]||'请重新进入歌舞城。');return;
    }
    const parts=ticket.split?[part]:['honor',ticket.key==='drums'?'fitness':'coins'];
    if(Object.keys(labels).some(name=>reward[name]!==Number(parts.includes(name))))return;
    for(const name of parts)earned(view,ticket,name);
    if(part==='fitness'&&ticket.key==='drums'){
      const m=packet.material;
      if(m?.id==='71000010'&&m.name==='初级黑水晶'&&m.quantity===1){
        const badge=node('span','mw-crystal','初级黑水晶 +1');
        badge.setAttribute('role','status');badge.setAttribute('aria-label','初级黑水晶 +1');
        view.el.append(badge);after(view,()=>badge.remove(),2650);
      }else if(packet.materialFull)hint(view,'背包已满，初级黑水晶未入包。仍可拾取盒币和奖章。');
    }
    finishPart(view,ticket,part);
  }
  function finishPart(view,ticket,part){
    ticket.pending.delete(part);ticket.done.add(part);
    ticket.items.get(part)?.remove();
    if(part==='fitness')land(view,ticket);
    else if(ticket.done.size===(ticket.split?3:1))removeDrop(view,ticket.id);
  }
  function mount(){
    dispose(stage);stage=null;
    const id=scene(),map=byId('mapContainer');
    if(!map||!['1','ballRoom'].includes(id))return;
    const el=node('div','mw-stage scene-extra '+(id==='1'?'mw-central':'mw-ballroom'));
    const view={el,scene:id,keys:new Map(),timers:new Set(),drops:new Map(),awards:new Set()};stage=view;
    el.addEventListener('click',e=>e.stopPropagation());
    if(id==='1')station(view);else ballroom(view);
    map.append(el);
    if(id==='ballRoom'){
      // The inline backdrop includes a baseline gap which differs by host.
      const backdrop=byId('mapPic');
      if(!backdrop)return;
      view.backdrop=backdrop;
      view.align=()=>{
        if(view!==stage)return;
        const img=backdrop.getBoundingClientRect(),rect=el.getBoundingClientRect();
        if(rect.height)el.style.setProperty('--map-top',((img.top-rect.top)*630/rect.height)+'px');
      };
      backdrop.addEventListener('load',view.align);view.align();
    }
  }
  // A local listening game. No simulated payout: the recordings show the
  // activity link but not its settlement rules.
  function challenge(){
    unlock();
    const view=dialog('mw-memory','音乐记忆挑战'),box=node('div','mw-recital');
    view.keys=new Map();
    const status=node('p','mw-question','先听一段旋律，再按相同的顺序弹奏。');
    status.setAttribute('role','status');
    let round=0,sequence=[],position=0,listening=false;
    function begin(){
      unlock();listen.disabled=true;listening=false;position=0;
      if(!sequence.length)sequence=Array.from({length:3+round},()=>notes[Math.floor(Math.random()*notes.length)]);
      status.textContent='第 '+(round+1)+' 轮 · 听仔细了！';
      sequence.forEach((key,i)=>after(view,()=>flash(view,key),480+i*610));
      after(view,()=>{status.textContent='轮到你啦！ 0 / '+sequence.length;listening=true;},500+sequence.length*610);
    }
    function replay(key){
      if(!listening)return;
      unlock();flash(view,key);
      if(key!==sequence[position++]){
        status.textContent='差一点！再听一遍试试。';listening=false;listen.disabled=false;listen.textContent='再听一遍';return;
      }
      status.textContent='轮到你啦！ '+position+' / '+sequence.length;
      if(position!==sequence.length)return;
      listening=false;round++;sequence=[];listen.disabled=false;
      if(round===3){status.textContent='三轮全对，舞台上的音乐之星就是你！';listen.textContent='再来一局';round=0;}
      else{status.textContent='答对了！下一轮会多一个音符。';listen.textContent='下一轮';}
    }
    const listen=button('mw-start','播放挑战旋律',begin,'开始挑战');
    view.press=replay;
    box.append(picture(rocker),node('h2','','音乐记忆挑战'),status,keyboard(view,replay),listen,button('mw-exit','退出挑战',close,'×'));
    view.el.append(box);listen.focus({preventScroll:true});
  }
  const subtitles=[
    [0,'欢迎来到盒子世界，进入奇幻世界！'],[2.8,'漂亮温馨的小家。'],[5,'奇妙有趣的盒子农场。'],
    [6.5,'种下神奇种子。'],[9.7,'收获更多的惊喜。'],[13,'驾驶炫酷的盒子赛车。'],
    [16.5,'参加激烈的比赛 PK！'],[18.6,'成为冠军赛车手！'],[21,'我可爱的伙伴——盒子精灵。'],
    [23.5,'嘘……精灵就要出生啦！'],[25.9,'瞧它可爱的样子。'],[28.5,'它是我成长的好伙伴。'],
    [30.8,'盒子隐卫，盒子英雄的化身！'],[33.6,'不惧艰难，捍卫盒子和平。'],
    [38,'你就是隐卫！正义定能战胜邪恶！'],[40,'开始你的奇幻探险之旅吧！']
  ];
  function intro(first=false){
    const view=dialog('mw-intro','奇幻之旅'),film=node('video','mw-film'),sub=node('p','mw-caption',subtitles[0][1]);
    view.film=film;film.muted=true;film.playsInline=true;film.preload='auto';
    const finish=()=>{
      if(sheet!==view)return;
      close();
      if(first)root.BoxSocial?.goHome({onReady(){
        // Home starts an async welcome read on scene commit. Cancel it for
        // the guided visit only; a subsequent normal visit still sees it.
        if(!root.BoxHandbook?.promptMap||account().handbookMapCompleted)return;
        root.BoxHomeWelcome?.close();
        root.BoxHandbook.promptMap();
      }});
    };
    view.escape=finish;
    const toggle=button('mw-toggle','播放或暂停',()=>film.paused?startFilm():film.pause(),'播放');
    const skip=button('mw-skip','跳过',finish,'跳过');
    function startFilm(){
      film.play()?.catch(()=>{
        if(sheet===view&&film.paused&&!film.error)sub.textContent='点击播放，开始奇幻之旅。';
      });
    }
    film.onplay=()=>{toggle.textContent='暂停';};
    film.onpause=()=>{toggle.textContent='播放';};
    film.ontimeupdate=()=>{
      for(let i=subtitles.length-1;i>=0;i--)if(film.currentTime>=subtitles[i][0]){sub.textContent=subtitles[i][1];break;}
    };
    film.onended=finish;
    film.onerror=()=>{sub.textContent='当前浏览器无法播放，马上进入游戏。';toggle.hidden=true;after(view,finish,1300);};
    view.el.append(film,sub,toggle,skip);
    film.src='UI/music-week/newcomer-v1.mp4';skip.focus({preventScroll:true});startFilm();
  }
  const illustration=key=>'UI/music-week/balloons/'+key+'-v1.svg';
  // Use the owner route even when leaving another player's yard. An old
  // completion must never pop a market on top of a later scene or dialog.
  function home(destination,open){
    const {account:id,server}=account();
    const live=()=>!sheet&&scene()===destination&&!!id&&account().account===id&&account().server===server;
    return root.BoxSocial?.goHome({scene:destination,onReady:()=>live()&&open(live)});
  }
  function farm(which){
    return home('farm',async live=>{
      const farm=root.BoxFarm;
      const ready=()=>live()&&farm?.active&&!farm.visible&&(!farm.ownerAccount||farm.ownerAccount===account().account);
      if(!ready()||!await farm.refresh()||!ready())return;
      if(which==='study')farm.showStudy('study-notes');
      else farm.showMarket('22000050');
    });
  }

  // E1 54:52–55:02 shows historical notices, not a ticket office or
  // a current subscription service. Never issue an item from these links.
  function archive(movie){
    const title=movie?'昆塔：盒子总动员':'购买密使，送蜗牛飞车';
    const view=dialog('mw-past',title),poster=node('article','mw-poster-card'),bar=node('div','mw-poster-actions');
    const first=movie?
      button('mw-chip','打开盒子电影院',()=>{close();root.BoxCinema?.gallery();},'盒子电影院'):
      button('mw-chip','在商城预览尼奔奔蜗牛车',()=>{close();root.BoxGame.openFrame('canvas/mall/mall.html#snailcar','盒子商城');},'去商城预览');
    bar.append(first);
    if(movie)bar.append(button('mw-chip second','我的昆塔',()=>{close();root.BoxGame.handbookAction('yinwei');},'我的昆塔'));
    bar.append(button('mw-chip second','返回公告',bulletin,'返回公告'));
    const print=node('div','mw-print');
    print.append(node('span','mw-vintage','音乐周 · 往期海报'),node('h2','',title),
      node('p','',movie?'“正在热映”是当年的电影公告。这里不放映这部电影，可以去盒子电影院看看现有短片。':
        '赠车活动已结束，不再开通密使。商城里的尼奔奔蜗牛车是单独出售的交通工具，预览不会扣费。'),bar);
    poster.append(picture(illustration(movie?'poster':'snail')),print,button('mw-exit','关闭海报',close,'×'));
    view.el.append(poster);view.escape=bulletin;first.focus({preventScroll:true});
  }

  // Only the name and the cracked hand mirror are visible in E1. This
  // adaptation is a local expression game, not an account score or payout.
  function mirror(){
    const view=dialog('mw-glass','测试你的爆镜度'),desk=node('article','mw-dressing-table');
    const glass=node('div','mw-looking-glass'),actor=node('div','mw-reflection'),crack=picture(illustration('crack'));
    const box=node('div','mw-cue'),progress=node('span','mw-progress'),target=picture(smile);
    const buttons=node('div','mw-poses'),message=node('p','mw-feedback'),tip=node('p','mw-tip');
    const faces=[['咧嘴笑',1],['吐舌头',2],['眯眯眼',3],['星星眼',4],['气鼓鼓',5]];
    let order=[],hits=0,turn=0,locked=false;
    const reset=button('mw-chip','再照一次',begin,'再照一次');
    const back=button('mw-chip second','返回公告',bulletin,'返回公告');
    const controls=faces.map(([label,index],i)=>{
      const pick=button('mw-pose','模仿'+label,()=>choose(i));
      pick.append(picture('UI/emoji/emoji'+index+'.svg'));return pick;
    });
    const mimic=picture(smile);
    mimic.className='mw-expression';crack.className='mw-shards';target.className='mw-target';
    message.setAttribute('role','status');
    function cue(){
      locked=false;
      const [label,index]=faces[order[turn]];
      target.src='UI/emoji/emoji'+index+'.svg';target.alt='提示：'+label;
      progress.textContent='第 '+(turn+1)+' / 3 轮';
      message.textContent='请模仿「'+label+'」';
      controls.forEach(el=>el.disabled=false);
    }
    function begin(){
      tip.textContent='照着镜子，选出跟提示一样的表情！';
      order=faces.map((_,i)=>i);
      for(let i=order.length-1;i>0;i--){
        const pick=Math.floor(Math.random()*(i+1));
        [order[i],order[pick]]=[order[pick],order[i]];
      }
      hits=turn=0;actor.hidden=false;mimic.hidden=crack.hidden=reset.hidden=true;
      target.hidden=buttons.hidden=false;cue();controls[0].focus({preventScroll:true});
    }
    function choose(i){
      if(locked||turn>=3||view!==sheet)return;
      locked=true;
      const match=order[turn]===i;
      if(match)hits++;
      unlock();sound(match?'6':'2');
      actor.hidden=true;mimic.hidden=false;mimic.src='UI/emoji/emoji'+faces[i][1]+'.svg';
      message.textContent=match?'像极了！':'哈哈，这是什么鬼脸？';
      controls.forEach(el=>el.disabled=true);
      if(++turn===3){
        progress.textContent='爆镜度 '+Math.round(100*hits/3)+'%';
        target.hidden=buttons.hidden=true;
        tip.textContent='三轮结束，模仿成功 '+hits+' 次。';
        message.textContent=['镜子完好，再试一次吧！','镜子轻轻晃了一下！','差一点就要爆镜啦！','三次全中，镜子招架不住啦！'][hits];
        if(hits===3){crack.hidden=false;sound('drums');}
        reset.hidden=false;reset.focus({preventScroll:true});return;
      }
      after(view,()=>{
        const restore=document.activeElement===document.body||buttons.contains(document.activeElement);
        actor.hidden=false;mimic.hidden=true;cue();
        if(restore)controls[i].focus({preventScroll:true});
      },670);
    }
    buttons.append(...controls);
    const foot=node('div','mw-poster-actions');foot.append(reset,back);
    box.append(node('h2','','测试你的爆镜度'),tip,progress,target,message,buttons,foot);
    glass.append(actor,mimic,crack);desk.append(glass,box,button('mw-exit','关闭魔镜',close,'×'));
    view.el.append(desk);view.escape=bulletin;
    const user=account();
    if(root.BoxSocial?.portrait&&user.skin)root.BoxSocial.portrait(user,actor);
    else actor.append(picture(smile));
    begin();
  }

  // Coordinates are relative to the complete 1024 × 630 stage after the
  // balloon rises. The centres, chords and labels travel together.
  const events=[
    ['poster','昆塔：盒子总动员','正在热映',21,177,'#ff4d55','#a4242c',()=>archive(true)],
    ['stage','打造','炫酷音乐客厅',178,37,'#20bce6','#137ca7',()=>root.BoxHome?.musicVisit()],
    ['room','购买','音乐天堂背景',385,82,'#fa65a2','#952651',()=>root.BoxHome?.musicVisit(true)],
    ['notes','培育','七彩音符种子',603,48,'#ffbd12','#982334',()=>farm('study')],
    ['flower','种植','灿烂音乐花',810,139,'#fc4e89','#71411a',()=>farm('market')],
    ['mirror','','测试你的爆镜度',225,300,'#9dd328','#5c7d0b',mirror],
    ['ice','','兑换冰淇淋赛车',439,300,'#24c6ea','#087ba8',()=>home('garage',()=>root.BoxGarageGrowth?.openExchange())],
    ['snail','购买密使','送蜗牛飞车',646,286,'#b474f8','#682586',()=>archive(false)]
  ];
  function bulletin(){
    if(!root.BoxGame||scene()==='dada'||root.BoxTravel?.active)return false;
    const view=dialog('mw-bulletin','欢乐音乐周公告');
    const sky=node('div','mw-rainbow'),streamer=node('div','mw-streamer'),clouds=node('div','mw-clouds');
    streamer.append(node('span','','盒子世界周更新公告！　欢乐音乐周，来中央车站合奏吧！'));
    view.el.append(sky,streamer);
    events.forEach(([key,a,b,x,y,tint,ink,fn])=>{
      const balloon=button('mw-balloon mw-b-'+key,a?a+' · '+b:b,()=>{close();fn();});
      balloon.style.left=x+'px';balloon.style.top=y+'px';
      balloon.style.setProperty('--mw-tint',tint);balloon.style.setProperty('--mw-ink',ink);
      balloon.style.animationDelay=(-.023*x)+'s';
      balloon.append(picture(illustration(key)));
      if(a)balloon.append(node('span','',a));
      balloon.append(node('b','',b));view.el.append(balloon);
    });
    const basket=node('div','mw-basket');basket.append(picture(illustration('basket')));
    const exit=button('mw-exit','关闭公告',close,'×');
    const stageLink=button('mw-replay mw-station','车站大舞台',()=>{
      close();if(scene()!=='1')root.BoxGame.travelTo('1');else challenge();
    },scene()==='1'?'♫ 车站挑战':'♫ 车站大舞台');
    view.el.append(clouds,basket,button('mw-replay','重温奇幻之旅',()=>intro(false),'▶ 重温奇幻之旅'),
      stageLink,button('mw-replay mw-recall','音乐记忆挑战',challenge,'♪ 音乐记忆挑战'),exit);
    exit.focus({preventScroll:true});return true;
  }
  function start(){
    const scroll=byId('tbScroll');
    if(scroll&&!scroll.dataset.music){
      scroll.dataset.music='1';scroll.setAttribute('role','button');scroll.tabIndex=0;
      scroll.onclick=bulletin;
      scroll.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();scroll.click();}});
    }
    if(!stage)mount();
    let request='';
    try{request=sessionStorage.getItem('box-music-entry');sessionStorage.removeItem('box-music-entry');}catch{}
    if(!request||!root.BoxGame||scene()==='dada')return;
    const id=String(account().account||'');
    if(request==='intro:'+id)intro(true);
    else if(request==='music:'+id&&scene()==='1')bulletin();
  }
  root.addEventListener('pointerdown',e=>{
    const choice=stage?.choice;
    if(choice&&!choice.el.contains(e.target)&&!choice.origin.contains(e.target))hideChoice(stage);
  },true);
  root.addEventListener('keydown',event=>{
    if(event.isComposing||event.ctrlKey||event.metaKey||event.altKey||event.defaultPrevented)return;
    if(stage?.choice&&event.key==='Escape'){
      event.preventDefault();event.stopImmediatePropagation();hideChoice(stage,true);return;
    }
    if(sheet&&event.key==='Escape'){
      event.preventDefault();event.stopImmediatePropagation();(sheet.escape||close)();return;
    }
    if(sheet&&event.key==='Tab'){
      const choices=Array.from(sheet.el.querySelectorAll('button:not(:disabled):not([hidden])')).filter(el=>!el.closest?.('[hidden]'));
      const i=choices.indexOf(document.activeElement),n=choices.length;
      if(n){event.preventDefault();choices[(i+n+(event.shiftKey?-1:1))%n].focus({preventScroll:true});}
      return;
    }
    if(event.repeat||!notes.includes(event.key)||event.target?.closest?.('input,textarea,select,[contenteditable=true]'))return;
    if(sheet?.press){event.preventDefault();sheet.press(event.key);}
    else if(!sheet&&stage?.scene==='1'&&stage.el.contains(document.activeElement))play(stage,event.key);
  },true);
  root.addEventListener('box:scenechanged',()=>{close();mount();});
  root.addEventListener('box:online-count',e=>{
    if(!e.detail?.connected&&stage){
      hideChoice(stage);
      for(const id of stage.drops.keys())removeDrop(stage,id);
    }
  });
  function shutdown(){
    close();dispose(stage);stage=null;
    audio?.close?.()?.catch(()=>{});audio=null;
  }
  root.addEventListener('pagehide',shutdown);root.addEventListener('box:logout',shutdown);
  root.addEventListener('pageshow',event=>{if(event.persisted)mount();});
  // Local audition in the model house. Never sends a stage action.
  function audition(key){
    if(!notes.includes(key)&&!['stereo','drums'].includes(key))return;
    unlock();sound(key);
  }
  root.BoxMusicWeek={start,receive,close,bulletin,intro,audition};
})(window);
