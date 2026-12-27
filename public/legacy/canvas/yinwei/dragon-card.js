// Dragon King card. Local crystals only. Buying and using are separate confirmations.
export const batch=669;
const url='/api/dragon-card',price=79,life=300000;
const errors={
 DRAGON_CARD_FIELDS:'操作信息不完整，请重新预览。',DRAGON_CARD_STALE:'卡片、背包或盒晶有变化，请重新查看。',
 DRAGON_CARD_EXPIRED:'报价已过期，请重新预览。已买的卡仍保留。',DRAGON_CARD_CONFLICT:'操作与原回单不符，请查看卡片记录。',
 DRAGON_CARD_HELD:'已有一张待用的龙王卡，请重读卡片。',DRAGON_CARD_EMPTY:'没有待用的龙王卡，请重读卡片。',
 DRAGON_CARD_ENROLL:'请先到密道登记成为隐卫。',DRAGON_CARD_BUSY:'请先结束当前的昆塔活动。',
 DRAGON_CARD_FULL:'请先在背包留一个道具空位。',DRAGON_CARD_PAUSE:'更新中，请稍后再核对。',
 DRAGON_CARD_BALANCE:'盒晶不足 79，尚未购卡。可回去用舞龙券召唤。',BOX_CRYSTAL_INSUFFICIENT:'盒晶不足，可回去用舞龙券召唤。',
 DRAGON_CONTEST_SCENE:'请从中央车站或巴拉布城东重新进入。',DRAGON_CONTEST_PRESENCE:'请等站台连好后再试。',
 AUTH_REQUIRED:'登录已过期，请重新登录。',WALLET:'盒晶账本正忙或已变更，请重新查看。'
};
export function create({app,root,host,api,who,active,ready,el,text,group,image,button,nonce,id,
 date,time,validDay,positive,natural,equal,entrance,back,guard,exit}){
 const wallet=host.BoxCrystals;
 let v=null,w=null,scope=null,page='',record=null,pending=null,alarm=0,clock=0,wall=0;
 let stopped=false,busy=false;
 const here=()=>!stopped&&active();
 const money=n=>natural(n)&&n<=1e9;
 const stamp=n=>positive(n)&&n<8e15;
 const end=(day,at)=>Math.min(at+life,Date.parse(day+'T00:00:00+08:00')+86400000);
 const buy=r=>r.action==='buy';
 const same=(a,b,keys)=>keys.every(k=>a[k]===b[k]);
 function validRecord(r){
  if(!stamp(r?.at)||!validDay(r.day)||r.day!==date(r.at)||!entrance(r.scene)||!positive(r.server)||
     !id(r.requestId)||!id(r.cardId)||!natural(r.version)||r.action!==(r.version%2?'use':'buy')||
     r.currency!=='crystals'||r.price!==(buy(r)?price:0)||!money(r.before)||!money(r.after)||
     r.after!==r.before-r.price||!positive(r.walletRevision)||!natural(r.tickets))return false;
  const g=r.reward;
  return buy(r)?r.dragon===null&&g===null:r.dragon==='gold'&&g?.name==='小瓶药水'&&g.itemId==='60040002'&&
   g.quantity===1&&g.energy===3&&natural(g.before)&&g.after===g.before+1&&g.after<=10000;
 }
 function valid(s,c){
  if(!money(c?.balance)||!natural(c.revision)||!natural(c.mallPoints)||c.rules?.initialBalance!==0||
     c.rules.coinsPerCrystal!==1000||c.rules.towerSkipCost!==2||c.rules.singlePlayerOnly!==true||
     s?.account!==who.account||s.scene!==who.scene||s.server!==who.server||!stamp(s.now)||
     !validDay(s.day)||s.day!==date(s.now)||s.expiresAt!==end(s.day,s.now)||
     typeof s.ticket!=='string'||!/^[0-9a-f]{64}$/.test(s.ticket)||s.price!==price||s.currency!=='crystals'||
     !['enrolled','busy','full'].every(k=>typeof s[k]==='boolean')||!natural(s.stock)||s.stock>10000||s.stock===10000&&!s.full||
     !natural(s.tickets)||!natural(s.version)||!Array.isArray(s.history)||s.history.length!==Math.min(s.version,10)||
     (s.version%2?!id(s.held)||s.history[0]?.cardId!==s.held:s.held!==null))return false;
  const used=new Set(),cards=new Set();
  let rev=c.revision,balance=c.balance;
  for(const [i,r] of s.history.entries()){
   if(!validRecord(r)||r.version!==s.version-1-i||used.has(r.requestId)||r.walletRevision>rev||
      r.walletRevision===rev&&r.after!==balance)return false;
   if(cards.has(r.cardId))return false;
   if(buy(r)){
    if(i&&r.cardId!==s.history[i-1].cardId)return false;
    cards.add(r.cardId);
   }
   used.add(r.requestId);
   rev=r.walletRevision-Number(buy(r));balance=r.before;
  }
  return true;
 }
 function confirmed({dragonCard:s,boxCrystals:c,receipt:r,profile:p,replayed},b){
  const actor=api.getProfile();
  if(typeof replayed!=='boolean'||!validRecord(r)||r.before!==b.balance||
    !same(b,r,['action','version','requestId','day','scene','server','price','currency'])||
    r.at<b.quotedAt||r.at>=end(b.day,b.quotedAt)||r.walletRevision!==b.walletRevision+Number(buy(r))||
    r.tickets!==v.tickets||!buy(r)&&(r.cardId!==b.cardId||r.reward.before!==v.stock)||
    s.version<=b.version||c.revision<r.walletRevision||
    c.revision===r.walletRevision&&c.balance!==r.after||p?.account!==who.account||
    p.server!==who.server||p.scene!==who.scene||p.visitOwner||p.visitTeamId||!money(p.coins)||
    !natural(p.revision)||p.revision<actor.revision||p.revision===actor.revision&&p.coins!==actor.coins||
    !Array.isArray(p.inventory?.items)||
    p.inventory.items.length>10000||s.full!==(p.inventory.items.length===10000)||
    p.inventory.items.filter(row=>Array.isArray(row)&&row[1]==='60040002').length!==s.stock)return false;
  if(!replayed&&(s.version!==b.version+1||c.revision!==r.walletRevision||s.day!==b.day||
    s.now!==r.at||s.tickets!==r.tickets||c.mallPoints!==w.mallPoints||
    (buy(r)?s.stock!==v.stock:r.reward.after!==s.stock)))return false;
  const i=s.version-1-b.version;
  return i<10?equal(s.history[i],r):replayed&&!s.history.some(x=>x.requestId===b.requestId);
 }

 const btn=(str,act,cls='',disabled=false)=>button(str,()=>{if(here()&&!busy)act();},cls,disabled);
 const main=(str,act,disabled)=>btn(str,act,'dcMain',disabled);
 const number=key=>'尾号 '+key.slice(-6).toUpperCase();
 const gold=()=>image('assets/dragon-guardian.svg?v=video-668#summon-gold','金龙 · 本机示意','dkGold');
 const token=key=>group('dkToken',el('b','龙王卡'),gold(),text(key?number(key):'必召金龙'));
 const until=()=>date(v.expiresAt)===v.day?
  time(v.expiresAt)+':'+String(Math.floor(v.expiresAt/1000)%60).padStart(2,'0'):'今晚 24:00';
 const expired=()=>Math.max(0,root.performance.now()-clock,Date.now()-wall)>=v.expiresAt-v.now;
 const action=()=>v.held?'use':'buy';
 const preview=()=>load(null,'confirm');
 function restriction(){
  if(!v.enrolled)return '请先登记成为隐卫。';
  if(v.busy)return '昆塔正在忙，请先结束当前活动。';
  if(v.full)return '请先在背包留出一个道具空位。';
  if(!v.held&&w.balance<price)return '还差 '+(price-w.balance)+' 盒晶，也可以用舞龙券随机召唤。';
  if(!wallet?.reserveOperation||!scope)return '盒晶账本暂不可用，请重新进入游戏。';
  if(!wallet.state?.canTrade)return '另有盒晶操作待核对，请稍后刷新。';
  return '';
 }
 function offer(box){
  const note=restriction();
  const controls=group('dcActions',btn('改用舞龙券',()=>back('summon')));
  if(v.enrolled)controls.append(main(v.held?'预览用卡':'预览购卡',preview,!!note));
  else controls.append(main('去找铁甲守卫',()=>ready()?guard():issue({code:'DRAGON_CONTEST_PRESENCE'})));
  const info=group('dkInfo',
   el('h2',v.held?'已有一张待用的龙王卡':'79 盒晶 · 一张龙王卡'),
   text(v.held?'用卡必召金龙，花 0 盒晶、0 张舞龙券。':'购卡后另行确认用卡，必召金龙。全程不花舞龙券。'),
   text('本机设定 · 同时保留一张卡，跨日不失效。用卡得小瓶药水 1 瓶，可在道场恢复 3 点精力。','dcBand'),
   text(note||'盒晶仅为本机虚拟货币。预览不会扣款。','dkHint'),controls);
  box.append(group('dkSpread',token(v.held),info));
 }
 function confirm(box){
  const use=!!v.held;
  const panel=group('dcConfirm dkCheck',el('h2',use?'确认用一张龙王卡召来金龙？':'确认花 79 盒晶购一张龙王卡？'),
   text(use?number(v.held)+'　·　龙王卡　1 → 0　·　不再扣盒晶':'只购卡，暂不召唤。卡会保留到你确认使用。',
    'dkHint'),
   text('本机盒晶　'+w.balance+' → '+(w.balance-(use?0:price))+'　　舞龙券　'+v.tickets+' 张不变','dcBand'),
   text(use?'本机奖励 · 小瓶药水　'+v.stock+' → '+(v.stock+1)+' 瓶，直接入包。':'仅扣本机虚拟盒晶。没有真实支付，也不增加商城积分。'),
   text('本机报价最长 5 分钟，北京时间 '+until()+' 失效。','dcTip'),
   group('dcActions',btn('取消',()=>draw('offer')),main(use?'确认用卡 · 0 盒晶':'确认购卡 · 扣 79 盒晶',send)));
  box.append(panel);
  alarm=root.setTimeout(timeout,Math.max(1,v.expiresAt-v.now-Math.max(root.performance.now()-clock,Date.now()-wall)));
 }
 function timeout(){
  if(here()&&!busy&&page==='confirm')draw('offer',errors.DRAGON_CARD_EXPIRED);
 }
 function history(box){
  box.append(group('dcLine',el('h2','最近 10 笔购卡与用卡记录'),text('当前小瓶药水 '+v.stock+' 瓶')));
  const rows=group('dcRecords');rows.tabIndex=0;rows.setAttribute('aria-label','龙王卡回单');
  if(!v.history.length)rows.append(text('还没有龙王卡记录。','dsBlank'));
  for(const [i,r] of v.history.entries()){
   const check=btn('回看',()=>{record=r;draw('receipt','只读原回单，未提交任何操作。');});
   check.setAttribute('aria-label','回看龙王卡第 '+(i+1)+' 笔');
   rows.append(group('dsRow',el('b',r.day+' '+time(r.at)),text(number(r.cardId)),
    text(buy(r)?'购卡 · −79 盒晶':'用卡 · 召来金龙'),text(buy(r)?'获得一张卡':'药水 +1 瓶'),check));
  }
  box.append(rows);
 }

 function result(box){
  const r=record,isBuy=buy(r),g=r.reward;
  const row=group('dkInfo',
   el('h2',isBuy?'已购入一张龙王卡':'已用龙王卡召来金龙！'),
   text(r.day+' '+time(r.at)+'　·　'+number(r.cardId)),
   text('原单盒晶　'+r.before+' → '+r.after+'　·　舞龙券 '+r.tickets+' 张不变','dcBand'),
   isBuy?text('原单仅购卡，未召唤。'):group('dkPrize',image('/legacy/UI/item/small-potion.svg','','dsPotion'),
     text('原单小瓶药水　'+g.before+' → '+g.after+' 瓶　·　道场可恢复 3 点精力')),
   text('当前'+(v.held?'持卡 · '+number(v.held):'无待用卡')+'　·　背包小瓶药水 '+v.stock+' 瓶'),
   group('dcActions',btn('查看记录',()=>load(null,'history')),
    isBuy&&page==='result'&&r.cardId===v.held&&!restriction()?main('预览用卡',preview):
      main('回到卡片',()=>load(null,'offer'))));
  box.append(group('dkSpread',isBuy?token(r.cardId):gold(),row));
 }
 function draw(next,msg=''){
  if(!here())return;
  root.clearTimeout(alarm);page=next;
  const head=group('dcHead',btn('回到盛典',()=>back('welcome')),el('h1','龙王卡'),
   text('本机盒晶 '+w.balance+'　·　舞龙券 '+v.tickets+' 张　·　待用卡 '+Number(!!v.held)+' 张'),btn('返回场景',exit));
  const nav=group('dcNav',btn('用券召唤',()=>back('summon')));
  for(const [key,name] of [['offer','龙王卡'],['history','卡片记录']]){
   const b=btn(name,()=>load(null,key));
   b.setAttribute('aria-pressed',String(['history','receipt'].includes(next)===(key==='history')));
   nav.append(b);
  }
  nav.append(btn('刷新',()=>load(null,next==='history'?'history':'offer')));
  const pane=el('section','','dcPane');pane.tabIndex=-1;
  ({offer,confirm,result,receipt:result,history})[next](pane);
  const status=text(msg||v.day+' '+time(v.now)+' 更新　·　北京时间　｜　本机重温 · 只用虚拟盒晶','dcStatus');
  status.setAttribute('role','status');app.dataset.view='card';
  app.replaceChildren(group('dcBook dkBook',head,nav,pane,status));
  pane.focus?.({preventScroll:true});
 }
 function issue(error){
  page='issue';root.clearTimeout(alarm);
  const retry=pending&&(!error?.status||error.status>=500);
  if(!retry)pending=null;
  const note=errors[error?.code]||(retry?'没有收到完整回单。':'没有读到完整记录，请重新查看。');
  const actions=group('dcActions',btn('返回场景',exit),btn('用券召唤',()=>back('summon')),btn('重读卡片',()=>read('offer')),
   btn('只查记录',()=>read('history')));
  const panel=group('dcDialog',el('h2',retry?'请核对这笔'+(buy(pending)?'购卡':'用卡'):'龙王卡'),text(note));
  if(retry){
   panel.append(text('核对会重发已确认的原单。若尚未成交且报价有效，仍可'+
    (buy(pending)?'扣 79 盒晶购卡。':'用一张卡召唤金龙。')+'已成交的不会重复扣除。','dcTip'));
   actions.append(main('核对原单',()=>load(pending)));
  }
  panel.append(actions);panel.setAttribute('role','alert');app.replaceChildren(panel);
 }
 function read(to){pending=null;load(null,to);}
 function current(){
  const snap=wallet?.snapshot;
  return scope&&wallet?.state?.canTrade&&snap&&same(snap,w,['balance','revision']);
 }

 function send(){
  if(page!=='confirm'||pending||busy)return;
  if(expired())return timeout();
  if(restriction()||!current())return issue({code:'WALLET'});
  if(!host.BoxOnline?.ready||!ready())return issue({code:'DRAGON_CONTEST_PRESENCE'});
  let requestId;
  try{requestId=nonce();}catch{}
  if(!id(requestId))return issue({code:'DRAGON_CARD_FIELDS'});
  const {day,server,scene,version,ticket,held,currency}=v;
  pending={action:action(),day,server,scene,version,ticket,requestId,confirmed:true,
   quotedAt:v.now,cardId:held,currency,price:held?0:price,balance:w.balance,walletRevision:w.revision};
  load(pending);
 }
 // A fresh quote includes a new timestamp. Reconfirm if the purchase or the wallet changed.
 const changed=(next,c)=>!v||!w||!same(v,next,['day','version','held','tickets','stock','price','currency'])||
   !same(c,w,['balance','revision']);
 async function load(body,to){
  if(!here()||busy)return;
  if(!ready()||body&&!host.BoxOnline?.ready)return issue({code:'DRAGON_CONTEST_PRESENCE'});
  busy=true;root.clearTimeout(alarm);
  const wait=group('dcDialog',el('h2',body?'核对龙王卡回单中…':'正在查看卡片与盒晶…'));
  wait.setAttribute('role','status');app.replaceChildren(wait);
  let release;
  const started=root.performance.now(),local=Date.now();
  try{
   const captured=body?scope:wallet?.capture?.();
   if(captured&&(!same(captured,who,['account','server','scene'])||captured.visitOwner||captured.visitTeamId)){
    busy=false;return issue({code:'DRAGON_CONTEST_PRESENCE'});
   }
   if(body){
    release=wallet?.reserveOperation?.(body.requestId,captured);
    if(typeof release!=='function'){busy=false;return issue({code:'WALLET'});}
   }
   const data=await api.request(url+(body?'/action':''),{adoptProfile:false,...(body&&{method:'POST',body})});
   if(!here())return;
   const next=data?.dragonCard,c=data?.boxCrystals;
   if(!ready()||body&&!host.BoxOnline?.ready||!valid(next,c)||(body?!confirmed(data,body):data.receipt!==undefined||
     data.replayed!==undefined||data.profile!==undefined))throw Error();
   if(captured&&!wallet.accept(data,captured))throw Error();
   release?.();release=null;
   if(!here())return;
   const difference=changed(next,c);
   v=next;w=c;scope=captured;clock=started;wall=local;pending=null;busy=false;
   if(body){
    record=data.receipt;
    return draw('result',data.replayed?'已核对原单，未重复扣除。':buy(record)?
      '购卡成功。用卡需另行确认，无须再付盒晶。':'已使用一张卡，小瓶药水已入包。');
   }
   if(to==='confirm'){
    if(expired())return draw('offer',errors.DRAGON_CARD_EXPIRED);
    if(difference||restriction())return draw('offer','卡片、余额或使用条件有变化，请重新预览。');
   }
   draw(to);
  }catch(error){
   if(here()){busy=false;issue(error);}
  }finally{release?.();}
 }
 return {
  open(){read('offer');},
  close(){stopped=true;root.clearTimeout(alarm);v=w=record=scope=pending=null;},
  cancel(){
   if(!here()||busy)return;
   if(page==='confirm')return draw('offer');
   if(page==='receipt')return draw('history');
   if(page==='history'||page==='result')return draw('offer');
   back('summon');
  }
 };
}
