import {tracks,finds} from './loot.mjs?v=video-791';
import {trade} from './shells.mjs?v=video-792';
import {ticket} from './exchange-state.mjs?v=video-792';

const $=id=>document.getElementById(id);
function say(k,v){if($(k).textContent!==v)$(k).textContent=v;}
function chip(tag,line){const el=document.createElement(tag);el.textContent=line;return el;}
const stock=n=>n>999?'999+':String(n);
function shellImage(k,id){
  const img=$(k),path='../../UI/item/'+id+'.svg';
  if(img.getAttribute('src')!==path)img.src=path;
}
const reasons={camp:'请先在巨石阵选好阵营。',quest:'复活任务尚未接取或已变化。',stock:'物品不足、数量改变或背包已满。',
  cancel:'换物牌已撤下。',left:'有人离开了海滩。',blocked:'双方已不能交换。',time:'换物牌到期了。'};
export function marketPanel({state,post,free,time}){
  const modal=$('shellDesk');
  let chosen=null,notice='',validUntil=0,signature='',alarm;
  let context='';
  const scope=e=>e?.current?e.current.swapId+e.current.stage:(e?.closed?.swapId||'')+(e?.last?.swapId||'');
  const note=(value,e=state().exchange)=>{notice=value;validUntil=time()+5300;context=scope(e);};
  const selection=(e,r)=>!r&&chosen&&e.offers.find(q=>q.swapId===chosen);
  function terms(s){
    const q=tracks[s.camp];
    return q?{give:q.material,want:q.need,before:s.stock[q.material],owned:s.stock[q.need]}:null;
  }
  function seconds(o){
    if(!o)return '';
    const n=Math.ceil((o.expires-time())/1000);
    return n<=0?'等候刷新':'还剩 '+n+' 秒';
  }
  function live(){
    clearTimeout(alarm);if(!modal.open)return;
    const {exchange:e}=state();if(!e)return;
    const q=e.current||selection(e,e.current);
    say('boardClock',q?seconds(q):e.offers.length?'共 '+e.offers.length+' 张':'');
    if(q&&q.expires<=time())$('agreeSwap').disabled=$('sealSwap').disabled=$('cancelSwap').disabled=true;
    alarm=setTimeout(live,400);
  }
  function present(){
    const {exchange:e,pending}=state();
    if(!e||!free()&&!trade(pending))return;
    if($('cargo').open)$('cargo').close();
    chosen=null;notice='';modal.showModal();draw();$('putAway').focus();
  }
  function wire(){
    $('swapBtn').onclick=$('swapWalk').onclick=present;
    $('putAway').onclick=()=>modal.close();
    modal.addEventListener('close',()=>{clearTimeout(alarm);chosen=null;});
    $('backCargo').onclick=()=>{
      if(!free()||state().exchange?.current)return;
      modal.close();$('cargoBtn').click();
    };
    $('skipOffer').onclick=()=>{chosen=null;notice='';draw();};
    $('traceSwap').onclick=()=>{const {pending}=state();if(trade(pending))post(pending);};
    for(const [k,action] of [['hangOffer','postSwap'],['agreeSwap','askSwap'],['sealSwap','sealSwap'],
      ['cancelSwap','cancelSwap'],['readTrade','readSwap']]){
      $(k).onclick=()=>{
        const {exchange:e,spoils:s}=state();
        if(!modal.open||!e||!free()||$(k).hidden||$(k).disabled)return;
        const r=e.current,other=selection(e,r);
        if(action==='readSwap'){
          if(e.last)post(ticket(s,action,e.last));
          return;
        }
        if(e.can!=='ready')return;
        if(action==='sealSwap'||action==='cancelSwap'){
          if(!r||r.expires<=time()||action==='sealSwap'&&(!r.hosting||!r.pair))return;
          post(ticket(s,action,r));return;
        }
        if(r)return;
        if(action==='askSwap'){
          if(!other||other.expires<=time())return;
          post(ticket(s,action,{...terms(s),swapId:other.swapId}));
        }else if(!other)post(ticket(s,action,terms(s)));
      };
    }
  }
  function list(rows){
    const key=JSON.stringify(rows);
    if(key===signature)return;
    signature=key;
    const area=$('tradeList');area.replaceChildren();
    for(const o of rows){
      const btn=document.createElement('button');
      btn.dataset.code=o.code;
      btn.append(chip('span','第 '+o.code+' 号'),chip('b',o.peer),
        chip('small',finds[o.give]+' 换 '+finds[o.want]+' ›'));
      btn.title=o.peer+'　查看交换条件';
      btn.onclick=()=>{
        const {exchange:e}=state();
        if(!modal.open||!free()||!e||e.current||!btn.isConnected||o.expires<=time()||
           !e.offers.some(q=>q.swapId===o.swapId))return;
        chosen=o.swapId;notice='';draw();$('skipOffer').focus();
      };
      area.append(btn);
    }
  }
  function draw(){
    const {exchange:e,spoils:s,busy,pending}=state(),retry=trade(pending);
    $('swapBtn').hidden=!e;
    if(!e){if(modal.open)modal.close();return;}
    const r=e.current,o=selection(e,r),ok=e.can==='ready',q=tracks[s.camp],full=!!r,
      one=!!o,deal=full&&r.stage==='asked',selectionExpired=!!chosen&&!o;
    $('swapBtn').disabled=!free()&&(!retry||busy);
    $('swapBtn').classList.toggle('live',full||retry);
    say('swapBtn',retry?'核对换物':deal&&r.hosting?'有人接牌':full?'我的换物牌':'海滩换物');
    $('swapWalk').disabled=!free();
    if(full){
      for(const k of ['turns','create','tide','return','tideWalk','towerWalk','fossilWalk'])$(k).disabled=true;
      for(const b of $('rooms').querySelectorAll('button'))b.disabled=true;
    }
    if(!modal.open)return;
    if(chosen&&!o){chosen=null;if(selectionExpired&&!full)note('刚才那张牌已撤下或被接走，双方没有扣物品。');}
    $('backCargo').disabled=!free()||full;
    textStation(s,q);
    const own=terms(s);
    const got=!!(own&&e.last&&!ok&&s.task!=='none'&&e.last.want===own.want&&own.owned);
    say('giveLabel',got?'我已交出':'我交出');say('getLabel',got?'我已得到':'我得到');
    $('terms').hidden=!q;
    if(q){
      const {give,want,before,owned}=own;
      shellImage('outShell',give);shellImage('inShell',want);
      say('outName',finds[give]+' × 1');say('inName',finds[want]+' × 1');
      say('outCount','背包 '+stock(before)+(ok?' → '+stock(before-1):''));
      say('inCount','背包 '+stock(owned)+(ok?' → '+stock(owned+1):''));
      $('outCount').title='背包 '+before;$('inCount').title='背包 '+owned;
    }
    say('swapKit',got?'已换到复活'+q.name+'用的'+finds[own.want]+'。':ok?'确认后只换这两件实物，不扣盒币。':e.can==='stock'&&q&&!own.before?'还没有'+finds[own.give]+'，可以先去赶海。':reasons[e.can]);
    const browse=!full&&!one&&e.offers.length>0;
    $('tradeList').hidden=!browse;$('handshake').hidden=browse;
    list(e.offers);for(const b of $('tradeList').querySelectorAll('button'))b.disabled=!free();
    say('boardTitle',r?'换物牌 '+r.code:o?'核对 '+o.code+' 号':got?'交换完成':'另一队的换物牌');
    const peer=q&&(q.name==='霸王龙'?'土著族':'恐龙族');
    if(!browse){
      let name='',hint='';
      if(deal){
        name=r.peer;
        hint=r.hosting?'对方已经同意。确认后就交换左边的物品。':'你已经同意，等挂牌的伙伴确认。成交前仍可取消。';
      }else if(r){
        name='等'+peer+'伙伴接牌';
        hint='尚未扣物品。有人接牌后，你还需要再确认一次。';
      }else if(o){
        name=o.peer;
        hint='对方拿出'+finds[o.give]+'，想要你的'+finds[o.want]+'。你先同意，对方再确认才会成交。';
      }else if(got){
        name='已换到'+finds[q.need];
        hint='点【材料与任务路线】，备齐'+finds[q.lamp]+'，再去巨石阵交付。';
      }else if(ok){
        name='还没有可接的牌';
        hint='挂出一张换物牌，让同站的'+peer+'伙伴看到你的交换条件。';
      }else{
        name=e.can==='camp'?'先选择阵营':e.can==='quest'?'先接任务':'先看看背包';
        hint=!q?'到巨石阵点中央圆盘。':e.can==='quest'?'到巨石阵点'+q.name+'化石，亲自接下复活任务。':
          '有'+finds[q.material]+'并且背包装得下'+finds[q.need]+'，就能交换。';
      }
      say('tradePeer',name);say('tradeHint',hint);
    }
    for(const [k,visible] of [['hangOffer',ok&&!full&&!one],['skipOffer',one],['agreeSwap',one],
         ['cancelSwap',full],['sealSwap',deal&&r.hosting],['traceSwap',retry]]){
      $(k).hidden=!visible||retry&&k!=='traceSwap';
      $(k).disabled=k==='traceSwap'?busy:!free();
    }
    say('cancelSwap',deal?r.hosting?'婉拒':'取消交换':'撤下我的牌');
    const last=e.last,why=e.closed;
    say('tradeNotice',retry?'换物回信中断，只查原单不会再次交换。':
      busy?'正在核对双方的换物条件…':notice&&time()<validUntil&&context===scope(e)?notice:
      full?'未成交前不会扣除物品。要离开换物，请主动撤下这张牌。':
      why?'已撤下 '+why.code+' 号。'+reasons[why.reason]+' 没有扣物品。':
      one?'同意前先核对对方名字和换物牌号。':'同一张牌只供一人接下。所有操作都要本人确定。');
    $('readTrade').hidden=!last;$('readTrade').disabled=!free();
    say('tradeBill',last?'最近成交　'+last.station+' 站 · '+last.code+' 号　'+
      finds[last.give]+' '+last.before+' → '+last.after+'　'+finds[last.want]+' '+last.owned+' → '+last.received:
      '还没有成交记录。挂牌、预览和取消都不改变背包。');
    live();
  }
  function textStation(s,q){
    say('swapStation',s.station+' 站 · 恐龙岛海滩');
    say('swapTask',q?'我的复活任务 · '+q.name:'我的复活任务');
  }
  function result(d){
    const o=d.receipt;
    const reply=line=>note(line,d.exchange);
    chosen=null;
    const b=o.settlement;
    if(b)reply((d.replayed?'已核对':'已成交')+' '+b.code+' 号，交出'+finds[b.give]+' 1 件，收到'+finds[b.want]+' 1 件。');
    else if(d.replayed)reply('已查到原单。以当前换物牌和成交记录为准。');
    else reply({postSwap:'挂牌成功，等待对方接牌。',askSwap:'已同意，等待对方确认。',cancelSwap:'已取消，物品仍在各自背包中。'}[o.action]);
  }
  return {wire,draw,result,error:note,close:()=>clearTimeout(alarm)};
}
