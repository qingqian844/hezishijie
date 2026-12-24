/* 哒哒号 • 第三集。Only the station server advances the crossing and HP.
 * Local animation and text may lag; neither can land the player or award loot. */
(() => {
  'use strict';
  if(window.BoxVoyage)return;
  const doc=document, byId=id=>doc.getElementById(id);
  const current=()=>window.BoxScenes?.current;
  const profile=()=>window.BoxAPI?.getProfile?.()||window.BoxGame?.profile;
  const gear={swim:['救生圈','10040'],shark:['鲨鱼帽','10033']};
  const message=text=>window.swal?.({title:'哒哒号',text,button:'知道了'});
  let view=null, sheet=null, hidden=false;
  const element=(tag,cls,text)=>{
    const el=doc.createElement(tag);
    el.className=cls;
    if(text!==undefined)el.textContent=String(text);
    return el;
  };
  function button(cls,label,handler){
    const el=element('button',cls,label);
    el.type='button';el.addEventListener('click',e=>{e.stopPropagation();handler(e);});
    return el;
  }
  function valid(v){
    const p=profile();
    return !!v&&view===v&&!hidden&&current()===v.scene&&p?.account===v.account&&p?.server===v.server;
  }
  function closeSheet(){
    if(!sheet)return;
    const old=sheet;sheet=null;old.el.remove();
    if(old.focus?.isConnected)old.focus.focus?.({preventScroll:true});
  }
  function openSheet(v,cls,title){
    closeSheet();
    window.BoxGame?.closePanels?.();window.BoxGame?.stop?.();
    const el=element('div','voyage-sheet scene-extra scene-decoration');
    const panel=element('section','voyage-panel '+cls);
    panel.setAttribute('role','dialog');panel.setAttribute('aria-label',title);
    panel.setAttribute('aria-modal','true');
    const close=button('voyage-close','×',closeSheet);
    close.setAttribute('aria-label','关闭');
    const state=sheet={el,panel,focus:doc.activeElement,owner:v};
    el.addEventListener('click',e=>{e.stopPropagation();if(e.target===el)closeSheet();});
    el.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.stopPropagation();closeSheet();}
      if(e.key==='Tab'){
        const items=[...panel.querySelectorAll('button:not([disabled])')];
        const index=items.indexOf(doc.activeElement),step=e.shiftKey?-1:1;
        e.preventDefault();items[(index+step+items.length)%items.length]?.focus();
      }
    });
    el.append(panel);panel.append(close,element('h2','',title));byId('mapContainer').append(el);
    close.focus({preventScroll:true});return state;
  }
  function owned(item){return profile()?.inventory?.caps?.find(row=>[item,gear[item][1]].includes(String(row[0])));}
  function rent(item,confirm=false){
    const v=view;
    if(!valid(v)||v.scene!=='matou'||!Object.hasOwn(gear,item))return;
    const [name]=gear[item],existing=owned(item);
    const isRing=item==='swim',worn=existing&&profile()?.outfit?.hat===String(existing[0]);
    const title=existing?name:isRing?'欢迎租用呼啦救生圈！':confirm?'租借':'出租鲨鱼帽';
    const modal=openSheet(v,'voyage-rent '+(isRing?'is-ring':'is-shark'),title);
    modal.panel.dataset.step=existing?'owned':isRing||confirm?'order':'about';
    const {panel}=modal;
    const inside=element('div','voyage-rent-body');
    panel.append(inside);
    if(!isRing)panel.append(element('span','voyage-shark-icon'));
    if(!isRing&&!confirm&&!existing){
      inside.append(element('p','','为了小盒子们的安全，进入马里亚纳之前，请戴上鲨鱼帽！'),
        element('p','voyage-rent-price','租　　金：50 盒币/天\n最长租期：7 天'),
        button('voyage-primary','租借',()=>{if(sheet===modal&&valid(v))rent(item,true);}));
      return;
    }
    let days=1,requestId='',busy=false;
    const status=element('p','voyage-rent-status');status.setAttribute('role','status');
    const submit=button('voyage-primary',existing?(worn?'知道了':'戴上'):isRing?'租用':'确定',order);
    const dec=button('','◀',()=>adjust(-1)),inc=button('','▶',()=>adjust(1));
    dec.setAttribute('aria-label','减少一天');inc.setAttribute('aria-label','增加一天');
    const value=element('strong',''),cost=element('strong','');
    function adjust(n){
      if(busy)return;
      days=Math.max(1,Math.min(7,days+n));requestId='';
      value.textContent=String(days);cost.textContent=String(50*days);
      dec.disabled=days===1;inc.disabled=days===7;status.textContent='';
    }
    if(existing){
      inside.append(element('p','',worn?'你已经戴上'+name+'啦！':'背包里已有'+name+'，不用再付盒币。'));
      if(existing[4]==='quay-rental-v1')inside.append(element('p','voyage-rent-price','到期：'+new Date(existing[3]).toLocaleString('zh-CN',{hour12:false})));
    }else{
      if(isRing)inside.append(element('p','','有救生圈就能登上哒哒号\n去恐龙岛了！赶快租一个吧！\n一天 50 盒币，最长租期 7 天！'));
      const row=element('div','voyage-stepper',isRing?'租借天数：':'我要租用：');
      row.append(dec,value,inc,'天');
      const price=element('div','voyage-due',isRing?'支付租金：':'需支付租金：');
      price.append(cost,' 盒币');
      inside.append(row,price);adjust(0);
    }
    inside.append(status,submit);
    async function order(){
      if(busy||sheet!==modal||!valid(v))return;
      if(worn){closeSheet();return;}
      busy=true;submit.disabled=dec.disabled=inc.disabled=true;
      const live=()=>valid(v)&&sheet===modal;
      try{
        if(!window.BoxOnline?.ready)throw Error('码头正在连接，请稍后再试。');
        await window.BoxOnline.ensureSceneProfile({isCurrent:live});
        if(!live())return;
        if(existing){
          if(!await window.BoxGame.equipHat(String(existing[0])))throw Error('请等上一件装扮穿戴好。');
          if(live())closeSheet();return;
        }
        if(owned(item))return rent(item);
        requestId=requestId||globalThis.crypto?.randomUUID?.()||'quay_'+Date.now()+'_'+Math.random().toString(36).slice(2);
        const data=await window.BoxAPI.request('/api/quay/rent',{method:'POST',body:{item,days,requestId},adoptProfile:false});
        if(!valid(v))return;
        if(data.profile?.account!==v.account||data.profile?.server!==v.server)throw Error('请打开背包查看最新租借结果。');
        window.BoxAPI.adopt(data.profile);
        if(!live())return;
        const received=owned(item);
        if(!received||data.rental?.item!==item||data.rental?.days!==days||data.rental?.price!==days*50)throw Error('请打开背包查看最新租借结果。');
        const result=isRing?'租用成功啦！':'租借成功';
        panel.querySelector('h2').textContent=result;panel.setAttribute('aria-label',result);
        panel.dataset.step='success';
        const equipped=profile().outfit?.hat===String(received[0]);
        const line=equipped?(isRing?'呼啦救生圈\n已经帮你穿上了！\n快跟伙伴们\n一起向恐龙岛出发吧！':
          '恭喜你！租借成功！\n已经帮你穿上鲨鱼帽了，\n脱下后鲨鱼帽就在背包里哦！'):name+'已放入背包。';
        const receipt=element('p','voyage-rent-receipt',line);
        receipt.setAttribute('role','status');inside.replaceChildren(receipt);
        if(!isRing||data.replayed)inside.append(element('p','voyage-rent-price',data.replayed?
          '到期：'+new Date(received[3]).toLocaleString('zh-CN') :days+' 天后系统将自动收回鲨鱼帽。'));
        if(isRing)inside.append(button('voyage-primary','知道了',closeSheet));
        panel.querySelector(isRing?'.voyage-primary':'.voyage-close').focus({preventScroll:true});
      }catch(error){
        if(!live())return;
        busy=false;submit.disabled=false;dec.disabled=days===1;inc.disabled=days===7;
        status.textContent=error.message||'请稍后再试。';
      }
    }
  }
  function chart(){
    const v=view;
    if(!valid(v))return;
    if(v.scene==='dada'&&(!v.poster.hidden||v.state?.phase==='lost'))return;
    const {panel}=openSheet(v,'voyage-chart','恐龙岛航线');
    const stamps=element('div','voyage-trail');
    for(const [key,name] of [['matou','码头'],['dada','哒哒号'],['beach','海滩'],['dinosaur','恐龙岛']]){
      const node=element('div','voyage-stamp '+(key===v.scene?'is-here':''),name);
      node.style.setProperty('--scene','url("/map/'+key+'.jpg")');stamps.append(node);
    }
    panel.append(stamps,element('p','','登船前先在码头租借或戴上救生圈。开船后航行 5 分钟，靠岸后从海滩前往恐龙岛。'),
      element('p','','章鱼出没：6:00 – 24:00。大家轮流或一起点绿色摇柄，鸣响汽笛赶走章鱼！船舱破损就会返回码头。'),
      button('voyage-primary','知道了',closeSheet));
  }
  // The instrument opens the parchment, not a portal. The helm still explains
  // the rules. Never grant a landing from an illustration or a local timer.
  function islandChart(){
    const v=view;
    if(!valid(v)||v.scene!=='dada'||['warning','lost','arrived'].includes(v.state?.phase))return;
    const modal=openSheet(v,'voyage-island-chart','恐龙岛航线');
    const {panel}=modal;
    const map=element('img','voyage-island-map');
    map.alt='航线古图：沿着树林上方的虚线，绕过翼龙，抵达恐龙岛。';
    const status=element('div','voyage-chart-hint','正在展开航线图…');
    status.setAttribute('role','status');
    const live=()=>sheet===modal&&valid(v);
    map.onload=()=>{
      if(!live())return;
      status.textContent='';panel.classList.add('is-unrolled');
    };
    map.onerror=()=>{if(live())chart();};
    panel.append(map,status);
    for(const [key,name,hint] of [
      ['trees','出发地','请在码头戴好救生圈，登船后和伙伴们一起等开船。'],
      ['wings','海上探险','遇到章鱼，点右下绿色手柄鸣笛！合力获胜得黄药水，海滩开箱取宝石。'],
      ['island','恐龙岛','抵达海滩后，跟着路标前往恐龙岛。']
    ]){
      const show=()=>{if(live())status.textContent=hint;};
      const hot=button('voyage-chart-stop '+key,'',show);
      hot.setAttribute('aria-label',name);hot.addEventListener('focus',show);
      hot.addEventListener('mouseenter',show);panel.append(hot);
    }
    map.src='UI/voyage/island-chart-v1.webp';
  }
  function dock(v){
    const sign=button('voyage-timetable scene-extra','连接码头中…',()=>window.BoxQuay.board());
    const label=button('voyage-instructions scene-extra','乘船须知',chart);
    v.layer.append(sign,label);v.sign=sign;
  }
  function animate(el,keyframes,duration=420){
    if(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)el?.animate?.(keyframes,{duration,easing:'ease-out'});
  }
  function say(v,line,duration=3600,voice='sailor'){
    clearTimeout(v.speech);
    v.talk.dataset.voice=voice;
    v.talk.textContent=line;v.talk.hidden=false;
    if(duration)v.speech=setTimeout(()=>{if(valid(v))v.talk.hidden=true;},duration);
  }
  function turnHandle(v){
    // The crank pivots at the elbow. Counter-rotate the free grip so it
    // stays parallel to the spindle instead of orbiting the whole machine.
    v.lastTurn=performance.now();
    const spin=sign=>[90,450].map(angle=>({transform:'rotate('+sign*angle+'deg)'}));
    animate(v.handle,spin(1),860);
    animate(v.grip,spin(-1),860);
    animate(v.puff,[{opacity:0,transform:'translate(0,0) scale(.4)'},{opacity:1,offset:.35},{opacity:0,transform:'translate(-64px,-34px) scale(1.2)'}],850);
  }
  // The city passes behind all four panes only once. Start at ship time:
  // rejoining a minute into the crossing must not replay the departure.
  function horizon(v,s){
    const pic=v.picture;
    if(!pic)return;
    const elapsed=s?.serverTime-s?.departure;
    if(s?.phase!=='sailing'||!(elapsed>=0&&elapsed<30000)){
      if(!v.leaving)return;
      pic.classList.remove('voyage-departing');
      pic.style.setProperty('--voyage-offset','');
      v.leaving=false;
    }else if(!v.leaving){
      pic.style.setProperty('--voyage-offset',-elapsed+'ms');
      pic.classList.add('voyage-departing');v.leaving=true;
    }
  }
  function soundHorn(){
    const v=view;
    if(!valid(v)||v.scene!=='dada')return;
    const s=v.state,time=performance.now();
    if(v.reconnecting)return;
    if(!s||!window.BoxOnline?.ready){say(v,'正在连接哒哒号，请稍等。');return;}
    if(time<v.cooldown||['warning','lost','arrived'].includes(s.phase))return;
    if(s.phase==='battle'&&!window.BoxOnline.soundHorn(s.id)){say(v,'汽笛还在连接，请再试一次。');return;}
    v.cooldown=time+1100;
    if(s.phase==='battle')v.call.hidden=true;
    window.BoxAudio?.playEffect?.('ship-horn',{volume:0.4});
    turnHandle(v);
    if(s.phase==='boarding')say(v,'开船后遇到大章鱼，大家就一起摇动绿色手柄吧！');
  }
  function meter(v,side,label){
    const bar=element('div','voyage-bar '+side+' scene-extra');
    bar.tabIndex=0;bar.setAttribute('role','meter');bar.setAttribute('aria-label',label);
    bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');
    const fill=element('i',''),name=element('b','');
    name.setAttribute('aria-hidden','true');
    bar.addEventListener('click',e=>{e.stopPropagation();bar.focus({preventScroll:true});});
    bar.append(fill,name);v.battle.append(bar);
    let last;
    return hp=>{
      if(hp===last)return;
      last=hp;bar.setAttribute('aria-valuenow',String(hp));
      fill.style.width=hp+'%';name.textContent=label+' '+hp+'%';
    };
  }
  function cabin(v){
    v.picture=byId('mapPic');
    const captain=button('voyage-captain scene-extra','闪电又又',()=>{
      if(!valid(v)||!v.poster.hidden||v.state?.phase==='lost')return;
      const stats=v.state?.phase==='battle'?'哒哒号 '+v.state.shipHp+'%　章鱼海霸王 '+v.state.monsterHp+'%\n':'';
      say(v,stats+'章鱼最怕汽笛声，快点机器右下方的绿色手柄！');
    });
    const helm=button('voyage-helm scene-extra','',chart);helm.setAttribute('aria-label','乘船须知');
    const notice=button('voyage-sign scene-extra','章鱼出没',chart);
    notice.append(element('span','','6:00 - 24:00'));
    const watch=element('img','voyage-watch');watch.alt='';watch.hidden=true;
    watch.onload=()=>{watch.hidden=false;};watch.src='UI/voyage/watch-v1.webp';notice.append(watch);
    v.clock=element('div','voyage-clock','连接中…');
    v.clock.setAttribute('role','timer');
    v.talk=element('div','voyage-talk');v.talk.hidden=true;v.talk.setAttribute('role','status');
    v.puff=element('span','voyage-puff','嘟——');v.puff.setAttribute('aria-hidden','true');
    v.battle=element('div','voyage-fight');v.battle.hidden=true;
    v.monster=meter(v,'red','章鱼海霸王');v.ship=meter(v,'green','哒哒号');
    v.call=element('div','voyage-call','点绿色手柄，齐鸣汽笛！');v.battle.append(v.call);
    v.poster=element('div','voyage-poster');v.poster.hidden=true;v.poster.setAttribute('role','status');
    v.poster.addEventListener('click',event=>event.stopPropagation());
    v.glass=element('div','voyage-glass');v.glass.setAttribute('aria-hidden','true');
    for(const css of ['small','main-1','main-2']){
      const port=element('div','voyage-port '+css);
      if(css!=='small')port.append(element('i',''));
      v.glass.append(port);
    }
    v.layer.append(v.glass,captain,helm,notice,v.clock,v.puff,v.battle,v.talk,v.poster);
    byId('dadaMin').textContent='–';
    const horn=byId('dadaHorn');
    horn.setAttribute('aria-label','摇动绿色手柄，鸣响汽笛');
    v.handle=element('span','voyage-handle');v.grip=element('i','');
    v.handle.append(v.grip);horn.replaceChildren(element('span','voyage-spindle'),v.handle);
    v.lastTurn=-Infinity;
    const exit=button('voyage-disembark scene-extra','下船',()=>window.BoxQuay.land('matou'));
    v.layer.append(exit);v.exit=exit;
    v.check=setInterval(()=>{
      if(!valid(v)||v.state?.phase==='arrived')return;
      if(performance.now()-v.last>5500&&!v.reconnecting){
        v.reconnecting=true;say(v,'正在重新连接航班… 也可以点右侧的「下船」回码头。',0);v.exit.hidden=false;
      }
    },1500);
  }
  function poster(v,lost){
    const still=element('img','voyage-cue');
    const label=lost?'很遗憾，战斗失败，\n下次我们一定要更努力！':'不好，大章鱼来了！\n团结起来，迎战章鱼！';
    v.poster.replaceChildren(element('strong','',label),still);
    byId('sceneTooltip')?.remove();
    v.poster.hidden=false;
    // Keep the live text and the drawn fallback until this particular clip
    // loads. Late image events must not reopen a dismissed or expired cue.
    still.hidden=true;still.alt='';
    still.onload=()=>{
      if(!valid(v)||v.poster.hidden||!v.poster.contains(still))return;
      still.hidden=false;
      if(!lost)v.poster.append(element('span','voyage-whirlpool'));
    };
    still.src='UI/voyage/'+(lost?'defeat':'warning')+'-v1.webp';
    if(!lost){
      const dismiss=button('','×',()=>{v.poster.hidden=true;});
      dismiss.setAttribute('aria-label','关闭预警');v.poster.append(dismiss);
    }
  }
  function renderCabin(v,s,old){
    horizon(v,s);
    if(s.phase==='arrived'){
      if(old?.phase==='arrived')return;
      closeSheet();clearTimeout(v.speech);
      v.poster.hidden=v.battle.hidden=v.talk.hidden=v.exit.hidden=true;
      v.layer.dataset.phase='arrived';
      byId('dadaHorn')?.classList.remove('is-needed');
      window.BoxQuay.land(s.destination);return;
    }
    const changed=s.phase!==old?.phase;
    const boarding=s.phase==='boarding',fighting=s.phase==='battle',lost=s.phase==='lost';
    const minutes=Math.max(1,Math.ceil(((boarding?s.departure:s.arrival)-s.serverTime)/60000));
    const min=byId('dadaMin');
    if(min.textContent!==String(minutes)||changed){
      min.textContent=String(minutes);
      v.clock.setAttribute('aria-label',(boarding?'距开船还有':'距到达还有')+minutes+'分钟');
    }
    v.exit.hidden=!boarding;
    if(changed){
      v.layer.dataset.phase=s.phase;
      v.clock.textContent=boarding?'距开船时间：':'距到达时间：';
      v.battle.hidden=!['battle','warning','lost'].includes(s.phase);
      clearTimeout(v.speech);v.talk.hidden=true;v.poster.hidden=true;v.poster.replaceChildren();
      v.cooldown=0;v.call.hidden=!fighting||s.horns>0;
      byId('dadaHorn')?.classList.toggle('is-needed',fighting);
      if(s.phase==='sailing')window.BoxAudio?.playEffect?.('ship-horn');
      if(s.phase==='warning'||lost){closeSheet();poster(v,lost);}
      if(fighting){
        closeSheet();say(v,'哇塞，小盒子们看起来多美味啊！\n我章鱼海霸王的口水，都忍不住流下来了～～',3600,'monster');
      }
      if(s.phase==='won'){
        window.BoxAudio?.playEffect?.('win');
        const gift=s.seaReward;
        say(v,gift?(gift.potion?'赶跑章鱼，黄药水 +1！到海滩开宝箱领宝石。':'背包满了！腾出空位后到海滩宝箱领黄药水和宝石。'):
          '太棒了！大家齐心协力赶跑了章鱼，继续向恐龙岛出发！',6500);
      }
    }
    if(!v.battle.hidden){
      v.monster(s.monsterHp);v.ship(s.shipHp);
      v.glass.dataset.cracks=s.shipHp<=45?'2':s.shipHp<=65?'1':'0';
      v.glass.dataset.right=s.shipHp<=15?'3':s.shipHp<=30?'2':s.shipHp<=45?'1':'0';
    }
    if(fighting&&old?.phase==='battle'){
      if(s.shipHp<old.shipHp)animate(v.glass,[{transform:'translate(0)'},{transform:'translate(-3px,3px)'},{transform:'translate(2px,-2px)'},{transform:'translate(0)'}],330);
      // A fleet echo animates the crank, never another blow or sound.
      if(s.horns>old.horns&&performance.now()-v.lastTurn>=1000)turnHandle(v);
      if((s.horns>old.horns&&Math.floor(old.horns/10)!==Math.floor(s.horns/10))||
        (s.horns>0&&Math.ceil(s.shipHp/15)<Math.ceil(old.shipHp/15))){
        say(v,'啊～～不要发出这种声音！！\n我要进入船舱，撕裂你们！！！',3200,'angry');
      }
    }
    if(lost&&s.deadline-s.serverTime<5000&&!v.poster.hidden){
      v.poster.hidden=true;say(v,'哈哈哈，你们这群小屁孩居然敢跟我斗！\n你们还太嫩了！记住，我还会等你们来的！',0,'angry');
    }
  }
  function receive({server,scene,state:s}){
    const v=view;
    if(!valid(v)||v.scene!==scene||v.server!==server||!Number.isSafeInteger(s?.serverTime)||s.serverTime<v.state?.serverTime)return;
    if(v.scene==='dada'&&(!Number.isSafeInteger(s.id)||v.state&&v.state.id!==s.id))return;
    const old=v.state;v.state=s;v.last=performance.now();
    if(v.reconnecting){v.reconnecting=false;v.talk.hidden=true;}
    if(v.scene==='matou'){
      const ship=byId('dada');
      const minutes=Math.max(1,Math.ceil((s.departure-s.serverTime)/60000));
      const text=s.available?s.departure?'距开船还有 '+minutes+' 分钟':'船已到达，请上船。':'距下一班开船还有 '+minutes+' 分钟';
      if(text!==v.timetable){
        v.timetable=text;v.sign.setAttribute('aria-label',text);
        if(s.departure)v.sign.replaceChildren(element('span','',s.available?'距开船还有':'距下一班开船还有'),element('strong','',minutes),' 分钟');
        else v.sign.textContent=text;
      }
      if(ship)ship.hidden=!s.available;
    }else renderCabin(v,s,old);
  }
  function dispose(){
    closeSheet();if(!view)return;
    horizon(view,null);clearTimeout(view.speech);clearInterval(view.check);view.layer.remove();view=null;
  }
  function mount(){
    dispose();
    const p=profile(),scene=current(),container=byId('mapContainer');
    if(hidden||!container||!p?.account||!['matou','dada'].includes(scene))return;
    const layer=element('div','voyage-layer scene-decoration');
    const v=view={layer,scene,server:p.server,account:p.account,last:performance.now(),cooldown:0};
    container.append(layer);if(scene==='matou')dock(v);else cabin(v);
  }
  function canBoard(){
    const v=view;
    if(!valid(v)||v.scene!=='matou')return false;
    if(!window.BoxOnline?.ready||!v.state){message('码头正在连接，请稍后再试。');return false;}
    if(!v.state.available){message(v.timetable+'，请稍后登船。');return false;}
    return true;
  }
  function returnToDock(reason){
    const v=view;if(!valid(v)||v.scene!=='dada'||v.returning)return;
    v.returning=true;closeSheet();
    if(window.BoxQuay.land('matou'))message(reason||'请从码头重新登船。');
  }
  function handleHotspot(id){
    if(current()==='matou'&&['getSwimCap','getSharkCap'].includes(id)){rent(id==='getSwimCap'?'swim':'shark');return true;}
    if(current()==='dada'&&['dadaHorn','dadaSea','dadaMin'].includes(id)){if(id==='dadaHorn')soundHorn();else islandChart();return true;}
    return false;
  }
  window.addEventListener('box:scenechanged',mount);
  window.addEventListener('box:profile',()=>{if(view&&!valid(view))dispose();});
  window.addEventListener('box:logout',dispose);
  window.addEventListener('pagehide',()=>{hidden=true;dispose();});
  window.addEventListener('pageshow',e=>{if(e.persisted){hidden=false;mount();}});
  window.BoxVoyage={receive,rent,handleHotspot,canBoard,returnToDock,get remainingMs(){
    const s=view?.state;return s?.deadline?Math.max(0,s.deadline-s.serverTime-(performance.now()-view.last)):0;
  }};
})();
