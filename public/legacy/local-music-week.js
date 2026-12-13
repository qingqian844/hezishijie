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
    el.addEventListener('click',e=>{e.stopPropagation();action();});
    return el;
  }
  function after(view,run,ms){
    const id=setTimeout(()=>{view.timers.delete(id);if(view.el.isConnected)run();},ms);
    view.timers.add(id);return id;
  }
  function dispose(view){
    if(!view)return;
    view.timers.forEach(clearTimeout);view.timers.clear();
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
    const sent=root.BoxOnline?.playMusic(key);
    if(key==='mic')byId('actionDance')?.click();
    if(!sent&&view.scene==='ballRoom')hint(view,'正在连接舞台，连好后再试一次。');
  }
  function hint(view,text){
    view.info.hidden=false;view.info.textContent=text;
    if(view.hide){clearTimeout(view.hide);view.timers.delete(view.hide);}
    view.hide=after(view,()=>{view.info.hidden=true;},4400);
  }
  function instrument(view,key,name,cls){
    const el=button('mw-instrument '+cls,name,()=>play(view,key));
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
  function ballroom(view){
    const lights=node('div','mw-floor');
    for(let i=0;i<24;i++)lights.append(node('i',''));
    view.el.append(lights);
    instrument(view,'stereo','打开音响','mw-stereo');
    instrument(view,'drums','敲击架子鼓','mw-drums');
    instrument(view,'mic','对着话筒跳舞','mw-mic');
    const mimi=button('mw-mimi','咪咪美人鱼',()=>{
      const p=account();
      hint(view,'点音响或架子鼓，再捡起舞台上的奖励。点话筒一起跳舞！\n舞台体力 '+(p.musicFitness||0)+' · 荣誉 '+(p.citizen?.honor||0));
    });
    mimi.append(picture('world-atlas/assets/characters/mermaid-mimi.png'),node('span','','咪咪美人鱼'));view.el.append(mimi);
    view.info=node('div','mw-hint');view.info.setAttribute('role','status');view.info.hidden=true;view.el.append(view.info);
  }
  function removeDrop(view,id){
    const ticket=view.drops.get(id);
    if(ticket){ticket.el.remove();view.drops.delete(id);}
  }
  function showDrop(view,packet){
    if(view.drops.has(packet.id)||!['drums','stereo'].includes(packet.key))return;
    const drum=packet.key==='drums',side=drum?'mw-at-drums':'mw-at-stereo';
    const ticket={el:node('span','mw-player '+side),ready:false};
    ticket.el.append(picture(smile));view.el.append(ticket.el);view.drops.set(packet.id,ticket);
    after(view,()=>{
      if(!view.drops.has(packet.id))return;
      ticket.el.remove();
      const prize=button('mw-drop '+side,drum?'拾取奖章和体力':'拾取奖章和盒币',()=>{
        if(!ticket.ready)return;
        ticket.ready=false;prize.disabled=true;
        if(!root.BoxOnline?.collectMusic(packet.id)){
          removeDrop(view,packet.id);hint(view,'舞台已断开，请重新演奏。');return;
        }
        after(view,()=>{ticket.ready=true;prize.disabled=false;},1250);
      });
      prize.append(picture('UI/missions/honor-60002-v1.png'),drum?node('b','','体'):picture('UI/spirit-learning/coins-v1.png'));
      ticket.ready=true;ticket.el=prize;view.el.append(prize);
    },packet.delay);
    after(view,()=>removeDrop(view,packet.id),packet.lifetime);
  }
  function receive(packet){
    const view=stage;
    if(!view||packet.scene!==view.scene||packet.scene!==scene()||packet.server!==account().server)return;
    if(packet.type==='music-note'){flash(view,packet.key);return;}
    if(view.scene!=='ballRoom')return;
    if(packet.type==='music-drop'){showDrop(view,packet);return;}
    if(packet.type!=='music-result'||!view.drops.has(packet.id))return;
    if(packet.reason!=='wait')removeDrop(view,packet.id);
    if(!packet.reward){
      hint(view,({wait:'过两秒再捡，奖励还在！',limit:'今日舞台奖励已领满，还可以继续演奏。',full:'背包已满。'})[packet.reason]||'请重新进入歌舞城。');
      return;
    }
    const text=packet.reward.fitness?'体 +1':'盒币 +1',side=packet.reward.fitness?'mw-at-drums':'mw-at-stereo';
    const reward=node('span','mw-earned '+side);
    reward.setAttribute('role','status');reward.append(picture('UI/missions/honor-60002-v1.png'),node('b','','+1　'+text));
    view.el.append(reward);after(view,()=>reward.remove(),1700);
  }
  function mount(){
    dispose(stage);stage=null;
    const id=scene(),map=byId('mapContainer');
    if(!map||!['1','ballRoom'].includes(id))return;
    const el=node('div','mw-stage scene-extra '+(id==='1'?'mw-central':'mw-ballroom'));
    const view={el,scene:id,keys:new Map(),timers:new Set(),drops:new Map()};stage=view;
    el.addEventListener('click',e=>e.stopPropagation());
    if(id==='1')station(view);else ballroom(view);
    map.append(el);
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
  function home(scene,onReady){
    return root.BoxSocial?.goHome({scene,onReady});
  }
  function farm(which){
    home('farm',async()=>{
      const owner=account().account;
      await root.BoxFarm.refresh();
      if(!root.BoxFarm.active||root.BoxFarm.visible||owner!==account().account)return;
      if(which==='study')root.BoxFarm.showStudy('study-notes');
      else root.BoxFarm.showMarket('22000050');
    });
  }
  // The old offers are visible in the videos, but there is no evidence of a
  // current membership entitlement or an ice-cream-car exchange rate.
  const events=[
    ['昆塔·盒子总动员','我的昆塔',15,180,'#ff5861','canvas/yinwei/assets/mission-logo-v2.png',()=>root.BoxGame.handbookAction('yinwei')],
    ['欢乐音乐周','车站大舞台',170,42,'#47c9ed',rocker,()=>{if(scene()!=='1')root.BoxGame.travelTo('1');else challenge();}],
    ['购买','音乐天堂背景',386,87,'#ff73af','UI/music-week/paradise.svg',()=>home('mushroom1',()=>root.BoxHome.showWarehouse('wallpaperShop'))],
    ['培育','七彩音符种子',605,50,'#ffcf17','♫',()=>farm('study')],
    ['种植','仙音音乐花',814,145,'#f46d81','life/episode2/seed-ordinary-musicflower-v1.png',()=>farm('market')],
    ['测试你的','音乐记忆力',225,307,'#9fda32','UI/emoji/emoji5.svg',challenge],
    ['赛车挑战','车库赛道',441,306,'#37cbff','UI/garage/growth/garage-stage-v1.png',()=>root.BoxGame.handbookAction('garage')],
    ['盒子商城','蜗牛飞车',648,292,'#bd7bf9','canvas/mall/assets/wear/custom/snailcar/sw.png',()=>root.BoxGame.handbookAction('shop')]
  ];
  function bulletin(){
    if(!root.BoxGame||scene()==='dada'||root.BoxTravel?.active)return false;
    const view=dialog('mw-bulletin','欢乐音乐周公告');
    const sky=node('div','mw-rainbow'),streamer=node('div','mw-streamer'),clouds=node('div','mw-clouds');
    streamer.append(node('span','','盒子世界更新公告！　欢乐音乐周，来中央车站合奏吧！'));
    view.el.append(sky,streamer);
    events.forEach(([a,b,x,y,tint,src,fn])=>{
      const balloon=button('mw-balloon',a+' · '+b,()=>{close();fn();});
      balloon.style.left=x+'px';balloon.style.top=y+'px';balloon.style.setProperty('--mw-tint',tint);
      balloon.style.animationDelay=(-.023*x)+'s';
      balloon.append(src==='♫'?node('i','mw-tune','♫'):picture(src),node('span','',a),node('b','',b));
      view.el.append(balloon);
    });
    const basket=node('div','mw-basket');basket.append(picture(smile));
    const exit=button('mw-exit','关闭公告',close,'×');
    view.el.append(clouds,basket,button('mw-replay','重温奇幻之旅',()=>intro(false),'▶ 重温奇幻之旅'),exit);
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
  root.addEventListener('keydown',event=>{
    if(event.isComposing||event.ctrlKey||event.metaKey||event.altKey||event.defaultPrevented)return;
    if(sheet&&event.key==='Escape'){
      event.preventDefault();event.stopImmediatePropagation();(sheet.escape||close)();return;
    }
    if(sheet&&event.key==='Tab'){
      const choices=Array.from(sheet.el.querySelectorAll('button:not(:disabled):not([hidden])'));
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
    if(!e.detail?.connected&&stage?.drops)for(const id of stage.drops.keys())removeDrop(stage,id);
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
