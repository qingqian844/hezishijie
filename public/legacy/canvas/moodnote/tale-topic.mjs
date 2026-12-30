import {theme,places,tricks,endings,story,date,dateLabel,prizes} from './tale-book.mjs?v=video-772';
import {orderId,saved,validPacket} from './tale-check.mjs?v=video-772';
export {theme};

const path='/api/tuitui/tales';
const empty=()=>[null,null,null];
const title=(list,key)=>list.find(row=>row[0]===key)?.[1];
const caption=pick=>title(places,pick[0])+' · '+title(tricks,pick[1]);
const giftName=g=>g.name+' × '+g.quantity;
export function create({page,notice,profile,nonce,request,make,button,valid,back}){
  const {account,scene,server}=profile(),owner={account,scene,server};
  const doc=page.ownerDocument,win=doc.defaultView,scope=doc.getElementById('ttScope');
  const original=scope.textContent,storeKey='tuitui:tale:'+account;
  let v,closed=false,busy=false,serial=0,order=null,draft=empty(),proof=null;
  let screen='edit',pageNo=0,pick=0;
  const here=()=>!closed&&valid()&&profile()?.account===account&&profile()?.scene===scene&&profile()?.server===server;
  const el=(tag,cls,text='')=>make(tag,cls,text);
  const p=(text,cls='')=>el('p',cls,text);
  function node(cls,...children){
    const box=el('div',cls);box.append(...children);return box;
  }
  function btn(id,label,fn,cls='',disabled=false){
    const n=serial;
    const key=button(label,()=>{if(!busy&&here()&&n===serial&&key.isConnected&&!key.disabled)fn();},cls);
    key.disabled=disabled;key.id='ta-'+id;return key;
  }
  const intent=(action,rest={})=>({action,owner:account,scene,server,period:v.period,ticket:v.ticket,...rest});
  const selected=()=>v.open?v.entry?'joined':'edit':'result';
  function show(to,message=''){
    screen=to;render(message);
  }
  function read(start){
    return load(start==null?null:{action:'read',period:start});
  }
  function select(index,key){
    if(index===1&&draft[index]!==key)draft[2]=null;
    draft[index]=key;proof=null;
    show('edit');
  }
  function group(n,name,source){
    const box=node('taGroup taGroup'+n,el('b','',String(n+1)+'　'+name));
    if(!source.length){
      box.append(p('先挑一件小趣事，\n再选意想不到的结尾。','taPending'));
      return box;
    }
    for(const [key,label] of source){
      const b=btn('part-'+key,label,()=>select(n,key),'taOption');
      b.setAttribute('aria-pressed',String(draft[n]===key));
      box.append(b);
    }
    return box;
  }
  function compose(){
    const text=story(draft);
    const choices=node('taChoices',group(0,'谁在哪儿',places),group(1,'一件趣事',tricks),group(2,'接着呢',endings(draft[1])));
    const line=text||'只用小盒子的虚构趣事，不填写自己或朋友的真实秘密。';
    return [choices,node('taBottom',p(line,'taPrompt'),btn('preview','预览趣事',()=>load(intent('preview',{parts:draft.slice()})),'primary',!text))];
  }
  function card(parts,heading,sub){
    return node('taLetter',el('h3','',heading),p(story(parts),'taStory'),p(sub,'taSub'));
  }
  function gift(which){
    const g=prizes[which],icon=el('img','taIcon');
    icon.src=which==='chosen'?'../../UI/item/magic-scepter.svg':'../../UI/item/spotlight.svg';icon.alt='';
    return node('taGift',icon,node('taLabel',el('b','',which==='chosen'?'入选奖':'参与奖'),p(giftName(g))));
  }
  function rules(){
    return [node('taInfo',node('taRules',el('h3','','2012 年 11 月 1 日至 7 日'),
      p('当年选出五名小盒子，每人 40 个魔法权杖。其余参与者各得 50 个聚光灯。'),
      p('本机重温每七天一期，按北京时间换期。每人一篇，截止前能撤回重选。'),
      p('原评法未见记载。这里优先选少见组合，再比较趣事和结尾、场景和趣事的重复次数，同分按匿名签决定。')),
      node('taPrizes',gift('chosen'),gift('joined'))),
      node('taBottom',p('不足五人全选。每期只领一档，不叠加。'),btn('ok','知道了',()=>show(selected()),'primary'))];
  }
  function preview(){
    return [card(proof.parts,'小盒子的秘密 · 预览','只有点「确认参加」才投稿。入选故事在本机匿名展示。'),
      node('taBottom',btn('drop','清空草稿',()=>{proof=null;draft=empty();show('edit');}),
        btn('edit','返回修改',()=>show('edit')),btn('send','确认参加',()=>write('enter',proof),'primary'))];
  }
  function joined(){
    const pulling=screen==='withdraw';
    return [card(v.entry,pulling?'撤回这篇趣事？':'本期已参加 · 等待评审',pulling?'撤回后不再参评，截止前可重新参加。':
      date(v.end)+' 零时截止，回到「往期」看匿名评选。'),
      pulling?node('taBottom',btn('keep','保留故事',()=>show('joined')),btn('pull','确认撤回',()=>write('withdraw'),'primary')):
      node('taBottom',p('本期已有 '+v.total+' 人参加 · 每人一篇'),btn('withdraw','撤回故事',()=>show('withdraw')),btn('refresh','刷新本期',()=>read(), 'primary'))];
  }
  function history(){
    const pages=Math.max(1,Math.ceil(v.past.length/4));pageNo=Math.min(pages-1,Math.max(0,pageNo));
    const box=node('taHistory');
    if(!v.past.length)box.append(p('还没有参加过已结束的期次。先来拼一篇虚构趣事吧。','taEmpty'));
    for(const [i,r] of v.past.slice(pageNo*4,pageNo*4+4).entries()){
      const label=date(r.period).slice(0,4)+' 年　'+dateLabel(r.period)+'　　'+(r.claimed?'已领 · 回看评选':'查看匿名评选');
      box.append(btn('past-'+i,label,()=>read(r.period),r.claimed?'':'primary'));
    }
    return [box,node('taBottom',btn('prev','上一页',()=>{pageNo--;show('history');},'',!pageNo),
      p('往期　'+(pageNo+1)+' / '+pages),btn('later','下一页',()=>{pageNo++;show('history');},'',pageNo+1===pages),
      btn('today','回到本期',()=>read(),'primary'))];
  }
  function results(){
    const parts=pick<0?v.entry:v.picks[pick];
    const deck=node('taPicks',el('b','','匿名入选 · '+v.picks.length+' / '+v.total+' 人'));
    for(const [i,row] of v.picks.entries()){
      const place=title(places,row[0]).split('的')[0];
      const k=btn('pick-'+i,(i+1)+'　'+place+' · '+title(tricks,row[1]),()=>{pick=i;show('result');});
      k.setAttribute('aria-pressed',String(i===pick));deck.append(k);
    }
    const heading=pick<0?'我的趣事':caption(parts);
    const own=pick<0?(v.award==='chosen'?'这篇入选啦！':'谢谢你参加话题。'):'只展示故事，不显示作者。';
    const article=card(parts,heading,own);
    const outcome=el('strong','taVerdict',v.award==='chosen'?'我的故事入选了':'我的参与奖');
    const south=node('taBottom',outcome,gift(v.award));
    if(pick>=0)south.append(btn('own','我的故事',()=>{pick=-1;show('result');}));
    if(v.claim)south.append(btn('receipt','已领取 · 看回执',()=>show('receipt'),'primary'));
    else south.append(btn('redeem','领取奖励',()=>show('confirm'),'primary'));
    return [node('taResults',deck,article),south];
  }
  function redeem(){
    const done=screen==='receipt',r=v.claim;
    const box=node('taGrant',el('h3','',done?'已放入魔法道具栏':'领取本期'+(v.award==='chosen'?'入选奖':'参与奖')+'？'),
      gift(v.award),p(done?'领取时　'+r.before+' 件　→　'+r.after+' 件':'每期只发一档，确认后放入公民背包。','taSub'));
    const actions=node('taBottom');
    if(done)actions.append(p('从背包选道具，或在同场打开魔法道具，点小盒子施放。'),
      btn('review','回看评选',()=>show('result'),'primary'));
    else actions.append(btn('cancel','取消',()=>show('result')),btn('claim','确认领取',()=>write('claim'),'primary'));
    return [box,actions];
  }
  function render(message=''){
    if(!here())return;
    const focused=doc.activeElement?.id;
    serial++;busy=false;
    const top=node('taTop',el('h3','','分享你的秘密'),
      el('b','taPeriod',screen==='history'?'我的往期':dateLabel(v.period)+(v.open?' · 本期':' · 已截止')));
    const due=v.past.filter(x=>!x.claimed).length;
    top.append(btn('rules','玩法与奖品',()=>show('rules')),
      btn('history','往期'+(due?' ('+Math.min(99,due)+')':''),()=>{pageNo=0;show('history');}),
      btn('back','返回话题',back));
    const content=({rules,history,edit:compose,preview,joined,withdraw:joined,result:results,confirm:redeem,receipt:redeem})[screen]();
    const panel=node('taStage ta-'+screen,top,...content);panel.dataset.page=screen;
    page.replaceChildren(panel);
    notice.textContent=message;
    if(focused?.startsWith('ta-'))doc.getElementById(focused)?.focus?.({preventScroll:true});
  }
  function error(text){
    serial++;busy=false;
    const box=node('taProblem',el('h3','',order?'需要核对原单':'重新打开趣事簿'),p(text),
      btn('retry',order?'核对原单':'刷新本期',()=>order?load({action:'check',requestId:order.requestId}):read(),'primary'),
      btn('back','返回话题',back));
    page.replaceChildren(box);notice.textContent='';
  }
  function save(b){
    order={account,server,scene,requestId:b.requestId,period:b.period,action:b.action};
    try{win.sessionStorage.setItem(storeKey,JSON.stringify(order));}catch{}
  }
  function clear(){
    try{
      if(JSON.parse(win.sessionStorage.getItem(storeKey))?.requestId===order?.requestId)
        win.sessionStorage.removeItem(storeKey);
    }catch{}
    order=null;
  }
  function write(action,more={}){
    if(!here()||busy||order)return;
    let requestId;
    try{requestId=nonce().toLowerCase();}catch{}
    if(!orderId(requestId))return error('暂时无法生成回单，请重试。');
    const b=intent(action,{requestId,confirmed:true,...more});
    save(b);return load(b);
  }
  async function load(body=null){
    if(!here()||busy)return;
    busy=true;const n=++serial;
    const action=body?.action;
    page.replaceChildren(p('正在核对本机趣事簿…','ttWaiting'));notice.textContent='';
    try{
      const d=await request(path+(body?'/action':''),{...(body?{method:'POST',body}:{}),adoptProfile:false});
      if(!here()||n!==serial)return;
      if(!validPacket(d,owner,body,order))throw Error('回执与本次操作不符。');
      const previous=v;v=d.tales;
      if(!previous||previous.period!==v.period||v.entry){draft=empty();proof=null;}
      if(action==='preview'){
        proof={parts:d.preview.parts.slice(),stamp:d.preview.stamp};show('preview');return;
      }
      if(d.profile)win.BoxAPI.adopt(d.profile);
      if(!here()||n!==serial)return;
      if(order)clear();
      const receipt=d.receipt;
      let message='';
      if(action==='check')message=receipt?'已核对原单，这次操作只算一次。':'未查到原单，请核对本期状态。';
      else if(receipt)message=({enter:'已经匿名参加。',withdraw:'已撤回，可以重新选。',claim:'奖励已放入背包。'})[receipt.action];
      pick=-1;
      show(receipt?.action==='claim'&&v.claim?'receipt':selected(),message);
    }catch(e){
      if(!here()||n!==serial)return;
      busy=false;
      const known=e.status>=400&&e.status<500;
      if(order&&action!=='check'){
        if(known)clear();
        else return load({action:'check',requestId:order.requestId});
      }
      error(known?e.message:order?'暂时没有收到回单，请只核对本次结果。':'连接暂时中断，请重新查看。');
    }
  }
  function open(){
    if(!here())return;
    scope.textContent='本机趣事 · 只拼虚构故事';
    try{
      const pending=JSON.parse(win.sessionStorage.getItem(storeKey));
      if(saved(pending,account))order=pending;
    }catch{}
    return order?load({action:'check',requestId:order.requestId}):read();
  }
  function close(){
    closed=true;serial++;scope.textContent=original;draft=empty();proof=null;
  }
  return {open,close};
}
