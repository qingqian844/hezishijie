(function(root){
 'use strict';
 if(root.createFarmFortune)return;
 const fruits=[['fortune-coin','金币'],['fortune-ingot','元宝'],['fortune-gem','砖石']];
 const bags=[['small','小福袋',5,70,25,5],['medium','中福袋',10,45,40,15],['large','大福袋',15,20,50,30]];
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 root.createFarmFortune=function(ui){
  const {make,button}=ui,waiting=new Map();
  let seeds=[],ask=null;
  const byId=id=>seeds.find(s=>s.id===id),key=()=>ui.actor+'@'+ui.server;
  function catalogue(rows){
   seeds=Array.isArray(rows)&&rows.length===3&&fruits.every(([id,fruit],i)=>{
    const s=rows[i];
    return s?.id===id&&s.cropId===id&&s.fruit===fruit&&s.name===fruit+'摇钱树'&&s.fortune===true&&
     s.exchangeOnly===true&&s.reconstructed===true&&s.growthMs===180000&&s.level===1&&
     s.yield===1&&s.xp===1&&s.seedPrice===undefined;
   })?rows:[];
   return seeds;
  }
  function record(r){
   const b=bags.find(row=>row[0]===r?.bagId);
   return !!b&&!!byId(r.cropId)&&r.version===1&&r.cost===b[2]&&r.currency==='magic'&&
    r.quantity===1&&count(r.before)&&count(r.after)&&r.after===r.before-r.cost&&count(r.at)&&
    count(r.round)&&r.round>0&&count(r.total)&&r.total>0&&count(r.server)&&r.server>0&&
    typeof r.requestId==='string'&&!!r.requestId;
  }
  function valid(f){
   const v=f?.fortuneGarden;
   return seeds.length===3&&v?.version===1&&count(v.round)&&v.round>0&&count(f.magicCrystals)&&
    seeds.every(s=>count(v.collected?.[s.id])&&count(f.seeds?.[s.id]??0))&&
    Array.isArray(v.bags)&&v.bags.length===3&&bags.every(([id,name,cost,...odds],i)=>{
     const b=v.bags[i];
     return b?.id===id&&b.name===name&&b.cost===cost&&Array.isArray(b.chances)&&b.chances.length===3&&
      odds.every((n,k)=>n===b.chances[k]);
    })&&(v.round===1?v.last===null:record(v.last)&&v.last.round===v.round-1);
  }
  function matches(r,q){
   return q&&record(r)&&q.requestId===r.requestId&&r.round===q.round&&q.bagId===r.bagId&&q.server===r.server&&
    q.currency===r.currency&&q.confirmed===true&&q.unitPrice===r.cost&&q.offerVersion===r.version;
  }
  function verified(result,q){
   const {profile:p,farm:f,fortune:r}=result,v=f?.fortuneGarden;
   if(!p||p.scene!=='farm'||p.visitOwner!==p.account||String(p.account)!==ui.actor||p.server!==ui.server||
      result.readOnly||typeof result.replayed!=='boolean'||!result.receiptId||result.requestId!==q.requestId||
      !valid(f)||!matches(r,q)||v.round<=r.round||
      v.round===r.round+1&&(!matches(v.last,q)||Object.keys(r).some(k=>v.last[k]!==r[k]))||
      !result.replayed&&(v.round!==r.round+1||result.serverTime!==r.at||
       f.seeds[r.cropId]!==r.total||r.after!==f.magicCrystals))return false;
   waiting.delete(key());return true;
  }
  function harvest(result,id,base){
   const r=result.fortuneProduce,s=byId(id);
   if(!s)return r===undefined?base:null;
   if(!r||!result.summer||!valid(result.farm)||r.id!==id||r.fruit!==s.fruit||r.base!==base||
      !count(r.bonus)||r.bonus>2||r.quantity!==base+r.bonus||!count(r.after)||!count(r.before)||
      r.after!==r.before+r.quantity||!result.replayed&&result.farm.fortuneGarden.collected[id]!==r.after)return null;
   return r.quantity;
  }
  function entry(area){
   if(!ui.own()||!valid(ui.farm))return;
   const b=button('farm-scene-feature farm-fortune-entry','财气到',()=>{
    if(ui.area()===area&&ui.own()&&!ui.busy)ui.open();
   });
   b.disabled=ui.busy;b.title='财气到 · 摇钱树';
   b.append(make('i'),make('span','','财气到'));area.append(b);
  }
  function render(panel){
   panel.classList.add('farm-fortune');
   const f=ui.farm,v=f.fortuneGarden;
   if(!ui.own()||!valid(f)){panel.append(make('p','','请回自己的农场重新打开。'));return;}
   const who=key(),live=()=>ui.current(panel)&&ui.own()&&!ui.busy&&who===key()&&ui.farm?.fortuneGarden?.round===v.round;
   if(matches(v.last,waiting.get(who)))waiting.delete(who);
   if(ask&&(ask.who!==who||ask.round!==v.round))ask=null;
   const pending=waiting.get(who);
   function action(label,cl,fn,off=false){
    const el=button(cl,label,()=>{if(!off&&live())fn();});el.textContent=label;el.disabled=off||ui.busy;return el;
   }
   function openBag(b){
    const requestId=ui.uuid();
    if(!requestId){ui.message('暂时无法兑换，请重新打开。',true);return;}
    const q={requestId,bagId:b.id,unitPrice:b.cost,currency:'magic',offerVersion:v.version,round:v.round,
     server:ui.server,confirmed:true};
    ask=null;waiting.set(who,q);ui.act('fortuneBag',q);
   }
   const top=make('div','talent-ribbon');
   top.append(make('b','','新春重温'),make('span','','每袋随机获得一颗摇钱树种子'),make('strong','','魔法水晶　'+f.magicCrystals));
   const cards=make('div','fortune-cards');
   for(const b of v.bags){
    const card=make('article','fortune-card'),cost=b.cost,odds=make('div','fortune-odds');
    for(const [i,s] of seeds.entries()){
     const item=make('span','');item.append(make('span','',s.fruit),make('b','',b.chances[i]+'%'));odds.append(item);
    }
    card.dataset.bag=b.id;
    const get=action('兑换'+b.name,'fortune-order',()=>{ask={id:b.id,who,round:v.round};ui.paint();},
     !!pending||!!ask||cost>f.magicCrystals);
    get.textContent=cost<=f.magicCrystals?'用 '+cost+' 颗水晶兑换':cost+' 颗水晶 · 差 '+(cost-f.magicCrystals)+' 颗';
    card.append(make('h3','',b.name),make('i','fortune-bag'),odds,get);cards.append(card);
   }
   const bar=make('div','fortune-confirm');bar.setAttribute('aria-live','polite');
   if(pending){
    bar.append(make('b','',ui.busy?'正在核对福袋…':'还没有收到开袋结果。'),
     action('重试原订单','fortune-yes',()=>ui.act('fortuneBag',pending)));
   }else if(ask){
    const b=v.bags.find(item=>item.id===ask.id);
    bar.append(make('b','','确认打开'+b.name+'？魔法水晶 '+f.magicCrystals+' → '+(f.magicCrystals-b.cost)),
     action('再想想','fortune-no',()=>{ask=null;ui.paint();}),action('确认开袋','fortune-yes',()=>openBag(b),f.magicCrystals<b.cost));
   }else{
    const r=v.last;
    bar.append(make('span','',r?'上次开出 '+byId(r.cropId).name+'种子 × 1　·　水晶 −'+r.cost:
     '照料田地、帮好友浇水洒阳光或向市民出售作物可得魔法水晶。'),
     action('刷新记录','fortune-no',()=>ui.refresh()));
   }
   const stock=make('div','fortune-stock');
   for(const s of seeds){
    const tile=make('article','fortune-tile'),n=f.seeds[s.id]??0;
    const go=action('去播种'+s.name,'fortune-sow',()=>ui.bag(s.id),!!ask||!!pending||n===0);
    go.textContent='种子 × '+n+(n?'　去播种 ›':'');
    const copy=make('div');
    copy.append(make('b','',s.fruit+' × '+v.collected[s.id]),go);
    tile.dataset.seed=s.id;
    tile.append(ui.art(s),copy);stock.append(tile);
   }
   panel.append(top,cards,bar,stock,make('p','fortune-note','本地设定　袋价和概率见上方 · 生长 3 分钟 · 每株基础产量 1 至 3 份，另加增产'));
  }
  return {catalogue,byId,entry,render,valid,verified,harvest,reset(){ask=null;},
   failed(body,status){
    if([400,403,404,409].includes(status)&&waiting.get(key())?.requestId===body.requestId)waiting.delete(key());
   }};
 };
})(window);
