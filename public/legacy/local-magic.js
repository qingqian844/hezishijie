/* 魔法道具：新蛋练习、炼金锅、商城和跳蚤市场共用背包库存。
 * Effects never change inventory locally. The room issues a private ticket
 * and acknowledges a cast before publishing its visual effect. */
(function(root){
  'use strict';
  const byId=id=>document.getElementById(id);
  const panel=byId('magicPanel'),opener=byId('magicProps'),stage=byId('mapContainer');
  if(!panel||!opener||!stage)return;
  const forms=['hmz','ppg','xlg','pkx','llk','xxx'];
  const node=(type,cls,text)=>{
    const el=document.createElement(type);el.className=cls;
    if(text!==undefined)el.textContent=text;
    return el;
  };
  const picture=(src,cls)=>{
    const el=node('img',cls);el.src=src;el.alt='';el.draggable=false;return el;
  };
  function button(cls,label,fn,text){
    const b=node('button',cls,text);
    b.type='button';b.setAttribute('aria-label',label);
    b.addEventListener('click',e=>{e.stopPropagation();fn(e);});return b;
  }

  const profile=()=>root.BoxAPI?.getProfile?.()||{};
  const items=new Map(),transient=new Map(),charms=new Map();
  let page=0,visible=false,aim=null,ticket='',pending='',watchdog=0,frame=0,notice=null,noticeTimer=0;
  let catalog=null,loadFailed=false,roomEpoch=0,unconfirmedAccount='';
  const account=()=>String(profile().account||'');
  const load=()=>{
    if(catalog)return catalog;
    loadFailed=false;
    catalog=fetch('/legacy/data/magic-items.json?v=video-611',{credentials:'same-origin'})
      .then(response=>{if(!response.ok)throw Error();return response.json();})
      .then(rows=>{
        for(const row of rows)if(row.target!=='battle')items.set(row.id,row);
        if(visible)render();
      }).catch(()=>{catalog=null;loadFailed=true;if(visible)render();});
    return catalog;
  };
  function inventory(){
    const rows=new Map();
    for(const entry of profile().inventory?.items||[]){
      if(!Array.isArray(entry)||!items.has(entry[1]))continue;
      const qty=entry[3]===undefined?1:entry[3];
      if(Number.isSafeInteger(qty)&&qty>0&&qty<=1e6)rows.set(entry[1],(rows.get(entry[1])||0)+qty);
    }
    return rows;
  }
  function note(text){
    clearTimeout(noticeTimer);notice?.remove();notice=null;
    if(!text)return;
    notice=node('div','magic-notice',text);notice.setAttribute('role','status');document.body.append(notice);
    noticeTimer=setTimeout(()=>{notice?.remove();notice=null;},2450);
  }
  function close(){
    visible=false;panel.style.display='none';opener.setAttribute('aria-expanded','false');
    if(aim){aim.layer.remove();aim=null;cancelAnimationFrame(frame);}
    note('');
  }
  function shop(){
    close();root.BoxGame?.openFrame('canvas/mall/mall.html#magic','盒子商城');
  }
  function toggle(){
    if(visible||aim){close();return;}
    root.BoxGame?.closePanels();page=0;visible=true;opener.setAttribute('aria-expanded','true');
    panel.style.display='block';load();render();
  }
  function render(){
    const all=[...inventory()].reverse(),pages=Math.max(1,Math.ceil(all.length/20));
    page=Math.min(page,pages-1);
    const rows=all.slice(page*20,page*20+20);
    panel.replaceChildren();
    const hint=node('div','magic-tip');
    const grid=node('div','magic-grid');
    for(const [id,qty] of rows){
      const item=items.get(id);
      const b=button('magic-item',item.name+'，剩余 '+qty+' 件',()=>select(id));
      b.dataset.item=id;b.disabled=!!pending;
      b.append(picture(item.icon,'magic-icon'),node('span','magic-count',String(qty)));
      const describe=()=>{hint.textContent=item.name+' · '+item.description;hint.hidden=false;};
      b.addEventListener('focus',describe);b.addEventListener('mouseenter',describe);
      b.addEventListener('blur',()=>hint.hidden=true);b.addEventListener('mouseleave',()=>hint.hidden=true);
      grid.append(b);
    }
    hint.hidden=true;
    panel.append(grid,hint);
    if(pages>1){
      const next=(page+1)%pages;
      panel.append(button('magic-page','切换魔法盒到第 '+(next+1)+' 页',()=>{page=next;render();},(page+1)+' / '+pages+'  ›'));
    }
    if(rows.length===0){
      const blank=node('div','magic-empty');
      const caption=loadFailed?'读取失败，关掉再开试试':items.size?'魔法盒里还没有道具':'正在打开魔法盒…';
      blank.append(node('strong','',caption));
      if(items.size){
        blank.append(node('span','','完成新蛋练习也能获得哦！'),
          button('magic-store','去商城购买魔法道具',shop,'去魔法道具店'));
      }
      panel.append(blank);
    }else{
      // On the last free well, dock the restock button beside the tray.
      const restock=button('magic-restock','去商城补充魔法道具',shop,'补充道具');
      restock.classList.toggle('magic-restock-compact',rows.length>18);
      restock.classList.toggle('magic-restock-outside',rows.length===20);
      panel.append(restock);
    }
  }

  function actor(id){
    if(String(id)===account())return byId('move');
    return [...stage.querySelectorAll('.remote-avatar')].find(el=>el.dataset.account===id);
  }
  function position(e){
    const box=stage.getBoundingClientRect();
    return {x:Math.round((e.clientX-box.left)*1024/box.width),y:Math.round((e.clientY-box.top)*630/box.height)};
  }
  function select(id){
    const item=items.get(id);
    if(!item||!inventory().has(id)){note('这个道具已用完。');return;}
    if(pending){note('正在确认刚才使用的道具。');return;}
    if(!ticket||!root.BoxOnline?.ready){note('还没连上场景，请稍后再试。');return;}
    if(['dada','story1act1'].includes(root.BoxOnline.room?.scene)){note('请回到普通场景再使用魔法道具。');return;}
    root.BoxGame?.closePanels();close();
    if(item.target==='camera'){
      root.BoxGame?.stop?.();
      root.BoxGame?.openFrame('canvas/moodnote/index.html?v=video-612#camera','照相机');return;
    }
    const layer=node('div','magic-aim'),cursor=picture(item.icon,'magic-cursor');
    const prompt=node('div','magic-instruction');
    const target=item.transform?'点自己变身 '+item.duration/1000+' 秒':
      item.id==='bananaPop'?'点场景放香蕉烟花':item.id==='16054'?'点场景放花灯':item.id==='partyBomb'?'点场景绽开彩纸':
      item.target==='point'?'点场景放烟花':item.target==='self'?'点自己回到地图入口':'点自己或其他小盒子';
    prompt.append(picture(item.icon,'magic-armed-icon'),node('strong','',item.name),node('span','',target));
    if(item.target!=='point')prompt.append(button('magic-self','对自己使用'+item.name,()=>cast({target:account()}),'自己'));
    prompt.append(button('magic-cancel','取消使用道具',close,'取消'));
    cursor.hidden=true;layer.append(cursor,prompt);document.body.append(layer);
    const shot=aim={item,layer,epoch:root.BoxOnline.sceneEpoch,buttons:new Map()};
    layer.addEventListener('pointermove',e=>{
      cursor.hidden=e.pointerType==='touch'||prompt.contains(e.target);
      if(!cursor.hidden){const {x,y}=position(e);cursor.style.left=x+'px';cursor.style.top=y+'px';}
    });
    layer.addEventListener('pointerleave',()=>cursor.hidden=true);
    layer.addEventListener('click',e=>{
      e.preventDefault();e.stopPropagation();
      if(aim!==shot||prompt.contains(e.target))return;
      const p=position(e);
      if(p.y>=556||p.y<55){close();return;}
      if(item.target==='point')cast(p);
      else note(item.name+'只能用在小盒子上！');
    });
    if(item.target==='point')return;
    // Transparent buttons keep native player-card clicks and walking separate
    // from targeting. They follow the displayed feet, including CSS movement.
    function track(){
      if(aim!==shot)return;
      const rect=stage.getBoundingClientRect();
      const targets=[byId('move')];
      if(item.target==='box')targets.push(...stage.querySelectorAll('.remote-avatar'));
      for(const [el,b] of shot.buttons)if(!targets.includes(el)){b.remove();shot.buttons.delete(el);}
      for(const el of targets){
        if(!el)continue;
        const me=el.id==='move',id=me?account():el.dataset.account;
        let b=shot.buttons.get(el);
        if(!b){
          const who=me?'自己':el.querySelector('.name')?.textContent||'小盒子';
          b=button('magic-target','选择'+who,()=>{if(aim===shot)cast({target:id});});
          b.classList.toggle('magic-target-me',me);shot.buttons.set(el,b);layer.append(b);
        }
        const pos=el.getBoundingClientRect();
        b.style.left=Math.round((pos.left+pos.width/2-rect.left)*1024/rect.width)+'px';
        b.style.top=Math.round((pos.top-rect.top)*630/rect.height)+'px';
        b.style.zIndex=String(Number(el.style.zIndex)||100);
      }
      frame=requestAnimationFrame(track);
    }
    track();
  }
  function cast(target){
    if(!aim||pending)return;
    const {item,epoch}=aim;close();
    if(!ticket||epoch!==root.BoxOnline?.sceneEpoch||!inventory().has(item.id)){note('场景或背包已变化，请重新选择。');return;}
    pending=item.id;
    let sent=false;
    try{sent=root.BoxOnline.castMagic({itemId:item.id,ticket,...target});}catch{}
    if(!sent){pending='';note('网络连接中断，请稍后再试。');return;}
    watchdog=setTimeout(()=>{
      // Never retry a debit automatically. Fetch a fresh presence ticket and
      // profile if a background tab missed the private acknowledgement.
      unconfirmedAccount=account();pending='';ticket='';
      root.BoxOnline?.rejoin();note('正在重新核对背包和场景。');
    },6000);
  }
  function reply(data){
    if(typeof data.ticket!=='string'||!data.ticket)return;
    clearTimeout(watchdog);pending='';ticket=data.ticket;
    if(!data.ok)note(data.message||'道具未使用，请重试。');
    if(visible)render();
  }

  function effect(el,ms,parent=stage){
    el.setAttribute('aria-hidden','true');parent.append(el);
    transient.set(el,setTimeout(()=>{el.remove();transient.delete(el);},ms));
    return el;
  }
  function place(el,p){el.style.left=p.x+'px';el.style.top=p.y+'px';return el;}
  function shower(p,cls,n){
    const box=place(node('span','magic-fx '+cls),p);
    for(let i=0;i<n;i++){
      const particle=node('i','');
      particle.style.setProperty('--angle',Math.round(i*360/n)+'deg');
      particle.style.setProperty('--radius',(i%2?58:85)+'px');
      particle.style.setProperty('--hue',String((i*59)%360));
      box.append(particle);
    }
    return box;
  }
  function pointEffect(p,ms){
    if(p.itemId==='16054'){
      const glow=place(node('span','magic-fx magic-lanterns'),p);
      // Keep the three lanterns in view even at the edges of the stage.
      glow.style.setProperty('--center',(Math.min(952,Math.max(72,p.x))-p.x)+'px');
      glow.style.setProperty('--rise',Math.min(100,Math.max(0,p.y-90))+'px');
      glow.style.setProperty('--elapsed',(ms-p.duration)+'ms');
      for(let i=0;i<3;i++)glow.append(picture(items.get(p.itemId).icon,'magic-lantern'));
      effect(glow,ms);return;
    }
    if(p.itemId==='bananaPop'){
      effect(shower(p,'magic-pop magic-bananas',12),ms);
      root.BoxAudio?.playEffect?.('firework-2',{volume:.25});return;
    }
    if(p.itemId==='partyBomb'){
      effect(shower(p,'magic-pop',24),Math.min(p.duration,p.remaining??p.duration));
      root.BoxAudio?.playEffect?.('firework-2',{volume:.3});
      return;
    }
    const rocket=p.itemId==='libao';
    effect(shower(p,'magic-fireworks',rocket?20:14),1550);
    if(rocket){
      const more=shower({x:p.x+42,y:p.y-57},'magic-fireworks magic-encore',14);effect(more,2140);
    }
    root.BoxAudio?.playEffect?.(rocket?'firework-1':'firework-2',{volume:.38});
  }
  function splash(p){
    const ball=place(node('i','magic-fx magic-waterball'),p.from);
    ball.style.setProperty('--dx',(p.x-p.from.x)+'px');ball.style.setProperty('--dy',(p.y-p.from.y)+'px');
    effect(ball,1020);
    effect(place(node('i','magic-fx magic-splash'),p),p.duration);
  }
  function flash(p){
    const d=p.destination;
    if(!d)return;
    effect(shower(p.from,'magic-comet',10),850);
    effect(shower({x:d.x+25,y:d.y+25},'magic-comet magic-arrival',12),980);
  }
  function clearAvatar(el){
    const set=charms.get(el);
    if(set)for(const job of set.values())clearTimeout(job.timer);
    charms.delete(el);
    // Remote players and portrait panels clone the current avatar.
    for(const child of el.querySelectorAll('.magic-charm'))child.remove();
    for(const key of ['bubblegum','mushroom','bianbiandou','festival-form'])el.classList.remove('magic-'+key);
  }
  function attach(el,p,ms){
    const id=p.itemId;
    const set=charms.get(el)||new Map(),previous=set.get(id);
    if(previous){clearTimeout(previous.timer);previous.layer.remove();}
    const layer=node('i','magic-charm magic-aura-'+id);
    layer.setAttribute('aria-hidden','true');
    const holiday=items.get(id)?.transform;
    if(holiday){
      // This temporary layer follows the same feet as the live avatar.
      // Never change the equipped hat, pose, skin, vehicle or walk state.
      layer.classList.add('magic-festival-art');
      layer.style.backgroundImage='url("'+items.get(id).icon+'")';
      el.classList.add('magic-festival-form');
    }else if(id==='bianbiandou'){
      const form=forms[p.form]||forms[0];
      layer.style.backgroundImage='url("map/spirit/'+form+'.png")';
    }else if(id==='16040'){
      for(let i=0;i<6;i++){
        const mark=node('i','magic-note');
        mark.style.setProperty('--delay',(i*400+ms-p.duration-2400)+'ms');
        layer.append(mark);
      }
    }else if(id==='qingteng'){
      for(let i=0;i<3;i++)layer.append(node('i','magic-spinner'));
    }else if(id==='spotlight'){
      layer.append(node('i','magic-beam'),node('i','magic-light-pool'));
    }else if(id==='scepter'||id==='chargeOrb'||id==='princessWand'){
      for(let i=0;i<6;i++){
        const sparkle=node('i','magic-twinkle');
        sparkle.style.setProperty('--angle',i*60+'deg');
        sparkle.style.setProperty('--wait',(-i*.25)+'s');
        layer.append(sparkle);
      }
    }
    if(['bubblegum','mushroom','bianbiandou'].includes(id))el.classList.add('magic-'+id);
    el.append(layer);
    const timer=setTimeout(()=>{
      if(set.get(id)?.layer!==layer)return;
      layer.remove();el.classList.remove('magic-'+id);set.delete(id);
      if(holiday&&![...set.keys()].some(key=>items.get(key)?.transform))el.classList.remove('magic-festival-form');
      if(!set.size)charms.delete(el);
    },ms);
    set.set(id,{layer,timer});charms.set(el,set);
  }
  function receive(p){
    if(!items.size){
      const epoch=roomEpoch,start=Date.now();
      load().then(()=>{
        if(epoch===roomEpoch&&items.size){
          const remaining=(p.remaining??p.duration)-(Date.now()-start);
          if(remaining>0)receive({...p,remaining});
        }
      });
      return;
    }
    const item=items.get(p.itemId);
    if(!item||!(p.duration>0)||p.duration!==item.duration)return;
    const ms=Math.min(item.duration,p.remaining??item.duration);
    if(!(ms>0))return;
    if(item.target==='point'){pointEffect(p,ms);return;}
    if(item.id==='waterball'){splash(p);return;}
    if(item.id==='feather'){flash(p);return;}
    const target=actor(p.target);
    if(target)attach(target,p,ms);
  }
  function reset(){
    if(visible||aim||notice)close();
    if(pending)unconfirmedAccount=account();
    clearTimeout(watchdog);ticket='';pending='';roomEpoch++;
    for(const el of charms.keys())clearAvatar(el);
    for(const [el,timer] of transient){clearTimeout(timer);el.remove();}
    transient.clear();
  }
  function presence(data){
    reset();
    if(!data?.ticket)return;
    ticket=data.ticket;
    if(unconfirmedAccount&&unconfirmedAccount===account()){
      // A room reset can race an ACK, even before the six-second watchdog.
      // Reconcile once the *new* snapshot is installed, not before it.
      const id=unconfirmedAccount,version=roomEpoch;
      root.BoxAPI?.request('/api/session',{adoptProfile:false}).then(data=>{
        if(version!==roomEpoch||id!==account()||data.profile?.account!==id)return;
        root.BoxAPI.adopt(data.profile);unconfirmedAccount='';
      }).catch(()=>{});
    }
    for(const effect of data.effects||[])receive(effect);
  }
  document.addEventListener('keydown',e=>{
    if((visible||aim)&&e.key==='Escape'){e.stopPropagation();e.preventDefault();close();opener.focus();}
  },true);
  document.addEventListener('contextmenu',e=>{if(aim){e.preventDefault();close();}},true);
  document.addEventListener('pointerdown',e=>{
    if(visible&&!panel.contains(e.target)&&e.target!==opener)close();
  },true);
  panel.addEventListener('click',e=>e.stopPropagation());
  root.addEventListener('box:profile',()=>{if(visible)render();});
  for(const name of ['box:scenechanged','pagehide','box:logout'])root.addEventListener(name,reset);
  root.BoxMagic={load,get:id=>items.get(id),select,toggle,close,reset,clearAvatar,presence,reply,receive};
  load();
})(window);
