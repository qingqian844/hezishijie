(function(root){
  'use strict';
  const host=root.parent,start=host!==root&&host.BoxAPI?.getProfile?.();
  const target=start&&{account:start.account,server:start.server,scene:start.scene};
  const ids=['10181','10111','meiying_b'],states=['locked','ready','active','owned','expired','used'];
  const get=id=>document.getElementById(id);
  const title=get('title'),stock=get('stock'),counts=get('counts'),list=get('list'),nav=get('nav'),hint=get('hint'),toolbar=get('toolbar');
  const same=p=>target&&target.scene==='bank'&&p?.scene===target.scene&&p.account===target.account&&p.server===target.server;
  const current=()=>!stopped&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===target.scene;
  let page=null,stopped=false,controller=null,exposed=false;
  const el=(tag,cls='',text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
  function button(text,fn,quiet=false){
    const b=el('button',quiet?'quiet':'',text);b.type='button';
    b.onclick=()=>{
      if(stopped||controller||!b.isConnected)return;
      if(!current())return leave();
      fn();
    };
    return b;
  }
  function close(){
    if(stopped)return;
    stopped=true;controller?.abort();controller=null;
    for(const [event,fn] of listeners)host.removeEventListener(event,fn);
    root.removeEventListener('keydown',key);root.removeEventListener('pagehide',close);
    page=null;list.replaceChildren();toolbar.replaceChildren();nav.replaceChildren();
    title.textContent=hint.textContent=stock.textContent=counts.textContent='';
  }
  function leave(){
    if(stopped)return;
    close();if(host!==root)host.postMessage({type:'box-world-close-game'},location.origin);
  }
  function key(e){if(e.key==='Escape'){e.preventDefault();leave();}}
  function go(destination){host.postMessage({type:'box-world:journey-go',rule:'phantom',destination,target},location.origin);}
  function changed(){
    if(!current())return leave();
    if(controller||!page)return;
    const p=host.BoxAPI.getProfile(),row=p.inventory?.caps?.find(r=>r[0]===page.hat);
    if(page.hat&&!row||!page.hat&&p.inventory?.caps?.some(r=>ids.includes(r[0])))return request();
    const worn=!!page.hat&&page.hat===p.outfit?.hat;
    if(worn!==page.worn){page.worn=worn;paint();}
  }
  const listeners=[['box:profile',changed],['box:scenechanged',leave],['box:logout',leave]];
  function valid(card){
    return same(card)&&typeof card.ticket==='string'&&/^[a-f0-9]{32}$/.test(card.ticket)&&states.includes(card.state)&&
      Number.isSafeInteger(card.pages)&&card.pages>=0&&card.pages<=4&&card.gate===(card.pages===4)&&
      (card.state!=='ready'||card.gate)&&Number.isSafeInteger(card.expires)&&card.expires>=0&&
      (card.state==='active'?card.hat==='10181'&&card.expires>0:card.state==='owned'?ids.includes(card.hat):card.hat==='')&&
      typeof card.worn==='boolean'&&(!card.worn||!!card.hat);
  }
  async function request(action='read'){
    if(controller||!current())return;
    const ctrl=controller=new AbortController(),options={adoptProfile:false,signal:ctrl.signal};
    let path='/api/phantom';
    const want=action==='summon'?page.hat:'default';
    if(action==='redeem'){
      path+='/redeem';Object.assign(options,{method:'POST',body:{ticket:page.ticket,confirm:true}});
    }else if(action!=='read'){
      path='/api/profile';Object.assign(options,{method:'PATCH',body:{outfit:{hat:want}}});
    }
    nav.replaceChildren();hint.textContent=action==='read'?'正在核对星印册…':'正在请行长确认…';
    try{
      const data=await root.BoxAPI.request(path,options);
      if(ctrl!==controller||!current())return leave();
      let next=action==='read'?data:action==='redeem'?data?.card:page;
      if(!valid(next)||action==='redeem'&&(next.ticket!==page.ticket||typeof data.replayed!=='boolean'))throw Error();
      if(action!=='read'){
        if(!same(data?.profile)||!Array.isArray(data.profile.inventory?.caps)||
          action!=='redeem'&&data.profile.outfit?.hat!==want)throw Error();
        host.BoxAPI.adopt(data.profile);
      }
      // A lost POST reply can leave the parent behind even though a read
      // sees the committed card. Refresh the bag, never repeat the claim.
      if(next.hat&&!host.BoxAPI.getProfile()?.inventory?.caps?.some(row=>row[0]===next.hat)){
        const fresh=await root.BoxAPI.request('/api/session',{signal:ctrl.signal,adoptProfile:false});
        if(ctrl!==controller||!current())return leave();
        if(!same(fresh?.profile)||!fresh.profile.inventory?.caps?.some(r=>r[0]===next.hat))throw Error();
        host.BoxAPI.adopt(fresh.profile);
      }
      if(!current())return leave();
      page={...next,worn:!!next.hat&&host.BoxAPI.getProfile()?.outfit?.hat===next.hat};
      controller=null;exposed=false;paint();
    }catch(error){
      if(stopped||controller!==ctrl)return;
      if(!current())return leave();
      controller=null;page=null;list.replaceChildren();toolbar.replaceChildren();counts.textContent=stock.textContent='';
      title.textContent='稍等一下';hint.textContent=error?.status?error.message:'暂时没收到回音，请重新读卡核对。';
      nav.replaceChildren(button('返回银行',leave,true),button('重新读卡',()=>request()));
    }
  }
  function uncover(){
    if(!current()||page?.state!=='ready'||controller||exposed)return;
    exposed=true;paint();nav.querySelector('button:last-child')?.focus();
  }
  function scratch(){
    const cover=el('div','foil');cover.setAttribute('aria-hidden','true');
    const tiles=Array.from({length:15},(_,i)=>el('div','patch',i<5||i>=10?'✦':'刮开看一看'[i-5]));
    let pointer=null,last=null;
    const seen=new Set();
    function mark(tile){
      if(!cover.isConnected||controller||!tiles.includes(tile)||seen.has(tile))return;
      seen.add(tile);tile.className='patch off';counts.textContent='已刮开 '+seen.size+' / 15 格';
      if(seen.size>=10)uncover();
    }
    cover.onpointerdown=e=>{
      if(pointer!==null||e.button!==0)return;
      pointer=e.pointerId;last=e;cover.setPointerCapture?.(pointer);mark(e.target);
    };
    cover.onpointermove=e=>{
      if(e.pointerId!==pointer||!last||!cover.isConnected)return;
      const dx=e.clientX-last.clientX,dy=e.clientY-last.clientY;
      const n=Math.min(60,1+Math.ceil(Math.hypot(dx,dy)/10));
      for(let i=1;i<=n;i++)mark(document.elementFromPoint(last.clientX+dx*i/n,last.clientY+dy*i/n));
      last=e;
    };
    cover.onpointerup=cover.onpointercancel=cover.onlostpointercapture=e=>{
      if(e.pointerId===pointer){pointer=null;last=null;}
    };
    cover.append(...tiles);list.append(cover);
  }
  function paint(){
    const {pages,gate,state,expires,worn}=page,ready=state==='ready',expired=state==='expired';
    title.textContent=({ready:'一张来自星河的赠礼',locked:'星门还没有点亮',active:'星门赠礼已兑换',
      owned:'你已经有魅影啦',expired:'旅程留念',used:'此卡已兑换'})[state];
    stock.textContent=gate?'星门已点亮':'我的星印 · '+pages+' / 3';
    toolbar.replaceChildren(...[1,2,3,4].map(i=>el('span','stamp'+(i<=pages?' lit':''),i===4?'门':i<=pages?'★':'？')));
    const img=el('img',state==='locked'||expired?'sleep':'');
    img.alt='';img.draggable=false;img.src='../mall/assets/wear/custom/meiying_b/se.png';
    const name=state==='locked'?'星河里的神秘坐骑':ready?'魅影 · 一个月':'魅影';
    list.replaceChildren(img,el('strong','',name),el('span','','巴拉布城东　✦　恐龙岛'));
    counts.textContent=expires?(expired?'已于 ':'有效至 ')+new Date(expires).toLocaleString('zh-CN',
      {timeZone:'Asia/Shanghai',hour12:false})+'（北京时间）':'';
    nav.replaceChildren(button('返回银行',leave,true));
    if(state==='locked'){
      counts.textContent='在绘本中央找到星光之门';
      hint.textContent='先去不死光年探险吧！点亮星门后，再回来领取魅影。';
      nav.append(button('去不死光年',()=>go('book')));
    }else if(ready&&!exposed){
      counts.textContent='指尖或鼠标划过银色涂层';
      hint.textContent='刮开 10 格看一看，也可以按「一键刮开」。刮开不会开始计时。';
      nav.append(button('一键刮开',uncover));scratch();
    }else if(ready){
      counts.textContent='确认后起算一个月 · 只限本盒号使用';
      hint.textContent='现在兑换吗？也可以稍后再来。兑换后在公民背包的盒帽栏召唤。';
      nav.append(button('确认兑换',()=>request('redeem')));
    }else if(page.hat){
      hint.textContent=worn?'魅影已就位。现在就飞，或稍后从地图选择恐龙岛。':'已在公民背包的盒帽栏。召唤会替换当前装扮。';
      if(worn)nav.append(button('收起魅影',()=>request('stow'),true),button('飞往恐龙岛',()=>go('flight')));
      else nav.append(button('召唤魅影',()=>request('summon')));
    }else{
      hint.textContent=expired?'一个月的旅程结束啦。还想去恐龙岛，可以到码头乘哒哒号。':'这张卡已经用过了，可在公民背包中查看。';
      nav.append(button('重读星页',()=>go('book')));
    }
  }
  root.BoxSceneCounter={close};
  if(!current()){hint.textContent='请在城东银行使用刮刮机。';return;}
  for(const [event,fn] of listeners)host.addEventListener(event,fn);
  root.addEventListener('keydown',key);root.addEventListener('pagehide',close,{once:true});
  request();
})(window);
