/* Episode 1 47:48–49:10: hall directory, real membership, battle receipts and relic growth.
 * Creation/approval administration completes the missing backend workflow;
 * it does not claim to reproduce unseen battle or equipment gameplay. */
(function(root){
  'use strict';
  let initialized=false,options={},catalog=null,catalogPromise=null,layer=null,panel=null,overlay=null,list=null,selected=null;
  let query='',draft='',page=1,notice='',busy=false,epoch=0,readVersion=0,returnFocus=null,poll=0,mode='directory';
  let currentRoom=null,roomVersion=0;
  let openedAccount='',growthData=null,chatData=null,chatDraft='',addonVersion=0,addonPoll=0,pendingGrowth=null,pendingChat=null;
  let combatScript=null;
  const $=s=>document.querySelector(s),make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=String(text);return el;};
  const account=()=>String(root.BoxAPI?.getProfile?.()?.account||'');
  const stop=e=>e.stopPropagation();
  const errorText=e=>e?.message||'堂花名册暂时没有连接成功，请重试';
  function button(cls,label,fn){const el=make('button',cls,label);el.type='button';el.addEventListener('click',e=>{e.stopPropagation();if(!el.disabled)fn(e);});return el;}
  function status(value,error=false){notice=String(value||'');const el=panel?.querySelector('.teams-status');if(el){el.textContent=notice;el.setAttribute('role',error?'alert':'status');}}
  function closeOverlay(){overlay?.remove();overlay=null;if(panel)panel.inert=false;}
  function close(){epoch++;readVersion++;addonVersion++;busy=false;growthData=null;chatData=null;chatDraft='';pendingGrowth=null;pendingChat=null;closeOverlay();layer?.remove();layer=null;panel=null;mode='directory';notice='';if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});returnFocus=null;}
  function catalogLoad(){if(catalog)return Promise.resolve(catalog);if(!catalogPromise)catalogPromise=root.BoxAPI.request('/api/teams/catalog',{adoptProfile:false}).then(data=>{if(!data.rules||!data.source)throw Error('堂目录未完整载入');catalog=data;return data;}).catch(e=>{catalogPromise=null;throw e;});return catalogPromise;}
  async function select(id){const generation=epoch,version=++readVersion;status('正在查看……');try{const data=await root.BoxAPI.request('/api/teams/'+id,{adoptProfile:false});if(generation!==epoch||version!==readVersion||!layer||account()!==openedAccount)return;selected=data.team;notice='';render();panel.querySelector('.teams-grid [aria-pressed=true]')?.focus({preventScroll:true});}catch(e){if(generation===epoch&&version===readVersion)status(errorText(e),true);}}
  async function refresh({quiet=false}={}){
    if(!layer)return null;
    const canShow=()=>layer&&generation===epoch&&version===readVersion&&openedAccount===account()&&(!quiet||mayPoll());
    const generation=epoch,version=++readVersion;const data=await root.BoxAPI.request('/api/teams?query='+encodeURIComponent(query)+'&page='+page,{adoptProfile:false});if(!canShow())return null;
    const id=mode==='manage'&&data.membership?data.membership.id:selected&&data.teams.some(t=>t.id===selected.id)?selected.id:data.teams[0]?.id;
    let team=null;
    if(id){const detail=await root.BoxAPI.request('/api/teams/'+id,{adoptProfile:false});if(!canShow())return null;team=detail.team;}
    if(quiet&&list&&JSON.stringify([list.page,list.query,list.teams,list.membership,list.total,selected])===JSON.stringify([data.page,data.query,data.teams,data.membership,data.total,team]))return list;
    if(list?.membership?.id!==data.membership?.id){
      chatData=null;chatDraft='';pendingChat=null;growthData=null;pendingGrowth=null;
    }
    selected=team;list=data;page=data.page;notice='';render();return list;
  }
  async function action(body,{confirmSuccess=false}={}){
    if(busy)return false;const generation=epoch;readVersion++;busy=true;status('正在保存……');lock();
    try{
      const data=await root.BoxAPI.request('/api/teams/action',{method:'POST',body,adoptProfile:false});
      if(generation!==epoch||!layer||account()!==openedAccount)return true;
      if(data.profile?.account!==openedAccount)throw Error('堂操作账号已改变，请重新打开');root.BoxAPI.adopt?.(data.profile);
      if(data.revokedRoom&&currentRoom?.teamId===data.revokedRoom.teamId)clearRoom();
      selected=data.team||null;closeOverlay();busy=false;
      if(mode==='residence'&&body.action==='announcement'){
        if(selected?.id!==currentRoom?.teamId||selected.owner?.account!==openedAccount){close();return false;}
        list={...list,teams:[selected],membership:data.membership};render();
      }else await refresh();
      if(generation!==epoch||!layer)return true;
      status(data.message||'已保存');if(confirmSuccess)messageDialog(data.message||'申请成功，请耐心等待！');return true;
    }catch(e){if(generation===epoch&&layer){status(errorText(e),true);const own=overlay?.querySelector('.teams-dialog-error');if(own)own.textContent=errorText(e);}return false;}
    finally{if(generation===epoch){busy=false;lock();}}
  }
  function lock(){if(!layer)return;layer.setAttribute('aria-busy',String(busy));for(const el of layer.querySelectorAll('button'))el.disabled=busy||el.dataset.unavailable==='true';}
  function unavailable(el,value){el.dataset.unavailable=value?'true':'false';el.disabled=busy||value;return el;}
  function dialog(title){closeOverlay();panel.inert=true;overlay=make('div','teams-overlay');const box=make('section','teams-dialog');box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',title);box.append(make('h3','teams-dialog-title',title));overlay.append(box);layer.append(overlay);return box;}
  function dialogButtons(box,submit,label='确定'){const actions=make('div','teams-dialog-actions');actions.append(button('teams-button',label,submit),button('teams-button secondary','取消',()=>{if(!busy)closeOverlay();}));box.append(make('p','teams-dialog-error'),actions);actions.querySelector('button')?.focus({preventScroll:true});}
  function messageDialog(message){const box=dialog('申请已发送');box.className+=' teams-applied';box.append(make('p','teams-confirm-text',message));const ok=button('teams-button','确定',closeOverlay);box.append(ok);ok.focus({preventScroll:true});}
  function createDialog(){if(list?.membership){status('你已经有自己的堂了');return;}const box=dialog('我要建堂'),label=make('label','teams-label','堂名'),input=make('input','teams-input'),label2=make('label','teams-label','堂公告'),area=make('textarea','teams-textarea');label.htmlFor='newTeamName';input.id='newTeamName';input.maxLength=24;label2.htmlFor='newTeamAnnouncement';area.id='newTeamAnnouncement';area.maxLength=320;box.append(label,input,label2,area,make('p','teams-rule','免费建堂；每个盒子只能加入一个堂。'));dialogButtons(box,()=>action({action:'create',name:input.value,announcement:area.value}),'创建');input.focus({preventScroll:true});}
  function confirmDialog(title,message,fn){const box=dialog(title);box.append(make('p','teams-confirm-text',message));dialogButtons(box,fn);}
  function announcementDialog(){const box=dialog('修改堂公告'),area=make('textarea','teams-textarea');area.value=selected?.announcement||'';area.setAttribute('aria-label','堂公告');box.append(area);dialogButtons(box,()=>action({action:'announcement',text:area.value}),'保存');area.focus({preventScroll:true});}
  function verifiedRoom(value,{owner,teamId}={}){if(!value||value.scene!=='tang'||typeof value.owner!=='string'||!/^\d{1,9}$/.test(value.owner)||!Number.isSafeInteger(value.teamId)||value.teamId<1||value.roomKey!=='team:'+value.teamId||(owner!==undefined&&value.owner!==owner)||(teamId!==undefined&&value.teamId!==teamId))throw Error('堂驻地资料已失效，请重新选择');return {scene:'tang',owner:value.owner,teamId:value.teamId,roomKey:value.roomKey,name:String(value.name||'堂驻地')};}
  function clearRoom(){roomVersion++;currentRoom=null;}
  function ownerForScene(scene){return ['tang','hmos'].includes(scene)&&currentRoom?currentRoom.owner:'';}
  async function restoreRoom(profile=root.BoxAPI?.getProfile?.(),{enter=false}={}){
    if(!['tang','hmos'].includes(profile?.scene)){clearRoom();return null;}
    const owner=profile.visitOwner,teamId=profile.visitTeamId;if(typeof owner!=='string'||!/^\d{1,9}$/.test(owner)||(teamId!==undefined&&(!Number.isSafeInteger(teamId)||teamId<1))){clearRoom();throw Error('保存的堂驻地资料无效，请重新选择');}
    const version=++roomVersion;currentRoom=null;
    try{const data=await root.BoxAPI.request('/api/teams/room?owner='+encodeURIComponent(owner)+(teamId!==undefined?'&teamId='+teamId:''),{adoptProfile:false});if(version!==roomVersion)return null;const room=verifiedRoom(data.room,{owner,teamId});currentRoom=room;
      if(enter){if(typeof options.onVisit!=='function')throw Error('堂驻地入口正在连接，请稍后重试');if(await options.onVisit({...room,scene:profile.scene})===false)throw Error('堂驻地切换已取消，请重试');}return version===roomVersion?{...room}:null;
    }catch(error){if(version===roomVersion)currentRoom=null;throw error;}
  }
  async function visit(id=selected?.id,isCurrent){if(busy||!id)return false;const generation=epoch,version=++roomVersion,previous=currentRoom;busy=true;lock();try{const data=await root.BoxAPI.request('/api/teams/'+id,{adoptProfile:false});if(generation!==epoch||version!==roomVersion||typeof isCurrent==='function'&&!isCurrent())return false;if(typeof options.onVisit!=='function')throw Error('堂驻地入口正在连接，请稍后重试');const room=verifiedRoom({...data.team.room,name:data.team.name},{teamId:id});currentRoom=room;if(await options.onVisit({...room})===false)throw Error('堂驻地切换已取消，请重试');if(version!==roomVersion)return false;if(generation===epoch)close();return true;}catch(e){if(version===roomVersion)currentRoom=previous;if(generation===epoch&&version===roomVersion)status(errorText(e),true);return false;}finally{if(generation===epoch){busy=false;lock();}}}
  function showMyTeam(){if(list?.membership){mode='manage';select(list.membership.id);}else status('先选择一个堂申请加入，或点击“我要建堂”。');}
  function directory(){
    mode='directory';addonVersion++;notice='';render();
    refresh().catch(err=>status(errorText(err),true));
  }
  function mayPoll(){
    return layer&&!overlay&&!busy&&!document.hidden&&['directory','manage'].includes(mode)&&
      document.activeElement!==panel?.querySelector('.teams-search-input')&&!$('.social-card-overlay');
  }
  function help(){
    const box=dialog('堂花名册');
    const rules=['选堂徽查看堂主、堂战、堂器和公告。点击堂主的名字可查看名片。','申请加入要等待审批，也可以取消申请。点「去堂驻地」可以先去看看。',...(catalog?.rules?.reconstructed||[])];
    for(const line of rules)box.append(make('p','teams-rule',line));
    const ok=button('teams-button','确定',closeOverlay);box.append(ok);ok.focus({preventScroll:true});
  }
  const relicKinds=['wuxing','whisk','sword','staff','ring','fan'];
  function relicIcon(kind){
    const icon=make('i','teams-relic-icon');icon.setAttribute('aria-hidden','true');
    if(relicKinds.includes(kind))icon.style.backgroundImage='url("team-combat-assets/directory.svg#'+kind+'")';
    return icon;
  }
  function relicStatus(team){
    const level=make('div','teams-level'),recorded=relicKinds.includes(team.relicKind)&&team.relicName;
    const name=recorded?'Lv '+team.relicLevel+' '+team.relicName:'尚未选定堂器';
    level.append(relicIcon(team.relicKind),make('span','teams-level-text',name));
    const bar=make('span','teams-level-bar'),fill=make('i'),xp=Number(team.experience)||0,required=Number(team.experienceRequired)||0;
    const pct=team.relicMaxed?100:required>0?Math.min(100,Math.max(0,xp/required*100)):0;
    const label=team.relicMaxed?'满级':xp+' / '+(required||'—');
    fill.style.width=pct+'%';bar.append(fill,make('span','teams-xp',label));bar.setAttribute('role','progressbar');
    bar.setAttribute('aria-label','堂器成长');bar.setAttribute('aria-valuenow',String(Math.round(pct)));
    bar.setAttribute('aria-valuetext',label);level.title=name+' · 成长 '+label;level.append(bar);return level;
  }
  function badge(team,click){
    const el=click?button('teams-badge',team.emblem,click):make('span','teams-badge',team.emblem);
    el.title=team.name;el.setAttribute('aria-label',team.name);
    if(click)el.setAttribute('aria-pressed',String(selected?.id===team.id));
    el.dataset.id=String(team.id);el.append(make('i','teams-gem gem-a'),make('i','teams-gem gem-b'),make('i','teams-gem gem-c'),make('i','teams-gem gem-d'));return el;
  }
  function renderDetail(){const box=make('section','teams-detail');box.setAttribute('aria-label','堂详情');if(!selected){if(list)box.append(make('p','teams-empty-detail',list?.total?'请选择一个堂':'还没有找到堂，试试其他名字吧。'));return box;}
    const head=make('div','teams-detail-head'),identity=make('div','teams-identity'),name=make('h3','teams-name',selected.name);
    name.title=selected.name;
    const owner=selected.owner,person=make('p','','堂主人：');
    const link=typeof root.BoxSocial?.openCard==='function'&&owner.account
      ?button('teams-owner',owner.name,()=>root.BoxSocial.openCard(owner.account)):make('span','',owner.name);
    link.title=owner.name;person.append(link);identity.append(name,make('p','','堂人数：'+selected.memberCount+'/'+selected.maxMembers),person,make('p','teams-hall-level','堂等级：'+selected.level));
    head.append(badge(selected),identity);box.append(head);
    const battle=selected.battle,numbers=make('p','teams-battle');
    for(const [label,val] of [['胜率',battle.winRate+'%'],['胜',battle.wins],['负',battle.losses],['平',battle.draws]])
      numbers.append(make('span','',label+'：'+val));
    box.append(make('h4','teams-detail-label','· 堂战 ·'),numbers,make('h4','teams-detail-label','· 堂器 ·'),relicStatus(selected),
      make('h4','teams-detail-label','· 堂公告 ·'),make('p','teams-announcement',selected.announcement||'暂无公告'));
    const actions=make('div','teams-detail-actions');let join;
    if(selected.relation==='pending')join=button('teams-button','取消申请',()=>action({action:'cancel',requestId:selected.requestId}));
    else if(selected.relation==='owner'||selected.relation==='member')join=button('teams-button','我的堂',showMyTeam);
    else {join=button('teams-button','申请加入',()=>action({action:'apply',teamId:selected.id},{confirmSuccess:true}));unavailable(join,!selected.canApply);}
    actions.append(join,button('teams-button','去堂驻地',()=>visit()));box.append(actions);return box;
  }
  function renderManage(){const body=make('div','teams-management');body.append(button('teams-button teams-back','返回花名册',directory),make('h3','',selected?.name||'我的堂'));if(!selected)return body;
    const owner=selected.relation==='owner',deputy=selected.members?.some(m=>m.account===account()&&m.rank==='deputy');const members=make('div','teams-member-list');members.append(make('h4','','堂成员 '+selected.memberCount+'/'+selected.maxMembers));for(const person of selected.members||[]){const row=make('div','teams-member');row.append(make('span','',person.name+'（'+person.account+'）'+(person.role==='owner'?'　堂主':'')));if(owner&&person.account!==account())row.append(button('teams-small-button','移除',()=>confirmDialog('移除成员','确定让'+person.name+'退出这个堂吗？',()=>action({action:'kick',target:person.account}))));members.append(row);}body.append(members);
    if(owner||deputy){const requests=make('div','teams-requests');requests.append(make('h4','','入堂申请'));if(!selected.applications?.length)requests.append(make('p','','暂时没有新的申请'));for(const req of selected.applications||[]){const row=make('div','teams-request');row.append(make('span','',req.applicant.name+'（'+req.applicant.account+'）'),button('teams-small-button','同意',()=>action({action:'respond',requestId:req.id,decision:'accept'})),button('teams-small-button secondary','拒绝',()=>action({action:'respond',requestId:req.id,decision:'reject'})));requests.append(row);}body.append(requests);}
    const tools=make('div','teams-manage-tools');if(owner){const tokenOwned=root.BoxAPI?.getProfile?.()?.inventory?.items?.some(row=>Array.isArray(row)&&String(row[1])==='12132');tools.append(button('teams-button','修改公告',announcementDialog),unavailable(button('teams-button','散堂令 · 1币',()=>confirmDialog('购买散堂令','花费1盒币购买一枚散堂令，用于解散自己的堂。',()=>action({action:'buyDisbandToken'}))),!!tokenOwned),button('teams-button danger','解散堂',()=>confirmDialog('解散堂','需要消耗一枚散堂令。解散后堂成员和申请将清除，驻地会关闭，确定吗？',()=>action({action:'disband',confirmed:true}))));}else {if(deputy)tools.append(button('teams-button','修改公告',announcementDialog));tools.append(button('teams-button','退出堂',()=>confirmDialog('退出堂','确定退出这个堂吗？',()=>action({action:'leave'}))));}tools.append(button('teams-button','去堂驻地',()=>visit()));body.append(tools);return body;
  }
  const hallStops=['tangFlag','tangNotice','tangTreasury','tangCombat','tangWeapon','tangBattle','tangReport','tangDen'];
  let bulletin=null;
  function renderResidence(){
    const body=make('section','teams-addon-body teams-residence');
    if(!selected){body.append(make('p','',notice||'正在查看堂驻地…'));return body;}
    const team=selected,member=list.membership?.id===team.id&&['member','owner'].includes(team.relation);
    body.append(make('h3','',team.name+' · '+(bulletin?'巨蚊兽情报':('堂驻地 Lv.'+team.level))));
    const nav=make('div','residence-actions');
    if(bulletin){
      body.append(make('p','residence-news',bulletin.broadcast),
        make('p','','土鱼沟告示：每日 15:00–16:00、19:00–20:00。戴好阵营帽、备好弹药再到场。时段开始不代表已经召集。'));
      if(bulletin.serverTimeText)body.append(make('p','','情报时间（北京）：'+bulletin.serverTimeText));
      nav.append(button('teams-button','刷新情报',()=>{close();openResidence('tangReport');}));
    }else{
      body.append(make('p','residence-news',team.announcement||'堂主人还没有写公告。'),
        make('p','','堂主人：'+team.owner.name+'　 堂战：'+team.battle.wins+' 胜 / '+team.battle.draws+' 平 / '+team.battle.losses+' 负'),
        make('h4','','堂成员 '+team.memberCount+' / '+team.maxMembers));
      const people=make('div','residence-members');
      for(const m of team.members){
        const role=m.role==='owner'?'堂主':m.rank==='deputy'?'副堂主':'成员';
        const row=make('div','',role+' · ');
        row.append(root.BoxSocial?.openCard?button('teams-owner',m.name,()=>root.BoxSocial.openCard(m.account)):make('span','',m.name));
        people.append(row);
      }
      body.append(people);
      if(member){
        nav.append(button('teams-button','堂金库',()=>openAddon('growth',team.id)),
          button('teams-button','唛群',()=>openAddon('chat',team.id)),button('teams-button','堂战',openCombat));
        if(team.relation==='owner')nav.append(button('teams-button','修改公告',announcementDialog));
      }else body.append(make('p','residence-hint','你正在参观这个堂。金库、堂器、唛群、堂战和堂巨蚊洞只对本堂成员开放。'));
    }
    if(member)nav.append(button('teams-button','进堂巨蚊洞',()=>{close();openResidence('tangDen');}));
    else if(bulletin)body.append(make('p','residence-hint','堂巨蚊洞仅供本堂成员挑战，访客可以去土鱼沟选择公共洞号。'));
    nav.append(button('teams-button','打开花名册',()=>{query=draft=team.name;page=1;directory();}));
    body.append(nav);return body;
  }
  async function openResidence(id){
    const room=currentRoom;
    if(layer||!room||(root.BoxScenes?.current&&root.BoxScenes.current!=='tang'))return;
    root.BoxGame?.stop?.();
    // A visitor may belong to a different hall. Never use the directory's
    // default selection or the visitor's membership to identify this room.
    open(true);
    const t=addonTicket(),version=roomVersion;
    const current=()=>addonCurrent(t)&&room===currentRoom&&version===roomVersion;
    try{
      const [data,,report]=await Promise.all([
        root.BoxAPI.request('/api/teams/'+room.teamId,{adoptProfile:false}),catalogLoad(),
        id==='tangReport'?root.BoxAPI.request('/api/community/mosquitoes',{adoptProfile:false}):null
      ]);
      if(!current())return;
      const team=data.team;verifiedRoom(team?.room,room);
      if(team.id!==room.teamId||team.owner?.account!==room.owner||!Array.isArray(team.members))throw Error('堂驻地资料已更新，请重新进入');
      if(id==='tangReport'&&!report?.broadcast)throw Error('情报暂时没有连接，请重试');
      list={...data,teams:[team],page:1,pages:1,total:1};selected=team;bulletin=report;
      render();
      if(data.membership?.id!==room.teamId||!['member','owner'].includes(team.relation)){
        if(id==='tangDen')status('只有本堂成员能进堂巨蚊洞。也可以从土鱼沟进公共巢穴。',true);
        return;
      }
      if(id==='tangDen'){
        if(!root.BoxScenes?.navigate||!root.BoxOnline?.ready)throw Error('等驻地连接好再进洞吧。');
        // 切图器会主动关闭花名册。资源就绪时核对的是入场身份，不再依赖已关闭的面板。
        const valid=()=>room===currentRoom&&version===roomVersion&&t.account===account()&&
          root.BoxOnline?.ready&&root.BoxScenes.current==='tang';
        if(!valid())return;
        close();
        await root.BoxScenes.navigate('hmos',{beforeCommit:valid});
        return;
      }
      if(id==='tangTreasury'||id==='tangWeapon')return openAddon('growth',room.teamId);
      if(id==='tangCombat'||id==='tangBattle')return openCombat();
    }catch(e){
      if(!current())return;
      status(errorText(e),true);render();
      panel.append(button('teams-button teams-retry','重试',()=>{close();openResidence(id);}));
    }
  }
  function render(){if(!panel)return;panel.replaceChildren();const banner=make('h2','teams-banner','堂花名册');panel.append(banner,button('teams-close','×',()=>{if(!busy)close();}));
    if(mode==='residence'){panel.append(renderResidence());}
    else if(mode==='growth'){panel.append(renderGrowth());}
    else if(mode==='chat'){panel.append(renderChat());}
    else if(mode==='manage'&&selected&&['owner','member'].includes(selected.relation)){panel.append(renderManage());}
    else {mode='directory';const search=make('form','teams-search'),input=make('input','teams-search-input');input.value=draft;input.maxLength=48;input.addEventListener('input',()=>{draft=input.value;});input.placeholder='输入堂名';input.setAttribute('aria-label','输入堂名');const submit=button('teams-search-button','查找',()=>search.requestSubmit());search.append(make('span','teams-total','目前共有：'+(list?.total??'—')+'个堂'),input,submit);search.addEventListener('submit',e=>{e.preventDefault();if(busy)return;query=draft=input.value;page=1;refresh().catch(err=>status(errorText(err),true));});panel.append(search);
      const guide=button('teams-help','?',help);guide.setAttribute('aria-label','花名册帮助');panel.append(guide);
      if(list&&!list.membership)panel.append(button('teams-create','我要建堂',createDialog));else if(list)panel.append(button('teams-create','我的堂',showMyTeam));
      const grid=make('div','teams-grid');grid.setAttribute('aria-label','堂列表');for(const team of list?.teams||[])grid.append(badge(team,()=>select(team.id)));if(!list)grid.append(make('p','teams-empty','正在打开堂花名册……'));else if(!list.teams.length)grid.append(make('p','teams-empty',query?'没有找到这个堂':'还没有堂，来创建第一个堂吧！'));panel.append(grid,renderDetail());
      const paging=make('div','teams-paging'),previous=button('teams-page','‹',()=>{if(page>1){page--;refresh().catch(e=>status(errorText(e),true));}}),next=button('teams-page','›',()=>{if(page<(list?.pages||0)){page++;refresh().catch(e=>status(errorText(e),true));}});previous.setAttribute('aria-label','上一页');next.setAttribute('aria-label','下一页');unavailable(previous,page<=1);unavailable(next,page>=(list?.pages||0));paging.append(previous,make('span','',(list?.pages?page:0)+'/'+(list?.pages||0)),next);panel.append(paging);}
    const msg=make('p','teams-status',notice);msg.setAttribute('role','status');panel.append(msg);renderAddonNav();lock();
  }
  async function open(hall=false){if(!initialized)init();if(layer)return true;epoch++;const generation=epoch;openedAccount=account();returnFocus=document.activeElement;query=draft='';page=1;list=null;selected=null;notice='';busy=false;bulletin=null;mode=hall===true?'residence':'directory';
    layer=make('section','teams-layer');layer.id='teamsLayer';layer.addEventListener('pointerdown',stop);layer.addEventListener('click',stop);layer.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();if(!busy){if(overlay)closeOverlay();else close();}}else if(e.key==='Tab'){const scope=overlay||panel,items=[...scope.querySelectorAll('button,input,textarea')].filter(el=>!el.disabled);if(!items.length){e.preventDefault();return;}const index=items.indexOf(document.activeElement);if(e.shiftKey&&index<=0){e.preventDefault();items.at(-1).focus();}else if(!e.shiftKey&&index===items.length-1){e.preventDefault();items[0].focus();}}});
    panel=make('section','teams-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-label','堂花名册');panel.setAttribute('aria-modal','true');panel.tabIndex=-1;layer.append(panel);($('#mapContainer')||document.body).append(layer);render();panel.focus({preventScroll:true});
    if(hall===true)return true;
    try{await Promise.all([catalogLoad(),refresh()]);if(generation!==epoch||!layer)return false;render();return true;}catch(e){if(generation===epoch&&panel){status(errorText(e),true);panel.append(button('teams-button teams-retry','重试',()=>{close();open();}));}return false;}
  }
  function handleHotspot(id){if(hallStops.includes(id)){openResidence(id);return true;}if(['coster','coster_xm','teamList','tangList','tangMember','kuntaMemberList','app_516','createTang','app_517'].includes(String(id))){open().then(()=>{if(['createTang','app_517'].includes(String(id))&&layer)createDialog();});return true;}return false;}
  function addonTicket(){return {epoch,account:openedAccount,mode,version:++addonVersion};}
  function addonCurrent(t){return !!layer&&t.epoch===epoch&&t.account===openedAccount&&account()===t.account&&t.mode===mode&&t.version===addonVersion;}
  function openCombat(isCurrent){if(root.BoxTeamCombat)return root.BoxTeamCombat.open();const generation=epoch,who=account();if(!combatScript)combatScript=new Promise((resolve,reject)=>{const script=make('script');script.src='/legacy/team-combat-assets/client.js?v=video-794';script.addEventListener('load',()=>root.BoxTeamCombat?resolve(root.BoxTeamCombat):reject(Error('堂战模块未载入')));script.addEventListener('error',()=>reject(Error('堂战模块未连接成功')));document.body.append(script);}).catch(error=>{combatScript=null;throw error;});return combatScript.then(mod=>generation===epoch&&who===account()&&(typeof isCurrent!=='function'||isCurrent())?mod.open():false).catch(error=>{if(generation===epoch&&who===account())status(errorText(error),true);return false;});}
  function renderAddonNav(){layer?.querySelector('.teams-addon-nav')?.remove();if(mode==='residence'||!list?.membership)return;const nav=make('nav','teams-addon-nav');nav.setAttribute('aria-label','我的堂功能');nav.append(button('teams-small-button','堂成长 / 俸禄',()=>openAddon('growth')),button('teams-small-button','唛群 · 堂群聊',()=>openAddon('chat')),button('teams-small-button','堂战 / 年兽',openCombat));layer.append(nav);}
  async function openAddon(kind,expectedTeamId){
    const who=account();
    if(!layer&&!(await open()))return false;
    if(!layer||who!==account()||openedAccount!==who||overlay||busy)return false;
    if(!list?.membership){status('请先加入一个堂。');return false;}
    // The player may have changed halls after the notebook was opened.
    if(expectedTeamId!==undefined&&expectedTeamId!==list.membership.id){
      status('唛群已经变化，请重新打开好友名单。',true);return false;
    }
    readVersion++;mode=kind;growthData=null;chatData=null;notice='正在读取本堂资料…';render();
    return updateAddon();
  }
  async function updateAddon(forceBottom=false){
    if(!layer||!['growth','chat'].includes(mode)||busy)return false;const t=addonTicket();
    try{const data=await root.BoxAPI.request(t.mode==='growth'?'/api/teams/growth':'/api/teams/chat?teamId='+list.membership.id,{adoptProfile:false});if(!addonCurrent(t))return false;
      if(t.mode==='growth'){if(!data.growth||data.profile?.account!==openedAccount||data.growth.teamId!==list.membership.id)throw Object.assign(Error('你已不在这个堂，请重新打开花名册'),{code:'TEAM_MEMBERSHIP_REQUIRED'});growthData=data.growth;if(!panel.querySelector('.teams-growth'))render();else if(!pendingGrowth&&!document.activeElement?.matches?.('input,textarea,select'))render();}
      else {if(data.owner?.account!==openedAccount||data.team?.id!==list.membership.id)throw Error('堂群聊身份已改变');chatData=data;if(!panel.querySelector('.teams-chat'))render();paintChat(forceBottom);}
      status('');return true;
    }catch(e){if(addonCurrent(t)){status(errorText(e),true);if(e.code==='TEAM_MEMBERSHIP_REQUIRED'){growthData=null;chatData=null;pendingGrowth=null;pendingChat=null;chatDraft='';mode='directory';await refresh();status(errorText(e),true);}}return false;}
  }
  async function growthAction(action,args={},retry=false){
    if(busy||!growthData||mode!=='growth'||account()!==openedAccount)return false;
    if(pendingGrowth&&!retry){status('请先重试确认上一笔操作。',true);return false;}
    if(!pendingGrowth)pendingGrowth={action,version:growthData.rules.version,requestId:root.crypto.randomUUID(),teamId:growthData.teamId,expectedRevision:growthData.revision,...args};
    const t=addonTicket(),body=pendingGrowth;busy=true;lock();status('正在保存…');
    try{const data=await root.BoxAPI.request('/api/teams/growth/action',{method:'POST',body,adoptProfile:false});if(!addonCurrent(t))return false;if(data.profile?.account!==openedAccount||data.operation?.requestId!==body.requestId||data.operation?.teamId!==body.teamId||data.growth?.teamId!==body.teamId)throw Error('堂成长回执无效');pendingGrowth=null;growthData=data.growth;root.BoxAPI.adopt?.(data.profile);closeOverlay();busy=false;render();status('已保存：'+({donate:'捐赠',upLevel:'堂级提升',upBadge:'堂徽提升',upRelic:'堂器提升',setRelic:'选定堂器',setRank:'官职任免',salary:'领取俸禄'}[body.action]||body.action));return true;
    }catch(e){if(addonCurrent(t)){if(e.status>=400&&e.status<500)pendingGrowth=null;busy=false;render();status(errorText(e),true);if(!pendingGrowth)void updateAddon();}return false;}
    finally{if(t.epoch===epoch){busy=false;lock();}}
  }
  function renderGrowth(){
    const box=make('section','teams-growth teams-addon-body');box.append(button('teams-button teams-addon-back','返回花名册',directory),make('h3','','本堂成长与俸禄'));
    if(!growthData){box.append(make('p','','正在读取真实堂资料…'),button('teams-button','重试读取',()=>updateAddon()));return box;}
    const g=growthData,allowed=g.permissions.inResidence,blocked=!allowed||!!pendingGrowth;box.append(make('p','teams-growth-summary',g.teamName+'　堂级 '+g.level+'　堂徽 '+g.badgeLevel+'　堂金币 '+g.gold),make('p','','我的官职：'+g.rankName+'　本堂累计贡献 '+g.contribution+'（今天 '+g.dailyContribution+'/'+g.rules.maxDailyContribution+'）'));
    if(g.onlineContribution)box.append(make('p','teams-growth-note','本次入堂今日已核实在线 '+Math.floor(g.onlineContribution.onlineMs/60000)+' 分钟；每30分钟贡献+1，与捐赠、堂战合计每天最多10点。'));
    if(!allowed)box.append(make('p','teams-growth-warning','请进入本堂驻地后捐赠、升级和领取俸禄。'),button('teams-button','去本堂驻地',()=>visit(g.teamId)));
    const controls=make('div','teams-growth-controls'),amount=make('input','teams-input teams-donation');amount.type='number';amount.min=g.rules.minDonation;amount.max=g.rules.maxDonation;amount.step='100';amount.value='1000';amount.setAttribute('aria-label','捐赠盒币数量');controls.append(amount,unavailable(button('teams-button','捐赠堂金币',()=>growthAction('donate',{amount:Number(amount.value)})),blocked));
    const upgrade=(action,label,cost,currency,ownerOnly,maxed=false)=>unavailable(button('teams-button',label+(maxed?'（满级）':'（'+cost+currency+'）'),()=>confirmDialog(label,'确认花费 '+cost+currency+'？',()=>growthAction(action))),blocked||maxed||ownerOnly&&!g.permissions.owner);
    controls.append(upgrade('upLevel','升堂级',g.costs.level,'堂金币',true,g.costs.level===null),upgrade('upBadge','升堂徽',g.costs.badge,'盒币',false,g.costs.badge===null));box.append(controls);
    const relic=g.relics.find(r=>r.id===g.relicKind);box.append(relicStatus({relicKind:g.relicKind,relicName:relic?.name,relicLevel:g.relicLevel,experience:g.relicXp,experienceRequired:g.costs.relicXp,relicMaxed:g.costs.relic===null}),make('p','','成长 '+g.relicXp+' / '+g.costs.relicXp+'；捐赠1堂金币增加1点成长。'));
    if(!relic){const picks=make('div','teams-relic-choices');for(const r of g.relics){const choice=button('teams-small-button',r.name,()=>confirmDialog('选定堂器','选定'+r.name+'后不能更换。',()=>growthAction('setRelic',{kind:r.id})));choice.append(relicIcon(r.id));picks.append(unavailable(choice,blocked||!g.permissions.owner));}box.append(picks);}else box.append(upgrade('upRelic','升堂器',g.costs.relic,'堂金币',true,g.costs.relic===null));
    box.append(make('p','teams-growth-note','到“堂战 / 年兽”选择携带堂器，可在本堂战斗使用。'));
    box.append(unavailable(button('teams-button',g.salary.claimed?'今日俸禄已领':'领取俸禄（'+g.salary.coins+'盒币）',()=>growthAction('salary')),blocked||g.salary.claimed),make('p','teams-growth-note','每日一次，俸禄为所示盒币。'));
    const members=make('div','teams-growth-members');for(const person of g.members){const row=make('div','teams-growth-member');row.append(make('span','',person.name+'　'+person.rankName+'　贡献'+person.contribution));if(g.permissions.owner&&person.rank!=='owner'){const select=make('select','teams-rank-select');select.setAttribute('aria-label',person.name+'的官职');for(const [rank,name]of [['member','堂众'],['guard','百夫长'],['elder','长老'],['deputy','副堂主']]){const option=make('option','',name);option.value=rank;option.selected=person.rank===rank;select.append(option);}select.disabled=blocked;row.append(select,unavailable(button('teams-small-button','任免',()=>growthAction('setRank',{target:person.account,rank:select.value})),blocked));}members.append(row);}box.append(make('h4','','成员官职'),members);
    if(pendingGrowth)box.append(button('teams-button','重试确认上次操作',()=>growthAction(null,{},true)));
    const rules=make('details','teams-growth-rules');rules.append(make('summary','','查看本地成长规则与来源边界'));for(const line of g.rules.reconstructed)rules.append(make('p','',line));box.append(rules);return box;
  }
  function renderChat(){const box=make('section','teams-chat teams-addon-body');box.append(button('teams-button teams-addon-back','返回花名册',directory),make('h3','','唛群 · '+(chatData?.team.name||list?.membership?.name||'本堂')));const messages=make('div','teams-chat-messages');messages.setAttribute('role','log');messages.setAttribute('aria-live','polite');box.append(messages);const form=make('form','teams-chat-form'),input=make('textarea','teams-chat-input');input.value=chatDraft;input.maxLength=240;input.setAttribute('aria-label','发送给本堂全部成员的消息');input.placeholder='全体堂成员共享，可在不同场景聊天';input.addEventListener('input',()=>chatDraft=input.value);const send=button('teams-button','发送',()=>form.requestSubmit());form.append(input,send);form.addEventListener('submit',e=>{e.preventDefault();void sendChat();});box.append(form);if(pendingChat)box.append(button('teams-small-button','重试上次消息',()=>sendChat(true)));return box;}
  function paintChat(forceBottom=false){
    const log=panel?.querySelector('.teams-chat-messages');if(!log||!chatData)return;const stick=forceBottom||!log.childNodes.length||log.scrollHeight-log.scrollTop-log.clientHeight<48,top=log.scrollTop;log.replaceChildren();for(const message of chatData.messages){const row=make('p','teams-chat-message');row.append(make('strong','',message.sender.name+'（'+message.sender.account+'） '),make('span','',message.text));log.append(row);}if(!chatData.messages.length)log.append(make('p','teams-chat-empty','本堂还没有消息。'));if(stick)log.scrollTop=log.scrollHeight;else log.scrollTop=top;
    const last=chatData.messages.at(-1);
    if(stick&&last&&last.id>chatData.throughId){
      const t={epoch,account:openedAccount,teamId:chatData.team.id};
      void root.BoxAPI.request('/api/teams/chat/read',{method:'POST',body:{teamId:t.teamId,throughId:last.id},adoptProfile:false}).then(data=>{
        if(t.epoch!==epoch||account()!==t.account||chatData?.team.id!==t.teamId||data.teamId!==t.teamId)return;
        if(Number.isSafeInteger(data.throughId)&&data.throughId>=chatData.throughId){
          chatData.throughId=data.throughId;chatData.unread=data.unread;
        }
      }).catch(()=>{});
    }
  }
  async function sendChat(retry=false){
    if(busy||!chatData||mode!=='chat'||account()!==openedAccount)return false;
    if(pendingChat&&!retry){status('请先重试确认上一句消息。',true);return false;}if(!pendingChat){const text=chatDraft.normalize('NFC').trim();if(!text)return false;pendingChat={teamId:chatData.team.id,requestId:root.crypto.randomUUID(),text};}
    const t=addonTicket(),body=pendingChat;busy=true;lock();
    try{const data=await root.BoxAPI.request('/api/teams/chat/send',{method:'POST',body,adoptProfile:false});if(!addonCurrent(t))return false;if(data.message?.teamId!==body.teamId||data.message?.requestId!==body.requestId||data.message?.sender.account!==openedAccount)throw Error('堂群消息回执无效');pendingChat=null;chatDraft='';busy=false;render();await updateAddon(true);return true;}
    catch(e){if(addonCurrent(t)){if(e.status>=400&&e.status<500)pendingChat=null;busy=false;render();paintChat();status(errorText(e),true);}return false;}
    finally{if(t.epoch===epoch){busy=false;lock();}}
  }
  function onAccount(){if(layer&&openedAccount&&account()!==openedAccount)close();}
  function onScene(event){if(mode!=='chat')close();const scene=event?.detail?.id||root.BoxScenes?.current||root.BoxAPI?.getProfile?.()?.scene;if(scene&&!['tang','hmos'].includes(scene))clearRoom();}
  function init(config={}){options={...options,...config};if(initialized)return root.BoxTeams;initialized=true;root.addEventListener('box:scenechanged',onScene);root.addEventListener('box:profile',onAccount);root.addEventListener('box:accountchanged',onAccount);root.addEventListener('pagehide',destroy);poll=setInterval(()=>{if(mayPoll())refresh({quiet:true}).catch(e=>status(errorText(e),true));},15000);addonPoll=setInterval(()=>{if(layer&&!overlay&&!busy&&!document.hidden&&['growth','chat'].includes(mode))void updateAddon();},2000);return root.BoxTeams;}
  function destroy(){initialized=false;close();clearRoom();clearInterval(poll);clearInterval(addonPoll);poll=addonPoll=0;root.removeEventListener('box:scenechanged',onScene);root.removeEventListener('box:profile',onAccount);root.removeEventListener('box:accountchanged',onAccount);root.removeEventListener('pagehide',destroy);}
  root.BoxTeams={init,open,openGrowth:()=>openAddon('growth'),openChat:teamId=>openAddon('chat',teamId),openCombat,refreshAddon:()=>updateAddon(),close,refresh,visit,restoreRoom,ownerForScene,clearRoom,handleHotspot,destroy,get room(){return currentRoom?{...currentRoom}:null;},get visible(){return !!layer;},get state(){return {list,selected,mode,growth:growthData,chat:chatData};}};
})(window);
