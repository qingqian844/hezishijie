(function(root){
  'use strict';
  const host=root.parent,$=id=>document.getElementById(id),api=root.BoxAPI,life=new AbortController();
  const profile=host===root?null:host.BoxAPI?.getProfile?.();
  const owner=profile&&{account:profile.account,scene:profile.scene,server:profile.server};
  const amberId='old-honey-amber';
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
  const available=()=>model?.amber?[...model.offers,model.amber]:model?.offers||[];
  function draw(){
    $('refresh').disabled=busy;
    $('yeast').hidden=!host.BoxGame?.openRaft;
    $('provisions').hidden=!['matou','beach'].includes(owner?.scene)||!host.BoxGame?.openIsland;
    $('provisions').disabled=$('yeast').disabled=busy||!!selected||!!pending;
    $('sell').hidden=$('cancel').hidden=!selected;
    $('sell').disabled=$('cancel').disabled=busy;
    $('sell').textContent=busy?'正在核对…':pending?'查收回执':'确认出售';
    $('wallet').textContent=model?String(model.coins):'—';
    $('goods').replaceChildren();
    if(!model)return;
    $('hint').textContent=!model.enrolled?'不用加入隐卫，也能卖老蜜琥珀。普通琥珀请送到银行。':
      model.scene==='3'?'「城西轶事」只收隐卫材料。卖老蜜琥珀不计任务哦！':'这里也收材料，城西轶事请到城西办理。';
    for(const row of available()){
      const gem=row.itemId===amberId,unit=gem?'颗':'份';
      const card=node('div'),image=node('img'),desc=node('div');
      card.className='item';image.src=gem?'../dig_mine/assets/item/13.png':'assets/'+images[row.itemId]+'.svg';image.alt='';
      desc.append(node('h3',row.name),node('p','背包：'+row.count+' '+unit+'　收购价：'+row.price+' 盒币'));
      const pick=node('button',row.count?'卖一'+unit:'没有了');
      pick.disabled=busy||!!selected||!row.count;
      pick.setAttribute('aria-label','卖一'+unit+row.name);
      pick.onclick=()=>{
        if(!here()||busy||selected||!row.count||!available().includes(row))return;
        selected=row;draw();notice('卖掉 1 '+unit+row.name+'，换 '+row.price+' 盒币吗？');$('cancel').focus();
      };
      card.append(image,desc,pick);$('goods').append(card);
    }
  }
  async function update(body){
    if(busy||!here()){if(!busy)notice('请从城西、码头或海滩的收购摊进入。',true);return;}
    busy=true;draw();notice(body?'正在核对材料…':'正在数背包里的材料…');
    try{
      const reply=await api.request('/api/kunta/'+(body?'action':'merchant'),{
        method:body?'POST':'GET',body,signal:life.signal,adoptProfile:false
      });
      const data=body?reply.merchant:reply;
      if(!here())return;
      const valid=row=>row&&Number.isSafeInteger(row.count)&&row.count>=0&&typeof row.name==='string'&&
        Number.isSafeInteger(row.price)&&row.price>0;
      if(!data||!here(data)||!Array.isArray(data.offers)||!data.offers.every(row=>valid(row)&&Object.hasOwn(images,row.itemId))||
          data.amber!==undefined&&(!valid(data.amber)||data.amber.itemId!==amberId)||
          body&&(!reply.sale||!reply.profile||!here(reply.profile)||reply.sale.itemId!==body.itemId||
           reply.sale.coinsAdded!==selected.price||reply.sale.name!==selected.name||reply.profile.coins!==data.coins||
           body.action==='sellAmber'&&(!data.amber||reply.sale.quantity!==1||reply.advanced!==false)))
        throw Error('没有读到收购回执。');
      model=data;selected=pending=null;
      if(body){
        host.BoxAPI.adopt(reply.profile);
        notice((reply.replayed?'已查到上次交易：':'成交！')+reply.sale.name+' −1，盒币 +'+reply.sale.coinsAdded+
          (reply.advanced?'。城西轶事已完成，记得打开任务书领奖！':'。'));
      }else notice(model.enrolled?'选一件多余的材料吧。臭臭泥还可以用来解锁道场训练。':'梦乡矿场有机会挖出老蜜琥珀。隐卫材料要先去密道登记。');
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
  $('provisions').onclick=()=>{
    if(here()&&!busy&&!selected&&!pending&&!$('provisions').hidden)host.BoxGame.openIsland('supplies','路易88 · 探险补给');
  };
  $('yeast').onclick=()=>{if(here()&&!busy&&!selected&&!pending)host.BoxGame?.openRaft?.('stall');};
  $('refresh').onclick=()=>{if(!busy&&here()){selected=pending=null;update();}};
  $('sell').onclick=()=>{
    if(!here()||busy||!selected)return;
    const gem=selected.itemId===amberId;
    pending??={action:gem?'sellAmber':'sellMaterial',itemId:selected.itemId,requestId:crypto.randomUUID(),
      server:model.server,scene:model.scene,...(gem?{expectedCount:selected.count}:{expectedRevision:model.revision})};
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
