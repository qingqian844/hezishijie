/* Original citizen XML dialogue/requirements. Only server mission actions can
 * change progress or grant rewards; this view never reports taskPoint events. */
(function(root){
  'use strict';
  const $=selector=>document.querySelector(selector);
  const valid=value=>Number.isSafeInteger(value)&&value>=0;
  const shown=value=>valid(value)?String(value):'—';
  const kinds={dialogue:'和小盒子交谈',scene:'到达指定场景',theater:'参加百盒汇演出','dream-vine':'种植或灌溉梦想之藤','furniture-purchase':'购买家具','farm-sow':'播种作物','farm-care':'浇水或撒播阳光','farm-harvest':'收获作物','farm-sale':'出售农产品','farm-butterfly':'在其他盒子的农场放飞蝴蝶','farm-breeding':'培育种子','farm-tap':'关闭水龙头','car-pk':'完成好友赛车 PK','car-build':'研发赛车','car-market':'在车库市场购物','car-rally':'参加拉力赛','spirit-hatch':'孵化精灵','spirit-trial':'完成精灵试炼','spirit-treasure':'带精灵寻宝',friendship:'结交朋友','scene-interaction':'完成场景互动','cap-crafting':'打造盒帽','rules-reading':'阅读公民守则','account-security':'阅读盒号保护说明','help-reading':'阅读帮助',bank:'在 ATM 存取盒币','mail-game':'分拣包裹','mail-send':'给朋友寄信','book-reading':'阅读图书','story-reading':'阅读故事','story-submit':'投稿故事','mook-reading':'阅读 MOOK','painting-submit':'提交涂鸦作品','painting-view':'查看作品','yinwei-sale':'出售隐卫物品',catchbaozi:'完成接包子游戏','24point':'完成 24 点游戏',drawguess:'完成一人画大家猜',supperzzle:'完成快餐对对碰','topic-chat':'参与话题泡泡','diy-reading':'查看 DIY 产品','mall-purchase':'在商城购物',dumplings:'完成食神饺子会',oath:'与其他盒子结义','flea-market':'打开摊位登记页或货架'};
  let profile=null,getProfile=null,onNavigate=null,onError=null,initialized=false;
  let catalog=null,catalogTask=null,state=null,layer=null,panel=null,selected='',tab='missions';
  let busy=false,loading=false,notice='',errorNotice=false,rewardNotice=null,returnFocus=null;
  let readVersion=0,writeVersion=0,uiVersion=0,profileQueued=false,dirty=false,applyingProfile=false;
  let profileRoom=null,renderVersion=0,browsedChapterId='',citizenExpanded=false,resetBrowseOnRead=false;
  let presentation='auto',uiOwner=null;
  const talkPortraits={'_gaga_1':'/legacy/map/npc/gaga.png','hznc_1':'/legacy/UI/missions/scarecrow-hznc-1-v1.png'};
  function make(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;}
  function button(className,label,fn,disabled=false){const el=make('button',className,label);el.type='button';el.setAttribute('aria-label',label);el.disabled=disabled;el.addEventListener('click',fn);return el;}
  function liveProfile(){return root.BoxAPI?.getProfile?.()||getProfile?.()||profile||{};}
  function citizen(value=liveProfile()){
    const source=value?.citizen||{},out={};
    for(const key of ['level','xp','honor','love','happiness','redFlowers','nextLevelXp'])out[key]=valid(source[key])?source[key]:null;
    out.medals=valid(state?.medalCount)?state.medalCount:
      Array.isArray(value?.inventory?.medals)?value.inventory.medals.length:null;
    return out;
  }
  function scene(){return String(root.BoxScenes?.current||root.BoxGame?.currentScene||liveProfile().scene||'');}
  function room(value=liveProfile()){return {account:String(value.account||''),server:String(value.server??''),scene:String(value.scene||'')};}
  function scope(){return {...room(),scene:scene()};}
  function sameScope(left,right=scope()){return left.account===right.account&&left.server===right.server&&left.scene===right.scene;}
  // Owner is temporary UI context only; request scope and mission eligibility stay unchanged.
  function ownerContext(){const p=liveProfile();return [String(p.visitOwner||p.account||''),String(root.BoxSocial?.owner?.account||'')].join('|');}
  function currentUi(){if(layer&&uiOwner!==ownerContext()){close(false);return false;}return !!layer;}
  function captureUi(){const active=state?.active;return {view:uiVersion,renderGuard:renderVersion,requestScope:scope(),selected,id:active?.id,status:active?.status,step:active?.step,index:active?.dialogueIndex};}
  function nodeGuard(node,captured){const active=state?.active;return currentUi()&&browsingGuard(captured.view,captured.renderGuard,captured.requestScope)&&!!panel?.contains(node)&&selected===captured.selected&&active?.id===captured.id&&active?.status===captured.status&&active?.step===captured.step&&active?.dialogueIndex===captured.index;}
  function fleaHall(){return /^shichang(0[1-9]|[1-4][0-9]|50)$/.exec(scene());}
  function inScene(step){
    return !step?.sceneIds?.length||step.sceneIds.includes(scene())||!!(fleaHall()&&
      step.sceneIds.includes('shichang')&&step.requirements?.some(r=>r.kind==='flea-market'&&r.point==='pitch_0'));
  }
  function currentMission(){return catalog?.missions.find(row=>row.id===selected)||null;}
  function missionById(id){return catalog?.missions.find(row=>row.id===String(id))||null;}
  function chapterMissions(chapter){return [...new Set((chapter?.missionIds||[]).map(String))].map(missionById).filter(Boolean);}
  function chapterFor(id){return catalog?.chapters.find(chapter=>chapterMissions(chapter).some(mission=>mission.id===String(id)))||null;}
  function browsingChapter(){return catalog?.chapters.find(chapter=>String(chapter.id)===browsedChapterId)||null;}
  function syncChapter(){
    let chapter=browsingChapter();
    if(!chapter){chapter=chapterFor(selected)||chapterFor(state?.active?.id)||chapterFor(state?.available?.id)||catalog?.chapters[0];browsedChapterId=chapter?String(chapter.id):'';}
    const missions=chapterMissions(chapter);
    if(!missions.some(mission=>mission.id===selected))selected=[state?.active?.id,state?.available?.id].map(String).find(id=>missions.some(mission=>mission.id===id))||missions[0]?.id||'';
    return chapter;
  }
  function browsingGuard(view,renderGuard,requestScope){return !!layer&&view===uiVersion&&renderGuard===renderVersion&&!busy&&!loading&&sameScope(requestScope);}
  function renderChapter(){
    const chapter=syncChapter(),header=make('div','mission-chapter-header'),missions=chapterMissions(chapter),claimed=new Set((state?.claimed||[]).map(String));
    header.append(make('h2','mission-chapter-name',chapter?.name||'公民任务书'),make('p','mission-chapter-progress','本章完成：'+missions.filter(mission=>claimed.has(mission.id)).length+' / '+missions.length));return header;
  }
  function renderChapterNavigation(){
    const chapters=catalog?.chapters||[],chapter=browsingChapter(),index=chapters.findIndex(row=>row===chapter),view=uiVersion,renderGuard=renderVersion,requestScope=scope();
    const navigation=make('nav','mission-chapter-navigation');navigation.setAttribute('aria-label','浏览任务章节');
    function browse(offset){if(!browsingGuard(view,renderGuard,requestScope))return;const target=chapters[index+offset];if(!target)return;browsedChapterId=String(target.id);tab='missions';rewardNotice=null;syncChapter();render();}
    navigation.append(button('mission-previous-chapter','上一章',()=>browse(-1),busy||loading||index<=0),make('span','mission-chapter-page',index<0?'— / '+chapters.length:(index+1)+' / '+chapters.length),button('mission-next-chapter','下一章',()=>browse(1),busy||loading||index<0||index>=chapters.length-1));return navigation;
  }
  function sceneName(id){const row=root.BoxScenes?.scenes?.[id];return row?.name||({home:'小家院子',homeEarly:'小家院子',farm:'农场',garage:'车库',spiritRoom:'精灵小屋',mushroom1:'格子屋',garden1:'格子屋',bear1:'格子屋',strawberry1:'格子屋','1':'中央车站','3':'巴拉布城西','4':'巴拉布城东',coffee:'咖啡馆',coffee2:'咖啡馆2楼',baozipu:'包子铺',townHall:'议事厅',bank:'银行',mail:'邮局',book:'盒子书屋',factory:'小蚂蚁工厂',mall:'盒子商城',nongshe:'食神居',ranch:'妞妞小庄',shichang:'跳蚤市场'})[id]||'任务场景';}
  function goTo(step,mission){const id=step?.sceneIds?.find(id=>root.BoxScenes?.scenes?.[id])||step?.sceneIds?.[0];if(!id||busy)return;close(false);if(onNavigate)onNavigate(id,{missionId:mission.id,step:step.number});else root.BoxScenes?.load?.(id);}
  function setNotice(text,error=false){notice=String(text||'');errorNotice=error;render();}
  function emit(){root.dispatchEvent(new CustomEvent('box:missions',{detail:{missions:state,citizen:citizen(),profile:liveProfile()}}));}
  function applyResponse(data,expectedScope){
    const latest=liveProfile(),incoming=data?.profile;
    if(expectedScope&&!sameScope(expectedScope))return false;
    if((selected==='1014'||data?.missions?.active?.id==='1014')&&(!incoming||!valid(incoming.revision)||!expectedScope||!sameScope(expectedScope,room(incoming))))throw Error('精灵历练任务资料还未确认，请重新读取');
    if((selected==='1027'||data?.missions?.active?.id==='1027')&&(!incoming||!valid(incoming.revision)||!expectedScope||!sameScope(expectedScope,room(incoming))))throw Error('邮局任务资料还未确认，请重新读取');
    if(incoming?.account&&String(incoming.account)!==String(latest.account))throw Error('任务资料与当前盒号不一致，请重新登录');
    if(expectedScope&&incoming&&!sameScope(expectedScope,room(incoming)))return false;
    if(incoming&&valid(latest.revision)&&(!valid(incoming.revision)||incoming.revision<latest.revision))return false;
    if(incoming){applyingProfile=true;try{profile=root.BoxAPI?.adopt?.(incoming)||incoming;}finally{applyingProfile=false;}}
    if(data?.missions&&typeof data.missions==='object'){state=data.missions;setHint(state);emit();return true;}
    throw Error('任务资料没有完整载入，请重试');
  }
  async function loadCatalog(){
    if(catalog)return catalog;
    if(!catalogTask)catalogTask=root.BoxAPI.request('/legacy/data/mission-catalog.json',{adoptProfile:false}).then(data=>{
      if(!Array.isArray(data?.missions)||!Array.isArray(data.chapters))throw Error('任务书没有完整载入，请重试');
      // 保持原始任务档案不变；原邮箱中心已停用，展示与本地阅读任务一致的步骤。
      catalog={...data,missions:data.missions.map(m=>!['1011','1013','1014','1022','1023','1026','1032','1033','1035','1036','1042'].includes(m.id)?m:{...m,steps:m.steps.map(s=>{
        if(m.id==='1011'&&s.number===2)return {...s,tip:'在自己的车库点赛车，选择拉力赛。比赛结束后点「查看比赛结果」，名次不限。教学和单人挑战不算。'};
        if(m.id==='1013'&&s.number===2)return {...s,tip:'在自己的精灵小屋打开孵化箱，孵出一只精灵。已有精灵可在孵化箱购买新的蛋。'};
        if(m.id==='1014'&&s.number===3)return {...s,tip:'在精灵小屋里选一只随身精灵，新开一局寻宝。按箭头和距离挖到宝藏，就可以回来领任务奖励。'};
        if(m.id==='1026'&&s.number===2)return {...s,tip:'拖动贴纸到图案相同的包裹上。至少贴对一件，等本局结束后再回来找伊妹妹。'};
        if(m.id==='1033'&&s.number===3)return {...s,tip:'在包子铺接住包子，拿到分数并完成一局。包一笼的怀旧版也算哦。'};
        if(m.id==='1035'&&s.number===3)return {...s,tip:'在咖啡馆用四张牌算出 24，答对一题，等成绩保存。'};
        if(m.id==='1042'&&s.number===3)return {...s,tip:'参加农舍的食神饺子会。成功包出饺子得分，玩到本局结算。'};
        if(m.id==='1032'&&s.number===4)return {...s,tip:'在巴拉布城西向路易88或他的寄售箱出售 1 份橡皮筋或臭臭泥。可在隐卫道场训练后领取材料。'};
        if(m.id==='1036'&&s.number===2)return {...s,tip:'在咖啡馆二楼和盒友联网。画一笔或输入文字猜一猜，等本轮揭晓答案。围观和 AI 练习不计。'};
        if(m.id==='1036'&&s.number===4)return {...s,tip:'在咖啡馆二楼点绿色笑脸，看看今天的话题，写下自己的想法并发表。'};
        if(m.id==='1036'&&s.number===3)return {...s,tip:'玩一局快餐对对碰。交换相邻食物，消除同类得分，等倒计时结束并保存成绩。'};
        if(m.id==='1022'){
          if(s.number===3)return {...s,name:'保护自己的盒号',tip:'找巴拉布市长聊聊盒号保护。',dialogues:s.dialogues.map((d,i)=>i?
            {...d,text:'打开我身旁的「盒号保护」就能看到说明，不需要填写邮箱或密码。'}:
            {...d,text:'盒号和密码是通往盒子世界的通行证。记好你的盒号，不要把密码告诉任何人哦。',reply:'如果忘了密码呢？'})};
          if(s.number===4)return {...s,name:'了解盒号保护',tip:'在议事厅阅读「盒号保护与找回」。',sceneIds:['townHall']};
        }
        if(m.id==='1023'&&s.number===2)return {...s,dialogues:s.dialogues.map((d,i)=>i===1?{...d,text:'去议事厅左下方的帮助中心看看吧。按找回密码的提示联系管理员，不要发出密码哦。'}:d)};
        return s;
      })})};return catalog;
    }).catch(error=>{catalogTask=null;throw error;});
    return catalogTask;
  }
  async function refresh(){
    if(!root.BoxAPI?.request||!liveProfile().account)return null;
    if(busy){dirty=true;return null;}
    const version=++readVersion,view=uiVersion,requestScope=scope();loading=true;if(layer)render();
    try{
      const [_,data]=await Promise.all([loadCatalog(),root.BoxAPI.request('/api/missions',{adoptProfile:false})]);
      if(version!==readVersion||!sameScope(requestScope))return null;
      if(!applyResponse(data,requestScope)){dirty=true;return null;}
      if(resetBrowseOnRead){selected='';browsedChapterId='';resetBrowseOnRead=false;}
      if(!missionById(selected))selected=state.active?.id||state.available?.id||catalog.missions[0]?.id||'';
      notice='';errorNotice=false;return state;
    }catch(error){if(version===readVersion){notice=error.message||'任务暂时无法载入';errorNotice=true;if(onError)onError(error);}return null;}
    finally{if(version===readVersion){loading=false;if(layer&&view===uiVersion)render();if(dirty&&!busy&&layer){dirty=false;queueRefresh();}}}
  }
  function queueRefresh(){if(profileQueued)return;profileQueued=true;Promise.resolve().then(()=>{profileQueued=false;if(layer&&!busy)refresh();});}
  function craftStep(active=state?.active){
    const mission=missionById('1019'),step=mission?.steps?.find(row=>row.number===2);
    return active?.id==='1019'&&active.status==='active'&&active.step===2&&active.dialogueIndex===0&&step?.type==='app'&&step.startType==='auto'&&!step.dialogues?.length&&step.actions?.length===1&&step.actions[0].type==='app'&&step.actions[0].action==='gongminCompose_cgf.swf'&&step.requirements?.some(row=>row.kind==='cap-crafting'&&row.point==='app_gongminCompose_*'&&row.count===1);
  }
  function openCraft(view,requestScope,renderGuard){
    if(!layer||view!==uiVersion||(renderGuard!==undefined&&renderGuard!==renderVersion)||busy||loading||!sameScope(requestScope)||!craftStep()||typeof root.BoxCraft?.open!=='function')return;
    close(false);root.BoxCraft.open();
  }
  function craftTransition(body){
    const active=state?.active,first=missionById('1019')?.steps?.find(row=>row.number===1),last=first?.dialogues?.at(-1);
    return body.action==='dialogue'&&body.missionId==='1019'&&body.step===1&&body.dialogueIndex===2&&active?.id==='1019'&&active.status==='active'&&active.step===1&&active.dialogueIndex===2&&first?.dialogues?.length===3&&last.actionIndex===2&&last.point==='1019_1_2_npcTalk'&&inScene(first);
  }
  function trialStep(active=state?.active){
    const mission=missionById('1014'),step=mission?.steps?.find(row=>row.number===2),actions=step?.actions;
    return active?.id==='1014'&&active.status==='active'&&active.step===2&&active.dialogueIndex===0&&mission?.source?.sha256==='95682113dc8ff32dbf30967c66db37068cac28e9f3599f13d7eaf13c75801f03'&&step?.type==='auto'&&step.action===''&&step.startType==='auto'&&step.startValue===''&&!step.dialogues?.length&&step.sceneIds?.length===1&&step.sceneIds[0]==='spiritRoom'&&actions?.length===2&&actions[0].type==='goScene'&&actions[0].action==='spriteHome'&&actions[1].type==='app'&&actions[1].action==='spriteTrial_eagle.swf'&&actions.every(row=>row.taskPoint===''&&row.pointNum==='')&&step.requirements?.length===1&&step.requirements[0].kind==='spirit-trial'&&step.requirements[0].point==='app_spriteTrial_1'&&step.requirements[0].count===1&&active.requirements?.length===1&&active.requirements[0].point==='app_spriteTrial_1'&&active.requirements[0].kind==='spirit-trial'&&active.requirements[0].count===1&&active.requirements[0].current===0;
  }
  function trialPlace(){const p=liveProfile(),owner=root.BoxSocial?.owner?.account||p.visitOwner||p.account;return scene()==='spiritRoom'&&String(owner)===String(p.account)&&valid(p.revision);}
  function openTrial(view,requestScope,renderGuard){
    if(!layer||view!==uiVersion||(renderGuard!==undefined&&renderGuard!==renderVersion)||selected!=='1014'||busy||loading||root.BoxCompanions?.busy||!sameScope(requestScope)||!trialPlace()||!trialStep()||typeof root.BoxCompanions?.openTrial!=='function')return;
    close(false);root.BoxCompanions.openTrial();
  }
  function trialTransition(body){
    const active=state?.active,first=missionById('1014')?.steps?.find(row=>row.number===1),last=first?.dialogues?.at(-1),raw=first?.actions?.[1];
    return selected==='1014'&&body.action==='dialogue'&&body.missionId==='1014'&&body.step===1&&body.dialogueIndex===1&&active?.id==='1014'&&active.status==='active'&&active.step===1&&active.dialogueIndex===1&&first?.type==='goScene'&&first.action==='spriteHome'&&first.startType==='resource'&&first.startValue==='spriteHome|kunta_1|140|430'&&first.sceneIds?.length===1&&first.sceneIds[0]==='spiritRoom'&&first.dialogues?.length===2&&first.actions?.length===2&&last.actionIndex===1&&last.npcId==='_kunta_1'&&last.npcName==='盒子长老'&&last.point==='1014_1_1_missionNpcTalk'&&last.pointNum===1&&raw.type==='missionNpcTalk'&&raw.action===[last.npcId,last.npcName,last.text,last.reply].join('|')&&raw.taskPoint===last.point&&raw.pointNum==='1'&&first.actions[0].type==='missionNpcTalk'&&first.actions[0].taskPoint===''&&first.dialogues[0].point===''&&inScene(first)&&trialPlace();
  }
  function postStep(active=state?.active){
    const mission=missionById('1027'),step=mission?.steps?.find(row=>row.number===2),app=step?.actions?.[0],requirement=step?.requirements?.[0],live=active?.requirements?.[0];
    return active?.id==='1027'&&active.status==='active'&&active.step===2&&active.dialogueIndex===0&&mission?.source?.sha256==='eb747aa28a160446ca9bab303669b224155cd6efae64e57aee4e76afc81bd66a'&&step?.type==='goScene'&&step.action==='122'&&step.startType==='auto'&&step.startValue===''&&step.sceneIds?.length===1&&step.sceneIds[0]==='mail'&&!step.dialogues?.length&&step.actions?.length===1&&app?.type==='app'&&app.action==='post_tiger.swf'&&app.taskPoint===''&&app.pointNum===''&&step.requirements?.length===1&&requirement?.point==='postPack_1'&&requirement.count===1&&requirement.kind==='mail-send'&&active.requirements?.length===1&&live?.point==='postPack_1'&&live.count===1&&live.kind==='mail-send'&&live.current===0;
  }
  function openPost(view,requestScope,renderGuard){
    if(!currentUi()||view!==uiVersion||(renderGuard!==undefined&&renderGuard!==renderVersion)||selected!=='1027'||busy||loading||root.BoxPost?.busy||!sameScope(requestScope)||scene()!=='mail'||!valid(liveProfile().revision)||!postStep()||typeof root.BoxPost?.openCompose!=='function')return;
    close(false);root.BoxPost.openCompose();
  }
  function postTransition(body){
    const mission=missionById('1027'),active=state?.active,first=mission?.steps?.find(row=>row.number===1),dialogue=first?.dialogues?.[0],raw=first?.actions?.[0];
    return currentUi()&&selected==='1027'&&body.action==='dialogue'&&body.missionId==='1027'&&body.step===1&&body.dialogueIndex===0&&active?.id==='1027'&&active.status==='active'&&active.step===1&&active.dialogueIndex===0&&mission?.source?.sha256==='eb747aa28a160446ca9bab303669b224155cd6efae64e57aee4e76afc81bd66a'&&first?.type==='goScene'&&first.action==='122'&&first.startType==='npc'&&first.startValue==='youju_1'&&first.sceneIds?.length===1&&first.sceneIds[0]==='mail'&&first.dialogues?.length===1&&first.actions?.length===1&&dialogue?.actionIndex===0&&dialogue.npcId==='youju_1'&&dialogue.npcName==='伊妹妹'&&dialogue.point==='1027_1_0_npcTalk'&&dialogue.pointNum===1&&raw?.type==='npcTalk'&&raw.action===[dialogue.npcId,dialogue.npcName,dialogue.text,dialogue.reply].join('|')&&raw.taskPoint===dialogue.point&&raw.pointNum==='1'&&inScene(first);
  }
  async function action(body){
    if(busy||loading||!state||!root.BoxAPI?.request)return;
    const version=++writeVersion,view=uiVersion,requestScope=scope(),owner=ownerContext(),mayOpenCraft=craftTransition(body),mayOpenTrial=trialTransition(body),mayOpenPost=postTransition(body);let autoCraft=false,autoTrial=false,autoPost=false;readVersion++;busy=true;notice='';errorNotice=false;render();
    try{
      const data=await root.BoxAPI.request('/api/missions/action',{method:'POST',body,adoptProfile:false});
      if(version!==writeVersion||!sameScope(requestScope))return;
      if(body.missionId==='1027'&&owner!==ownerContext())return;
      if(!applyResponse(data,requestScope)){dirty=true;return;}
      autoCraft=mayOpenCraft&&craftStep()&&view===uiVersion&&!!layer;
      autoTrial=mayOpenTrial&&trialStep()&&selected==='1014'&&view===uiVersion&&!!layer&&data.profile&&valid(data.profile.revision)&&sameScope(requestScope,room(data.profile));
      autoPost=mayOpenPost&&postStep()&&selected==='1027'&&view===uiVersion&&currentUi()&&owner===ownerContext()&&data.profile&&valid(data.profile.revision)&&sameScope(requestScope,room(data.profile));
      if(body.action==='claim')rewardNotice=data.reward||{};
      if(body.action==='tutorialAcknowledge')notice='已经学会移动和切换场景啦！';
    }catch(error){if(version===writeVersion){notice=error.message||'操作未完成，请重试';errorNotice=true;if(onError)onError(error);}}
    finally{if(version===writeVersion){busy=false;if(autoCraft)openCraft(view,requestScope);else if(autoTrial)openTrial(view,requestScope);else if(autoPost)openPost(view,requestScope);if(layer&&view===uiVersion)render();if(dirty&&layer){dirty=false;queueRefresh();}}}
  }
  function renderCitizen(){
    const c=citizen(),row=make('div','mission-citizen');
    row.id='missionCitizen';row.hidden=!citizenExpanded;
    const label='公民 LV '+shown(c.level);
    if(root.BoxGame?.openCitizenStatus){
      const card=button('mission-level mission-status-open',label,()=>{
        if(!citizenExpanded||!nodeGuard(card,captured)||!root.BoxGame?.openCitizenStatus)return;
        close(false);root.BoxGame.openCitizenStatus();
      },busy||loading);
      card.setAttribute('aria-label','查看公民活力和状态');card.title='查看公民活力和状态';row.append(card);
    }else row.append(make('strong','mission-level',label));
    const experience=make('div','mission-experience');experience.append(make('span','mission-xp','经验 '+shown(c.xp)+(c.nextLevelXp===null?'':' / '+shown(c.nextLevelXp))));
    const track=make('div','mission-xp-track'),bar=make('span','mission-xp-fill');
    const base=catalog?.reconstructedRules?.levelThresholds?.[Math.max(0,(c.level||1)-1)]||0;
    let fraction=c.xp===null?0:c.nextLevelXp===null?1:Math.max(0,Math.min(1,(c.xp-base)/Math.max(1,c.nextLevelXp-base)));
    bar.style.width=(fraction*100)+'%';track.setAttribute('role','progressbar');track.setAttribute('aria-label','公民经验');if(c.xp!==null)track.setAttribute('aria-valuenow',String(c.xp));if(c.nextLevelXp!==null)track.setAttribute('aria-valuemax',String(c.nextLevelXp));track.append(bar);experience.append(track);row.append(experience);
    const captured=captureUi();
    const medals=button('mission-medals','勋章 '+shown(c.medals),()=>{
      if(!citizenExpanded||!nodeGuard(medals,captured)||!root.BoxGame?.openMedals)return;
      close(false);root.BoxGame.openMedals();
    },busy||loading||!root.BoxGame?.openMedals);
    medals.title='打开荣誉墙，查看或佩戴勋章';
    const honor=make('div','mission-honor');honor.append(make('span','mission-honor-total','荣誉 '+shown(c.honor)),make('span','mission-love','♥ '+shown(c.love)),make('span','mission-happiness','☺ '+shown(c.happiness)),make('span','mission-flowers','✿ '+shown(c.redFlowers)),medals);row.append(honor);return row;
  }
  function renderList(){
    const list=make('div','mission-book-list'),chapter=browsingChapter();
      for(const mission of chapterMissions(chapter)){const id=mission.id;
        const claimed=state?.claimed?.includes(id),active=state?.active?.id===id,available=state?.available?.id===id;
        const mark=claimed?'已完成':active?(state.active.status==='ready'?'可领奖':'进行中'):available?(state.available.unlocked?'可接受':'LV '+mission.level):'LV '+mission.level;
        const captured=captureUi(),item=button('mission-entry',mission.name,()=>{if(!nodeGuard(item,captured)||browsingChapter()!==chapter||!chapterMissions(chapter).some(row=>row.id===id))return;selected=id;tab='missions';presentation='auto';rewardNotice=null;render();},busy||loading);item.dataset.missionId=id;item.dataset.progress=claimed?'claimed':active?'active':'idle';item.setAttribute('aria-pressed',String(selected===id&&tab==='missions'));item.append(make('span','mission-entry-state',mark));
        if(!claimed){const icon=make('img','mission-entry-icon');icon.src='/legacy/canvas/yinwei/assets/'+(active||available&&state.available.unlocked?'mission-question-v2.png':'mission-lock-v2.png');icon.alt='';icon.draggable=false;item.append(icon);}list.append(item);
      }
    return list;
  }
  const materialArt=new Map([['71000017',0],['71000011',1],['71000013',2],['71000015',3],['71000009',4]]);
  const prizeImages=new Map([
    ['60001','/legacy/canvas/tetris/coin.svg'],
    ['60002','/legacy/UI/missions/honor-60002-v1.png'],
    ['71000008','/legacy/UI/missions/glass.svg'],
    ['71000014','/legacy/UI/missions/worm.svg'],
    ['22000016','/legacy/life/episode2/produce-dotgrass-v1.png']
  ]);
  function prizePicture(container,id,cls){
    const key=String(id),src=prizeImages.get(key),index=materialArt.get(key);
    if(src){
      const item=make('img',cls);item.src=src;item.alt='';item.draggable=false;container.append(item);return true;
    }
    if(Number.isInteger(index)){
      const icon=make('span',cls+' mission-reward-material');
      icon.setAttribute('aria-hidden','true');icon.dataset.materialId=key;
      icon.style.backgroundPosition=(index%3*50)+'% '+(Math.floor(index/3)*100)+'%';container.append(icon);return true;
    }
    return false;
  }
  function rewards(mission){
    const box=make('div','mission-rewards');box.setAttribute('role','group');box.setAttribute('aria-label','任务奖励预览');box.append(make('strong','','本节奖励：'),make('span','mission-reward-preview-label','任务奖励预览'));
    for(const reward of mission.rewards||[]){const row=make('span','mission-reward'),label=reward.name+' × '+shown(reward.quantity);let pictured=false;row.setAttribute('role','group');row.setAttribute('aria-label',label);row.title=label;
      pictured=prizePicture(row,reward.id,'mission-reward-icon');if(!pictured)row.append(make('span','mission-reward-fallback-name',reward.name));row.append(make('span','mission-reward-label',label));const amount=make('span','mission-reward-amount',shown(reward.quantity));amount.setAttribute('aria-hidden','true');row.append(amount);box.append(row);
    }return box;
  }
  function npcCard(mission,active){
    const step=active?mission.steps?.find(row=>row.number===active.step):mission.steps?.[0],dialogue=step?.dialogues?.[active?.dialogueIndex||0];
    if(dialogue?.npcId!=='hznc_1')return null;
    const card=make('div','mission-npc-card'),portrait=make('img','mission-npc-portrait');card.dataset.npcId=dialogue.npcId;portrait.src='/legacy/UI/missions/scarecrow-hznc-1-v1.png';portrait.alt=dialogue.npcName;portrait.draggable=false;
    card.append(make('span','mission-npc-step',shown(step.number)),portrait,make('span','mission-npc-caption',dialogue.npcName));return card;
  }
  function receiptPopup(data,dismiss){
    const popup=make('div','mission-prize-card');
    popup.setAttribute('role','group');popup.setAttribute('aria-label','任务完成');
    popup.append(make('strong','mission-prize-title','任务完成'));
    const prizes=make('div','mission-prizes');
    const add=(name,n,id)=>{
      if(!valid(n)||!n)return;
      const card=make('div','mission-won');
      if(!prizePicture(card,id,'mission-won-img'))card.append(make('span','mission-won-box','✦'));
      card.append(make('b','',n),make('span','mission-won-label',name));prizes.append(card);
    };
    add('荣誉',data.honor,'60002');
    add('盒币',data.coins,'60001');
    for(const row of [...(data.produce||[]),...(data.items||[])])
      add(row.name,row.quantity,row.id);
    if(!prizes.children.length)prizes.append(make('span','', '任务已完成'));
    popup.append(prizes,button('mission-primary','知道了',dismiss||(()=>{
      if(rewardNotice!==data||busy||!currentUi())return;
      rewardNotice=null;
      if(chapterMissions(browsingChapter()).some(row=>row.id===state.available?.id))selected=state.available.id;
      presentation='auto';render();
    }),!dismiss&&busy));
    return popup;
  }
  // A successful delivery carries the same authoritative reward as an ordinary
  // mission claim. No second write, no cached/estimated payout on the client.
  function deliveryReceipt(data,dismiss){
    const p=data?.profile,here=scope(),missions=data?.missions;
    if(here.scene!=='farm'||!here.account||!p||!sameScope(here,room(p))||!valid(p.revision)||
       String(p.visitOwner||p.account)!==here.account||data.replayed!==false||!data.receiptId||data.sale?.id!==data.receiptId||
       String(data.delivery?.owner?.account)!==here.account||!missions)return null;
    // Delivery already adopted this profile. Do not broadcast it (and refresh farms) twice.
    if(liveProfile().revision!==p.revision)return null;
    state=missions;setHint(state);emit();
    if(layer)render();
    const reward=data.missionReward;
    if(reward?.id!=='1006'||!Array.isArray(missions.claimed)||!missions.claimed.includes(reward.id)||
       !valid(reward.honor)||!valid(reward.coins)||!Array.isArray(reward.produce)||!Array.isArray(reward.items))return null;
    return receiptPopup(reward,dismiss);
  }
  function renderMissionDetail(){
    const detail=make('div','mission-book-detail');
    if(tab==='tutorial'){detail.append(renderTutorial());return detail;}
    const mission=currentMission();if(mission)detail.append(make('p','mission-intro',mission.intro||''));detail.append(renderPage());if(mission)detail.append(rewards(mission));return detail;
  }
  function location(step,mission){
    if(!step?.sceneIds?.length)return null;
    const row=make('div','mission-location','任务地点：'+[...new Set(step.sceneIds.map(sceneName))].join(' / '));
    if(!inScene(step))row.append(button('mission-small-button','前往任务地点',()=>goTo(step,mission),busy||loading));return row;
  }
  function renderTutorial(){
    const content=make('div','mission-book-page mission-tutorial-page');content.append(make('h2','mission-name','初来盒子世界'),make('p','mission-intro','在地面上点击，让小盒子跳到那里。再从地图或场景入口去一个新地方吧！'));
    const tutorial=state?.tutorial;
    content.append(make('p','mission-tutorial-step','① 移动小盒子　'+(tutorial?tutorial.moved?'已完成':'还没有完成':'—')),make('p','mission-tutorial-step','② 切换一个场景　'+(tutorial?tutorial.changedScene?'已完成':'还没有完成':'—')));
    if(tutorial?.acknowledged)content.append(make('p','mission-complete','你已经学会啦！欢迎来到盒子世界。'));
    else content.append(button('mission-primary','我学会了',()=>{if(state?.tutorial?.moved&&state.tutorial.changedScene)action({action:'tutorialAcknowledge'});},busy||loading||!tutorial?.moved||!tutorial.changedScene));
    return content;
  }
  // A marker is only a route into the existing server-backed task. Never accept,
  // claim, advance dialogue or enter a performance just by playing a clip.
  const storyKeys=new Map([['1001:1:gmzx_donghua01','night'],['1002:3:gmzx_donghua02','applause'],
    ['1005:1:gmzx_donghua03','straw'],['1006:1:gmzx_donghua04','petals']]);
  const shownStories=new Set();
  let marker=null,markerKey='',hint=null,hintAccount='';
  function setHint(next){
    const p=liveProfile();hint=next;hintAccount=String(p.account||'');paintMarker();
  }
  function paintMarker(){
    const p=liveProfile(),s=scene(),who=String(p.account||'');
    const own=who&&who===hintAccount&&String(p.visitOwner||who)===who&&String(root.BoxSocial?.owner?.account||who)===who;
    const id=hint?.active?.id||hint?.available?.id;
    const yard=own&&['home','homeEarly'].includes(s)&&['1001','1002','1003','1004'].includes(id);
    const farm=own&&s==='farm'&&['1005','1006','1007','1008'].includes(id)&&(!root.BoxFarm?.ownerAccount||String(root.BoxFarm.ownerAccount)===who);
    const available=hint?.active||hint?.available?.unlocked;
    const key=(yard||farm)&&available?[who,s,id,hint?.active?.status,hint?.active?.step].join(':'):'';
    if(marker&&marker.isConnected&&key===markerKey&&marker.dataset.owner===ownerContext())return;
    marker?.remove();marker=null;markerKey=key;
    const container=$('#mapContainer');
    if(!key||!container)return;
    const npc=yard?'嘎嘎':'稻草人灰灰',title=npc+' · '+({'1001':'找呀找呀找朋友','1002':'一起当主角','1003':'帮助别人的快乐',
      '1004':'小家的装扮','1005':'稻草人灰灰','1006':'传说中七色花','1007':'放蝴蝶','1008':'关水龙头'}[id]);
    const entry=button('story-npc-entry '+(yard?'gaga-entry':'huihui-entry'),'',event=>{
      event.stopPropagation();
      if(entry!==marker||busy||markerKey!==key||scope().account!==who||scene()!==s||ownerContext()!==owner)return;
      root.BoxGame?.closePanels?.();root.BoxGame?.stop?.();open(id);
    });
    const owner=ownerContext();entry.title=title;entry.setAttribute('aria-label',title);entry.addEventListener('pointerdown',event=>event.stopPropagation());
    entry.append(make('span','story-npc-sign',hint?.active?.status==='ready'?'?':'!'));
    if(yard)entry.append(make('span','story-npc-name',npc));
    entry.dataset.owner=owner;marker=entry;container.append(entry);
  }
  function playDialogueIntro(talk){
    if(busy||loading||talk.active.dialogueIndex!==0||!root.BoxCinema?.story)return;
    const clip=talk.step.actions?.find(row=>row.type==='movie');
    const id=storyKeys.get([talk.mission.id,talk.active.step,clip?.action].join(':'));
    if(!id||(id==='applause'&&dragonEncore(talk.mission,talk.active)))return;
    const key=scope().account+':'+id;
    if(shownStories.has(key))return;
    if(root.BoxCinema.story(id,layer))shownStories.add(key);
  }
  // The chapter pages in episodes 01/02 show all steps at once, not just
  // the last NPC. Art and actions here are an allow-list; counts, dialogue,
  // eligibility and completion always come from the current server response.
  const stripArt=new Map([
    ['1001',['gaga']],['1002',['stage','stage','stage']],
    ['1003',['vine','vine','water']],['1004',['shop','shop','shop','gaga']],
    ['1005',['grey']],['1006',['grey','sow','care','harvest','delivery']],
    ['1007',['grey','butterfly','study']],['1008',['grey','tap']]
  ]);
  const links=new Map([
    ['1010:2',['car-pk','选好友 · 参观车库','BoxSocial','open']],
    ['1017:2',['friendship','查找盒子交朋友','BoxSocial','findFriends']],
    ['1018:2',['scene-interaction','查看车站垃圾箱','BoxStationInteractions','openStation','station-trash']],
    ['1018:3',['scene-interaction','看看流浪小狗','BoxStationInteractions','openStation','station-dog']],
    ['1025:2',['bank','打开银行 ATM','BoxGame','openActivity','openATM','盒子银行 ATM']],
    ['1039:2',['mall-purchase','打开盒子商城','BoxGame','openFrame','canvas/mall/mall.html','盒子商城']],
    ['1044:3',['oath','打开三人结义垫','BoxOath','open']],
    ['1046:2',['flea-market','进入 01 号厅','BoxScenes','load','shichang01']],
    ['1010:3',['car-build','打开赛车研发','BoxGarageWorkshop','openResearch']],
    ['1010:4',['car-market','逛逛车库市场','BoxGarageWorkshop','openMarket']],
    ['1011:2',['car-rally','查看拉力赛报名','BoxGarageGrowth','openRally']],
    ['1013:2',['spirit-hatch','打开孵化箱','BoxCompanions','openIncubator']],
    ['1014:3',['spirit-treasure','带精灵去寻宝','BoxGame','openActivity','spiritTreasure','精灵寻宝']],
    ['1022:2',['rules-reading','翻开公民守则','BoxGame','openActivity','citizenRules','翻开公民守则']],
    ['1022:4',['account-security','阅读盒号保护说明','BoxGame','openActivity','protection','阅读盒号保护说明']],
    ['1023:3',['help-reading','查看帮助中心','BoxHandbook','showHelp']],
    ['1026:2',['mail-game','帮伊妹妹分拣包裹','BoxGame','openActivity','mailhelper','邮局小帮手']],
    ['1028:2',['book-reading','打开图书角书架','BoxLibrary','open']],
    ['1029:2',['story-reading','阅读故事泡泡','BoxGame','openActivity','storyMachine','阅读故事泡泡']],
    ['1029:3',['story-submit','投稿小故事','BoxGame','openActivity','storyBox','投稿小故事']],
    ['1030:2',['mook-reading','翻看 MOOK','BoxGame','openActivity','mook','翻看 MOOK']],
    ['1031:2',['painting-submit','到画板上涂鸦','BoxGame','openActivity','doodle','到画板上涂鸦']],
    ['1031:3',['painting-view','打开作品展示墙','BoxGame','openActivity','doodleShow','打开作品展示墙']],
    ['1032:4',['yinwei-sale','出售隐卫材料','BoxGame','openActivity','lu88Sale','出售隐卫材料']],
    ['1033:3',['catchbaozi','玩接包子','BoxGame','openActivity','baozi2','接包子']],
    ['1035:3',['24point','挑战 24 点','BoxGame','openActivity','g24point','24点']],
    ['1042:3',['dumplings','参加食神饺子会','BoxGame','openActivity','jiaozihui','食神饺子会']],
    ['1036:2',['drawguess','进入一人画大家猜','BoxGame','openActivity','drawAndGuess','一人画大家猜']],
    ['1036:3',['supperzzle','玩快餐对对碰','BoxGame','openActivity','peng','快餐对对碰']],
    ['1036:4',['topic-chat','打开话题泡泡','BoxGame','openActivity','cafe2-topic','话题泡泡']],
    ['1037:3',['diy-reading','查看 DIY 作品册','BoxGame','openActivity','diyBook','查看 DIY 作品册']],
    ['1002:2',['theater','进入百盒汇剧场','BoxTheater','open']],
    ['1003:2',['dream-vine','打开梦想之藤','BoxDream','open']],
    ['1003:3',['dream-vine','拜访好友，帮忙浇水','BoxDream','openFriends']],
    ['1004:3',['furniture-purchase','打开家具店','BoxHome','showWarehouse','store']],
    ['1006:2',['farm-sow','打开种子仓库','BoxFarm','showDrawer','seeds']],
    ['1006:3',['farm-care','打开浇水和阳光工具','BoxFarm','showDrawer','tools']],
    ['1006:4',['farm-harvest','查看成熟作物','BoxFarm','showHarvest']],
    ['1006:5',['farm-sale','打开农场送货','BoxFarmDelivery','open']],
    ['1007:2',['farm-butterfly','打开蝴蝶之家','BoxFarm','showButterflies']],
    ['1007:3',['farm-breeding','打开种子研究所','BoxFarm','showStudy']],
    ['1008:2',['farm-tap','拜访好友，帮忙关水龙头','BoxSocial','open']]
  ]);
  function destination(mission,active,step){
    const op=links.get(mission.id+':'+step.number);
    if(!op||active?.id!==mission.id||active.step!==step.number||active.status!=='active'
      ||active.dialogueIndex!==step.dialogues.length||!inScene(step)
      ||!step.requirements.some(req=>req.kind===op[0])||!active.requirements?.some(req=>req.kind===op[0]))return null;
    return op;
  }
  function linkToStep(mission,active,step){
    const op=destination(mission,active,step);
    if(!op)return null;
    const captured=captureUi(),p=liveProfile(),guest=p.visitOwner&&p.visitOwner!==p.account;
    const visit=guest&&mission.id==='1007',friendCar=guest&&op[0]==='car-pk';
    const hall=op[0]==='flea-market'&&fleaHall();
    let [,title,host,actionName,...args]=op;
    if(visit&&step.number===3){
      title='回自家种子研究所';actionName='studyAtHome';
    }else if(friendCar){
      title='查看好友赛车 · 发起 PK';host='BoxGarageGrowth';actionName='openCars';
    }else if(hall){
      // Mirror one deliberate stall click. Never auto-rent, buy or report a task point.
      const zone=Number(hall[1]),data=root.BoxFleaMarket?.state;
      const slot=(data?.zone===zone&&data.slots?.find(s=>s.stall)?.slot)||1;
      title='查看 '+slot+' 号摊位';host='BoxFleaMarket';actionName='openStall';args=[zone,slot];
    }
    function validTarget(){
      if(typeof root[host]?.[actionName]!=='function'||root[host]?.busy)return false;
      const p=liveProfile(),who=String(p.account||'');
      if(visit)return root[host].missionVisit===true;
      if(friendCar)return p.visitOwner===root.BoxSocial?.ownerForScene?.('garage');
      if(host==='BoxSocial'||host==='BoxDream'&&actionName==='openFriends')return true;
      if(String(p.visitOwner||who)!==who||String(root.BoxSocial?.owner?.account||who)!==who)return false;
      if(host==='BoxFarm'||host==='BoxFarmDelivery'){
        return root.BoxFarm?.active!==false&&String(root.BoxFarm?.ownerAccount||who)===who;
      }
      return true;
    }
    const go=button('mission-primary mission-route',title,()=>{
      if(!nodeGuard(go,captured)||!validTarget()||destination(mission,state.active,step)!==op)return;
      close(false);root[host][actionName](...args);
    },busy||loading||!validTarget());
    return go;
  }
  function stepStrip(mission,active,claimed){
    const tiles=stripArt.get(mission.id);
    if(!tiles||tiles.length!==mission.steps?.length)return null;
    const strip=make('div','mission-strip');strip.setAttribute('role','group');strip.setAttribute('aria-label','任务步骤');
    for(const [index,step] of mission.steps.entries()){
      const number=step.number,finished=claimed||active?.status==='ready'||number<active?.step;
      const current=!finished&&number===active?.step;
      const req=current?active.requirements?.[0]:null;
      const progress=req&&req.kind!=='dialogue'?' ('+shown(req.current)+'/'+shown(req.count)+')':'';
      const label=step.name+progress;
      const tile=make('div','mission-tile');tile.dataset.step=String(number);
      tile.dataset.state=finished?'done':current?'now':'later';
      if(current)tile.setAttribute('aria-current','step');
      const pin=make('span','mission-npc-step',shown(number));
      const art=tiles[index],icon=make('span','mission-tile-image goal-'+art);
      icon.setAttribute('aria-hidden','true');tile.title=step.tip||step.name;
      const who=step.dialogues?.[0]?.npcId;
      if(art==='grey'&&who!=='hznc_1'||art==='gaga'&&who!=='_gaga_1')icon.className='mission-tile-image';
      tile.append(pin,icon,make('span','mission-tile-label',label));
      if(finished)tile.append(make('span','mission-done','完成'));
      strip.append(tile);
    }
    return strip;
  }
  // Replays have separate receipts and must never select, advance or reset
  // an in-progress chapter of the citizen book.
  let taleKey='mariana';
  function renderTales(){
    const pos=liveProfile().marianaAlert||0,press=liveProfile().pressTrail||0;
    const frog=liveProfile().summerStories?.frog||{step:0,marks:0};
    const frogHint=['湿地 · 阿瓜的号召','去城西找公主','部落 · 荆棘草 '+frog.marks+'/10','把草送回城西',
      '陪公主去见阿瓜','黑洞 · 麻绳 '+(frog.marks-10)+'/10','带麻绳回湿地','雷区 · 找雷老虎',
      '传一局 TT 雷','找雷老虎取蓝舌火','回湿地解除魔法','已完成 · 妮妮的谢礼'];
    const festival=liveProfile().summerStories?.duanwu||{step:0,marks:0};
    const gathering=festival.marks===1?'去湿地采菖蒲':festival.marks===2?'去小庄采艾草':'采艾草和菖蒲';
    const buzzStep=liveProfile().summerStories?.buzz?.step??0;
    const plankStep=liveProfile().summerStories?.plank?.step??0;
    const ringStep=liveProfile().summerStories?.rings?.step??0;
    const people=['烦不怕站长','Panda 神','克拉妈妈','七大大'];
    const lead=pos!==3?'先完成马里亚纳告急':!press?'向市长报名':press===10?'已交稿 · 看采访相册':
      press===9?'带四张照片回议事厅':(press%2?'采访':'留影 · ')+people[Math.floor((press-1)/2)];
    const panda=liveProfile().pandaStory||{step:0,correct:0};
    const glass=root.BoxGlass?.active(liveProfile().summerStories);
    const cater=liveProfile().caterpillar?.step??0;
    const rows=[
      ['mariana','马里亚纳告急','openMariana','UI/item/12124.svg',
        '土鱼沟冒出了滚烫的岩浆！烦不怕站长听说作作有件急事，正在找人帮忙。能替他把告急照片送到议事厅吗？',
        ['去中央车站找烦不怕','戴鲨鱼帽，找作作身旁的照片','把照片交给巴拉布市长','已完成'][pos],
        '100 盒币 · 1 荣誉 · 5 个照相机'],
      ['reporters','盒子通讯员','openReporters','UI/item/magic-camera.svg',
        '带着照相机，把土鱼沟的消息捎给四位老朋友。每到一站，先聊一聊，再拍一张旅行照。',lead,
        '四站采访相册 · 可选发推推卡'],
      ['sprint','急速前进 3','openSprint','canvas/rainmaking/assets/public/clock.png',
        '个人连续闯六关，或和两位朋友一起领辅导员的任务卡，每人两关。结算后再退出小游戏。','个人六关 · 三人团队赛',
        '按周记录本服最快用时'],
      ['water','水龙神的传人','openWaterMirror','world-atlas/assets/characters/zuozuo.png',
        '跟着海底的线索去拜访小马枪枪、作作和 Panda 神，再试试解开石块上的谜题。','打开调查笔记','解开谜题，阅读结局'],
      ['bless','新年好之送祝福','openBlessings','map/npc/yambean.png',
        '地瓜备了四张贺卡。去盒子广场找他，再把祝福送到海里的老朋友手中吧！','翻开送福手册','重温奖励 · 福袋 1 个'],
      ['rings','五彩环的秘密','openSummer','canvas/summer/rings.svg',
        '菠菜和米诺想办一场夏季争霸赛。跟着旧照片上的线索，找回太空站里蒙尘的五彩环吧！',
        ['去咖啡馆找菠菜','问问巴拉布市长','在太空站找五彩环','去蚂蚁商城借工具','找到红色水桶','回太空站擦亮五色','已完成 · 找汤圆'][ringStep],
        '魔法汤圆 × 1'],
      ['plank','残缺的木板','openPlank','canvas/casebook/board.svg',
        '是谁偷偷咬坏了看台？和菠菜、米诺一起，从木板上留下的两排牙印开始调查。',
        ['查看车站木板','去书屋找啾啾','重回现场调查','去魔法树屋','商量对策','已完成 · 看台修好啦'][plankStep],
        '剧情重温 · 修复车站看台'],
      ['buzz','防蚊小妙招','openBuzz','map/npc/restored/park-snack.svg',
        '奶泡泡的点心摊上多了个不请自来的客人！带上他的纸条，去花生星球问问发明家 8P。',
        ['去乐园找奶泡泡','去花生星球找 8P','把妙招带给小妞','已完成 · 牧场好梦'][buzzStep],
        '剧情重温 · 夏夜的小发明'],
      ['frog','青蛙公主','openFrog','canvas/pond/nini.svg',
        '阿瓜在城西看见了失散的阿花！那顶小皇冠下面，是他的老朋友，还是一位迷了路的公主？',
        frogHint[frog.step],'两章故事 · 纪念礼为公主魔法棒 × 1'],
      ['duanwu','快乐过端午','openDuanwu','canvas/duanwu/zongzi.svg',
        '食神奶奶想在农舍门边挂两束香草。提着小竹篮出发，再去问问啾啾，端午为什么要吃粽子呢？',
        ['去农舍找食神奶奶',gathering,'把香草挂上门','去书屋找啾啾','回农舍折粽叶','装入糯米','系紧棉绳','已完成 · 粽香满屋'][festival.step],
        '本地重温 · 竹篮里的蜜枣 × 1'],
      ['mirage','恐龙岛的蜃景','openMirage','canvas/mirage/lens.svg',
        '菠菜听长老说，龙嘴的海面上有时会浮起一座城。准备好探险装备，登上龙嘴去看个究竟。',
        ['昆塔山洞听故事','去城西找淘店长','用炫彩石换装备','登上龙嘴看海面','去书屋问啾啾','回昆塔山洞','已完成 · 翻看手记'][liveProfile().summerStories?.mirage?.step??0],
        '探险手记 · 换装备需一颗炫彩石'],
      ['captain','小黑妞米诺','openCaptain','UI/spirit-learning/mino-v1.svg',
        '奥运争霸赛开始了，米诺队长怎么还没来？去妞妞小庄的农舍看看，再帮她找两样东西吧！',
        ['去农舍找米诺','请教咪咪美人鱼','去牧场找小妞','收集三种草换牛奶','找小马枪枪拿珍珠粉','回农舍交给米诺','已完成 · 队长归队'][liveProfile().summerStories?.captain?.step??0],
        '队长手记 · 在好友小家锄草，各需三棵'],
      ['pearl','找珍珠','openPearlBook','canvas/pearls/shell.svg',
        '抱抱兔要用三种食材做菜。问问咪咪美人鱼，挑一样去找，再和朋友凑齐另外两样吧！',
        ({select:'到歌舞城找美人鱼',search:'查看寻物地点',done:'已换珊瑚 · 去开贝壳'})[liveProfile().pearlHunt?.phase]||'到咖啡馆接委托',
        '小力菠菜、马马哈鱼和木木龙果 · 各一份换珊瑚'],
      ['galaxy','银河七号','openGalaxyBook','canvas/assemble_no7/assets/head_top.bb255e10.png',
        '听说矿场的宝石藏得很深！从游戏大棚找第一根定位杆，收好六件零件，去花生星球组装银河七号。',
        '翻看寻宝路线','从六处分别寻找，或去梦乡收集'],
      ['strange',glass?.chapter.title||'魔镜任务','openGlass','canvas/looking-glass/mirror.svg',
        glass?.chapter.start||'翻开魔镜调查簿，重温米诺和菠菜的故事。',
        glass?.label||'已完成 · 重温调查',
        '魔镜任务 · 点击场景里的小镜子继续调查'],
      ['horn','迷音喇叭','openHorn','canvas/horn/horn.svg',
        '大眼小鬼从电视购物买了件怪东西。跟着菠菜和米诺去盒子广场，看他想做什么。',
        ['看看电视广告','和菠菜米诺看练习','把弯管接到消声箱','已完成 · 可再玩'][liveProfile().summerStories?.horn?.step??0],
        '在盒子广场点金色喇叭 · 八月故事'],
      ['crater','巨坑之谜','openCrater','canvas/crater/clue.svg',
        '远方的问候 · 昨晚一声巨响，连房子都在晃。和奶泡一起去议事厅问问市长吧。',
        ['找市长打听巨响','找路易88问消息','到码头找菠菜','已完成 · 查看证词'][liveProfile().summerStories?.crater?.step??0],
        '走访三位知情人 · 追查恐龙岛上的巨坑'],
      ['pandaEggs','寻找福蛋','openPandaEggs',panda.step>=6?'UI/item/12802.svg':panda.step>=3?'UI/item/12803.svg':'UI/item/12801.svg',
        panda.step===9?'三颗福蛋都回家啦！PANDA 神送的派派福熊猫沙发可以摆在家里。':
        panda.step>=6?'最后一颗是健康蛋。接下任务，带上冰弹和火球，迎战巨蚊兽，再去妞妞小庄找一找。':
        panda.step>=3?'PANDA 神听说幸运蛋出现在龙嘴。接下委托，戴好救生圈，乘哒哒号去恐龙岛找找吧。':
        'PANDA 神研制的三颗福蛋不见了！到干巴巴湿地的魔法树屋找他，先帮忙寻找红色的智慧蛋吧。',
        ['去树屋找 PANDA 神',panda.correct===3?'去火焰山找智慧蛋':'知识大富翁 · '+panda.correct+'/3','去树屋交还智慧蛋','寻找幸运蛋',
          panda.passage?.climbed?'去龙嘴找幸运蛋':panda.passage?.server===liveProfile().server?'挑战登上龙嘴':'去码头乘哒哒号',
          '回树屋交还幸运蛋','寻找健康蛋',panda.hunt?.won?'去妞妞小庄找健康蛋':'迎战巨蚊兽',
          '回树屋交还健康蛋','已交还三颗福蛋'][panda.step],
        panda.step>=6?'健康蛋 · 冰弹与火球':panda.step>=3?'幸运蛋 · 乘哒哒号登上龙嘴':'智慧蛋 · 每隔三分钟答一题'],
      ['bean','迷糊豆','openBeanStory','canvas/bean-story/bean.svg',
        '绿洲里多了一块田。兔子怪怪种的豆子，怎么会出现在米诺的零食袋里？跟着菠菜去找她吧！',
        '追踪零食袋 · 继续故事','金钥匙一把 · 和城东羊皮卷的简版谜题共用'],
      ['sprintFive','急速前进⑤个人赛','openSprintFive','life/showroom/sprint-five.svg',
        '中央车站发出新挑战！去院子扎梦想泡泡，回农场收甜蜜蜂巢，再到样板房找小木刷。三关要按顺序完成。','每关 51 次 · 可跨天继续',
        '三关点亮后回车站领家具奖杯'],
      ['homework','赶作业的奶泡','openHomework','map/npc/restored/park-snack.svg',
        '暑假快过完了，奶泡还躲在农舍赶作业。明明写完了一本，桌上怎么又多了一本？',
        '去妞妞小庄找菠菜','开学故事 · 找出多出来的作业'],
      ['teachers-day','奇怪的教师节礼物','openTeachersDay','canvas/teachers-day/squirrel.svg',
        '奶泡要送给语文老师的画像，怎么长出一对兔耳朵？先去 BOX 乐园看看米诺和她的小松鼠。',
        '去 BOX 乐园找米诺','教师节故事 · 找回画像，参加班会'],
      ['help-desk','帮助中心','openHelpDesk','canvas/help-desk/letter.svg',
        '豆豆蹲在盒子广场抹眼泪。陪她去议事厅提问，看看丢失的东西能不能找回来。',
        '去吐哈拉沙漠找知道先生','本机故事 · 只选练习卡片'],
      ['colour','黑白的盒子世界','openColour','canvas/colour/book.svg',
        '金字塔旁有本书在动！跟菠菜找回消失的颜色。',
        '两章手记 · '+(liveProfile().colourStory?.step??0)+'/9','本机提炼用一颗尖晶石'],
      ['shadow','黑衣人的阴谋','openShadow','canvas/potion/flask.svg',
        '路易88在推销一瓶精灵药水。黑影一闪就没了，菠菜和米诺又在争什么？从城西追到码头找找看。',
        ['城西问路易88','辨认黑影去向','城东听两人说','问下一站','码头找脚印','调查药水','完成 · 翻看线索'][liveProfile().summerStories?.shadow?.step??0],
        '精灵药水手记 · 本机叙述，不发实物奖励'],
      ['tiny','迷你小绿仙','openTiny','canvas/potion/green.svg',
        '米诺给精灵蛋用了药水，蛋好像变了！去城东量一量，再带故事里的小绿仙到绿洲试试身手。',
        liveProfile().summerStories?.shadow?.step===6?
          ['城东找米诺','量量精灵蛋','选小绿仙','绿洲试身手','停战救助','完成 · 回看试战'][liveProfile().summerStories?.tiny?.step??0]:'先查黑衣人的阴谋',
        '精灵药水手记 · 本机试战，不动自己的精灵'],
      ['remedy','特别的交易','openRemedy','canvas/potion/star-bottle.svg',
        '奶泡和地瓜有了主意。到码头贴好海报，再跟着黑衣人走，帮菠菜换回救小绿仙的解药。',
        liveProfile().summerStories?.tiny?.step===5?
          ['广场想办法','码头贴海报','城西找买家','回码头','给超人解药','收精灵解药','救小绿仙','完成 · 回看交易'][liveProfile().summerStories?.remedy?.step??0]:'先完成迷你小绿仙',
        '精灵药水手记 · 剧情交易，不扣盒币'],
      ['caterpillar','爱美的毛毛虫','openCaterpillar','UI/missions/worm.svg',
        '咪咪美人鱼要办选美大赛。帮城东的毛毛虫找到跳跃花，再给它做个树叶窝吧！',
        cater>=7&&cater<12?'从小庄进牧场 · 树叶 '+(cater-7)+'/5':
          ['歌舞城找咪咪','城东找毛毛虫','去魔法树屋','龙嘴采花','树屋交花','树屋问做窝','小庄找克拉妈妈'][cater]||
          ['树屋交树叶','去小庄看毛毛虫','商城找淘店长','小庄送镜子','已完成 · 回顾两章'][cater-12],
        cater>=15?'镜款已付 · 回顾不再扣费':'本机买镜需 50 盒币 · 购买前确认'],
      ['seal','封印恶魔蛋','openSeal','canvas/demon-seal/lamp.svg',
        '找回九张羊皮卷，点亮五盏笑脸灯，再带它们去封印恶魔蛋。',
        '两章手记 · '+(liveProfile().demonSeal?.step??0)+'/31','故事道具只记在手册里'],
      ['monster','梦乡惊现怪兽','openDreamMonster','canvas/yinwei/assets/kunta-equipment-v1/festival-cracker.svg',
        '《丑小龙的梦想②》啾啾收到一条怪兽出没的消息。去书屋读报道，再问问七大大。',
        ['去看看','书屋找啾啾','火焰山找七大大','捡鞭炮 '+(liveProfile().dreamMonster?.count??0)+'/50','回火焰山','戴头盔去梦乡','已完成 · 回顾'][liveProfile().dreamMonster?.step??0],
        '本机每束 5 个 · 任一处可反复捡'],
      ['otter','寂寞的水獭','openOtter','UI/item/12099.svg',
        '海滩小屋里的水獭好久没出门了。问问小马枪枪，再邀水獭看一场百盒汇吧！',
        ['第一章 · 寻找水獭','潜水客栈找小马','做好套餐问小土著','收完果实去海滩','第二章 · 邀请水獭','书屋找啾啾','部落问小土著','带 5 块冰西瓜','小庄找克拉妈妈','去海滩邀请','演完回到小庄','完成 · 回顾两章'][liveProfile().otterStory?.step??0],
        '本机冰西瓜按现有库存核对 · 不扣除'],
      ['scienceWeek','科学明星赛','openScienceWeek','canvas/science-week/10036-0.svg?v=video-761',
        '中央车站的辅导员在等你。每天来做一张五科试卷，交卷后再翻看每道题的解说。',
        '科普周 · 今天来答题','本机每周重温 · 达标领知道达人帽'],
      ['fatherGift','父亲节礼物','openFatherGift','canvas/father-gift/pair.svg',
        '小幽灵收藏的袜子找不到了。去可乐飞船听听他的心事，再顺着线索找回礼物吧。',
        '小幽灵的袜子 · 读手记','剧情线索独立保存，背包物品照旧。']
    ];
    const guard=captureUi(),list=make('div','mission-book-list');
    const pages=make('div','mission-book-pages'),right=make('section','mission-book-detail tale-detail');
    const header=make('div','mission-chapter-header');
    const size=8,index=Math.max(0,rows.findIndex(([id])=>id===taleKey));
    const page=Math.floor(index/size),count=Math.ceil(rows.length/size);
    taleKey=rows[index][0];list.className+=' tale-pages';
    header.append(make('h2','mission-chapter-name','剧情任务'),
      make('p','mission-chapter-progress','共 '+rows.length+' 个故事 · 第 '+(page+1)+' / '+count+' 页'));
    const nav=make('nav','mission-chapter-navigation');
    nav.setAttribute('aria-label','翻阅剧情任务');
    function select(node,at){
      if(!nodeGuard(node,guard)||!rows[at])return;
      taleKey=rows[at][0];render();
      panel?.querySelector('.tale-selected')?.focus({preventScroll:true});
    }
    const prev=button('mission-previous-chapter','上一页剧情',()=>select(prev,(page-1)*size),busy||loading||page===0);
    const nextPage=button('mission-next-chapter','下一页剧情',()=>select(nextPage,(page+1)*size),busy||loading||page+1>=count);
    nav.append(prev,make('span','mission-chapter-page',(page+1)+' / '+count),nextPage);
    for(const [id,name,method,src,story,next,gift] of rows.slice(page*size,(page+1)*size)){
      const at=page*size+list.children.length;
      const choose=button('mission-entry'+(taleKey===id?' tale-selected':''),name,()=>select(choose,at),busy||loading);
      choose.addEventListener('keydown',event=>{
        if(event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
        const jump={ArrowUp:at-1,ArrowDown:at+1,Home:0,End:rows.length-1,
          PageUp:page>0?(page-1)*size:-1,PageDown:(page+1)*size};
        if(!Object.hasOwn(jump,event.key))return;
        event.preventDefault();select(choose,jump[event.key]);
      });
      choose.setAttribute('aria-pressed',String(taleKey===id));
      choose.append(make('span','mission-entry-state',next));list.append(choose);
      if(taleKey!==id)continue;
      const picture=make('img','tale-picture');picture.src=src;picture.alt='';
      const start=button('tale-open',id==='sprint'||id==='sprintFive'?'打开任务卡':id==='mariana'&&pos===0?'马上去':'查看手册',()=>{
        if(!nodeGuard(start,guard)||taleKey!==id||typeof root.BoxGame?.[method]!=='function')return;
        close(false);root.BoxGame[method]();
      },busy||loading||typeof root.BoxGame?.[method]!=='function');
      right.append(make('h2','',name),make('p','',story),picture,make('b','',next),make('p','tale-gift',gift),start);
    }
    pages.append(list,right);
    const back=button('mission-story-back','返回公民任务',()=>{
      if(nodeGuard(back,guard)){tab='missions';render();}
    },busy||loading);
    panel.append(header,pages,nav,back);
  }
  function relatedTab(){
    const guard=captureUi(),item=button('mission-related-tab','相关\n故事',()=>{
      if(nodeGuard(item,guard))root.BoxCinema?.gallery?.();
    },busy||loading||!root.BoxCinema?.gallery);
    item.setAttribute('aria-label','相关故事');return item;
  }
  function currentTalk(){
    const mission=currentMission(),active=state?.active;
    if(tab!=='missions'||rewardNotice||!mission||active?.id!==mission.id||active.status!=='active')return null;
    const step=mission.steps?.find(row=>row.number===active.step),dialogue=step?.dialogues?.[active.dialogueIndex];
    if(!step||!inScene(step)||!dialogue||!valid(dialogue.actionIndex)||!dialogue.npcId||!['npcId','npcName','text','reply','point'].every(key=>typeof dialogue[key]==='string')||!valid(dialogue.pointNum))return null;
    const raw=step.actions?.[dialogue.actionIndex];
    const grey=dialogue.npcId==='hznc_1'&&(
      ['1005','1006'].includes(mission.id)&&step.number===1&&step.actions?.[0]?.type==='movie'&&storyKeys.has([mission.id,step.number,step.actions[0].action].join(':'))||
      ['1007','1008'].includes(mission.id)&&step.sceneIds?.includes('farm')
    );
    if(raw?.type!==(grey?'npcTalk':'missionNpcTalk')||raw.action!==[dialogue.npcId,dialogue.npcName,dialogue.text,dialogue.reply].join('|')||raw.taskPoint!==dialogue.point||Number(raw.pointNum||0)!==dialogue.pointNum)return null;
    return {mission,active,step,dialogue};
  }
  function dialogueText(value,fallback=''){return String(value||fallback).replace(/\{boxName\}/g,liveProfile().name||'小盒子');}
  function dragonEncore(mission,active){
    return mission.id==='1002'&&active.step===3&&active.theaterStory==='ugly-dragon';
  }
  function spoken(mission,active,dialogue){
    const text=dialogueText(dialogue.text);
    if(!dragonEncore(mission,active))return text;
    if(active.dialogueIndex===0)return '演《丑小龙的梦想》的时候，我刚上台紧张得连台词都快忘啦！看到伙伴们跟着小龙一起出发，心里就踏实了。';
    return text.replace('小红帽','《丑小龙的梦想》');
  }
  function replyControl(mission,active,step,dialogue,className='mission-reply'){
    const captured=captureUi(),control=button(className,dialogueText(dialogue.reply,'继续'),()=>{
      if(!nodeGuard(control,captured)||state.active?.id!==mission.id||state.active.status!=='active'||state.active.step!==active.step||state.active.dialogueIndex!==active.dialogueIndex||!inScene(step))return;
      action({action:'dialogue',missionId:mission.id,step:active.step,dialogueIndex:active.dialogueIndex});
    },busy||loading||!inScene(step));control.setAttribute('aria-label','回应 '+dialogueText(dialogue.npcName));return control;
  }
  function renderTalk(talk){
    const {mission,active,step,dialogue}=talk,name=dialogueText(dialogue.npcName),captured=captureUi();
    panel.dataset.npcId=dialogue.npcId;panel.append(make('h2','mission-talk-name',name));
    const source=Object.prototype.hasOwnProperty.call(talkPortraits,dialogue.npcId)?talkPortraits[dialogue.npcId]:null;if(source){const portrait=make('img','mission-talk-portrait');portrait.src=source;portrait.alt=name;portrait.draggable=false;panel.append(portrait);}
    const back=button('mission-talk-book','任务书',()=>{if(!nodeGuard(back,captured))return;presentation='book';render();},busy||loading);
    panel.append(make('p','mission-dialogue-text mission-talk-text',spoken(mission,active,dialogue)),replyControl(mission,active,step,dialogue,'mission-reply mission-talk-reply'),button('mission-close mission-talk-close','关闭对话',()=>close()),back);
    const status=make('p','mission-notice mission-talk-notice',busy?'正在确认…':notice);status.setAttribute('role',errorNotice?'alert':'status');panel.append(status);
  }
  function renderPage(){
    if(tab==='tutorial')return renderTutorial();
    const content=make('div','mission-book-page'),mission=currentMission();if(!mission){content.append(make('p','mission-intro','请选择一项公民任务。'));return content;}
    content.append(make('h2','mission-name',mission.name));
    if(rewardNotice){content.append(make('p','mission-complete','任务完成！奖励已经放进你的背包。'));const receipt=make('div','mission-receipt');for(const key of ['honor','xp','coins'])if(valid(rewardNotice[key])&&rewardNotice[key]>0)receipt.append(make('p','',({honor:'荣誉',xp:'经验',coins:'盒币'})[key]+' +'+rewardNotice[key]));for(const row of [...(rewardNotice.items||[]),...(rewardNotice.produce||[])])receipt.append(make('p','',row.name+' × '+shown(row.quantity)));content.append(receipt);return content;}
    const active=state?.active?.id===mission.id?state.active:null,claimed=state?.claimed?.includes(mission.id);
    const strip=stepStrip(mission,active,claimed);
    if(strip){
      content.className+=' mission-video-page';
      content.append(strip);
      if(strip.children.length>3)content.className+=' mission-two-rows';
      content.dataset.phase=claimed?'claimed':active?.status||'preview';
    }
    if(claimed){content.append(make('p','mission-complete','这项任务已经完成，奖励已领取。'));return content;}
    // Keep one portrait only, including the book view of the NPC dialogue.
    const card=active?.status!=='ready'&&npcCard(mission,active);
    if(card){
      if(strip&&strip.children[0]?.dataset.step==='1'&&(!active||active.step===1)){
        const tile=strip.children[0];tile.replaceChildren(card);
      }else if(!strip)content.append(card);
    }
    if(!active){
      content.append(make('p','mission-level-rule','要求：公民 LV '+mission.level));const first=mission.steps?.[0],where=location(first,mission);if(where)content.append(where);
      const available=state?.available?.id===mission.id&&state.available.unlocked;
      if(!available)content.append(make('p','mission-wait','请先完成前面的任务，并达到所需等级。'));
      content.append(button('mission-primary','接受任务',()=>{if(state.available?.id===mission.id&&state.available.unlocked&&inScene(first))action({action:'accept',missionId:mission.id});},busy||loading||!available||!inScene(first)));return content;
    }
    if(active.status==='ready'){
      content.append(make('p','mission-complete','任务已经完成，可以领取奖励啦！'));const last=mission.steps?.at(-1),where=location(last,mission);if(where)content.append(where);
      content.append(button('mission-primary','领取奖励',()=>{if(state.active?.id===mission.id&&state.active.status==='ready'&&inScene(last))action({action:'claim',missionId:mission.id});},busy||loading||!inScene(last)));return content;
    }
    const step=mission.steps?.find(row=>row.number===active.step);if(!step){content.append(make('p','mission-wait','步骤已变化，请刷新任务书。'));return content;}
    content.append(make('h3','mission-step-title','第 '+active.step+' / '+mission.steps.length+' 步　'+step.name),make('p','mission-step-tip',step.tip||''));const where=location(step,mission);if(where)content.append(where);
    const dialogue=step.dialogues?.[active.dialogueIndex];
    if(dialogue){
      if(strip)content.dataset.phase='talk';
      const talk=make('div','mission-dialogue');talk.append(make('strong','mission-npc',dialogue.npcName),make('p','mission-dialogue-text',spoken(mission,active,dialogue)));content.append(talk);
      content.append(replyControl(mission,active,step,dialogue));
    }else{
      if(strip)content.dataset.here=String(inScene(step));
      const requirements=make('div','mission-conditions');for(const req of active.requirements||[]){const current=valid(req.current)?req.current:null;requirements.append(make('p','mission-condition',(kinds[req.kind]||step.name)+'　'+shown(current)+' / '+shown(req.count)));}content.append(requirements);
      if(!strip)content.append(make('p','mission-wait','完成这个步骤的实际操作后，任务进度会更新。'));
      const route=linkToStep(mission,active,step);
      if(route){
        content.append(route);
        const now=strip?.children[step.number-1];
        if(now&&!route.disabled){
          now.dataset.link='true';now.title=route.textContent+' · '+step.tip;
          now.tabIndex=0;now.setAttribute('role','button');
          now.setAttribute('aria-label',step.name+'：'+route.textContent);
          now.addEventListener('click',()=>route.click());
          now.addEventListener('keydown',event=>{
            if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();route.click();}
          });
        }
      }
      if(craftStep(active)){const view=uiVersion,renderGuard=renderVersion,requestScope=scope();content.append(button('mission-primary','打开公民打造',()=>openCraft(view,requestScope,renderGuard),busy||loading||typeof root.BoxCraft?.open!=='function'));}
      if(trialStep(active)){const view=uiVersion,renderGuard=renderVersion,requestScope=scope();content.append(button('mission-primary','打开精灵试炼',()=>openTrial(view,requestScope,renderGuard),busy||loading||root.BoxCompanions?.busy||!trialPlace()||typeof root.BoxCompanions?.openTrial!=='function'));}
      if(postStep(active)){const view=uiVersion,renderGuard=renderVersion,requestScope=scope();content.append(button('mission-primary','打开邮局寄信',()=>openPost(view,requestScope,renderGuard),busy||loading||root.BoxPost?.busy||scene()!=='mail'||typeof root.BoxPost?.openCompose!=='function'));}
    }
    return content;
  }
  function render(){
    if(!panel||!currentUi())return;const focused=document.activeElement,hadFocus=panel.contains?.(focused),focusLabel=hadFocus?focused?.getAttribute?.('aria-label'):null;
    renderVersion++;
    panel.replaceChildren();panel.setAttribute('aria-busy',String(busy||loading));
    if(catalog&&state)syncChapter();const talk=presentation==='auto'?currentTalk():null;
    layer.className='mission-layer'+(talk?' mission-npc-mode':'');panel.className='mission-panel'+(talk?' mission-talk-panel':'');panel.setAttribute('aria-label',talk?dialogueText(talk.dialogue.npcName)+'的任务对话':'公民任务书');delete panel.dataset.npcId;
    if(talk){renderTalk(talk);restorePanelFocus(focusLabel,hadFocus);playDialogueIntro(talk);return;}
    const view=uiVersion,renderGuard=renderVersion,requestScope=scope();
    const citizenToggle=button('mission-citizen-toggle','公民资料',()=>{if(!browsingGuard(view,renderGuard,requestScope))return;citizenExpanded=!citizenExpanded;render();},busy||loading);citizenToggle.setAttribute('aria-expanded',String(citizenExpanded));citizenToggle.setAttribute('aria-controls','missionCitizen');
    panel.append(make('h1','mission-book-title','公民梦想'),button('mission-close','关闭任务书',()=>close()),make('span','mission-citizen-tab','公民\n宝典'),relatedTab(),button('mission-tutorial-tab','初来盒子世界',()=>{if(!browsingGuard(view,renderGuard,requestScope))return;tab='tutorial';rewardNotice=null;render();},busy||loading),citizenToggle,renderCitizen());
    if(['openFatherGift','openMariana','openReporters','openSummer','openMirage','openCaptain','openShadow','openTiny','openRemedy','openScienceWeek','openPearlBook','openGalaxyBook','openGlass','openBeanStory','openHomework',
        'openTeachersDay','openHorn','openSprintFive','openPandaEggs','openCrater','openPlank','openBuzz','openFrog','openDuanwu','openHelpDesk','openColour','openCaterpillar','openSeal','openDreamMonster','openOtter'].some(key=>root.BoxGame?.[key])){
      const tales=button('mission-tales','剧情任务',()=>{
        if(busy||loading||!browsingGuard(view,renderGuard,requestScope))return;
        tab=tab==='tales'?'missions':'tales';rewardNotice=null;render();
      },busy||loading);
      tales.setAttribute('aria-pressed',String(tab==='tales'));panel.append(tales);
    }
    if(root.BoxGame?.openBlessings){
      panel.append(button('mission-bless','新年送祝福',()=>{
        if(busy||loading||!browsingGuard(view,renderGuard,requestScope))return;
        close(false);root.BoxGame.openBlessings();
      },busy||loading));
    }
    const daily=root.BoxGame?.openDaily||root.BoxGame?.openHoney;
    if(daily)panel.append(button('mission-daily','每日任务',()=>{
      if(!browsingGuard(view,renderGuard,requestScope))return;
      if(!currentUi())return;
      close(false);daily();
    },busy||loading));
    if(tab!=='tales'&&root.BoxGame?.openWaterMirror){
      panel.append(button('mission-water','水龙神的传人',()=>{
        if(busy||loading||!browsingGuard(view,renderGuard,requestScope))return;
        close(false);root.BoxGame.openWaterMirror();
      },busy||loading));
    }
    if(!catalog||!state){panel.append(make('p','mission-loading',loading?'任务书正在打开…':notice||'任务书还没有载入。'));}
    else if(tab==='tales')renderTales();
    else{panel.append(renderChapter());const pages=make('div','mission-book-pages');pages.append(renderList(),renderMissionDetail());panel.append(pages,renderChapterNavigation());}
    const footer=make('div','mission-footer');footer.append(button('mission-refresh','刷新任务',()=>refresh(),busy||loading));const status=make('p','mission-notice',busy?'正在确认…':notice);status.setAttribute('role',errorNotice?'alert':'status');footer.append(status);panel.append(footer);
    if(rewardNotice&&tab==='missions'){
      const cover=make('div','mission-prize-cover');
      cover.append(receiptPopup(rewardNotice));panel.append(cover);
      for(const node of panel.querySelectorAll('button'))if(!cover.contains(node))node.disabled=true;
      cover.querySelector('button')?.focus({preventScroll:true});return;
    }
    restorePanelFocus(focusLabel,hadFocus);
  }
  function restorePanelFocus(focusLabel,hadFocus){if(!hadFocus)return;const next=focusLabel&&[...panel.querySelectorAll('button')].find(el=>el.getAttribute('aria-label')===focusLabel&&!el.disabled);if(next)next.focus({preventScroll:true});else panel.focus({preventScroll:true});}
  function mount(){
    if(layer)return;api.opened=++uiVersion;returnFocus=document.activeElement;uiOwner=ownerContext();
    layer=make('div','mission-layer');layer.id='missionLayer';panel=make('section','mission-panel');panel.tabIndex=-1;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','公民任务书');layer.append(panel);
    for(const event of ['pointerdown','pointerup','click'])layer.addEventListener(event,e=>e.stopPropagation());
    layer.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close();return;}if(event.key==='Tab'){const controls=[...panel.querySelectorAll('button')].filter(el=>!el.disabled);if(!controls.length){event.preventDefault();panel.focus();return;}const first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first.focus();}}});
    ($('#mapContainer')||document.body).append(layer);render();panel.focus({preventScroll:true});
  }
  function open(id,showCitizen=false,tales=false,start='pandaEggs'){if(!initialized)init();if(layer)currentUi();if(id!==undefined){selected=String(id);browsedChapterId='';resetBrowseOnRead=false;}tab=tales?'tales':'missions';taleKey=tales?start:'mariana';presentation=showCitizen||tales?'book':'auto';if(showCitizen)citizenExpanded=true;rewardNotice=null;mount();render();return refresh();}
  function close(restoreFocus=true){root.BoxCinema?.dismissStory?.(layer);uiVersion++;readVersion++;loading=false;layer?.remove();layer=null;panel=null;uiOwner=null;presentation='auto';notice='';errorNotice=false;rewardNotice=null;browsedChapterId='';citizenExpanded=false;if(restoreFocus&&returnFocus?.isConnected)returnFocus.focus({preventScroll:true});returnFocus=null;}
  function invalidateRoom(){writeVersion++;busy=false;dirty=false;selected='';close(false);resetBrowseOnRead=true;}
  function onProfile(value){if(!value?.account)return;const previous=profile,previousRoom=profileRoom,nextRoom=room(value);profile=value;profileRoom=nextRoom;paintMarker();if(previousRoom&&!sameScope(previousRoom,nextRoom)){const changedAccount=previousRoom.account!==nextRoom.account;state=null;if(changedAccount)selected='';invalidateRoom();return;}if(layer&&currentUi()){render();if(!applyingProfile&&value.revision!==previous?.revision){if(busy)dirty=true;else queueRefresh();}}}
  function sceneChanged(){invalidateRoom();paintMarker();}
  function init(options={}){
    profile=options.profile||profile||root.BoxAPI?.getProfile?.()||{};getProfile=options.getProfile||getProfile;onNavigate=options.onNavigate||onNavigate;onError=options.onError||onError;
    profileRoom=room(profile);if(options.missionHint)setHint(options.missionHint);
    if(!initialized){initialized=true;root.addEventListener('box:profile',event=>onProfile(event.detail));root.addEventListener('box:scenechanged',sceneChanged);root.addEventListener('box:hotspot',event=>{if(event.detail?.dialogue&&layer)close(false);});root.addEventListener('box:logout',()=>{state=null;hint=null;shownStories.clear();paintMarker();invalidateRoom();});root.addEventListener('pagehide',()=>{writeVersion++;busy=false;close(false);});}
    return api;
  }
  const api={init,open,relink:render,openPandaBook:()=>open(undefined,false,true),openDreamBook:()=>open(undefined,false,true,'monster'),openOtterBook:()=>open(undefined,false,true,'otter'),deliveryReceipt,openCitizen:()=>open(undefined,true),close,refresh,onProfile,sceneChanged,getCitizen:citizen,get visible(){return !!layer;},get busy(){return busy;},get state(){return state;}};
  root.BoxMissions=api;
})(window);
