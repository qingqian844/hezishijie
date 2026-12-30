/* Hall war uses server-frozen real Kunta rosters and stored replay. */
(function(root){'use strict';
 let layer=null,panel=null,data=null,busy=false,pending=null,epoch=0,version=0,openedAccount='',timer=0,overlay=null,notice='',noticeError=false;
 const account=()=>String(root.BoxAPI?.getProfile?.()?.account||''),make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n;};
 function button(label,fn,disabled=false,small=false){const b=make('button',small?'teams-small-button':'teams-button',label);b.type='button';b.disabled=disabled||busy;b.addEventListener('click',e=>{e.stopPropagation();if(!b.disabled)fn();});return b;}

 let onMarch=false,marchLoad=null,stamp=0,screen={};
 function assets(){
  if(marchLoad)return marchLoad;
  if(root.BoxTeamMarch)return Promise.resolve();
  const base='/legacy/team-combat-assets/march',script=make('script'),css=make('link');
  script.src=base+'.js?v=video-794';css.rel='stylesheet';css.href=base+'.css?v=video-794';
  const install=node=>new Promise((ok,failed)=>{
    node.addEventListener('load',ok,{once:true});
    node.addEventListener('error',()=>failed(Error('连战军册没有载入，请再点一次。')),{once:true});
    document.head.append(node);
  });
  marchLoad=Promise.all([install(css),install(script)]).then(()=>{
    if(!root.BoxTeamMarch)throw Error('连战军册尚未连接。');
  }).catch(e=>{script.remove();css.remove();marchLoad=null;throw e;});
  return marchLoad;
 }
 async function openMarch(buttonNode,c){
  if(!layer||busy||pending||overlay||panel.querySelector('.teams-march-open')!==buttonNode||data!==c)return;
  const entry=epoch;status('正在翻开连战军册…');
  try{
   await assets();
   if(!layer||entry!==epoch||openedAccount!==account()||busy||pending||overlay||data?.team.id!==c.team.id)return;
   if(!root.BoxTeamMarch.sound(data,openedAccount,stamp))throw Error('连战资料待核对，请先重读堂战。');
   onMarch=true;notice='';screen={};render();panel.focus?.();
  }catch(e){if(layer&&entry===epoch)status(e.message,true);}
 }
 function marchRender(){
  const valid=()=>onMarch&&!!layer&&openedAccount===account()&&!busy&&!overlay;
  root.BoxTeamMarch.paint({account:openedAccount,c:data,time:stamp,screen,panel,make,button,
    notice,error:noticeError,pending,busy,close,
    back(){if(!valid()||pending)return;onMarch=false;screen={};notice='';render();},
    change(next){if(!valid()||pending)return;Object.assign(screen,next);notice='';render();},
    reload(){if(valid()&&!pending)void refresh();},
    retry(){if(valid()&&pending)void action(null,{},true);},
    send(op,fields){if(valid()&&!pending)void action(op,fields);},
    ask(label,message,op,fields){
      if(!valid()||pending)return;
      const team=data.team.id,rev=data.revision,scope=epoch;
      confirm(label,message,()=>{
       if(valid()&&!pending&&scope===epoch&&data.team.id===team&&data.revision===rev)void action(op,fields);
      });
      overlay?.querySelector('button')?.focus?.();
    }
  });
 }
 function status(text,error=false){notice=String(text||'');noticeError=error;const n=panel?.querySelector('.teams-status');if(n){n.textContent=String(text||'');n.setAttribute('role',error?'alert':'status');}}
 const ticket=()=>({epoch,version:++version,account:openedAccount}),current=t=>!!layer&&t.epoch===epoch&&t.version===version&&t.account===openedAccount&&account()===t.account;
 function close(){onMarch=false;screen={};stamp=0;epoch++;version++;layer?.remove();layer=panel=overlay=null;data=pending=null;busy=false;notice='';noticeError=false;clearInterval(timer);timer=0;root.removeEventListener('box:profile',onAccount);root.removeEventListener('box:accountchanged',onAccount);root.removeEventListener('box:scenechanged',close);root.removeEventListener('pagehide',close);}
 function onAccount(){if(account()!==openedAccount)close();}
 function onKey(e){e.stopPropagation();if(e.key==='Escape'&&!busy){e.preventDefault();if(overlay){overlay.remove();overlay=null;panel.inert=false;}else close();}else if(e.key==='Tab'){const nodes=[...(overlay||panel).querySelectorAll('button,select,summary')].filter(n=>!n.disabled),index=nodes.indexOf(document.activeElement);if(!nodes.length){e.preventDefault();return;}if(e.shiftKey&&index<=0){e.preventDefault();nodes.at(-1).focus?.();}else if(!e.shiftKey&&(index===nodes.length-1||index<0)){e.preventDefault();nodes[0].focus?.();}}}
 function confirm(title,text,fn){if(busy||overlay)return;panel.inert=true;overlay=make('div','teams-overlay');const box=make('section','teams-dialog');box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.append(make('h3','',title),make('p','teams-confirm-text',text),button('确定',()=>{overlay.remove();overlay=null;panel.inert=false;fn();}),button('取消',()=>{overlay.remove();overlay=null;panel.inert=false;}));overlay.append(box);layer.append(overlay);}
 async function refresh(quiet=false){if(!layer||busy||pending)return false;const t=ticket();try{const result=await root.BoxAPI.request('/api/teams/combat',{adoptProfile:false});if(!current(t)||overlay)return false;if(result.profile?.account!==openedAccount||!result.combat)throw Object.assign(Error('你已不在这个堂，请返回花名册。'),{code:'TEAM_MEMBERSHIP_REQUIRED'});if(onMarch&&!root.BoxTeamMarch.sound(result.combat,openedAccount,result.serverTime))
    throw Error('连战时刻或名单有变，请重读本堂战况。');
   if(onMarch&&quiet&&root.BoxTeamMarch.tick(panel,data,stamp,result.combat,result.serverTime)){
    data=result.combat;stamp=result.serverTime;return true;
   }
   if(onMarch&&(result.combat.revision!==data?.revision||result.combat.war?.id!==data?.war?.id||
      result.combat.war?.status!==data?.war?.status))notice='';
   data=result.combat;stamp=result.serverTime;if(!overlay&&!document.activeElement?.matches?.('select,input,textarea'))render();return true;}catch(e){if(current(t)){if(e.code==='TEAM_MEMBERSHIP_REQUIRED'){data=null;pending=null;render();}status(e.message,true);}return false;}}
 async function action(name,extra={},retry=false){if(busy||!data||account()!==openedAccount)return false;if(pending&&!retry){status('请先确认上次操作。',true);return false;}if(!pending)pending={action:name,version:data.rules.version,requestId:root.crypto.randomUUID(),teamId:data.team.id,expectedRevision:data.revision,...extra};const body=pending,t=ticket();busy=true;render();status('正在保存…');
  try{const r=await root.BoxAPI.request('/api/teams/combat/action',{method:'POST',body,adoptProfile:false});if(!current(t))return false;if(r.profile?.account!==openedAccount||r.operation?.requestId!==body.requestId||r.operation?.teamId!==body.teamId||r.combat?.team.id!==body.teamId)throw Error('堂战回执身份无效');if(onMarch&&!root.BoxTeamMarch.validReply(r,body,data))
    throw Error('尚未核对本堂回执，请重查原单。');
   pending=null;data=r.combat;stamp=r.serverTime;root.BoxAPI.adopt(r.profile);busy=false;
   if(onMarch){
    if(body.action==='shieldMarch')screen.page='shield';
    else screen.page='home';
    render();status(root.BoxTeamMarch.feedback(r));return true;
   }
   render();status(body.action==='bossHit'?'本次命中'+r.operation.effect.damage+'点，年兽剩余'+r.operation.effect.hp+'点体力。':'操作已保存');return true;
  }catch(e){if(current(t)){if(e.status>=400&&e.status<500||e.code==='DEPLOYMENT_DRAIN')pending=null;busy=false;render();status(e.message,true);if(!pending)void refresh();}return false;}finally{if(t.epoch===epoch)busy=false;}}
 function contribution(box,c){
  if(typeof root.BoxGame?.openKuntaClub!=='function')return;
  const w=c.war,r=w?.myContribution,entry=make('section','club-war-entry'),copy=make('div');
  let text='个人贡献 · 实际交手才计入，只报名不计。';
  if(w?.status==='completed'&&r===null)text='上场没有你的贡献记录。未上场和旧战报不补计。';
  if(w?.status==='completed'&&r&&r.warId===w.id&&(r.points===0||r.points===1)&&
     Number.isSafeInteger(r.at)&&r.at>=0&&r.at<8640000000000000-28800000&&
     r.day===new Date(r.at+28800000).toISOString().slice(0,10))
    text='上场个人贡献 '+(r.points?'+1':'+0（当日已满）')+' · '+r.day;
  copy.append(make('strong','',text),make('small','','本机实战每场 +1，与在线、捐赠合计每天至多 10。堂金币归本堂。'));
  const go=button('昆塔手册 · 换药',()=>{
    if(!layer||!panel||data?.team.id!==c.team.id||account()!==openedAccount||busy||pending||overlay||
       panel.querySelector('.club-war-entry')!==entry)return;
    close();root.BoxGame.openKuntaClub('contribution');
  },!!pending);
  entry.append(copy,go);box.append(entry);
 }
 function render(){if(!panel)return;
  if(onMarch&&data)return marchRender();
  panel.className='teams-panel';
  const old=panel.querySelector('.teams-combat'),scroll=old?.scrollTop||0,
    report=old?.querySelector('.teams-combat-replay'),opened=report?.open&&old.warId===data?.war?.id;
  panel.replaceChildren();const closeButton=button('×',close),back=button('返回花名册',()=>{close();void root.BoxTeams.open();});closeButton.className='teams-close';back.className='teams-button teams-combat-back';panel.append(make('h2','teams-banner','昆塔堂战'),closeButton,back);const box=make('section','teams-combat teams-addon-body');if(!data){box.append(make('p','','正在读取本堂战况…'),button('重新读取',refresh));panel.append(box,make('p','teams-status',notice));status(notice,noticeError);return;}
  const c=data,officer=['owner','deputy'].includes(c.rank),commander=['owner','deputy','elder'].includes(c.rank),blocked=!!pending;box.append(make('h3','',c.team.name),make('p','', '堂号角 '+c.horns+'/'+c.rules.hornMax+'　今日主动宣战 '+c.declared+'/'+c.rules.perDay));
  if(c.march){
   const entry=button('2013 连战',()=>openMarch(entry,c),blocked);
   entry.className='teams-button teams-march-open';box.append(entry);
  }
  box.warId=c.war?.id;contribution(box,c);
  if(c.relic){const r=c.relic;box.append(make('h4','',r.name+' Lv'+r.level),make('p','','攻击+'+r.attackPct+'%，体力上限+'+r.hpPct+'%；开场随机一招：'+r.moves.map(m=>m.name).join(' / ')),button(r.equipped?'卸下堂器':'携带堂器',()=>action('equipRelic',{equipped:!r.equipped}),blocked||c.busy));}else box.append(make('p','','本堂尚未选定堂器，请由堂主在堂成长页面设置。'));
  const boss=c.boss;box.append(make('h4','','年兽　'+boss.hp+'/'+boss.maxHp),make('p','','每天19:00—21:00；在本堂驻地站定且已开启隐卫才可攻击。击败后实际参战成员每人'+c.rules.bossRewardCoins+'盒币，每账号每天最多一次。'));const hp=make('progress','teams-combat-hp');hp.max=boss.maxHp;hp.value=boss.hp;hp.setAttribute('aria-label','年兽体力');box.append(hp,button(boss.defeatedAt?'今日年兽已打退':'攻击年兽',()=>action('bossHit',{eventId:boss.eventId}),blocked||!boss.open||!!boss.defeatedAt));
  box.append(make('h4','','堂战'));const w=c.war;
  if(w?.mode==='march-2013'&&w.status==='registration'){
   box.append(make('p','','本堂有一场正在报名的连战。请点上方「2013 连战」继续参战。'));
  }else if(w&&['waiting','registration'].includes(w.status)){const rival=[w.attacker,w.defender].find(id=>id!==c.team.id),name=c.rivals.find(r=>r.id===rival)?.name||('堂号'+rival);box.append(make('p','',name+'　'+(w.status==='waiting'?'等待防守方应战':'报名开放，截止 '+new Date(w.signupUntil).toLocaleTimeString('zh-CN'))));
   if(w.status==='waiting'){if(c.team.id===w.defender&&officer)box.append(button('应战',()=>action('accept',{warId:w.id}),blocked));else box.append(make('p','','战书最多等待4小时，逾期退还号角及当天宣战机会。'));}
   else{const side=c.team.id===w.attacker?0:1,roster=w.rosters[side],mine=roster.some(f=>f.account===account());box.append(make('p','','本方报名 '+roster.length+'/'+c.rules.teamMax),button(mine?'取消本人报名':'报名参战',()=>action(mine?'out':'join',mine?{warId:w.id,target:account()}:{warId:w.id}),blocked));for(const f of roster){const row=make('div','teams-combat-fighter');row.append(make('span','',f.name+' Lv'+f.snapshot.level));if(commander&&f.account!==account())row.append(button('取消报名',()=>action('out',{warId:w.id,target:f.account}),blocked,true));box.append(row);}if(commander)box.append(button('提前收兵结算',()=>confirm('结束报名','将按双方当前真实报名顺序计算战报，确定吗？',()=>action('settle',{warId:w.id})),blocked));}
  }else{if(w)box.append(make('p','teams-combat-outcome',w.status==='expired'?(w.mode==='march-2013'?'上一场连战因堂解散作废，未搬动堂金币。':'上一封战书已作废，号角已退还。'):w.outcome.winner===null?'上场平局，未搬动堂金币。':(w.outcome.winner===c.team.id?'本堂获胜':'本堂落败')+'，搬动堂金币'+w.outcome.gold));const picks=make('select','teams-war-rival');picks.setAttribute('aria-label','选择宣战的真实堂');for(const r of c.rivals){const o=make('option','',r.name+' Lv'+r.level+(r.newProtection?'（新堂保护）':''));o.value=String(r.id);picks.append(o);}if(c.rivals.length)picks.value=String(c.rivals[0].id);box.append(picks,button('向所选堂宣战',()=>confirm('发起堂战','花费1根号角向所选真实堂递交战书，确定吗？',()=>action('declare',{rivalTeamId:Number(picks.value)})),blocked||!officer||!c.rivals.length));if(c.rank==='owner')box.append(button('免战一天（'+c.rules.truceCoins+'盒币）',()=>confirm('挂免战牌','确认花费'+c.rules.truceCoins+'盒币？',()=>action('truce')),blocked||c.truceUntil>stamp));}
  if(w?.report){const replay=make('details','teams-combat-replay');replay.append(make('summary','','查看服务器战报（'+w.report.rounds+'回合）'));for(const e of w.report.events)replay.append(make('p','','第'+e.round+'回合 '+e.account+' '+(e.name||({attack:'攻击',knockout:'退场',relicHeal:'回复',relicBuff:'增益'}[e.type]||e.type))+(e.damage!==undefined?'，伤害'+e.damage+'，对方体力'+e.hp:'')));if(opened)replay.open=true;box.append(replay);}if(pending)box.append(button('重试确认上次堂战操作',()=>action(null,{},true)));const rules=make('details','teams-growth-rules');rules.append(make('summary','','查看本地战斗规则'));for(const line of c.rules.reconstructed)rules.append(make('p','',line));box.append(rules);panel.append(box,make('p','teams-status',notice));box.scrollTop=scroll;status(notice,noticeError);
 }
 async function open(){close();root.BoxTeams?.close();openedAccount=account();if(!openedAccount)return false;const generation=++epoch;layer=make('section','teams-layer');layer.id='teamCombatLayer';for(const type of ['pointerdown','click'])layer.addEventListener(type,e=>e.stopPropagation());layer.addEventListener('keydown',onKey);panel=make('section','teams-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-label','堂战与年兽');panel.setAttribute('aria-modal','true');panel.tabIndex=-1;layer.append(panel);(document.querySelector('#mapContainer')||document.body).append(layer);root.addEventListener('box:profile',onAccount);root.addEventListener('box:accountchanged',onAccount);root.addEventListener('box:scenechanged',close);root.addEventListener('pagehide',close);render();panel.focus?.();timer=setInterval(()=>{if(layer&&!document.hidden&&!busy&&!pending&&!overlay)void refresh(true);},2000);await refresh();return generation===epoch&&!!layer;}
 root.BoxTeamCombat={open,close,refresh,action,get visible(){return !!layer;},get state(){return data;}};
})(window);
