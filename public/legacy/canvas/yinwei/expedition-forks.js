/* Ordinary expedition side paths. Only a private Kunta response can reveal
   the destination, confirm the first clear or establish a chest award. */
(function(root){
 'use strict';
 const sides=['left','right'],names={left:'左路',right:'右路'};
 const explore='exploreFork',open='openForkChest';
 const room={8:'jurassicForest',14:'jurassicForest',9:'blackHole'};
 const order=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
 const station=n=>Number.isSafeInteger(n)&&n>0&&n<=120;
 const amount=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000;
 const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
 const same=(a,b)=>a===b||!!(object(a)&&object(b)&&Object.keys(a).length===Object.keys(b).length&&
  Object.keys(a).every(key=>Object.hasOwn(b,key)&&b[key]===a[key]));
 const spot=b=>b.action===explore?b.side:'chest';
 const matches=(r,b)=>r&&['requestId','scene','server','side','action','areaId'].every(key=>r[key]===b[key]);
 function receipt(r,row,side,action){
  return object(r)&&r.action===action&&r.side===side&&r.areaId===row.id&&r.scene===row.scene&&station(r.server)&&
   order(r.requestId)&&Number.isSafeInteger(r.at)&&r.at>0&&r.at<8e15&&
   (action===explore?Object.keys(r).length===8&&['chest','trail'].includes(r.kind):
    Object.keys(r).length===10&&[0,1].includes(r.coins)&&amount(r.before)&&r.before<1000000000&&r.after===r.before+r.coins);
 }
 // undefined: unavailable / locked. false: do not accept this path. Keep
 // unrelated battles, masks, gates and maps usable even with a bad record.
 function path(k,row){
  const all=k?.forks;
  if(!row||all===undefined)return;
  if(!object(all))return false;
  if(!Object.hasOwn(all,row.id))return;
  const f=all[row.id],first=row.stages[0],mark=k.explored?.[first.key];
  if(!object(f)||Object.keys(f).length!==3||!mark||mark.itemId!==first.itemId)return false;
  for(const side of sides)if(f[side]!==null&&!receipt(f[side],row,side,explore))return false;
  if(f.left&&f.right&&f.left.kind===f.right.kind)return false;
  const found=sides.find(side=>f[side]?.kind==='chest');
  if(f.chest!==null&&(!found||!receipt(f.chest,row,found,open)))return false;
  const ids=[f.left,f.right,f.chest].filter(Boolean).map(r=>r.requestId);
  return new Set(ids).size===ids.length?f:false;
 }
 function create({host,app,el,button,get,profile,live,blocked,change,render,refresh,mutate,go}){
  let side='',choice=null,pending=null,notice='',epoch;
  const scope=()=>host.BoxOnline?.sceneEpoch;
  function applies(){
   const {row,k}=get();
   return !!(row&&!row.field&&row.stages.length===6&&Number.isInteger(row.id)&&room[row.id]===row.scene&&k?.forks!==undefined);
  }
  function unavailable(action){
   const {k,row}=get(),p=profile();
   if(!live()||p.visitOwner||p.visitTeamId!=null)return '请回到本人的普通副本入口。';
   if(k.busy||k.expedition?.status==='active')return '请先结束当前战斗。';
   if(row.id===9){
    const hat=String(p.outfit?.hat);
    if(!['space','10007'].includes(hat)||!Array.isArray(p.inventory?.caps)||!p.inventory.caps.some(i=>Array.isArray(i)&&String(i[0])===hat))
     return '请先戴好太空头盔，再来发条星球探路或开箱。';
   }
   if(action===open&&(!amount(p.coins)||p.coins>=1000000000))return '留出 1 盒币的余额空间后再开箱。';
   return '';
  }
  // Keep only a pending lookup in this tab. It cannot be submitted as a
  // write. The server owns all route progress, including empty chests.
  function key(){const {owner,row}=get();return 'box:fork:'+owner+':'+row.id;}
  function remember(body){
   const {action,requestId,areaId,side,scene,server}=body;
   pending={action,requestId,areaId,side,scene,server};epoch=scope();notice='';choice=null;
   try{root.sessionStorage.setItem(key(),JSON.stringify(pending));}catch{}
  }
  function saved(){
   try{
    const b=JSON.parse(root.sessionStorage.getItem(key())),{row}=get();
    if(b?.areaId===row.id&&b.scene===row.scene&&station(b.server)&&sides.includes(b.side)&&
       [explore,open].includes(b.action)&&order(b.requestId))return b;
   }catch{}
  }
  function forget(){
   if(pending&&saved()?.requestId===pending.requestId)try{root.sessionStorage.removeItem(key());}catch{}
   pending=null;
  }
  function validProfile(p){
   const {owner,scene,server}=get();
   return p?.account===owner&&p.scene===scene&&p.server===server&&!p.visitOwner&&!p.visitTeamId&&
    amount(p.coins)&&Number.isSafeInteger(p.revision)&&p.revision>=0;
  }
  function syncWallet(p){
   if(live()&&validProfile(p)&&p.revision>=(profile().revision??0))host.BoxAPI.adopt?.(p);
  }
  async function recheckWallet(){
   const here=scope();
   try{
    const res=await host.BoxAPI.request('/api/session',{adoptProfile:false});
    if(scope()===here)syncWallet(res.profile);
   }catch{} // The historical receipt is still readable. Never apply its old balance.
  }
  function read(){
   if(choice){choice=null;notice='进度已重读，请重新选路或确认开箱。';}
   if(!applies())return;
   const {k,row}=get(),f=path(k,row);
   pending=pending||saved();
   if(!pending||!f)return;
   side=pending.side;
   const r=f[spot(pending)];
   if(matches(r,pending)){
    notice='已核对原单 · '+names[side]+(r.action===open?'开箱':'探路');
    if(r.action===open)void recheckWallet();
   }else if(!notice)notice=r?'这次单号未匹配，以下是已存记录。':'尚未查到这笔记录。如要继续，请自己重新确认。';
   forget();
  }
  function verify(result,body){
   const {row,k}=get(),v=result?.kunta,r=result?.fork;
   const now=path(v,row),old=path(k,row),slot=spot(body);
   if(!pending||!matches(pending,body)||scope()!==epoch||!old||!now||!matches(r,body)||!same(now[slot],r)||
      result.growth!==null||typeof result.replayed!=='boolean'||v.combat?.kuntaRevision!==v.revision||
      v.revision<body.expectedRevision+1||!result.replayed&&(v.revision!==body.expectedRevision+1||old[slot]!==null||
        ['left','right','chest'].some(name=>name!==slot&&!same(old[name],now[name])))||
      body.action===open&&(!validProfile(result.profile)||!result.replayed&&result.profile.coins!==r.after)||
      body.action===explore&&result.profile!==undefined)
    throw Error('岔路回单需要重新核对。');
  }
  function receive(result){
   side=result.fork.side;notice=result.replayed?'已核对原单。':'';forget();
   if(result.fork.action===open)syncWallet(result.profile);
  }
  function failed(error){
   choice=null;
   notice=error?.status>=400&&error.status<500?
    (error.message||'进度已变，请重新选路。'):'';
  }
  function launch(parent,where){
   if(!applies())return;
   const {row,k}=get(),f=path(k,row);
   if(where==='result'&&!f)return;
   const found=f&&sides.find(s=>f[s]?.kind==='chest');
   const label=where==='map'?'岔路口':where==='result'?'看看岔路':
    f===false?'岔路 · 待核对':!f?'岔路 · 普通首胜后开放':found&&!f.chest?'岔路 · 途中箱待开':
    f.left&&f.right?'岔路 · 回看记录':'岔路 · 左右探一探';
   const link=button(label,()=>{
    if(blocked()||row!==get().row)return;
    if(!side&&f)side=found||sides.find(s=>f[s])||'';
    choice=null;change('fork');
   },'ex-mini ex-fork-link',blocked());
   if(where==='result')parent.classList.add('ex-fork-win');
   parent.append(link);
  }

  function cancel(){
   choice=null;notice='';render();
  }
  function ask(action,which){
   const {k,row,view}=get();
   if(view!=='fork'||blocked()||pending)return;
   const f=path(k,row);
   if(!f)return;
   side=which;notice='';choice=null;
   if(action===explore?!f[side]:action===open&&!f.chest&&f[side]?.kind==='chest'){
    choice={side,action,k,scope:scope()};
   }
   render();
  }
  function confirm(){
   const {k,row,scene,server,view}=get(),c=choice,f=path(k,row);
   if(!c||document.hidden||blocked()||pending||view!=='fork')return;
   if(c.k!==k||!f||c.scope!==scope()||c.side!==side||unavailable(c.action)||
      (c.action===explore?!!f[side]:!!f.chest||f[side]?.kind!=='chest')){
    choice=null;notice='状态有变化，请核对后再确认。';return refresh();
   }
   return mutate(c.action,{areaId:row.id,side,scene,server,confirmed:true});
  }
  function date(r){
   const stamp=new Date(r.at+28800000).toISOString().slice(0,16).replace('T',' ');
   return stamp+' · '+r.server+' 号站 · 回单末六位 '+r.requestId.slice(-6);
  }
  function trail(which,f,disabled){
   const entry=f&&f[which],found=entry?.kind==='chest';
   const b=button('',()=>ask(explore,which),'ex-fork-trail',disabled);
   b.setAttribute('aria-pressed',String(side===which));
   b.setAttribute('aria-label',(entry?'看':'探')+names[which]);
   b.dataset.side=which;
   const icon=el('i');icon.setAttribute('aria-hidden','true');
   icon.dataset.mark=!entry?'unknown':found?'chest':'trail';
   b.append(icon,el('strong','',names[which]),el('span','',!f?'未开放':!entry?'点这里探路':
    !found?'通往主路':f.chest?'途中箱已开':'途中箱待开'));
   return b;
  }
  function details(node,f){
   const {k,busy,fetchFailed,problem}=get(),item=f&&f[side];
   const text=el('div'),links=el('nav');node.append(text,links);
   function line(label,detail){
    text.append(el('b','',label),el('span','',detail));
   }
   if(busy)return line(pending?'正在核对本次操作…':'正在读取岔路记录…','等回单到了，再选下一步。');
   if(fetchFailed||f===false||k.forks===undefined){
    line('暂时无法核对岔路',fetchFailed?problem:'请重读记录，也可返回原来的六关。');return;
   }
   if(!f)return line('普通第一关取胜后开放','需要这张地图的首胜记录。特殊副本和野外守卫另算。');
   if(!item&&!choice){
    const warning=unavailable(explore);
    return line(warning?'暂时不能探路':'你想往哪边走？',warning||'左右都能回头，探到箱子也可以留着以后开。');
   }
   if(choice){
    const warning=unavailable(choice.action),opening=choice.action===open;
    line(warning?'暂时不能'+(opening?'开箱':'探路'):opening?'打开'+names[side]+'的途中箱？':'要走'+names[side]+'吗？',
     warning||(opening?'本机各半机会得 1 盒币或空箱。空箱也算已经打开。':'探路不扣精力和密令。发现途中箱后，再由你决定是否打开。'));
    // Keep cancel under the initial box button. A quick double tap must
    // not open a chest that the player has only just selected.
    links.append(button(opening?'确认开箱':'确认探'+names[side],confirm,'ex-start',!!warning||blocked()),button('再想想',cancel,'ex-mini'));
    return;
   }
   if(item.kind==='trail'){
    line(names[side]+'通往主路',date(item));
   }else if(!f.chest){
    const warning=unavailable(open);
    line(names[side]+'发现途中宝箱',warning||date(item));
    links.append(button('打开途中箱',()=>ask(open,side),'ex-start',!!warning||blocked()));
   }else{
    const r=f.chest;
    line(names[side]+(r.coins?' · 得到 1 盒币':' · 空箱，未得盒币')+'　当时 '+r.before+' → '+r.after,date(r));
   }
  }
  function show(){
   const {k,row,busy,next,selected,fetchFailed,problem}=get(),f=path(k,row);
   const done=row.stages.every(t=>Object.hasOwn(k.explored,t.key));
   const bg=el('div','ex-fork-bg');
   if([1067,1068,1073].includes(row.sourceId))bg.style.backgroundImage='url("assets/interiors/'+row.sourceId+'.svg")';
   const page=el('section','ex-book ex-forks'),title=row.name+' · 岔路口';
   page.setAttribute('aria-label',title);
   const info=el('div','ex-fork-info');
   info.setAttribute('role','status');
   const hint=!f?'打赢普通第一关后，可以在这里选路。':
    '普通路线 · 可略过岔路，直接挑战后面的关卡。';
   info.textContent=(!fetchFailed&&problem)||notice||hint;
   const ways=el('nav','ex-fork-ways'),middle=el('div','ex-fork-junction');
   middle.append(el('i'),el('strong','',!f?'第一关':done?'六关已通过':'主路 · 第 '+(next+1)+' 关'));
   ways.setAttribute('aria-label','左右岔路');
   const disabled=!f||blocked()||!!pending;
   ways.append(trail('left',f,disabled),middle,trail('right',f,disabled));
   const record=el('div','ex-fork-record');record.setAttribute('aria-live','polite');details(record,f);
   const guide=el('div','ex-fork-guide');
   guide.append(el('p','','《英雄套装攻略》提到自选路口、手动开箱，盒报 197 提到箱中可能有盒币。'),
    el('p','','本机重温 · 每图一处分岔，左右各探一次，一条回主路，另一条有箱。'),
    el('p','','每箱只开一次，各半机会得 1 盒币或空箱。探路不扣精力或密令，四扇加成门照旧。'));
   const nav=el('nav','ex-fork-footer');
   const back=()=>{if(!busy){choice=null;go(selected);}};
   if(fetchFailed||!done&&next!==selected)nav.append(button('返回原关',back,'ex-mini'));
   nav.append(button('六关地图',()=>{choice=null;change('map');},'ex-mini',blocked()),
    button(fetchFailed?'重新读取':'重读记录',()=>{choice=null;notice='';refresh();},'ex-mini'),
    button(done?'回到第 '+(selected+1)+' 关':'直行至第 '+(next+1)+' 关',()=>{if(!blocked()){choice=null;go(done?selected:next);}},'ex-start',blocked()));
   page.append(el('h1','',title),info,ways,record,guide,nav);app.append(bg,page);
   page.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!busy&&app.contains(page)){e.preventDefault();if(choice)cancel();else back();}
   });
  }
  return {read,verify,remember,receive,failed,launch,show,writing:b=>b.action===explore||b.action===open};
 }
 root.BoxExpeditionForks={create};
})(window);
