// Only mutually posted garage signs are introduced. No visit or friend
// request is issued here. The existing public card handles applications.
(function(root){
 'use strict';
 const endpoint='/api/garage/neighbors',integer=Number.isSafeInteger;
 const id=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
 const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
 const valid=(row,time,allowEmpty=false)=>id(row.sign)&&integer(row.level)&&row.level>=1&&row.level<=50&&
  (allowEmpty&&row.until===0||integer(row.until)&&row.until>time&&row.until-time<=300000);
 function checked(data,action,old,peer,account){
  const card=action==='card';
  if(!exact(data,['serverTime','own',card?'card':'neighbors']))return false;
  const {serverTime:t,own,neighbors}=data;
  if(!integer(t)||t<0||action&&t<old.serverTime||!exact(own,['sign','level','until'])||
     !valid(own,t,true))return false;
  if(card)return exact(data.card,['sign','account'])&&data.card.sign===peer.sign&&
   own.sign===old.own.sign&&own.until===old.own.until&&t<peer.until&&t<own.until&&
   typeof data.card.account==='string'&&/^[1-9]\d{6}$/.test(data.card.account)&&data.card.account!==account;
  if(!Array.isArray(neighbors)||neighbors.length>6||(!own.until&&neighbors.length)||
     action==='post'&&(own.sign!==old.own.sign||!own.until)||
     action==='remove'&&(own.until!==0||own.sign===old.own.sign))return false;
  const seen=new Set([own.sign]);
  for(const row of neighbors){
   if(!exact(row,['sign','name','level','until'])||!valid(row,t)||seen.has(row.sign)||
      typeof row.name!=='string'||!row.name.trim())return false;
   seen.add(row.sign);
  }
  return true;
 }
 const monotonic=()=>root.performance?.now?.()??Date.now();
 const stamp=()=>({ms:Date.now(),mono:monotonic()});
 const elapsed=since=>Math.max(0,Date.now()-since.ms,monotonic()-since.mono);
 const rules='本机重温 · 双方同站、各自在自家车库挂牌，按车库等级相近介绍，最多 6 人。';
 const changed='木牌有变化，请重新读取。',sync='请回到自己的车库，等站台同步后再试。';
 function open({panel,make,button,close,current,account,server}){
  const sheet=make('div','garage-friends-sheet');
  const tabs=make('div','garage-friends-tabs'),message=make('div','garage-friends-message');
  const list=make('div','garage-friends-list'),foot=make('div','garage-friends-foot');
  const info=make('div','garage-friends-info'),counter=make('span','garage-friends-time');
  const title=make('h2','','车库好友');
  const mine=button('','唛唛好友',()=>switchTo(false)),near=button('','就近邻居',()=>switchTo(true));
  const exit=button('garage-growth-close','关闭',close);
  exit.setAttribute('aria-label','关闭车库好友');
  tabs.append(mine,near);
  message.setAttribute('role','status');
  sheet.append(title,tabs,message,counter,list,foot,info,exit);
  panel.replaceChildren(sheet);
  let neighbors,serial=0,epoch=null,board=null,at,shown=[],waitingUntil=0;
  function room(){
   const p=root.BoxAPI?.getProfile?.(),online=root.BoxOnline,r=online?.room;
   return p?.account===account&&p.server===server&&p.scene==='garage'&&p.visitOwner===account&&
    p.visitTeamId==null&&root.BoxScenes?.current==='garage'&&root.BoxSocial?.ownerForScene?.('garage')===account&&
    online?.ready&&r?.scene==='garage'&&r.server===server&&r.owner===account&&r.teamId==null&&
    typeof online.sceneEpoch==='string'&&online.sceneEpoch?online.sceneEpoch:null;
  }
  function control(label,click){
   const view=serial;
   return button('garage-friends-action',label,()=>{if(view===serial&&current())click();});
  }
  function reset(text){
   serial++;board=null;shown=[];waitingUntil=0;epoch=null;mine.disabled=false;
   message.textContent=text;counter.textContent='';list.replaceChildren();foot.replaceChildren();
  }
  function retry(text){
   reset(text);foot.append(control('重新读取',()=>send()));
  }
  function switchTo(next){
   if(neighbors===next||!current())return;
   neighbors=next;
   mine.setAttribute('aria-pressed',String(!next));near.setAttribute('aria-pressed',String(next));
   if(next){
    info.textContent=rules;
    send();return;
   }
   reset('找一位唛唛好友，去对方的车库比一场！');
   const guide=make('div','garage-friends-guide');
   guide.append(make('strong','','打开好友列表，点好友旁的「拜访」'),
    make('span','','选「参观车库」，再点对方的赛车。'),
    make('span','','选「赛车PK」，邀请好友参赛。'));
   list.append(guide);
   info.textContent='想认识新车友？点「就近邻居」。已挂的木牌切换分栏后仍然有效。';
   foot.append(control('打开好友列表',()=>{
    if(typeof root.BoxSocial?.open!=='function'){message.textContent='好友列表暂未就绪，请稍后再试。';return;}
    close();if(root.BoxAPI?.getProfile?.()?.account===account)root.BoxSocial.open();
   }));
  }
  const now=()=>board.serverTime+elapsed(at);
  function draw(data,since,scope){
   reset(data.own.until?'我的车库 '+data.own.level+' 级 · 已挂牌':'我的车库 '+data.own.level+' 级 · 尚未挂牌');
   board=data;at=since;epoch=scope;
   if(!data.own.until){
    info.textContent=rules;
    const guide=make('div','garage-friends-guide');
    guide.append(make('strong','','双方挂牌后，彼此可见昵称、车库等级，能看公开名片。'),
     make('span','','不读取现实位置。看名片后，可以自己选择是否申请加好友。'),
     make('span','','关掉面板仍挂牌。可随时收起，离开车库、断线或满 5 分钟失效。'));
    list.append(guide);foot.append(control('挂牌 5 分钟',()=>send('post')));return;
   }
   const time=now();
   if(time>=data.own.until){retry('木牌已到期，要再挂牌请重新读取。');return;}
   shown=data.neighbors.filter(row=>row.until>time);
   if(!shown.length)list.append(make('div','garage-friends-guide','还没遇见新邻居，稍后刷新看看吧！'));
   for(const row of shown){
    const item=make('div','garage-friends-neighbor'),name=make('b','',row.name);
    name.title=row.name;
    const card=control('看名片',()=>send('card',row));
    card.setAttribute('aria-label','看 '+row.name+' 的名片');
    item.append(name,make('span','','车库 '+row.level+' 级'),card);list.append(item);
   }
   foot.append(control('刷新',()=>send()),control('收起木牌',()=>send('remove')));
   info.textContent='本机重温 · 同站按车库等级相近介绍，最多 6 人。关闭面板仍挂牌，离开车库失效。';
   tick();
  }
  function tick(){
   if(!current()||!neighbors||epoch===null)return;
   if(room()!==epoch){retry(sync);return;}
   if(waitingUntil&&now()>=waitingUntil){retry(changed);return;}
   if(!board?.own.until||waitingUntil)return;
   const t=now(),seconds=Math.ceil((board.own.until-t)/1000);
   if(seconds<=0){retry('木牌已到期，要再挂牌请重新读取。');return;}
   if(shown.some(row=>row.until<=t)){draw(board,at,epoch);return;}
   counter.textContent='还剩 '+Math.floor(seconds/60)+' 分 '+String(seconds%60).padStart(2,'0')+' 秒';
  }
  async function send(action,peer){
   const scope=room(),old=board,oldAt=at;
   if(!scope||action&&epoch!==scope){retry(sync);return;}
   if(peer&&now()>=Math.min(old.own.until,peer.until)||action==='remove'&&now()>=old.own.until){tick();return;}
   const options={adoptProfile:false};
   if(action){
    options.method='POST';options.body={action,sign:old.own.sign};
    if(peer)options.body.peer=peer.sign;
   }
   if(action||old)near.focus();
   reset(peer?'正在核对邻居名片…':'正在核对车库木牌…');
   if(peer){board=old;waitingUntil=Math.min(old.own.until,peer.until);}
   mine.disabled=!!action&&!peer;
   const token=serial,since=stamp();epoch=scope;
   try{
    const data=await root.BoxAPI.request(endpoint,options);
    if(!current()||token!==serial)return;
    if(room()!==scope){retry(sync);return;}
    if(!checked(data,action,old,peer,account))throw Error();
    if(peer){
     if(old.serverTime+elapsed(oldAt)>=waitingUntil||data.serverTime+elapsed(since)>=waitingUntil||
        typeof root.BoxSocial?.openCard!=='function'||root.BoxSocial.isBlocked?.(data.card.account)){
      retry(changed);return;
     }
     close();
     if(room()===scope)root.BoxSocial.openCard(data.card.account);
     return;
    }
    draw(data,since,scope);
   }catch(error){
    if(!current()||token!==serial)return;
    retry(room()!==scope||error?.code==='GARAGE_NEIGHBORS_ROOM'?sync:
     error?.code==='GARAGE_SIGN_CHANGED'?changed:'未能确认木牌状态，请重新读取。');
   }
  }
  switchTo(false);
  return tick;
 }
 root.BoxGarageFriends={open};
})(window);
