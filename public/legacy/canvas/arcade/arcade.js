import {FRUIT,names,layout,validRound,STEPS,clawX,grab} from './board.mjs?v=video-147';

const reduced=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let manual=reduced,live=null;
window.addEventListener('keydown',e=>{
  if(!live?.connected()||e.altKey||e.metaKey||e.ctrlKey||e.isComposing)return;
  if(e.key===' '&&e.repeat){e.preventDefault();return;}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
    e.preventDefault();live.nudge(e.key==='ArrowLeft'?-1:1);
  }else if(e.key===' '&&(!e.target||e.target.tagName!=='BUTTON')){
    e.preventDefault();live.drop();
  }
});

function check({profile,arcade:a,receipt:r,replayed},body,same){
  if(!same(a)||a.scene!=='gamehall'||!validRound(a.round)||!Array.isArray(a.collected)||
    new Set(a.collected).size!==a.collected.length||a.collected.some(id=>!FRUIT.includes(id)))return false;
  for(const id of FRUIT){
    const n=profile.inventory.items.reduce((total,row)=>{
      if(!Array.isArray(row)||String(row[1])!==id)return total;
      const qty=row[3]===undefined?1:row[3];
      return total+(Number.isSafeInteger(qty)&&qty>0&&qty<=1000000?qty:0);
    },0);
    if(a.counts?.[id]!==n)return false;
  }
  if(!body)return true;
  return r.server===a.server&&body.round===r.round&&r.round!==a.round&&r.aim===body.aim&&
    r.caught===grab(r.round,r.aim)&&typeof r.changed==='boolean'&&
    (!r.changed||!!r.caught&&(replayed===true||a.counts[r.caught]>0));
}

function draw({source,body,el,button,list,nav,note,send,go}){
  const {arcade:{round,counts,collected},receipt}=source;
  const art=(id,size)=>{
    const image=el('img',null,size);image.alt=names[id];image.src='../../UI/item/'+id+'.svg';
    image.draggable=false;return image;
  };
  const machine=el('div',null,'glass'),shelf=el('div',null,'track');
  const targets=layout(round);
  for(const item of targets){
    const toy=item.toy=art(item.id,'plush');
    toy.style.left=item.x-50+'px';shelf.append(toy);
  }
  const hook=el('div',null,'hook'),head=el('div',null,'hoist');
  hook.setAttribute('aria-hidden','true');
  head.append(el('i',null,'arm left'),el('i',null,'arm right'));
  hook.append(el('div',null,'sight'),head);shelf.append(hook);machine.append(shelf);
  const box=el('aside',null,'prizes');
  box.append(el('h2','今日收集  '+collected.length+' / 4'));
  for(const id of FRUIT){
    const won=collected.includes(id),row=el('div',null,won?'won':'');
    row.append(art(id),el('span',names[id]),el('b','×'+counts[id]),el('strong',won?'✓':'○'));
    row.setAttribute('aria-label',names[id]+'，背包 '+counts[id]+' 个，今天'+(won?'已领':'还没领'));
    box.append(row);
  }
  box.append(el('small',collected.length===FRUIT.length?'已集齐，接下来可练习':'数量为背包库存'));
  list.append(machine,box);
  let aim=STEPS/2,dir=1,last=0,busy=false;
  const connected=()=>!busy&&machine.isConnected;
  function position(){
    hook.style.left=clawX(aim)+'px';
    if(manual){
      const x=clawX(aim),nearest=targets.reduce((a,b)=>Math.abs(a.x-x)<Math.abs(b.x-x)?a:b);
      const delta=nearest.x-x;
      note(grab(round,aim)?'已对准'+names[nearest.id]+'，可以下爪！':
        names[nearest.id]+'在'+(delta<0?'左':'右')+'边，再移 '+Math.abs(delta)/4+' 格可到中心。');
    }
  }
  let frame;
  function schedule(){
    if(!manual&&!frame)frame=window.requestAnimationFrame(tick);
  }
  function tick(time){
    frame=null;
    if(!connected()||manual)return;
    if(!last)last=time;
    const steps=Math.min(3,Math.floor((time-last)/26));
    if(steps>0){
      last=time-last<100?last+steps*26:time;
      for(let n=0;n<steps;n++){
        if(aim===0)dir=1;if(aim===STEPS)dir=-1;
        aim+=dir;
      }
      position();
    }
    schedule();
  }
  function nudge(n){
    if(!connected())return;
    manual=true;mode.textContent='自动移动';aim=Math.min(STEPS,Math.max(0,aim+n));position();down.focus();
  }
  function drop(){
    if(!connected())return;
    busy=true;live=null;
    for(const b of [mode,down,left,right])b.disabled=true;
    const caught=grab(round,aim),x=clawX(aim);
    hook.className='hook falling';
    const prize=targets.find(item=>item.id===caught);
    if(prize){
      prize.toy.style.setProperty('--shift',x-prize.x+'px');
      prize.toy.className='plush lift';
    }
    note('抓手下降中…');
    window.setTimeout(()=>{
      if(machine.isConnected)send({action:'grab',round,aim});
    },reduced?50:1390);
  }
  const tip='看准时机点下爪或按空格。按 ← → 可手动瞄准。';
  const mode=button(nav,manual?'自动移动':'手动瞄准',()=>{
    manual=!manual;mode.textContent=manual?'自动移动':'手动瞄准';
    if(manual)position();else{last=0;note(tip);schedule();}
    down.focus();
  },'quiet');
  const left=button(nav,'◀',()=>nudge(-1),'shift'),down=button(nav,'下爪',drop,'drop'),
    right=button(nav,'▶',()=>nudge(1),'shift');
  left.setAttribute('aria-label','左移一格');right.setAttribute('aria-label','右移一格');
  if(source.arcade.followRabbit===true)button(nav,'追上兔子怪怪',()=>go('book','bean',true),'accept');
  button(nav,'返回大棚',()=>go(),'quiet');
  machine.onclick=drop;
  live={connected,nudge,drop};
  position();
  if(body){
    const {caught,changed}=receipt;
    note(!caught?'差一点点！看准虚线，再来一次吧。':changed?names[caught]+' × 1 已放进公民背包！':
      '抓到了'+names[caught]+'，今天已领过这款，本次为练习。');
  }else if(!manual)note(tip);
  down.focus();schedule();
}
window.BoxCounter({path:'/api/arcade',verify:check,changes:data=>data.receipt.changed,draw});
