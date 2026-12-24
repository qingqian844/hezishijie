(function(root){
 'use strict';
 const dayAt=t=>Math.floor((t+28800000)/86400000);
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const hex=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
 const magic=new Map([['libao','礼炮'],['bubblegum','泡泡糖'],['sparkler','烟花棒'],['scepter','魔法权杖'],['partyBomb','炸弹']]);
 const stock=(p,id)=>p.inventory.items.reduce((sum,row)=>row[1]===id?sum+(row[3]??1):sum,0);
 let playing=false,help=false,displayed,focusNext=false;
 function opening(r,t){
  if(!r||r.action!=='open'||!r.id||typeof r.requestId!=='string'||!r.requestId||r.scene!=='3'||
    !count(r.server)||!r.server||!hex(r.ticket)||!count(r.time)||r.time>t||r.day!==dayAt(r.time)||
    r.confirmed!==true||!count(r.quantity)||!r.quantity||r.quantity>10||!count(r.sealed)||
    !count(r.before)||!count(r.coins)||r.coins%10!==0||r.after!==r.before+r.coins||
    !Array.isArray(r.gifts)||r.gifts.length>magic.size)return false;
  let n=r.coins/10;
  const seen=new Set();
  for(const g of r.gifts){
   if(!g||!magic.has(g.id)||g.name!==magic.get(g.id)||seen.has(g.id)||!count(g.quantity)||
       g.quantity<1||!count(g.before)||g.after!==g.before+g.quantity||g.after>1000000)return false;
   seen.add(g.id);n+=g.quantity;
  }
  return n===r.quantity;
 }
 function verify({profile:p,packets:d,receipt:r,replayed},body,same){
  if(!d||!same(d)||d.scene!=='3'||p.visitOwner||p.visitTeamId!=null||!count(p.coins)||
    !count(d.time)||dayAt(d.time)!==d.day||!hex(d.ticket)||!count(d.caught)||d.caught>100||
    d.round!==Math.min(10,1+Math.floor(d.caught/10))||!Array.isArray(d.slots)||d.slots.length!==d.caught%10||
    !d.slots.every(n=>count(n)&&n<10)||new Set(d.slots).size!==d.slots.length||
    !count(d.sealed)||d.previous!==null&&!opening(d.previous,d.time))return false;
  if(!body)return !r;
  const prev=displayed;
  if(!r||!prev||typeof replayed!=='boolean'||body.ticket!==prev.ticket||d.ticket===prev.ticket||
    !Object.keys(body).every(k=>r[k]===body[k])||!r.id||!count(r.time)||r.time>d.time||dayAt(r.time)!==body.day)return false;
  if(r.action==='catch'){
   if(r.round!==prev.round||r.caught!==prev.caught+1||r.sealed!==prev.sealed+1||prev.slots.includes(r.slot))return false;
   if(d.day===r.day&&(d.caught<r.caught||d.round===r.round&&d.slots.length&&!d.slots.includes(r.slot)))return false;
   return replayed||d.day===r.day&&d.caught===r.caught&&d.sealed===r.sealed&&
     (!d.slots.length||d.slots.at(-1)===r.slot&&prev.slots.every((n,i)=>d.slots[i]===n));
  }
  if(!opening(r,d.time)||r.sealed!==prev.sealed-r.quantity)return false;
  if(!d.previous||d.previous.time<r.time)return false;
  if(d.previous.id===r.id&&JSON.stringify(d.previous)!==JSON.stringify(r))return false;
  return replayed||d.caught===prev.caught&&d.sealed===r.sealed&&d.previous.id===r.id&&
    p.coins===r.after&&r.gifts.every(g=>stock(p,g.id)===g.after);
 }
 function summary(r){
  const prizes=r.gifts.map(g=>g.name+' ×'+g.quantity);
  if(r.coins)prizes.unshift(r.coins+' 盒币');
  return prizes.join('、');
 }

 function field({el,list,note,send},d,chest,base){
  let active=null,first=null;
  const hints='按住红包，拖到左边箱子内再松手。键盘可按空格拿起、左方向键移入、回车放下。';
  function point(e){
   const r=list.getBoundingClientRect();
   return {x:Math.round((e.clientX-r.left)*864/r.width),y:Math.round((e.clientY-r.top)*296/r.height)};
  }
  function shift(to){
   const {node,from}=active;
   active.to=to;
   active.inside=to.x>=10&&to.x<=214&&to.y>=57&&to.y<=259;
   chest.classList.toggle('hot',active.inside);
   node.style.setProperty('--dx',(to.x-from.x)+'px');
   node.style.setProperty('--dy',(to.y-from.y)+'px');
  }
  function finish(commit){
   const {node,inside,from,to,slot,pointer}=active;
   active=null;chest.classList.remove('aim','hot');node.classList.remove('lift');
   node.style.removeProperty('--dx');node.style.removeProperty('--dy');
   if(pointer!==null&&node.hasPointerCapture(pointer))node.releasePointerCapture(pointer);
   if(commit&&inside&&node.isConnected){
    focusNext=pointer===null;
    send({...base,action:'catch',slot,fromX:from.x,fromY:from.y,toX:to.x,toY:to.y});
   }else note('红包还在原处，没有扣次数。'+(commit?'请拖到箱子内再松手。':''));
  }
  function lift(node,slot,from,pointer){
   active={node,slot,from,pointer};
   node.classList.add('lift');chest.classList.add('aim');
   shift(from);note(pointer===null?'已拿起红包。按 ← 移到箱子，再按回车放下。':'把红包拖进发光的箱子。');
  }
  for(let slot=0;slot<10;slot++){
   const taken=d.slots.includes(slot),x=300+(slot%5)*120,y=slot<5?76:220;
   const node=el(taken?'div':'button',taken?'✦':null,taken?'empty':'parcel');
   node.style.setProperty('--x',x+'px');node.style.setProperty('--y',y+'px');
   list.append(node);
   if(taken){node.setAttribute('aria-hidden','true');continue;}
   first??=node;
   node.setAttribute('aria-label','红包 '+(slot+1));
   node.title='按住拖到左边的箱子';node.type='button';
   node.style.setProperty('--delay',(-slot*.37)+'s');node.append(el('i'));
   node.onpointerdown=e=>{
    if(active||!e.isPrimary||e.button!==0||!node.isConnected)return;
    e.preventDefault();node.setPointerCapture(e.pointerId);
    lift(node,slot,point(e),e.pointerId);
   };
   const mine=e=>active?.node===node&&active.pointer===e.pointerId;
   node.onpointermove=e=>{if(mine(e))shift(point(e));};
   node.onpointerup=e=>{if(mine(e)){shift(point(e));finish(true);}};
   node.onpointercancel=node.onlostpointercapture=e=>{if(mine(e))finish(false);};
   node.oncontextmenu=e=>e.preventDefault();
   node.onblur=()=>{if(active?.node===node&&active.pointer===null)finish(false);};
   node.onkeydown=e=>{
    if(!node.isConnected||e.repeat||![' ','Enter','ArrowLeft','Escape'].includes(e.key))return;
    if(!active&&(e.key==='Escape'||e.key==='ArrowLeft'))return;
    e.preventDefault();e.stopPropagation();
    if(!active)lift(node,slot,{x,y},null);
    else if(node===active.node&&active.pointer===null){
     if(e.key==='ArrowLeft'){shift({x:112,y:155});note('已移到箱子里，按回车放下。');}
     else finish(e.key!=='Escape');
    }
   };
  }
  if(focusNext)first?.focus();
  focusNext=false;
  note(hints);
 }

 function draw(ctx){
  const {$,source,el,list,nav,button,note,check,go,refresh,redisplay,body}=ctx;
  const {profile:p,packets:d,receipt:r,replayed}=source;
  const full=d.caught===100,step=d.slots.length,finished=d.caught>0&&!step;
  const base={scene:d.scene,server:d.server,day:d.day,ticket:d.ticket};
  if(full||displayed&&displayed.day!==d.day||body?.action==='catch'&&finished)playing=false;
  displayed=d;
  $('counts').textContent='今天抓到　'+d.caught+' / 100';
  $('stock').textContent='箱内待拆　'+d.sealed+' 个';
  const chest=el('div',null,'chest'),opened=body?.action==='open'&&r;
  chest.append(el('span',playing&&!help?'拖到这里':'我的宝箱'));
  list.append(el('div',full?'今天抓满啦':finished&&!playing?'完成 '+d.caught/10+' 轮':'第 '+d.round+' 轮　'+step+'/10','round'),chest);
  const start=()=>{help=false;playing=true;redisplay();};
  if(playing&&!help){
   field(ctx,d,chest,base);
  }else{
   const card=el('div',null,'info');
   list.append(card);
   if(help){
    card.append(el('strong','抓红包小窍门'),el('p','按住一个红包，拖进左边的箱子。松开手才算抓到。每天可玩 10 轮，每轮 10 个。\n本机每轮送 6 份 10 盒币、3 件普通魔法道具和 1 件盒晶魔法道具，每件可用一次。'));
    button(card,'知道了',()=>{help=false;redisplay();},'accept');
   }else{
    if(opened){
     const rewards=el('div',null,'rewards');
     card.append(el('strong',replayed?'已核对原收据':'拆开了 '+r.quantity+' 个红包！'),rewards);
     function reward(id,label){
      const tile=el('div',null,'prize '+id);
      tile.append(el('i'),el('span',label));rewards.append(tile);
     }
     if(r.coins)reward('coins',r.coins+' 盒币');
     for(const g of r.gifts)reward(g.id,g.name+' ×'+g.quantity);
    }else card.append(el('strong',full?'今天的 100 个全抓到啦！':step?'还差 '+(10-step)+' 个就抓满这一轮啦！':
     finished?'第 '+d.caught/10+' 轮已完成！':'把好运装进宝箱！'),
     el('p',full?'今天没拆的红包会留在箱子里。明天还能再来！':
       '按住红包，拖到左边的箱子里再松手。\n每天 10 轮，每轮 10 个。中途离开也能继续。'));
    if(!full)button(card,step?'继续抓红包':finished?'再来一轮':'开始抓红包',start,'accept');
    else if(!d.sealed)button(card,'回到巴拉布城西',()=>go(),'accept');
   }
  }
  const open=n=>()=>check('拆开 '+n+' 个感恩红包？\n盒币和魔法道具会直接放进自己的背包。',
   {...base,action:'open',quantity:n,confirmed:true},'不花盒币或盒晶。取消后，红包保留在箱子里。');
  if(d.sealed>0)button(nav,'拆 1 个',open(1),'open');
  if(d.sealed>1){
   const n=Math.min(10,d.sealed);
   button(nav,'拆 '+n+' 个',open(n),'open');
  }
  if(!help)button(nav,'玩法与奖励',()=>{help=true;redisplay();});
  button(nav,'刷新箱子',refresh,'quiet');
  button(nav,'返回城西',()=>go(),'quiet');
  if(help)note('普通魔法道具包括泡泡糖、烟花棒和礼炮。盒晶魔法道具有魔法权杖和炸弹。\n拆封后在底栏的魔法盒中使用，每样一份。');
  else if(body&&r?.action==='open')note((replayed?'已核对原收据':'拆开 '+r.quantity+' 个红包')+'　'+summary(r)+'\n现有 '+p.coins+' 盒币。魔法道具可以在下方的魔法盒使用。');
  else if(body&&r?.action==='catch')note((replayed?'已核对原收据，':'')+'箱子里有 '+d.sealed+' 个红包。'+
    (finished?'现在可以拆开看看啦！':'再抓 '+(10-step)+' 个就完成这一轮。'));
  else if(!playing)note(d.previous?'上次拆得　'+summary(d.previous)+'\n现在有 '+p.coins+' 盒币，魔法道具请到魔法盒查看。':
    '抓到红包后，点「拆 1 个」或一次拆多个。最多可以一起拆 10 个。\n宝箱里有盒币、魔法道具，还有机会得到盒晶魔法道具。');
 }
 root.BoxCounter({path:'/api/gratitude-packets',draw,verify,changes:(_,body)=>body.action==='open',
  watch:p=>[p.coins,p.inventory?.items]});
})(window);
