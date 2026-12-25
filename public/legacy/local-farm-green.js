(function(root){
 'use strict';
 if(root.createFarmGreen)return;
 const crop='22000043',hat='10368',name='绿色精灵帽',cost=3;
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const inSeason=t=>{
  const d=new Date(t+8*3600000);
  return d.getUTCFullYear()>=2013&&d.getUTCMonth()===5&&d.getUTCDate()>=20&&d.getUTCDate()<=26;
 };
 function valid(v){
  return v?.cropId===crop&&v.hatId===hat&&v.name===name&&v.need===cost&&v.inferred===true&&
   typeof v.active==='boolean'&&typeof v.owned==='boolean'&&count(v.leaves)&&v.leaves<=cost&&
   (v.redeemed===null||count(v.redeemed)&&v.leaves===0&&v.owned);
 }
 root.createFarmGreen=function(ui){
  const {make,button}=ui,waiting=new Map(),key=()=>ui.actor+'@'+ui.server;
  let ask=null;
  function ownResult(result){
   const {profile:p,farm:f,serverTime:t}=result;
   return p?.scene==='farm'&&p.visitOwner===p.account&&String(p.account)===ui.actor&&
    p.server===ui.server&&!result.readOnly&&String(f?.owner?.account)===ui.actor&&count(t)&&
    valid(f?.green)&&f.green.active===inSeason(t)&&!!result.receiptId;
  }
  function harvest(result,plot){
   const r=result.greenLeaf,v=result.farm?.green;
   if(plot.cropId!==crop)return r===undefined;
   if(!r)return r===undefined&&(result.replayed===true||!v||!v.active||v.owned||
      v.leaves===cost&&ui.farm.green?.leaves===cost);
   return ownResult(result)&&r.cropId===crop&&r.plantedAt===plot.plantedAt&&r.plot===plot.id&&
    count(r.at)&&inSeason(r.at)&&r.at>=plot.readyAt&&count(r.before)&&r.before<cost&&r.after===r.before+1&&
    (result.replayed===true?!!v.redeemed||v.leaves>=r.after:r.at===result.serverTime&&v.leaves===r.after);
  }
  function verified(result,q){
   const {greenHat:r,farm:f,replayed}=result;
   if(!ownResult(result)||typeof replayed!=='boolean'||!r||!q?.requestId||q.confirmed!==true||
      waiting.get(key())?.requestId!==q.requestId||result.requestId!==q.requestId||r.requestId!==q.requestId||
      r.server!==ui.server||q.server!==r.server||r.hatId!==hat||r.name!==name||r.cropId!==crop||q.cropId!==crop||
      r.before!==cost||q.quantity!==cost||r.after!==0||!count(r.at)||!replayed&&r.at!==result.serverTime||
      f.green.redeemed!==r.at||!f.green.owned||
      result.profile.inventory?.caps?.filter(row=>String(row[0])===hat&&row[1]===name&&row[3]==='Infinity').length!==1)return false;
   waiting.delete(key());return true;
  }
  function entry(area){
   const v=ui.farm?.green;
   if(!ui.own()||!valid(v)||!v.active&&!v.leaves&&!v.redeemed&&!waiting.has(key()))return;
   const who=key();
   const b=button('farm-scene-feature farm-green-entry','绿色小能手',()=>{
    if(!ui.busy&&ui.own()&&who===key()&&ui.area()===area&&valid(ui.farm?.green))ui.open();
   });
   b.disabled=ui.busy;
   b.append(make('i'),make('span','','绿色小能手'));
   if(v.leaves)b.append(make('b','',v.leaves===cost?'换':String(v.leaves)));
   area.append(b);
  }
  function render(panel){
   panel.classList.add('farm-green');
   const v=ui.farm.green,who=key(),pending=waiting.get(who);
   const live=()=>!ui.busy&&ui.current(panel)&&ui.own()&&who===key()&&ui.farm?.green?.active===v?.active&&
    ui.farm?.green?.leaves===v?.leaves&&ui.farm?.green?.owned===v?.owned&&ui.farm?.green?.redeemed===v?.redeemed;
   function control(text,fn,disabled=false,style=''){
    const b=button(style,text,()=>{if(!disabled&&live()&&panel.contains(b))fn();});
    b.textContent=text;b.disabled=disabled||ui.busy;return b;
   }
   if(!valid(v)){
    panel.append(make('p','','暂时读不到小绿叶，请刷新。'),control('刷新记录',()=>ui.refresh()));return;
   }
   if(ask&&(ask!==who||v.owned||v.leaves!==cost))ask=null;
   const collected=v.leaves===cost,stock=ui.farm.seeds?.[crop]||0;
   const planted=(ui.farm.plots||[]).filter(p=>p.cropId===crop).length;
   const help=v.redeemed?'帽子已经收进背包，去试戴吧！':v.owned?'你已经有这顶帽子了。':
    collected?'小绿叶集齐了，可以换帽子啦！':!v.active?'收集已结束，叶子会留到下一次。':
    planted?'田里有 '+planted+' 株七彩小丑，成熟后记得采收。':
    stock?'种子仓库里还有 '+stock+' 颗，挑块空地播种吧。':'去农场市场找找七彩小丑种子吧！';
   const strip=make('div','green-season');
   strip.append(make('b','',v.active?'正在收集':'收集期外'),make('span','','每年 6 月 20 日至 26 日 · 北京时间'));
   const cards=make('div','green-cards'),left=make('section'),middle=make('section'),right=make('section');
   const image=make('img','green-hat');image.alt='绿色精灵帽补绘';image.src='life/field/green/10368-0.svg';
   const leaves=make('div','green-leaves');
   for(let i=0;i<cost;i++)leaves.append(make('i',i<v.leaves?'lit':''));
   function submit(){
    if(!collected||v.owned||ask!==who||waiting.has(who))return;
    const body={server:ui.server,cropId:crop,quantity:cost,confirmed:true,requestId:ui.uuid()};
    waiting.set(who,body);ask=null;ui.act('greenHat',body);
   }
   const lock=!!pending||!!ask;
   const plant=make('div','green-crop');plant.append(ui.crop(crop));
   left.append(make('h3','','七彩小丑'),plant,make('p','','种子 '+stock+' 颗 · 已种 '+planted+' 株'),
    control(stock?'去种子仓库':'去市场看看',()=>stock?ui.bag(crop):ui.market(crop),lock));
   middle.append(make('h3','','小绿叶'),leaves,make('strong','',v.leaves+' / '+cost),make('p','','每收一株得一片'),make('p','','果实照常进仓库'));
   right.append(make('h3','',name),image,make('p','',v.redeemed?'已兑换 · 永久':v.owned?'已拥有':'集齐三片换一顶'),
    v.owned?control('去背包试戴',()=>ui.hat(hat),lock):control('兑换盒帽',()=>{ask=who;ui.paint();},lock||!collected,'green-go'));
   cards.append(left,middle,right);
   const bar=make('div','green-prompt');
   if(pending)bar.append(make('span','',ui.busy?'正在核对，请稍候…':'还没收到确认，请核对上次兑换。'),
      control('核对原收据',()=>ui.act('greenHat',pending),false,'green-go'));
   else if(ask)bar.append(make('strong','','用三片小绿叶换一顶绿色精灵帽吗？'),
      control('再想想',()=>{ask=null;ui.paint();}),control('确定兑换',submit,false,'green-go'));
   else bar.append(make('span','',help),control('刷新记录',()=>ui.refresh(),false,'green-refresh'));
   panel.append(strip,cards,bar,make('div','green-note','帽款据旧配置推定，图案补绘。每株一片、集满三片和每人兑换一次为本机规则。'));
  }
  return {entry,render,verified,harvest,reset(){ask=null;},
   failed(body,status){
    if(waiting.get(key())?.requestId===body.requestId&&[400,403,404,409,503].includes(status))waiting.delete(key());
   }};
 };
})(window);
