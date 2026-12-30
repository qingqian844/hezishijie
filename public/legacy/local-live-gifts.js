(function(root){
  'use strict';
  const doc=root.document,online=()=>root.BoxOnline,me=()=>root.BoxAPI?.getProfile?.();
  const wears=()=>['share','10104'].includes(String(me()?.outfit?.hat||''));
  const festive=()=>me()?.outfit?.hat==='10357';
  const terms='两人都能收到小彩虹、毛绒球和金丝球，各 1 份。';
  let state=null,timer,toast,toastTimer;
  function make(tag,css,copy){
    const el=doc.createElement(tag);el.className=css;
    if(copy)el.textContent=copy;return el;
  }
  function reset(focus=false){
    const old=state;state=null;
    clearTimeout(timer);clearTimeout(toastTimer);
    toast?.remove();old?.box.remove();
    if(focus&&doc.body.contains(old?.hit))old.hit.focus({preventScroll:true});
  }
  function notice(text,holiday=false){
    clearTimeout(toastTimer);toast?.remove();
    toast=make('p',holiday?'live-gift-msg winter-reply':'live-gift-msg',text);toast.setAttribute('role','status');
    doc.body.append(toast);toastTimer=setTimeout(()=>toast?.remove(),4200);
  }
  function present(v){
    return state===v&&v.account===me()?.account&&online()?.ready&&v.epoch===online().sceneEpoch&&
      v.scene===root.BoxScenes?.current&&v.server===me()?.server;
  }
  function send(body){
    if(online()?.liveGift?.(body))return true;
    reset();notice('场景连接已断开，请重新选择伙伴。');return false;
  }
  function close(v){
    if(!present(v))return;
    if(v.id&&!v.sent)send({op:v.guest&&v.turn===undefined?'decline':'cancel',id:v.id});
    reset(true);
  }
  function panel(title,copy,hit,guest=false,holiday=false){
    reset();
    const box=make('section','live-gift'+(guest?' incoming':'')+(holiday?' festive':''));
    const note=make('p','live-gift-detail'),bar=make('div','live-gift-bar');
    const v=state={box,bar,note,hit,guest,holiday,epoch:online().sceneEpoch,scene:root.BoxScenes?.current,
      account:me()?.account,server:me()?.server};
    box.setAttribute('role','dialog');box.setAttribute('aria-label',title);
    box.append(make('h2','',title),make('p','live-gift-text',copy),note,bar);
    for(const event of ['click','mousedown','pointerdown'])box.addEventListener(event,e=>e.stopPropagation());
    box.addEventListener('keydown',e=>{
      e.stopPropagation();if(e.key==='Escape'&&!v.sent){e.preventDefault();close(v);}
    });
    doc.body.append(box);return v;
  }
  function button(v,text,fn,primary=false){
    const el=make('button',primary?'gift-primary':'',text);el.type='button';
    el.addEventListener('click',e=>{e.stopPropagation();if(!v.sent&&present(v))fn();});
    v.bar.append(el);return el;
  }
  function wait(v){
    v.sent=true;v.bar.replaceChildren();v.note.textContent='等候服务器确认…';clearTimeout(timer);
    timer=setTimeout(()=>{
      if(!present(v))return;
      if((v.game==='football'||v.game==='dragon')&&v.id)send({op:'cancel',id:v.id});
      const accepted=!!v.id;reset();
      notice(accepted?(v.game?'请重新邀请伙伴再试。':v.holiday?'请回中央车站的圣诞树下核对材料。':'尚未收到结果，请在小院核对幸福种子。'):'未收到邀请回执，请稍后再试。');
    },7500);
  }
  const springGames=[
    ['10360','放鞭炮','溜溜球','点亮四串红鞭炮',['第一串','第二串','第三串','第四串']],
    ['10361','鲤鱼跳龙门','跳跳蛙','轮流帮鲤鱼跃过四道水花',['起跳','借力','跃起','过龙门']],
    ['10362','挖元宝','七彩风车','跟着金光挖出元宝',['第一堆','第二堆','第三堆','第四堆']],
    ['10363','拜大年','橡皮泥','把四个祝福字贴上门',['新','年','快','乐']],
    ['10364','赏花灯','纸飞机','沿着湖面点亮四盏花灯',['第一盏','第二盏','第三盏','第四盏']]
  ];
  const springGame=id=>springGames.find(a=>a[0]===id);
  const dressed=id=>me()?.outfit?.hat===id;
  const springTerms='本机每项每日首次完成，每人得 1 根福气火柴和 1 盒币。';
  const springPanel=(v,game)=>{
    v.game=game;v.box.className+=' spring-pair model-'+game;return v;
  };
  function offer(peer,activity){
    const hat=peer.hatId;
    if(!peer.current()||!dressed(hat))return notice('请先戴好新年盒帽。');
    if(!activity&&hat==='10359'){
      const v=springPanel(panel('福气小棉袄','想和 '+peer.name+' 一起玩什么？',peer.hit),hat);
      v.box.className+=' spring-select';
      v.note.textContent='百搭盒帽，五项活动任选一项。';
      for(const a of springGames){
        const btn=button(v,a[1],()=>offer(peer,a));btn.className='choice model-'+a[0];
      }
      button(v,'算了',()=>close(v));v.bar.querySelector('button').focus({preventScroll:true});
      return;
    }
    const a=activity||springGame(hat);if(!a)return;
    const [game,title,toy,goal]=a;
    const v=springPanel(panel(title,'邀请 '+peer.name+' 一起'+goal+'？',peer.hit),game);
    v.hat=hat;
    v.note.textContent='你先手，两人轮流点亮，共四次。'+springTerms+'和同款或小棉袄互动可得'+toy+'，与拜年答题共用每天一次。';
    const start=button(v,'发出邀请',()=>{
      if(!peer.current()||!dressed(hat)){reset();return notice('场景或装扮已变，请重新选择伙伴。');}
      if(send({op:'spring',hat,game,target:peer.target}))wait(v);
    },true);
    if(hat==='10359')button(v,'换一项',()=>offer(peer));
    button(v,'算了',()=>close(v));start.focus({preventScroll:true});
  }
  function springInvite(packet,arrived){
    const {role,id,name,game,serverTime,expiresAt}=packet;
    const [,title,toy,goal]=springGame(game),guest=role==='guest';
    const deadline=arrived+(expiresAt-serverTime);
    if(packet.holiday||expiresAt-serverTime!==20000||Date.now()>=deadline||state?.id||
      !guest&&(!state?.sent||state.game!==game||!dressed(state.hat))){
      if(!state?.id&&state?.sent)reset();
      send({op:'cancel',id});return;
    }
    const v=springPanel(panel(title,guest?name+' 邀请你一起'+goal+'。':'等候 '+name+' 的答复…',
      guest?null:state?.hit,guest),game);
    v.id=id;v.partner=name;
    if(guest)button(v,'一起玩',()=>{
      if(Date.now()>=deadline)return close(v);
      if(send({op:'accept',id}))wait(v);
    },true);
    const back=button(v,guest?'这次不了':'取消邀请',()=>close(v));if(!guest)back.focus({preventScroll:true});
    function tick(){
      if(!present(v)||v.sent)return;
      const left=Math.ceil((deadline-Date.now())/1000);
      if(left<=0){reset(true);return notice('邀请已过期。');}
      v.note.textContent='还剩 '+left+' 秒 · '+springTerms+(guest?'今天还没领过'+toy+'就能一起收下。':'对方点一起玩后开始。');
      timer=setTimeout(tick,300);
    }
    tick();
  }
  function springPlay(packet,arrived){
    const prev=state,{turn,slots,role,id,name,game,expiresAt,serverTime}=packet;
    if(!prev||prev.id!==id||!present(prev)||!springGame(game)||prev.game!==game||prev.partner!==name||
      role!==(prev.guest?'guest':'host')||turn!==(prev.turn??-1)+1||
      !Number.isInteger(turn)||turn<0||turn>3||!Array.isArray(slots)||slots.length!==4||
      new Set(slots).size!==4||!slots.every(i=>Number.isInteger(i)&&i>=0&&i<4)||
      !Number.isSafeInteger(expiresAt)||!Number.isSafeInteger(serverTime)||expiresAt<=serverTime||expiresAt-serverTime>30000||
      (prev.turn===undefined?prev.guest&&!prev.sent:
        prev.expiresAt!==expiresAt||!prev.slots.every((v,i)=>slots[i]===v)))return;
    const deadline=Math.min(prev.deadline??Infinity,arrived+expiresAt-serverTime);
    const mine=turn%2===Number(prev.guest),[,title,,goal]=springGame(game);
    const v=springPanel(panel(title,goal,prev.hit),game);
    Object.assign(v,{id,turn,slots,expiresAt,deadline,partner:name,guest:prev.guest});
    v.box.className+=' playing';
    const stage=springLane(v,turn,mine);
    button(v,'结束本轮',()=>close(v));
    if(mine)stage.querySelectorAll('button')[slots[turn]].focus({preventScroll:true});
    function tick(){
      if(!present(v))return;
      const left=Math.ceil((deadline-Date.now())/1000);
      if(left<=0){
        send({op:'cancel',id});reset(true);
        return notice('本轮时间到。奖励请在新年特辑的绚丽大变身里核对。');
      }
      v.note.textContent='已完成 '+turn+' / 4　·　'+left+' 秒　·　'+(v.locked?'正在等回执':mine?'轮到你，点亮起的位置！':'等 '+name+' 点亮下一处');
      timer=setTimeout(tick,240);
    }
    tick();
  }
  function springLane(v,turn,mine){
    const stage=make('div','spring-lane step-'+turn);
    v.box.insertBefore(stage,v.note);
    const labels=springGame(v.game)[4];
    labels.forEach((name,slot)=>{
      const done=v.slots.indexOf(slot)<turn,next=!done&&v.slots[turn]===slot;
      const tile=make('button','touch-point pos-'+slot+(done?' lit':next?' next':'')+(mine&&next?' mine':''));
      tile.type='button';tile.disabled=!next||!mine;
      tile.setAttribute('aria-label',name);
      tile.append(make('i','scene-prop'),make('span','tap-label',name));stage.append(tile);
      tile.addEventListener('click',e=>{
        e.stopPropagation();
        if(tile.disabled||!present(v)||v.locked||Date.now()>=v.deadline)return;
        if(send({op:'springStep',id:v.id,turn,slot}))v.locked=true;
      });
    });
    if(v.game==='10361')stage.append(make('i','koi'));
    return stage;
  }
  function springFinish(packet){
    const prev=state,{game,reward}=packet,activity=springGame(game);
    if(!activity||!prev||prev.game!==game||prev.turn!==3||typeof reward?.fresh!=='boolean'||
       !(reward.toy===null||reward.toy===activity[2]))return;
    const v=springPanel(panel(activity[1]+' · 合作成功','你和 '+prev.partner+' 一起完成啦！',prev.hit),game);
    v.box.className+=' playing final';v.slots=prev.slots;springLane(v,4,false);
    const earned=[...(reward.fresh?['福气火柴 ×1','盒币 ×1']:[]),...(reward.toy?[reward.toy+' ×1']:[])];
    v.note.textContent=earned.length?'收到 '+earned.join('　'):'今天这项的奖励已经领过了。';
    button(v,'回到场景',()=>close(v),true).focus({preventScroll:true});
  }
  // The pair shares the invitation channel. Only the server advances
  // the ball, completes a session or credits either player's material.
  const clubHats=[
    ['10315','探戈12','71000025','喇叭'],
    ['10316','巴萨队服','71000027','海报'],
    ['10317','飞火流星','71000029','红牌']
  ];
  const clubHat=id=>clubHats.find(h=>h[0]===id);
  const passes=['传球','停球','传球','停球','传球','射门'],lanes=['左路','中路','右路'];
  const clubName=s=>typeof s==='string'&&s.trim()&&s.length<=120&&!/[\x00-\x1f\x7f]/.test(s);
  const clubId=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
  const sameList=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
  function footballCard(name,hats,guest,hit,invited=false){
    const own=clubHat(hats[Number(guest)]),peer=clubHat(hats[Number(!guest)]);
    const title=guest?name+' 邀请你一起练球':invited?'等候 '+name+' 的答复…':'邀请 '+name+' 一起练球？';
    const v=panel('足球小将 · 双人合练',title,hit,guest);
    Object.assign(v,{game:'football',partner:name,hats:hats.slice()});
    v.box.className+=' football-duo';v.note.setAttribute('role','status');
    const pair=make('div','football-hats');
    for(const [tag,hat] of [['你',own],['伙伴',peer]])pair.append(make('span','club-cap club-'+hat[0],tag+' · '+hat[1]));
    const rules=make('div','football-guide');
    rules.append(make('p','','本机练法 · 邀请方先传，60 秒内轮流传、停、传、停、传、射。'),
      make('p','','本机材料 · 按伙伴的帽子结算，你可得'+peer[3]+'，伙伴可得'+own[3]+'。与「学球」共用每天每种 1 份，已领也能陪练。'));
    v.box.insertBefore(pair,v.note);v.box.insertBefore(rules,v.note);
    return v;
  }
  function football(peer,hat,peerHat){
    if(state?.sent||state?.id)return notice('请先完成当前邀请。');
    const valid=()=>clubHat(hat)&&clubHat(peerHat)&&dressed(hat)&&online()?.ready&&peer?.current?.()&&
      typeof peer.target==='string'&&/^\d{1,9}$/.test(peer.target)&&peer.target!==me()?.account&&clubName(peer.name);
    if(!valid())return notice('请和同场的伙伴都戴好足球小将盒帽。');
    const v=footballCard(peer.name,[hat,peerHat],false,peer.hit);
    v.note.textContent='邀请保留 20 秒，伙伴同意后开始。';
    const start=button(v,'发出邀请',()=>{
      if(!valid()){reset(true);return notice('场景或装扮已变，请重新选择伙伴。');}
      if(send({op:'football',target:peer.target,hat,peerHat}))wait(v);
    },true);
    button(v,'算了',()=>close(v));start.focus({preventScroll:true});
  }
  function onPitch(v){
    if(state!==v)return false;
    if(!present(v)){reset();return false;}
    if(v.final||dressed(v.hats[Number(v.guest)]))return true;
    if(v.id)send({op:'cancel',id:v.id});
    reset(true);notice('换帽后需要重新邀请伙伴。');return false;
  }
  function footballTick(v){
    if(!onPitch(v)||v.sent||v.final)return;
    const seconds=Math.ceil((v.deadline-Date.now())/1000);
    if(seconds<=0){
      if(v.turn!==undefined)send({op:'cancel',id:v.id});
      reset(true);
      return notice(v.turn===undefined?'合练邀请已过期。':'合练时间到。若刚刚射门，请核对背包里的材料。');
    }
    if(v.clock){
      v.clock.textContent=seconds+' 秒';
      v.clock.className='football-clock'+(seconds<=10?' urgent':'');
    }else v.note.textContent='还剩 '+seconds+' 秒 · '+(v.guest?'伙伴先传，你来接应。':'你先传球，等伙伴加入。');
    timer=setTimeout(()=>footballTick(v),250);
  }
  function footballInvite(packet,arrived){
    const {id,name,role,hats,expiresAt,serverTime}=packet,guest=role==='guest',prev=state;
    if(prev?.id===id||expiresAt-serverTime!==20000)return;
    if(!guest&&(!prev?.sent||!present(prev)||prev.id||prev.game!=='football'||prev.partner!==name||!sameList(prev.hats,hats))){
      if(!prev?.id&&!prev?.sent)send({op:'cancel',id});
      return;
    }
    const deadline=arrived+20000;
    if(guest&&(prev?.sent||prev?.id)||!dressed(hats[Number(guest)])||Date.now()>=deadline){
      if(!guest)reset(true);
      send({op:'cancel',id});return;
    }
    const v=footballCard(name,hats,guest,guest?null:prev.hit,true);
    Object.assign(v,{id,serverTime,deadline});
    if(guest)button(v,'一起练球',()=>{
      if(!onPitch(v))return;
      if(Date.now()>=deadline)return close(v);
      if(send({op:'accept',id}))wait(v);
    },true);
    const back=button(v,guest?'这次不了':'取消邀请',()=>close(v));
    if(!guest)back.focus({preventScroll:true});
    footballTick(v);
  }
  function footballField(prev,packet,deadline){
    const v=panel('足球小将 · 双人合练','和 '+prev.partner+' 一起完成六步配合',prev.hit);
    Object.assign(v,{game:'football',id:prev.id,guest:prev.guest,partner:prev.partner,
      hats:prev.hats,slots:packet.slots.slice(),expiresAt:packet.expiresAt,deadline});
    v.box.className+=' football-duo playing';v.note.setAttribute('role','status');
    v.clock=make('span','football-clock');v.box.append(v.clock);
    v.track=make('div','football-steps');
    for(const action of passes)v.track.append(make('span','',action));
    const field=v.field=make('div','football-field');
    const art=make('div','football-art');art.setAttribute('aria-hidden','true');
    art.append(make('i','football-net'));
    v.hats.forEach((hat,i)=>art.append(make('i','club-player side-'+i+' club-'+hat)));
    const ball=make('i','football-roll');ball.append(make('i','football-ball'));art.append(ball);
    field.append(art);
    v.box.insertBefore(v.track,v.note);v.box.insertBefore(field,v.note);
    button(v,'结束本轮',()=>close(v));footballTick(v);
    return v;
  }
  function footballDraw(v){
    const {turn,slots,mine,final}=v,next=slots[turn];
    const previous=turn?slots[turn-1]:1;
    v.field.className='football-field at-'+previous+' step-'+turn+(final?' scored via-'+slots[4]:'');
    for(const tile of v.points||[])tile.remove();
    v.points=lanes.map((name,slot)=>{
      const lit=slot===next,label=name+(lit?' · '+passes[turn]:'');
      const tile=make('button','football-point'+(lit?' next':'')+(lit&&mine?' mine':''));
      tile.type='button';tile.disabled=!lit||!mine||!!v.locked;tile.setAttribute('aria-label',label);
      tile.append(make('span','',label));v.field.append(tile);
      tile.addEventListener('click',e=>{
        e.stopPropagation();
        if(tile!==v.points[slot]||tile.disabled||v.final||v.locked||!v.mine||!onPitch(v)||slot!==v.slots[v.turn]||Date.now()>=v.deadline)return;
        tile.disabled=true;v.locked=true;
        v.note.textContent=v.turn===5?'射门中，等待本场结果…':'正在核对这次'+passes[v.turn]+'…';
        send({op:'footballStep',id:v.id,turn,slot});
      });
      return tile;
    });
    [...v.track.children].forEach((el,i)=>{
      el.className=i<turn?'passed':i===turn?'now':'';
      el.textContent=(i<turn?'✓ ':i+1+' ')+passes[i];
    });
    if(final)return;
    v.note.textContent='第 '+(turn+1)+' / 6 步　'+(mine?'轮到你，点':'等伙伴点')+'「'+lanes[next]+'」'+passes[turn]+'！';
    if(mine)v.points[next].focus({preventScroll:true});
  }
  function footballPlay(v,packet,arrived){
    const {name,role,hats,slots,turn,expiresAt,serverTime}=packet;
    if(!v||v.game!=='football'||v.id!==packet.id||!onPitch(v)||v.partner!==name||v.guest!==(role==='guest')||
      !sameList(v.hats,hats)||!Number.isInteger(turn)||turn!==(v.turn??-1)+1||turn<0||turn>=6||
      !Array.isArray(slots)||slots.length!==6||!passes.every((_,i)=>Number.isInteger(slots[i])&&slots[i]>=0&&slots[i]<=2&&slots[i]!==slots[i-1])||
      serverTime<v.serverTime||expiresAt-serverTime>60000||expiresAt<=serverTime)return;
    let deadline=arrived+(expiresAt-serverTime);
    if(turn===0){
      if(v.guest&&!v.sent||expiresAt-serverTime!==60000||Date.now()>=deadline)return;
      v=footballField(v,packet,deadline);
    }else{
      if(v.mine&&!v.locked||v.expiresAt!==expiresAt||!sameList(v.slots,slots))return;
      deadline=Math.min(deadline,v.deadline);
      if(Date.now()>=deadline)return;
    }
    Object.assign(v,{turn,serverTime,deadline,mine:turn%2===Number(v.guest),locked:false});
    footballDraw(v);
  }
  function footballFinish(v,reward){
    if(v.turn!==5||v.mine&&!v.locked||typeof reward?.fresh!=='boolean')return;
    const [,hat,item,name]=clubHat(v.hats[Number(!v.guest)]);
    if(reward.item!==item||reward.name!==name)return;
    clearTimeout(timer);
    Object.assign(v,{final:true,id:null,turn:6,mine:false});
    v.box.className+=' final';v.clock.textContent='6 / 6';v.clock.className='football-clock';
    v.box.querySelector('h2').textContent='好球！合练完成';
    v.box.querySelector('.live-gift-text').textContent='伙伴戴着「'+hat+'」 · 与学球共用每日次数';
    footballDraw(v);
    v.note.textContent=reward.fresh?'收到 '+name+' × 1，已放入背包。':'今天已经领过'+name+'，本次陪练不重复发放。';
    v.bar.replaceChildren();
    button(v,'回到场景',()=>close(v),true).focus({preventScroll:true});
  }
  function footballReceive(packet,arrived){
    const {id,phase,role,name,hats,serverTime,expiresAt,message}=packet,v=state;
    if(phase==='error'){
      if(v?.game!=='football'||!present(v)||v.final||id!==v.id||!v.sent&&!v.locked)return;
      if(v.locked){
        if(packet.turn!==v.turn)return;
        v.locked=false;footballDraw(v);
      }else reset(true);
      return notice(message||'合练未能确认。');
    }
    if(!clubId(id)||packet.holiday)return;
    if(phase==='end'||phase==='done'){
      if(v?.game!=='football'||v.id!==id||!onPitch(v))return;
      if(phase==='done')return footballFinish(v,packet.reward);
      reset(true);return notice(message||'本轮合练已结束。');
    }
    if(!['host','guest'].includes(role)||!clubName(name)||!Array.isArray(hats)||hats.length!==2||!clubHat(hats[0])||!clubHat(hats[1])||
       !Number.isSafeInteger(expiresAt)||!Number.isSafeInteger(serverTime)||serverTime<0||!Number.isSafeInteger(arrived))return;
    arrived=Math.min(arrived,Date.now());
    if(phase==='invite')footballInvite(packet,arrived);
    if(phase==='play')footballPlay(v,packet,arrived);
  }
  // Box News 21 records a young dragon hat and guessing hands. This
  // two-player version borrows the existing 10074 cap. No gift or growth.
  const hands=[['rock','石头','scissors'],['scissors','剪刀','paper'],['paper','布','rock']];
  const gesture=key=>hands.find(row=>row[0]===key);
  const recentDragons=new Set();
  function dragonArt(hand){
    const icon=make('i','dragon-hand '+hand);
    icon.setAttribute('aria-hidden','true');
    for(let i=0;i<4;i++)icon.append(make('i',''));
    return icon;
  }
  function dragonPanel(text,peer,guest=false){
    const v=panel('神龙争霸 · 幼龙猜拳',text,peer?.hit,guest);
    Object.assign(v,{game:'dragon',peer});
    v.box.className+=' dragon-pair';
    v.note.setAttribute('role','status');
    const rules=make('div','dragon-rules');
    rules.append(make('p','','本机借用幼龙帽（10074），双方都要戴好。'),
      make('p','','30 秒内各选一次，选定不能改。两人选好才揭拳。'),
      make('p','','石头胜剪刀，剪刀胜布，布胜石头。只比胜负，不发奖、不进化。'));
    v.box.insertBefore(rules,v.note);return v;
  }
  function validPartner(peer){
    return dressed('10074')&&online()?.ready&&peer?.current?.()&&clubName(peer.name)&&
      typeof peer.target==='string'&&/^\d{1,9}$/.test(peer.target)&&peer.target!==me()?.account;
  }
  function dragon(peer,again=false){
    if(state?.sent||state?.id)return notice('请先完成当前邀请。');
    if(!validPartner(peer)){reset(true);return notice('请与同场伙伴戴好幼龙帽，再点对方猜拳。');}
    const v=dragonPanel('邀请 '+peer.name+' 猜拳？',peer);
    v.partner=peer.name;
    v.note.textContent='邀请保留 20 秒。伙伴拒绝后，请隔 60 秒再邀。';
    const fire=()=>{
      if(!validPartner(peer)){reset(true);return notice('装扮或场景已变，请重新选择伙伴。');}
      if(send({op:'dragon',target:peer.target}))wait(v);
    };
    if(again)return fire();
    const start=button(v,'发出邀请',fire,true);
    button(v,'算了',()=>close(v));start.focus({preventScroll:true});
  }
  function dragonReady(v){
    if(state!==v)return false;
    if(!present(v)){reset();return false;}
    if(v.final||dressed('10074'))return true;
    if(v.id)send({op:'cancel',id:v.id});
    reset(true);notice('换帽后本局已结束。请戴好幼龙帽重新邀请。');return false;
  }
  function dragonTime(v){
    if(!dragonReady(v)||v.final)return false;
    const left=Math.ceil((v.deadline-Date.now())/1000);
    if(left<=0){
      if(v.turn===0)send({op:'cancel',id:v.id});
      reset(true);notice(v.turn===0?'时间到，猜拳结束。':'邀请已过期。');return false;
    }
    v.clock.textContent=left+' 秒';
    v.clock.className='dragon-clock'+(left<=5?' urgent':'');
    return true;
  }
  function dragonTick(v){
    if(!v.sent&&dragonTime(v))timer=setTimeout(()=>dragonTick(v),250);
  }
  function dragonClock(v){
    v.clock=make('b','dragon-clock');v.box.append(v.clock);
    dragonTick(v);
  }
  function dragonInvite(p,arrived){
    const {id,role,name,serverTime,expiresAt}=p,guest=role==='guest',old=state;
    if(recentDragons.has(id)||old?.id===id||expiresAt-serverTime!==20000)return;
    if(!guest&&(!old?.sent||old.id||old.game!=='dragon'||old.partner!==name||!present(old))){
      if(!old?.sent&&!old?.id)send({op:'cancel',id});
      return;
    }
    recentDragons.add(id);
    if(recentDragons.size>32)recentDragons.delete(recentDragons.values().next().value);
    const deadline=arrived+20000;
    if(guest&&(old?.id||old?.sent)||!dressed('10074')||Date.now()>=deadline){
      if(!guest)reset(true);
      send({op:'cancel',id});return;
    }
    const v=dragonPanel(guest?name+' 邀你猜拳。':'等候 '+name+' 接受邀请…',guest?null:old.peer,guest);
    Object.assign(v,{id,partner:name,serverTime,expiresAt,deadline});
    v.note.textContent=guest?'拒绝后，这位伙伴 60 秒内不能再邀请你。':'伙伴接受后开始，双方都可主动结束本局。';
    if(guest)button(v,'接受猜拳',()=>{
      if(dragonTime(v)&&send({op:'accept',id}))wait(v);
    },true);
    const back=button(v,guest?'这次不了':'取消邀请',()=>close(v));
    if(!guest)back.focus({preventScroll:true});
    dragonClock(v);
  }
  function dragonBoard(v,peerHand){
    const board=make('div','dragon-duel');
    for(const [name,key]of [['我',v.hand],[v.partner,peerHand]]){
      const side=make('div','dragon-side');
      side.append(make('span','',name),key?dragonArt(key):make('i','dragon-hidden','？'),
        make('b','',key?gesture(key)[1]:'尚未揭拳'));
      if(!board.children.length)board.append(side,make('b','dragon-versus','对'));
      else board.append(side);
    }
    v.field.replaceChildren(board);
  }
  function dragonPlay(old,p,arrived){
    const {id,name,serverTime,expiresAt}=p,deadline=arrived+30000;
    if(old.turn!==undefined||old.guest&&!old.sent||serverTime>=old.expiresAt||
       expiresAt-serverTime!==30000)return;
    if(Date.now()>=deadline){
      send({op:'cancel',id});reset(true);return notice('本局猜拳时间已到。');
    }
    const v=panel('神龙争霸 · 幼龙猜拳','对手 · '+name,old.hit);
    Object.assign(v,{game:'dragon',peer:old.peer,partner:name,guest:old.guest,id,turn:0,deadline,expiresAt,serverTime});
    v.box.className+=' dragon-pair dragon-game';v.note.setAttribute('role','status');
    v.note.textContent='选好就出拳，按下后不能改。两人都选好才揭晓。';
    v.field=make('div','dragon-field');
    const slots=make('div','dragon-choices');
    for(const [hand,label,beats]of hands){
      const tile=make('button','dragon-choice');tile.type='button';
      tile.setAttribute('aria-label',label+'，胜'+gesture(beats)[1]);
      tile.append(dragonArt(hand),make('b','',label),make('small','','胜'+gesture(beats)[1]));
      tile.addEventListener('click',e=>{
        e.stopPropagation();
        if(v.hand||!dragonTime(v))return;
        v.hand=hand;
        dragonBoard(v);v.box.focus({preventScroll:true});v.note.textContent='已选'+label+'，正在确认…';
        send({op:'dragonPick',id,hand});
      });
      slots.append(tile);
    }
    v.field.append(slots);v.box.insertBefore(v.field,v.note);
    button(v,'结束本局',()=>close(v));
    dragonClock(v);
    v.box.tabIndex=-1;v.box.focus({preventScroll:true});
  }
  function dragonFinish(v,p){
    const {hand,peerHand,outcome}=p;
    if(!v.hand||hand!==v.hand||!gesture(peerHand)||p.reward!==undefined||Date.now()>=v.deadline)return;
    const expected=hand===peerHand?'draw':gesture(hand)[2]===peerHand?'won':'lost';
    if(outcome!==expected)return;
    clearTimeout(timer);v.final=true;v.id=null;
    v.clock.remove();v.box.className+=' dragon-final';
    const draw=outcome==='draw',won=outcome==='won',mine=gesture(hand)[1],theirs=gesture(peerHand)[1];
    v.box.querySelector('h2').textContent=draw?'平局！':won?'你赢了！':'对方赢了！';
    v.note.textContent=draw?'两人都出了'+mine+'。新一局需要重新邀请。':
      (won?mine+'胜'+theirs:theirs+'胜'+mine)+'，本局只比胜负。';
    dragonBoard(v,peerHand);v.bar.replaceChildren();
    if(draw&&!v.guest)button(v,'再邀一局',()=>dragon(v.peer,true),true);
    button(v,'回到场景',()=>close(v)).focus({preventScroll:true});
  }
  function dragonReceive(p,arrived){
    const {id,phase,role,name,serverTime,expiresAt}=p,v=state,room=online()?.room;
    if(p.holiday!==undefined||p.reward!==undefined||(p.owner??'')!==(room?.owner??'')||
       (p.teamId??null)!==(room?.teamId??null))return;
    if(phase==='error'){
      if(v?.game!=='dragon'||v.final||v.id!==id||!dragonReady(v))return;
      if(v.hand){v.note.textContent='已经出拳，请等揭晓或结束本局。';return;}
      if(v.sent){reset(true);notice(p.message||'猜拳邀请未成功。');}
      return;
    }
    if(!clubId(id))return;
    const live=v?.game==='dragon'&&v.id===id&&dragonReady(v);
    if(phase==='end'){
      if(live){reset(true);notice(p.message||'猜拳已结束。');}
      return;
    }
    if(!['host','guest'].includes(role)||!clubName(name))return;
    if(phase!=='invite'&&(!live||v.partner!==name||v.guest!==(role==='guest')))return;
    if(phase==='done')return dragonFinish(v,p);
    if(!Number.isSafeInteger(arrived)||!Number.isSafeInteger(serverTime)||serverTime<0||
       !Number.isSafeInteger(expiresAt)||serverTime>=expiresAt||p.peerHand!==undefined)return;
    arrived=Math.min(arrived,Date.now());
    if(phase==='invite'&&p.hand===undefined)return dragonInvite(p,arrived);
    if(serverTime<v.serverTime)return;
    if(phase==='play'&&p.hand===undefined)return dragonPlay(v,p,arrived);
    if(phase==='locked'&&v.hand&&v.hand===p.hand&&v.expiresAt===expiresAt){
      v.serverTime=serverTime;
      v.deadline=Math.min(v.deadline,arrived+expiresAt-serverTime);
      if(dragonTime(v))v.note.textContent='你已出'+gesture(v.hand)[1]+'。双方选好后同时揭拳。';
    }
  }
  root.addEventListener('box:profile',()=>{if(state?.game==='football')onPitch(state);else if(state?.game==='dragon')dragonReady(state);});
  function ask(peer){
    if(!peer.current())return;
    if(state?.id||state?.sent)return notice('请先完成当前邀请。');
    if(peer.skill==='闹新春')return offer(peer);
    if(peer.skill==='圣诞快乐'){
      if(!festive())return notice('请先戴好欢乐圣诞帽。');
      const v=panel('圣诞快乐','邀请 '+peer.name+' 一起过圣诞吗？',peer.hit,false,true);
      v.note.textContent='12 月 20 日至次年 1 月 9 日。对方同意后，'+terms+'本地重温每天最多 3 次。';
      const start=button(v,'发出邀请',()=>{
        if(!peer.current()||!festive()){reset();return notice('装扮或场景变了，请重新邀请。');}
        if(send({op:'christmas',target:peer.target}))wait(v);
      },true);
      button(v,'算了',()=>close(v));start.focus({preventScroll:true});
      return;
    }
    const ready=wears();
    const v=panel('交换礼物盒',ready?'向 '+peer.name+' 递出礼物盒？':'先穿好分享使者套装吧！',peer.hit);
    v.note.textContent=ready?'对方同意后各得 1 颗幸福种子。每对每天一次，每人每天至多 10 颗。':'回到自己的小院，打开蓝色礼盒领取并穿上套装。';
    const start=button(v,ready?'递出礼物盒':'回家领套装',()=>{
      if(!ready){reset();root.BoxSocial?.goHome?.();return;}
      if(!peer.current()||!wears()){reset();return notice('装备或场景变了，请重新选择伙伴。');}
      if(send({op:'invite',target:peer.target}))wait(v);
    },true);
    button(v,'算了',()=>close(v));start.focus({preventScroll:true});
  }
  function receive(packet,arrived=Date.now()){
    const {id,phase,message}=packet;
    if(!online()?.ready||packet.account!==me()?.account||packet.scene!==root.BoxScenes?.current||packet.server!==me()?.server)return;
    if(packet.game==='dragon')return dragonReceive(packet,arrived);
    if(state?.game==='dragon'&&phase!=='invite')return;
    if(packet.game==='football')return footballReceive(packet,arrived);
    if((state?.game==='football'||state?.game==='dragon')&&(state.id||state.sent)){
      if(phase==='invite'&&id!==state.id&&typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id))send({op:'cancel',id});
      return;
    }
    if(phase==='error'){
      if(state?.sent&&!state.id)reset();
      if(state?.turn!==undefined)state.locked=false;
      return notice(message||'交换未完成。');
    }
    if(typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))return;
    if(phase==='play')return springPlay(packet,arrived);
    if(phase==='end'||phase==='done'){
      if(state?.id!==id)return;
      if(phase==='done'&&state.game)return springFinish(packet);
      const holiday=state.holiday;reset(true);notice(message,holiday);
      if(phase==='done'){
        if(holiday)root.dispatchEvent(new CustomEvent('box:stockings'));
        else root.BoxYard?.refreshGifts?.();
      }
      return;
    }
    if(phase!=='invite'||!['guest','host'].includes(packet.role)||typeof packet.name!=='string'||
      !Number.isSafeInteger(packet.expiresAt)||!Number.isSafeInteger(packet.serverTime)||state?.id===id)return;
    if(packet.game!==undefined){
      if(springGame(packet.game))springInvite(packet,arrived);
      return;
    }
    const guest=packet.role==='guest',deadline=arrived+Math.min(20000,packet.expiresAt-packet.serverTime);
    const holiday=packet.holiday===true,ready=()=>holiday?guest||festive():wears();
    if(!ready()||deadline<=Date.now()||state?.id||(!guest&&(!state?.sent||holiday!==state.holiday))){
      if(!state?.id&&state?.sent)reset();
      send({op:'cancel',id});return;
    }
    const text=guest?packet.name+(holiday?' 邀请你一起过圣诞。':' 想和你交换礼物盒。'):'等候 '+packet.name+' 的答复…';
    const v=panel(holiday?'圣诞快乐':'交换礼物盒',text,guest?null:state?.hit,guest,holiday);
    v.id=id;
    if(guest)button(v,holiday?'一起过圣诞':'同意交换',()=>{
      if(Date.now()>=deadline||!ready())return close(v);
      if(send({op:'accept',id}))wait(v);
    },true);
    const back=button(v,guest?'这次不了':'取消邀请',()=>close(v));
    // No focus grab when a player is typing or interacting with a different panel.
    if(!guest)back.focus({preventScroll:true});
    function tick(){
      if(!present(v)||v.sent)return;
      const seconds=Math.ceil((deadline-Date.now())/1000);
      if(seconds<=0){reset(true);return notice('20 秒内未能确认，邀请已过期。');}
      v.note.textContent='还剩 '+seconds+' 秒 · '+(holiday?terms+'本地每天限 3 次。':'交换后各得 1 颗幸福种子。');
      timer=setTimeout(tick,350);
    }
    tick();
  }
  root.addEventListener('box:scenechanged',()=>{if(state&&!present(state))reset();});
  root.addEventListener('box:logout',()=>reset());root.addEventListener('pagehide',()=>reset());
  root.BoxLiveGifts=Object.freeze({ask,football,dragon,receive,reset});
})(globalThis);
