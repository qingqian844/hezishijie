/* 雪地挖宝：五秒记位置，挖齐、踩雷或限时结束。奖励只认同一局的服务器回执。 */
(function(root){
  'use strict';
  const $=id=>document.getElementById(id),gameId='digTreasure',host=root.parent;
  const labels=['樱桃','甜甜圈','榛子','猕猴桃','地雷','空地'],counters=['cherry','donut','hazel','kiwi'];
  const sound=new Audio('./1.mp3'),coin=root.heziCoin;
  const write=(id,text)=>{$(id).textContent=String(text);};
  const account=()=>root.BoxAPI.getProfile();
  const same=p=>!!actor&&p?.account===actor.account&&p.server===actor.server&&p.scene==='snowMount';
  let actor=null,round=null,phase='cover',inactive=false,bestRequest=0;
  const live=()=>!inactive&&same(account())&&(host===root||same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current==='snowMount');
  const current=r=>r===round&&live();
  const label=(cell,word)=>cell.node.setAttribute('aria-label',cell.position+word);
  function close(){
    inactive=true;
    if(round)stop(round);
  }
  root.addEventListener('pagehide',close);
  $('leave').onclick=()=>{
    if(!['done','retry'].includes(phase)||inactive)return;
    close();
    if(host!==root)host.postMessage({type:'box-world-close-game'},location.origin);
    else location.reload();
  };
  $('ranking').onclick=()=>{
    if(phase!=='done'||!live())return;
    if(root.BoxScoreboard&&$('gameRanks').showModal)root.BoxScoreboard.show($('gameRanks'),gameId);
    else coin.notice('暂时打不开风云榜，请回到游戏场景后再查看。');
  };
  // The cover is not a played round. Do not spend a mission start or reuse
  // a machine-wide best when another player logs in on this device.
  async function high(){
    const epoch=++bestRequest;
    try{
      const data=await root.BoxAPI.request('/api/scoreboard',{adoptProfile:false});
      if(!live()||epoch!==bestRequest||!same(data))return;
      const game=data.games.find(g=>g.id===gameId);
      const score=game?.best===null?0:game?.best?.score;
      if(Number.isSafeInteger(score)&&score>=0)write('best',score);
    }catch{/* Offline ranking never blocks a dig or stands in for a receipt. */}
  }
  function stop(r){
    clearTimeout(r.timer);
    for(const t of r.holes)clearTimeout(t);
    r.holes.clear();
    $('hourglass').className='hourglass';
  }
  function enablePlay(on){
    $('start').disabled=$('again').disabled=!on;
  }
  coin.ready.then(p=>{
    if(inactive||!p)return;
    actor={account:p.account,server:p.server};
    if(live())high();
  }).catch(()=>{});
  async function start(){
    if(inactive||!['cover','done'].includes(phase)||$('gameRanks').open)return;
    const retrying=phase==='done',message=retrying?'tip':'prompt';
    phase='waiting';enablePlay(false);write(message,'正在准备雪地…');
    $('ranking').disabled=$('leave').disabled=true;
    try{
      await coin.ready;
      if(!live())throw Error('room');
      const ticket=await coin.begin(gameId);
      if(ticket?.gameId!==gameId||!live())throw Error('room');
    }catch(error){
      if(inactive)return;
      phase=retrying?'done':'cover';enablePlay(true);$('ranking').disabled=$('leave').disabled=false;
      write(message,!live()?'请重新从冰淇淋雪山进入。':coin.msg(error,'准备'));
      return;
    }
    write(message,'');
    $('cover').hidden=$('finish').hidden=true;
    $('player').className='';
    $('player').style.left='790px';$('player').style.top='470px';
    write('time',120);write('points',0);for(const name of counters)write(name,0);
    const r=round={cells:[],holes:new Set(),counts:[0,0,0,0],points:0,left:0,index:0};
    const kinds=Array.from({length:63},()=>Math.floor(Math.random()*6));
    if(!kinds.some(k=>k<4))kinds[0]=0;
    kinds.forEach((kind,i)=>{
      const row=Math.floor(i/9),col=i%9,node=document.createElement('button');
      const position='第'+(row+1)+'排第'+(col+1)+'格，';
      node.type='button';node.className='box';node.disabled=true;node.tabIndex=i===0?0:-1;
      const cell={node,kind,position,row,col,dug:false};
      node.onclick=()=>dig(r,cell,i);
      node.onkeydown=event=>{
        if(phase!=='dig'||round!==r)return;
        let to=i;
        switch(event.key){
          case 'ArrowLeft':if(col>0)to--;break;
          case 'ArrowRight':if(col<8)to++;break;
          case 'ArrowUp':if(row>0)to-=9;break;
          case 'ArrowDown':if(row<6)to+=9;break;
          default:return;
        }
        event.preventDefault();select(r,to);r.cells[to].node.focus({preventScroll:true});
      };
      r.cells.push(cell);
      if(kind<4)r.left++;
      reveal(cell);
    });
    $('snowArea').replaceChildren(...r.cells.map(c=>c.node));
    $('eye').className='watch';phase='watch';
    r.start=Date.now()+5000;r.end=r.start+120000;
    clock(r);
  }
  function select(r,i){
    r.cells[r.index].node.tabIndex=-1;r.index=i;r.cells[i].node.tabIndex=0;
  }
  function reveal(cell){
    cell.node.className='box '+(cell.dug?'dug ':'')+['t1','t2','t3','t4','bomb','empty'][cell.kind];
    label(cell,labels[cell.kind]);
  }
  function clock(r){
    if(!current(r))return;
    const now=Date.now();
    if(phase==='watch'){
      if(now<r.start){
        write('status','记住宝物和地雷 · '+Math.ceil((r.start-now)/1000)+' 秒');
        r.timer=setTimeout(()=>clock(r),Math.min(1000,r.start-now));return;
      }
      phase='dig';$('eye').className='';$('hourglass').className='hourglass running';
      $('hourglass').style.setProperty('--late',Math.min(0,r.start-now)+'ms');
      for(const cell of r.cells){
        cell.node.className='box snow';cell.node.disabled=false;label(cell,'积雪');
      }
      r.cells[0].node.focus({preventScroll:true});
      remaining(r);
    }
    if(phase!=='dig')return;
    const ms=r.end-now;
    write('time',Math.max(0,Math.ceil(ms/1000)));
    if(ms<=0){finish(r,'时间到啦');return;}
    r.timer=setTimeout(()=>clock(r),ms%1000||1000);
  }
  function remaining(r){
    write('status','还剩 '+r.left+' 件宝物 · 小心地雷');
  }
  function dig(r,cell,i){
    if(!current(r)||phase!=='dig'||cell.dug)return;
    if(Date.now()>=r.end){write('time',0);finish(r,'时间到啦');return;}
    cell.dug=true;select(r,i);
    label(cell,'正在挖');cell.node.className='box digging';
    $('player').style.left=(231+62*cell.col)+'px';
    $('player').style.top=(89+57*cell.row)+'px';
    if(cell.kind<4){
      write(counters[cell.kind],++r.counts[cell.kind]);
      r.left--;r.points+=100;write('points',r.points);remaining(r);
    }
    // Freeze input on the terminal click, not after the one-second reveal.
    const ending=cell.kind===4?'碰到地雷啦':!r.left?'宝物挖齐啦':'';
    if(ending){phase='last';clearTimeout(r.timer);write('status','最后一铲…');}
    const task=setTimeout(()=>{
      r.holes.delete(task);
      if(!current(r)||!['dig','last'].includes(phase))return;
      reveal(cell);
      if(cell.kind<4)sound.play()?.catch(()=>{});
      if(cell.kind===4){
        $('player').className='bombed';write('status',ending);
        r.timer=setTimeout(()=>finish(r,ending),800);
      }else if(ending)finish(r,ending);
    },1000);
    r.holes.add(task);
  }
  function finish(r,title){
    if(!current(r)||!['dig','last'].includes(phase))return;
    stop(r);
    for(const cell of r.cells){cell.node.disabled=true;reveal(cell);}
    write('status','本局共挖到 '+(r.points/100)+' 件宝物');
    write('resultTitle',title);write('resultPoints','本局得分：'+r.points);
    write('tip','');$('finish').hidden=false;settle(r);
  }
  async function settle(r){
    if(!current(r)||!['dig','last','retry'].includes(phase))return;
    phase='pay';enablePlay(false);$('retry').hidden=true;$('leave').disabled=true;
    $('ranking').disabled=true;write('receipt','正在核对本局成绩…');
    try{
      const {reward}=await coin.claimScore(r.points,{gameId,renew:false});
      if(!current(r))return;
      if(!Number.isSafeInteger(reward?.coins)||reward.coins<0||!Array.isArray(reward.items))throw Error('receipt');
      const melon=reward.items.some(item=>item.id==='12099');
      write('receipt','本局获得 '+reward.coins+' 盒币'+(melon?'，冰西瓜 ×1':'')+'。');
      phase='done';enablePlay(true);$('ranking').disabled=$('leave').disabled=false;high();
      $('again').focus({preventScroll:true});
    }catch(error){
      if(!current(r))return;
      phase='retry';
      const text=error?.code==='ISLAND_FULL'?'冰西瓜或背包已满，本局未保存。':
        error?.code==='TICKET_USED'?'这局已结算，请回到雪山查看背包或风云榜。':coin.msg(error);
      write('receipt',text);
      $('leave').disabled=false;
      if(/expired|ticket|session|auth|limit|unsupported_game|island_full/i.test(error?.code||'')){
        $('leave').focus({preventScroll:true});return;
      }
      $('retry').hidden=false;$('retry').focus({preventScroll:true});
    }
  }
  $('start').onclick=$('again').onclick=start;
  $('retry').onclick=()=>settle(round);
})(window);
