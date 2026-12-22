/* E1 23:13: the two-player controls are distinct from the local practice
 * sandbox. The socket owns turns, draw limits, timeouts and consent. */
(function(root){
  'use strict';
  const images={dropBaby:'UI/companions/episode2/water-idle-with-ring-v2.png',numbMonkey:'map/spirit/numbMonkey.png',
    seedBaby:'map/spirit/seedBaby.png',thunderMice:'map/spirit/thunderMice.png'};
  const greetings={clap:'击掌',spin:'转圈',hug:'抱抱'};
  const create=(tag,css,text)=>{
    const el=document.createElement(tag);el.className=css;
    if(text!=null)el.textContent=String(text);
    return el;
  };
  let state=null,layer=null,clock=null,waiting=null,timeout=null,toast=null,toastTimer=null,originFocus=null;
  function current(){return root.BoxGame?.profile||root.BoxAPI?.getProfile?.();}
  function cancelWait(){clearTimeout(timeout);timeout=null;waiting=null;}
  function reset(){
    clearInterval(clock);clock=null;clearTimeout(toastTimer);toast?.remove();toast=null;
    cancelWait();state=null;layer?.remove();layer=null;
    if(originFocus?.isConnected)originFocus.focus?.();
    originFocus=null;
  }
  function notice(text){
    clearTimeout(toastTimer);toast?.remove();
    toast=create('p','spair-notice',text);toast.setAttribute('role','status');
    document.body.append(toast);toastTimer=setTimeout(()=>{toast?.remove();toast=null;},3400);
  }
  function send(body){
    if(waiting)return false;
    if(!root.BoxOnline?.pairSpirit?.(body)){notice('还没有连上场景，请稍后再试。');return false;}
    waiting=body;
    timeout=setTimeout(()=>{
      cancelWait();notice('没有收到回应，请稍后再试。');
    },5500);
    return true;
  }
  function invite(mode,target,targetInstance){
    if(state?.phase==='finished')reset();
    if(state||waiting){notice('请先结束当前的精灵互动。');return false;}
    const senderInstance=current()?.spiritInstance;
    if(!senderInstance){notice('请先在精灵背包里选一只精灵跟随你。');return false;}
    if(!['meet','duel'].includes(mode)||!targetInstance||target===current()?.account)return false;
    return send({op:'invite',mode,target,targetInstance,senderInstance});
  }
  function portrait(f){
    const img=create('img','spair-portrait');
    img.alt=f.name;img.draggable=false;
    const art=root.BoxCompanions?.formArt?.(f);
    if(!art&&f.id==='dropBaby')img.classList.add('spair-water');
    img.src=art||images[f.id];
    return img;
  }
  function meter(el,f,key,max,title){
    const line=create('div','spair-meter spair-'+key);
    const fill=create('i','spair-fill');fill.style.width=Math.max(0,Math.min(100,f[key]*100/f[max]))+'%';
    line.append(fill,create('b','',title+' '+f[key]+' / '+f[max]));el.append(line);
  }
  function render(p){
    clearInterval(clock);
    const wasPlaying=layer?.className.includes('spair-playing');
    layer?.remove();
    const mine=p.self,other=1-mine,duel=p.mode==='duel',request=p.phase==='request',ended=p.phase==='finished';
    const meetTip=p.meetXp===10?'本地规则 · 每对好友每日首次联谊，各得 10 经验。':
      p.meetXp===0?'今天已一起领过经验，仍可打招呼。':'和好友联谊可一起得经验，这次只打招呼。';
    const name=duel?'精灵切磋':'精灵联谊',peer=p.fighters[other];
    layer=create('div',request?'spair-invite':'spair-playing');
    const panel=create('section','spair-panel');
    const buttons=create('div','spair-actions'),timer=create('span','spair-time');
    panel.setAttribute('role','dialog');panel.setAttribute('aria-label',name+(request?'邀请':''));
    if(!request){panel.setAttribute('aria-modal','true');panel.tabIndex=-1;}
    function button(label,fn,style='',disabled=false){
      const el=create('button','spair-button '+style,label);el.type='button';el.disabled=disabled;
      el.addEventListener('click',()=>{if(state===p&&!disabled&&el.isConnected!==false)fn();});buttons.append(el);
    }
    function leave(){
      if(ended)reset();
      else send({op:'cancel',id:p.id});
    }
    function play(move){send({op:'play',id:p.id,turn:p.turn,move});}
    layer.append(panel);
    for(const event of ['click','pointerdown','mousedown'])layer.addEventListener(event,e=>e.stopPropagation());
    layer.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();leave();}
      else if(!request&&event.key==='Tab'){
        const controls=Array.from(panel.querySelectorAll('button:not(:disabled)'));
        if(!controls.length)return;
        if(event.shiftKey&&[panel,controls[0]].includes(document.activeElement)){
          event.preventDefault();controls.at(-1).focus();
        }else if(!event.shiftKey&&document.activeElement===controls.at(-1)){
          event.preventDefault();controls[0].focus();
        }
      }
    });
    const header=create('header','spair-head',name);
    if(!ended)header.append(timer);
    panel.append(header);
    if(request){
      const inviteText=mine===1?peer.owner+' 带着 '+peer.name+' 邀请你'+(duel?'切磋！':'联谊！'):'正在等 '+peer.owner+' 回应…';
      const line=create('div','spair-summary');line.append(portrait(peer),create('strong','',inviteText));
      line.setAttribute('role','status');
      panel.append(line,create('p','spair-tip',duel?'胜方精灵得 50 经验，生命和魔法不扣。':meetTip));
      if(mine===1)button('接受',()=>send({op:'accept',id:p.id}));
      button(mine===1?'婉拒':'撤回邀请',leave,'spair-soft');
    }else{
      const arena=create('div','spair-arena');
      if(ended&&!duel)arena.classList.add('spair-greeting');
      if(duel)arena.append(create('strong','spair-vs','VS'));
      else arena.append(create('strong','spair-heart','♥'));
      for(const i of [mine,other]){
        const f=p.fighters[i],side=create('div','spair-player');
        side.classList.add(i===mine?'spair-mine':'spair-peer');
        const last=p.log?.at(-1);
        if(last)side.classList.add(last.actor===i?(last.move==='heal'?'spair-heal':'spair-step'):last.move==='heal'?'spair-wait':'spair-hit');
        const caption=create('b','spair-owner',i===mine?'我':f.owner);
        caption.title=f.owner;
        const badge=create('span','spair-caption',f.name+'  Lv'+(f.level??'—'));
        const body=create('div','spair-figure');
        if(!duel&&ended){
          const gesture=p.choices?.[i];
          if(Object.hasOwn(greetings,gesture)){
            body.classList.add('spair-'+gesture);
            body.append(create('span','spair-gesture',greetings[gesture]));
          }
        }
        body.append(portrait(f));side.append(caption,body,badge);
        if(duel){meter(side,f,'hp','maxHp','生命');meter(side,f,'mp','maxMp','魔法');}
        arena.append(side);
      }
      panel.append(arena);
      const line=create('p','spair-turn');
      line.setAttribute('role','status');panel.append(line);
      if(duel){
        const history=create('div','spair-history');
        for(const item of p.log)history.append(create('p','',(item.actor===mine?'我方':'对方')+' · '+item.note));
        if(!p.log.length)history.append(create('p','','速度快的精灵先出招。每回合 30 秒，30 回合平局。'));
        panel.append(history);
      }
      if(ended){
        line.textContent=p.winner==null?p.message:p.winner===mine?'切磋结束，你赢了！':'切磋结束，对方获胜！';
        button('知道了',reset);
      }else if(duel){
        const me=p.fighters[mine],blocked=p.actor!==mine;
        line.textContent='第 '+p.turn+' 回合  ·  '+(blocked?'等对方出招':'轮到你啦！');
        button('普通攻击',()=>play('attack'),'',blocked);
        button(me.skill+' · 12',()=>play('element'),'',blocked||me.mp<12);
        button('生命恢复 · 15',()=>play('heal'),'',blocked||me.mp<15||me.hp>=me.maxHp);
      }else if(p.choice){
        line.textContent='你选了「'+greetings[p.choice]+'」，等对方打招呼…';
      }else{
        line.textContent='选个动作，看看你们有没有默契！';
        for(const [move,label]of Object.entries(greetings))button(label,()=>play(move));
      }
      if(!ended)button('退出',leave,'spair-soft');
      const r=p.reward;
      const greeting=!duel&&p.winner==null&&p.meetXp===10&&r?.xp===10&&p.choices?.length===2&&
        p.choices.every(key=>Object.hasOwn(greetings,key))&&p.choices[mine]===p.choice;
      if(ended&&(greeting||(duel&&p.winner===mine&&r?.xp===50))&&r.fromLevel===p.fighters[mine].level&&
          Number.isSafeInteger(r.level)&&r.level>=r.fromLevel&&r.level<=r.fromLevel+1){
        const earned=create('p','spair-earned',greeting?'两只精灵各得 '+r.xp+' 经验':p.fighters[mine].name+'  经验 +'+r.xp);
        if(r.level>r.fromLevel)earned.append(create('strong','','升到 Lv'+r.level+' 啦！'));
        earned.setAttribute('role','status');panel.append(earned);
      }else{
        const tip=ended?'本场消耗的生命和魔法不会扣除。':'胜方精灵得 50 经验，平局或退出无奖励。';
        panel.append(create('p','spair-tip',duel?tip:ended&&p.meetXp===10?'请在精灵背包核对本次联谊。':meetTip));
      }
    }
    panel.append(buttons);
    document.body.append(layer);
    if(!request){
      if(!wasPlaying){originFocus=document.activeElement;root.BoxGame?.stop?.();}
      panel.focus?.({preventScroll:true});
    }
    if(!ended){
      const until=Date.now()+Math.max(0,p.expiresAt-p.serverTime);
      const tick=()=>{
        if(state!==p)return;
        const left=until-Date.now();
        timer.textContent=Math.max(0,Math.ceil(left/1000))+' 秒';
        if(left < -3500){reset();notice('已超过等待时间。');}
      };
      tick();clock=setInterval(tick,250);
    }
  }
  function receive(p){
    if(!p||p.account!==current()?.account||p.type!=='spirit-pair')return;
    if(p.phase==='error'){cancelWait();notice(p.message);return;}
    if(state&&p.id!==state.id&&!(p.phase==='request'&&state.phase==='finished'))return;
    if(p.phase==='cancelled'){
      if(state?.id===p.id){reset();notice(p.message);}
      return;
    }
    if(!p.id||!['meet','duel'].includes(p.mode)||!['request','play','finished'].includes(p.phase)||
        ![0,1].includes(p.self)||!Array.isArray(p.fighters)||p.fighters.length!==2||
        p.fighters.some(f=>!f||!Object.hasOwn(images,f.id)&&!root.BoxCompanions?.isFighter?.(f.id))||!Number.isFinite(p.serverTime)||!Number.isFinite(p.expiresAt))return;
    if(state?.id===p.id&&(p.turn<state.turn||state.phase==='finished'))return;
    if(state?.phase==='finished')reset();
    if(!state&&p.phase!=='request')return;
    if(waiting?.op!=='play'||p.mode!=='meet'||p.choice||p.phase==='finished')cancelWait();
    state=p;render(p);
  }
  root.BoxSpiritPairs={invite,receive,reset};
})(globalThis);
