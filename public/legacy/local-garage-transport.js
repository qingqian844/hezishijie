// Transport crafting is separate from equipping a vehicle in the backpack.
// The archive establishes the two vehicle IDs and the three kinds of inputs.
// Exact costs, required licences and reusable challenge trophies are local rules.
const charms=['流星','天使翅膀','爱心','小水滴','蝴蝶结','粉色星星','蓝纹气球','皇冠'];
const charmName=id=>charms[Number(id)-42000024];
const number=n=>Number.isSafeInteger(n)&&n>=0;
const station=n=>number(n)&&n>=1&&n<=120;
const text=s=>typeof s==='string'&&!!s&&s.length<=160;
const bool=v=>typeof v==='boolean';
const nonce=s=>text(s)&&/^[A-Za-z0-9_-]{8,80}$/.test(s);
const identifier=s=>text(s)&&/^[a-f0-9]{32}$/.test(s);
const matches=(a,b,fields)=>!!a&&!!b&&fields.every(k=>a[k]===b[k]);
const actions={buyShowcase:'购车',makeTransport:'制造'};
const basic=['action','owner','server','expectedVersion','requestId','carId','vehicleId'];
const detail={buyShowcase:['marketReceiptId','walletRevision','balance'],makeTransport:['instanceId','charmId','energy','wrenches']};
const fields=action=>[...basic,...detail[action]];
const plan=(s,id)=>s.workshop?.transport?.recipes?.find(r=>r.carId===id);
const contains=(p,id)=>p.inventory.transports.some(row=>Array.isArray(row)&&String(row[0])===id);
const has=(p,id)=>p.inventory.items.some(row=>Array.isArray(row)&&String(row[1])===id);
const costs={energy:500,wrenches:30};
function orderOK(o,account,spec){
 return o&&Object.hasOwn(actions,o.action)&&o.owner===account&&station(o.server)&&number(o.expectedVersion)&&
  nonce(o.requestId)&&spec(o.carId)?.id===o.vehicleId&&!!o.vehicleId&&
  Object.keys(o).every(k=>fields(o.action).includes(k))&&
  (o.action==='buyShowcase'?text(o.marketReceiptId)&&number(o.walletRevision)&&number(o.balance)&&o.balance>0:
   text(o.instanceId)&&!!charmName(o.charmId)&&number(o.energy)&&number(o.wrenches));
}
function validMake(r,s,p){
 return r?.action==='makeTransport'&&r.account===s.account&&station(r.server)&&nonce(r.requestId)&&
  text(r.receiptId)&&number(r.version)&&r.version<=s.workshop.version&&r.version>0&&number(r.createdAt)&&
  matches(r,p,['carId','vehicleId','name','energy','wrenches'])&&text(r.instanceId)&&
  (r.instanceId===p.instanceId||p.retired)&&p.owned&&
  p.charms.some(c=>c.owned&&c.id===r.charmId&&c.name===r.charmName)&&
  [r.energyBefore,r.energyAfter,r.wrenchesBefore,r.wrenchesAfter].every(number)&&
  r.energyBefore-r.energy===r.energyAfter&&r.wrenchesBefore-r.wrenches===r.wrenchesAfter;
}
function validPlan(s,carId,spec){
 const {workshop:w,garage:g,account,server,user}=s,b=w?.transport,p=plan(s,carId),model=spec(carId);
 if(!model||!p||!b||!user||!g||w.account!==account||!number(w.version)||!station(server)||b.account!==account||
    b.server!==server||![b.basic,b.middle,b.pkBusy,b.bagFull,p.owned,p.retired].every(bool)||
    user.account!==account||user.server!==server||user.scene!=='garage'||user.visitOwner&&user.visitOwner!==account||
    !Array.isArray(user.inventory?.items)||!Array.isArray(user.inventory?.transports)||
    b.basic!==has(user,'drivingLicense')||b.middle!==has(user,'12072')||
    g.readOnly!==false||g.owner?.account!==account||!number(g.energy)||!number(g.wrenches)||
    !Array.isArray(g.cars)||!Array.isArray(g.charmCase?.owned)||p.vehicleId!==model.id||p.name!==model.vehicle||
    p.level!==model.level||!matches(p,costs,['energy','wrenches'])||!identifier(p.ticket)||
    p.owned!==contains(user,p.vehicleId)||p.retired!==!!g.retirement?.spent.includes(carId))return false;
 if(p.instanceId!==null&&(!text(p.instanceId)||p.retired||
    !g.cars.some(c=>c.id===carId&&c.instanceId===p.instanceId)))return false;
 if(!Array.isArray(p.charms)||p.charms.length!==charms.length||
    !p.charms.every((c,i)=>c?.id===String(42000024+i)&&c.name===charmName(c.id)&&
     c.owned===g.charmCase.owned.includes(c.id)&&c.idle===(c.owned&&!g.cars.some(row=>row.charmId===c.id))))return false;
 return p.last===null||validMake(p.last,s,p);
}
function funds(root,s){
 const w=root.BoxCrystals?.state;
 return w?.canTrade&&w.scope?.account===s.account&&w.scope.scene==='garage'&&w.scope.server===s.server?w.boxCrystals:null;
}
function reason(s,p,buy=false){
 const {workshop:w,garage:g}=s,b=w.transport;
 if(!buy&&p.owned)return '已在背包，不重复制造。';
 if(p.retired)return '赛车已退役，原限购资格不返还。';
 if(buy&&p.instanceId)return '这辆赛车已在你的车库里。';
 if(g.canClaimStarter)return '请先领取起步装备。';
 if(g.level<p.level)return '请把车库升到 LV'+p.level+'。';
 if(g.training||g.trainingList?.length||g.race?.status==='active'||b.pkBusy||w.researchQueue?.length)
  return '请先结束训练、比赛、好友挑战或收齐研发小车。';
 if(buy)return g.cars.length>=s.catalog.rules.maxCars?'车库已满，请先腾出车位。':'';
 if(!p.instanceId)return '先在车车商城买到这辆赛车。';
 if(!b.basic||!b.middle)return '请到赛车场取得初级驾驶证和中级驾照。';
 if(b.bagFull)return '请先腾出背包的交通工具栏。';
 if(g.energy<p.energy||g.wrenches<p.wrenches)return '材料还没备齐，可到车库补给。';
 if(!p.charms.some(c=>c.idle))return p.charms.some(c=>c.owned)?
  '车饰正在使用，请在小车装饰里先卸下。':'拜访好友的车库，参加赛车 PK 获得车饰。';
 return '';
}

export function create(ctx,carId,shop){
 const {root,node,image,button,read,live,redraw,act,transportSpec:spec,vehicleShelf,notify,exchange,close}=ctx;
 const {account}=read(),key='garage-transport:'+account;
 let mode=shop?'store':'recipe',choice='',quote=null,pending=null,checked=null;
 try{
  const saved=JSON.parse(root.sessionStorage.getItem(key));
  if(orderOK(saved,account,spec)){pending=saved;carId=pending.carId;}
 }catch{}
 const item=()=>vehicleShelf().find(o=>o.id===carId);
 const n=(tag,cls,text)=>node(tag,'gt'+cls,text);
 const box=(cls,...children)=>{const row=n('div',cls);row.append(...children);return row;};
 const btn=(label,fn,disabled=false,cls='Button')=>button('gt'+cls,label,fn,disabled);
 const go=(label,fn,disabled=false)=>btn(label,fn,disabled,'Go');
 const card=(title,text)=>box('Fact',n('b','Label',title),n('span','Value',text));
 const change=next=>{mode=next;quote=null;redraw();};
 function forget(){
  try{
   const storage=root.sessionStorage;
   if(JSON.parse(storage.getItem(key))?.requestId===pending.requestId)storage.removeItem(key);
  }catch{}
  pending=null;
 }
 async function check(){
  if(!live()||!pending||!read().ready)return;
  const {requestId,owner}=pending;
  await act('checkTransport',{requestId,owner,server:read().server});
 }
 function verify(result,body){
  if(!live()||!orderOK(pending,account,spec)||body.requestId!==pending.requestId||body.owner!==account||
     body.server!==read().server||result?.workshop?.transport?.account!==account)return false;
  const checking=body.action==='checkTransport',o=pending;
  if(checking?result.replayed!==true:body.action!==o.action||body.server!==o.server||
     result.workshop.version!==o.expectedVersion+1)return false;
  const s={...result,user:result.profile,server:read().server,account};
  if(!validPlan(s,o.carId,spec))return false;
  const {purchase:a,transportReceipt:b}=result,p=plan(s,o.carId);
  if(checking&&a===null&&b===null)return true;
  if(!!a===!!b)return false;
  const proof=a||b;
  if(proof.server!==o.server||proof.requestId!==o.requestId||proof.account!==o.owner||
     !text(proof.receiptId)||!number(proof.createdAt)||proof.createdAt>result.serverTime||
     !checking&&proof.createdAt!==result.serverTime)return false;
  if(o.action==='buyShowcase'){
   const model=spec(o.carId);
   return !!a&&a.offerId===o.carId&&a.marketReceiptId===o.marketReceiptId&&a.currency==='crystals'&&
    a.quantity===1&&a.resource===model.resource&&a.totalPrice===model.price&&a.balanceBefore===o.balance&&
    a.walletRevision===o.walletRevision+1&&a.balanceAfter===o.balance-a.totalPrice&&text(a.instanceId)&&
    (a.instanceId===p.instanceId||checking&&p.retired)&&result.boxCrystals?.revision>=a.walletRevision&&
    (checking||result.boxCrystals.balance===a.balanceAfter)&&
    Array.isArray(result.workshop.marketPurchases)&&
    (result.workshop.marketPurchases.some(r=>matches(r,a,
     ['offerId','receiptId','marketReceiptId','requestId','server','instanceId','balanceAfter','walletRevision']))||
     checking&&result.workshop.marketPurchases.length===100&&
     !result.workshop.marketPurchases.some(r=>r.receiptId===a.receiptId||r.offerId===a.offerId)&&
     result.workshop.marketPurchases.at(-1).createdAt>=a.createdAt);
  }
  return validMake(b,s,p)&&matches(b,p.last,Object.keys(b))&&
   matches(b,o,['carId','vehicleId','instanceId','charmId'])&&b.version===o.expectedVersion+1&&
   b.energyBefore===o.energy&&b.wrenchesBefore===o.wrenches&&
   (checking||s.garage.energy===b.energyAfter&&s.garage.wrenches===b.wrenchesAfter);
 }
 function accept(data){
  checked=data.purchase||data.transportReceipt||null;
  mode=checked?'proof':'recipe';quote=null;choice='';
  forget();
  if(!checked)notify('原单未成交，已重读车库，请重新查看。');
 }
 function failed(error,body){
  if(error?.status>=400&&error.status<500&&body.action!=='checkTransport'&&pending){
   forget();mode='recipe';quote=null;choice='';checked=null;
  }
 }
 function ask(action){
  const s=read(),p=plan(s,carId),buy=action==='buyShowcase',wallet=funds(root,s);
  if(!live()||pending||!s.ready||!validPlan(s,carId,spec)||reason(s,p,buy))return;
  if(buy?(!wallet||wallet.balance<item().price):!p.charms.some(c=>c.id===choice&&c.idle))return;
  quote={action,owner:s.account,server:s.server,expectedVersion:s.workshop.version,carId,vehicleId:p.vehicleId,
   ticket:p.ticket,...(buy?{marketReceiptId:s.workshop.marketOpenReceiptId,walletRevision:wallet.revision,balance:wallet.balance}:
   {instanceId:p.instanceId,charmId:choice,energy:s.garage.energy,wrenches:s.garage.wrenches})};
  redraw();
 }

 async function confirm(){
  if(!live()||pending||!quote)return;
  const q=quote,s=read(),p=plan(s,carId),buy=q.action==='buyShowcase';
  const wallet=root.BoxCrystals,w=funds(root,s),o=item();
  if(!s.ready||!validPlan(s,carId,spec)||q.server!==s.server||q.owner!==s.account||
     q.expectedVersion!==s.workshop.version||q.ticket!==p.ticket||reason(s,p,buy)||
     (buy?!w||w.revision!==q.walletRevision||w.balance!==q.balance||s.workshop.marketOpenReceiptId!==q.marketReceiptId:
      q.energy!==s.garage.energy||q.wrenches!==s.garage.wrenches||p.instanceId!==q.instanceId||
      !p.charms.some(c=>c.id===q.charmId&&c.idle))){
   quote=null;notify('资料已经变化，请重新核对材料和余额。');return;
  }
  let release;
  try{
   q.requestId=buy?wallet.uuid():ctx.requestId();
   if(!nonce(q.requestId))throw Error();
   if(buy){
    const scope=wallet.capture();
    if(!scope||scope.account!==s.account||scope.server!==s.server||scope.scene!=='garage')throw Error();
    release=wallet.reserveOperation(q.requestId,scope);
    if(!release)throw Error();
   }
   pending=Object.fromEntries(fields(q.action).map(k=>[k,q[k]]));
   try{root.sessionStorage.setItem(key,JSON.stringify(pending));}catch{}
   const extra=buy?{offerId:o.id,marketReceiptId:q.marketReceiptId,currency:'crystals',
    walletRevision:q.walletRevision,price:o.price}:{carId:q.carId,instanceId:q.instanceId,charmId:q.charmId,
    vehicleId:q.vehicleId,energy:p.energy,wrenches:p.wrenches,ticket:q.ticket};
   quote=null;
   await act(q.action,{owner:q.owner,server:q.server,requestId:q.requestId,confirmed:true,...extra},q.expectedVersion);
  }catch{
   if(live())notify(pending?'结果还未传回，请核对原单。':'请先重新核对盒晶或材料。');
  }finally{
   release?.();
   if(live()&&release)ctx.repaint();
  }
 }
 function equipped(p){
  if(!live()||!p.owned)return;
  close();root.BoxCompanions.openGarage(p.vehicleId);
 }
 function showCar(p){
  if(!live()||!p.instanceId)return;
  close();root.BoxGarageGrowth.openCarDetails(p.instanceId,'cars');
 }
 function garageChallenge(){if(live()){close();root.BoxGarageGrowth.openGarageFriends();}}
 function hero(p){
  const img=image('canvas/driving_license/'+p.vehicleId+'.svg','gtAtlas',p.name);
  return box('Vehicle',img);
 }
 function amount(s,p){
  const resource=(file,label,value,cost)=>box('Supply',
   image('UI/garage/lessons/'+file+'.svg','gtIcon',''),n('span','Need',label),
   n('b',value>=cost?'Ready':'Short',value+' / '+cost));
  return box('Supplies',resource('energy','能量',s.garage.energy,p.energy),resource('wrench','扳手',s.garage.wrenches,p.wrenches));
 }
 function heading(name,sub){return box('Heading',n('h3','Title',name),n('strong','Tag',sub));}
 function storePage(sheet,s,p,o){
  const money=funds(root,s),why=reason(s,p,true);
  const left=box('Offer',image(o.image,'gtCar',o.name),
   n('strong','Model',o.name+' · '+o.series),n('p','Small','本机示意图 · 限购一辆'),
   n('b','Gold',o.price+' 盒晶'+(o.listPrice?' · 车展取整':'')));
  const right=box('Details',heading('购买赛车',p.instanceId?'已入库':p.retired?'已退役':'车库 LV'+p.level+' 起'),
   card('我的盒晶',money?money.balance+' 颗':'等待核对'),
   n('p','Intro',p.owned?'你已拥有'+p.name+'。购买小车后可以参赛，不能再制造同一辆交通工具。':
    '这辆小车可参赛，也能用来制造'+p.name+'。购买赛车后，仍需另行确认制造。'),
   n('p','Local','本机配方　初级驾驶证、中级驾照、500 能量、30 把扳手和 1 件闲置的好友挑战车饰。赛车与车饰都保留。'));
  if(why)right.append(n('p','Note',why));
  const controls=box('Buttons',btn('查看配方',()=>change('recipe')));
  if(p.instanceId)controls.append(go('查看赛车',()=>showCar(p)));
  else if(why)controls.append(go('购买'+o.name,()=>{},true));
  else if(!money)controls.append(go('刷新余额',ctx.refresh));
  else if(money.balance<o.price)controls.append(go('兑换盒晶',exchange));
  else controls.append(go('购买'+o.name,()=>ask('buyShowcase'),!s.ready));
  right.append(controls);
  sheet.append(left,right);
 }

 function recipePage(sheet,s,p,o){
  const b=s.workshop.transport,why=reason(s,p);
  const license=(label,yes)=>n('span',yes?'Ready':'Short',label+(yes?' ✓':' 未得'));
  const left=box('Offer',hero(p),n('strong','Model',p.name),
   n('p','Small','本机配方 · 材料数量按本机设定'),
   box('Badges',license('初级',b.basic),license('中级驾照',b.middle)),amount(s,p));
  const right=box('Details',heading('挑选车饰','好友挑战所得'),
   box('Part',image(o.image,'gtSmallCar',''),n('strong','PartTitle',o.name),
    n('b','PartState',p.instanceId?'已在车库':p.retired?'已退役':'还未购买'),
    btn(p.instanceId?'查看赛车':'去车车商城',()=>p.instanceId?showCar(p):change('store'),false,'Mini')));
  const tray=box('Tray');
  tray.setAttribute('role','group');tray.setAttribute('aria-label','挑战车饰');
  for(const c of p.charms){
   const chosen=c.id===choice,tag=chosen?'已选择':c.idle?'可选':c.owned?'已佩戴':'未获得';
   const tile=btn('',()=>{choice=c.id;redraw();},!c.idle||p.owned,'Charm');
   tile.setAttribute('aria-label',c.name+' · '+tag);tile.setAttribute('aria-pressed',String(chosen));
   tile.append(image('UI/garage/charms/'+c.id+'.svg','gtCharmIcon',''),n('b','CharmName',c.name),n('small','State',tag));
   tray.append(tile);
  }
  right.append(tray,n('p','Note',why||(choice?'车饰只作凭据。制造后保留赛车和车饰。':'请选一件闲置车饰，制造后赛车和车饰都保留。')));
  const controls=box('Buttons');
  if(!p.owned)controls.append(btn('挑战好友',garageChallenge,!root.BoxGarageGrowth?.openGarageFriends));
  if(p.last)controls.append(btn('制造记录',()=>{checked=p.last;change('proof');}));
  if(p.owned)controls.append(go('背包查看',()=>equipped(p),!root.BoxCompanions?.openGarage));
  else controls.append(go('制造',()=>ask('makeTransport'),!!why||!s.ready||!p.charms.some(c=>c.id===choice&&c.idle)));
  right.append(controls);sheet.append(left,right);
 }
 function confirmPage(sheet,s,p,o){
  const buy=quote.action==='buyShowcase',q=quote;
  const name=buy?o.name:p.name;
  const left=box('Offer',buy?image(o.image,'gtCar',o.name):hero(p),
   n('strong','Model',name),n('p','Small',buy?'赛车 · 本机示意图':'交通工具 · 将送入背包'));
  const right=box('Details',heading(buy?'确认购车':'核对制造材料','第 '+q.server+' 站'));
  if(buy){
   right.append(card('车车商城',o.name+' × 1'),card('支付',o.price+' 盒晶'),
    card('盒晶余额',q.balance+' → '+(q.balance-o.price)),
    n('p','Local',p.owned?'已有成品，只购买一辆赛车用于参赛。':'只买赛车，保留当前出赛车辆。制造另需两种驾照、500 能量、30 把扳手和一件闲置挑战车饰。'));
  }else{
   right.append(card('保留小车',o.name),card('保留车饰',charmName(q.charmId)),
    card('车库能量',q.energy+' → '+(q.energy-p.energy)),card('扳手',q.wrenches+' → '+(q.wrenches-p.wrenches)),
    n('p','Local','只扣上述材料，不扣盒晶。制成后请到背包自己选择上车。'));
  }
  right.append(box('Buttons',btn('取消',()=>{quote=null;redraw();}),go(buy?'确认购买':'确认制造',confirm,!s.ready)));
  sheet.append(left,right);
 }
 function proofPage(sheet,s,p,o){
  const r=checked,buy=!!r.offerId,wallet=funds(root,s);
  const left=box('Offer',buy?image(o.image,'gtCar',o.name):hero(p),
   n('strong','Model',buy?o.name:p.name),n('p','Small',buy?'赛车已入库 · 本机示意图':'制造成功 · 已送入背包'),
   n('b','Gold','原单尾号 '+r.requestId.slice(-6)));
  const right=box('Details',heading(buy?'购车记录':'制造记录','原单第 '+r.server+' 站'));
  if(buy){
   right.append(card('支付盒晶',r.balanceBefore+' → '+r.balanceAfter),
    card('当前第 '+s.server+' 站',wallet?'盒晶余额 '+wallet.balance:'正在读取盒晶'),
    n('p','Local',p.retired?'这辆小车后来已退役。':p.owned?'已拥有成品，赛车可单独使用。':'现在可以查看配方，制造前会再核对驾照、材料和挑战车饰。'));
  }else{
   right.append(card('当时能量',r.energyBefore+' → '+r.energyAfter),card('当时扳手',r.wrenchesBefore+' → '+r.wrenchesAfter),
    card('当时保留',o.name+'、'+r.charmName),
    card('当前第 '+s.server+' 站','能量 '+s.garage.energy+' · 扳手 '+s.garage.wrenches),
    n('p','Local','已入包。请在背包的交通工具中选中成品，再点上车。'));
  }
  const controls=box('Buttons');
  if(buy&&p.instanceId)controls.append(btn('查看赛车',()=>showCar(p)));
  controls.append(btn('查看配方',()=>change('recipe')));
  if(p.owned)controls.append(go('背包查看',()=>equipped(p),!root.BoxCompanions?.openGarage));
  right.append(controls);
  sheet.append(left,right);
 }

 function draw(panel){
  const s=read(),p=plan(s,carId),o=item(),sheet=box('Sheet');
  const top=box('Top',btn('返回商城',ctx.shop),n('b','Location','车库 LV'+s.garage.level+' · 第 '+s.server+' 站'));
  panel.append(top,sheet);
  if(pending){
   const title='核对'+actions[pending.action]+'原单';
   sheet.append(box('Offer',image(o.image,'gtCar',o.name),n('strong','Model',o.name),n('p','Small','本机赛车示意图')),
    box('Details',heading(title,'原单第 '+pending.server+' 站'),card('单号尾号',pending.requestId.slice(-6)),
     n('p','Intro','尚未核对结果。可在自己的车库查询原单，不会再次付款或消耗材料。'),
     box('Buttons',go('核对原单',check,!s.ready))));
   return;
  }
  if(!o||!validPlan(s,carId,spec)){
   sheet.append(box('Issue',n('h3','Title','赛车或材料已变化'),n('p','Intro','请重新读取自己的车库。'),
    go('重读车库',ctx.refresh)));return;
  }
  if(quote)return confirmPage(sheet,s,p,o);
  top.append(btn('刷新',async()=>{choice='';await ctx.refresh();},!s.ready,'Mini'));
  const shelf=vehicleShelf();
  if(shelf.length>1)top.append(btn('换一辆',()=>{
   carId=shelf[(shelf.indexOf(o)+1)%shelf.length].id;choice='';checked=null;change('recipe');
  },false,'Mini'));
  if(mode==='store')storePage(sheet,s,p,o);
  else if(mode==='proof')proofPage(sheet,s,p,o);
  else recipePage(sheet,s,p,o);
 }
 return {draw,verify,accept,failed};
}
