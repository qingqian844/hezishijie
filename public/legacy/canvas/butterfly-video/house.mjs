// 第 2 集 25:45–25:53 只拍到价签、解锁提示和关闭。
// 按牌价确认、开位顺序和收据界面是本机重温。所有库存来自当前农场。
const labels=[
  ['blue','灰蝶',6,'white'],['pieris','粉蝶',40,'white'],['apollo','绢蝶',10,'yellow'],
  ['swallowtail','凤蝶',65,'yellow'],['pearl','珍蝶',20,'red'],['tiger','斑蝶',120,'red'],
  ['ring','环蝶',30,'purple'],['morpho','闪蝶',150,'purple']
];
const ticket=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const integer=(x,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const station=x=>integer(x,1,120);
const row=id=>labels.find(item=>item[0]===id);
const amount=id=>row(id)?.[2];
const validOrder=q=>uuid(q?.requestId)&&!!row(q.kind)&&station(q.server)&&integer(q.before,amount(q.kind));
export function readOffer(farm,time){
  const h=farm?.pollen?.videoHouse,items=farm?.butterflies;
  if(!ticket(h?.ticket)||h.maxLevel!==20||!integer(farm.level,1,h.maxLevel)||!integer(farm.magicCrystals)||
     !Array.isArray(h.kinds)||h.kinds.length!==labels.length||!Array.isArray(items)||!integer(h.fastSlot,1,4)||
     JSON.stringify(h.levels)!=='[1,3,15,25]'||labels.some(([id,name,cost],i)=>{
       const k=h.kinds[i];return !k||k.id!==id||k.name!==name||k.cost!==cost;
     }))return null;
  const seen=new Set();
  for(const item of items){
    if(typeof item?.id!=='string'||!item.id||seen.has(item.id))return null;
    seen.add(item.id);
  }
  const regular=Math.max(h.fastSlot,h.levels.filter(level=>farm.level>=level).length);
  if(!(h.envoySlots===0&&h.envoyUntil===null||h.envoySlots===2&&integer(h.envoyUntil)&&h.envoyUntil>time)||
     regular!==h.regularCapacity||h.capacity!==regular+h.envoySlots||h.overflow!==Math.max(0,items.length-h.capacity))return null;
  return h;
}
function receipt(q,r){
  return validOrder(q)&&uuid(r?.receiptId)&&uuid(r.butterfly?.id)&&r.butterfly.kind===q.kind&&
    integer(r.butterfly.createdAt,0,8640000000000000-28800000)&&r.mode==='video'&&r.cost===amount(q.kind)&&
    r.before===q.before&&r.after===r.before-r.cost&&integer(r.after)&&typeof r.replayed==='boolean';
}
export function validCheck(q,actor,server,r){
  if(!validOrder(q)||!station(server)||r?.action!=='checkVideoButterfly'||r.mode!=='video'||
     r.account!==actor||r.server!==server||r.scene!=='farm'||r.kind!==q.kind||r.requestId!==q.requestId||
     r.profile||r.farm||r.serverTime!=null)return false;
  return r.found===false?Object.keys(r).length===8:
    r.found===true&&r.saleServer===q.server&&r.replayed===true&&receipt(q,r);
}
export function validCommit(q,actor,server,body,r){
  const f=r?.farm,p=r?.profile;
  if(!validOrder(q)||!receipt(q,r)||body?.account!==actor||body.server!==server||body.server!==q.server||
     !ticket(body.ticket)||body.action!=='summonVideoButterfly'||body.confirmed!==true||body.unitPrice!==r.cost||body.kind!==q.kind||
     body.requestId!==q.requestId||r.requestId!==q.requestId||r.server!==server||
     f?.owner?.account!==actor||p?.account!==actor||p.server!==server||p.scene!=='farm'||p.visitOwner!==actor||
     p.visitTeamId!=null||!integer(r.serverTime)||r.serverTime<r.butterfly.createdAt||!readOffer(f,r.serverTime))return false;
  return r.replayed||(f.magicCrystals===r.after&&f.butterflies.length<=f.pollen.videoHouse.capacity&&
    f.butterflies.some(k=>k.id===r.butterfly.id&&k.kind===q.kind));
}
export function createHouse(root,ui,helpers){
  const {make,button}=ui;
  const {reelKey,onFarm,rememberOwned,species,colour}=helpers;
  const saved=new Map();
  let state=null;
  function pending(actor){
    if(saved.has(actor))return saved.get(actor);
    try{
      const t=root.sessionStorage?.getItem(reelKey(actor));
      if(t&&t.length<230){
        const q=JSON.parse(t);
        if(validOrder(q)){saved.set(actor,q);return q;}
      }
    }catch{}
    return null;
  }
  function remember(actor,q){
    if(q)saved.set(actor,q);else saved.delete(actor);
    try{
      if(q)root.sessionStorage?.setItem(reelKey(actor),JSON.stringify(q));
      else root.sessionStorage?.removeItem(reelKey(actor));
    }catch{} // 存储关闭时保留当前页的原单。
  }
  function leave(){
    state?.reader?.abort();state=null;
  }
  function enter(origin){
    leave();
    state={...origin,view:'stock',page:0,selected:null,done:null,retry:false,focus:'',message:''};
    ui.paint();
  }
  function verified(result,body){
    const q=pending(ui.actor);
    if(!validCommit(q,ui.actor,ui.server,body,result))return false;
    remember(ui.actor,null);
    if(state?.actor===ui.actor&&state.server===ui.server){
      state.done={...result.butterfly,cost:result.cost,before:result.before,after:result.after,server:q.server};
      state.selected=null;state.message='';state.focus='done';
    }
    return true;
  }
  function tip(s,text){
    s.selected=null;s.message=text;s.focus='reset';ui.paint();
  }
  function refresh(){root.BoxFarm?.refresh?.();}
  async function check(s,q){
    const room={actor:s.actor,server:s.server,epoch:root.BoxOnline?.sceneEpoch};
    if(!onFarm(room)||s.reading||q!==pending(ui.actor))return tip(s,'请先等自己的农场连好站台。');
    s.epoch=room.epoch;
    s.message='';s.retry=false;s.reading=true;
    s.reader=root.AbortController?new root.AbortController():null;
    ui.paint();
    let r;
    try{
      r=await root.BoxAPI.request('/api/farm/action',{method:'POST',adoptProfile:false,
        body:{action:'checkVideoButterfly',kind:q.kind,requestId:q.requestId},signal:s.reader?.signal});
    }catch{}
    if(s!==state||s.actor!==ui.actor||q!==pending(s.actor))return;
    s.reading=false;s.reader=null;
    if(!onFarm(s)||!validCheck(q,s.actor,s.server,r))return tip(s,'还没核对到相符的原单，请稍后再查。');
    if(r.found){
      remember(s.actor,null);
      s.done={...r.butterfly,cost:r.cost,before:r.before,after:r.after,server:r.saleServer,checked:true};s.focus='done';
    }else{
      s.message=q.server===s.server&&q.before===ui.farm.magicCrystals?'暂未查到。可稍后再查，或用原编号重试。':'暂未查到。站台或余额已变化，不能重试原单。';
      s.retry=true;s.focus='check';
    }
    ui.paint();refresh();
  }
  async function commit(s,k,quote,repeat){
    const h=readOffer(ui.farm,ui.time()),prior=pending(s.actor);
    if(!onFarm(s)||!h||h.ticket!==quote||h.capacity<=ui.farm.butterflies.length||k.cost>ui.farm.magicCrystals||
       !s.selected||s.selected.ticket!==quote||s.selected.id!==k.id||
       (prior&&(!repeat||prior.kind!==k.id||prior.before!==ui.farm.magicCrystals||prior.server!==s.server))){
      tip(s,'农场余额、蝶位或站台有变化，请重读后再选。');refresh();return;
    }
    const q=prior||{kind:k.id,requestId:ui.uuid(),before:ui.farm.magicCrystals,server:s.server};
    if(!validOrder(q))return tip(s,'这张单没有生成，请重开蝴蝶之家。');
    s.retry=false;s.selected=null;s.sending=true;s.message='';
    remember(s.actor,q);
    await ui.act('summonVideoButterfly',{account:s.actor,server:q.server,kind:q.kind,unitPrice:k.cost,
      ticket:quote,requestId:q.requestId,confirmed:true});
    if(s===state&&ui.actor===s.actor&&s.server===ui.server){
      s.sending=false;
      if(pending(s.actor))s.message='尚未确认是否成交，请先核对原单。';
      ui.paint();
    }
  }
  function tick(){
    const s=state,until=ui.farm?.pollen?.videoHouse?.envoyUntil;
    if(s&&until&&ui.time()>=until&&until!==s.expired&&!ui.busy&&!s.reading){
      s.expired=until;tip(s,'密使临时位已到期，请重新确认余位。');refresh();
    }
  }
  function sprite(id){
    const face=make('span','bv-wing');face.dataset.id=id??'pearl';face.setAttribute('aria-hidden','true');return face;
  }
  function draw(panel,resources){
    const s=state;
    if(!s||s.actor!==ui.actor||s.server!==ui.server||!ui.own())return false;
    const farm=ui.farm,h=readOffer(farm,ui.time()),items=farm.butterflies||[],order=pending(s.actor);
    const blocked=ui.busy||s.reading||s.sending;
    const click=(css,label,text,fn,disabled=false,focus='')=>{
      const b=button(css,label,()=>{
        if(!b.disabled&&s===state&&ui.current(panel)&&ui.own()&&!ui.busy&&ui.actor===s.actor&&ui.server===s.server)fn();
      });
      b.disabled=!!disabled||!!blocked;
      if(text)b.textContent=text;
      if(focus&&focus===s.focus&&!b.disabled){
        s.focus='';
        Promise.resolve().then(()=>{if(s===state&&ui.current(panel))b.focus?.({preventScroll:true});});
      }
      return b;
    };
    const exit=()=>{leave();ui.paint();};
    const use=b=>{rememberOwned(b.id);exit();};
    panel.classList.add('farm-film');
    panel.setAttribute('aria-label','录像价签 · 召唤蝴蝶');
    panel.querySelector('.farm-magic-balance')?.remove();
    const title=panel.querySelector('.farm-dialog-title');
    if(title)title.textContent='召唤蝴蝶';
    const back=click('bv-back','返回常规版蝴蝶之家','‹ 常规版 · 3 水晶',exit);
    const wallet=make('div','bv-cash');
    wallet.append(make('span','','农场 '+farm.level+' 级'),make('i','bv-crystal'),make('b','',farm.magicCrystals+' 魔法水晶'));
    panel.append(back,wallet);
    if(!h){
      const warning=make('div','bv-bad');
      warning.append(make('b','','蝶位或价签有变动，请重读农场核对。'),
        click('bv-action','重读农场','重读农场',refresh));
      panel.append(warning);return true;
    }
    if(s.selected&&s.selected.ticket!==h.ticket){
      s.selected=null;s.message='报价已更新，请重新选择。';s.retry=false;
    }
    const flower=make('section','bv-flower');
    const pick=id=>{
      s.done=null;s.message='';s.selected={id,ticket:h.ticket};s.focus='card-'+id;ui.paint();
    };
    const waitOrder=order&&!(s.retry&&s.selected);
    // 原片 LV6 的左下两瓣有色，左上、正上是等级位，右侧两瓣为密使位。
    for(let i=0;i<6;i++){
      const envoy=i>=4;
      const active=envoy?h.envoySlots>0:i<h.regularCapacity;
      const index=envoy?h.regularCapacity+(i-4):i,owned=active&&items[index];
      const name=species(owned?.kind??'pearl')?.name||'蝴蝶';
      const title=(envoy?'密使位 '+(i-3):'常规位 '+(i+1));
      const tag=owned?name:active?'空位':envoy?'成为密使\n自动解锁':'农场等级\n'+h.levels[i]+'级解锁';
      const label=title+' '+tag.replace('\n','')+(owned?'，返回常规版准备放飞':'');
      const petal=click('bv-petal',label,'',()=>{
        if(owned)return use(owned);
        const info=envoy?(active?'密使位只在体验期内开放。':'成为密使后自动开放两个临时位。'):
          i===3&&!active?'片中标为 25 级。当前农场最高 20 级，常规版已提前开启的位置保留。':
          i<2?'前两位按本机规则在 1、3 级开放。':active?'常规版已开的常规位在这里也能用。':'农场升到 '+h.levels[i]+' 级后开放。';
        tip(s,info);
      },!!waitOrder||!!s.done);
      petal.dataset.place=String(i+1);
      petal.dataset.state=owned?'occupied':active?'open':'locked';
      if(owned)petal.append(sprite(owned.kind));
      if(!active&&envoy)petal.append(make('i','bv-lock'));
      petal.append(make('b','',tag));flower.append(petal);
    }
    const centre=make('div','bv-centre');
    centre.append(make('b','','我的蝴蝶'),make('strong','',items.length+' / '+h.capacity));
    flower.append(centre);
    const list=make('section','bv-rack');list.setAttribute('aria-label','八种录像价签');
    for(const [i,k]of h.kinds.entries()){
      const card=click('bv-card',k.name+' '+k.cost+' 魔法水晶','',()=>pick(k.id),!!order||!!s.done,'card-'+k.id);
      card.setAttribute('aria-pressed',String(s.selected?.id===k.id));card.dataset.kind=k.id;
      const pin=make('i','bv-pollen');pin.dataset.colour=labels[i][3];
      const cost=make('span','bv-price');cost.append(make('i','bv-crystal'),make('strong','','×'+k.cost));
      card.append(sprite(k.id),pin,make('b','',k.name),cost);
      list.append(card);
    }
    const blank=make('div','bv-empty');blank.setAttribute('aria-hidden','true');list.append(blank);
    panel.append(flower,list);
    const card=make('section','bv-note'),buttons=make('div','bv-choices');
    const text=make('div','bv-lines');text.setAttribute('role','status');
    const line=(a,b)=>text.append(make('b','',a),make('span','',b));
    const ok=(label,name,fn,off=false,focus='')=>click('bv-action',label,name,fn,off,focus);
    const reset=()=>{s.done=null;s.selected=null;s.message='';s.focus='card-blue';ui.paint();};
    if(s.done){
      const r=s.done,live=items.find(b=>b.id===r.id&&b.kind===r.kind);
      line((r.checked?'原单已核对':'召唤成功')+' · '+species(r.kind).name+' · '+r.server+' 号站成交',
        '当时 '+r.before+' − '+r.cost+' = '+r.after+' 魔法水晶'+(r.checked?'，本次只查单。':'，已放入蝶位。'));
      buttons.append(ok('继续查看录像价签','继续查看',reset,false,'done'));
      if(live)buttons.append(ok('返回常规版准备放飞','准备放飞 ›',()=>use(live)));
    }else if(s.discard&&order){
      line('确定收起这张待核对的单？','原单可能仍在处理。收起不会取消成交，请先核对库存。');
      buttons.append(ok('保留待核单','保留原单',()=>{s.discard=false;ui.paint();}));
      buttons.append(click('bv-minor','确认收起待核单','确认收起',()=>{
        if(order!==pending(s.actor))return;
        remember(s.actor,null);s.retry=false;s.discard=false;reset();refresh();
      }));
    }else if(waitOrder||s.sending){
      const k=species(order?.kind);
      line(s.sending?'正在确认召唤…':'待核对 · '+(k?.name||'蝴蝶')+' · '+(order?.server||s.server)+' 号站',
        s.reading?'正在核对原单，不会再次扣款。':s.message||'请先查原单，查单不会再次扣款。');
      buttons.append(ok('核对录像原单','核对原单',()=>check(s,order),!order,'check'));
      if(s.retry&&order?.server===s.server&&order.before===farm.magicCrystals){
        buttons.append(ok('选回原编号','重看原单',()=>pick(order.kind)));
      }
      if(s.retry)buttons.append(click('bv-minor','收起未查到的原单','收起',()=>{s.discard=true;ui.paint();}));
    }else if(s.selected){
      const k=h.kinds.find(k=>k.id===s.selected.id),after=resources.magicCrystals-k.cost;
      const full=items.length>=h.capacity;
      line(k.name+' · 需 '+k.cost+' 魔法水晶',
        full?'蝶位已满，返回常规版放飞后再来。':after<0?'还差 '+(-after)+' 颗水晶。可返回常规版单独选择。':
        '本机按价签扣款　'+resources.magicCrystals+' − '+k.cost+' = '+after+' 魔法水晶');
      buttons.append(click('bv-minor','取消录像召唤','再想想',reset));
      buttons.append(ok('确认召唤'+k.name,full?'蝶位已满':after<0?'余额不足':order?'确认原单':'确认召唤',
        ()=>commit(s,k,h.ticket,!!order),full||after<0));
    }else if(s.message){
      line('蝶位说明',s.message);
      buttons.append(ok('返回价签','知道了',reset,false,'reset'));
    }else{
      line('录像价签 · 先选蝶，再确认',h.overflow?'已有 '+h.overflow+' 只超出本版容量，原蝶保留，可去放飞。':'花粉可以培育种子，右侧小图仅作录像标记。');
      buttons.append(ok('去种子培育中心','种子培育中心 ›',()=>{if(!ui.center?.())tip(s,'培育中心还在准备，请稍后再试。');}));
    }
    card.append(text,buttons);panel.append(card);
    const shelf=make('section','bv-shelf');
    const colours=['white','red','purple','three','five','seven'],pollen=farm.pollen.stock||{};
    const maxPage=Math.ceil(items.length/6);
    if(s.page>maxPage)s.page=0;
    const index=s.page;
    const page=d=>{s.page=(index+d+maxPage+1)%(maxPage+1);ui.paint();};
    const heading=index?'我的蝴蝶 · '+index+'/'+maxPage:'我的花粉';
    shelf.append(make('h3','',heading),click('bv-arrow bv-prev','上一页','‹',()=>page(-1),!maxPage));
    for(let i=0;i<6;i++){
      const id=colours[i],b=items[(index-1)*6+i];
      const recipe=ui.recipes.find(r=>r.pollen===id);
      const n=pollen[id]||0;
      const cell=index&&b?click('bv-cell','选中第 '+((index-1)*6+i+1)+' 只蝴蝶','',()=>use(b)):
        !index&&n?click('bv-cell',colour(id)+' '+n,'',()=>{if(id==='white'&&farm.starStudy)ui.star();else if(recipe)ui.study(recipe.id);else ui.center?.();}):
        make('div','bv-cell bv-nothing');
      if(index&&b)cell.append(sprite(b.kind),make('b','',species(b.kind??'pearl')?.name||'蝴蝶'));
      else if(!index&&n){
        const flower=make('i','bv-pollen');flower.dataset.colour=id;
        cell.append(flower,make('b','',colour(id).replace('花粉','')+' ×'+n));
      }else cell.append(make('b',''));
      shelf.append(cell);
    }
    shelf.append(click('bv-arrow bv-next','下一页','›',()=>page(1),!maxPage));panel.append(shelf);
    panel.append(make('small','bv-foot','本机重温 · 前两位按 1、3 级开放，当前最高 20 级。按牌价确认后扣水晶，和常规版共用库存。'));
    return true;
  }
  return {enter,leave,tick,pending,draw,verified,get visible(){return !!state;}};
}
