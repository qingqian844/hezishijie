(function(root){
  'use strict';
  const host=root.parent,$=id=>document.getElementById(id),life=new AbortController();
  const owner=host===root?null:host.BoxAPI?.getProfile?.();
  let model=null,chosen='7',selected=null,numbers=false,asking=null,retry=null;
  let readingBook=location.hash==='#book';
  let busy=false,closed=false,reading=false,timer,serial=0,notice=false;
  const same=p=>!!owner&&p?.account===owner.account&&p.server===owner.server&&p.scene===owner.scene;
  const here=()=>!closed&&owner?.scene==='gamehall'&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===owner.scene;
  const free=()=>here()&&!!model&&!busy&&!asking&&!retry;
  const myTurn=r=>!!r&&r.phase==='play'&&r.seat===r.active&&(r.solo||r.peerOnline);
  const title=id=>model.pictures.find(v=>v.id===id)?.name||'旅行照';
  const photo=id=>'url("../../../map/'+id+'.jpg")';
  function node(tag,text){
    const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;
  }
  function button(text,click){
    const el=node('button',text);
    el.onclick=()=>{if(el.isConnected&&free())click();};
    return el;
  }
  function note(text,bad=false){
    $('message').textContent=text;$('message').classList.toggle('bad',bad);
  }
  function controls(){
    const r=model?.room,on=free();
    for(const id of ['create','solo','join','code'])$(id).disabled=!on||!!r;
    $('retry').hidden=!retry;$('retry').disabled=busy;
    $('confirm').hidden=$('cancel').hidden=!asking;
    $('back').hidden=!r;$('back').disabled=!on;
    $('hint').disabled=!on||r?.phase!=='play';
    for(const btn of $('choices').children)btn.disabled=!on;
    for(const btn of $('list').children)btn.disabled=!on;
    $('partners').disabled=!on;
    $('partners').textContent=readingBook?r?'回到拼图桌':'返回大厅':'最佳密语拍档';
    $('back').hidden=!r||readingBook;
    $('equip').disabled=!on||!!r&&!model.book?.map;
    $('start').disabled=!on;$('card').disabled=!on||!model.book?.card;
    if(!r)return;
    let i=0;
    for(const btn of $('grid').children){
      btn.disabled=!on||!myTurn(r)||r.tiles[i]===i;
      btn.setAttribute('aria-pressed',String(selected===i++));
    }
  }
  function choose(id){
    chosen=id;$('view').style.backgroundImage=photo(id);$('label').textContent=title(id);
    let k=0;
    for(const btn of $('choices').children)btn.setAttribute('aria-pressed',String(model.pictures[k++].id===id));
  }
  function join(code){
    if(!free()||model.room)return;
    if(!/^[1-9]\d{5}$/.test(code)){note('请输入六位房号。',true);return;}
    send({action:'join',code});
  }
  function lobby(old){
    $('flag').textContent='盒子旅行册';
    if(!$('choices').children.length){
      for(const {id,name} of model.pictures)$('choices').append(button(name,()=>choose(id)));
      choose(chosen);
    }
    if(old&&!old.room&&JSON.stringify(old.rooms)===JSON.stringify(model.rooms))return;
    const list=$('list');list.replaceChildren();
    if(!model.rooms.length)list.append(node('p','暂时没有空桌。选一张风景，开房等朋友吧！'));
    for(const {code,name,picture} of model.rooms){
      const row=button('',()=>join(code));row.className='light';
      row.append(node('b',name),node('small',title(picture)),node('span','加入 '+code));list.append(row);
    }
  }
  const context=(action,r=model.room)=>({action,id:r.id,revision:r.revision});
  function pick(i,r){
    if(!free()||model.room.id!==r.id||model.room.revision!==r.revision||!myTurn(model.room)||r.tiles[i]===i)return;
    if(selected!==null&&selected!==i){
      const from=selected;selected=null;send({...context('swap'),from,to:i});return;
    }
    selected=selected===i?null:i;controls();
    note(selected===null?'已取消选择。':'选中第 '+(i+1)+' 格，请点另一格交换，或再点一次取消。');
  }
  function board(r){
    const grid=$('grid'),done=r.phase==='over';
    grid.className=done?'done':'';grid.replaceChildren();
    r.tiles.forEach((v,i)=>{
      const fixed=i===v,el=button('',()=>pick(i,r));
      el.style.backgroundImage=photo(r.picture);
      el.style.backgroundPosition=(v%4*100/3)+'% '+(Math.floor(v/4)*50)+'%';
      el.className=fixed?'fixed':'';
      el.setAttribute('aria-label','第 '+(i+1)+' 格 · 图块 '+(v+1)+(fixed?' · 已归位':''));
      if(numbers&&!done)el.append(node('span',v+1));
      grid.append(el);
    });
    $('hint').textContent=numbers?'隐藏编号':'显示编号';
  }
  function desk(r){
    const done=r.phase==='over',wait=r.phase==='wait';
    $('flag').textContent=r.solo?'单人练习':'房号 '+r.code;
    $('title').textContent=title(r.picture);
    $('ref').style.backgroundImage=photo(r.picture);
    $('crew').textContent=r.crew.join(' × ');
    $('score').textContent=r.fixed+' / 12 块 · '+r.turn+' 次交换';
    $('back').textContent=done?'再拼一张':'离开拼图桌';
    $('hint').hidden=done||wait;
    $('who').textContent=done?'拼好啦！'+title(r.picture)+'，留个纪念吧':wait?'等待搭档 · 邀请朋友加入 '+r.code:
      !r.solo&&!r.peerOnline?'等待搭档重新连接':myTurn(r)?'轮到你了 · 点两块交换位置':'轮到 '+r.crew[r.active]+' 了';
    $('help').textContent=done?'回到大厅，可以再选一张风景。':wait?'同服朋友可从列表加入，或输入六位房号。':
      '上方原图可以对照。编号代表画块应该去的格子，绿边表示已拼好。';
    board(r);
  }
  function readBook(){
    const {teams,map,equipped,card}=model.book;
    $('best').replaceChildren();
    if(!teams.length)$('best').append(node('p','和朋友一人拼一手，拼完整张图再来翻一翻。单人练习和半途离桌都不记成绩。'));
    for(const [i,row] of teams.entries()){
      const line=node('div');
      line.append(node('b',i+1),node('strong',row.name),node('span','双人 '+row.total+' 局 · 密语 '+row.special+' 局'));
      $('best').append(line);
    }
    $('kit').textContent=equipped?'你已带齐地图和装备。':map?'你已有地图，还差一顶行动帽。':'先到密道的黑色密码箱领取地图。';
    $('equip').textContent=map?'行动训练营':'去领地图';
    $('start').textContent=model.room?'回拼图桌':'去拼图';
    $('sample').textContent=card||'和拍档完成一局密语拼图，就能写一张推推卡。';
  }
  function turnPage(show){
    if(!free())return;
    readingBook=show;selected=null;
    $('desk').hidden=show||!model.room;$('lobby').hidden=show||!!model.room;$('book').hidden=!show;
    if(show)readBook();
    controls();note(tip());
  }
  function tip(){
    if(readingBook)return '本册只对自己可见。推推卡只带一句草稿，确认后才发到全服。';
    const r=model.room;
    if(r?.team)return r.phase==='over'?'密语合作完成！翻开最佳密语拍档，看看你的推推卡。':'密语合作 · 请两人保持行动装备，轮流拼完这张图。';
    return !r?'免费游玩 · 不扣盒币，不发奖励。':
      r.phase==='over'?'已完成！回到大厅不影响搭档查看这张拼图。':
      '拼对至少一块才能交换。关窗保留座位，离开大棚或 10 分钟没动就散桌。';
  }
  function render(data,action){
    if(!same(data))throw Error('场景已变，请回游戏大棚重开拼图。');
    const old=model,r=data.room;
    model=data;
    const changed=!old||JSON.stringify(old.room)!==JSON.stringify(r);
    if(changed||action){
      selected=null;
      if(!r||r.id!==old?.room?.id)numbers=false;
      $('desk').hidden=!r||readingBook;$('lobby').hidden=!!r||readingBook;$('book').hidden=!readingBook;
      if(r)desk(r);
    }
    if(!r)lobby(old);
    if(readingBook&&(changed||JSON.stringify(old?.book)!==JSON.stringify(data.book)))readBook();
    if(changed||action||notice){
      note(old?.room&&!r&&!action?'搭档已离开或拼图桌到期啦。':tip());notice=false;
    }
    controls();
  }
  async function refresh(){
    if(!here()||busy||reading||asking||retry)return;
    const stamp=serial;reading=true;
    try{
      const data=await root.BoxAPI.request('/api/puzzle',{signal:life.signal,adoptProfile:false});
      if(here()&&stamp===serial&&!asking&&!retry)render(data);
    }catch(e){
      if(here()&&stamp===serial&&!asking&&!retry){notice=true;note(e.message||'稍候，正在重连。',true);}
    }finally{reading=false;}
  }
  async function send(body){
    if(!here()||busy||!model)return;
    body.ticket??=model.ticket;body.requestId??=crypto.randomUUID();
    ++serial;busy=true;asking=retry=null;controls();
    try{
      const data=await root.BoxAPI.request('/api/puzzle/action',{method:'POST',body,signal:life.signal,adoptProfile:false});
      if(here())render(data,true);
    }catch(e){
      if(!here())return;
      if(!e.status||e.status>=500){retry=body;note('没有收到回执，请重新确认同一次操作。',true);}
      else note(e.message||'请稍后再试。',true);
    }finally{busy=false;if(here())controls();}
  }
  const check=()=>{if(!here())close();};
  function close(){
    if(closed)return;
    closed=true;++serial;clearInterval(timer);life.abort();
    host.removeEventListener('box:profile',check);
    for(const event of ['box:scenechanged','box:logout'])host.removeEventListener(event,close);
  }
  root.BoxSceneCounter={close};
  function go(destination){
    if(free()&&readingBook)host.postMessage({type:'box-world:journey-go',rule:'puzzle',destination},location.origin);
  }
  $('partners').onclick=()=>turnPage(!readingBook);
  $('start').onclick=()=>turnPage(false);
  $('equip').onclick=()=>{if(model?.book?.map)go('camp');else if(!model?.room)go('midao');};
  $('card').onclick=()=>{if(model?.book?.card)go('card');};
  $('join').onclick=()=>join($('code').value.trim());
  $('code').onkeydown=e=>{if(e.key==='Enter')$('join').click();};
  for(const id of ['solo','create'])$(id).onclick=()=>{
    if(free()&&!model.room)send({action:'create',picture:chosen,solo:id==='solo'});
  };
  $('hint').onclick=()=>{
    if(!free()||model.room?.phase!=='play')return;
    numbers=!numbers;board(model.room);controls();note(numbers?'编号就是目标格。左上角是 1，右下角是 12。':tip());
  };
  $('back').onclick=()=>{
    if(!free()||!model.room)return;
    if(model.room.phase==='over')return send(context('leave'));
    asking=context('leave');note('确定离开？本局会结束。');controls();$('cancel').focus();
  };
  $('cancel').onclick=()=>{if(asking){asking=null;controls();note(tip());refresh();}};
  $('confirm').onclick=()=>{if(asking)send(asking);};
  $('retry').onclick=()=>{if(retry)send(retry);};
  root.addEventListener('pagehide',close,{once:true});
  root.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||busy||!here())return;
    if(asking)$('cancel').click();else host.postMessage({type:'box-world-close-game'},location.origin);
  });
  if(!here()){note('请从游戏大棚进入。',true);return;}
  for(const event of ['box:scenechanged','box:logout'])host.addEventListener(event,close);
  host.addEventListener('box:profile',check);
  controls();refresh();timer=setInterval(refresh,1500);
})(window);
