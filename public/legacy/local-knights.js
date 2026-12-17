(function(root){
  'use strict';
  const doc=root.document,profile=()=>root.BoxAPI.getProfile();
  const names={'10186':'雷神•赤电','10187':'勇者•铁龙','10188':'天煞•邪牙'};
  const moves={slash:'破风斩',charge:'突进',guard:'架盾'};
  const rules='破风斩克突进，突进克架盾，架盾克破风斩。先得 2 分胜，最多 5 回合。';
  const scene=()=>root.BoxScenes?.current;
  let active=null,toast,noticeTimer,clock,timer,waiting=false;
  function node(tag,css,text){
    const el=doc.createElement(tag);el.className=css;
    if(text!=null)el.textContent=text;
    return el;
  }
  function button(text,fn,css=''){
    const b=node('button','iron-button '+css,text);
    b.type='button';b.addEventListener('click',e=>{
      e.stopPropagation();if(!b.disabled&&b.isConnected)fn();
    });
    return b;
  }
  function notice(text){
    toast?.remove();clearTimeout(noticeTimer);
    toast=node('p','iron-message',text);toast.setAttribute('role','status');
    doc.body.append(toast);noticeTimer=setTimeout(()=>toast?.remove(),3800);
  }
  function art(id,dir=0){
    const el=node('span','iron-art'),index=Math.min(dir,8-dir);
    el.setAttribute('aria-hidden','true');
    if(Object.hasOwn(names,id)){
      el.style.backgroundImage='url("UI/avatar/'+id+'.svg")';
      el.style.backgroundPosition=(index*25)+'% 50%';
      if(dir>4)el.style.transform='scaleX(-1)';
    }
    return el;
  }
  function reset(focus=false){
    const v=active;active=null;waiting=false;
    clearInterval(clock);clearTimeout(timer);clearTimeout(noticeTimer);
    v?.controller.abort();v?.layer.remove();toast?.remove();
    if(focus&&v?.opener?.isConnected)v.opener.focus({preventScroll:true});
  }
  function closeShop(){if(active?.kind==='shop'||active?.kind==='ask')reset();}
  function modal(kind,label,close,opener,small=false){
    reset();
    const layer=node('div','iron-layer'+(small?' iron-docked':'')),box=node('section','iron-box iron-'+kind);
    box.setAttribute('role','dialog');box.setAttribute('aria-label',label);
    if(!small)box.setAttribute('aria-modal','true');
    const title=node('h2','iron-title',label),body=node('div','iron-content');
    const exit=button('×',close,'iron-x');exit.setAttribute('aria-label','关闭'+label);
    const p=profile();
    const v=active={kind,layer,box,body,opener,exit,account:p.account,server:p.server,scene:scene(),
      controller:new AbortController()};
    box.append(title,body,exit);layer.append(box);doc.body.append(layer);
    for(const event of ['click','mousedown','pointerdown'])layer.addEventListener(event,e=>e.stopPropagation());
    layer.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(active!==v)return;
      if(e.key==='Escape'){e.preventDefault();close();}
      if(e.key==='Tab'&&!small){
        e.preventDefault();
        const buttons=[...box.querySelectorAll('button:not(:disabled)')];
        const i=buttons.indexOf(doc.activeElement);
        buttons[(i+(e.shiftKey?-1:1)+buttons.length)%buttons.length]?.focus({preventScroll:true});
      }
    });
    if(!small)exit.focus({preventScroll:true});
    return v;
  }
  function current(v){
    const p=profile();
    return v===active&&v.layer.isConnected&&p?.account===v.account&&p.server===v.server&&scene()===v.scene;
  }
  function group(...children){const el=node('div','iron-buttons');el.append(...children);return el;}
  function hint(text){const el=node('p','iron-note',text);el.setAttribute('role','status');return el;}
  function close(){reset(true);}
  function renderGear(v,message='',focus=''){
    const {suits,lease,minutes,version}=v.state,id=v.id,wear=profile()?.outfit?.hat;
    const choices=node('div','iron-rack');
    for(const row of suits){
      const tab=button('',()=>{
        v.id=row.id;v.dir=0;renderGear(v,'','[data-armor="'+row.id+'"]');
      },'iron-option');
      tab.dataset.armor=row.id;tab.setAttribute('aria-pressed',String(row.id===id));
      tab.setAttribute('aria-label',row.name);
      tab.append(art(row.id,row.id===id?v.dir:0),node('b','',row.name));
      if(lease?.id===row.id)tab.append(node('small','',wear===row.id?'穿戴中':'在背包'));
      choices.append(tab);
    }
    const turn=n=>{v.dir=(v.dir+8+n)%8;renderGear(v,message,n<0?'.iron-turn:first-child':'.iron-turn:last-child');};
    const views=group(button('◀',()=>turn(-1),'iron-turn'),
      node('b','iron-preview',['正面','右前','右侧','右后','背面','左后','左侧','左前'][v.dir]+' · '+names[id]),
      button('▶',()=>turn(1),'iron-turn'));
    views.firstChild.setAttribute('aria-label','上一方向');views.lastChild.setAttribute('aria-label','下一方向');
    const price='免费试用 '+minutes+' 分钟 · 每次一套 · 换装不延长时间';
    const detail=lease?names[lease.id]+' · '+new Date(lease.expiresAt).toLocaleString('zh-CN',{hour12:false})+' 自动归还':price;
    const act=(id)=>readShop(v,{id,version,account:v.account,server:v.server,previous:lease?.id||''});
    const actions=group();
    if(!lease||lease.id!==id){
      actions.append(button(lease?'免费换装':'免费租用并穿上',()=>act(id),'iron-primary'));
    }else if(wear!==id){
      actions.append(button('去背包穿上',()=>{
        close();doc.getElementById('backpack')?.click();
      },'iron-primary'));
    }
    if(lease)actions.append(button('归还装备',()=>act('')));
    actions.append(button(lease?.id===wear?'去找骑士':'离开柜台',close,lease?.id===wear&&lease.id===id?'iron-primary':''));
    const help=node('p','iron-guide','穿上装备，点同场的另一位铁腕骑士，再选「出招」发起切磋。');
    v.body.replaceChildren(help,choices,views,hint(message||detail),node('p','iron-info',message?detail:lease?price:'到期自动归还，脱下后可在背包的盒帽栏重新穿上。'),actions);
    if(focus)v.body.querySelector(focus)?.focus({preventScroll:true});
  }
  function inRoom(v){
    const online=root.BoxOnline;
    return online?.ready&&online.room?.scene===v.scene&&online.room.server===v.server;
  }
  // A map can be painted before its WebSocket presence. The counter GET
  // returns the canonical profile itself; do not race a second session read.
  function waitForRoom(v){
    if(inRoom(v))return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const signal=v.controller.signal;
      function finish(ok){
        clearTimeout(timeout);
        root.removeEventListener('box:room-ready',check);
        signal.removeEventListener('abort',abort);
        if(ok)resolve();else reject(Error('赛车场尚未连接，请稍后重新核对。'));
      }
      function abort(){finish(false);}
      function check(){
        if(signal.aborted||!current(v))abort();
        else if(inRoom(v))finish(true);
      }
      const timeout=setTimeout(abort,8000);
      root.addEventListener('box:room-ready',check);
      signal.addEventListener('abort',abort);check();
    });
  }
  async function readShop(v,body){
    if(!current(v)||v.busy)return;
    v.busy=true;
    const options={signal:v.controller.signal,adoptProfile:false};
    v.body.replaceChildren(hint(body?'正在核对装备…':'正在打开租用柜台…'));
    try{
      if(!body)await waitForRoom(v);
      if(!current(v))return;
      if(!inRoom(v))throw Error('请先连接赛车场，再重新核对装备。');
      const epoch=root.BoxOnline.sceneEpoch;
      const data=await root.BoxAPI.request('/api/knights'+(body?'/action':''),body?{...options,body,method:'POST'}:options);
      if(!current(v))return;
      const p=data.profile;
      if(!inRoom(v)||epoch!==root.BoxOnline.sceneEpoch||p?.account!==v.account||p.server!==v.server||p.scene!==v.scene||
          !Number.isSafeInteger(p.revision)||!Array.isArray(p.inventory?.caps)||
          data.suits?.length!==3||!data.suits.every(row=>names[row.id]===row.name)||!Number.isSafeInteger(data.version)||
          (body&&(data.version!==body.version+1||(data.lease?.id||'')!==body.id)))throw Error('装备状态待核对。');
      const stored=root.BoxAPI.adopt(p);
      if(!current(v))return;
      if(stored?.scene!==v.scene||stored.server!==v.server)throw Error('场景已改变，请重新核对装备。');
      const row=stored.inventory.caps.find(r=>r[4]==='track-rental-v1');
      if((row?.[0]||'')!==(data.lease?.id||'')||row?.[3]!==data.lease?.expiresAt)
        throw Error('租用状态有变化。');
      v.state=data;v.id=data.lease?.id||v.id||data.suits[0].id;
      renderGear(v,!body?'':!body.id?'装备已归还。':stored.outfit.hat===body.id?
        '已穿上'+names[body.id]+'，快找其他铁腕骑士切磋吧！':'这套装备已放入背包。');
    }catch(e){
      if(current(v))v.body.replaceChildren(hint(e.message||'暂时无法连接柜台。'),
        group(button('重新核对',()=>readShop(v),'iron-primary'),button('返回',close)));
    }finally{v.busy=false;}
  }
  function open(){
    if(scene()!=='raceTrack'||!profile()||active?.kind==='duel')return;
    const v=modal('shop','铁腕骑士',close,doc.getElementById('ironKnights'));
    v.dir=0;readShop(v);
  }
  function send(packet){
    if(waiting)return;
    if(!root.BoxOnline?.knight(packet)){reset();notice('场景连接已断开，请稍后再试。');return;}
    waiting=true;
    // The rival's ready event may arrive before our own acknowledgement.
    // Don't let a timeout resend a move. The arena still accepts cancellation.
    timer=setTimeout(()=>{waiting=false;notice('还在等候回复，可留在这里或结束切磋。');},5500);
  }
  function ask(peer){
    if(active?.kind==='duel'){notice('手上还有一场切磋。');return;}
    if(!peer.current())return;
    const p=profile(),armoured=Object.hasOwn(names,p.outfit.hat);
    const v=modal('ask',armoured?'约战铁腕骑士':'加入铁腕骑士',close,peer.hit);
    const info=armoured?'向 '+peer.name+' 发出切磋邀请？':'去 BOX 乐园赛车场租用铁腕骑士，加入战斗吧！';
    const btn=button(armoured?'发出邀请':scene()==='raceTrack'?'去租用':'去赛车场',()=>{
      if(!current(v)||!peer.current()||profile()?.outfit.hat!==p.outfit.hat){
        reset();notice('装备或场景已改变，请重新选择伙伴。');return;
      }
      if(armoured){
        send({op:'invite',target:peer.target,targetHat:peer.hatId});
      }else{
        reset();
        if(scene()==='raceTrack')open();
        else root.BoxGame.travelTo('raceTrack',{onReady:()=>{
          if(profile()?.account===v.account&&profile()?.server===v.server&&!active)open();
        }});
      }
    },'iron-primary');
    v.body.append(art(peer.hatId,7),hint(info),node('p','iron-info',armoured?rules:'已有装备也可到背包的盒帽栏穿上。'),
      group(btn,button('算了',close)));
    btn.focus({preventScroll:true});
  }
  function finish(p){
    if(active?.packet?.id!==p.id)return;
    if(p.phase==='finished'){close();return;}
    if(waiting){clearTimeout(timer);waiting=false;}
    send({op:'cancel',id:p.id});
  }
  function combatant(p,i,side){
    const who=p.fighters[i],nodeSide=node('section','iron-fighter '+side);
    nodeSide.dataset.armor=who.hat;
    const portrait=art(who.hat,side==='iron-me'?1:7);
    if(p.last)portrait.dataset.move=p.last.moves[i];
    nodeSide.append(node('b','',who.name),portrait,node('span','',names[who.hat]));
    return nodeSide;
  }
  function display(p){
    const me=p.self,them=1-me,request=p.phase==='invite',done=p.phase==='finished';
    const away=request&&me===1,expired=Date.now()+p.expiresAt-p.serverTime;
    const opener=active?.opener||doc.activeElement;
    const v=modal('duel',request?'铁腕骑士 · 约战':'铁腕骑士 · 切磋',()=>finish(p),opener,away);
    v.packet=p;
    const time=node('small','iron-time');
    const actions=group();
    if(!done){
      function count(){
        const left=expired-Date.now();
        time.textContent='剩 '+Math.max(0,Math.ceil(left/1000))+' 秒';
        if(left < -4000&&current(v)){reset();notice('本次等候已结束。');}
      }
      clock=setInterval(count,400);count();
    }
    if(request){
      const peer=p.fighters[them];
      const note=away?peer.name+' 邀你切磋。':'等 '+peer.name+' 接受邀请…';
      if(away)actions.append(button('应战',()=>send({op:'accept',id:p.id}),'iron-primary'));
      actions.append(button(away?'婉拒':'收回邀请',()=>finish(p)));
      v.body.append(art(peer.hat,7),hint(note),node('p','iron-info','双方同意才开始，不扣道具或盒币。'),time,actions);
      return;
    }
    const score=node('div','iron-score',p.score[me]+' : '+p.score[them]);
    const scoreTitle=done?p.winner===null?'平局':p.winner===me?'你赢了！':'下次再战':'第 '+p.turn+' 回合';
    const board=node('div','iron-arena');
    const mid=node('div','iron-middle');mid.append(node('strong','',scoreTitle),score,time);
    board.append(combatant(p,me,'iron-me'),mid,combatant(p,them,'iron-peer'));
    const last=p.last;
    const result=last?'上回合：'+moves[last.moves[me]]+' 对 '+moves[last.moves[them]]+'，'+
        (last.winner===null?'平手':last.winner===me?'你得 1 分':'对方得 1 分'):'选好后双方同时亮招。';
    const prompt=done?'切磋结束，不增减盒币和道具。':p.mine?'已选'+moves[p.mine]+'，等对方亮招。':
      p.peerReady?'对方已经选好了，轮到你出招！':'请选一招。';
    if(done)actions.append(button('返回场景',close,'iron-primary'));
    else{
      for(const [move,name] of Object.entries(moves)){
        const b=button(name,()=>send({op:'play',id:p.id,turn:p.turn,move}),'iron-'+move);
        b.disabled=!!p.mine;actions.append(b);
      }
      actions.append(button('退出切磋',()=>finish(p)));
    }
    v.body.append(board,node('p','iron-round',result),hint(prompt),actions,node('p','iron-info',rules));
    actions.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  }
  function receive(p){
    if(!p||p.type!=='knight'||p.account!==profile()?.account||scene()!==p.scene||p.server!==profile()?.server)return;
    const old=active?.packet;
    if(p.phase==='error'){clearTimeout(timer);waiting=false;notice(p.message);return;}
    if(p.phase==='cancelled'){
      if(old?.id===p.id){reset(true);notice(p.message);}
      return;
    }
    if(!['invite','play','finished'].includes(p.phase)||!Array.isArray(p.fighters)||p.fighters.length!==2||
       !p.fighters.every(row=>Object.hasOwn(names,row.hat))||![0,1].includes(p.self))return;
    if(p.phase!=='invite'&&(!old||old.id!==p.id))return;
    if(p.phase==='invite'&&active?.kind==='shop'){
      root.BoxOnline.knight({op:'cancel',id:p.id});notice('你正在挑选装备，已谢绝这次邀请。');return;
    }
    if(old?.id===p.id&&p.phase==='play'&&p.turn===old.turn&&p.peerReady&&!p.mine&&waiting)return;
    display(p);
  }
  function sync(){
    const v=active;if(!v)return;
    if(!current(v)){reset();return;}
    if(v.kind==='shop'&&v.state&&!v.busy){
      const row=profile().inventory.caps.find(r=>r[4]==='track-rental-v1'),lease=v.state.lease;
      if(row?.[0]!==lease?.id||row?.[3]!==lease?.expiresAt){
        v.state=null;v.body.replaceChildren(hint('装备已到期或有变化。'),group(button('重新核对',()=>readShop(v),'iron-primary')));
      }
    }
  }
  root.addEventListener('box:profile',sync);
  for(const name of ['pagehide','box:logout','box:scenechanged'])root.addEventListener(name,()=>reset());
  root.BoxKnights=Object.freeze({open,ask,reset,receive,closeShop});
})(window);
