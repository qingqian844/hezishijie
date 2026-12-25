(function(root){
  'use strict';
  const $=id=>document.getElementById(id),content=$('content'),hint=$('hint'),api=root.BoxAPI,host=root.parent;
  const gift='../../UI/scene-gifts/ordinary-gift-today-v2.png',herb='../../UI/spirit-learning/leaf-v1.svg';
  const names={'↑':'正上','↓':'正下','→':'正右','←':'正左','↖':'左上','↗':'右上','↙':'左下','↘':'右下','★':'宝藏'};
  const origin=host===root?null:host.BoxAPI?.getProfile?.(),lifetime=new AbortController();
  let state,pending=false,closed=false;
  function make(tag,text,css){
    const node=document.createElement(tag);
    if(css)node.className=css;
    if(text!==undefined)node.textContent=text;
    return node;
  }
  function icon(src){
    const img=make('img');img.src=src;img.alt='';img.draggable=false;return img;
  }
  function button(text,fn,css){
    const b=make('button',text,css);b.type='button';
    b.onclick=()=>{if(!closed&&!pending&&!b.disabled&&b.isConnected)fn();};
    return b;
  }
  function valid(s){
    const p=host.BoxAPI?.getProfile?.();
    return !closed&&s?.scene==='spiritRoom'&&(!state||state.account===s.account&&state.server===s.server)&&
      (host===root||origin?.account===s.account&&origin.server===s.server&&p?.account===s.account&&p.server===s.server&&
        (p.visitOwner||p.account)===s.account&&host.BoxScenes?.current===s.scene);
  }
  function close(){
    closed=true;wetland.stop();lifetime.abort();root.removeEventListener('keydown',keys);
  }
  function exit(next){
    if(closed)return;
    const here=state&&valid(state);
    close();
    if(host!==root){
      if(here&&next)host.postMessage({type:'box-world:treasure-exit',next,account:state.account,server:state.server,
        ...(next==='incubator'&&state.wetland?.waitingEgg&&{eggId:state.wetland.receipt.eggId}),
        ...(next==='warehouse'&&{focus:state.wetland?.receipt?.members[0]?.instanceId})},location.origin);
      else host.postMessage({type:'box-world-close-game'},location.origin);
    }
  }
  function keys(e){if(e.key==='Escape'&&!e.isComposing)exit();}
  function send(data){
    data.revision=state.revision;
    data.requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
    read(data);
  }
  function article(heading,message,src){
    const panel=make('article');
    if(src)panel.append(icon(src));
    panel.append(make('h2',heading),make('p',message));
    content.append(panel);return panel;
  }
  function status(text,css=''){hint.className=css;hint.textContent=text;}
  const wetland=root.createWetland({content,make,icon,button,status,read,send,exit,showBoard:render});
  function choose(){
    content.replaceChildren();
    const active=state.round&&!state.round.done;
    const panel=article(active?'重新选一位寻宝伙伴':'带上精灵，去挖宝吧！',
      '草地里藏着一份礼物。点一块草地，顺着精灵发现的线索继续挖。');
    const pets=make('div');
    for(const p of state.pets){
      const b=button(undefined,()=>send({action:'start',instanceId:p.instanceId}),'pet');
      b.append(icon(p.image),make('b',p.name),make('span',p.reason||'Lv.'+p.level+'  出发'));
      b.disabled=!!p.reason;b.title=p.reason||'与'+p.name+'一起寻宝';pets.append(b);
    }
    if(!state.pets.length)pets.append(icon(gift),make('p','随身背包还没有精灵。请先孵化，或从仓库取出一只。'));
    panel.append(pets);
    if(active)panel.append(button('继续原来的地图',render));
    if(host.BoxCompanions?.openSpirits)panel.append(button('精灵背包',()=>exit('bag')));
    status(active?'选定新伙伴会替换这张地图；不扣体力和盒币。':state.mission?'精灵历练：找到宝藏后别忘了回任务书领奖！':'本地玩法 · 挖错不扣体力和盒币，离开后可以接着挖。');
  }
  function render(){
    $('destination').textContent='湿地寻宝';
    const {round:r,pets,cols,rows}=state;
    $('prize').textContent=state.canEarn?'今日首奖 · 青草露和锻炼道具各 1':'今日青草露已领 · 仍可完成任务';
    if(state.sportsTreasure&&state.canEarn)$('prize').textContent+=' · 友谊之钻 +20';
    if(!r)return choose();
    content.replaceChildren();
    const grid=make('div',undefined,'slate');
    const last=r.digs.at(-1),pet=pets.find(p=>p.instanceId===r.instanceId);
    const blocked=!pet||!!pet.reason;
    for(let cell=0;cell<cols*rows;cell++){
      const dig=r.digs.find(v=>v.cell===cell),b=button(undefined,()=>send({action:'dig',cell}),'soil');
      const where='第'+(Math.floor(cell/cols)+1)+'行第'+(cell%cols+1)+'列';
      const label=dig?(dig.distance?names[dig.arrow]+'方，距离 '+dig.distance:'找到宝藏'):'未挖';
      b.setAttribute('aria-label',where+'，'+label);b.title=where+' · '+label;
      if(dig){
        b.classList.add('dug');
        if(!dig.distance)b.append(icon(gift));else b.textContent=dig.arrow+' '+dig.distance;
        if(dig===last)b.classList.add('last');
      }
      b.disabled=!!dig||r.done||blocked;
      grid.append(b);
    }
    content.append(grid);
    if(r.done){
      const p=article('找到宝藏了！',r.name+' 和你一起挖了 '+r.digs.length+' 次。\n'+
        (r.award?'青草露 × 1 已放入精灵背包。':'今天的青草露已经领过啦。'),r.award?herb:gift);
      if(r.gymDrop){
        const d=r.gymDrop;
        if(!r.award||d.id!==r.id||d.source!=='treasure'||!Number.isSafeInteger(d.before)||d.before<0||d.after!==d.before+1)
          throw Error('道具收据有变化，请重新读取。');
        p.append(make('b','锻炼道具 +1 · 回小屋点哑铃','gym-drop'));
      }
      if(r.sports){
        const s=r.sports;
        if(!r.award||s.source!==r.id||s.itemId!=='60014'||s.kind!=='treasure'||s.amount!==20||
           !Number.isSafeInteger(s.total)||s.total<s.amount||!Number.isSafeInteger(s.plays)||s.plays<1)
          throw Error('寻宝收据有变化，请重新读取。');
        p.append(make('strong','本局友谊之钻 +'+s.amount+' · 当周共 '+s.total+' 颗','receipt'));
      }
      if(r.advanced&&host.BoxMissions?.open)
        p.append(button('去任务书',()=>exit('task')));
      p.append(button('再玩一局',choose));
      if(state.sportsTreasure&&host!==root)p.append(button('分榜',()=>exit('sports')));
      status(r.advanced?'已记入「精灵历练」。可以回任务书查看进度。':state.mission?'请再玩一局完成精灵历练。':'明天还可以再来找青草露。');return;
    }
    const clue=last?'在刚挖的地方的'+names[last.arrow]+'方！\n还差 '+last.distance+' 格。':'宝藏在哪呢？\n点一块草地试试。';
    const panel=article(r.name+' 的提示',blocked?(pet?pet.reason:'伙伴不在随身背包里。'):clue,r.image);
    panel.append(make('p','数字 = 横着走和竖着走的总格数','note'));
    panel.append(button('重选伙伴',choose));
    if(blocked)panel.append(button('刷新',()=>read()));
    status(r.restartForMission?'请重选伙伴，新开一局才能记入本次任务。':blocked?'请先让伙伴恢复空闲，或者换一只精灵。':
      last?'最新的线索有黄边。沿箭头方向挖，数字越小就越接近！':'本地玩法 · 不扣体力和盒币，点「回小屋」也会保留地图。');
  }
  async function read(body){
    if(closed||pending)return;
    if(state&&!valid(state))return exit();
    wetland.stop();pending=true;content.setAttribute('aria-busy','true');
    try{
      const next=await api.request('/api/spirits/treasure'+(body?'/action':''),{method:body?'POST':'GET',body,adoptProfile:false,signal:lifetime.signal});
      if(closed)return;
      if(!valid(next))throw Error('房间已经变化，请回到自己的精灵小屋。');
      wetland.verify(next,body);
      state=next;
      if(next.profile)api.adopt(next.profile);
      if(!wetland.update(next,body))render();
    }catch(e){
      if(closed)return;
      $('destination').hidden=true;
      content.replaceChildren();
      const retry=body&&!e.status;
      const p=article('稍等一下',e.message||'暂时无法连接小屋。',gift);
      p.append(button(retry?'重试原操作':'重新读取',()=>read(retry?body:undefined)));
      status(retry?'没有收到回执，重试不会多发奖励。':'请确认房间和精灵的状态。','error');
    }finally{pending=false;content.removeAttribute('aria-busy');}
  }
  $('exit').onclick=()=>exit();
  root.BoxTreasure={close};root.addEventListener('pagehide',close,{once:true});root.addEventListener('keydown',keys);read();
})(window);
