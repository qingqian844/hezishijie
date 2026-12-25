/* Two stops for one supply chain. Prices, inputs and effects are local rules. */
(function(root){
 'use strict';
 const api='/api/spirits/brewing';
 const plans={
  berry:['草莓味胶囊','berry-v1.svg',40,0,10,[['22000002',3]]],
  leaf:['青草露','leaf-v1.svg',20,0,10,[['22000003',2]]],
  spring:['蓝泉水','spring-v1.svg',0,15,15,[['22000005',2]]],
  vitality:['精灵活力瓶','pink-bottle-native-v1.png',40,20,20,[['22000002',3],['22000003',2],['22000005',1]]]
 };
 const crops={'22000002':['草莓','strawberry',1],'22000003':['土豆','crop22000003',2],'22000005':['苹果','apple',4]};
 const isId=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
 const count=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
 const profile=()=>root.BoxAPI.getProfile();
 const owns=(p,scene)=>p&&String(root.BoxSocial?.ownerForScene?.(scene)||p.visitOwner||p.account)===p.account;
 let current=null;
 function here(t){
  const p=profile();
  return current===t&&p?.account===t.account&&p.server===t.server&&root.BoxScenes?.current===t.scene&&owns(p,t.scene);
 }
 function same(t,p){return p?.account===t.account&&p.scene===t.scene&&p.server===t.server;}
 const prices=Object.freeze({leaf:110,spring:180,berry:140});
 const sold=id=>typeof id==='string'&&Object.hasOwn(prices,id);
 function purchase(r){
  return r&&isId(r.requestId)&&sold(r.medicineId)&&r.version===1&&r.currency==='coins'&&
   count(r.server)&&r.server>0&&count(r.at)&&count(r.quantity,99)&&r.quantity>0&&
   r.unitPrice===prices[r.medicineId]&&r.total===r.quantity*r.unitPrice&&
   count(r.coinsBefore)&&count(r.coinsAfter)&&r.coinsAfter===r.coinsBefore-r.total&&
   count(r.before)&&count(r.after)&&r.after===r.before+r.quantity;
 }
 const summerItems=[
  ['summerPower','强力药剂',60,30],['summerNutrition','小型营养药剂',30,15],
  ['summerFruit','天然果味胶囊',30,0],['summerJuice','天然果味饮料',0,25]
 ];
 function summerReceipt(r,t,time){
  return r&&r.action==='summerKit'&&r.version===1&&isId(r.requestId)&&count(r.at)&&r.at<=time&&
   count(r.until)&&r.until>r.at&&r.account===t.account&&count(r.server)&&r.server>0&&
   Array.isArray(r.items)&&r.items.length===summerItems.length&&r.items.every((v,i)=>
    v?.id===summerItems[i][0]&&count(v.before)&&count(v.after)&&v.after===v.before+1);
 }
 function summerVerified(t,{shop:{summer:g},serverTime:time,receipt:r,replayed},body){
  if(!g||g.until!==null&&(!count(g.until)||g.until<=time)||!Array.isArray(g.rows)||
    g.rows.length!==summerItems.length||g.rows.some((v,i)=>{
     const [id,name,hp,mp]=summerItems[i];
     return v?.id!==id||v.name!==name||v.hp!==hp||v.mp!==mp||v.count!==1||!count(v.stock);
    })||g.claim!==null&&!summerReceipt(g.claim,t,time))return false;
  if(body?.action!=='summerKit')return true;
  return typeof replayed==='boolean'&&summerReceipt(r,t,time)&&r.requestId===body.requestId&&r.until===body.until&&
   r.server===body.server&&r.requestId===g.claim?.requestId&&r.until===g.claim.until&&r.server===g.claim.server&&
   r.at===g.claim.at&&r.items.every((v,i)=>v.before===g.claim.items[i].before&&(replayed||v.after===g.rows[i].stock));
 }
 function summerPanel(t,box){
  const {claim,until,rows}=t.data.summer,locked=t.busy||!!t.pending||t.ask;
  const panel=node('section','shop-summer'),shelf=node('div','summer-items');
  for(const row of rows){
   const item=node('div','summer-item');
   item.append(image('UI/spirit-learning/'+row.id+'.svg'),node('b','',row.name),node('span','',effects(row)),
    node('small','','背包中 '+row.stock+' 份'));
   shelf.append(item);
  }
  const msg=node('p','brew-message'+(t.error?' bad':'')),actions=node('div','brew-actions');
  msg.setAttribute('role','status');
  const stamp=n=>new Date(n+8*3600000).toISOString().slice(0,16).replace('T',' ');
  msg.textContent=t.busy?'正在核对礼包…':t.notice||(claim?'已于 '+stamp(claim.at)+' 领取，药品用过后不会补发。':
   t.ask?'确认把四种药品各一份放进精灵背包吗？不扣盒币和盒晶。':until?'个人密使体验至 '+stamp(until)+'，可免费领一次。':
   '先到巴拉布城东领取免费密使体验，再回自己的精灵小屋。');
  if(t.pending){
   actions.append(button(t,'查收回执','brew-primary',()=>request(t,t.pending),t.busy));
  }else if(claim){
   const available=rows.find(v=>v.stock>0);
   actions.append(button(t,'去精灵背包','brew-primary',()=>{close(t);root.BoxCompanions.openMedicines(available?.id);},t.busy));
  }else if(!until){
   actions.append(button(t,'去城东看海报','brew-primary',()=>{close(t);root.BoxGame.visitDreamTrial();},locked));
  }else if(t.ask){
   actions.append(button(t,'再想想','brew-secondary',()=>{t.ask=false;draw(t);},t.busy),
    button(t,'确认领取','brew-primary',()=>{
     t.pending={action:'summerKit',requestId:root.crypto.randomUUID(),server:t.server,until,confirmed:true,version:1};
     request(t,t.pending);
    },t.busy));
  }else{
   actions.append(button(t,'免费领取四件','brew-primary',()=>{t.ask=true;t.notice='';draw(t);},locked));
  }
  panel.append(node('h3','','密使夏日赠礼　·　每种药品一份'),shelf,msg,actions);
  box.append(panel);
 }
 function bookReceipt(r,time){
  return !!r&&r.action==='bookwormEgg'&&r.version===1&&isId(r.requestId)&&isId(r.eggId)&&isId(r.paymentId)&&
   count(r.server)&&r.server>0&&count(r.at)&&r.at<=time&&r.currency==='crystals'&&r.price===4&&
   count(r.before)&&count(r.after)&&r.after===r.before-r.price&&count(r.walletRevision)&&r.walletRevision>0;
 }
 function bookVerified(result,body){
  const {shop:{bookworm:b},serverTime:time,receipt:r,replayed}=result;
  const w=b?.boxCrystals;
  if(!w||!count(w.balance,1e9)||!count(w.revision)||b.id!=='bookworm'||b.localPrice!==true||
    b.listPrice!==5||b.price!==4||b.currency!=='crystals'||typeof b.starter!=='boolean'||typeof b.space!=='boolean'||
    !Array.isArray(b.eggs)||!b.eggs.every(isId)||new Set(b.eggs).size!==b.eggs.length||
    b.last!==null&&(!bookReceipt(b.last,time)||b.last.walletRevision>w.revision||
      b.last.walletRevision===w.revision&&b.last.after!==w.balance))return false;
  if(body?.action!=='bookwormEgg')return true;
  if(!bookReceipt(r,time)||r.server!==body.server||r.requestId!==body.requestId||r.before!==body.expectedBalance||
    r.walletRevision!==body.walletRevision+1||r.walletRevision>w.revision||!b.last)return false;
  if(replayed===true&&r.walletRevision<b.last.walletRevision)return true;
  return typeof replayed==='boolean'&&Object.keys(r).every(k=>r[k]===b.last[k])&&
   (replayed||w.revision===r.walletRevision&&w.balance===r.after&&b.eggs.includes(r.eggId));
 }
 function bookPanel(t,box){
  const b=t.data.bookworm,w=b.boxCrystals;
  const panel=node('section','shop-book'),cover=node('div','book-cover'),details=node('div','book-details');
  const art=image('UI/companions/classic/bookworm.svg','book-portrait');
  const egg=image('UI/companions/egg-wood-v1.png','book-egg');
  art.alt='捧着蓝皮书的小书虫';
  cover.append(art,egg,node('b','','木系 · 本机造型'));
  const offer=node('div','book-price'),title=node('h3','','小书虫精灵蛋');
  offer.append(node('span','','新品八折'),node('s','','5 盒晶'),node('strong','',b.price+' 盒晶'));
  const msg=node('p','brew-message'+(t.error?' bad':'')),actions=node('div','brew-actions');
  msg.setAttribute('role','status');
  const lack=w.balance<b.price,locked=t.busy||!!t.pending;
  const target=b.eggs.includes(t.receivedEgg)?t.receivedEgg:b.eggs.at(-1);
  msg.textContent=t.busy?'正在核对盒晶和孵化箱…':t.notice||(t.ask?
   '确认买一枚？盒晶将从 '+w.balance+' 变为 '+(w.balance-b.price)+'。':
   b.starter?'先免费选一颗初始蛋，再来找小书虫。':!b.space?'仓库已满，请先腾出一个位置。':
   lack?'还差 '+(b.price-w.balance)+' 盒晶，可以用盒币兑换。':'买到后放入孵化箱，等你亲手开始孵化。');
  if(t.pending){
   actions.append(button(t,'查收回执','brew-primary',()=>request(t,t.pending),t.busy));
  }else if(t.ask){
   actions.append(button(t,'再想想','brew-secondary',()=>{t.ask=false;draw(t);},locked),
    button(t,'确认购买','brew-primary',()=>{
     t.pending={action:'bookwormEgg',version:1,server:t.server,requestId:root.crypto.randomUUID(),confirmed:true,
       currency:b.currency,price:b.price,expectedBalance:w.balance,walletRevision:w.revision};
     request(t,t.pending);
    },locked));
  }else{
   if(target)actions.append(button(t,'去孵化箱','brew-secondary',()=>{
    close(t);root.BoxCompanions.openIncubator(true,{eggId:target});
   },locked));
   if(b.starter||!b.space){
    actions.append(button(t,b.starter?'领初始蛋':'去看精灵','brew-primary',()=>{
     close(t);root.BoxCompanions.openSpirits();
    },locked));
   }else if(lack){
    actions.append(button(t,'兑换盒晶','brew-primary',()=>{
     root.BoxCrystals.open({owner:t,onClose:()=>{if(here(t))request(t);}});
    },locked||!root.BoxCrystals?.open));
   }else{
    actions.append(button(t,'买一枚','brew-primary',()=>{
     t.notice='';t.error=false;t.ask=true;draw(t);
     t.layer.querySelector('.brew-secondary')?.focus();
    },locked));
   }
  }
  details.append(title,offer,node('p','book-stock','持有 '+w.balance+' 盒晶　·　孵化箱里有 '+b.eggs.length+' 枚'),msg,actions);
  panel.append(cover,details);box.append(panel);
 }
 function bookNotice(result){
  const {receipt:r,shop:{bookworm:b}}=result;
  return '盒晶 '+r.before+' → '+r.after+'。'+(b.eggs.includes(r.eggId)?'小书虫蛋已放入孵化箱。':'这枚蛋已经取回。');
 }
 function sproutVerified(t,{shop:{sprout:g,summer,coins},serverTime:time,receipt:r,replayed},body){
  const valid=claim=>claim&&claim.action==='sproutEgg'&&claim.version===1&&claim.id==='sprout'&&
   claim.account===t.account&&isId(claim.requestId)&&isId(claim.eggId)&&count(claim.server)&&claim.server>0&&
   count(claim.at)&&claim.at<=time&&count(claim.until)&&claim.until>claim.at;
  if(!g||g.id!=='sprout'||g.until!==summer.until||![g.waiting,g.starter,g.space].every(v=>typeof v==='boolean')||
     (g.claim===null?g.waiting:!valid(g.claim)))return false;
  if(body?.action!=='sproutEgg')return true;
  return valid(r)&&g.claim!==null&&r.requestId===body.requestId&&r.server===body.server&&r.until===body.until&&
   ['requestId','server','eggId','at','until'].every(k=>g.claim[k]===r[k])&&
   (replayed===true||replayed===false&&g.waiting&&t.data?.coins===coins);
 }
 function sproutPanel(t,box){
  const {claim,until,waiting,space,starter}=t.data.sprout;
  const panel=node('section','shop-book shop-sprout'),cover=node('div','book-cover'),details=node('div','book-details');
  const art=image('UI/companions/evolution/sprout.svg','book-portrait');
  art.alt='叶子上挂着露珠的小绿芽';
  cover.append(art,image('UI/companions/egg-wood-v1.png','book-egg'),node('b','','木系 · 本机补绘'));
  const looks=node('div','sprout-looks');
  for(const [key,name] of [['canopy','花冠'],['lotus','荷叶']]){
   const im=image('UI/companions/evolution/'+key+'.svg','');
   im.alt='进化后的'+name+'形象';looks.append(im,node('b','',name));
  }
  const msg=node('p','brew-message'+(t.error?' bad':'')),actions=node('div','brew-actions');
  msg.setAttribute('role','status');
  msg.textContent=t.busy?'正在核对孵化箱…':t.notice||(t.ask?'领一枚小绿芽蛋放进孵化箱？不扣盒币或盒晶。':
   claim?(waiting?'小绿芽在孵化箱里等你。':'已经领过小绿芽，可以去图鉴看看。'):
   starter?'先选好初始蛋，再来领小绿芽。':!until?'先去城东海报领取免费密使体验。':
   !space?'请先给小绿芽腾出一个仓库位置。':'密使体验期间可领一枚，等你亲手孵化。');
  const link=(name,run)=>actions.append(button(t,name,'brew-primary',()=>{close(t);run();},t.busy));
  if(t.pending)actions.append(button(t,'查收回执','brew-primary',()=>request(t,t.pending),t.busy));
  else if(t.ask){
   actions.append(button(t,'再想想','brew-secondary',()=>{t.ask=false;draw(t);},t.busy),
    button(t,'确认领蛋','brew-primary',()=>{
     t.pending={action:'sproutEgg',version:1,server:t.server,requestId:root.crypto.randomUUID(),confirmed:true,until};
     request(t,t.pending);
    },t.busy));
  }else if(waiting)link('去孵化箱',()=>root.BoxCompanions.openIncubator(true,{eggId:claim.eggId}));
  else if(claim)link('看小绿芽图鉴',()=>root.BoxCompanions.openAlbum('sprout'));
  else if(starter)link('领初始蛋',()=>root.BoxCompanions.openSpirits());
  else if(!until)link('去城东看海报',()=>root.BoxGame.visitDreamTrial());
  else if(!space)link('去看精灵',()=>root.BoxCompanions.openSpirits());
  else actions.append(button(t,'免费领小绿芽','brew-primary',()=>{
   t.notice='';t.ask=true;draw(t);t.layer.querySelector('.brew-secondary')?.focus();
  },t.busy));
  details.append(node('h3','','小绿芽精灵蛋'),looks,node('p','book-stock','养到 5 级后可进化，解锁两种形象'),msg,actions);
  panel.append(cover,details);box.append(panel);
 }
 function switchCounter(t,which){
  if(!here(t)||t.busy||t.ask||t.pending)return;
  t.sprout=which==='sprout';t.summer=which==='summer';t.book=which==='book';t.notice='';t.error=false;t.paid=null;draw(t);
 }
 function shopVerified(t,result,body){
  const m=result?.shop,p=result?.profile,r=result?.receipt;
  if(!same(t,m)||!same(t,p)||p.visitOwner!==t.account||m.scene!=='spiritRoom'||!count(p.revision)||!count(p.coins)||
     m.coins!==p.coins||!count(result.serverTime)||m.version!==1||m.limit!==99||m.currency!=='coins'||
     m.last!==null&&(!purchase(m.last)||m.last.at>result.serverTime)||!Array.isArray(m.rows)||
     m.rows.length!==3||m.rows.some(row=>!row||!sold(row.id)||row.name!==plans[row.id][0]||
      row.hp!==plans[row.id][2]||row.mp!==plans[row.id][3]||row.unitPrice!==prices[row.id]||!count(row.stock))||
     new Set(m.rows.map(row=>row.id)).size!==3)return false;
  if(!summerVerified(t,result,body)||!bookVerified(result,body))return false;
  if(!sproutVerified(t,result,body))return false;
  if(body?.action==='sproutEgg'||body?.action==='bookwormEgg')return true;
  if(body?.action==='summerKit')return true;
  if(!body)return !r;
  if(!purchase(r)||r.requestId!==body.requestId||r.server!==body.server||r.medicineId!==body.medicineId||
     r.quantity!==body.quantity||r.before!==body.expectedStock||r.coinsBefore!==body.expectedCoins||r.at>result.serverTime)return false;
  if(result.replayed===true)return true;
  return result.replayed===false&&m.coins===r.coinsAfter&&m.rows.find(row=>row.id===r.medicineId).stock===r.after&&
    m.last&&Object.keys(r).every(key=>m.last[key]===r[key]);
 }
 function bought(r){
  return plans[r.medicineId][0]+' ×'+r.quantity+' 已入包，扣除 '+r.total+' 盒币。';
 }
 function lastPurchase(r){
  if(!r)return '购买后在精灵背包「道具」里查看，也能在单人战斗中使用。';
  return '上笔购买　'+plans[r.medicineId][0]+' ×'+r.quantity+'　共 '+r.total+' 盒币　当时余 '+r.coinsAfter+' 盒币';
 }
 function shopDetails(t,row,panel){
  const list=node('div','brew-recipes'),locked=t.busy||!!t.pending||t.ask;
  for(const r of t.data.rows){
   const pick=button(t,'','brew-select',()=>{
    t.id=r.id;t.quantity=1;t.paid=null;t.error=false;t.notice='';draw(t);
   },locked);
   const copy=node('span');
   copy.append(node('strong','',r.name),node('small','',effects(r)),node('small','',r.unitPrice+' 盒币 / 份'));
   pick.setAttribute('aria-label',r.name);pick.setAttribute('aria-pressed',String(row===r));
   pick.append(bottle(r),copy);list.append(pick);
  }
  const card=node('div','brew-card'),heading=node('div','brew-heading');
  heading.append(bottle(row),node('h3','',row.name),node('span','','已持有 '+row.stock+' 份'));
  const cost=node('div','shop-prices');
  cost.append(node('span','','单价 '+row.unitPrice+' 盒币'),node('span','',effects(row)));
  const controls=node('div','shop-quantity'),input=node('input','shop-count');
  input.type='text';input.inputMode='numeric';input.autocomplete='off';input.value=String(t.quantity??'');
  input.disabled=locked;input.setAttribute('aria-label','购买数量');input.setAttribute('maxlength','10');
  const change=by=>{
   t.quantity=Math.min(99,Math.max(1,(t.quantity||0)+by));
   input.value=String(t.quantity);update(true);
  };
  const minus=button(t,'−','shop-minus',()=>change(-1)),plus=button(t,'＋','shop-plus',()=>change(1));
  minus.setAttribute('aria-label','减少一份');plus.setAttribute('aria-label','增加一份');
  const five=button(t,'+5','shop-five',()=>change(5));
  five.setAttribute('aria-label','增加五份');
  controls.append(node('b','','购买数量'),minus,input,plus,five);
  const sum=node('p','shop-sum'),note=node('p','brew-message'),actions=node('div','brew-actions');
  note.setAttribute('role','status');
  const valid=()=>count(t.quantity,99)&&t.quantity>0&&t.quantity*row.unitPrice<=t.data.coins&&count(row.stock+t.quantity);
  const order=button(t,t.paid?'继续选购':t.pending?'查收回执':t.ask?'确认购买':'购买','brew-primary',()=>{
   if(t.paid){t.paid=null;t.notice='';draw(t);return;}
   if(!valid()||t.busy||chosen(t)!==row)return;
   if(!t.ask){
    t.ask=true;t.notice='';t.error=false;draw(t);t.layer.querySelector('.brew-secondary')?.focus();return;
   }
   t.pending??={action:'buy',version:t.data.version,server:t.server,requestId:root.crypto.randomUUID(),
    currency:'coins',medicineId:row.id,unitPrice:row.unitPrice,quantity:t.quantity,
    expectedCoins:t.data.coins,expectedStock:row.stock,confirmed:true};
   request(t,t.pending);
  });
  if(t.ask){
   if(!t.pending)actions.append(button(t,'再想想','brew-secondary',()=>{t.ask=false;draw(t);},t.busy));
  }else{
   const hasBag=profile()?.inventory?.spirits?.some(s=>s.location==='bag');
   actions.append(button(t,hasBag?'查看药品':'去精灵仓库','brew-secondary',()=>{
    close(t);
    if(hasBag)root.BoxCompanions.openMedicines(row.id);
    else root.BoxCompanions.openTreasuryStorage();
   },t.busy));
  }
  function update(dirty=false){
   if(dirty){t.notice='';t.error=false;}
   const n=t.quantity,price=n*row.unitPrice,coins=t.data.coins;
   minus.disabled=locked||!n||n<=1;
   plus.disabled=five.disabled=locked||n>=99;
   order.disabled=t.busy||!t.paid&&!valid();
   if(t.paid){
    const r=t.paid;
    controls.classList.add('shop-paid');
    controls.replaceChildren(node('strong','','药品 '+r.before+' → '+r.after+' 份'));
    sum.textContent='本笔盒币　'+r.coinsBefore+' → '+r.coinsAfter;
    note.textContent=t.busy?'正在核对订单…':t.notice;
    return;
   }
   sum.textContent=n?'共 '+price+' 盒币　'+(price<=coins?'购买后余 '+(coins-price)+' 盒币':'还差 '+(price-coins)+' 盒币'):'每次可买 1 至 99 份';
   note.className='brew-message'+(t.error||!t.notice&&!valid()?' bad':'');
   note.textContent=t.busy?'正在核对订单…':t.notice||(!n?'请输入 1 至 99 的整数。':
    price>coins?'盒币不足，请减少数量。':!count(row.stock+n)?'背包数量已达上限。':
    t.ask?'花 '+price+' 盒币购买 '+n+' 份'+row.name+'？':'也可以用农场配方在小屋制药。');
  }
  input.addEventListener('input',()=>{
   if(!here(t)||locked||!input.isConnected)return;
   t.quantity=/^[1-9][0-9]?$/.test(input.value)?Number(input.value):null;update(true);
  });
  update();actions.append(order);card.append(heading,cost,controls,sum,note,actions);
  const go=button(t,'去小屋制药 ›','brew-go',()=>{close(t);open(row.id);},locked);
  panel.append(list,card,go);
 }
 function goodRow(row){
  if(!row||typeof row.id!=='string'||!Object.hasOwn(plans,row.id))return false;
  const [name,,hp,mp,fee,inputs]=plans[row.id];
  return row.name===name&&row.hp===hp&&row.mp===mp&&row.fee===fee&&count(row.count,99)&&count(row.medicine)&&
    Array.isArray(row.inputs)&&row.inputs.length===inputs.length&&inputs.every(([id,n],i)=>{
     const entry=row.inputs[i];
     return entry?.cropId===id&&entry.quantity===n&&entry.name===crops[id][0]&&count(entry.have);
    });
 }
 function receipt(r){
  if(!r||!isId(r.id)||!isId(r.requestId)||typeof r.recipeId!=='string'||!Object.hasOwn(plans,r.recipeId)||r.version!==1||!count(r.at)||
     !count(r.server)||!r.server||!count(r.coinsAfter)||!count(r.before,99)||!count(r.after,99))return false;
  const [,,,,price,ingredients]=plans[r.recipeId];
  if(r.action==='brew')return r.before===r.after+1&&r.fee===price&&
    count(r.medicineBefore)&&count(r.medicineAfter)&&r.medicineAfter===r.medicineBefore+1;
  return r.action==='mix'&&r.before+1===r.after&&r.fee===0&&count(r.fusionAfter)&&
    Array.isArray(r.consumed)&&r.consumed.length===ingredients.length&&ingredients.every(([id,n],i)=>{
     const g=r.consumed[i];return g?.cropId===id&&count(g.before)&&count(g.after)&&g.before-g.after===n;
    });
 }
 function matches(a,b){
  return a&&['id','action','recipeId','requestId','at','version','before','after','server','fee','coinsAfter',
   'medicineBefore','medicineAfter','fusionAfter'].every(key=>a[key]===b[key])&&
    (b.action!=='mix'||b.consumed.every((e,i)=>e.after===a.consumed[i].after));
 }
 function verified(t,result,body){
  const m=result?.brewing,p=result?.profile,r=result?.receipt;
  if(!same(t,m)||!same(t,p)||p.visitOwner!==t.account||!count(p.revision)||!count(p.coins)||p.coins!==m.coins||
     !count(result.serverTime)||m.version!==1||m.limit!==99||!count(m.fusion)||!Array.isArray(m.rows)||
     m.rows.length!==4||!m.rows.every(goodRow)||new Set(m.rows.map(row=>row.id)).size!==4||
     m.last!==null&&(!receipt(m.last)||m.last.at>result.serverTime))return false;
  if(!body)return true;
  if(!receipt(r)||r.action!==body.action||r.recipeId!==body.recipeId||r.server!==t.server||
     r.requestId!==body.requestId||r.at>result.serverTime||r.before!==body.expectedCount||r.fee!==body.expectedFee)return false;
  if(result.replayed===true)return true;
  const row=m.rows.find(e=>e.id===body.recipeId);
  return result.replayed===false&&matches(m.last,r)&&m.coins===r.coinsAfter&&r.after===row.count&&
    (t.mix?r.fusionAfter===m.fusion&&row.inputs.every((f,i)=>r.consumed[i].after===f.have):r.medicineAfter===row.medicine);
 }
 function node(tag,cls,text){
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(text!==undefined)e.textContent=text;
  return e;
 }
 function button(t,label,cls,fn,disabled=false){
  const b=node('button',cls,label);b.type='button';b.disabled=disabled;
  b.addEventListener('click',()=>{if(here(t)&&!b.disabled&&b.isConnected)fn();});
  return b;
 }
 const image=(src,cls='')=>{const e=node('img',cls);e.src=src;e.alt='';e.draggable=false;return e;};
 const bottle=row=>image('UI/spirit-learning/'+plans[row.id][1],'brew-bottle');
 const effects=row=>[row.hp?'HP +'+row.hp:'',row.mp?'MP +'+row.mp:''].filter(Boolean).join('　');
 const chosen=t=>t.data?.rows.find(row=>row.id===t.id);
 function lack(t,row){
  if(!t.mix)return !row.count?'还没有配方，请先去农场合成。':t.data.coins<row.fee?'盒币不足，配方会留在仓库。':'';
  if(row.count>=t.data.limit)return '这种配方已存满，请先去精灵小屋使用。';
  const missing=row.inputs.filter(item=>item.quantity>item.have).map(item=>item.name+' ×'+(item.quantity-item.have));
  if(t.data.fusion<1)missing.push('元素融合剂 ×1');
  return missing.length?'还缺 '+missing.join('、'):'';
 }
 function close(t=current){
  if(!t||current!==t)return;
  current=null;t.life.abort();t.layer.remove();
  if(t.book)root.BoxCrystals?.close?.({owner:t});
  if(t.restore?.isConnected)t.restore.focus?.({preventScroll:true});
 }
 function handoff(t){
  if(!here(t)||t.busy||t.pending)return;
  const scene=t.mix?'spiritRoom':'farm',id=t.id;
  close(t);
  root.BoxSocial.goHome({scene,onReady:()=>{
   const p=profile();
   if(!current&&root.BoxScenes?.current===scene&&p?.account===t.account&&p.server===t.server&&owns(p,scene))open(id);
  }});
 }
 function report(r){
  const name=plans[r.recipeId][0];
  return r.action==='mix'?name+'配方 +1，现存 '+r.after+' 张。':name+' +1，盒币 −'+r.fee+'，药品已入包。';
 }
 async function request(t,body){
  if(!here(t)||t.busy)return;
  const wallet=t.shop?root.BoxCrystals:null,scope=wallet?.capture?.();
  const buying=body?.action==='bookwormEgg';
  const release=buying&&wallet?.reserveOperation?.(body.requestId,scope);
  if(buying&&!release){
   t.error=true;t.notice='盒晶账本暂不可用，请核对余额后查收回执。';draw(t);
   wallet?.refresh?.()?.catch(()=>{});return;
  }
  t.busy=true;t.notice='';t.error=false;draw(t);
  try{
   if(!body&&root.BoxOnline?.ensureSceneProfile)await root.BoxOnline.ensureSceneProfile({isCurrent:()=>here(t),timeoutMs:5000});
   if(!here(t))return;
   const result=await root.BoxAPI.request((t.shop?'/api/spirits/shop':api)+(body?'/action':''),{
    method:body?'POST':'GET',body,adoptProfile:false,signal:t.life.signal
   });
   if(!here(t))return;
   if(!(t.shop?shopVerified:verified)(t,result,body))throw Error(t.shop?'商城物品或订单无法核实':'这张配方或回执无法核实');
   if(result.profile.revision<profile().revision)throw Error('背包已更新，请重新读取');
   if(wallet?.accept&&!wallet.accept({boxCrystals:result.shop.bookworm.boxCrystals},scope)&&
     (buying||!body))throw Error('盒晶余额有变化，请刷新。');
   if(buying)t.receivedEgg=result.receipt.eggId;
   t.data=t.shop?result.shop:result.brewing;t.pending=null;t.ask=false;
   if(!body&&!t.id)t.id=t.shop?t.data.last?.medicineId||'leaf':t.data.last?.recipeId||'berry';
   if(t.shop){t.quantity=1;t.paid=body?.action==='buy'?result.receipt:null;}
   if(body){
    t.notice=(result.replayed?'已查到原回执。':'')+(buying?bookNotice(result):body.action==='sproutEgg'?
     (result.shop.sprout.waiting?'小绿芽蛋已放入孵化箱。':'这枚小绿芽蛋已孵化。'):body.action==='summerKit'?
     '已领四件药品，当前余量见上方。':(t.shop?bought:report)(result.receipt));
    if(t.mix)root.BoxFarm?.refresh?.();
   }
   root.BoxAPI.adopt(result.profile);
  }catch(error){
   if(!here(t))return;
   t.error=true;
   if(body&&(!error.status||error.status>=500||[408,429].includes(error.status))){
    t.notice='未核实结果，点「查收回执」重查同一笔。';
   }else{
    t.data=null;t.ask=false;t.pending=null;t.notice=error.message||'读取失败，请刷新。';
   }
  }finally{if(release)release();t.busy=false;if(here(t))draw(t);}
 }
 function confirm(t){
  const row=chosen(t);
  if(!row||t.busy||!t.ask||lack(t,row))return;
  t.pending??={action:t.mix?'mix':'brew',recipeId:row.id,requestId:root.crypto.randomUUID(),
   confirmed:true,server:t.server,expectedCount:row.count,expectedFee:t.mix?0:row.fee,version:1};
  request(t,t.pending);
 }
 function material(icon,name,have,need){
  const cell=node('span','brew-material'+(have<need?' short':''));
  cell.append(icon,node('span','',name),node('b','',have+' / '+need));return cell;
 }
 function details(t,row,panel){
  const list=node('div','brew-recipes');
  for(const r of t.data.rows){
   const pick=button(t,'','brew-select',()=>{
    t.id=r.id;t.ask=false;t.error=false;t.notice='';draw(t);
   },t.busy||!!t.pending);
   const copy=node('span');copy.append(node('strong','',r.name),node('small','','配方 '+r.count+' 张　药品 '+r.medicine+' 份'));
   pick.setAttribute('aria-label',r.name);pick.setAttribute('aria-pressed',String(r===row));
   pick.append(bottle(r),copy);list.append(pick);
  }
  panel.append(list);
  const card=node('div','brew-card');
  const heading=node('div','brew-heading');
  heading.append(bottle(row),node('h3','',row.name+(t.mix?'配方':'')),node('span','',effects(row)));card.append(heading);
  const need=node('div','brew-mats');
  if(t.mix){
   for(const entry of row.inputs){
    const [name,key,artIndex]=crops[entry.cropId];
    need.append(material(root.BoxFarmArt.backpackPicture({id:entry.cropId,name,key,artIndex},false),name,entry.have,entry.quantity));
   }
   need.append(material(image('life/supplies/fusion.svg'),'元素融合剂',t.data.fusion,1));
  }else{
   need.append(material(image('UI/spirit-learning/scroll-v1.png'),'本品配方',row.count,1),
     material(image('UI/spirit-learning/coins-v1.png'),'盒币',t.data.coins,row.fee));
  }
  card.append(node('p','brew-label',t.mix?'仓库数量 / 所需数量':'持有数量 / 所需数量'),need);
  const miss=lack(t,row);
  const question=t.mix?'消耗上方作物和 1 瓶融合剂，合成 1 张配方？':'消耗配方 1 张和 '+row.fee+' 盒币，制作 1 份药品？';
  const msg=t.busy?'正在核对…':t.notice||(t.ask?question:miss||
   (t.mix?'每次合成 1 张。制药时另付 '+row.fee+' 盒币。':'制好后可在精灵背包或战斗中使用。'));
  const note=node('p','brew-message'+(t.error||!t.notice&&miss?' bad':''),msg);note.setAttribute('role','status');
  const actions=node('div','brew-actions');
  if(t.ask){
   if(!t.pending)actions.append(button(t,'再想想','brew-secondary',()=>{t.ask=false;draw(t);},t.busy));
   actions.append(button(t,t.pending?'查收回执':t.mix?'确认合成':'确认制药','brew-primary',()=>confirm(t),t.busy));
  }else{
   if(t.mix)actions.append(button(t,'去买合成剂','brew-secondary',()=>{close(t);root.BoxFarm.openReagents();},t.busy));
   else actions.append(button(t,'查看药品','brew-secondary',()=>{
    close(t);root.BoxCompanions.openMedicines(row.id);
   },t.busy||!profile()?.inventory?.spirits?.some(item=>item.location==='bag')));
   actions.append(button(t,t.mix?'合成配方':'制作药品','brew-primary',()=>{
    t.notice='';t.ask=true;draw(t);t.layer.querySelector('.brew-primary')?.focus();
   },t.busy||!!miss));
  }
  card.append(note,actions);panel.append(card);
  const go=button(t,t.mix?'去小屋制药 ›':'去农场合成 ›','brew-go',()=>handoff(t),t.busy||!!t.pending||t.ask);
  panel.append(go);
 }
 function record(r){
  if(!r)return '收获作物后，带上元素融合剂来合成吧。';
  const name=plans[r.recipeId][0];
  return '上笔记录　'+name+(r.action==='mix'?'配方 '+r.before+' → '+r.after+' 张　融合剂余 '+r.fusionAfter+' 瓶':
    ' '+r.medicineBefore+' → '+r.medicineAfter+' 份　余 '+r.coinsAfter+' 盒币');
 }
 function draw(t){
  const active=document.activeElement,inside=t.layer.contains(active);
  const box=node('section','brew-window'+(t.shop?' brew-shop':t.mix?'':' brew-pharmacy'));
  box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',t.shop?'精灵商城':t.mix?'合成精灵配方':'合成精灵药品');
  const exit=button(t,'×','brew-close',()=>close(t));exit.setAttribute('aria-label',t.shop?'关闭精灵商城':'关闭合成');
  box.append(node('h2','',t.shop?'精灵商城':t.mix?'农场 · 精灵配方':'精灵小屋 · 制药'),exit);
  const path=node('div','brew-path');
  if(t.shop){
   if(t.data?.coins>99999)path.classList.add('shop-large');
   path.append(image('UI/spirit-learning/coins-v1.png'),node('strong','',t.data?'持有 '+t.data.coins+' 盒币':'正在核对余额'),
     node('span','selected',t.book?'精灵蛋':t.sprout?'小绿芽':t.summer?'密使赠礼':'药品柜台'));
   const locked=t.ask||t.busy||!!t.pending;
   box.append(button(t,t.book?'回药品柜台':'小书虫蛋','shop-new',()=>switchCounter(t,t.book?'':'book'),locked),
    button(t,t.sprout?'回药柜':'小绿芽蛋','shop-sprout-tab',()=>switchCounter(t,t.sprout?'':'sprout'),locked),
    button(t,t.summer?'返回药品柜台':'夏日赠礼','shop-gift',()=>switchCounter(t,t.summer?'':'summer'),locked));
  }else path.append(node('span',t.mix?'selected':'','① 农场合成配方'),node('i','','➜'),node('span',!t.mix?'selected':'','② 小屋制作药品'));
  box.append(path);
  const row=chosen(t);
  if(t.sprout&&t.data)sproutPanel(t,box);
  else if(t.book&&t.data)bookPanel(t,box);
  else if(t.summer&&t.data)summerPanel(t,box);
  else if(row)(t.shop?shopDetails:details)(t,row,box);
  else{
   const empty=node('p','brew-wait',t.busy?'正在核对仓库…':t.notice);empty.setAttribute('role','status');box.append(empty);
  }
  box.append(button(t,'刷新','brew-reload',()=>{t.ask=false;request(t);},t.busy||!!t.pending));
  const last=t.data?.last;
  if(t.sprout){
   box.append(node('p','brew-last','2013 年 6 月 20 日至 7 月 3 日，开通密使赠送小绿芽精灵蛋。'),
    node('small','brew-local','本机全年重温 · 个人免费体验期间限领一枚 · 属性、技能和进化造型为本机设计'));
  }else if(t.book){
   const r=t.data?.bookworm?.last;
   box.append(node('p','brew-last',r?'上次买小书虫蛋　盒晶 '+r.before+' → '+r.after:'2013 年 5 月 · 小书虫陪你一起读书'),
    node('small','brew-local','原盒报记载新品八折。标价、形象、木系和技能为本机补做。'));
  }else if(t.summer)box.append(node('p','brew-last','原活动为 7 月 12 日至 25 日本人开通密使赠送，好友赠送不参加。'),
    node('small','brew-local','本地重温 · 个人免费体验期间限领一份，每种数量和药效为本地规则'));
  else box.append(node('p','brew-last',t.shop?lastPurchase(last):record(last)),
    node('small','brew-local',t.shop?'复原版 · 售价、单笔上限与药效为本地规则':'复原版 · 配方、费用和药效为本地规则'));
  t.layer.replaceChildren(box);
  if(inside){
   const target=active.className==='brew-select'?Array.from(box.querySelectorAll('.brew-select')).find(b=>b.getAttribute('aria-pressed')==='true'):
     box.querySelector('.'+active.className);
   (target&&!target.disabled?target:exit).focus?.({preventScroll:true});
  }
 }
 function open(id,shop=false){
  const p=profile(),scene=root.BoxScenes?.current;
  if(!p?.account||shop&&scene!=='spiritRoom'||!['farm','spiritRoom'].includes(scene)||!owns(p,scene))return false;
  if(current&&here(current))return false;
  close();root.BoxGame?.stop?.();root.BoxFarm?.close?.();root.BoxCompanions?.close?.();root.BoxTimedEvents?.close?.();
  const t=current={account:p.account,server:p.server,scene,shop,mix:scene==='farm',layer:node('div','brew-overlay'),
    id:(shop?sold(id):Object.hasOwn(plans,id))?id:null,life:new AbortController(),restore:document.activeElement};
  t.layer.id='spiritBrewing';document.body.append(t.layer);
  for(const event of ['pointerdown','click','touchstart'])t.layer.addEventListener(event,e=>e.stopPropagation());
  t.layer.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.key==='Escape'){e.preventDefault();if(t.ask&&!t.busy&&!t.pending){t.ask=false;draw(t);}else close(t);}
   if(e.key==='Tab'){
    const controls=Array.from(t.layer.querySelectorAll('button:not(:disabled),input:not(:disabled)')),index=controls.indexOf(document.activeElement);
    e.preventDefault();controls[(index+(e.shiftKey?-1:1)+controls.length)%controls.length]?.focus();
   }
  });
  request(t);t.layer.querySelector('.brew-close')?.focus();return true;
 }
 for(const type of ['box:logout','box:scenechanged','pagehide'])root.addEventListener(type,()=>close());
 root.addEventListener('box:profile',()=>{if(current&&!here(current))close();});
 root.BoxBrewing={open:id=>open(id),openShop:id=>open(id,true),close:()=>close(),get visible(){return !!current;}};
})(window);
