(function(root){
  'use strict';
  const host=root.parent,$=id=>document.getElementById(id),api=root.BoxAPI,life=new AbortController();
  const profile=host===root?null:host.BoxAPI?.getProfile?.();
  const owner=profile&&{account:profile.account,scene:profile.scene,server:profile.server};
  const images={'64000001':'dojo-bands','64000002':'dojo-mud'};
  let model=null,selected=null,pending=null,busy=false,closed=false;
  function here(data){
    if(closed)return false;
    const p=owner&&host.BoxAPI?.getProfile?.();
    const same=v=>!!v&&owner.account===v.account&&owner.scene===v.scene&&owner.server===v.server;
    return !!owner&&same(p)&&host.BoxScenes?.current===owner.scene&&(!data||same(data));
  }
  function notice(text,bad=false){
    $('status').textContent=text;
    $('status').classList.toggle('bad',bad);
  }
  function node(tag,text){
    const el=document.createElement(tag);
    if(text!==undefined)el.textContent=text;
    return el;
  }
  function draw(){
    $('refresh').disabled=busy;
    $('yeast').hidden=!host.BoxGame?.openRaft;
    $('yeast').disabled=busy||!!selected||!!pending;
    $('sell').hidden=$('cancel').hidden=!selected;
    $('sell').disabled=$('cancel').disabled=busy;
    $('sell').textContent=busy?'正在核对…':pending?'查收回执':'确认出售';
    $('wallet').textContent=model?String(model.coins):'—';
    $('goods').replaceChildren();
    if(!model)return;
    $('hint').textContent=!model.enrolled?'先去密道和铁甲守卫聊一聊，成为隐卫再来吧！':
      model.scene==='3'?'做到「城西轶事」最后一步时，卖一份就好！':'海滩也收材料，城西轶事请到城西寄售箱办理。';
    for(const row of model.offers){
      const card=node('div'),image=node('img'),desc=node('div');
      card.className='item';image.src='assets/'+images[row.itemId]+'.svg';image.alt='';
      desc.append(node('h3',row.name),node('p','背包：'+row.count+' 份　收购价：'+row.price+' 盒币'));
      const pick=node('button',row.count?'卖一份':'没有了');
      pick.disabled=busy||!!selected||!row.count;
      pick.setAttribute('aria-label','卖一份'+row.name);
      pick.onclick=()=>{
        if(!here()||busy||selected||!row.count||!model?.offers.includes(row))return;
        selected=row;draw();notice('卖掉 1 份'+row.name+'，换 '+row.price+' 盒币吗？');$('cancel').focus();
      };
      card.append(image,desc,pick);$('goods').append(card);
    }
  }
  async function update(body){
    if(busy||!here()){if(!busy)notice('请从巴拉布城西或海滩的收购摊进入。',true);return;}
    busy=true;draw();notice(body?'正在核对材料…':'正在数背包里的材料…');
    try{
      const reply=await api.request('/api/kunta/'+(body?'action':'merchant'),{
        method:body?'POST':'GET',body,signal:life.signal,adoptProfile:false
      });
      const data=body?reply.merchant:reply;
      if(!here())return;
      if(!here(data)||!Array.isArray(data.offers)||!data.offers.every(row=>Object.hasOwn(images,row.itemId))||
          body&&(!reply.sale||!reply.profile||!here(reply.profile)||reply.sale.itemId!==body.itemId))
        throw Error('没有读到收购回执。');
      model=data;selected=pending=null;
      if(body){
        host.BoxAPI.adopt(reply.profile);
        notice((reply.replayed?'已查到上次交易：':'成交！')+reply.sale.name+' −1，盒币 +'+reply.sale.coinsAdded+
          (reply.advanced?'。城西轶事已完成，记得打开任务书领奖！':'。'));
      }else notice(model.enrolled?'选一件多余的材料吧。臭臭泥还可以用来解锁道场训练。':'还没有隐卫背包，不能出售哦。');
    }catch(error){
      if(!here())return;
      if(body&&(!error.status||error.status>=500))notice('没有收到回执，点「查收回执」核对同一笔交易，或刷新背包。',true);
      else{model=selected=pending=null;notice((error.message||'读取失败')+'，请刷新。',true);}
    }finally{busy=false;if(here())draw();}
  }
  $('cancel').onclick=()=>{
    if(!here()||busy)return;
    const uncertain=!!pending;selected=pending=null;
    if(uncertain){model=null;update();return;}
    draw();notice('材料还在背包里。');
  };
  $('yeast').onclick=()=>{if(here()&&!busy&&!selected&&!pending)host.BoxGame?.openRaft?.('stall');};
  $('refresh').onclick=()=>{if(!busy&&here()){selected=pending=null;update();}};
  $('sell').onclick=()=>{
    if(!here()||busy||!selected)return;
    pending??={action:'sellMaterial',itemId:selected.itemId,requestId:crypto.randomUUID(),
      server:model.server,scene:model.scene,expectedRevision:model.revision};
    update(pending);
  };
  function leave(){
    closed=true;life.abort();
    for(const name of ['box:scenechanged','box:logout'])host.removeEventListener(name,leave);
  }
  root.addEventListener('pagehide',leave,{once:true});
  for(const name of ['box:scenechanged','box:logout'])host.addEventListener(name,leave);
  root.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||busy||!here())return;
    if(selected)$('cancel').click();else host.postMessage({type:'box-world-close-game'},location.origin);
  });
  update();
})(window);
