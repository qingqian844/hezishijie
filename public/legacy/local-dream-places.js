/* 梦乡惊现怪兽。五地来自攻略，落点与每束五个是本机安排。 */
(function(root){
 'use strict';
 if(root.BoxDreamPlaces)return;
 const doc=root.document,page='canvas/dream-monster/index.html?v=video-695';
 const spots=new Map([
  ['2',[[401,346],[771,292]]],['5',[[267,374],[708,165]]],
  ['7',[[350,246],[601,419]]],['6',[[281,231],[680,379]]],
  ['4',[[271,212],[600,403]]],['10',[[348,324]]]
 ]);
 const style=doc.createElement('style');
 style.textContent=`
 #mapContainer>.dream-place{position:absolute;z-index:184;appearance:none;cursor:pointer;
  background:transparent;border:0;padding:0;border-radius:40%;margin:0;touch-action:manipulation;
  color:#652213;display:flex;align-items:flex-end;justify-content:center;box-sizing:border-box}
 #mapContainer>.dream-place:before{content:"";position:absolute;inset:0 0 17px;pointer-events:none;
  filter:drop-shadow(0 0 3px #fffca6) drop-shadow(0 3px 2px #7a281b85);
  background:center/contain no-repeat url('/legacy/canvas/yinwei/assets/kunta-equipment-v1/festival-cracker.svg')}
 #mapContainer>#dreamMonster:before{background-image:url('/legacy/world-atlas/assets/characters/qidada.png')}
 #mapContainer>.dream-place>span{position:relative;box-sizing:border-box;border:2px solid #843312;
  border-radius:14px;padding:0 4px;font:900 14px/18px "PingFang SC","Microsoft YaHei",sans-serif;
  color:#662715;background:linear-gradient(#fff6bb,#ffc341);white-space:nowrap;box-shadow:0 2px 3px #57240766}
 #mapContainer>.dream-place:is(:hover,:focus-visible){filter:brightness(1.12) drop-shadow(0 0 4px #ffe265)}
 #mapContainer>.dream-place:focus-visible{outline:3px solid #ffef86;box-shadow:0 0 0 5px #383157}
 @media(prefers-reduced-motion:no-preference){
  #mapContainer>.dream-place:before{animation:dream-bob 1.7s ease-in-out infinite alternate}
  @keyframes dream-bob{to{transform:translateY(-3px)}}
 }`;
 doc.head.appendChild(style);
 let marker=null,shown=null;
 function active(){
  const p=root.BoxAPI?.getProfile?.(),n=root.BoxOnline,r=n?.room,s=root.BoxScenes?.current,d=p?.dreamMonster;
  if(doc.hidden||!p?.account||!n?.ready||!r||r.server!==p.server||p.scene!==s||r.scene!==s||
     root.BoxGame?.scene!==s||r.owner||r.teamId!=null||p.visitOwner||p.visitTeamId!=null||!spots.has(s)||!d)return;
  if(s==='10'){
   const helmet=id=>['space','10007'].includes(String(id));
   if(d.step!==5||d.count!==50||!helmet(p.outfit?.hat)||!p.inventory?.caps?.some(row=>helmet(row?.[0])))return;
  }else if(d.step!==3||!Number.isInteger(d.count)||d.count<0||d.count>=50||d.count%5)return;
  return {key:JSON.stringify([p.account,p.server,s,n.sceneEpoch,d.step,d.count]),s,count:d.count};
 }
 // Find a pair together so that both turns fit and a double tap never hits the next bundle.
 function locate(host,{s,count}){
  const frame=host.getBoundingClientRect(),sx=frame.width/(host.offsetWidth||1024)||1,sy=frame.height/(host.offsetHeight||630)||1;
  const taken=[];
  for(const e of host.querySelectorAll('[data-scene-hotspot],.scene-hotspot,.scene-extra,.npcSceneName')){
   if(e.hidden||e.id?.startsWith('wall-'))continue;
   const r=e.getBoundingClientRect();
   if(r.width&&r.height&&r.width<=540*sx&&r.height<=500*sy)
    taken.push([(r.left-frame.left)/sx,(r.top-frame.top)/sy,(r.right-frame.left)/sx,(r.bottom-frame.top)/sy+(e.dataset?.sceneHotspot?14:0)]);
  }
  const touch=root.matchMedia?.('(pointer: coarse)')?.matches;
  for(const size of touch?[86,76,64]:[70,64]){
   const pair=[];
   for(const [x,y] of spots.get(s)){
    let best=Infinity,at;
    for(let l=20;l+size<=1004;l+=8)for(let t=104;t+size<=516;t+=8){
     const score=(x-l)**2+(y-t)**2;
     if(score>=best||pair.some(([a,b])=>Math.max(Math.abs(l-a),Math.abs(t-b))<size+24))continue;
     if(taken.some(([a,b,c,d])=>l+size+4>a&&t+size+4>b&&l<c+4&&t<d+4))continue;
     best=score;at=[l,t];
    }
    if(!at)break;
    pair.push(at);
   }
   if(pair.length===spots.get(s).length){
    const [l,t]=pair[(count/5)%2];return {left:l+'px',top:t+'px',width:size+'px',height:size+'px'};
   }
  }
 }
 function clear(){marker?.remove();shown=marker=null;}
 function mount(){
  const a=active();
  if(!a){clear();return;}
  if(shown===a.key&&marker?.isConnected)return;
  clear();
  const host=doc.getElementById('mapContainer'),pos=host&&locate(host,a);
  if(!pos)return;
  const finish=a.s==='10',el=doc.createElement('button'),label=doc.createElement('span');
  el.type='button';el.id=finish?'dreamMonster':'dreamBundle';el.className='scene-hotspot dream-place';
  if(!finish)el.dataset.spot=String((a.count/5)%2);
  el.title=finish?'梦乡惊现怪兽 · 和七大大一起赶走怪兽':'查看一束鞭炮（5 个）· 已找到 '+a.count+' / 50 个';
  el.setAttribute('aria-label',el.title);label.textContent=finish?'七大大':'鞭炮 ×5';el.append(label);
  Object.assign(el.style,pos);
  el.addEventListener('click',event=>{
   event.stopPropagation();
   if(marker!==el||!el.isConnected||active()?.key!==a.key||root.BoxTravel?.active||
      root.BoxScenes.loading||doc.querySelector('#game2 iframe'))return;
   // The notebook reads the current ticket and requires a separate confirmation.
   root.BoxGame.stop();root.BoxGame.openFrame(page+(finish?'':'#pickup'),'梦乡惊现怪兽');
  });
  host.append(el);marker=el;shown=a.key;
 }
 for(const ev of ['box:logout','box:scenechanged','pagehide'])root.addEventListener(ev,clear);
 for(const ev of ['box:profile','box:room-ready','box:online-count','pageshow'])root.addEventListener(ev,mount);
 doc.addEventListener('visibilitychange',mount);
 root.BoxDreamPlaces={mount};
})(window);
