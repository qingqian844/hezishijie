// 好友合演。私人工作本始终由上一层管理，剧组只拿到一次确认分享的谢幕版本。
(function(root){
 'use strict';
 const path='/api/creative-cup/troupe';
 const el=(tag,cls='',text)=>{
  const n=document.createElement(tag);n.className=cls;
  if(text!==undefined)n.textContent=String(text);
  return n;
 };
 const wrap=(cls,...children)=>{const d=el('div',cls);d.append(...children);return d;};
 const int=n=>Number.isSafeInteger(n)&&n>=0;
 const pos=n=>int(n)&&n>0;
 const name=s=>typeof s==='string'&&!!s.trim()&&s.length<=80;
 const bool=v=>typeof v==='boolean';
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const phases={review:'本机待审',returned:'已退回',casting:'分配角色',playing:'正在演出',done:'已经谢幕'};

 function create({api,where,here,valid,openShow}){
  const box=document.getElementById('troupe');
  const active=()=>here()&&box.open&&!!cup;
  let cup,art,data,pending=null,locked=false,stamp=0,job=0,timer=null;
  let index=0,peer='',roleId='',inbox=false;
  const role=id=>cup.roles.find(r=>r.id===id);
  function validate(d){
   if(!d||!Object.keys(where).every(k=>where[k]===d[k])||
      !Array.isArray(d.peers)||d.peers.length>500||!d.peers.every(p=>name(p?.account)&&name(p.name))||
      !Array.isArray(d.inbox)||d.inbox.length>10||!d.inbox.every(i=>pos(i?.id)&&pos(i.version)&&name(i.director)&&name(i.title)&&role(i.roleId)))return false;
   const t=d.active;
   if(!t)return t===null&&!d.peers.length;
   if(!pos(t.id)||!pos(t.version)||!bool(t.mine)||!bool(t.example)||!name(t.director)||!int(t.cursor)||
      !Object.hasOwn(phases,t.phase)||!Array.isArray(t.seats)||d.peers.length&&(!t.mine||t.phase!=='casting'))return false;
   const done=t.phase==='done';
   if(done?!int(t.finished):t.finished!==null)return false;
   if(t.phase==='returned')return t.mine&&!t.cursor&&t.script===null&&!t.seats.length;
   const s=t.script,count=s?.lines?.length;
   if(!s||!valid({...cup,phase:'done',version:1,cursor:count,finished:0,script:s})||
      t.cursor>count||done&&t.cursor!==count||!done&&t.phase!=='playing'&&t.cursor||
      t.phase==='review'&&!t.mine||t.seats.length!==5)return false;
   if(!t.seats.every((r,i)=>r?.roleId===s.cast[i]&&bool(r.self)&&(
    r.state==='director'?r.self===t.mine&&r.name===undefined:
     (r.state==='actor'||r.state==='invited'&&t.phase==='casting'&&!r.self)&&
     (t.mine?!r.self&&name(r.name):r.name===undefined))))return false;
   const countSelf=t.seats.filter(r=>r.self).length;
   return t.mine?countSelf>0:countSelf===1;
  }
  function received(r,b){
   if(r?.profile||!validate(r?.company))return false;
   if(!b)return !r.replayed&&!r.receipt;
   const ack=r.receipt,t=r.company.active;
   if(!ack||!bool(r.replayed)||!pos(ack.id)||!int(ack.at)||
     !['action','requestId','scene','yard','server'].every(k=>ack[k]===b[k])||
     (b.action==='create'?ack.version!==1:ack.id!==b.id||ack.version!==b.version+1))return false;
   if(r.replayed)return t?.id!==ack.id||t.version>=ack.version;
   if(b.action==='decline')return !r.company.inbox.some(i=>i.id===b.id);
   if(b.action==='leave'||b.action==='dismiss')return !t;
   if(!t||t.id!==ack.id||t.version!==ack.version)return false;
   if(b.action==='create')return t.mine&&same(cup.script,t.script)&&['review','casting'].includes(t.phase);
   const seat=t.seats.find(s=>s.roleId===b.roleId);
   if(b.action==='accept')return !t.mine&&seat?.self&&seat.state==='actor';
   if(!same(t.script,data.active?.script))return false;
   if(b.action==='speak')return t.phase==='playing'&&t.cursor===b.index+1&&seat?.self;
   if(b.action==='start')return t.phase==='playing'&&t.cursor===0;
   if(b.action==='reset')return t.phase==='casting'&&t.cursor===0;
   if(b.action==='finish')return t.phase==='done';
   return t.mine&&t.phase==='casting'&&seat?.state===(b.action==='invite'?'invited':'director');
  }
  function button(id,text,fn,disabled=false,cls=''){
   const n=el('button',cls,text),token=stamp;
   n.type='button';n.id=id;n.disabled=disabled||locked;
   n.onclick=()=>{if(token===stamp&&active()&&!n.disabled&&!locked)fn();};
   return n;
  }
  function selector(id,label,list,value,change){
   const select=el('select'),token=stamp;select.id=id;select.setAttribute('aria-label',label);
   for(const [key,title] of list){
    const q=el('option','',title);q.value=key;select.append(q);
   }
   select.value=value;
   select.onchange=()=>{if(active()&&stamp===token&&!locked)change(select.value);};
   return select;
  }
  function go(action,extra={},target=data.active,question=''){
   if(!active()||locked||pending||question&&!root.confirm(question))return;
   const {account:owner,scene,server,yard}=where;
   const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
   const group=action==='create'?{take:cup.version,share:true}:{id:target.id,version:target.version};
   pending={action,owner,scene,server,yard,requestId,confirmed:true,...group,...extra};
   load(pending);
  }

  function letters(){
   const out=wrap('trLetters',el('h3','','收到的邀请  ·  '+data.inbox.length));
   const list=wrap('trMailList');
   if(!data.inbox.length)list.append(el('p','trQuiet','暂时没有邀请。好友请你接演时，来这里看看。'));
   for(const m of data.inbox){
    const title='《'+m.title+'》',part=role(m.roleId).name;
    const desc=m.director+' 请你演 '+part;
    const yes=button('join'+m.id,'接演',()=>go('accept',{roleId:m.roleId},m,desc+'，愿意加入'+title+'吗？'),!!data.active,'gold');
    const no=button('pass'+m.id,'婉拒',()=>go('decline',{roleId:m.roleId},m,'确定婉拒'+title+'的邀请吗？'));
    list.append(wrap('trMail',el('b','',title),el('p','',desc),wrap('trRow',yes,no)));
   }
   out.append(list);
   if(data.active)out.append(el('p','trNote','一次只参加一个剧组。离组后才能接演新角色。'));
   else out.append(el('p','trNote','接演后才可看这版剧本。导演能看到你的名字，其他演员只看到角色分工。'));
   return out;
  }

  function parts(t){
   const panel=wrap('trRoles',el('h3','',t.mine?'导演分工':'我的角色'));
   const ready=t.seats.filter(q=>q.state==='actor').length,free=t.seats.filter(q=>q.state==='director');
   for(const seat of t.seats){
    const id=seat.roleId,state=seat.state,free=state==='director';
    const text=free?(t.mine?'我来演':'导演'):seat.self?'我来演':state==='invited'?'等回复':'已接演';
    const who=seat.name?seat.name+' · '+text:text;
    const name=el('span','',who);name.title=who;
    const row=wrap('trPart '+(seat.self?'me':state),el('b','',role(id).name),name);
    if(!free&&t.mine)row.append(button('cancel'+id,state==='actor'?'收回':'撤销',()=>go('cancel',{roleId:id},t,
     '确定收回给'+seat.name+'的'+role(id).name+'角色吗？')));
    panel.append(row);
   }
   if(!t.mine){
    panel.append(el('p','trNote','已接演。等导演开场后，轮到你的角色就能说台词。'));
    return panel;
   }
   const casting=wrap('trCast');
   if(data.peers.length&&free.length>1){
    if(!free.some(q=>q.roleId===roleId))roleId=free[0].roleId;
    if(!data.peers.some(p=>p.account===peer))peer=data.peers[0].account;
    const which=selector('trRole','要分配的角色',free.map(s=>[s.roleId,role(s.roleId).name]),roleId,x=>roleId=x);
    const who=selector('trFriend','要邀请的好友',data.peers.map(p=>[p.account,p.name+' · '+p.account]),peer,x=>peer=x);
    const ask=button('trInvite','邀请好友',()=>{
     const friend=data.peers.find(p=>p.account===peer);
     if(friend&&free.some(s=>s.roleId===roleId))
      go('invite',{roleId,peer},t,'邀请'+friend.name+'来演'+role(roleId).name+'吗？接演后对方能看到这版剧本。');
    },false,'teal');
    casting.append(wrap('trRow',which,who),ask);
   }else casting.append(el('p','trNote',free.length===1?'剩下的角色留给导演。':'暂无其他可邀请的好友。'));
   const waiting=t.seats.some(q=>q.state==='invited');
   casting.append(button('trStart',waiting?'等待回复':ready?'开场 · '+(ready+1)+' 人合演':'等一位好友接演',()=>go('start'),!ready||waiting,'gold'));
   panel.append(casting);
   return panel;
  }

  function cue(t){
   const {cursor,script,mine}=t,lines=script.lines,done=t.phase==='done',next=lines[cursor];
   if(done)return wrap('trEnd',el('h3','','谢幕'),el('b','','全剧共 '+lines.length+' 句'),
    el('p','','演出已经结束。用舞台下方的按钮回看台词，剧组解散前可以再来。'),
    el('p','trNote','合演不会自动投稿。选片后需要全组同意和本机审核。'),
    button('trShowcase',mine?'选片与参赛':'查看参赛选片',()=>openShow(true),false,'gold'));
   const text=cursor+' / '+lines.length+' 句',p=wrap('trCue',el('h3','','提词本  ·  '+text));
   if(next){
    const seat=t.seats.find(s=>s.roleId===next.roleId),name=role(next.roleId).name;
    p.append(el('b','trWho',seat.self?'轮到你了 · '+name:'等待 '+name),
     el('p','trWords',next.text),
     button('trSpeak',seat.self?'说台词':'等'+name+'说台词',()=>go('speak',{index:cursor,roleId:next.roleId}),!seat.self,'gold'));
   }else{
    p.append(el('p','trWords','最后一句说完啦！'),button('trFinish',mine?'带大家谢幕':'等导演谢幕',()=>go('finish'),!mine,'gold'));
   }
   if(mine)p.append(button('trReset','回到分工',()=>go('reset',{},t,'当前进度会归零，回到分工后要从头演。确定吗？')));
   return p;
  }

  function prepare(t){
   if(!t){
    const done=cup.phase==='done';
    const note=done?'分享上次谢幕的版本。改稿不影响剧组。':'先回工作本，用五个角色排练到谢幕，就能邀请好友合演。';
    const out=wrap('trPlan',el('h3','','我当导演'),el('p','',note),
     el('p','','自编剧本先由本机审核。通过后才能发邀请，好友接演后能看到这版剧本。'),
     el('p','trNote','你的其他剧照和手稿始终只归你自己。'));
    if(done)out.append(button('trCreate','用这版开剧组',()=>go('create',{},null,
     '开剧组分享《'+cup.script.title+'》吗？自编剧本先交本机审核，受邀好友会看到剧名和导演，接演后能看完整剧本。'),false,'gold'));
    return out;
   }
   if(t.phase==='review'||t.phase==='returned'){
    const review=t.phase==='review';
    return wrap('trPlan',el('h3','',review?'等待本机审核':'剧组副本已退回'),
     el('p','',review?'审核通过后，导演就可以分角色。现在只有你能看到这份剧本。':'剧组文字和邀请已经收回。私人工作本仍在，修改后可重新排练。'),
     el('p','trNote',review?'不想等在这里？回工作本接着写，进度会保留。':'解散原剧组后就能用新剧本开组。'));
   }
   return t.phase==='casting'?parts(t):cue(t);
  }
  function stage(t){
   const s=t?t.script:cup.phase==='done'?cup.script:null;
   if(!s)return wrap('trPoster',el('b','','百 盒 汇'),el('h3','','五个角色，一台好戏'),
    el('p','','好友相邀，接下喜欢的角色'),el('p','','导演开场，大家轮流说台词'),el('p','','全剧谢幕，一起回看'));
   const playing=t?.phase==='playing';
   const i=playing?Math.max(0,t.cursor-1):Math.min(index,s.lines.length-1);
   const c=el('canvas');c.id='trStage';c.width=1200;c.height=800;c.setAttribute('role','img');
   root.CreativeStage.draw(c,art,cup,s,i,{show:!playing||t.cursor>0});
   const caption=(i+1)+' / '+s.lines.length+'  ·  '+role(s.lines[i].roleId).name;
   const line=playing?wrap('trScreening',el('b','',t.cursor?'舞台上  ·  '+caption:'幕布升起，等第一句台词')):
    wrap('trScreening',button('trPrev','‹ 上一句',()=>{index=i-1;show();},!i),
     el('b','',caption),button('trNext','下一句 ›',()=>{index=i+1;show();},i===s.lines.length-1));
   return wrap('trStage',c,line);
  }

  function show(message=''){
   stamp++;box.replaceChildren();
   const t=data?.active;
   const title=t?'导演 '+t.director+'  ·  '+phases[t.phase]:'开剧组或接演好友的邀请';
   const head=wrap('trHead',el('h2','','好友合演'),el('span','',title));
   if(data&&!pending){
    head.append(button('trLetters',inbox?'回到剧组':'邀请函  '+data.inbox.length,()=>{inbox=!inbox;show();},false,inbox?'teal':''));
    head.append(button('trRefresh','刷新',()=>load()));
   }
   head.append(button('trExit','回工作本',leave));
   box.append(head);
   const status=el('p','',message);status.setAttribute('role','status');status.id='trInfo';
   if(pending||!data){
    const wait=wrap('trWaiting',status);
    if(!locked)wait.append(pending?button('trRetry','核对原单',()=>load(pending),false,'gold'):button('trRead','重新读取',()=>load()));
    box.append(wait);return;
   }
   const right=inbox?letters():prepare(t);
   const foot=wrap('trFoot',status);
   if(!message)status.textContent=inbox?'邀请里只显示导演、剧名和角色。':
    t?.phase==='casting'&&t.mine?'每位好友演一角，导演兼演剩下的角色。':
    t?.phase==='playing'?'进度逐句保存，另一位演员说完后会自动更新。':
    t?'剧组保存开组时的剧本，回工作本不会离组。':'这里是本机小剧场。合演不自动投稿或发奖。';
   if(t)foot.append(t.mine?button('trDismiss','解散剧组',()=>go('dismiss',{},t,'解散后无法继续合演和回看，参赛作品会同时撤下。私人剧本和剧照保留。确定吗？')):
    button('trLeave','离开剧组',()=>go('leave',{},t,t.phase==='playing'?'离开后大家要重新分工，确定离开吗？':t.phase==='done'?'退组会撤下本场参赛作品。确定离开吗？':'确定交回角色，离开剧组吗？')));
   box.append(wrap('trBody',stage(t),right),foot);
  }

  function stop(){
   if(timer!==null)root.clearTimeout(timer);
   timer=null;
  }
  function poll(){
   stop();
   if(!active()||!root.setTimeout||locked||pending)return;
   timer=root.setTimeout(()=>load(null,true),data?.active?.phase==='playing'?2000:4000);
  }
  async function load(body=null,quiet=false){
   if(!active()||locked)return;
   stop();
   const id=++job,current=()=>active()&&id===job;
   if(!quiet){locked=true;show(body?'正在核对这次操作…':'正在读取分工…');}
   try{
    const r=await api.request(path+(body?'/action':''),{body:body||undefined,method:body?'POST':'GET',adoptProfile:false});
    if(!current())return;
    if(!received(r,body))throw Error('没有核对到对应的剧组。');
    const first=!data,was=data?.active,t=r.company.active;
    if(quiet&&same(data,r.company)){poll();return;}
    data=r.company;pending=null;locked=false;
    if(first||t?.id!==was?.id){
     index=0;roleId=peer='';inbox=!t&&!!data.inbox.length;
    }else if(t?.phase==='done'&&was?.phase==='playing')index=t.script.lines.length-1;
    if(inbox&&!data.inbox.length)inbox=false;
    const message=r.replayed?'已核对原单，显示最新分工。':({
     create:t?.phase==='review'?'已送交本机审核。':'剧组开好啦，选一位好友吧。',
     invite:'已邀请，等好友答复。',decline:'已经婉拒。',accept:'已接演，开场前可以先读读剧本。',
     cancel:'角色已收回。',dismiss:'剧组已解散，私人剧本和剧照仍保留。',leave:'已交回角色。',finish:'演出结束，辛苦啦！',
     reset:'已回到分工，下一次从第一句演起。'
    })[body?.action];
    show(message||(!body&&was&&!t?'剧组或角色已变动。':''));poll();
   }catch(e){
    if(!current())return;
    locked=false;
    if(!body||e.status>=400&&e.status<500){
     data=pending=null;show(e.message||'未能打开剧组，请重新读取。');
    }else show('没有收到完整回信，请用原单核对。');
   }
  }
  function leave(){
   stop();stamp++;job++;locked=false;
   cup=art=data=pending=null;roleId=peer='';inbox=false;index=0;
   box.replaceChildren();if(box.open)box.close();
  }
  function open(view,images){
   if(box.open||!here())return;
   cup=view;art=images;box.showModal();load();
  }
  box.oncancel=e=>{e.preventDefault();if(!locked)leave();};
  return {open,close:leave,get busy(){return locked;}};
 }
 root.CreativeTroupe={create};
})(window);
