/* The fight is already settled. Only the consecutive contact numbers the
 * player sweeps up are sent, once, when leaving the film. */
(function(root){
 'use strict';
 const label={coin:'盒币',order:'密令'};
 const icon={coin:'/legacy/UI/spirit-learning/coins-v1.png',order:'assets/reward-green-preview-v2.png'};
 const make=(tag,cls)=>{const el=document.createElement(tag);el.className=cls;return el;};
 function validPlan(s){
  if(s.drops===undefined)return true; // Older receipt.
  if(s.mode!=='challenge'||!Array.isArray(s.drops)||s.drops.length>240||
     s.drops.length!==s.rounds.length*2-Number(!s.rounds.at(-1).reply))return false;
  return s.drops.every((kind,i)=>(kind==='coin'||kind==='order')&&(i<5||s.drops[i%5]===kind));
 }
 function create(live,r,active){
  const taken=[],piles=new Map(),tally={coin:0,order:0};
  const tray=make('div','sv-collect'),status=make('output','sv-tally');
  status.setAttribute('aria-live','polite');
  const help=make('span','sv-help');
  help.textContent='滑过或点按掉落物，战后一起入账';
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
     tally[kind]+=pile.ids.length;taken.push(...pile.ids);pile.ids=[];
     b.remove();piles.delete(key);update();
    };
    b.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')take();});
    b.addEventListener('click',take);
    tray.append(b);
   }
   pile.ids.push(i+1);
   pile.b.setAttribute('aria-label','拾取'+label[kind]+' ×'+pile.ids.length);
   pile.b.title='拾取'+label[kind]+' ×'+pile.ids.length;
   pile.n.textContent='×'+pile.ids.length;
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
 function validate(data,body,actor,plan){
  const p=data.pickup,f=data.profile;
  if(!p||p.battleId!==body.battleId||p.server!==body.server||!Array.isArray(p.hits)||
     p.hits.length!==body.hits.length||!p.hits.every((id,i)=>id===body.hits[i])||
     f?.account!==actor||f.server!==body.server||f.scene!=='meditationRoom'||
     !Number.isSafeInteger(f.revision)||!Number.isSafeInteger(f.coins)||
     ![p.worldCoins,p.ordersAdded].every(n=>Number.isSafeInteger(n)&&n>=0)||
     p.worldCoins+p.ordersAdded!==p.hits.length)return false;
  if(!plan)return true;
  return p.hits.every(id=>id>0&&id<=plan.length)&&p.hits.filter(id=>plan[id-1]==='coin').length===p.worldCoins;
 }
 function summary(p){
  return p.hits.length?'含拾取　盒币 +'+p.worldCoins+'　密令 +'+p.ordersAdded:'本场未拾取额外物品';
 }
 root.BoxSparDrops=Object.freeze({validPlan,create,validate,summary});
})(window);
