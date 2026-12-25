/* Green guardian and the volcano trader. The server chooses every target,
 * validates the room and owns all changes to equipment, inventory and coins. */
(function(root){
  'use strict';
  const $=id=>document.getElementById(id),board=$('board'),actions=$('actions'),title=$('title'),hint=$('hint');
  const api=root.BoxAPI,host=root.parent,lifetime=new AbortController();
  const saved=host===root?null:host.BoxAPI?.getProfile?.();
  const owner=saved?{account:saved.account,server:saved.server,scene:saved.scene}:null;
  let mode=location.hash==='#wind'?'wind':'classic',answerPad=null;
  let state,tick,clock,pending=false,closed=false,playing=false,selected=new Map(),cells=[];
  function el(tag,text,css){
    const n=document.createElement(tag);
    if(text!==undefined)n.textContent=text;
    if(css)n.className=css;
    return n;
  }
  function action(parent,label,fn,css){
    const button=el('button',label,css);button.type='button';
    button.onclick=()=>{if(!pending&&!closed&&button.isConnected)fn();};
    parent.append(button);return button;
  }
  function live(p){
    const user=host===root?owner:host.BoxAPI?.getProfile?.();
    return !closed&&(!owner||user?.account===owner.account&&user.server===owner.server&&p.account===owner.account&&
      p.server===owner.server&&p.scene===owner.scene&&host.BoxScenes?.current===owner.scene);
  }
  function close(){
    if(closed)return;
    closed=true;lifetime.abort();clearInterval(tick);root.removeEventListener('keydown',keys);
  }
  function exit(){
    close();
    if(host!==root)host.postMessage({type:'box-world-close-game'},location.origin);
  }
  function status(text,error=false){hint.className=error?'error':'';hint.textContent=text;}
  function screen(name){
    title.textContent=name;clearInterval(tick);playing=false;answerPad=null;
    board.replaceChildren();actions.replaceChildren();status('');
  }
  function key(){
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  }
  function picture(id){
    if(id==='16025'||id==='12121'||id==='12126'||id==='12151'){
      const icon=el('img');icon.src='../../UI/item/'+id+'.svg';icon.width=54;icon.height=54;icon.alt='';return icon;
    }
    const index=Number(id)-12045;
    if(!Number.isInteger(index)||index<0||index>7)return null;
    const icon=el('span',undefined,'find');icon.setAttribute('aria-hidden','true');
    icon.style.backgroundPosition=(index%4*100/3)+'% '+(index>3?100:0)+'%';return icon;
  }
  function intro(src,heading,lines){
    const row=el('div',undefined,'lead'),art=el('img'),txt=el('div');
    art.alt='';art.src=src;txt.append(el('h2',heading),el('p',lines));row.append(art,txt);board.append(row);
  }
  const guard='../mall/assets/wear/guard.png',trader='../../map/npc/collection/qiDada-210.png';
  function switchWind(){
    if(!state.wind)return;
    action(actions,'风沙怪算术战',()=>{mode='wind';windMenu();});
  }
  function windMenu(){
    const w=state.wind,r=w.round;
    if(r&&!r.result)return windArena();
    screen('风沙怪算术战');
    const {credited,stone,reason}=r?.result||{};
    const summary=!r?'保卫绿洲':reason==='expired'?'风沙已散，时间到了！':
      reason==='won'?'风沙怪被赶跑了！':'差一点点，别灰心！';
    const detail=stone==='received'?'回天石 +1！带去海滩填漩涡，或卖给七大大。':
      stone==='full'?'背包已满，未获得回天石。请整理后再挑战。':
      stone==='limit'?'今日回天石已领完，明天再来吧。':
      !r?'答对扣怪物体力，答错扣自己。每天 17:00–19:00 开局并取胜可获得回天石。':
      r.official?'胜利才能获得回天石。再接再厉！':'这是练习局，不发回天石。';
    intro('../../world-atlas/assets/characters/momo.png',summary,detail+'\n'+(credited?
      '「巧借东风」已达成。回绿洲找 MOMO 领奖。':'「巧借东风」需先向 MOMO 接任务，18:00–19:00 开局，胜负都算。'));
    status(w.open?'算术战开放中 · 今日还可得 '+w.stoneLeft+' / '+w.stoneLimit+' 颗回天石。':'现在可以练习。正式场 17:00–19:00（北京时间）。');
    action(actions,'回绿洲',exit);
    action(actions,'六坑挑战',()=>{mode='classic';ready();});
    action(actions,w.open?'开始算术战':'开始练习',()=>read({action:'startWind',requestId:key()}));
    tick=setInterval(()=>{
      const hour=new Date(serverTime()+28800000).getUTCHours();
      if(!pending&&!closed&&w.open!==(hour===17||hour===18)){clearInterval(tick);read();}
    },1000);
  }
  function windKey(key){
    if(pending||closed||!answerPad||document.hidden)return;
    const r=state.wind.round;
    if(!r||r.result||serverTime()>=r.endsAt)return;
    if(key==='Enter'){
      if(answerPad.value===''){status('先输入答案，再点出招。',true);return;}
      read({action:'windAnswer',roundId:r.id,step:r.step,answer:Number(answerPad.value)});
    }else{
      if(key==='Backspace')answerPad.value=answerPad.value.slice(0,-1);
      else if(/^[0-9]$/.test(key)&&answerPad.value.length<3)answerPad.value+=key;
      answerPad.textContent=answerPad.value||'？';
    }
  }
  function windArena(){
    const w=state.wind,r=w.round;
    screen(r.counts?'巧借东风 · 算术战':r.official?'风沙怪 · 正式局':'风沙怪 · 练习局');
    const stage=el('div',undefined,'wind-field');
    function fighter(label,image,hp,max){
      const card=el('div',undefined,'fighter'),hearts=el('span','♥'.repeat(hp)+'♡'.repeat(max-hp),'life');
      hearts.setAttribute('aria-label','体力 '+hp+' / '+max);card.append(image,el('b',label),hearts);return card;
    }
    const cap=el('img');cap.src=guard;cap.alt='';
    const center=el('div',undefined,'wind-duel'),timer=el('b');
    center.append(timer,el('p','第 '+(r.step+1)+' 题'),el('strong',r.expression));
    stage.append(fighter('绿色小卫士',cap,r.player,w.player),center,fighter('风沙怪',picture(12052),r.monster,w.monster));
    const input=el('div',undefined,'wind-input');
    answerPad=el('span','？');answerPad.value='';answerPad.className='entry';answerPad.setAttribute('role','status');answerPad.setAttribute('aria-label','我的答案');
    input.append(el('span','答案'),answerPad);
    action(input,'删一位',()=>windKey('Backspace'));
    action(input,'出招',()=>windKey('Enter'),'throw');
    const pad=el('div',undefined,'wind-pad');
    for(const digit of '1234567890')action(pad,digit,()=>windKey(digit));
    board.append(stage,input,pad);
    status(r.correct===true?'算对啦！风沙怪体力 −1。':r.correct===false?'算错啦，自己的体力 −1。':
      (r.counts?'任务局，完成即可交付。':r.official?'正式局，击退风沙怪。':'本局仅练习。')+'按数字键输入，回车出招。',r.correct===false);
    action(actions,'稍后继续',exit);
    action(actions,r.counts||r.official?'放弃本局':'退出练习',()=>read({action:'leaveWind',roundId:r.id,step:r.step}));
    function countdown(){
      if(pending||closed)return;
      const seconds=Math.max(0,Math.ceil((r.endsAt-serverTime())/1000));
      timer.textContent='还剩 '+seconds+' 秒';
      if(!seconds){clearInterval(tick);read();}
    }
    tick=setInterval(countdown,250);countdown();
  }
  function launch(){read({action:'start',requestId:key()});}
  function ready(){
    const {rules:r,wearing,profile:p,round}=state;
    screen('打败风沙怪');
    if(!wearing){
      const have=p.inventory.caps.some(row=>['guard','10024'].includes(String(row[0])));
      intro(guard,'绿色小卫士，集合！',have?'你已经有绿色小卫士了。在公民背包的盒帽栏里戴上它，再来守护绿洲吧！':'先到吐哈拉沙漠点「领取绿色小卫士」，在公民背包里戴好，再来绿洲找我吧。');
      status('从绿洲右下角的路牌就能回到沙漠。');
      action(actions,'知道了',exit);return;
    }
    if(mode==='wind'&&state.wind){windMenu();return;}
    if(round&&!round.result){arena();return;}
    if(round?.result){
      const {reason,awards}=round.result;
      if(reason==='won'){
        title.textContent='绿洲保卫成功！';
        board.append(el('h2','捡到的旧货已经放进背包'));
        const strip=el('div',undefined,'loot');
        for(const item of awards){
          const card=el('div');card.append(picture(item.id),el('b',item.name));strip.append(card);
        }
        board.append(strip);status('带去火焰山找七大大，每件可换 12 盒币。');
      }else{
        intro(guard,reason==='expired'?'风沙怪溜走了！':'哎呀，没瞄准！','这次打中了 '+round.hits+' 只。等风沙怪露头再点，别点空沙坑。');
        status('不用扣盒币，再来一次吧。');
      }
      action(actions,'回绿洲',exit);switchWind();action(actions,'再来一次',launch);return;
    }
    intro(guard,'打败风沙怪，保卫地球！','风沙怪会从六个沙坑里钻出来，点中它，别让它逃走！\n'+r.durationMs/1000+' 秒内打中 '+r.hits+' 次获胜，点空 '+r.misses+' 次就要重来。\n获胜可在沙堆里捡到 '+r.prizes+' 件旧货。');
    status('可用鼠标、触屏或数字键 1 到 6。');
    action(actions,'回绿洲',exit);switchWind();action(actions,'开始挑战',launch);
  }
  const serverTime=()=>state.now+Math.max(0,performance.now()-clock);
  function countdown(){
    if(!playing||pending||closed)return;
    const {round}=state,time=serverTime(),left=Math.max(0,Math.ceil((round.endsAt-time)/1000));
    const seconds=$('seconds');
    if(seconds.textContent!==String(left))seconds.textContent=String(left);
    seconds.className=left<=10?'low':'';
    if(!left){clearInterval(tick);read();return;}
    if(time<round.readyAt||cells[round.cell].className==='cell live')return;
    cells.forEach((button,i)=>{
      button.className=i===round.cell?'cell live':'cell';button.disabled=false;
      button.setAttribute('aria-label',(i+1)+' 号沙坑'+(i===round.cell?'，风沙怪':''));
    });
    status('风沙怪在 '+(round.cell+1)+' 号沙坑，快点它！');
  }
  function hit(cell){
    const r=state.round;
    if(!playing||pending||closed||!r||cells[cell]?.disabled||serverTime()<r.readyAt)return;
    if(serverTime()>=r.endsAt){read();return;}
    cells.forEach(b=>{b.disabled=true;});
    read({action:'hit',roundId:r.id,step:r.step,cell});
  }
  function arena(){
    const {rules:r,round}=state;
    const last=board.querySelector('.field')?cells.findIndex(b=>b.className==='cell live'):-1;
    const previous=playing?Number($('hits').textContent):null;
    if(!playing){
      screen('绿洲保卫战');playing=true;
      const scores=el('div',undefined,'scores');
      for(const [label,id] of [['还剩','seconds'],['打中','hits'],['点空','misses']]){
        const n=el('strong','0');n.id=id;
        scores.append(el('span',label),n,el('span',id==='seconds'?'秒':'/ '+r[id]));
      }
      const field=el('div',undefined,'field');cells=[];
      for(let i=0;i<r.cells;i++){
        const b=action(field,'',()=>hit(i),'cell');
        b.append(el('small',String(i+1)),picture(12052));cells.push(b);
      }
      board.append(scores,field);action(actions,'回绿洲',exit);
      tick=setInterval(countdown,85);
    }
    $('hits').textContent=String(round.hits);$('misses').textContent=String(round.misses);
    cells.forEach((b,i)=>{
      b.className='cell';b.disabled=true;b.setAttribute('aria-label',(i+1)+' 号沙坑');
    });
    if(last>=0){
      const correct=round.hits>previous;
      cells[last].className='cell '+(correct?'hit':'miss');
      status(correct?'打中啦！留心下一个沙坑。':'点空啦，等风沙怪露头！');
    }else status('留意沙坑，等风沙怪钻出来。');
    countdown();
  }
  function chosen(){
    return state.stock.filter(item=>selected.get(item.id)>0).map(({id,name,price})=>({id,name,price,count:selected.get(id)}));
  }
  function total(items=chosen()){
    return {units:items.reduce((n,v)=>n+v.count,0),coins:items.reduce((n,v)=>n+v.count*v.price,0)};
  }
  function traderPage(keep=false){
    screen('七大大的旧货铺');
    if(!keep)selected.clear();
    const stock=state.stock.filter(row=>row.count>0),limit=state.rules.maxSale;
    if(!stock.length){
      intro(trader,'收旧货咯！','背包里还没有可回收的旧货。到绿洲打败风沙怪，把捡到的旧货拿到这里来吧！');
      status('可乐铝罐、长征水壶、沙车飞轮……每件换 12 盒币。');
      action(actions,'回火焰山',exit);return;
    }
    const top=el('div',undefined,'summary'),grid=el('div',undefined,'goods');
    top.append(el('span','我的盒币：'+state.profile.coins),el('span','本次最多 '+limit+' 件'));
    const all=action(top,'全选',()=>{
      const clear=all.textContent==='清空';let room=limit;
      selected.clear();
      if(!clear)for(const row of stock){
        const n=Math.min(room,row.count);
        if(n>0)selected.set(row.id,n);
        room-=n;
      }
      refresh();
    });
    board.append(top,grid);
    const controls=[];
    for(const item of stock){
      const {id,name,price,count}=item;
      const row=el('article'),qty=el('div',undefined,'qty'),n=el('output'),heading=el('div');
      const adjust=step=>{selected.set(id,(selected.get(id)||0)+step);refresh();};
      heading.append(el('b',name),el('small','有 '+count+' 件'));
      const down=action(qty,'−',()=>adjust(-1));qty.append(n);const up=action(qty,'＋',()=>adjust(1));
      down.setAttribute('aria-label',name+'减少一件');up.setAttribute('aria-label',name+'增加一件');
      row.append(picture(id)||el('span',name.slice(0,2),'word'),heading,el('span',price+' 盒币 / 件'),qty);
      grid.append(row);controls.push({id,n,down,up,count});
    }
    action(actions,'回火焰山',exit);
    const confirm=action(actions,'卖旧货',confirmSale);
    function refresh(){
      const {units,coins}=total();
      for(const {id,n,down,up,count} of controls){
        const value=selected.get(id)||0;n.textContent=String(value);down.disabled=!value;up.disabled=value>=count||units>=limit;
      }
      confirm.disabled=!units;all.textContent=units?'清空':'全选';
      status('已选 '+units+' 件，共可换 '+coins+' 盒币。');
    }
    refresh();
  }
  function confirmSale(){
    const items=chosen(),{units,coins}=total(items);if(!units)return;
    screen('确认卖出');board.append(el('h2','要把这些旧货卖给七大大吗？'));
    const list=el('div',undefined,'confirm');
    for(const item of items)list.append(el('p',item.name+' × '+item.count+'　　'+item.count*item.price+' 盒币'));
    board.append(list,el('div','共 '+units+' 件，换 '+coins+' 盒币','cash'));
    status(items.some(i=>i.id==='12126')?'回天石也能填海滩漩涡。确认要把它卖掉吗？':'确认后扣除所选旧货，盒币放入钱包。');
    action(actions,'再想想',()=>traderPage(true));
    action(actions,'确认卖出',()=>read({action:'sell',requestId:key(),items:items.map(({id,count})=>({id,count}))}));
  }
  function receipt({sale,profile}){
    screen('卖出成功');selected.clear();
    intro(trader,'收到了！一共 '+sale.count+' 件旧货。','给你 '+sale.coins+' 盒币，钱包里现在有 '+profile.coins+' 盒币。');
    status('下次找到好东西，还来找我呀！');
    action(actions,'回火焰山',exit);action(actions,'继续挑选',()=>traderPage());
  }
  async function read(body){
    if(pending||closed)return;
    pending=true;board.setAttribute('aria-busy','true');
    let data;
    try{
      data=await api.request('/api/oasis'+(body?'/action':''),{method:body?'POST':'GET',body,adoptProfile:false,signal:lifetime.signal});
      if(!data?.profile||!data.rules||!live(data.profile)||!['oasis','volcano'].includes(data.profile.scene))
        throw Error('场景已变化，请重新打开。');
      if(state&&(state.profile.account!==data.profile.account||state.profile.scene!==data.profile.scene||state.profile.server!==data.profile.server))
        throw Error('已离开原场景，请重新打开。');
    }catch(e){
      if(closed)return;
      screen('稍等一下');intro(guard,'暂时没能连接上',e.message||'请检查网络连接。');
      const retry=body&&!e.status;
      status(retry?'回执未收到，原请求可以安全重试。':'请确认所在场景和背包装扮。',true);
      action(actions,'返回',exit);action(actions,retry?'重试原请求':'重新读取',()=>read(retry?body:undefined));
      return;
    }finally{pending=false;board.removeAttribute('aria-busy');}
    if(closed)return;
    const old=state?.profile;state=data;clock=performance.now();
    if(old&&old.revision!==data.profile.revision)api.adopt(data.profile);
    if(data.sale)receipt(data);else if(data.profile.scene==='volcano')traderPage();else ready();
  }
  function keys(e){
    if(e.repeat||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==='Escape'){e.preventDefault();exit();}
    else if(answerPad&&(/^[0-9]$/.test(e.key)||e.key==='Backspace'||e.key==='Enter'&&e.target?.tagName!=='BUTTON')){
      e.preventDefault();windKey(e.key);
    }
    else if(playing&&/^[1-6]$/.test(e.key)){e.preventDefault();hit(Number(e.key)-1);}
  }
  $('close').onclick=exit;
  root.BoxOasis={close};root.addEventListener('pagehide',close,{once:true});root.addEventListener('keydown',keys);read();
})(window);
