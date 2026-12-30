// The push home preserved the title 老精灵VS新精灵, not a numerical topic ID.
// Preserve the server's separate topic star ledger and the original award record.
export const subject='spirit-choice';
const route='/api/tuitui/spirits',day=86400000,offset=28800000;
const date=t=>new Date(t+offset),year=t=>date(t).getUTCFullYear();
const start=y=>Date.UTC(y,7,2)-offset;
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const time=n=>uint(n)&&n<8e15;
const period=n=>time(n)&&n===start(year(n));
const station=n=>uint(n)&&n>0&&n<=120;
const bool=x=>typeof x==='boolean';
const token=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
const orderId=x=>token(x)||uuid(x);
const side=x=>x==='old'||x==='new';
const caption=x=>x==='old'?'老精灵':'新精灵';
const state={pending:'等待评审',approved:'已通过',rejected:'已退回',withdrawn:'已撤回',disqualified:'本期失格'};
const status=e=>e?state[e.state]:'未投稿';
const visible=e=>e?.state==='pending'||e?.state==='approved';
const editable=v=>v.open&&!v.disqualified&&!visible(v.entry);
const normalize=s=>s.normalize('NFC').trim();
const stamp=n=>date(n).toISOString().slice(0,16).replace('T',' ');
const size=s=>Array.from(s).length;
const liveText=s=>typeof s==='string'&&normalize(s)===s&&size(s)>0&&size(s)<=150&&
 /\p{L}/u.test(s)&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}<>\ufffd]/u.test(s);
function issue(s){
 if(!s)return '说说喜欢的原因，最多 150 字。';
 if(size(s)>150)return '请把理由缩短到 150 字以内。';
 if(!liveText(s))return '请用一行文字说出理由，去掉换行和特殊符号。';
 if(/https?:|www\.|[@<>]|\d{7,}|(?:微信|手机|电话|住址|邮箱|盒号|QQ)[:：]?\w/iu.test(s.normalize('NFKC').replace(/\s/gu,'')))
  return '请删掉网址、联系方式或长串数字。';
 return '';
}
const entryBase=(r,v)=>r&&side(r.side)&&time(r.submitted)&&r.submitted>=v.period&&r.submitted<v.end&&r.submitted<=v.now;
const common=['action','topic','owner','scene','server','period','version','requestId','at'];
const prize=['winner','coins','stars','coinsBefore','coinsAfter','starsBefore','starsAfter'];
function receipt(r,v,fields){
 return r?.topic===subject&&r.owner===v.account&&r.period===v.period&&station(r.server)&&
  typeof r.scene==='string'&&!!r.scene&&uint(r.version)&&r.version<v.version&&orderId(r.requestId)&&
  time(r.at)&&r.at>=v.period&&r.at<=v.now&&Object.keys(r).every(k=>common.includes(k)||fields.includes(k));
}
function validClaim(r,v){
 return receipt(r,v,prize)&&r.action==='claim'&&r.at>=v.board.at&&r.winner===v.winner&&
  r.coins===v.coins&&r.stars===v.stars&&uint(r.coinsBefore)&&uint(r.coinsAfter)&&
  uint(r.starsBefore)&&uint(r.starsAfter)&&r.coinsBefore+r.coins===r.coinsAfter&&
  r.starsBefore+r.stars===r.starsAfter&&r.starsAfter<=v.balance;
}
function boardOK(v){
 const b=v.board;
 if(!b||!bool(b.final)||![b.old,b.new,b.winners,v.balance,v.stars,v.coins].every(uint)||
    ![v.disqualified,v.winner,v.ready].every(bool)||b.winners>3||b.winners>b.old+b.new)return false;
 if(!b.final)return b.at===null&&!b.winners&&!v.winner&&!v.ready&&!v.coins&&!v.stars&&v.claim===null;
 if(!time(b.at)||b.at<v.end||b.at>v.now||b.winners!==Math.min(3,b.old+b.new)||v.entry?.state==='pending')return false;
 const paid=v.coins>0||v.stars>0;
 if(paid&&(v.disqualified||!v.entry||!['approved','withdrawn'].includes(v.entry.state)))return false;
 if(!paid&&v.entry?.state==='approved')return false;
 if(v.winner?(!b.winners||v.coins!==0||v.stars!==500):(v.stars!==0||![0,300].includes(v.coins)))return false;
 return v.ready===(paid&&!v.claim)&&(v.claim===null||paid&&validClaim(v.claim,v));
}
function validView(v,p){
 if(!v||v.topic!==subject||v.account!==p.account||v.server!==p.server||v.scene!==p.scene||
    !time(v.now)||!period(v.current)||v.current>v.now||v.next!==start(year(v.period)+1)||start(year(v.current)+1)<=v.now||
    !period(v.period)||v.period>v.current||v.end!==v.period+7*day||v.announce!==v.end+day||
    v.open!==(v.now<v.end)||!uint(v.version)||!token(v.ticket)||!boardOK(v))return false;
 const e=v.entry;
 if(e!==null&&(!entryBase(e,v)||!uuid(e.id)||!Object.hasOwn(state,e.state)||
    (visible(e)?!liveText(e.reason):e.reason!==null)))return false;
 if(v.disqualified!==(e?.state==='disqualified'))return false;
 if(!Array.isArray(v.periods)||!v.periods.every((r,i)=>r&&period(r.period)&&r.period<(i?v.periods[i-1].period:v.current)&&
    bool(r.ready)&&bool(r.claimed)&&!(r.ready&&r.claimed)))return false;
 if(v.period<v.current&&!v.periods.some(r=>r.period===v.period&&r.ready===v.ready&&r.claimed===!!v.claim))return false;
 return uint(v.page)&&uint(v.pages)&&v.page>0&&v.pages>=v.page&&Array.isArray(v.feed)&&v.feed.length<=4&&
  v.feed.every(r=>entryBase(r,v)&&liveText(r.reason)&&bool(r.winner)&&(!r.winner||v.board.final)&&
   Object.keys(r).every(k=>['side','reason','submitted','winner'].includes(k)));
}
function verified(data,p,body,order){
 const v=data?.spiritTopic;
 if(!validView(v,p))return false;
 if(!body)return v.period===v.current&&!data.receipt&&!data.profile;
 if(body.action==='read')return v.period===body.period&&!data.receipt&&!data.profile;
 const check=body.action==='check',r=data.receipt;
 if(!order||body.requestId!==order.requestId||!bool(data.replayed)||check&&!data.replayed)return false;
 if(check&&r===null)return v.period===v.current&&!data.profile;
 if(!r||!data.replayed&&(r.server!==p.server||r.scene!==p.scene)||['owner','period','action','version','requestId','server','scene'].some(k=>r[k]!==order[k])||
    !data.replayed&&v.version!==order.version+1)return false;
 if(order.action==='claim'){
  if(!validClaim(r,v)||!v.claim||[...common,...prize].some(k=>r[k]!==v.claim[k]))return false;
  if(!r.coins)return !data.profile;
  const a=data.profile;
  return a?.account===p.account&&a.scene===p.scene&&a.server===p.server&&uint(a.coins)&&uint(a.revision)&&
   a.revision>=(p.revision??0)&&Array.isArray(a.inventory?.items)&&(data.replayed||a.coins===r.coinsAfter);
 }
 const post=order.action==='post',e=v.entry,later=data.replayed&&v.version>order.version+1;
 if(data.profile||!receipt(r,v,post?['id','side','state']:['id','state'])||!uuid(r.id))return false;
 if(!post)return order.action==='withdraw'&&r.id===order.id&&r.state==='withdrawn'&&
  (later||e?.id===r.id&&e.state==='withdrawn');
 if(r.at>=v.end||r.side!==order.side||!['pending','disqualified'].includes(r.state))return false;
 return later||e?.id===r.id&&e.side===r.side&&e.state===r.state&&e.submitted===r.at&&
  (check||r.state==='disqualified'||e.reason===body.reason);
}

// Keep only lookup fields in this tab, never the essay or ticket.
const lookup=['action','period','owner','scene','server','version','requestId'];
function remember(body){
 const fields=lookup.concat(body.action==='post'?['side']:body.action==='withdraw'?['id']:[]);
 return Object.fromEntries(fields.map(k=>[k,body[k]]));
}
function lookupOK(x,owner){
 return x&&x.owner===owner&&['post','withdraw','claim'].includes(x.action)&&period(x.period)&&
  station(x.server)&&typeof x.scene==='string'&&!!x.scene&&uint(x.version)&&orderId(x.requestId)&&
  (x.action!=='post'||side(x.side))&&(x.action!=='withdraw'||uuid(x.id))&&
  Object.keys(x).every(k=>Object.hasOwn(remember(x),k));
}
const topicScope='本机重温 · 评审通过后匿名展示';
const places={post:'投稿',withdraw:'撤回',claim:'领奖'};
const prizeText=v=>v.winner?'500 颗星星':'300 盒币';
const timing=v=>v.board.final?'已公布':v.open?'征集中':v.now>=v.announce?'等待补评':'评审中';
export function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,scene,server}=profile(),doc=page.ownerDocument;
 const scope=doc.getElementById('ttScope'),before=scope.textContent;
 const key='tuitui:spirit-choice:'+account;
 let v=null,pending=null,busy=false,closed=false,serial=0,renderId=0;
 let mode='mine',detail=0,past=0,draft={side:null,reason:''};
 const here=()=>!closed&&valid()&&profile()?.account===account&&profile()?.scene===scene&&profile()?.server===server;
 const el=(tag,text='',cls='')=>make(tag,cls,text);
 const p=(text,cls='')=>el('p',text,cls);
 function row(cls,...kids){const node=el('div','',cls);node.append(...kids);return node;}
 function btn(label,fn,cls=''){
  const current=renderId;
  const b=button(label,()=>{
   if(!busy&&here()&&current===renderId&&!b.disabled&&b.isConnected)fn();
  },cls);
  return b;
 }
 const primary=(label,fn)=>btn(label,fn,'osGo');
 const bar=(...kids)=>row('osActions',...kids);
 function pet(choice){
  const img=el('img','','osPet');
  img.src=choice==='old'?'../../UI/companions/classic/teddyBear.svg':'../../map/spirit/seedBaby.png';
  img.alt='';img.draggable=false;
  return img;
 }
 function heading(title,tag){
  return row('osHeading',el('h3',title),el('b',tag));
 }
 function change(to){mode=to;render();}
 function read(periodId,pageNo=1,to=null){
  return load({action:'read',period:periodId,page:pageNo},to);
 }
 function nav(){
  const rail=el('nav','','osRail');
  rail.setAttribute('aria-label','新旧精灵话题');
  const years=btn(year(v.period)+' 年 · '+timing(v),()=>{past=0;change('periods');},'osYear');
  years.title='切换期次';
  if(v.periods.some(x=>x.ready))years.classList.add('osDue');
  const cat=['preview','withdraw'].includes(mode)?'mine':mode==='read'?'feed':mode==='claim'?'board':mode;
  rail.append(el('h3','老精灵VS新精灵'),row('osDuo',pet('old'),el('b','VS'),pet('new')),years);
  for(const [id,label] of [['mine',editable(v)?'写下理由':'我的投稿'],['feed','匿名话题墙'],['board','结果与领奖'],['rules','参加办法']]){
   const b=btn(label,()=>id==='feed'||id==='board'?read(v.period,1,id):change(id));
   b.setAttribute('aria-pressed',String(id===cat));
   rail.append(b);
  }
  rail.append(btn('返回话题',back,'osBack'));
  return rail;
 }
 function editor(sheet){
  const choices=row('osChoices'),field=el('textarea','','osReason'),hint=p('','osHint'),count=el('b');
  const review=primary('预览投稿',()=>change('preview'));
  const old=btn('老精灵',()=>choose('old'),'osOld'),fresh=btn('新精灵',()=>choose('new'),'osNew');
  for(const [id,b] of [['old',old],['new',fresh]]){
   b.prepend(pet(id));
   b.append(el('span',''));
   choices.append(b);
  }
  field.value=draft.reason;field.rows=3;field.spellcheck=false;
  field.placeholder='你和精灵之间有什么故事？请用一句话告诉大家。';
  field.setAttribute('aria-label','喜欢的理由');
  field.setAttribute('aria-describedby','osHint');
  hint.id='osHint';hint.setAttribute('aria-live','polite');
  const id=renderId;
  function update(){
   if(!here()||id!==renderId)return;
   const text=normalize(field.value),error=issue(text);
   draft.reason=field.value;
   review.disabled=!!error||!draft.side;
   count.textContent=size(text)+' / 150';
   hint.textContent=error||(!draft.side?'请先选择老精灵或新精灵。':'预览后可确认送审。');
   hint.classList.toggle('osWarn',!!text&&!!error);
   field.setAttribute('aria-invalid',String(!!text&&!!error));
  }
  function choose(id){
   draft.side=id;
   for(const [value,b] of [['old',old],['new',fresh]]){
    b.setAttribute('aria-pressed',String(value===id));
    b.lastChild.textContent=value===id?'已选':'选择';
   }
   update();
  }
  field.oninput=update;choose(draft.side);
  const label=v.entry?status(v.entry)+' · 可另写':'8 月 2 日至 8 日';
  sheet.append(heading('新旧精灵，谁是你的心头爱？',label),choices,
   row('osLine',el('strong','说说喜欢的理由'),count),field,hint,
   p('本期重复投稿会失格，已退回或撤回的理由也不能重发。','osCaution'),
   bar(btn('刷新本期',()=>read(v.period)),review));
 }

 function preview(sheet){
  const text=normalize(draft.reason);
  sheet.append(heading('确认你的选择',caption(draft.side)),p(text,'osPaper'),
   p('通过本机评审后，选择和理由将匿名展示。请勿填写任何联系方式。'),
   p('重复、乱码或辱骂会取消本期资格。换边重发同一理由也算重复。','osCaution'),
   bar(btn('返回修改',()=>change('mine')),
    primary('确认送审并匿名展示',()=>write('post',{side:draft.side,reason:text,publish:true}))));
 }
 function mine(sheet){
  if(editable(v))return editor(sheet);
  const e=v.entry;
  sheet.append(heading('我的投稿',status(e)));
  if(e){
   sheet.append(row('osLine',el('strong','我喜欢'+caption(e.side)),el('span',stamp(e.submitted)+' 投稿')));
   if(visible(e))sheet.append(p(e.reason,'osPaper'));
  }
  const label=!e?'这一期没有留下投稿。':v.disqualified?'本期已取消获奖资格，不能再投稿。':
   e.state==='pending'?'主持人还在评阅。通过前只有你和本机主持人能看到理由。':
   e.state==='approved'?'评审已通过，理由已在话题墙上匿名展示。':
   e.state==='rejected'?'这条理由已退回，正文已清空。':'这条理由已撤回，正文已清空。';
  sheet.append(p(label));
  if(!v.open)sheet.append(p(v.period===v.current?'本期投稿已结束。下一期从 '+year(v.next)+' 年 8 月 2 日开始。':'这是往期投稿，可点左侧年份回到本期。','osNote'));
  const actions=bar();
  if(visible(e))actions.append(btn(v.board.final?'撤下正文':'撤回投稿',()=>change('withdraw'),'osDanger'));
  actions.append(btn('刷新本期',()=>read(v.period)),primary('查看结果',()=>read(v.period,1,'board')));
  sheet.append(actions);
 }
 function withdraw(sheet){
  const frozen=v.board.final;
  sheet.append(heading(frozen?'确认撤下正文？':'确认撤回投稿？',caption(v.entry.side)),p(v.entry.reason,'osPaper'),
   p('撤回后正文将被清空，无法恢复。','osCaution'),
   p(frozen?'本期已经封榜，奖项和统计保持不变。':v.open?
    '撤回后可以另写，重复同一理由会失格。':'投稿已截止，撤回后无法补投，也不能获奖。'),
   bar(btn('保留投稿',()=>change('mine')),btn(frozen?'确认撤下':'确认撤回',()=>write('withdraw',{id:v.entry.id}),'osDanger')));
 }
 function feed(sheet){
  sheet.append(heading('匿名话题墙',v.page+' / '+v.pages+' 页'),
   p('这里展示其他人的已通过投稿。封榜后优选排在前面。','osNote'));
  if(!v.feed.length)sheet.append(p('还没看到其他人的投稿。','osPaper'));
  v.feed.forEach((entry,i)=>{
   const b=btn('',()=>{detail=i;change('read');},'osEntry');
   b.setAttribute('aria-label','读第 '+(i+1)+' 篇理由');
   b.append(el('b',caption(entry.side),entry.side==='old'?'osAmber':'osTeal'),
    el('span',entry.reason),el('strong',entry.winner?'优选 ›':'阅读 ›'));
   sheet.append(b);
  });
  sheet.append(pager(v.page,v.pages,n=>read(v.period,n,'feed'),btn('刷新本页',()=>read(v.period,v.page,'feed'))));
 }
 function pager(index,pages,go,middle){
  const previous=btn('上一页',()=>go(index-1)),next=btn('下一页',()=>go(index+1));
  previous.disabled=index===1;next.disabled=index===pages;
  return bar(previous,middle,next);
 }
 function other(sheet){
  const e=v.feed[detail];
  sheet.append(heading('我喜欢'+caption(e.side),e.winner?'优选理由':'匿名投稿'),
   p(stamp(e.submitted)+' 投稿','osNote'),p(e.reason,'osPaper'),bar(btn('回到话题墙',()=>change('feed'))));
 }
 function board(sheet){
  const b=v.board,r=v.claim,can=v.ready||r;
  sheet.append(heading(year(v.period)+' 年评审结果',timing(v)),
   row('osStats',el('span','老精灵 '+b.old+' 人','osAmber'),el('span','新精灵 '+b.new+' 人','osTeal'),
    el('span',b.final?'优选 '+b.winners+' 人':'已通过 '+(b.old+b.new)+' 人')),
   p(b.final?'本机封榜于 '+stamp(b.at)+'，按当时通过的人数统计。':
    '人数含本人通过的稿件。原公告写明 8 月 10 日前公布，本机等待主持人封榜。','osNote'));
  if(can){
   const label=v.winner?'恭喜入选！':'参与奖';
   sheet.append(row('osPrize',el('strong',label+'　'+prizeText(v)),el('b',r?'已领取':'待领取')));
   if(r)sheet.append(p('第 '+r.server+' 站领取 · '+stamp(r.at)+' · 原单尾号 '+r.requestId.slice(-6)+'\n'+
    (r.stars?'话题星星 '+r.starsBefore+' → '+r.starsAfter:'盒币 '+r.coinsBefore+' → '+r.coinsAfter),'osRecord'));
   else sheet.append(p(v.winner?'星星单列在本机话题中，不折算为其他星星。':'领取后计入本角色的盒币余额。'));
  }else sheet.append(p(!b.final?'还没有最终结果，请稍后刷新。':'这一期没有可领的奖励。','osPaper'));
  sheet.append(p('当前第 '+server+' 站　·　盒币 '+profile().coins+'　·　本机话题星星 '+v.balance,'osNote'),
   bar(btn('刷新结果',()=>read(v.period,1,'board')),
    v.ready?primary('去领奖',()=>change('claim')):btn('看大家的理由',()=>read(v.period,1,'feed'))));
 }
 function claim(sheet){
  sheet.append(heading('确认领奖',year(v.period)+' 年'),row('osPrize',el('strong',prizeText(v)),el('b',v.winner?'优选奖':'参与奖')),
   p(v.winner?'原公告未注明星星种类。本机单列话题星星，只累计，不能使用、转送或兑换。':
    '本机发到目前登录角色的盒币账户。领取后可查看原单。'),
   p(v.winner?'本机话题星星 '+v.balance+' → '+(v.balance+v.stars):'盒币 '+profile().coins+' → '+(profile().coins+v.coins),'osPaper'),
   p('每期只可领一份，换站也不能重复领取。','osCaution'),
   bar(btn('暂不领取',()=>change('board')),primary('确认领取',()=>write('claim'))));
 }

 function periods(sheet){
  const pages=Math.max(1,Math.ceil(v.periods.length/3));
  sheet.append(heading('我的话题记录',(past+1)+' / '+pages+' 页'),
   p('往期只列出你投过稿的年份。未领取的奖品可以跨年补领。','osNote'),
   btn(year(v.current)+' 年 · 本期',()=>load(),'osGo'));
  if(!v.periods.length)sheet.append(p('还没有往期投稿。','osPaper'));
  for(const t of v.periods.slice(past*3,past*3+3)){
   sheet.append(btn(year(t.period)+' 年 · '+(t.ready?'待领取':t.claimed?'已领取':'查看记录'),()=>read(t.period,1,'board')));
  }
  if(pages>1)sheet.append(pager(past+1,pages,n=>{past=n-1;render();},p('往期')));
 }
 function rules(sheet){
  sheet.append(heading('参加办法','2012 年原公告'),
   p('8 月 2 日至 8 日，选老精灵或新精灵，详细说出喜欢的理由。重复内容、乱码或辱骂会取消获奖资格。'),
   p('8 月 10 日前公布，选出 3 人各得 500 颗星星，其余合格者各得 300 盒币。','osCaution'),
   el('strong','本机重温办法','osNote'),
   p('每年按北京时间开放，每人保留一稿。通过后匿名展示。退回或撤回可另写，换边或只改标点重发仍会失格。'),
   p('主持人封榜后手动领取，合格者不足 3 人按实选出。星星种类未注明，单列话题星星累计，不能使用或兑换。'),
   bar(primary(editable(v)?'开始写吧':'查看我的投稿',()=>change('mine'))));
 }
 function render(){
  renderId++;notice.textContent='';
  const sheet=el('section','','osSheet');
  const stage=row('osStage',nav(),sheet);
  stage.setAttribute('aria-label','老精灵VS新精灵');
  ({mine,preview,withdraw,feed,read:other,board,claim,rules,periods})[mode](sheet);
  page.replaceChildren(stage);
  if(v.periods.some(x=>x.ready)&&mode!=='periods')notice.textContent='往期有奖励可补领，点左侧年份查看。';
 }
 function problem(error){
  renderId++;notice.textContent='';
  const actions=bar();
  if(pending){
   actions.append(primary('核对原单',()=>load({action:'check',owner:account,requestId:pending.requestId})));
  }else actions.append(primary('重读话题',()=>load()));
  actions.append(btn('返回话题',back));
  const heading=pending?'等待核对'+places[pending.action]+'单':'暂时没有读到话题';
  const msg=pending?'第 '+pending.server+' 站 · 原单尾号 '+pending.requestId.slice(-6)+'。操作结果尚未确认，核对时只查原单，不会重新提交。':
   String(error?.code||'').startsWith('SPIRIT_TOPIC_')?error.message:'本次结果尚未核实，请重新读取。';
  const box=row('osIssue',pet('new'),el('h3',heading),p(msg),actions);
  box.setAttribute('role','alert');page.replaceChildren(box);
 }
 function forget(){
  try{
   const storage=doc.defaultView.sessionStorage;
   if(JSON.parse(storage.getItem(key))?.requestId===pending?.requestId)storage.removeItem(key);
  }catch{}
  pending=null;
 }
 function write(action,extra={}){
  let requestId;
  try{requestId=nonce();}catch{}
  if(!orderId(requestId)){notice.textContent='未能生成单号，请重新打开面包机。';return;}
  const body={action,owner:account,period:v.period,scene,server,version:v.version,ticket:v.ticket,confirmed:true,requestId,...extra};
  pending=remember(body);
  try{doc.defaultView.sessionStorage.setItem(key,JSON.stringify(pending));}catch{}
  return load(body);
 }

 async function load(body=null,to=null){
  if(!here()||busy)return;
  const n=++serial,order=pending,check=body?.action==='check';
  busy=true;renderId++;notice.textContent='';
  const wait=p(order?'正在核对原单…':'正在翻开新旧精灵话题…','ttWaiting');
  wait.setAttribute('role','status');page.replaceChildren(wait);
  try{
   const data=await request(route+(body?'/action':''),body?
    {method:'POST',body,adoptProfile:false}:{adoptProfile:false});
   if(!here()||n!==serial)return;
   if(!verified(data,profile(),body,order))throw Error();
   if(order?.action==='claim'&&data.receipt?.coins)doc.defaultView.BoxAPI.adopt(data.profile);
   if(!here()||n!==serial)return;
   if(order)forget();
   const next=data.spiritTopic;
   if(v?.period!==next.period||!editable(next)||order?.action==='post'&&data.receipt)draft={side:null,reason:''};
   v=next;
   mode=to||(v.claim||v.ready||v.current!==v.period?'board':'mine');
   if(order&&data.receipt)mode=order.action==='claim'?'board':'mine';
   busy=false;render();
   if(order){
    notice.textContent=!data.receipt?'未查到原单，已重读本期。请先查看记录再决定是否操作。':
     data.replayed?'已核对第 '+order.server+' 站原单，显示最新记录。':order.action==='claim'?prizeText(v)+' 已到账。':
     order.action==='withdraw'?'已撤回，正文已清空。':v.disqualified?'理由重复，本期已失格。':'投稿已收到，等待评审。';
   }
  }catch(error){
   if(!here()||n!==serial)return;
   busy=false;
   if(order&&!check&&error?.status>=400&&error.status<500)forget();
   problem(error);
  }
 }
 return {
  open(){
   if(!here())return;
   scope.textContent=topicScope;
   try{
    const saved=JSON.parse(doc.defaultView.sessionStorage.getItem(key));
    if(lookupOK(saved,account))pending=saved;
   }catch{}
   if(pending)return problem();
   return load();
  },
  close(){
   closed=true;serial++;renderId++;pending=v=draft=null;
   if(scope.textContent===topicScope)scope.textContent=before;
  }
 };
}
