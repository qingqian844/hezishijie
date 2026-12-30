(function(root){
  'use strict';
  const host=root.parent,$=id=>document.getElementById(id),life=new AbortController();
  const owner=host===root?null:host.BoxAPI?.getProfile?.();
  const shop=location.hash==='#stall',supply={'12098':'螃蟹','12099':'冰西瓜','12100':'发酵粉'};
  const ids=['','12098','12099','12100'];
  let previous='',model=null,busy=false,closed=false,check=null,retry=null,polling=false,timer,count=1,item='',serial=0;
  const same=p=>!!owner&&p?.account===owner.account&&p.server===owner.server&&p.scene===owner.scene;
  function here(){return !closed&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===owner.scene;}
  function node(tag,text){
    const el=document.createElement(tag);
    if(text!==undefined)el.textContent=text;
    return el;
  }
  function art(src,alt,css='bob'){
    const img=node('img');img.src=src;img.alt=alt;img.className=css;return img;
  }
  function button(text,run,disabled=false){
    const el=node('button',text);
    el.disabled=disabled;el.onclick=()=>{if(el.isConnected&&!disabled&&free())run();};
    return el;
  }
  function note(text,bad=false){$('message').textContent=text;$('message').classList.toggle('bad',bad);}
  const free=()=>here()&&!busy&&!check&&!retry&&!!model;
  function controls(){
    $('cross').hidden=shop||!!model?.room||owner?.scene!=='beach';$('cross').disabled=!free();
    $('retry').hidden=!retry;$('retry').disabled=busy;
    $('confirm').hidden=!check;$('return').hidden=!check;
    $('back').disabled=$('join').disabled=$('create').disabled=$('solo').disabled=!free();
    if(shop&&model){
      $('minus').disabled=!free()||count<=1;$('plus').disabled=!free()||count>=10;
      $('num').textContent=count+' 包';
      $('buy').disabled=!free()||model.coins<model.price*count;
      $('buy').textContent=model.coins<model.price*count?'盒币不足':'购买 · '+model.price*count+' 盒币';
      $('store').disabled=!free();
    }
  }
  function prompt(body,message,title){
    if(!free())return;
    check=body;note(message);$('confirm').textContent=title;controls();$('return').focus();
  }
  function lobby(){
    $('total').textContent=model.rooms.length?'· '+model.rooms.length+' 条':'';
    const list=$('list');list.replaceChildren();
    if(!model.rooms.length)list.append(node('p','海面静悄悄的，等你放下第一条木筏。'));
    for(const {name,code} of model.rooms){
      const row=button('',()=>join(code));
      row.append(node('span',name),node('b',code+' ›'));list.append(row);
    }
  }
  function join(code){
    if(!free()||model.room||shop)return;
    if(!/^[1-9]\d{5}$/.test(code)){note('请填写六位房间号。',true);return;}
    send({action:'join',code});
  }
  function context(action){const {id,revision}=model.room;return {action,id,revision};}
  function play(r){
    const {phase,seat,crew,wind,active}=r,mine=active===seat;
    const gust=wind===0?'无风':wind>0?'右风 → 落点右移一格':'左风 ← 落点左移一格';
    $('flag').textContent=(r.solo?'单人练手':'房间 '+r.code)+' · 第 '+r.turn+'/9 回';
    $('back').hidden=phase==='over';
    $('stats').replaceChildren(node('span','木筏 '+r.hp+'/3'),node('span',gust),node('span','章鱼 '+r.rival+'/4'));
    $('sea').replaceChildren();
    for(let i=0;i<5;i++){
      const water=node('div'),danger=r.danger.includes(i);
      if(danger)water.className='danger';
      if(i===r.enemy)water.append(art('ink.svg','章鱼'));
      water.append(node('i',danger?'危险':'～'));
      if(i===r.boat)water.append(art('raft.svg','木筏','bob boat'));
      water.append(node('b',i+1+' 道'));$('sea').append(water);
    }
    $('history').replaceChildren(...(r.log.length?r.log:['木筏避开红色水道，瞄准上方的章鱼！','选好投掷物再选水道，注意风向。']).map(x=>node('div',x)));
    $('items').replaceChildren();$('actions').replaceChildren();$('crew').replaceChildren();
    if(!r.solo)crew.forEach((name,i)=>$('crew').append(node('span',(seat===i?'你 · ':'搭档 · ')+name)));
    else $('crew').textContent='练习筏 · 道具无限，不扣背包';
    if(phase==='wait'){
      $('step').textContent='等待另一位船员';
      $('guide').textContent='请让搭档去同服海滩，点「你来划我来砸」，从列表加入或输入房间号。';
      $('actions').append(node('h2',r.code));return;
    }
    if(phase==='over'){
      $('step').textContent='本次航行结束';$('guide').textContent=r.result;
      $('actions').append(button('返回码头',()=>send(context('leave'))));return;
    }
    $('step').textContent=(mine?'轮到你':'等待搭档')+(phase==='row'?'划船':'投掷');
    if(phase==='row'){
      $('guide').textContent='避开红色水道，靠近章鱼。投掷只能瞄准船头正对或相邻的水道。';
      for(const step of [-1,0,1])$('actions').append(button(['左划','停桨','右划'][step+1],
        ()=>send({...context('row'),step}),!mine||r.boat+step<0||r.boat+step>4));
      return;
    }
    const explain={'':'小石子免费。瞄准一条水道，风会改变落点。','12098':'螃蟹命中时一次打掉两点体力。','12099':'冰西瓜护住木筏，本回合不受伤。','12100':'发酵粉会溅到落点两侧，飞出界外无效。'};
    $('guide').textContent=explain[item];
    for(const id of ids){
      const available=r.solo||!id||model.items[id]>0;
      const pick=button('',()=>{item=id;play(r);},!mine||!available);
      pick.setAttribute('aria-pressed',String(id===item));
      pick.append(art(id?'../../UI/item/'+id+'.svg':'stone.svg','',''),node('b',id?supply[id]:'石子'),
        node('em',!id||r.solo?'免费':'剩 '+model.items[id]));
      $('items').append(pick);
    }
    for(let i=r.boat-1;i<=r.boat+1;i++){
      if(i<0||i>4)continue;
      const land=i+wind;
      const title=(i+1)+' 道'+(wind?' → '+(land<0||land>4?'出界':land+1):'');
      $('actions').append(button(title,()=>{
        const body={...context('toss'),lane:i,item};
        if(item&&!r.solo)prompt(body,'投向 '+(i+1)+' 道？将消耗 1 个'+supply[item]+'，落空也会消耗。','确认投掷');
        else send(body);
      },!mine||land<0||land>4));
    }
  }
  function render(next,body){
    const old=model?.room,r=next.room;
    model=next;
    const stamp=JSON.stringify([r?.id,r?.revision,next.items,next.coins,next.rooms]);
    if(stamp!==previous||body){
      previous=stamp;item='';
      $('dock').hidden=shop||!!r;$('stall').hidden=!shop;$('match').hidden=$('back').hidden=shop||!r;
      if(shop){
        $('flag').textContent='路易88 · 专卖';
        $('price').textContent=next.price+' 盒币 / 包';
        $('stock').textContent='盒币 '+next.coins+' · 背包 '+next.items['12100']+' 包';
        note(body?'发酵粉 ×'+body.quantity+' 已放进背包。':'路易88 专卖 · 海滩双人木筏可用。');
      }else if(r){
        play(r);
        note(r.phase==='over'?r.result:r.phase==='wait'?'房号 '+r.code+' · 对方加入就开船。':
          r.solo?'练手不会消耗背包道具。':'每回合交换分工 · 关闭面板可以重进，离开海滩会解散。');
      }else{
        $('flag').textContent='海滩 · 木筏码头';lobby();
        note(old&&!body?'搭档已离开或木筏超时了。':'螃蟹去海滩赶海，冰西瓜去雪山挖宝，发酵粉找路易88。');
      }
    }
    controls();
  }
  async function refresh(){
    if(!here()||busy||check||retry||polling)return;
    const ticket=serial;polling=true;
    try{
      const data=await root.BoxAPI.request('/api/rafts',{signal:life.signal,adoptProfile:false});
      if(ticket!==serial||!here()||check||retry)return;
      if(!same(data))throw Error('请在当前场景重开木筏。');
      render(data);
    }catch(e){
      if(ticket===serial&&here()&&!check&&!retry){previous='';note(e.message||'海面起雾了，稍后自动重连。',true);}
    }finally{polling=false;}
  }
  async function send(body){
    if(busy||!here())return;
    ++serial;busy=true;check=retry=null;body.requestId??=crypto.randomUUID();controls();
    try{
      const data=await root.BoxAPI.request('/api/rafts/action',{method:'POST',body,signal:life.signal,adoptProfile:false});
      if(!here())return;
      if(!same(data)||data.profile&&!same(data.profile))throw Error('场景已改变。');
      if(data.profile&&data.profile.revision>=host.BoxAPI.getProfile().revision)host.BoxAPI.adopt(data.profile);
      if(here())render(data,body);
    }catch(e){
      if(!here())return;
      if(!e.status||e.status>=500){retry=body;note('暂时没收到回执，请重查同一笔操作。',true);}
      else{note(e.message||'稍后再试。',true);}
    }finally{busy=false;if(here())controls();}
  }
  function close(){
    if(closed)return;closed=true;life.abort();clearInterval(timer);
    for(const event of ['box:scenechanged','box:logout'])host.removeEventListener(event,close);
    host.removeEventListener('box:profile',checkPlace);
  }
  const checkPlace=()=>{if(!here())close();};
  root.BoxSceneCounter={close};
  $('cross').onclick=()=>{
    if(!shop&&free()&&!model.room&&owner.scene==='beach')host.BoxGame?.openYinweiFrame('canvas/rafts/duel.html?v=video-792','恐龙岛 · 四人木筏','beach');
  };
  $('create').onclick=()=>{if(free()&&!model.room)send({action:'create',solo:false});};
  $('solo').onclick=()=>{if(free()&&!model.room)send({action:'create',solo:true});};
  $('join').onclick=()=>join($('code').value.trim());
  $('code').onkeydown=e=>{if(e.key==='Enter')$('join').click();};
  $('minus').onclick=()=>{if(free()&&count>1){count--;controls();}};
  $('plus').onclick=()=>{if(free()&&count<10){count++;controls();}};
  $('buy').onclick=()=>prompt({action:'buy',quantity:count},'花 '+model.price*count+' 盒币购买 '+count+' 包发酵粉？','确认购买');
  $('store').onclick=()=>{if(free())host.BoxGame?.openYinweiFrame('canvas/yinwei/merchant.html','路易88的收购摊',owner.scene);};
  $('back').onclick=()=>{
    if(!free()||!model.room)return;
    if(model.room.phase==='over')send(context('leave'));
    else prompt(context('leave'),'确定解散木筏？本局将结束。','解散');
  };
  $('confirm').onclick=()=>{if(check)send(check);};
  $('return').onclick=()=>{if(check){check=null;note('已取消。');controls();}};
  $('retry').onclick=()=>{if(retry)send(retry);};
  root.addEventListener('pagehide',close,{once:true});
  root.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||busy||!here())return;
    if(check)$('return').click();else host.postMessage({type:'box-world-close-game'},location.origin);
  });
  if(!here()){note('请从海滩木筏或路易88的摊位进入。',true);return;}
  for(const event of ['box:scenechanged','box:logout'])host.addEventListener(event,close);
  host.addEventListener('box:profile',checkPlace);
  controls();refresh();timer=setInterval(refresh,shop?5000:1500);
})(window);
