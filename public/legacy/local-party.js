/* Episode 3 • 09:36: station-wide party board. Contents are always
 * server-owned. Boarding, travelling, joining and signing are separate. */
(function(root){
  'use strict';
  const entry=document.getElementById('tbParty'),names={public:'公共派对',private:'私人派对'};
  const states={planned:'未开始',soon:'即将开始',live:'进行中'};
  const memo=new Map(),minutes=60000,dayMs=86400000;
  let view=null,reminder=null;
  function el(tag,cls,text){
    const node=document.createElement(tag);
    if(cls)node.className=cls;if(text!=null)node.textContent=String(text);return node;
  }
  function button(label,cls,fn){
    const control=el('button',cls,label);control.type='button';
    control.addEventListener('click',event=>{
      event.stopPropagation();
      if(!control.disabled&&control.isConnected)fn();
    });
    return control;
  }
  const profile=()=>root.BoxAPI?.getProfile?.();
  const scene=()=>String(root.BoxScenes?.current||root.BoxGame?.scene||'');
  const present=v=>view===v&&v.account===profile()?.account&&v.scene===scene()&&
    (profile().server===v.server||v.switching===profile().server);
  const now=v=>v.data.serverTime+Math.max(0,performance.now()-v.readAt);
  const day=ms=>Math.floor((ms+8*3600000)/dayMs);
  function clock(at,time){
    const stamp=new Date(at+8*3600000);
    return (day(at)>day(time)?'明天 ':day(at)<day(time)?'昨天 ':'')+stamp.toISOString().slice(11,16);
  }
  function phase(row,time){
    return time>=row.end?'已结束':time>=row.start?states.live:row.start-time<=15*minutes?states.soon:states.planned;
  }
  function atVenue(row){
    const room=root.BoxOnline?.room;
    return root.BoxOnline?.ready&&room?.server===row.server&&room.scene===row.scene&&scene()===row.scene&&
      String(room.owner||'')===(row.kind==='private'?row.host.account:'');
  }
  function location(row){return row.server+'站台'+row.place;}
  function clearReminder(){reminder?.node.remove();if(reminder)clearTimeout(reminder.timer);reminder=null;}
  function remind(row,account,time,backFromBag=false){
    clearReminder();
    const node=button('查看派对','party-at-venue',()=>{
      if(reminder!==hint||account!==profile()?.account||performance.now()>=hint.end||
        !atVenue(row)||backFromBag&&(performance.now()>=hint.deadline||root.BoxCompanions?.visible))return;
      if(backFromBag)clearReminder();
      open(row.kind,row.id);
    });
    const hint={row,node,account,deadline:performance.now()+45000,end:performance.now()+row.end-time};
    reminder=hint;
    function tick(){
      if(reminder!==hint)return;
      if(hint.end<=performance.now()||profile()?.account!==account||backFromBag&&hint.deadline<=performance.now()){clearReminder();return;}
      const active=atVenue(row);
      if(active)hint.arrived=true;
      else if(hint.arrived||hint.deadline<performance.now()){clearReminder();return;}
      node.hidden=!active||!!view||Boolean(backFromBag&&root.BoxCompanions?.visible);
      const started=hint.end-performance.now()<=row.end-row.start;
      node.textContent=backFromBag?(duelParty(row)?'回切磋场':'回联谊场'):started?'打开签到卡':clock(row.start,time)+' 派对';
      hint.timer=setTimeout(tick,1000);
    }
    node.dataset.kind=row.kind;node.title=row.title;document.body.append(node);tick();
  }
  function close(){
    const v=view;if(!v)return;
    leaveProps(v);
    view=null;clearTimeout(v.noteTimer);clearInterval(v.timer);v.layer.remove();v.serial++;
    if(!v.travelling)entry?.focus?.({preventScroll:true});
  }
  function report(v,text,error=false){
    if(!present(v))return;
    v.notice.textContent=text||'';v.notice.dataset.error=String(error);v.notice.hidden=!text;
    clearTimeout(v.noteTimer);
    if(text&&!error)v.noteTimer=setTimeout(()=>{if(view===v)v.notice.hidden=true;},4000);
  }
  function valid(data,v,kind){
    const natural=n=>Number.isSafeInteger(n)&&n>=0;
    const card=r=>r&&r.kind===kind&&typeof r.id==='string'&&/^[a-f0-9-]{36}$/.test(r.id)&&
      typeof r.host?.account==='string'&&/^[1-9]\d{6}$/.test(r.host.account)&&typeof r.host.name==='string'&&
      r.mine===(r.host.account===v.account)&&typeof r.joined==='boolean'&&typeof r.checked==='boolean'&&
      data.places.some(p=>p.scene===r.scene)&&data.topics.includes(r.title)&&typeof r.place==='string'&&
      (kind==='private'?r.scene==='home':r.scene!=='home')&&natural(r.server)&&r.server>=1&&r.server<=120&&
      natural(r.start)&&natural(r.end)&&r.end-r.start===data.duration&&r.end>data.serverTime&&
      natural(r.enrolled)&&natural(r.checkedCount)&&Object.hasOwn(states,r.status);
    return data?.account===v.account&&data.kind===kind&&natural(data.serverTime)&&day(data.serverTime)===data.day&&
      natural(data.page)&&data.page>0&&natural(data.pages)&&data.pages>=data.page&&natural(data.total)&&
      natural(data.remaining)&&natural(data.quota)&&data.remaining<=data.quota&&data.duration===30*minutes&&
      ['public','private','checkIns'].every(k=>natural(data.counts?.[k]))&&
      Array.isArray(data.places)&&data.places.length&&Array.isArray(data.topics)&&data.topics.length&&
      Array.isArray(data.entries)&&data.entries.length<=8&&data.entries.every(card)&&(data.selected===null||card(data.selected));
  }
  function path(kind,page,id){
    return '/api/parties?kind='+kind+'&page='+page+(id?'&id='+encodeURIComponent(id):'');
  }
  function adopt(v,result){v.data=result;v.readAt=performance.now();v.page=result.page;}
  async function read(v,kind=v.kind,page=v.page,id=v.selected,quiet=false){
    if(!present(v)||v.busy||v.form||v.confirm)return;
    const token=++v.serial;
    if(!quiet){
      v.kind=kind;v.page=page;v.selected=id;v.meetPage=0;v.data=null;
      paint(v);report(v,'');
    }
    v.fetching=true;
    try{
      const data=await root.BoxAPI.request(path(kind,page,id),{adoptProfile:false});
      if(!present(v)||token!==v.serial)return;
      if(!valid(data,v,kind)||data.selected&&data.selected.id!==id)throw Error('派对板暂时无法确认');
      const signature=JSON.stringify([data.counts,data.remaining,data.page,data.total,data.entries,data.selected]);
      adopt(v,data);
      if(id&&!data.selected){v.confirm=false;v.selected='';if(reminder?.row.id===id)clearReminder();report(v,'这场派对已结束、取消或不可见。');}
      const changed=gathering(data.selected)&&JSON.stringify(meeting(data.selected,now(v)))!==v.meeting;
      if(!quiet||changed||v.signature!==signature||Boolean(data.selected&&atVenue(data.selected))!==v.here)paint(v);
      v.signature=signature;
    }catch(error){
      if(present(v)&&token===v.serial&&!quiet){
        v.data=null;paint(v,true);report(v,error.message||'暂时无法读取派对板',true);
      }
    }finally{if(token===v.serial)v.fetching=false;}
  }
  function lock(v){
    v.busy=true;v.fetching=false;v.serial++;
    v.layer.setAttribute('aria-busy','true');
    v.layer.querySelectorAll('button,select').forEach(item=>{if(item!==v.exit)item.disabled=true;});
  }
  function unlock(v){
    v.busy=false;v.layer.removeAttribute('aria-busy');
    v.tabs.querySelectorAll('button').forEach(b=>{b.disabled=false;});
  }
  function actionOK(v,body,r){
    const receipt=r?.receipt,row=r?.selected;
    if(!valid(r,v,v.kind)||receipt?.action!==body.action||typeof receipt.id!=='string'||typeof receipt.replayed!=='boolean'||
      body.id&&receipt.id!==body.id)return false;
    if(body.action==='cancel')return !row;
    if(!row||row.id!==receipt.id)return false;
    if(body.action==='host')return row.mine&&row.scene===body.scene&&row.server===body.server&&row.title===body.topic&&(!body.start||row.start===body.start);
    if(body.action==='checkIn')return row.checked&&row.joined;
    return row.joined===(body.action==='join');
  }
  async function action(v,body){
    if(!present(v)||v.busy)return;
    lock(v);report(v,'');
    try{
      const data=await root.BoxAPI.request('/api/parties/action',{method:'POST',body,adoptProfile:false});
      if(!present(v))return;
      if(!actionOK(v,body,data))throw Error('没有收到匹配的回执，请刷新核对');
      adopt(v,data);
      if(body.action==='host')memo.delete(v.account+':'+v.kind);
      v.form=null;v.confirm=false;v.signature=null;v.selected=data.selected?.id||'';
      if(reminder?.row.id===body.id&&['cancel','checkIn'].includes(body.action))clearReminder();
      unlock(v);paint(v);report(v,data.message);
    }catch(error){
      if(!present(v))return;
      const host=body.action==='host';
      if(host&&error.status>=400&&error.status<500){
        memo.delete(v.account+':'+v.kind);
        if(['PARTY_DAY','PARTY_STATION','PARTY_QUOTA'].includes(error.code))v.form=null;
      }
      unlock(v);v.confirm=false;paint(v);
      report(v,error.message||'未确认，请重试或刷新',true);
      if(!v.form)read(v,v.kind,v.page,v.selected,true);
    }
  }
  async function go(v,card){
    if(!present(v)||v.busy||v.scene==='dada'||root.BoxTravel?.active)return;
    lock(v);report(v,'正在确认派对地点…');
    const id=card.id;
    try{
      const fresh=await root.BoxAPI.request(path(v.kind,v.page,id),{adoptProfile:false});
      if(!present(v))return;
      if(!valid(fresh,v,v.kind)||fresh.selected?.id!==id||fresh.selected.server!==card.server||
        fresh.selected.scene!==card.scene||fresh.selected.host.account!==card.host.account)
        throw Error('派对已结束或地点有变化，请刷新');
      const row=fresh.selected;
      adopt(v,fresh);
      if(row.server!==v.server){
        v.switching=row.server;
        const result=await root.BoxAPI.request('/api/station',{method:'POST',body:{server:row.server},adoptProfile:false});
        if(result?.profile?.account!==v.account||result.profile.server!==row.server)throw Error('换站失败，请重新查看');
        if(v.account!==profile()?.account)return;
        root.BoxAPI.adopt(result.profile);
        if(!present(v)||profile().server!==row.server){root.BoxOnline?.rejoin?.();return;}
        v.server=row.server;v.switching=null;
        root.BoxOnline?.rejoin?.();
      }
      if(!present(v)||now(v)>=row.end)throw Error('派对已结束，请刷新');
      v.travelling=true;
      if(!row.checked)remind(row,v.account,now(v));else clearReminder();
      let ok=true;
      if(row.kind==='private'){
        if(!atVenue(row))ok=row.mine?root.BoxSocial?.goHome?.({scene:'home'}):
          await root.BoxSocial?.visit?.(row.host.account,'home',{station:row.server,isCurrent:()=>present(v)&&now(v)<row.end});
      }else if(scene()!==row.scene)ok=root.BoxGame?.travelTo?.(row.scene);
      if(!ok){clearReminder();throw Error('暂时无法前往派对，请确认好友关系和场景状态');}
      if(view===v)close();
    }catch(error){
      if(reminder?.row.id===id)clearReminder();
      if(!present(v))return;
      v.travelling=false;v.switching=null;
      unlock(v);paint(v);report(v,error.message||'暂时无法前往',true);
    }
  }
  function option(value,name){
    const item=el('option','',name);item.value=String(value);return item;
  }
  function selector(title,values,key,v){
    const label=el('label','party-field',title),control=el('select');
    control.setAttribute('aria-label',title);
    values.forEach(([id,name])=>control.append(option(id,name)));
    control.value=String(v.form[key]);
    control.addEventListener('change',()=>{
      if(!present(v)||v.busy||!v.form)return;
      v.form[key]=key==='start'?Number(control.value):control.value;
    });
    label.append(control);return label;
  }
  function hostForm(v,modal){
    const data=v.data,time=now(v),stamp=Math.floor(time/data.duration)*data.duration;
    const times=[[0,'立即开始']];
    for(let i=1;i<=48;i++){
      const at=stamp+i*data.duration;
      times.push([at,(day(at)===day(time)?'今天 ':'')+clock(at,time)]);
    }
    if(!times.some(([start])=>v.form.start===start))times.push([v.form.start,'时间已过，请重选']);
    const send=button('发布派对','party-primary',()=>{
      const key=v.account+':'+v.kind;
      const draft={action:'host',day:data.day,kind:v.kind,server:v.server,...v.form};
      let ticket=memo.get(key);
      const identity=JSON.stringify(draft);
      if(!ticket||ticket.identity!==identity){
        const requestId=root.crypto?.randomUUID?.()||'event_'+Date.now()+'_'+Math.random().toString(36).slice(2);
        ticket={identity,requestId};memo.set(key,ticket);
      }
      action(v,{...draft,requestId:ticket.requestId});
    });
    modal.append(el('h2','','举办'+names[v.kind]),selector('活动主题',data.topics.map(s=>[s,s]),'topic',v),
      selector('活动地点',data.places.map(p=>[p.scene,p.name]),'scene',v),
      selector('开始时间',times,'start',v),
      el('p','party-help',v.server+' 号站台 · 北京时间 · 每场 30 分钟'),
      el('p','party-explain',v.kind==='public'?'所有站台可见，取消不返还当天次数。':'仅好友可见，地点在你的小家院子。'),
      actions(v,send));
  }
  function back(v){
    if(!present(v)||v.busy)return;
    v.form=null;v.selected='';v.confirm=false;v.serial++;v.fetching=false;
    paint(v);report(v,'');read(v,v.kind,v.page,'',true);
  }
  function actions(v,...controls){
    const bar=el('div','party-actions');
    bar.append(button('返回','party-secondary',()=>back(v)),...controls);return bar;
  }
  const duelParty=row=>row?.kind==='public'&&row.title==='精灵切磋';
  const gathering=row=>duelParty(row)||row?.kind==='public'&&row.title==='精灵联谊';
  function meeting(row,time){
    if(!gathering(row))return null;
    const self=root.BoxCompanions?.follower?.(profile());
    const live=time>=row.start&&time<row.end&&atVenue(row);
    const duel=duelParty(row);
    return {duel,live,self:self?.instanceId?self.name||'跟随精灵':'',
      peers:live?(duel?root.BoxOnline.spiritRivals?.():root.BoxOnline.spiritFriends?.())||[]:[]};
  }
  function meetPanel(v,row){
    const side=el('section','party-meet'),m=meeting(row,now(v));
    const heading=m.duel?'同场切磋':'联谊伙伴';
    side.dataset.mode=m.duel?'duel':'meet';
    side.setAttribute('aria-label',heading);
    v.meeting=JSON.stringify(m);
    side.append(el('h3','',heading));
    const art=pet=>{
      const icon=el('img','party-pet');
      icon.src=root.BoxCompanions?.formArt?.(pet)||'map/spirit/'+pet.id+'.png';
      icon.alt='';return icon;
    };
    function update(){
      if(!present(v)||v.busy)return;
      paint(v);
      if(!v.fetching)read(v,v.kind,v.page,v.selected,true);
    }
    function inspect(pet){
      if(!present(v)||v.busy||root.BoxTravel?.active||v.selected!==row.id)return;
      const fresh=meeting(row,now(v));
      if(!fresh.self||!fresh.peers.some(p=>p.account===pet.account&&p.id===pet.id&&
        p.evolutionStage===pet.evolutionStage&&p.appearance===pet.appearance)){
        update();report(v,'在场的精灵有变化，重新看一下吧。');return;
      }
      close();
      root.dispatchEvent(new CustomEvent('box:spiritinspect',{detail:{account:pet.account}}));
    }
    if(!m.live||!m.self||!m.peers.length){
      const pair=el('div','party-hello');
      pair.append(art({id:'seedBaby'}),el('b','',m.duel?'VS':'♥'),art({id:'dropBaby'}));
      const text=m.duel?(!m.live?'开场后到这里，看看谁带了精灵来切磋。':
        !m.self?'先从背包带一只精灵出来，才能发起切磋。':'还没看到其他跟随精灵，等小伙伴到了再找找。'):
        !m.live?'和好友各带一只跟随精灵，开场后来这里找对方的名片。':
        !m.self?'先选一只精灵跟随，再来找好友。':'还没看到带精灵的好友。等朋友到了，点这里的名片就能邀请。';
      side.append(pair,el('p','party-instruction',text));
      if(m.live&&!m.self){
        side.append(button('打开精灵背包','party-primary',()=>{
          if(!present(v)||v.busy||!root.BoxCompanions?.openSpirits||root.BoxTravel?.active)return;
          if(!meeting(row,now(v)).live){update();return;}
          close();root.BoxGame?.stop?.();root.BoxCompanions.openSpirits(undefined,{bag:true});
          remind(row,v.account,now(v),true);
        }));
      }else if(m.live)side.append(button('再找找','party-secondary',update));
    }else{
      const pages=Math.ceil(m.peers.length/3);
      v.meetPage=Math.min(v.meetPage||0,pages-1);
      side.append(el('p','party-instruction',m.duel?'点名片选「切磋」，等对方接受邀请。':'点好友的精灵名片，选「联谊」发邀请。'));
      const chunk=m.peers.slice(3*v.meetPage,3*v.meetPage+3);
      const friends=el('div','party-pals');
      friends.dataset.size=String(chunk.length);
      for(const pet of chunk){
        const friend=button('','party-pal',()=>inspect(pet));
        friend.setAttribute('aria-label','查看 '+pet.name+' 的精灵名片');
        friend.append(art(pet),el('strong','',pet.name),el('span','','看名片'));
        friends.append(friend);
      }
      side.append(friends);
      const turn=(step,label)=>{
        const b=button(label,'party-turn',()=>{
          if(!present(v)||v.busy)return;
          v.meetPage+=step;paint(v);
        });
        b.disabled=step<0?!v.meetPage:v.meetPage===pages-1;return b;
      };
      const page=el('div','party-pals-page');
      if(pages>1)page.append(turn(-1,'上一组'),el('b','',(v.meetPage+1)+' / '+pages),turn(1,'下一组'));
      else page.append(el('span','',(m.duel?'同场对手 ':'带精灵的好友 ')+m.peers.length+' 人'),button('刷新','party-turn',update));
      side.append(page);
    }
    side.append(el('small','',m.duel?'胜方精灵得 50 经验，生命与魔法不扣。':'本机 · 每对好友每天首次各得 10 经验'));
    return side;
  }
  function leaveProps(v){
    const slot=v.props;
    if(!slot)return;
    v.props=null;clearInterval(slot.timer);slot.dispose?.();
  }
  async function openProps(v,row){
    if(!present(v)||v.busy||v.props||v.form||v.confirm||row.id!==v.selected)return;
    v.serial++;v.fetching=false;report(v,'');
    const slot=v.props={epoch:root.BoxOnline?.sceneEpoch};
    const wall=Date.now(),start=now(v),time=()=>Math.max(now(v),start+Date.now()-wall);
    const finish=slot.finish=text=>{
      if(v.props!==slot)return;
      leaveProps(v);
      if(!present(v)){if(view===v)close();return;}
      read(v);
      if(text)report(v,text,true);
      v.exit.focus({preventScroll:true});
    };
    function active(){
      if(v.props!==slot)return false;
      if(!present(v)||document.hidden||root.BoxTravel?.active){close();return false;}
      const p=profile(),online=root.BoxOnline,t=time();
      const owner=row.kind==='private'?row.host.account:'';
      if(t<row.start||t>=row.end){finish('已过开场时段，请重新查看派对。');return false;}
      if(!slot.epoch||slot.epoch!==online?.sceneEpoch||!atVenue(row)||online.room.teamId!=null||
         p.scene!==row.scene||p.server!==row.server||p.visitTeamId!=null||
         (p.visitOwner||(owner?p.account:''))!==owner||v.data?.selected?.id!==row.id||
         !row.checked||!row.joined||!v.data.selected.checked){
        finish('场地或签到状态有变化，请回现场重新查看。');return false;
      }
      return true;
    }
    if(!active())return;
    slot.timer=setInterval(active,250);
    const wait=el('div','party-detail'),cancel=button('返回签到卡','party-secondary',()=>finish());
    wait.append(el('h2','','正在打开派对道具…'),cancel);v.body.replaceChildren(wait);cancel.focus();
    try{
      await root.BoxSceneLoading.preparePartyProps();
      if(!active())return;
      slot.dispose=root.BoxPartyProps.mount({body:v.body,el,button,row,account:v.account,
        serverTime:v.data.serverTime,time,active,finish});
    }catch{if(active())finish('派对道具暂时无法打开，请点按钮重试。');}
  }
  function details(v,modal,row){
    const time=now(v),state=phase(row,time),here=atVenue(row);
    modal.append(el('h2','',row.title),
      el('p','party-place',row.server+' 号站台 · '+(row.kind==='private'?row.host.name+'的小家':row.place)),
      el('p','party-time',clock(row.start,time)+'—'+clock(row.end,time)+'　'+state),
      el('p','party-leader','主办：'+row.host.name),
      el('p','party-sum','报名 '+row.enrolled+' 人　·　已签到 '+row.checkedCount+' 人'));
    const controls=[];
    if(v.confirm){
      modal.append(el('p','party-help','取消后不会返还今天的申请次数。'));
      const keep=button('保留派对','party-secondary',()=>{v.confirm=false;paint(v);});
      const cancel=button('确认取消','party-danger',()=>action(v,{action:'cancel',id:row.id}));
      const bar=el('div','party-actions');bar.append(keep,cancel);modal.append(bar);return;
    }
    if(row.mine&&row.start>time)controls.push(button('取消派对','party-danger',()=>{v.confirm=true;paint(v);}));
    if(!row.mine&&!row.checked)controls.push(button(row.joined?'取消报名':'我要报名','party-secondary',()=>{
      action(v,{action:row.joined?'leave':'join',id:row.id});
    }));
    if(row.checked)modal.append(el('p','party-stamped','已签到'));
    else if(here&&row.start<=time&&row.end>time)
      controls.push(button('派对签到','party-primary',()=>action(v,{action:'checkIn',id:row.id})));
    else modal.append(el('p','party-help',v.scene==='dada'?'船上可查看派对，靠岸后再出发吧。':here?'已到会场，开场后可以签到。':'开场后到现场签到。'));
    if(!here&&v.scene!=='dada'){
      const cross=row.server!==v.server;
      controls.push(button(cross?'换到 '+row.server+' 站前往':'前往派对','party-primary',()=>go(v,row)));
    }
    if(row.checked&&row.joined&&here&&row.start<=time&&time<row.end)
      controls.push(button('派对道具','party-primary',()=>openProps(v,row)));
    modal.append(actions(v,...controls));
  }
  function note(v,row,time){
    const item=button('','party-note',()=>{
      if(!present(v)||v.busy)return;
      v.serial++;v.fetching=false;v.selected=row.id;v.meetPage=0;v.data.selected=row;
      paint(v);report(v,'');read(v,v.kind,v.page,row.id,true);
    });
    item.setAttribute('aria-label',[row.title,clock(row.start,time),location(row),row.host.name].join(' '));
    const status=phase(row,time);
    item.dataset.status=status;
    if(day(row.start)!==day(time))item.classList.add('party-other-day');
    const line=(icon,txt,extra='')=>{
      const r=el('span','party-line');
      const symbol=el('i','party-icon pi-'+icon);
      symbol.setAttribute('aria-hidden','true');r.append(symbol,el('span','party-text',txt));
      if(extra)r.append(el('b','',extra));
      return r;
    };
    item.append(el('strong','',row.title),line('clock',clock(row.start,time),status),
      line('place',location(row)),line('name',row.host.name),
      line('mail',row.enrolled,row.checked?'已签到':row.mine?'我的派对':row.joined?'已报名':''));
    return item;
  }
  function board(v,panel){
    const data=v.data,head=el('div','party-head'),list=el('div','party-notes'),time=now(v);
    const left=el('div','party-remaining','你今日还可申请 ');
    left.append(el('b','',data.remaining),el('span','',' 次'+names[v.kind]));
    const create=button('我要举办','party-primary',()=>{
      if(!present(v)||v.busy||!data.remaining)return;
      v.serial++;v.fetching=false;
      v.form={topic:data.topics[0],scene:data.places[0].scene,start:0};
      paint(v);report(v,'');
    });
    create.disabled=!data.remaining;
    if(!data.remaining)create.title='今日次数已用完';
    head.append(el('h2','',names[v.kind]),left,create);
    if(data.entries.length)data.entries.forEach(row=>list.append(note(v,row,time)));
    else list.append(el('p','party-empty',v.kind==='private'?'你和好友还没有私人派对。':'还没有公共派对，来举办一场吧！'));
    const pager=el('div','party-pages');
    const turn=(n,label,text)=>{
      const b=button(text,'party-page',()=>read(v,v.kind,v.page+n,''));
      b.disabled=n<0?v.page<=1:v.page===data.pages;
      b.setAttribute('aria-label',label);return b;
    };
    pager.append(turn(-1,'上一页','◁'),el('b','',v.page+' / '+data.pages),turn(1,'下一页','▷'),
      button('刷新','party-refresh',()=>read(v,v.kind,v.page,'')));
    panel.append(head,list,pager);
  }
  function paint(v,failed=false){
    if(!present(v))return;
    const data=v.data;
    leaveProps(v);
    v.layer.dataset.kind=v.kind;
    for(const tab of v.tabs.querySelectorAll('button'))tab.setAttribute('aria-pressed',String(tab.dataset.kind===v.kind));
    v.body.replaceChildren();v.stats.replaceChildren(el('h2','','我的派对历程'));
    for(const [key,title] of [['checkIns','派对签到'],['public','举办公共'],['private','举办私人']]){
      const counter=el('span','',title);
      counter.append(el('b','',data?.counts[key]??'—'),el('span','','次'));v.stats.append(counter);
    }
    v.here=!!(data?.selected&&v.selected&&atVenue(data.selected));
    if(!data){
      v.body.append(failed?button('重新读取','party-retry party-primary',()=>read(v)):el('p','party-empty','正在打开派对板…'));
    }else if(v.form||v.selected&&data.selected){
      const modal=el('div','party-detail');
      if(v.form)hostForm(v,modal);else details(v,modal,data.selected);
      if(!v.form&&!v.confirm&&gathering(data.selected)){
        const sheet=el('div','party-meeting');
        sheet.append(modal,meetPanel(v,data.selected));v.body.append(sheet);
      }else v.body.append(modal);
    }else board(v,v.body);
  }
  function keydown(v,event){
    if(view!==v)return;
    if(event.key==='Escape'){
      event.preventDefault();event.stopPropagation();
      if(v.props){v.props.finish();return;}
      if(v.busy||!v.form&&!v.selected)close();
      else if(v.confirm){v.confirm=false;paint(v);}else back(v);
    }else if(event.key==='Tab'){
      const focusable=Array.from(v.layer.querySelectorAll('button:not(:disabled),select:not(:disabled)'));
      if(!focusable.length)return;
      const i=focusable.indexOf(document.activeElement);
      if(i<0||event.shiftKey&&i===0||!event.shiftKey&&i===focusable.length-1){
        event.preventDefault();focusable[event.shiftKey?focusable.length-1:0].focus({preventScroll:true});
      }
    }
  }
  function open(kind='public',id=''){
    const p=profile();
    if(!p?.account||!Object.hasOwn(names,kind)||root.BoxTravel?.active||!root.BoxGame)return false;
    if(view?.busy)return false;
    root.BoxGame.closePanels?.();close();
    const layer=el('section','party-layer'),paper=el('div','party-paper'),body=el('div','party-board');
    const tabs=el('div','party-tabs'),stats=el('div','party-stats'),notice=el('div','party-notice');
    const exit=button('×','party-close',close);
    exit.setAttribute('aria-label','关闭派对');
    layer.setAttribute('role','dialog');layer.setAttribute('aria-label','派对');layer.setAttribute('aria-modal','true');
    notice.hidden=true;notice.setAttribute('role','status');
    const v={layer,body,tabs,stats,exit,notice,kind,account:p.account,server:p.server,scene:scene(),serial:0,page:1,selected:id,busy:false};
    view=v;
    if(reminder)reminder.node.hidden=true;
    const title=el('h1','party-title');
    title.append(el('span','','派'),el('span','','对'));
    for(const [key,label] of Object.entries(names)){
      const tab=button(label,'party-tab',()=>{
        if(!present(v)||v.busy)return;
        v.form=null;v.confirm=false;read(v,key,1,'');
      });
      tab.dataset.kind=key;tabs.append(tab);
    }
    paper.append(title,stats,tabs,body,notice,exit);
    layer.append(paper);document.body.append(layer);
    layer.addEventListener('click',e=>e.stopPropagation());
    layer.addEventListener('keydown',event=>keydown(v,event));
    exit.focus({preventScroll:true});
    read(v,kind,1,id);
    v.timer=setInterval(()=>{
      if(!present(v)){if(view===v)close();return;}
      if(!v.props&&!document.hidden&&!v.fetching&&!v.busy&&!v.confirm&&!v.form&&v.data)read(v,v.kind,v.page,v.selected,true);
    },6000);
    return true;
  }
  entry?.addEventListener('click',event=>{event.stopPropagation();open();});
  root.addEventListener('box:profile',()=>{
    if(view&&!present(view))close();
    if(reminder&&reminder.account!==profile()?.account)clearReminder();
  });
  root.addEventListener('box:scenechange',()=>{if(view?.props)close();});
  document.addEventListener?.('visibilitychange',()=>{if(document.hidden&&view?.props)close();});
  root.addEventListener('box:scenechanged',()=>{if(view)close();});
  for(const event of ['box:logout','pagehide'])root.addEventListener(event,()=>{close();clearReminder();memo.clear();});
  root.BoxParty={open,close,get visible(){return Boolean(view);}};
})(window);
