(function(root){
 'use strict';
 if(root.createFarmTalent)return;
 const info=[['talent-star','闪闪星',5],['talent-melon','顶呱呱',20],['talent-crown','金皇冠',50]];
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 root.createFarmTalent=function(ui){
  const {make,button}=ui;
  const waiting=new Map();
  let seeds=[],ask=null;
  const byId=id=>seeds.find(s=>s.id===id);
  const key=()=>ui.actor+'@'+ui.server;
  function catalogue(rows){
   seeds=Array.isArray(rows)&&rows.length===info.length&&info.every(([id,name,ties],i)=>{
    const r=rows[i];
    return r?.id===id&&r.cropId===id&&r.name===name&&r.ties===ties&&r.magic===ties&&r.growthMs===180000&&
     r.level===1&&r.exchangeOnly===true&&r.reconstructed===true&&r.seedPrice===undefined;
   })?rows:[];
   return seeds;
  }
  function valid(v,farm){
   return seeds.length===3&&v?.version===1&&count(v.round)&&v.round>0&&count(farm?.magicCrystals)&&
    seeds.every(s=>count(v.collected?.[s.id])&&count(farm.seeds?.[s.id]??0))&&
    (v.round===1?v.last===null:record(v.last)&&v.last.round===v.round-1);
  }
  function record(r){
   const row=byId(r?.cropId);
   return !!row&&r.quantity===1&&r.version===1&&r.currency==='magic'&&r.cost===row.magic&&
    count(r.after)&&count(r.before)&&r.before===r.after+r.cost&&count(r.round)&&r.round>0&&
    count(r.total)&&r.total>0&&count(r.at)&&count(r.server)&&!!r.server&&typeof r.requestId==='string'&&!!r.requestId;
  }
  function matches(r,q){
   return record(r)&&q&&r.requestId===q.requestId&&r.round===q.round&&r.cropId===q.cropId&&r.server===q.server&&
    r.cost===q.unitPrice&&r.currency===q.currency&&r.version===q.offerVersion&&q.confirmed===true;
  }
  function verified(result,body){
   const {profile:p,exchange:r,farm:f}=result,v=f?.talentGarden;
   if(!p||p.scene!=='farm'||String(p.account)!==ui.actor||p.visitOwner!==p.account||p.server!==ui.server||
      result.readOnly||!result.receiptId||typeof result.replayed!=='boolean'||result.requestId!==body.requestId||
      !matches(r,body)||!valid(v,f)||v.round<=r.round||!result.replayed&&
      (!matches(v.last,body)||r.at!==result.serverTime||v.last.total!==r.total||v.last.after!==r.after||
       f.magicCrystals!==r.after||f.seeds[body.cropId]!==r.total))return false;
   waiting.delete(key());return true;
  }
  function entry(area){
   if(!ui.own()||!valid(ui.farm?.talentGarden,ui.farm))return;
   const b=button('farm-scene-feature farm-talent-entry','达人种子大兑换',()=>{
    if(ui.area()===area&&ui.own()&&!ui.busy)ui.open();
   });
   b.disabled=ui.busy;b.title='达人种子大兑换';
   b.append(make('i'),make('span','','达人种子'));area.append(b);
  }
  function render(panel){
   panel.classList.add('farm-talent');
   const f=ui.farm,v=f.talentGarden;
   if(!ui.own()||!valid(v,f)){panel.append(make('p','','记录有变化，请回到自己的农场重新打开。'));return;}
   const who=key(),live=()=>ui.current(panel)&&ui.own()&&!ui.busy&&who===key()&&ui.farm?.talentGarden?.round===v.round;
   if(matches(v.last,waiting.get(who)))waiting.delete(who);
   if(ask&&(ask.round!==v.round||ask.who!==who))ask=null;
   const pending=waiting.get(who);
   function action(label,cl,fn,off=false){
    const el=button(cl,label,()=>{if(!off&&live())fn();});
    el.disabled=ui.busy||off;el.textContent=label;return el;
   }
   function pay(row){
    const requestId=ui.uuid();
    if(!requestId){ui.message('暂时无法兑换，请重新打开。',true);return;}
    const q={requestId,cropId:row.id,unitPrice:row.magic,currency:'magic',offerVersion:v.version,round:v.round,
     server:ui.server,confirmed:true};
    waiting.set(who,q);ask=null;ui.act('talentSeed',q);
   }
   const top=make('div','talent-ribbon');
   top.append(make('b','','种植达人'),make('span','','普通作物每株 2 根头绳'),make('strong','','魔法水晶　'+f.magicCrystals));
   const cards=make('div','talent-cards');
   for(const s of seeds){
    const card=make('article','talent-card'),stock=f.seeds?.[s.id]??0;
    card.dataset.crop=s.id;
    const hint=make('strong','talent-price',s.magic+' 颗魔法水晶');
    const go=action('兑换'+s.name+'种子','talent-order',()=>{ask={id:s.id,who,round:v.round};ui.paint();},
     !!ask||!!pending||s.magic>f.magicCrystals);
    go.textContent=s.magic<=f.magicCrystals?'兑换一颗':'还差 '+(s.magic-f.magicCrystals)+' 颗';
    const plant=action('去播种'+s.name,'talent-sow',()=>ui.bag(s.id),!stock||!!ask||!!pending);
    plant.textContent='种子 × '+stock+(stock?'　去播种 ›':'');
    card.append(make('h3','',s.name),ui.art(s),make('b','talent-payout','收获　+'+s.ties+' 根头绳'),hint,go,plant);
    cards.append(card);
   }
   const bar=make('div','talent-confirm');bar.setAttribute('aria-live','polite');
   if(pending){
    bar.append(make('b','',ui.busy?'正在核对本次兑换…':'尚未收到'+byId(pending.cropId).name+'种子的兑换回执。'),
     action('重试原兑换','talent-yes',()=>ui.act('talentSeed',pending)));
   }else if(ask){
    const s=byId(ask.id);
    bar.append(make('b','','用 '+s.magic+' 颗魔法水晶换一颗'+s.name+'种子？'),
     action('再想想','talent-no',()=>{ask=null;ui.paint();}),
     action('确认兑换','talent-yes',()=>pay(s),f.magicCrystals<s.magic));
   }else{
    const r=v.last,text=r?'上次兑换　'+byId(r.cropId).name+'种子 +1　·　魔法水晶 −'+r.cost:
     '浇水、洒阳光或出售普通作物，都能收集魔法水晶。';
    bar.append(make('span','',text),action('刷新记录','talent-no',()=>ui.refresh()));
   }
   const box=make('div','talent-box');
   box.append(make('b','','达人作物仓库'),...seeds.map(s=>make('span','',s.name+' × '+v.collected[s.id])));
   panel.append(top,cards,bar,box,make('p','talent-note','本地重温　兑换价与 3 分钟成长期为本地设定。按株计算，增产不额外加头绳。'));
  }
  return {byId,catalogue,entry,render,verified,reset(){ask=null;},
   failed(body,status){
    if([400,403,404,409].includes(status)&&waiting.get(key())?.requestId===body.requestId)waiting.delete(key());
   }};
 };
})(window);
