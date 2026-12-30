import {tracks,finds,prizeAction} from './loot.mjs?v=video-791';
import {claimParcel} from './spoils-state.mjs?v=video-791';

const $=id=>document.getElementById(id);
const text=(id,line)=>{if($(id).textContent!==line)$(id).textContent=line;};
const stock=n=>n>999?'999+':String(n);
const art=(key,id)=>{
  const path='../../UI/item/'+id+'.svg';
  if($(key).getAttribute('src')!==path)$(key).src=path;
};
export function boardingNote(s){
  if(!s?.camp)return '先去巨石阵点中央圆盘选阵营，查看复活任务。';
  const q=tracks[s.camp],today=s.task==='today',kind=today?'material':'token';
  return (today?'已接复活'+q.name+'任务':s.task==='past'?'旧任务仍能交付，今天要重新接任务才得材料':'今天还没接'+q.name+'任务')+'。'+
    (s[kind]?'今日'+finds[q[kind]]+'已有一份，点战利品袋核对。':'轮流战胜出可得'+finds[q[kind]]+'。');
}
export function lootReport(s,r){
  const m=s.match;
  if(r.reason==='resign')return '认输判对手获胜。双方没有战利品，投掷物都保留。';
  if(!m)return r.reason==='empty'?'仅参加本机轮流战并胜出的一方可获战利品。':'本场中止，没有战利品。';
  const item=finds[tracks[s.camp][m.kind]];
  return !m.issued?'本场胜出。当天已有一份'+item+'，不重复发放。':
    m.claimed?'本场的'+item+'已放入背包，可在战利品袋查看领取记录。':
      '赢得'+item+' × 1！点「战利品袋」确认入包。离开战报也能补领。';
}
export function cargoDesk({state,free,post,pending,host}){
  let review='',claimed=null,message='';
  const ready=()=>free()&&!state().duel.room&&!state().duel.oldBoat;
  const cargo=$('cargo');
  function select(){
    const q=state().spoils.offer;
    review=q?.roomId||'';claimed=null;message='';
    draw();
  }
  function route(key){
    if(!ready()||!cargo.open)return;
    cargo.close();
    if(key==='stonehenge'){
      if(host.BoxGame?.travelTo?.('stonehenge')!==false)host.postMessage({type:'box-world-close-game'},location.origin);
    }else host.BoxGame?.openIsland(key,key==='tide'?'海滩赶海':'神秘的灯塔');
  }
  function bind(){
    $('cargoBtn').onclick=()=>{
      if(!state().spoils||(!free()&&!prizeAction(pending())))return;
      select();cargo.showModal();$('cargoClose').focus();
    };
    $('cargoClose').onclick=()=>cargo.close();
    $('nextLoot').onclick=select;
    $('collect').onclick=()=>{
      const s=state().spoils;
      if(!cargo.open||!free()||!s.offer||review!==s.offer.roomId||claimed)return;
      message='';post(claimParcel(s));
    };
    $('checkLoot').onclick=()=>{if(prizeAction(pending()))post(pending());};
    $('towerWalk').onclick=()=>route('light');
    $('tideWalk').onclick=()=>route('tide');
    $('fossilWalk').onclick=()=>route('stonehenge');
  }
  function draw(){
    const {spoils:s,duel:d,busy}=state();
    const r=d?.room,active=!!r&&!['board','result'].includes(r.phase),retry=prizeAction(pending());
    $('cargoBtn').hidden=!s||active;
    if(!s)return;
    $('cargoBtn').disabled=!free()&&(!retry||busy);
    $('cargoBtn').classList.toggle('full',!!s.pending);
    text('cargoBtn',s.pending?'战利品袋 '+(s.pending>99?'99+':s.pending):'战利品袋');
    if(active&&cargo.open)cargo.close();
    const q=tracks[s.camp],o=s.offer,today=s.task==='today',latest=claimed||s.latest;
    const matching=o&&o.roomId===review&&!claimed,show=matching?o:latest;
    const kind=today?'material':'token',id=show?.item||q?.[kind]||'12096';
    text('cargoDay',s.day+' · '+s.station+' 站');
    text('findTitle',retry?'等候核对':matching?'待领取 · 共 '+s.pending+' 份':show?'已领取':'下场预告');
    art('lootArt',id);text('findName',show?finds[id]+' × 1':q?(s[kind]?'已得':'可得')+finds[id]:'轮流场胜利');
    text('findFrom',show?show.port+' 站 · 房号 '+show.code:q?(today?'任务材料':'普通战利品'):'先选阵营');
    text('findStock',matching?'现有 '+s.stock[id]+' 件，领取后 '+(s.stock[id]+1)+' 件':
      show?'入包时 '+show.before+' → '+show.after+'，现有 '+s.stock[id]+' 件':q?'背包现有 '+s.stock[id]+' 件':'两队各自上筏');
    $('collect').hidden=!matching||retry;
    $('collect').disabled=!free()||d.oldBoat||!!r&&r.phase!=='result'||s.stock[id]>=1000000;
    $('checkLoot').hidden=!retry;$('checkLoot').disabled=busy;
    $('nextLoot').hidden=!!matching||!o||retry;$('nextLoot').disabled=!free();
    text('lootNote',retry?'回信中断。只查这笔领取，不会再发放。':message||(
      matching?(busy?'正在核对这份战利品…':s.stock[id]>=1000000?'这件物品已满，整理后可回来领。':d.oldBoat||r?.phase==='board'?'先离开当前席位才能领取。':'收好不领取。离开战报仍可补领。'):
      show?'同一笔胜场只领一次。':q?(s[kind]?'今天该类已经有一份。':'耗尽对手耐久，胜后回来领取。'):'四人、两队，每人带一只螃蟹。'));
    text('questName',q?'巨石阵 · 复活'+q.name:'先到巨石阵选择阵营');
    text('questStatus',today?'今天已接任务':s.task==='past'?'旧任务仍可交付':q?'尚未接取':'点中央圆盘');
    text('questTip',!q?'恐龙族接霸王龙任务，土著族接猛犸象任务。':
      today?'各备一件下方的材料，到巨石阵点化石交付。':
      s.task==='past'?'想在轮流战得材料，请先放下旧任务，再重新接取。':
      '开战前点化石接任务，今天赢了才有'+finds[q.material]+'。');
    $('ingredients').hidden=!q;
    if(q){
      for(const k of ['need','relic']){
        const item=k==='need'?q.need:q.lamp,n=s.stock[item];
        art(k+'Art',item);text(k+'Stock',finds[item]+' × '+stock(n));
        $(k+'Stock').parentElement.classList.toggle('enough',!!n);
        $(k+'Stock').title=finds[item]+' × '+n;
      }
    }
    $('detours').hidden=!!r||d.oldBoat;
    for(const k of ['towerWalk','tideWalk','fossilWalk'])$(k).disabled=!ready();
    $('firstLand').hidden=!$('detours').hidden;
    text('firstLand',r?.phase==='result'?'先按「再约一场」退出战报，再从战利品袋出发。':'先离开当前木筏，再去找材料或接任务。');
    const h=s.latest;
    text('lastReceipt',h?'最近一笔　'+h.day+' 胜于 '+h.port+' 站 · '+h.station+' 站领到'+finds[h.item]+' × 1　背包 '+h.before+' → '+h.after:
      '今日胜场　任务材料 '+(s.material?'✓':'○')+'　普通战利品 '+(s.token?'✓':'○')+'　·　尚无领取记录');
  }
  function result(response){
    claimed=response.receipt;
    message=response.replayed?'已查到领取原单，没有重复入包。':'已放入背包。';
  }
  return {bind,draw,result,error:line=>message=line};
}
