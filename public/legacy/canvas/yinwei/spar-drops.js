/* The fight is already settled. Only the consecutive contact numbers the
 * player sweeps up are sent, once, when leaving the film. */
(function(root){
 'use strict';
 const label={coin:'盒币',order:'密令'};
 const icon={coin:'/legacy/UI/spirit-learning/coins-v1.png',order:'assets/reward-green-preview-v2.png'};
 const make=(tag,cls)=>{const el=document.createElement(tag);el.className=cls;return el;};
 function validPlan(s){
  if(s.ordersEnd!==undefined&&(!s.summer||!Array.isArray(s.drops)||
    !root.BoxBattleBoard.doubleOrders({...s.summer,ordersEnd:s.ordersEnd},s.summer.at)))return false;
  if(s.drops===undefined)return true; // Older receipt.
  if(s.mode!=='challenge'||!Array.isArray(s.drops)||s.drops.length>240||
     s.drops.length!==s.rounds.length*2-Number(!s.rounds.at(-1).reply))return false;
  return s.drops.every((kind,i)=>(kind==='coin'||kind==='order')&&(i<5||s.drops[i%5]===kind));
 }
 function create(live,r,active){
  const quantity=(kind,count)=>kind==='order'&&r.ordersEnd?count*2:count;
  const taken=[],piles=new Map(),tally={coin:0,order:0};
  const tray=make('div','sv-collect'),status=make('output','sv-tally');
  status.setAttribute('aria-live','polite');
  const help=make('span','sv-help');
  help.textContent=r.ordersEnd?'密令掉落 ×2，滑过或点按拾取':'滑过或点按掉落物，战后一起入账';
  status.append(help);tray.append(status);live.append(tray);
  let seen=0,closed=false;
  function update(){
   status.textContent='已拾　盒币 '+tally.coin+'　·　密令 '+tally.order+'　　战后入账';
  }
  function impact(index,side){
   const i=2*index+(side==='me'?1:0);
   if(!active()||closed||i!==seen||i>=r.drops.length)return;
   seen++;
   const key=i%5,kind=r.drops[i];
   let pile=piles.get(key);
   if(!pile){
    const b=make('button','sv-drop sv-pile-'+key+' '+kind),image=make('img',''),n=make('b','');
    image.alt='';image.src=icon[kind];image.draggable=false;
    b.type='button';b.append(image,n);
    pile={ids:[],b,n};piles.set(key,pile);
    const take=()=>{
     if(!active()||closed||!pile.ids.length)return;
     tally[kind]+=quantity(kind,pile.ids.length);taken.push(...pile.ids);pile.ids=[];
     b.remove();piles.delete(key);update();
    };
    b.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')take();});
    b.addEventListener('click',take);
    tray.append(b);
   }
   pile.ids.push(i+1);
   const n=quantity(kind,pile.ids.length);
   pile.b.setAttribute('aria-label','拾取'+label[kind]+' ×'+n);
   pile.b.title='拾取'+label[kind]+' ×'+n;
   pile.n.textContent='×'+n;
   pile.b.dataset.from=side;
   pile.b.dataset.pulse=String(pile.ids.length%2);
  }
  function finish(){
   closed=true;tray.remove();return taken.sort((a,b)=>a-b);
  }
  function pause(){
   if(!piles.size)return false;
   status.textContent='还可拾取地上的物品，点跳过即可结算';
   return true;
  }
  return {impact,finish,pause};
 }
 function validate(data,body,actor,film){
  const p=data.pickup,f=data.profile;
  if(!p||p.battleId!==body.battleId||p.server!==body.server||!Array.isArray(p.hits)||
     p.hits.length!==body.hits.length||!p.hits.every((id,i)=>id===body.hits[i])||
     f?.account!==actor||f.server!==body.server||f.scene!=='meditationRoom'||
     !Number.isSafeInteger(f.revision)||!Number.isSafeInteger(f.coins)||
     ![p.worldCoins,p.ordersAdded].every(n=>Number.isSafeInteger(n)&&n>=0)||
     (p.orderFactor!==undefined&&p.orderFactor!==2)||
     p.ordersAdded!==(p.hits.length-p.worldCoins)*(p.orderFactor??1))return false;
  if(!film)return true; // Only the original contact list survives a reload.
  const plan=film.drops;
  if(!Array.isArray(plan)||p.orderFactor!==(film.ordersEnd?2:undefined))return false;
  return p.hits.every(id=>id>0&&id<=plan.length)&&p.hits.filter(id=>plan[id-1]==='coin').length===p.worldCoins;
 }
 function summary(p){
  const note=p.orderFactor===2&&p.ordersAdded?'（已翻倍）':'';
  return p.hits.length?'含拾取　盒币 +'+p.worldCoins+'　密令 +'+p.ordersAdded+note:'本场未拾取额外物品';
 }
 root.BoxSparDrops=Object.freeze({validPlan,create,validate,summary});
})(window);
