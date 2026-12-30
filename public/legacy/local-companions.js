/* Source-led spirit and garage panels. The server owns starter grants,
 * companionship and equipment; these views never create local inventory. */
(function(root){
  'use strict';
  const STARTERS=Object.freeze([
    {id:'seedBaby',name:'木精灵',element:'木',egg:'wood',baby:'种子娃娃',traits:'控制能力出众，克制雷系，被火系所克'},
    {id:'numbMonkey',name:'火精灵',element:'火',egg:'fire',baby:'呆呆猴',traits:'攻击能力强悍，克制木系，被水系所克'},
    {id:'dropBaby',name:'水精灵',element:'水',egg:'water',baby:'水滴宝宝',traits:'辅助能力突出，克制火系，被雷系所克'},
    {id:'thunderMice',name:'雷精灵',element:'雷',egg:'thunder',traits:'各方面较均衡，克制水系，被木系所克'}
  ]);
  // Keep starter-only choices and the egg shop separate from event finds.
  const CLASSICS=Object.freeze([
    {id:'teddyBear',name:'泰迪熊熊',element:'火',egg:'fire',traits:'精灵成长季前百名、小屋首领、镜像 · 水系克制'},
    {id:'luckyCat',name:'招财猫',element:'雷',egg:'thunder',traits:'小屋首领、镜像 · 木系技能克制它'},
    {id:'iceCone',name:'冰冰小甜筒',element:'水',egg:'water',traits:'小屋首领、镜像 · 雷系技能克制它'},
    {id:'moneyCat',name:'金钱猫',element:'雷',egg:'thunder',traits:'梦想之翼 · 稀有精灵蛋 · 木系技能克制它'},
    {id:'iceBeard',name:'冰胡子',element:'水',egg:'water',traits:'奥运争霸赛 · 冠军精灵蛋 · 雷系技能克制它'},
    {id:'frostDrop',name:'冰冰小不点',element:'水',egg:'water',traits:'暑期赠礼 · 本地水系，怕雷系技能'},
    {id:'fireflyTorch',name:'萤火虫手电',element:'雷',egg:'thunder',traits:'精灵达人前十名 · 造型和技能为本地设计'},
    {id:'bookworm',name:'小书虫',element:'木',egg:'wood',traits:'商城新品 · 木系、造型和技能为本机设计'}
  ]);
  const summerSpirit=id=>id==='frostDrop'||id==='fireflyTorch';
  const ROSTER=Object.freeze([...STARTERS,...CLASSICS,
    {id:'sprout',name:'小绿芽',element:'木',egg:'wood',traits:'密使赠蛋 · 木系与招式为本机设计'}
  ]);
  const IDS=new Set(ROSTER.map(row=>row.id));
  const classic=id=>CLASSICS.find(row=>row.id===id);
  const isFighter=id=>IDS.has(id);
  const personal=new Set('yk hmz ppg xxx hhh xlg llk pkx xlx mll bhz mxx'.split(' '));
  const isPersonalSpirit=id=>personal.has(id);
  // Library image, not recovered source art: Heroicons 20/solid/star.svg.
  // https://github.com/tailwindlabs/heroicons/blob/master/optimized/20/solid/star.svg
  const STAR_ICON='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" data-slot="icon"><path fill-rule="evenodd" d="M10.868 2.884c-.321-.772-1.415-.772-1.736 0l-1.83 4.401-4.753.381c-.833.067-1.171 1.107-.536 1.651l3.62 3.102-1.106 4.637c-.194.813.691 1.456 1.405 1.02L10 15.591l4.069 2.485c.713.436 1.598-.207 1.404-1.02l-1.106-4.637 3.62-3.102c.635-.544.297-1.584-.536-1.65l-4.752-.382-1.831-4.401Z" clip-rule="evenodd"/></svg>';
  let settings={},profile={},layer=null,panel=null,kind='',busy=false,revision=0;
  let selectedSpirit='',spiritPage=1,spiritTab='storage',garageIndex=0;
  let spiritState=null,spiritCatalog=null,readVersion=0,writeVersion=0,countdownTimer=null,clockOffset=0,detailTab='information',battleEvents=[],selectedEgg='',eggPage=1,refreshQueued=false;
  let returnFocus=null,errorText='',initialized=false;
  let hatchReceipt=null,tutorial=null,tutorialTimer=null;
  let medicineReceipt=null,medicineFocus='',fightItems=false,fightTeam=false,fightMove='',fightOpening=false;
  let paintedFight='',fightBar=null;
  let room=null,explanation=-1,decision=null,albumId='',albumStage=0;
  let cardContext=null,cardVersion=0,cardLoading=false,cardExpanded=false,cardTab='information',practice=null;
  let trialContext=null,trialSelected='',trialPage=1,trialLoading=false,trialReady=false,trialApplying=false,trialQueued=false,trialRender=0,trialProfileRevision=null;
  const watchedGuides=new Set();
  const $=selector=>document.querySelector(selector);
  function make(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=String(text);return el;}
  function button(className,label,fn){
    const el=make('button',className),token=revision;
    el.type='button';el.setAttribute('aria-label',label);
    el.addEventListener('click',event=>{
      if(!el.disabled&&el.isConnected!==false&&(token===revision||room?.node===el.parentNode))fn(event);
    });return el;
  }
  function ownedSpirits(){return (Array.isArray(profile.inventory?.spirits)?profile.inventory.spirits:[]).filter(row=>row&&IDS.has(row.id)).map(row=>({...row,name:formRow(row)?.name||cardString(row.name)||ROSTER.find(starter=>starter.id===row.id).name}));}
  const instance=row=>row?.instanceId||row?.id;
  const chosen=()=>ownedSpirits().find(row=>instance(row)===selectedSpirit)||ownedSpirits()[0];
  const sourceRow=id=>spiritCatalog?.species?.find(row=>row.id===id);
  function formRow(row){
    const source=sourceRow(row.id),evolved=source?.evolutionForms?.[0];
    return row.evolution===1&&evolved?{...source,...evolved}:source;
  }
  function elementArt(row,className){
    const icon=make('img',className),type=ROSTER.find(item=>item.id===row.id);
    icon.alt='';icon.draggable=false;
    if(type)icon.src=type.egg==='water'?'UI/companions/episode2/water-element-badge-v2.png':'UI/companions/episode1/'+type.egg+'-badge.svg';
    return icon;
  }
  function transports(){
    return (Array.isArray(profile.inventory?.transports)?profile.inventory.transports:[]).filter(Array.isArray).map(row=>{
      const marker=row[row.length-1],ms=typeof marker==='string'&&marker.startsWith('car-power-v1:')?Number(marker.slice(13)):36000000;
      return {id:String(row[0]),name:String(row[1]||row[0]),energy:Number.isSafeInteger(ms)&&ms>=0&&ms<=72000000?Math.ceil(ms/600000)*5:0};
    });
  }
  function followed(){return typeof profile.spirit==='string'&&ownedSpirits().some(row=>row.id===profile.spirit)?profile.spirit:null;}
  function worn(){return String(profile.outfit?.hat||profile.hat||'default');}
  // The world and the bag share the same stage, not necessarily the
  // same idle pose. Never turn data supplied by a peer into an asset URL.
  const evolvedArt=Object.freeze({
    numbMonkey:'UI/companions/episode1/cool-monkey.svg',
    sprout:'UI/companions/evolution/canopy.svg',
    seedBaby:'UI/companions/evolution/bloom.svg',
    dropBaby:'UI/companions/evolution/tide.svg',
    thunderMice:'UI/companions/evolution/bolt.svg'
  });
  const alternateArt=Object.freeze({sprout:'lotus',seedBaby:'orchid',numbMonkey:'meteor',dropBaby:'aurora',thunderMice:'storm'});
  const formTitles=Object.freeze({sprout:['花冠','荷叶'],seedBaby:['花苞','兰铃'],dropBaby:['潮汐','极光'],numbMonkey:['酷酷猴','流焰'],thunderMice:['雷翼','风暴']});
  function formArt(row){
    if(row?.id==='sprout'&&(row.evolution??row.evolutionStage)!==1)return 'UI/companions/evolution/sprout.svg';
    if(classic(row?.id))return 'UI/companions/classic/'+row.id+'.svg';
    if(!IDS.has(row?.id)||(row.evolution??row.evolutionStage)!==1)return '';
    return row.appearance===2?'UI/companions/evolution/'+alternateArt[row.id]+'.svg':evolvedArt[row.id]||'';
  }
  function follower(value){
    const id=value?.spirit,items=value?.inventory?.spirits;
    if(!IDS.has(id)||!Array.isArray(items))return null;
    const rows=items.filter(item=>item?.instanceId&&item.instanceId===value.spiritInstance);
    if(rows.length===1&&rows[0].location==='bag'&&rows[0].id===id)return rows[0];
    // Old saves had only a species. Retain the ordinary picture until
    // migration instead of guessing which pet is following.
    return items.some(item=>item?.id===id)?{id,name:ROSTER.find(x=>x.id===id).name}:null;
  }
  function src(id){return formArt({id})||'map/spirit/'+id+'.png';}
  function picture(id,name,className){const img=make('img',className);img.src=src(id);img.alt=name;img.draggable=false;return img;}
  // Indoor portraits share the crowned idle pose from E1 09:28–09:52
  // and E2 00:56. World actors keep their separate moving image.
  function bagPicture(row,className){
    const art=formArt(row);
    if(art){
      const img=make('img',className+(row.id==='numbMonkey'?' bag-idle-monkey':''));
      img.src=art;img.alt=row.name;img.draggable=false;return img;
    }
    if(row.id!=='dropBaby')return picture(row.id,row.name,className);
    const viewport=make('span',className+' bag-idle-water'),img=make('img','bag-idle-image');
    img.src='UI/companions/episode2/water-idle-with-ring-v2.png';img.alt=row.name;img.draggable=false;viewport.append(img);return viewport;
  }
  function knownNumber(value,max=Number.MAX_SAFE_INTEGER){return Number.isSafeInteger(value)&&value>=0&&value<=max?value:null;}
  function levelText(row){return knownNumber(row.level)??'—';}
  function stat(label,value,className,unknown='—'){
    const row=make('p','storage-stat '+className);row.dataset.known=String(value!==null);
    row.append(make('span','storage-stat-label',label+'：'),make('span','storage-stat-value '+className+'-value',value??unknown));return row;
  }
  function rating(row){
    const stars=knownNumber(row.stars,5),el=make('div','storage-stars');el.dataset.known=String(stars!==null);el.setAttribute('role','img');el.setAttribute('aria-label','星级：'+(stars??'—'));
    el.append(make('span','storage-stars-value',stars??'—'));
    for(let index=0;index<5;index++){
      const active=stars!==null&&index<stars,img=make('img','storage-star');img.alt='';img.dataset.active=String(active);img.draggable=false;
      img.src='data:image/svg+xml,'+encodeURIComponent(STAR_ICON.replace('currentColor',active?'#ffc629':'#855432'));el.append(img);
    }
    return el;
  }
  function actionContents(control,label,icon){
    const img=make('img','storage-action-icon');img.src=icon;img.alt='';img.draggable=false;control.append(img,make('span','storage-action-label',label));
  }
  function details(row){
    const info=make('div','storage-info');info.setAttribute('role','group');info.setAttribute('aria-label','精灵资料');
    // These optional values are displayed only when supplied by the adopted
    // server profile. There is no level-to-experience or evolution formula.
    const temperament=typeof row.temperament==='string'&&row.temperament.trim()?row.temperament.trim():null;
    info.append(stat('等级',knownNumber(row.level),'storage-level'),stat('升级所需经验',knownNumber(row.experienceToNextLevel),'storage-experience'),stat('进化等级',evolutionLabel(row),'storage-evolution'),stat('图鉴序号',knownNumber(row.catalogueNumber),'storage-catalogue'),stat('性格',temperament,'storage-temperament'));return info;
  }
  // Keep the CSS in its original cascade position. Remounts share one
  // request, but only the current dialog can regain focus or offer a retry.
  let sheetReady=false,sheetRequest,sheetAttempt=0;
  function loadPanelStyle(anchor){
    if(sheetRequest)return sheetRequest;
    sheetRequest=new Promise(resolve=>{
      const link=document.createElement('link');
      // Chromium may reuse a stalled request even after its link is removed.
      const href=anchor.dataset.href;
      link.rel='stylesheet';
      link.href=sheetAttempt?href+(href.includes('?')?'&':'?')+'attempt='+sheetAttempt:href;
      function finish(ok){
        clearTimeout(timer);link.onload=link.onerror=null;
        sheetReady=ok;
        if(!ok)link.remove();
        else room?.reveal?.();
        resolve(ok);
      }
      const timer=setTimeout(()=>{sheetAttempt++;finish(false);},15000);
      link.onload=()=>finish(true);
      link.onerror=()=>{sheetAttempt++;finish(false);};
      anchor.before(link);
    }).finally(()=>{sheetRequest=null;});
    return sheetRequest;
  }
  function showPanelWhenReady(host,content){
    const anchor=document.getElementById?.('companionPanelsAnchor');
    if(sheetReady||!anchor?.dataset?.href){content.focus();return;}
    host.classList.add('companion-pending');
    content.inert=true;
    const prompt=make('div','companion-pending-box'),message=make('span');
    prompt.setAttribute('role','dialog');prompt.setAttribute('aria-modal','true');
    prompt.setAttribute('aria-label',content.getAttribute('aria-label'));
    message.setAttribute('role','status');
    const retry=button('companion-retry','重试',start),cancel=button('companion-dismiss','关闭',close);
    retry.textContent='重试';cancel.textContent='关闭';
    prompt.append(message,retry,cancel);host.append(prompt);
    function start(){
      retry.hidden=true;message.textContent='正在准备面板…';cancel.focus();
      loadPanelStyle(anchor).then(ok=>{
        if(layer!==host||!host.isConnected)return;
        const focus=prompt.contains(document.activeElement);
        if(!ok){
          retry.hidden=false;message.textContent='面板加载失败，请重试。';
          if(focus)retry.focus();
          return;
        }
        prompt.remove();host.classList.remove('companion-pending');
        content.inert=false;
        if(focus)content.focus();
      });
    }
    start();
  }
  function statusText(){const status=make('div','companion-status',errorText);status.setAttribute('role',errorText?'alert':'status');status.setAttribute('aria-live','polite');return status;}
  function close(){
    courseVisit=null;podiumVisit=null;
    visitBook=null;decision=null;giftSheet=null;
    const courseOpen=trialContext?.course;
    fightBar=null;paintedFight='';
    if(trialContext){writeVersion++;busy=false;trialContext=null;trialReady=false;trialLoading=false;trialSelected='';trialQueued=false;}
    cardVersion++;cardContext=null;cardLoading=false;practice=null;
    revision++;readVersion++;clearInterval(countdownTimer);countdownTimer=null;clearInterval(tutorialTimer);tutorialTimer=null;tutorial=null;hatchReceipt=null;layer?.remove();layer=null;panel=null;kind='';errorText='';
    if(courseOpen)root.BoxCrystals?.close?.({owner:courseWalletOwner});
    if(returnFocus?.isConnected)returnFocus.focus?.();returnFocus=null;
  }
  function mount(mode,title){
    if(!['starter','welcome','incubator','guide'].includes(mode))courseVisit=null;
    if(!['starter','welcome','incubator'].includes(mode))podiumVisit=null;
    if(mode!=='nurseryVisits')visitBook=null;
    if(mode!=='levelGift')giftSheet=null;
    decision=null;
    fightItems=false;fightTeam=false;medicineReceipt=null;medicineFocus='';fightMove='';battleEvents=[];fightOpening=false;
    fightBar=null;paintedFight='';
    if(trialContext&&!['trial','fight'].includes(mode)){writeVersion++;busy=false;trialContext=null;trialReady=false;trialLoading=false;trialSelected='';}
    if(mode!=='card'&&mode!=='practice'){cardVersion++;cardContext=null;cardLoading=false;}if(mode!=='practice')practice=null;
    if(!layer)returnFocus=document.activeElement;
    clearInterval(countdownTimer);countdownTimer=null;clearInterval(tutorialTimer);tutorialTimer=null;tutorial=null;if(mode!=='incubator')hatchReceipt=null;layer?.remove();revision++;kind=mode;errorText='';
    layer=make('div','box-companion-layer companion-'+mode);layer.id='companionLayer';layer.dataset.mode=mode;
    panel=make('section','companion-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',title);panel.tabIndex=-1;
    layer.append(panel);document.body.append(layer);
    layer.addEventListener('pointerdown',event=>{event.stopPropagation();});
    layer.addEventListener('click',event=>{event.stopPropagation();});
    layer.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(decision){decision=null;refresh();}else close();return;}
      if(event.key==='Tab'){
        if(panel.inert){
          event.preventDefault();event.stopPropagation();
          const actions=layer.querySelectorAll('.companion-pending-box button:not([hidden])');
          const target=actions.length===2&&document.activeElement===actions[0]?actions[1]:actions[0];
          target?.focus();return;
        }
        const controls=[...panel.querySelectorAll('button:not(:disabled),[tabindex="0"]')].filter(el=>!el.hidden);
        if(!controls.length){event.preventDefault();panel.focus();return;}
        const first=controls[0],last=controls[controls.length-1];
        if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===panel)){event.preventDefault();first.focus();}
      }event.stopPropagation();
    });
    showPanelWhenReady(layer,panel);return panel;
  }
  function accept(value){if(!value?.account||value.account!==profile.account)return;if(Number.isSafeInteger(value.revision)&&Number.isSafeInteger(profile.revision)&&value.revision<profile.revision)return;profile=value;settings.applyProfile?.(value);}
  function fail(error){errorText=error?.message||'连接服务器失败，请重试';if(layer){let status=layer.querySelector('.companion-status');if(status){status.textContent=errorText;status.setAttribute('role','alert');}}settings.onError?.(error);}
  function trialScope(){const p=root.BoxAPI?.getProfile?.()||settings.getProfile?.()||profile;return {account:String(p.account||''),server:String(p.server??''),scene:String(root.BoxScenes?.current||root.BoxGame?.currentScene||p.scene||'')};}
  function trialHere(context=trialContext){
    const p=root.BoxAPI?.getProfile?.()||profile,current=trialScope();
    if(!context||current.account!==context.account||current.server!==context.server||
      current.scene!==context.scene||knownNumber(p.revision)===null)return false;
    if(context.friend){
      const online=root.BoxOnline,seat=online?.room,owner=context.friend.owner;
      return current.scene==='spiritRoom'&&online?.ready&&online.sceneEpoch===context.epoch&&seat?.scene===current.scene&&
        String(seat.server)===current.server&&seat.owner===owner&&owner!==current.account&&
        p.visitOwner===owner&&root.BoxSocial?.ownerForScene?.(current.scene)===owner;
    }
    if(context.point)return isField(context);
    const owner=root.BoxSocial?.owner?.account||p.visitOwner||p.account;
    return (current.scene==='spiritRoom'||root.BoxScenes?.scenes?.[current.scene]?.sanctuary&&
      current.scene!=='trialCave')&&String(owner)===current.account;
  }
  function trialFits(result,context){
    const p=result?.profile,rows=p?.inventory?.spirits,owned=result?.spirits?.owned,latest=root.BoxAPI?.getProfile?.()||profile;
    if(!partyValid(result)||!p||String(p.account)!==context.account||String(p.server??'')!==context.server||String(p.scene||'')!==context.scene||String(p.visitOwner||p.account)!==(context.friend?.owner||context.account)||knownNumber(p.revision)===null||p.revision<Math.max(knownNumber(latest.revision)??0,knownNumber(profile.revision)??0)||!Array.isArray(rows)||!Array.isArray(owned)||knownNumber(result.spirits.version)===null||knownNumber(result.serverTime)===null)return false;
    const actual=rows.filter(row=>IDS.has(row?.id));return actual.length===owned.length&&owned.every(row=>IDS.has(row?.id)&&typeof row.instanceId==='string'&&row.instanceId.length>0&&actual.some(item=>item.instanceId===row.instanceId&&item.id===row.id))&&new Set(owned.map(row=>row.instanceId)).size===owned.length;
  }
  // E1 08:20: first choice affects the trial picker, not the follower.
  // Only the first authoritative read on entry may pick a spirit on behalf
  // of the player. A refresh or a failed start must not change their pick.
  function suggestTrialRow(context){
    if(context.suggested||kind!=='trial')return;
    context.suggested=true;
    if(trialSelected||spiritState?.fight?.status==='active'||!spiritState?.preferred)return;
    const rows=ownedSpirits().filter(row=>typeof row.instanceId==='string'&&row.instanceId);
    const i=rows.findIndex(row=>row.instanceId===spiritState.preferred&&row.location==='bag'&&!spiritLocked(row)&&knownNumber(row.hp)>0);
    if(i>=0){trialSelected=rows[i].instanceId;trialPage=Math.floor(i/9)+1;}
  }
  function queueTrialRead(){if(trialQueued)return;trialQueued=true;Promise.resolve().then(()=>{trialQueued=false;if(trialContext&&layer){if(busy)refreshQueued=true;else reloadTrial();}});}
  async function reloadTrial(){
    const context=trialContext,view=revision;if(!layer||!trialHere(context))return null;if(busy){refreshQueued=true;return null;}const token=++readVersion;trialLoading=true;trialReady=false;refresh();
    try{const result=await root.BoxAPI.request('/api/spirits',{adoptProfile:false});if(token!==readVersion||context!==trialContext||view!==revision||!layer||!trialHere(context))return null;if(!trialFits(result,context))throw Error('试炼资料还未确认，请重新读取');trialApplying=true;try{if(!adoptResult(result))throw Error('试炼资料已更新，请重新读取');}finally{trialApplying=false;}suggestTrialRow(context);trialReady=true;trialProfileRevision=profile.revision;errorText='';return result;}
    catch(error){if(token===readVersion&&context===trialContext&&view===revision&&layer)fail(error);return null;}
    finally{if(token===readVersion&&context===trialContext&&view===revision&&layer){trialLoading=false;refresh();}}
  }
  function courseChestFits(result,body){
    const before=spiritState?.course?.chest,book=result?.spirits?.course,opened=result?.opened;
    const prize=before?.choices?.find(c=>c.id===body.choice);
    if(!book||!prize||!opened||typeof result.replayed!=='boolean'||before.fightId!==body.fightId||
       opened.fightId!==body.fightId||opened.stage!==before.stage||opened.id!==prize.id||opened.name!==prize.name||
       opened.count!==1||opened.limit!==before.limit||![1,2].includes(opened.limit)||
       !Number.isInteger(opened.ordinal)||opened.ordinal<1||opened.ordinal>opened.limit||
       opened.remaining!==opened.limit-opened.ordinal)return false;
    if(result.replayed)return true;
    if(book.opened?.fightId!==opened.fightId||book.opened.id!==opened.id||book.opened.ordinal!==opened.ordinal||
       !result.spirits.medicines?.some(m=>m.id===opened.id&&m.count>0))return false;
    const next=book.chest;
    return opened.remaining===0?!next:next?.fightId===opened.fightId&&next.stage===opened.stage&&
      next.limit===opened.limit&&next.remaining===1&&next.choices?.length===1&&
      next.choices[0].id!==opened.id&&before.choices.some(c=>c.id===next.choices[0].id);
  }
  async function mutate(path,body){
    const context=trialContext,view=revision;if(busy||context&&(!trialHere(context)||!trialReady||trialLoading))return null;busy=true;readVersion++;errorText='';refresh();const token=++writeVersion,account=profile.account;
    try{if(!root.BoxAPI?.request)throw Error('连接服务器失败，请重试');const result=await root.BoxAPI.request(path,{method:path==='/api/profile'?'PATCH':'POST',body,adoptProfile:false});if(token!==writeVersion||profile.account!==account)return null;if(body.action==='claimLevelEgg'&&!levelEggFits(result,body)){
        refreshQueued=true;throw Error('成长礼回执未确认，请重读领取记录。');
      }
      if(body.action==='rest'&&!restFits(result,body)){
        refreshQueued=true;throw Error('恢复回执还未确认，请重新读取。');
      }
      if(!partyValid(result,body)){refreshQueued=true;throw Error('换将回执未确认，请重新读取。');}if(context){if(context!==trialContext||view!==revision||!layer||!trialHere(context))return null;if(!trialFits(result,context)||
        body.action==='collectMirrorEgg'&&!mirrorEggFits(result,body)||
        body.action==='openCourseChest'&&!courseChestFits(result,body)||
        body.action==='buyCourseEntry'&&!paymentFits(result,body)){trialReady=false;refreshQueued=true;throw Error('试炼回执还未确认，请重新读取');}if(body.action==='startFight'&&(result.spirits.fight?.mode!==body.mode||result.spirits.fight.instanceId!==body.instanceId||result.spirits.fight.status!=='active'||!minoFightFits(result.spirits.fight,body,context)||body.mode==='friendship'&&(result.spirits.fight.friendship?.owner!==body.owner||result.spirits.fight.friendship?.challenge!==body.challenge)||body.mode==='mirror'&&(result.spirits.fight.mirror?.key!==body.point||result.spirits.fight.mirror?.scene!==context.scene||!!result.spirits.fight.mirror?.hunt!==!!body.hunt)))throw Error('试炼战斗还未确认，请重试');trialApplying=true;}try{if(!adoptResult(result)){if(context)trialReady=false;refreshQueued=true;return null;}}finally{trialApplying=false;}if(context){
        // The profile event can win the race against its own action receipt.
        // Only drop the queued picker read once the revision AND roster match.
        trialProfileRevision=profile.revision;
        trialReady=true;trialLoading=false;refreshQueued=false;
      }
      return result;}
    catch(error){if(token===writeVersion&&profile.account===account)fail(error);return null;}finally{if(token===writeVersion){busy=false;refresh();if(refreshQueued){refreshQueued=false;reloadSpirits();}}}
  }
  function adoptResult(result){
    if(!partyValid(result)||result?.profile&&result.profile.account!==profile.account)return false;
    const latest=root.BoxAPI?.getProfile?.(),floor=Math.max(knownNumber(latest?.revision)??0,knownNumber(profile.revision)??0);if(result?.profile&&Number.isSafeInteger(result.profile.revision)&&result.profile.revision<floor)return false;
    if(result?.spirits){
      if(result.boxCrystals&&result.spirits.course&&trialContext?.course)
        root.BoxCrystals?.accept?.({boxCrystals:result.boxCrystals});
      spiritState=result.spirits;updateBasket();root.BoxSanctuary?.update(result);
      if(spiritState.mirror)root.BoxMirror?.mark?.(result.profile,null,spiritState.mirror.entries.filter(e=>e.won).map(e=>e.key));
    }
    if(result?.catalog)spiritCatalog=result.catalog;
    if(Number.isFinite(result?.serverTime))clockOffset=result.serverTime-Date.now();
    if(Array.isArray(result?.events))battleEvents=result.events;if(result?.profile){accept(result.profile);root.BoxAPI?.adopt?.(result.profile);}return true;
  }
  async function reloadSpirits({suggestFirst=false,focusEgg}={}){
    if(trialContext)return reloadTrial();
    if(busy){refreshQueued=true;return null;}if(!root.BoxAPI?.request)return null;const token=++readVersion,account=profile.account;
    const view=revision;
    const waitingBag=()=>view===revision&&kind==='storage'&&spiritTab==='bag'&&!spiritState;
    try{
      const result=await root.BoxAPI.request('/api/spirits',{adoptProfile:false});
      if(token!==readVersion||account!==profile.account)return null;
      const pickFirst=waitingBag()&&suggestFirst;
      if(!adoptResult(result)||!result?.spirits){
        if(waitingBag())throw Error('精灵资料已更新，请重新读取背包。');
        return null;
      }
      if(pickFirst&&ownedSpirits().some(row=>row.location==='bag'&&row.instanceId===spiritState.preferred))selectedSpirit=spiritState.preferred;
      if(view===revision&&kind==='incubator'&&focusEgg){
        const eggs=spiritState.eggs||[],row=eggs.find(r=>focusEgg.eggId?
          r.eggId===focusEgg.eggId:focusEgg==='frostDrop'?r.eggId===spiritState.summerEgg?.claimed?.eggId:
          r.id===focusEgg&&waitingEgg(r));
        if(row){
          selectedEgg=row.eggId;
          eggPage=Math.max(1,Math.floor(eggTray(eggs,row).findIndex(item=>item.row===row)/9)+1);
        }
      }
      if(kind==='starter'&&spiritState.eggs?.length)openIncubator(false);
      else if(kind==='starter'&&(ownedSpirits().length||spiritState.canChooseStarter===false)){
        if(!ownedSpirits().length&&spiritState.released?.length){spiritTab='release';spiritPage=1;}
        openStorage();
      }
      else refresh();
      return result;
    }catch(error){
      if(token===readVersion&&layer){
        fail(error);
        if(waitingBag())renderStorage();
      }
      return null;
    }
  }
  const act=body=>mutate('/api/spirits/action',body);
  function juneBattle(time=Date.now()+clockOffset){
    const j=spiritState?.event?.june;
    return j&&time>=j.start&&time<j.end;
  }
  function battleHoursText(){
    const event=spiritState?.event;
    return event&&event.end-event.start===10800000?'13:00–16:00':'13:00–17:00';
  }
  function paintEvent(){
    if(kind==='trial'&&(trialContext?.point||trialContext?.course)){
      const due=trialContext.course?spiritState?.course?.resetAt:spiritState?.mirror?.refreshAt;
      if(!busy&&!decision&&trialReady&&!trialLoading&&Number.isSafeInteger(due)&&
         Date.now()+clockOffset>=due&&trialContext.refreshed!==due&&trialHere()){
        trialContext.refreshed=due;queueTrialRead();
      }
      return;
    }
    if(kind==='trial')paintBoss();
    const slot=panel?.querySelector('.trial-hours'),event=spiritState?.event;
    if(!slot||!event)return;
    const t=Date.now()+clockOffset,day=86400000;
    const elapsed=((t-event.start)%day+day)%day,june=juneBattle(t);
    const bonus=event.normal&&(june||elapsed<event.end-event.start);
    const count=t<event.resetAt?event.remaining:null;
    const current=spiritState?.fight?.status==='active'?spiritState.fight:null;
    const live=current?.trialOrigin?.xpRate;
    const text=current?(live===2?'本局按开战时双倍经验结算':'已有战斗，按开战时规则结算'):
      count===0?'今日奖励已领完 · 08:00 重置':
      !event.normal?'副本不享受双倍经验':
      (bonus?(june?'本机6.21–27全天双倍 · 30经验':'双倍经验 · 胜利 30 经验'):battleHoursText()+' 双倍经验')+(count===null?'':' · 余 '+count+' 次');
    if(slot.textContent!==text)slot.textContent=text;
    slot.dataset.bonus=String(current?live===2:bonus&&count!==0);
  }
  function eventHours(){
    if(!spiritState?.event)return;
    const badge=make('div','trial-hours');
    badge.title=(spiritState.event.june?'本机每年 6 月 21–27 日全天双倍，与日常时段不叠加。':'')+'北京时间 '+battleHoursText()+' 开始的精灵小屋或试炼场普通试炼，胜利经验由 15 变为 30，盒币不翻倍。每日前 20 场胜利可得奖励，早 8 点重置。副本、教学和切磋不参加。';
    panel.append(badge);paintEvent();
  }
  function updateCountdowns(){if(!layer)return;if(kind==='trial'||kind==='growth')paintEvent();const egg=kind==='incubator'?(spiritState?.eggs||[]).find(row=>row.eggId===selectedEgg):null;if(kind==='incubator'&&panel.dataset.readyKey!==(egg?egg.eggId+'/'+String(readyEgg(egg)):'')){renderIncubator();return;}for(const el of panel.querySelectorAll('[data-ready-at]')){const seconds=Math.max(0,Math.ceil((Number(el.dataset.readyAt)-Date.now()-clockOffset)/1000));el.textContent=seconds>=60?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):seconds?seconds+'秒':'已完成';}for(const el of panel.querySelectorAll('[data-unlock-at]'))el.disabled=busy||!!decision||Date.now()+clockOffset<Number(el.dataset.unlockAt);}
  function countdown(){clearInterval(countdownTimer);countdownTimer=setInterval(updateCountdowns,250);updateCountdowns();}
  function closeControl(className='companion-close'){const control=button(className,'关闭',()=>close());panel.append(control);return control;}
  // E1 06:56. Only the owner sees the welcome lesson. Merely walking into
  // the room never starts a timer, creates an egg or claims a reward.
  function inNursery(){
    const scene=root.BoxScenes?.current,account=String(profile.account||'');
    return !!account&&scene==='spiritRoom'&&String(root.BoxSocial?.ownerForScene?.(scene)||profile.visitOwner||account)===account;
  }
  function leaveNursery(){room?.retry?.remove();room?.detachGym?.();room?.node.remove();room=null;}
  function updateBasket(){
    if(!room)return;
    const n=spiritState?.eggs?.length||0;
    room.basket.dataset.count=n?String(n):'';
    room.basket.title=n?'孵化箱 · '+n+' 颗精灵蛋':'孵化箱';
  }
  function enterNursery(){
    leaveNursery();
    const container=$('#mapContainer');
    if(!container||!inNursery())return;
    const node=make('div','spirit-room-tools');node.id='spiritRoomTools';
    const slot=room={node,account:profile.account,server:profile.server,checked:false};
    function control(className,title,click){
      const el=button(className,title,event=>{
        event.stopPropagation();
        if(room!==slot||!inNursery()||busy||layer)return;
        slot.checked=true;settings.stopMovement?.();root.BoxGame?.closePanels?.();click();
      });
      el.title=title;
      el.addEventListener('pointerdown',event=>event.stopPropagation());
      el.addEventListener('mousedown',event=>event.stopPropagation());
      node.append(el);return el;
    }
    function openHomeStorage(){
      spiritTab='storage';spiritPage=1;openStorage();reloadSpirits();
    }
    const tower=control('spirit-room-tower','精灵试炼之塔',()=>openTower());
    const door=make('img','');door.src='UI/companions/tower.svg';door.alt='';
    tower.append(door,make('span','','试炼之塔'));
    slot.basket=control('spirit-room-basket','打开孵化箱',()=>openIncubator());
    const gift=control('spirit-room-level','精灵 10 级成长礼',openLevelGift);
    gift.textContent='10 级成长礼';
    const ice=control('spirit-room-ice','免费领冰冰小不点',()=>root.BoxGame?.openActivity('summerEgg','冰冰小不点'));
    ice.textContent='暑期免费领';
    // 1034.xml · 吉祥仙境接入 at (59,324), layered over the cloud cottage.
    const season=control('spirit-room-season','精灵成长季',()=>root.BoxGame?.openActivity('growthSeason','精灵成长季'));
    const bear=make('img','');bear.src='UI/companions/classic/teddyBear.svg';bear.alt='';
    season.append(bear,make('span','','精灵成长季'));
    const retreat=control('spirit-room-retreat','吉祥仙境',()=>root.BoxGame?.openActivity('retreat','吉祥仙境'));
    retreat.append(make('span','','吉祥仙境'));
    ['上','中','下'].forEach((pos,i)=>{
      const el=control('spirit-room-plinth',pos+'排精灵仓库',openHomeStorage);
      el.style.left=(538+i*14)+'px';el.style.top=(278+i*106)+'px';el.title='精灵仓库';
    });
    const shortcuts=[
      ['礼包','精灵小屋每日礼包','gui/gift.png',()=>root.BoxTimedEvents?.openSpiritGifts()],
      ['攻略','精灵攻略','spirit-learning/scroll-v1.png',()=>openGuide()],
      ['任务','好好学习','handbook/entry-1_up.png',()=>root.BoxSpiritLearning?.open()],
      ['拜访','拜访精灵小屋','bb_button/maimai.png',()=>openVisits('friends')],
      ['足迹','精灵小屋足迹','home-visitors/entry-v1.png',()=>openVisits('foot')],
      ['仓库','精灵仓库','bb_button/backpack.png',openHomeStorage],
      ['图鉴','精灵图鉴','companions/tutorial/kunta-elder-v1.png',()=>openAlbum()],
      ['试炼','精灵试炼','companions/tutorial/guide-battle-v1.png',()=>openTrial()],
      ['背包','精灵背包','bb_button/spirit.png',()=>openSpirits()],
      ['孵化','精灵孵化箱','companions/tutorial/guide-hatch-v1.png',()=>openIncubator()],
      ['寻宝','精灵寻宝','scene-gifts/ordinary-gift-today-v2.png',()=>root.BoxGame?.openActivity('spiritTreasure','精灵寻宝')]
    ];
    const market=!!root.BoxBrewing?.openShop;
    if(market){
      // E1 09:42 and the 2012-06-05 shop note: keep the top-right slot.
      shortcuts.push(shortcuts[5]);
      shortcuts[5]=['商城','精灵商城','gui/store.svg',()=>root.BoxBrewing.openShop()];
    }
    shortcuts.forEach(([text,title,art,click],i)=>{
      const el=control('spirit-room-link',title,click),icon=make('img','');
      if(i<5){el.style.left='4px';el.style.right='auto';}
      if(market&&i>=5){el.style.top=(86+(i-5)*63)+'px';el.style.height='62px';}
      else el.style.top=(88+(i<5?i:i-5)*69)+'px';
      icon.src='UI/'+art;
      icon.alt='';icon.draggable=false;el.append(icon,make('span','',text));
    });
    if(root.BoxBrewing){
      const el=control('spirit-room-link','合成精灵药品',()=>root.BoxBrewing.open()),icon=make('img','');
      el.style.left='4px';el.style.right='auto';el.style.top='433px';icon.src='UI/spirit-learning/pink-bottle-native-v1.png';
      icon.alt='';icon.draggable=false;el.append(icon,make('span','','合成'));
    }
    if(root.BoxClassroom){
      const el=control('spirit-room-link','精灵教室',()=>root.BoxClassroom.open()),icon=make('img','');
      el.style.left='4px';el.style.right='auto';el.style.top='498px';el.style.height='59px';
      icon.src='UI/companions/tutorial/kunta-elder-v1.png';icon.alt='';icon.draggable=false;
      el.append(icon,make('span','','教室'));
    }
    slot.detachGym=root.BoxSpiritGym?.attach(control);
    // 登录时可能直接落在小屋。这里的工具也用精灵面板的样式，不能先把无定位的按钮挤到画布外。
    const anchor=document.getElementById?.('companionPanelsAnchor');
    const here=()=>room===slot&&inNursery()&&slot.account===profile.account&&slot.server===profile.server;
    slot.reveal=()=>{
      if(!here()||node.isConnected)return;
      slot.retry?.remove();slot.retry=null;
      container.append(node);updateBasket();
    };
    function prepare(){
      if(!here())return;
      if(sheetReady||!anchor?.dataset?.href){slot.reveal();return;}
      if(slot.retry)slot.retry.disabled=true;
      loadPanelStyle(anchor).then(ok=>{
        if(!here()||ok||node.isConnected)return;
        if(!slot.retry){
          const retry=make('button','nursery-retry');
          retry.type='button';retry.setAttribute('aria-label','重新加载精灵小屋工具');
          retry.addEventListener('click',event=>{
            event.stopPropagation();if(!retry.disabled&&slot.retry===retry)prepare();
          });
          retry.textContent='小屋工具未载入，点此重试';
          Object.assign(retry.style,{position:'absolute',left:'66px',top:'212px',width:'238px',height:'50px',
            zIndex:'186',background:'#fff4cc',color:'#492917',border:'2px solid #754421',borderRadius:'15px',fontSize:'18px'});
          slot.retry=retry;container.append(retry);
        }
        slot.retry.disabled=false;
      });
    }
    prepare();Promise.resolve().then(checkNursery);
  }
  let visitBook=null;
  function visitHere(book){
    const live=root.BoxOnline,seat=live?.room;
    return visitBook===book&&kind==='nurseryVisits'&&inNursery()&&book.account===profile.account&&live?.ready&&
      seat?.scene==='spiritRoom'&&seat.owner===book.account&&seat.server===book.server&&live.sceneEpoch===book.epoch;
  }
  function openVisits(tab){
    if(!inNursery())return;
    mount('nurseryVisits','精灵小屋拜访簿');
    visitBook={tab,page:0,account:profile.account,server:profile.server,epoch:root.BoxOnline?.sceneEpoch,data:null,pending:'',message:''};
    readVisits(visitBook);
  }
  async function readVisits(book,change){
    if(!book||book!==visitBook||book.pending||decision)return;
    const writing=!!change;
    if(!writing){book.server=root.BoxOnline?.room?.server;book.epoch=root.BoxOnline?.sceneEpoch;}
    if(!visitHere(book)){
      book.data=null;book.message='请在自己的精灵小屋连线后刷新。';renderVisits();return;
    }
    book.pending=writing?'正在调整开门设置…':'正在翻开拜访簿…';book.message='';renderVisits();
    try{
      const data=await root.BoxAPI.request(writing?'/api/spirits/visits/door':'/api/spirits/visits',
        {method:writing?'POST':'GET',...(writing?{body:change}:{}),adoptProfile:false});
      if(!visitHere(book)||data?.account!==book.account||!Array.isArray(data.friends))throw Error('房间已变化，请刷新。');
      book.data=data;
      if(writing)book.message=data.enabled?'已开放，好友可以来看你的精灵啦！':'已关闭拜访，访客已离开。';
    }catch(error){book.message=error.message||'拜访簿读取失败，请刷新。';book.data=null;}
    finally{book.pending='';if(book===visitBook)renderVisits();}
  }
  async function visitFriend(book,friend){
    if(!visitHere(book)||book.pending||!friend.enabled||decision)return;
    book.pending='正在前往 '+friend.name+' 的精灵小屋…';book.message='';renderVisits();
    try{
      // Keep the current line when visiting an offline friend. The social
      // navigator also validates friendship and the door at the actual join.
      const entered=await root.BoxSocial?.visit?.(friend.account,'spiritRoom',{
        isCurrent:()=>book===visitBook&&inNursery()&&book.account===profile.account,
        onError:message=>{book.message=message;}
      });
      if(!entered&&!book.message)book.message='暂时无法进入，请刷新后再试。';
    }catch(error){book.message=error.message;}
    finally{book.pending='';if(book===visitBook)renderVisits();}
  }
  function renderVisits(){
    const book=visitBook;if(kind!=='nurseryVisits'||!book)return;
    const data=book.data,foot=book.tab==='foot',waiting=!!book.pending;
    const link=(label,fn,off=false,text=label)=>{
      const el=button('nursery-book-button',label,fn);el.disabled=off||waiting;el.textContent=text;return el;
    };
    panel.replaceChildren();closeControl();
    const page=make('div','nursery-book'),bar=make('div','nursery-book-bar');
    panel.append(make('h2','guide-title','精灵小屋拜访簿'),page);page.append(bar);
    for(const [key,label] of [['friends','拜访好友'],['foot','来访足迹']]){
      const tab=link(label,()=>{book.tab=key;book.page=0;book.message='';renderVisits();},!data);
      tab.setAttribute('aria-pressed',String(book.tab===key));bar.append(tab);
    }
    const open=data?.enabled;
    bar.append(make('strong','',data?'我的小屋：'+(open?'已开放':'未开放'):'我的小屋'));
    if(data)bar.append(link(open?'关闭拜访':'开放拜访',()=>{
      if(book!==visitBook||data!==book.data)return;
      askSpirit(open?'关闭后，正在拜访的好友会回到自己的小家。确定关门吗？':'允许好友拜访吗？只展示仓库前六只精灵的外形、名字、等级和属性，不公开背包和孵化箱。',[
        ['再想想'],[open?'确定关闭':'确定开放',()=>readVisits(book,{enabled:!open,revision:data.revision})]
      ]);
    }));
    bar.append(link('刷新拜访簿',()=>readVisits(book),false,'刷新'));
    const list=make('div','nursery-book-list'),friends=data?.friends||[];
    const rows=foot?friends.filter(f=>Number.isSafeInteger(f.visitedAt)&&f.visitedAt>0).sort((a,b)=>b.visitedAt-a.visitedAt):friends;
    const total=Math.max(1,Math.ceil(rows.length/5));book.page=Math.max(0,Math.min(book.page,total-1));
    if(!rows.length)list.append(make('div','nursery-book-empty',data?(foot?'还没有好友来过。':'先去麦麦里添加好友吧！'):''));
    for(const friend of rows.slice(book.page*5,book.page*5+5)){
      const row=make('div','nursery-book-row');
      const caption=foot?'最近来访：'+new Date(friend.visitedAt+28800000).toISOString().slice(5,16).replace('T',' '):
        friend.enabled?'小屋已开放':'主人尚未开门';
      row.append(make('strong','',friend.name),make('span','',friend.account),make('span','',caption),
        link((foot?'回访':'拜访')+friend.name,()=>visitFriend(book,friend),!friend.enabled||!visitHere(book),!friend.enabled?'未开放':foot?'回访':'拜访'));
      list.append(row);
    }
    const footer=make('div','nursery-book-foot'),hint=make('span','',book.pending||book.message||(foot?'只记好友最近一次到访（北京时间）。':'开启后只向好友展示仓库前六只精灵。'));
    hint.setAttribute('role','status');footer.append(hint,
      link('拜访簿上一页',()=>{book.page--;renderVisits();},!book.page,'上一页'),make('b','',(book.page+1)+' / '+total),
      link('拜访簿下一页',()=>{book.page++;renderVisits();},book.page+1>=total,'下一页'));
    page.append(list,footer);renderDecision();
  }
  async function checkNursery(){
    const slot=room,online=root.BoxOnline,view=revision;
    if(!slot||slot.checked||!inNursery()||busy||layer||ownedSpirits().length)return;
    if(online&&(!online.ready||online.room?.scene!=='spiritRoom'||String(online.room.owner)!==String(slot.account)||online.room.server!==slot.server))return;
    slot.checked=true;
    const current=()=>room===slot&&slot.account===profile.account&&slot.server===profile.server&&revision===view&&inNursery()&&!layer&&!busy;
    try{
      if(online)await online.ensureSceneProfile({isCurrent:current});
      if(!current())return;
      const result=await reloadSpirits();
      if(!current()||result?.spirits?.canChooseStarter!==true||result?.profile?.scene!=='spiritRoom'||ownedSpirits().length)return;
      if(root.BoxSpiritLearning?.visible||root.BoxSocial?.visible||root.BoxInventory?.visible)return;
      settings.stopMovement?.();openWelcome(false);
    }catch{/* A scene change cancels the read. The backpack remains available. */}
  }
  function openWelcome(received){
    mount('welcome','昆塔长老');
    const box=make('div','tutorial-dialogue');
    const word=received&&courseEgg()?'领到精灵蛋啦！可以点下方去孵化，或点这里看精灵攻略。':
      received?'太棒了，你获得了一颗精灵蛋，下面开始我们的精灵教程吧！':'你好，我是昆塔长老，为大家带来了优质的精灵蛋，请选择一个吧。';
    box.append(make('p','tutorial-dialogue-text',word));
    const next=button('tutorial-dialogue-next',received?'查看精灵攻略':'听长老介绍精灵',()=>received?openGuide():openStarter(true));
    next.append(make('span','tutorial-mouse'));box.append(next);panel.append(box,tutorialArt('kunta-elder','tutorial-elder','昆塔长老'));closeControl();
    if(received)panel.append(eggImage(selectedSpirit,'spirit-room-received'),make('span','spirit-room-plus','+1'));
    if(received)showPodium();
    if(!received||!showCourseEgg())next.focus?.();
  }
  let giftSheet=null;
  function levelGiftHere(sheet){
    return sheet&&sheet===giftSheet&&sheet.view===revision&&layer&&kind==='levelGift'&&
      inNursery()&&sheet.account===profile.account&&sheet.server===profile.server;
  }
  async function openLevelGift(){
    if(busy||!inNursery())return;
    mount('levelGift','精灵 10 级成长礼');
    const sheet=giftSheet={view:revision,account:profile.account,server:profile.server,choice:'',loading:true};
    renderLevelGift();
    try{
      const online=root.BoxOnline;
      await online?.ensureSceneProfile?.({isCurrent:()=>!!levelGiftHere(sheet)});
      if(!levelGiftHere(sheet))return;
      const result=await reloadSpirits();
      if(levelGiftHere(sheet)&&result?.spirits?.levelGift)sheet.ready=true;
    }catch(err){if(levelGiftHere(sheet))fail(err);}
    finally{if(levelGiftHere(sheet)){sheet.loading=false;renderLevelGift();}}
  }
  function levelEggFits(result,body){
    const {claimed,replayed,spirits,profile:p}=result||{},saved=spirits?.levelGift?.claimed;
    return p?.scene==='spiritRoom'&&p.server===body.server&&(p.visitOwner||p.account)===p.account&&
      typeof replayed==='boolean'&&claimed?.id===body.id&&claimed.level>=10&&!!claimed.eggId&&
      saved?.id===claimed.id&&saved.eggId===claimed.eggId&&saved.claimedAt===claimed.claimedAt&&
      (replayed||spirits.eggs?.some(e=>e.eggId===claimed.eggId&&e.id===claimed.id&&waitingEgg(e)&&!e.starter));
  }
  function renderLevelGift(){
    const sheet=giftSheet;
    if(!levelGiftHere(sheet))return;
    const live=()=>levelGiftHere(sheet)&&!busy&&!decision;
    const gift=sheet.ready&&spiritState?.levelGift;
    panel.replaceChildren();closeControl();
    panel.append(make('h2','level-egg-title','10 级成长礼'),
      make('p','level-egg-rule','活动回看 · 2012 年 6 月 21 日至 7 月 4 日'));
    if(!gift){
      panel.append(make('p','level-egg-tip',sheet.loading?'正在查看精灵的等级…':'请在自己的精灵小屋重新查看。'),statusText());
      if(!sheet.loading)toolControl('重新读取','level-egg-action',()=>{if(live())openLevelGift();});
      return;
    }
    const {highest,threshold,claimed,eligible,space}=gift,choice=claimed?.id||sheet.choice;
    const waiting=claimed&&spiritState.eggs.find(e=>e.eggId===claimed.eggId);
    const hint=claimed?'已经领到'+eggName(claimed.id)+'，领取时最高 '+claimed.level+' 级':
      '拥有一只 '+threshold+' 级或以上的精灵，免费再选一枚蛋。每人一次。';
    panel.append(make('p','level-egg-intro',hint));
    const group=make('div','level-egg-choices');
    const valid=()=>live()&&gift===spiritState?.levelGift;
    for(const row of STARTERS){
      const pick=button('level-egg-choice','选择成长礼 '+eggName(row.id),()=>{
        if(!valid()||claimed)return;
        sheet.choice=row.id;renderLevelGift();
        panel.querySelector('.level-egg-choice[aria-pressed="true"]')?.focus?.();
      });
      pick.setAttribute('aria-pressed',String(choice===row.id));pick.disabled=busy||!!claimed;
      pick.append(eggImage(row.id,'level-egg-picture'),make('strong','',eggName(row.id)),make('span','',row.element+'系'));
      group.append(pick);
    }
    const status=claimed?(waiting?(waitingEgg(waiting)?'已放入托盘，点击下方按钮去孵化。':'孵化箱里可以查看这枚蛋。'):'这枚蛋已孵化取回。'):
      !eligible?(highest?'当前最高 '+highest+' 级，还差 '+(threshold-highest)+' 级。':'先孵化并取回一只精灵。'):
      !space?'请先腾出一个精灵仓库位置。':choice?'已选 '+eggName(choice)+' · 不收盒币':'已达到 '+highest+' 级，请选一枚精灵蛋。';
    panel.append(group,make('p','level-egg-tip',status),statusText());
    if(claimed){
      toolControl(waiting?'查看孵化箱':'查看图鉴','level-egg-action',()=>{
        if(valid())waiting?openIncubator(true,{eggId:claimed.eggId}):openAlbum(claimed.id);
      });
    }else if(!eligible||!space){
      const best=ownedSpirits().sort((a,b)=>b.level-a.level)[0];
      toolControl(!eligible?(best?'去培养':'查看精灵'):'整理仓库','level-egg-action',()=>{
        if(!valid())return;
        if(!eligible)return best?openGrowth(best.instanceId):openSpirits();
        spiritTab='storage';spiritPage=1;openStorage();reloadSpirits();
      });
    }else{
      toolControl('免费领取','level-egg-action',()=>{
        if(!valid()||!choice||sheet.choice!==choice)return;
        const expectedRevision=profile.revision;
        askSpirit('免费领取'+eggName(choice)+'？\n领到后手动孵化。\n每人一次，选好不能更换。',[['再想想'],['确定',async()=>{
          if(!levelGiftHere(sheet)||busy)return;
          if(!valid()||profile.revision!==expectedRevision||choice!==sheet.choice)return openLevelGift();
          const result=await act({action:'claimLevelEgg',id:choice,confirmed:true,
            expectedRevision,server:sheet.server});
          if(!result&&levelGiftHere(sheet))openLevelGift();
        }]]);
      },!choice);
    }
    renderDecision();
  }
  function openStarter(teaching=false){
    explanation=teaching?0:-1;selectedSpirit='';mount('starter','选择初始精灵');renderStarter();
  }
  function renderStarter(){
    if(kind!=='starter')return;
    const teaching=explanation>=0;
    panel.replaceChildren();
    panel.append(make('h2','starter-title','请选择一个你想要的精灵'),tutorialArt('kunta-elder','starter-elder','昆塔长老'));closeControl();
    const group=make('div','starter-choices');group.setAttribute('role','group');group.setAttribute('aria-label','初始精灵');
    STARTERS.forEach((row,index)=>{
      const control=button('starter-choice',row.name,()=>{if(busy||teaching)return;selectedSpirit=row.id;errorText='';renderStarter();});
      control.style.left=(index*25)+'%';control.dataset.spirit=row.id;control.disabled=busy||teaching;
      control.setAttribute('aria-pressed',String((teaching?STARTERS[explanation]?.id:selectedSpirit)===row.id));
      const egg=make('img','starter-egg');egg.src='UI/companions/egg-'+row.egg+'-v1.png';egg.alt='';egg.draggable=false;
      const hint=make('span','starter-hint');hint.append(make('strong','',eggName(row.id)),make('span','',row.element+'系'),make('span','','孵化时间：5秒'));
      control.append(egg,picture(row.id,row.name,'starter-picture'),hint);group.append(control);
    });panel.append(group);
    const confirm=button('starter-confirm','确认选择精灵',async()=>{
      const selected=selectedSpirit,token=revision,guided=inNursery();
      const ok=await mutate('/api/spirits/egg',{id:selected,...(guided&&{incubation:'manual'})});
      if(!ok||!layer||kind!=='starter'||revision!==token)return;
      if(guided&&ok.egg?.manual){
        if(courseVisitHere(courseVisit)&&ok.egg.starter&&ok.egg.id===selected)courseVisit.eggId=ok.egg.eggId;
        openWelcome(true);
      }
      else if(ok.spirits?.eggs?.length)openIncubator(false);
      else if(ownedSpirits().length)openStorage();
    });
    confirm.textContent=busy?'请稍候…':'确定';
    confirm.disabled=busy||teaching||!STARTERS.some(item=>item.id===selectedSpirit)||spiritState?.canChooseStarter===false;panel.append(confirm,statusText());
    if(!teaching){crystalLink();showPodium();}
    if(teaching){
      const row=STARTERS[explanation];
      const bubble=button('starter-lesson','下一种精灵',()=>{if(++explanation===STARTERS.length)explanation=-1;renderStarter();});
      bubble.style.left=(explanation*165-9)+'px';bubble.append(make('strong','',row.element+'系精灵：'),make('span','',row.traits),make('span','tutorial-mouse'));
      const skip=button('starter-skip','跳过介绍',()=>{explanation=-1;renderStarter();});skip.textContent='跳过介绍';
      panel.append(bubble,skip);bubble.focus?.();
    }
  }
  function crystalLink(){
    if(typeof root.BoxGame?.openCrystalBall!=='function')return;
    const link=toolControl('个性精灵','crystal-link',()=>root.BoxGame.openCrystalBall());
    link.title='魔法树屋 · 水晶球与魔戒';
  }
  function warehouseRows(rows){return inNursery()?rows.filter(item=>item.location!=='bag'):rows;}
  // Keep the shortcut only while this visit is choosing or holding the starter egg.
  let podiumVisit=null;
  function showPodium(){
    const visit=podiumVisit,token=revision;
    if(!visit?.here())return;
    const control=toolControl('回领奖台','podium-return',()=>{
      if(busy||token!==revision||visit!==podiumVisit||!control.isConnected||!visit.here())return;
      close();visit.back();
    });
    control.title='返回领奖台，重新查看上周的冠军礼';
  }
  function openSpirits(id,{bag=false,podium=null}={}){
    podiumVisit=podium;
    const rows=ownedSpirits(),index=typeof id==='string'?rows.findIndex(row=>instance(row)===id||row.id===id):-1;
    if(index>=0){
      const row=rows[index],stored=warehouseRows(rows);
      selectedSpirit=instance(row);spiritTab=stored.includes(row)?'storage':'bag';spiritPage=Math.floor(Math.max(0,stored.indexOf(row))/9)+1;
    }
    if(!rows.length&&spiritState?.released?.length&&!spiritState.eggs?.length){
      spiritTab='release';spiritPage=1;openStorage();
    }else if(!rows.length&&spiritState?.eggs?.length)openIncubator(false);
    else if(!rows.length&&spiritState?.canChooseStarter!==false)openStarter();
    else{
      if(!id&&(inNursery()||bag)){
        spiritTab='bag';
        if(rows.some(item=>item.location==='bag'&&item.instanceId===spiritState?.preferred))selectedSpirit=spiritState.preferred;
      }
      openStorage();
    }
    reloadSpirits({suggestFirst:!id});
  }
  function openTreasuryStorage(focus){
    if(!inNursery()||busy)return;
    const current=root.BoxAPI?.getProfile?.();
    if(current&&current.account===profile.account&&current.server===profile.server)profile=current;
    const rows=warehouseRows(ownedSpirits());
    const index=Math.max(0,rows.findIndex(row=>row.instanceId===focus));
    selectedSpirit=rows[index]?.instanceId||'';spiritTab='storage';spiritPage=Math.floor(index/9)+1;
    openStorage();reloadSpirits();
  }
  function openStorage(){
    const rows=spiritTab==='release'?spiritState?.released||[]:ownedSpirits();
    if(!rows.some(row=>instance(row)===selectedSpirit))selectedSpirit=spiritTab==='release'?'':profile.spiritInstance||instance(rows[0])||'';
    mount('storage','精灵仓库');renderStorage();
  }
  function renderStorage(){
    if(kind!=='storage')return;panel.replaceChildren();
    if(spiritTab==='bag'&&spiritState){renderBag();return;}
    // Do not let the follower-only legacy fallback silently switch a cold
    // bag selection while GET /api/spirits is still in flight.
    if(spiritTab==='bag'&&root.BoxAPI?.request){
      closeControl();panel.append(make('p','storage-empty-bag',errorText||'正在读取精灵背包…'));
      if(errorText)toolControl('重新读取背包','spirit-incubator-link',()=>{errorText='';renderStorage();reloadSpirits();});
      return;
    }
    panel.classList.remove('spirit-five-bag');
    const all=ownedSpirits(),released=spiritState?.released||[],returning=spiritTab==='release';
    const rows=returning?released:spiritTab==='bag'?all.filter(row=>row.id===followed()):warehouseRows(all);
    const pages=Math.max(1,Math.ceil(rows.length/9));spiritPage=Math.max(1,Math.min(spiritPage,pages));
    const page=rows.slice((spiritPage-1)*9,spiritPage*9);
    if(page.length&&!page.some(row=>instance(row)===selectedSpirit))selectedSpirit=instance(page[0]);
    const selected=rows.find(row=>instance(row)===selectedSpirit)||null;
    const tabs=make('div','spirit-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','精灵分类');
    [['bag','精灵背包'],['storage','精灵仓库'],['release','放生箱']].forEach(([id,text],index)=>{
      const control=button('spirit-tab'+(id==='release'?' storage-release':''),text,()=>{if(busy)return;spiritTab=id;spiritPage=1;errorText='';renderStorage();});control.textContent=text;control.style.left=(52+index*154)+'px';control.setAttribute('role','tab');control.setAttribute('aria-selected',String(id===spiritTab));control.disabled=busy;tabs.append(control);
    });panel.append(tabs);closeControl();
    panel.append(make('div','storage-count',spiritTab==='release'?'放生箱中共有'+rows.length+'只精灵':spiritTab==='bag'?'正在跟随的精灵':'仓库中共有'+rows.length+'只精灵'));
    if(selected){
      const element=ROSTER.find(row=>row.id===selected.id).element,badge=make('div','storage-element');
      badge.setAttribute('aria-label','属性：'+element);
      badge.append(elementArt(selected,selected.id==='dropBaby'?'storage-water-icon':'storage-element-icon'));
      panel.append(badge,make('div','storage-name',selected.name),rating(selected),bagPicture(selected,'storage-picture'));
      const rules=spiritCatalog?.rules,bagCount=all.filter(item=>item.location==='bag').length;
      const carrying=selected.instanceId?selected.location==='bag':selected.id===followed();
      let note='— 表示暂无资料';
      if(returning){
        const full=knownNumber(rules?.maxOwned)!==null&&all.length+(spiritState?.eggs?.length||0)>=rules.maxOwned;
        const restore=button('storage-carry storage-restore','接回精灵',()=>restoreSpirit(selected));
        actionContents(restore,'存放','UI/companions/episode2/spirit-tool-recall-r04.png');
        restore.disabled=busy||full||!selected.instanceId||knownNumber(rules?.maxOwned)===null;
        note=full?(spiritState?.eggs?.length?'仓库已满（含孵化箱预留位置）':'精灵仓库已满，请先腾出位置'):'存放：免费接回精灵仓库';
        restore.title=note;restore.setAttribute('aria-description',note);panel.append(restore);
      }else{
        const inspect=button('storage-inspect','查看精灵资料',()=>openCard({account:profile.account,instanceId:instance(selected)}));
        inspect.disabled=busy;panel.append(inspect);
        const carry=button('storage-carry',carrying?'收回精灵':'带走精灵',()=>selected.instanceId?carrySpirit(selected):mutate('/api/profile',{spirit:selected.id===followed()?null:selected.id}));
        actionContents(carry,carrying?'收回':'带走','UI/companions/episode2/spirit-tool-follow-r04.png');
        carry.disabled=busy||!!selected.instanceId&&(spiritLocked(selected)||!carrying&&(knownNumber(rules?.bagSlots)===null||bagCount>=rules.bagSlots));
        carry.setAttribute('aria-description',carrying?'精灵在随身背包中':'精灵在仓库中');panel.append(carry);
        const cultivate=button('storage-cultivate','培养精灵',()=>openGrowth(instance(selected)));
        actionContents(cultivate,'培养','UI/bb_button/spirit.png');cultivate.disabled=busy||selected.location==='expedition';panel.append(cultivate);
        if(spiritTab==='storage'){
          const full=knownNumber(rules?.maxReleased)!==null&&released.length>=rules.maxReleased;
          const release=button('storage-release-action','放生精灵',()=>releaseSpirit(selected));
          actionContents(release,'放生','UI/companions/episode2/spirit-tool-recall-r04.png');
          release.disabled=busy||spiritLocked(selected)||!selected.instanceId||knownNumber(rules?.maxReleased)===null||full;
          if(full)note='放生箱已满，请先接回一只精灵';
          panel.append(release);
        }
      }
      if(selected.location==='expedition')note='湿地寻宝中 · 请回藏宝图领取';
      panel.append(details(selected),make('div','storage-info-note',note));
      if(!returning&&selected.instanceId){
        const preview=button('storage-aptitude','查看成长资质',()=>openCard({account:profile.account,instanceId:selected.instanceId,aptitude:true}));
        preview.textContent='资质';preview.disabled=busy;panel.append(preview);addLookSwitch(selected,'storage');
      }
    }else panel.append(make('div','storage-empty-bag',spiritTab==='release'?'放生箱是空的。':spiritTab==='bag'?'没有精灵正在跟随。':'仓库中暂无精灵。'));
    const grid=make('div','storage-grid');
    page.forEach(row=>{
      const control=button('storage-slot',row.name+'，等级'+levelText(row),()=>{if(busy)return;selectedSpirit=instance(row);renderStorage();});control.disabled=busy;control.dataset.spirit=row.id;control.dataset.instance=instance(row);control.setAttribute('aria-pressed',String(instance(selected)===instance(row)));control.append(bagPicture(row,'storage-slot-picture'));grid.append(control);
    });panel.append(grid);
    const previous=button('storage-previous','上一页',()=>{spiritPage=Math.max(1,spiritPage-1);renderStorage();});previous.disabled=spiritPage<=1||busy;
    const next=button('storage-next','下一页',()=>{spiritPage=Math.min(pages,spiritPage+1);renderStorage();});next.disabled=spiritPage>=pages||busy;
    panel.append(previous,next,make('div','storage-page',rows.length?spiritPage+'/'+pages:'0/0'),statusText());utilityControls();renderDecision();
  }
  function toolControl(label,className,fn,disabled=false){const el=button('spirit-tool '+className,label,fn);el.textContent=label;el.disabled=busy||disabled;panel.append(el);return el;}
  function utilityControls(){crystalLink();toolControl('孵化箱','spirit-incubator-link',()=>openIncubator());toolControl('精灵攻略','spirit-guide-link',()=>openGuide());if(spiritState?.fight?.status==='active')toolControl('继续战斗','spirit-fight-link',()=>openBattle());}
  function spiritLocked(row){return !!row?.instanceId&&(spiritState?.meditating===row.instanceId||spiritState?.classmate===row.instanceId||spiritState?.classmates?.includes(row.instanceId))||row?.location==='expedition'||!!spiritState?.training?.some(task=>task.instanceId===row?.instanceId)||spiritState?.fight?.status==='active'&&(spiritState.fight.instanceId===row?.instanceId||!!spiritState.fight.party?.members.some(m=>m.instanceId===row?.instanceId));}
  function spiritCanPay(price){const coins=knownNumber(profile.coins),cost=knownNumber(price);return coins!==null&&cost!==null&&coins>=cost;}
  function spiritCanRest(row){return knownNumber(row?.hp)!==null&&knownNumber(row?.mp)!==null&&knownNumber(row?.stats?.maxHp)!==null&&knownNumber(row?.stats?.maxMp)!==null&&(row.hp<row.stats.maxHp||row.mp<row.stats.maxMp);}
  function spiritCanEvolve(row){const threshold=knownNumber(spiritCatalog?.rules?.evolutionLevel),level=knownNumber(row?.level);return !classic(row?.id)&&knownNumber(row?.evolution)===0&&threshold!==null&&level!==null&&level>=threshold&&spiritCanPay(spiritCatalog?.rules?.evolutionPrice);}
  function evolutionLabel(row){
    return row.evolution===1?'已进化':sourceRow(row.id)?.sourceEvolutionLevelLabel||null;
  }
  const growthStats=[['maxHp','生命'],['maxMp','魔法'],['attack','攻击'],['defense','防御'],['speed','速度']];
  function restOffer(){
    const offer=spiritState?.restOffer,base=knownNumber(spiritCatalog?.rules?.restPrice);
    if(base===null||!offer)return null;
    const free=offer.price===0&&knownNumber(offer.trialUntil)>0;
    const regular=offer.price===base&&offer.trialUntil===null;
    return free||regular?offer:null;
  }
  function restFits(result,body){
    const receipt=result?.restored,profile=result?.profile;
    const row=result?.spirits?.owned?.find(r=>r.instanceId===body.instanceId);
    return row&&receipt?.instanceId===row.instanceId&&receipt.price===body.price&&
      receipt.trialUntil===body.trialUntil&&receipt.coinsBefore-body.price===profile?.coins&&
      receipt.coinsAfter===profile?.coins&&row.hp===row.stats?.maxHp&&row.mp===row.stats?.maxMp&&
      receipt.hp===row.hp&&receipt.mp===row.mp&&profile.revision>body.expectedRevision;
  }
  function askRest(row,valid=()=>selectedSpirit===row.instanceId){
    const offer=restOffer(),token=revision,expectedRevision=knownNumber(profile.revision);
    if(!offer||expectedRevision===null||decision||busy||!valid()||!spiritCanRest(row)||
       spiritLocked(row)||!spiritCanPay(offer.price))return;
    const {instanceId,hp,mp,stats}=row,{price,trialUntil}=offer;
    const cost=price?'花费 '+price+' 盒币':'密使免费恢复';
    const confirm=async()=>{
      if(token!==revision||!layer||!valid())return;
      const current=ownedSpirits().find(r=>r.instanceId===instanceId),latest=restOffer();
      if(profile.revision!==expectedRevision||current?.hp!==hp||current.mp!==mp||spiritLocked(current)||
         latest?.trialUntil!==trialUntil||latest?.price!==price){
        fail(Error('精灵或费用已变化，请重新确认。'));reloadSpirits();return;
      }
      const result=await act({action:'rest',instanceId,confirmed:true,expectedRevision,price,trialUntil});
      if(token!==revision||!layer)return;
      if(!result){reloadSpirits();return;}
      const status=panel.querySelector('.companion-status');
      if(status)status.textContent=result.message;
    };
    const balance='余额 '+profile.coins+' → '+(profile.coins-price)+' 盒币';
    askSpirit('为'+row.name+'恢复体力和魔法？\nHP '+hp+' → '+stats.maxHp+'　MP '+mp+' → '+stats.maxMp+
      '\n'+cost+'\n'+balance,[['再想想'],['确定',confirm]]);
  }
  function evolutionOffer(row){
    if(!row.instanceId||!spiritCanEvolve(row)||spiritLocked(row)||knownNumber(profile.revision)===null)return null;
    const offer=spiritState?.evolutions?.find(x=>x.instanceId===row.instanceId&&x.level===row.level);
    if(!offer||!growthStats.every(([k])=>knownNumber(row.stats?.[k])!==null&&knownNumber(offer.stats?.[k])!==null))return null;
    return offer;
  }
  function addLookSwitch(row,area){
    if(row.evolution!==1||!row.instanceId||!IDS.has(row.id))return;
    const control=button('spirit-look '+area+'-look','更换进化形象',()=>{
      if(decision||busy||!spiritState||spiritLocked(row))return;
      const expectedRevision=profile.revision,token=revision,{instanceId}=row;
      const appearance=row.appearance===2?1:2;
      const confirm=async()=>{
        if(!layer||token!==revision||!['storage','growth'].includes(kind))return;
        const live=ownedSpirits().find(x=>x.instanceId===instanceId);
        if(selectedSpirit!==instanceId||!live||live.evolution!==1||profile.revision!==expectedRevision||spiritLocked(live)){
          fail(Error('精灵资料已变化，请重新确认。'));reloadSpirits();return;
        }
        const ack=await act({action:'changeLook',instanceId,appearance,expectedRevision});
        if(!layer||token!==revision)return;
        if(!ack){reloadSpirits();return;}
        const status=panel.querySelector('.companion-status');if(status)status.textContent=ack.message;
      };
      askSpirit('更换'+row.name+'的进化形象？',[['再想想'],['确认更换',confirm]],'',{look:row,appearance});
    });
    control.title='免费切换形象，不会改变战斗属性';control.textContent='换装';
    control.disabled=busy||!spiritState||spiritLocked(row)||knownNumber(profile.revision)===null;
    panel.append(control);
  }
  function showLooks(box,row,appearance){
    const strip=make('div','spirit-look-strip');
    for(const [index,look] of [row.appearance===2?2:1,appearance].entries()){
      const card=make('div','spirit-look-card');
      card.append(bagPicture({...row,appearance:look},'spirit-look-art'),
        make('b','',(index?'换成':'当前')+' · '+formTitles[row.id][look-1]));
      if(index)strip.append(make('strong','','➜'));strip.append(card);
    }
    box.append(strip,make('small','spirit-look-note','免费更换 · 仅改变外形，不改变属性和技能'));
  }
  function confirmEvolution(row){
    const offer=evolutionOffer(row),token=revision,expectedRevision=profile.revision,instanceId=row.instanceId;
    if(!offer||decision||busy||selectedSpirit!==instanceId)return;
    const confirm=async()=>{
      if(token!==revision||!layer||!['storage','growth'].includes(kind))return;
      const current=ownedSpirits().find(x=>x.instanceId===instanceId);
      if(selectedSpirit!==instanceId||!current||profile.revision!==expectedRevision||!evolutionOffer(current)){
        fail(Error('精灵资料已变化，请重新确认。'));reloadSpirits();return;
      }
      const ack=await act({action:'evolve',instanceId,expectedRevision});
      if(token!==revision||!layer)return;
      if(!ack){reloadSpirits();return;}
      const status=panel.querySelector('.companion-status');
      if(status)status.textContent=ack.message;
    };
    const price=spiritCatalog.rules.evolutionPrice;
    askSpirit('花费 '+price+' 盒币让'+row.name+'进化？',[['再想想'],['确认进化',confirm]],'',
      {evolution:true,current:row,next:{id:row.id,name:offer.name,evolution:1,stats:offer.stats},coins:profile.coins,price});
  }
  function renderEvolution(box,{current,next,coins,price}){
    box.classList.add('evolution-box');
    const preview=make('div','evolution-preview');
    for(const row of [current,next]){
      const figure=make('div','evolution-pet');
      figure.append(battlePortrait(row,'evolution-art'),make('strong','',row.name+' · LV'+current.level));
      if(row===next)preview.append(make('span','evolution-arrow','➜'));
      preview.append(figure);
    }
    const stats=make('div','evolution-stats');
    for(const [key,title] of growthStats){
      const before=current.stats[key],after=next.stats[key],cell=make('div','');
      cell.append(make('span','',title),make('strong','',before+' → '+after));
      if(after>before)cell.classList.add('gains');
      stats.append(cell);
    }
    box.append(preview,stats,make('div','evolution-note','进化不可撤销，生命和魔法会回满。'),
      make('div','evolution-cost','盒币余额：'+coins+' → '+(coins-price)));
  }
  // Keep confirmations inside the game so touch, keyboard and pointer users
  // all get the same reversible path. Never reuse a callback on a new panel.
  function askSpirit(message,options,id='',preview=null){
    decision={message,options,id,preview};
    refresh();
  }
  function renderDecision(){
    const choice=decision,token=revision;
    if(!choice||!panel)return;
    for(const el of panel.querySelectorAll('button'))el.disabled=true;
    const veil=make('div','spirit-decision'),box=make('section','spirit-decision-box');
    box.setAttribute('role','alertdialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label',choice.message);
    box.append(make('p','',choice.message));
    if(IDS.has(choice.id))box.append(picture(choice.id,choice.message.startsWith('首领')?'今日首领':'发现新精灵','spirit-decision-art'));
    if(choice.preview?.coursePet)box.classList.add('course-return');
    else if(choice.preview?.practice){
      box.classList.add('practice-choice');
      box.append(battlePortrait(choice.preview.practice,'spirit-decision-art'));
    }else if(choice.preview?.party){
      box.classList.add('party-choice');
      const team=make('div','party-preview');
      const rows=ownedSpirits();
      for(const id of choice.preview.party){
        const r=rows.find(row=>row.instanceId===id);
        if(!r)continue;
        const card=make('div','');
        if(choice.preview.point)card.append(make('small','',id===choice.preview.party[0]?'首发':'候补 '+team.children.length));
        card.append(battlePortrait(r,'party-icon'),make('b','',r.name),make('small','','HP '+r.hp+' · LV'+r.level));
        team.append(card);
      }
      box.append(team,make('small','','比对手高 1 至 4 级，经验分别按 90%、70%、50%、30% 计算，高 5 级及以上按 10%。'),
        make('small','',choice.preview.point?'本机规则 · 换将占一回合，对手不反击。战中不能离队或培养。':'本地规则 · 换将时对手不反击。战斗结束前，队员不能离队或培养。'));
      if(choice.preview.point)box.append(make('small','','本机镜像 · 未胜光点才可轮换。首发决定对手等级、掉落概率和赛时丝带基准。'));
    }else if(choice.preview?.look){
      showLooks(box,choice.preview.look,choice.preview.appearance);
    }else if(choice.preview?.evolution){
      renderEvolution(box,choice.preview);
    }else if(choice.preview){
      const {current,next,coins,element}=choice.preview;
      const compare=make('div','skill-compare');
      compare.append(skillFace(make('div',''),current,element),make('b','','➜'),skillFace(make('div',''),next,element));
      box.append(compare,make('small','skill-compare-note','单人战斗 · 不影响好友切磋 · 余额 '+coins+' 盒币'));
    }
    const actions=make('div','spirit-decision-actions');
    for(const [name,fn] of choice.options){
      const control=button('spirit-decision-btn',name,()=>{
        if(choice!==decision||revision!==token||busy)return;
        decision=null;refresh();fn?.();
      });control.textContent=name;actions.append(control);
    }
    box.append(actions);veil.append(box);panel.append(veil);actions.querySelector('button')?.focus?.();
  }
  async function carrySpirit(row){
    const token=revision,bring=row.location!=='bag';
    const result=await act({action:bring?'carry':'store',instanceId:row.instanceId});
    if(!bring||!result||token!==revision||kind!=='storage'||!inNursery())return;
    if(!ownedSpirits().some(item=>item.instanceId===row.instanceId&&item.location==='bag'))return;
    askSpirit('你已成功取回该精灵。',[['知道了',()=>{
      spiritTab='bag';selectedSpirit=row.instanceId;detailTab='information';renderStorage();
    }]]);
  }
  async function restoreSpirit(row){
    const token=revision,id=row.instanceId;
    if(busy||spiritTab!=='release'||!id)return;
    const result=await act({action:'restore',instanceId:id});
    if(result&&kind==='storage'&&revision===token&&spiritTab==='release')locateStored(row);
  }
  async function releaseSpirit(row){
    if(busy||!row?.instanceId||spiritLocked(row))return;
    const token=revision,account=profile.account,id=row.instanceId;
    const release=()=>{
      const current=ownedSpirits().find(item=>item.instanceId===id);
      if(layer&&token===revision&&profile.account===account&&current&&!spiritLocked(current))act({action:'release',instanceId:id});
    };
    if(settings.confirmRelease){if(await settings.confirmRelease(row))release();return;}
    askSpirit('是否确认放生这只精灵？\n可以从放生箱接回。',[['确定',release],['再想想']]);
  }
  // Whole generated PNGs are positioned within measured viewports. Names,
  // ordinals, HP/MP and all ownership/action guards remain live server data.
  function bagToolArt(art){
    const viewport=make('span','bag-tool-art');viewport.dataset.art=art;
    if(art==='first')viewport.append(make('b','','★'));
    else{
      const img=make('img');
      img.src='UI/companions/episode2/spirit-tool-'+(art==='evolve'?'evolve-gray':art)+'-r04.png';
      img.alt='';img.draggable=false;viewport.append(img);
    }
    return viewport;
  }
  function preferTool(row,disabled){
    const first=row.instanceId===spiritState.preferred,expectedRevision=profile.revision,token=revision;
    const control=bagTool(first?'取消首选':'首选','bag-prefer','first',async()=>{
      if(decision||kind!=='storage'||token!==revision||selectedSpirit!==row.instanceId||expectedRevision!==profile.revision)return;
      const result=await act({action:'prefer',instanceId:row.instanceId,preferred:!first,expectedRevision});
      if(kind==='storage'&&token===revision&&!result)reloadSpirits();
    },disabled||knownNumber(expectedRevision)===null,first?'取消优先出战，不影响跟随':'优先在精灵试炼中出战，不影响跟随');
    control.setAttribute('aria-pressed',String(first));
  }
  function markPreferred(slot,row){
    if(!spiritState?.preferred||row.instanceId!==spiritState.preferred||row.location!=='bag')return;
    slot.setAttribute('aria-description','首选出战');
    slot.append(make('span','spirit-first-marker','★'));
  }
  function bagTool(label,className,art,fn,disabled=false,description=''){
    const control=button('bag-source-tool '+className,label,fn);
    const caption=label==='收回跟随'?'收回':label==='取消首选'?'已首选':label;
    control.append(bagToolArt(art),make('span','bag-tool-caption',caption));control.disabled=busy||disabled;
    if(description){control.title=description;control.setAttribute('aria-description',description);}panel.append(control);return control;
  }
  function mainTabs(){const tabs=make('div','spirit-tabs');tabs.setAttribute('role','tablist');[['bag','精灵背包'],['storage','精灵仓库'],['release','放生箱']].forEach(([id,text],index)=>{const el=button('spirit-tab',text,()=>{if(busy)return;spiritTab=id;spiritPage=1;openStorage();});el.textContent=text;el.style.left=(52+index*154)+'px';el.setAttribute('role','tab');el.setAttribute('aria-selected',String(id===spiritTab));el.disabled=busy;tabs.append(el);});panel.append(tabs);}
  function openMedicines(id){
    const bag=ownedSpirits().filter(row=>row.location==='bag');
    selectedSpirit=instance(bag.find(row=>row.instanceId===profile.spiritInstance)||bag[0])||'';
    spiritTab='bag';detailTab='items';
    openStorage();detailTab='items';medicineFocus=id;reloadSpirits();
  }
  function usableMedicine(item,target){
    return (item.hp>0&&target.hp<target.stats?.maxHp)||(item.mp>0&&target.mp<target.stats?.maxMp);
  }
  function medicineEffect(item){
    return [item.hp&&'HP +'+item.hp,item.mp&&'MP +'+item.mp].filter(Boolean).join('，');
  }
  function medicineGrid(rows,total,choose,disabled,focus){
    const grid=make('div','spirit-medicine-grid');
    for(let n=0;n<total;n++){
      const item=rows[n];
      if(!item){grid.append(make('span','spirit-medicine-slot'));continue;}
      const slot=button('spirit-medicine-slot',item.name,()=>choose(item));
      const icon=make('img');icon.src=item.image;icon.alt='';icon.draggable=false;
      slot.title=item.name+'：'+medicineEffect(item)+'（剩余'+item.count+'）';
      slot.setAttribute('aria-description',slot.title);
      slot.disabled=disabled(item);
      if(focus===item.id)slot.dataset.focus='true';
      slot.append(icon,make('b','',String(item.count).padStart(2,'0')));
      grid.append(slot);
    }
    return grid;
  }
  function medicinePager(page=0,total=1,turn){
    const pager=make('div','spirit-medicine-pager');
    function arrow(delta){
      const icon=delta<0?'◀':'▶',to=page+delta;
      if(total===1)return make('span','',icon);
      const el=button('medicine-page',delta<0?'上一页精灵道具':'下一页精灵道具',()=>turn(to));
      el.disabled=to<0||to>=total;el.textContent=icon;return el;
    }
    pager.append(arrow(-1),make('b','',(page+1)+'/'+total),arrow(1));
    return pager;
  }
  function renderMedicineBag(info,row){
    const rows=spiritState.medicines||[],token=revision,expectedRevision=profile.revision;
    const active=rows.find(r=>r.id===medicineFocus)||rows[0];
    info.classList.add('bag-medicines');
    const locked=spiritLocked(row);
    const page=Math.floor(Math.max(0,rows.indexOf(active))/10),total=Math.max(1,Math.ceil(rows.length/10));
    const visible=rows.slice(page*10,page*10+10);
    const grid=medicineGrid(visible,10,item=>{
      if(busy||locked||decision||!usableMedicine(item,row)||profile.revision!==expectedRevision)return;
      medicineFocus=item.id;medicineReceipt=null;
      const use=async()=>{
        if(token!==revision||kind!=='storage'||selectedSpirit!==row.instanceId)return;
        const result=await act({action:'useMedicine',instanceId:row.instanceId,medicineId:item.id,expectedRevision});
        if(token!==revision||kind!=='storage')return;
        if(!result){reloadSpirits();return;}
        // A same-revision profile refresh can redraw the bag after the last
        // dose disappears. Keep the confirmed message on this pet only.
        if(result.medicineUsed?.id!==item.id||profile.revision!==result.profile?.revision||
           selectedSpirit!==row.instanceId||detailTab!=='items')return;
        medicineReceipt={instanceId:row.instanceId,revision:profile.revision,message:result.message};
        renderStorage();
      };
      askSpirit('给'+row.name+'使用1份'+item.name+'？\n'+medicineEffect(item)+'（不超过上限）',[['使用',use],['再想想']]);
    },item=>busy||locked||!usableMedicine(item,row)||knownNumber(expectedRevision)===null,active?.id);
    const hint=locked?'正在培养或战斗，暂时不能使用':!active?'在自己的精灵小屋看攻略可获得药品':
      active.name+' · '+medicineEffect(active)+(usableMedicine(active,row)?'':'（已满）');
    if(medicineReceipt&&(medicineReceipt.instanceId!==row.instanceId||medicineReceipt.revision!==profile.revision))medicineReceipt=null;
    const note=make('div','spirit-medicine-note',medicineReceipt?.message||hint);note.setAttribute('role','status');
    for(let i=0;i<visible.length;i++){
      const slot=grid.children[i];
      const describe=()=>{medicineReceipt=null;note.textContent=slot.title;};
      slot.addEventListener('mouseenter',describe);slot.addEventListener('focus',describe);
    }
    info.append(grid,medicinePager(page,total,to=>{
      if(token!==revision||kind!=='storage'||selectedSpirit!==row.instanceId||detailTab!=='items'||
         busy||decision||!grid.isConnected||!rows[to*10])return;
      medicineFocus=rows[to*10].id;medicineReceipt=null;renderStorage();
    }),note);
  }
  function bagTabFace(control,label,selected){
    const face=make('span','bag-tab-art'),img=make('img');
    img.src='UI/companions/episode2/spirit-bag-detail-tab-faces-r04.png';img.alt='';img.draggable=false;
    face.append(img);control.append(face,make('span','bag-tab-label',label));
    control.setAttribute('aria-selected',String(selected));
  }
  function renderAptitude(info,row,mode='next'){
    const own=kind==='storage'||cardContext?.account===profile.account;
    const growth=own&&spiritState?.growth?.find(value=>value.instanceId===row.instanceId&&
      value.level===row.level&&value.xp===row.xp&&value.evolution===(row.evolution??row.evolutionStage));
    const stars=knownNumber(row.stars,5);
    if(!growth||!Array.isArray(growth.steps)){
      info.append(make('p','bag-unknown','星级：'+(stars??'—')+'\n资质：—\n'+(own?'暂无成长资料。':'成长预览仅精灵主人可见。')));return;
    }
    const {level,cap,steps}=growth;
    const next=mode==='cap'?cap:level+(mode==='five'?5:1);
    const step=steps.find(it=>it.level===next)||steps[0],current=row.stats||row;
    const board=make('section','spirit-aptitude'),bar=make('div','aptitude-range');
    board.setAttribute('aria-label','精灵资质与成长预览');
    bar.append(make('b','',step?'LV'+level+' → '+step.level:'LV'+level+' 已满级'));
    for(const it of steps){
      const key=it.level===level+1?'next':it.level===cap?'cap':'five';
      const label=key==='next'?'下一级':key==='cap'?'满级':'升5级';
      const choice=button('aptitude-step',label,()=>{info.replaceChildren();renderAptitude(info,row,key);info.querySelector('.aptitude-step-current')?.focus();});
      choice.textContent=label;choice.setAttribute('aria-pressed',String(it===step));
      if(it===step)choice.classList.add('aptitude-step-current');bar.append(choice);
    }
    board.append(bar);
    for(const [key,label] of [['attack','攻击'],['defense','防御'],['speed','速度'],['maxHp','HP上限'],['maxMp','MP上限']]){
      const line=make('div','aptitude-stat'),now=knownNumber(current[key]),then=knownNumber(step?.stats?.[key]);
      const gain=now!==null&&then!==null?then-now:null;
      line.append(make('span','',label),make('b','',now??'—'),make('span','',step?'→':''),
        make('b','',then??''),make('strong','',gain===null?'':(gain>=0?'+':'')+gain));board.append(line);
    }
    const note=step?'还需 '+step.needed+' 经验':'星级：'+(stars??'—');
    board.append(make('span','aptitude-caption',note+' · 本地成长预览，不含进化'));
    info.append(board);
  }
  function bagTabs(empty){
    const tabs=make('div','bag-detail-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','精灵详情');
    for(const [id,label] of [['information','信息'],['attributes','属性'],['skills','技能'],['items','道具']]){
      const control=button('bag-detail-tab',label,()=>{if(busy||empty)return;medicineReceipt=null;detailTab=id;renderStorage();});
      bagTabFace(control,label,id===detailTab);control.setAttribute('role','tab');control.disabled=empty||busy;
      tabs.append(control);
    }
    panel.append(tabs);
  }
  function renderSkillBook(info,row){
    const book=spiritCatalog?.soloBooks?.find(entry=>entry.id===row.id);
    const price=knownNumber(spiritCatalog?.rules?.changeSkillPrice);
    const expectedRevision=knownNumber(profile.revision),token=revision;
    const quick=spiritState.quickSpirits?.includes(row.instanceId);
    const current=quick?book?.quick:book?.element;
    const next=quick?book?.element:book?.quick;
    const skills=book?[current,book.heal]:row.skills||[];
    info.classList.add('spirit-skill-book');
    for(let i=0;i<4;i++){
      const face=skillFace(make('div',''),skills[i],row.element);
      if(!skills[i])face.setAttribute('aria-label','空技能位');
      info.append(face);
    }
    const disabled=!current||!next||price===null||expectedRevision===null||!row.instanceId;
    const locked=spiritLocked(row),poor=!spiritCanPay(price);
    const change=button('spirit-switch-label','更换技能',()=>{
      if(busy||decision||locked||poor||disabled||selectedSpirit!==row.instanceId)return;
      const confirm=async()=>{
        if(token!==revision||kind!=='storage'||selectedSpirit!==row.instanceId)return;
        if(profile.revision!==expectedRevision){
          fail(Error('精灵资料已更新，请重新确认。'));reloadSpirits();return;
        }
        const ack=await act({action:'changeSkill',instanceId:row.instanceId,skillId:next.id,expectedRevision});
        if(token!==revision||kind!=='storage')return;
        if(!ack){reloadSpirits();return;}
        const status=panel.querySelector('.companion-status');
        if(status)status.textContent=ack.message;
      };
      askSpirit('给'+row.name+'更换技能？\n本次消耗 '+price+' 盒币',[['确定更换',confirm],['再想想']],'',{current,next,coins:profile.coins,element:row.element});
    });
    change.textContent=disabled?'尚未取得技能资料':locked?'培养或战斗中':poor?'更换需 '+price+' 盒币 · 余额不足':'更换技能';
    change.title=next&&price!==null?'单人战斗 · 可换为'+next.name+'，每次 '+price+' 盒币':'';
    change.disabled=busy||disabled||locked||poor;
    info.append(change);
  }
  function renderBag(){
    if(kind!=='storage')return;panel.replaceChildren();panel.classList.add('spirit-five-bag');mainTabs();closeControl();
    const rows=ownedSpirits().filter(row=>row.location==='bag');if(!rows.some(row=>instance(row)===selectedSpirit))selectedSpirit=instance(rows[0])||'';const row=rows.find(row=>instance(row)===selectedSpirit);
    if(row){
      const element=sourceRow(row.id)?.elementName||ROSTER.find(item=>item.id===row.id)?.element,badge=make('div','bag-element');badge.setAttribute('aria-label','属性：'+element);
      if(row.id==='dropBaby')badge.classList.add('bag-element-water');
      badge.append(elementArt(row,'bag-element-picture'));
      panel.append(badge,make('div','bag-spirit-name',row.name),bagPicture(row,'bag-spirit-picture'),rating(row));
      const inspect=button('bag-inspect','查看精灵资料',()=>openCard({account:profile.account,instanceId:row.instanceId}));inspect.disabled=busy;panel.append(inspect);
      const following=profile.spiritInstance===row.instanceId;
      const rules=spiritCatalog?.rules,locked=spiritLocked(row),ready=!!rules&&!!row.instanceId&&!!spiritState;
      const evolved=row.evolution===1;
      const evolve=bagTool(classic(row.id)?'无进化':'进化','bag-evolve','evolve',()=>confirmEvolution(row),!ready||!evolutionOffer(row),
        row.id==='bookworm'?'小书虫在本机仅有初始形态':summerSpirit(row.id)?'本地暂未开放这只暑期精灵的进化':classic(row.id)?'老精灵没有进化形态':evolved?'已经完成进化':'需要 LV'+(rules?.evolutionLevel??'—')+'，费用 '+(rules?.evolutionPrice??'—')+' 盒币');
      if(evolved){evolve.querySelector('.bag-tool-caption').textContent='已进化';addLookSwitch(row,'bag');}
      const price=restOffer()?.price;
      const rest=bagTool('恢复','bag-rest','rest',()=>askRest(row),!ready||locked||!spiritCanRest(row)||!spiritCanPay(price),
        price===0?'密使免费恢复体力和魔法':'恢复体力和魔法，费用 '+(price??'—')+' 盒币');
      if(price===0)rest.append(make('small','bag-free-rest','免费'));
      bagTool('寄养','bag-store','store',()=>act({action:'store',instanceId:row.instanceId}),!ready||locked,'免费存入精灵仓库，同时解除这只精灵的跟随和首选');
      bagTool(following?'收回跟随':'跟随','bag-follow',following?'recall':'follow',()=>act({action:'follow',instanceId:row.instanceId}),!ready||locked,'免费'+(following?'收回跟随':'跟随'));
      preferTool(row,!ready||locked);
      const training=spiritState?.training?.find(task=>task.instanceId===row.instanceId);
      const label=training?'查看培养':'培养精灵';
      const growth=button('bag-growth',label,()=>openGrowth(row.instanceId));
      growth.textContent=training?'培养中':'培养';growth.disabled=busy||!ready;growth.title=label;
      if(training)growth.dataset.task='true';panel.append(growth);
      bagTabs(false);
      const aptitude=toolControl('资质资料','bag-aptitude-link',()=>{detailTab='aptitude';renderStorage();});
      aptitude.setAttribute('aria-pressed',String(detailTab==='aptitude'));aptitude.setAttribute('aria-description','按当前形态预览升级后的属性和所需经验');
      const info=make('div','bag-details');const type=formRow(row);
      if(detailTab==='information'){
        const left=make('div','bag-info-column'),right=make('div','bag-info-column');
        [['等级',knownNumber(row.level)],['身高',cardNumber(row.height)??cardNumber(type?.height)],['体重',cardNumber(row.weight)??cardNumber(type?.weight)],['升级所需经验',knownNumber(row.experienceToNextLevel)]].forEach(([label,value])=>left.append(stat(label,value,'bag-value')));
        [['图鉴序号',knownNumber(row.catalogueNumber)??'未知'],['爱好',cardString(row.hobby)||type?.hobby||null],['进化等级',evolutionLabel(row)]].forEach(([label,value])=>right.append(stat(label,value,'bag-value')));
        info.append(left,right,stat('性格',typeof row.temperament==='string'?row.temperament:null,'bag-temperament'));
        info.append(make('p','bag-biography','背景：'+(cardString(row.description)||type?.description||'暂无背景资料。')));
      }else if(detailTab==='attributes'){
        [['HP',knownNumber(row.hp)],['HP上限',knownNumber(row.stats?.maxHp)],['MP',knownNumber(row.mp)],['MP上限',knownNumber(row.stats?.maxMp)],['攻击',knownNumber(row.stats?.attack)],['防御',knownNumber(row.stats?.defense)],['速度',knownNumber(row.stats?.speed)],['成长经验',knownNumber(row.xp)]].forEach(([label,value])=>info.append(stat(label,value,'bag-value')));
      }else if(detailTab==='skills')renderSkillBook(info,row);
      else if(detailTab==='items')renderMedicineBag(info,row);
      else renderAptitude(info,row);
      panel.append(info);
    }else{
      detailTab='information';bagTabs(true);
      const empty=make('div','bag-details bag-details-empty');
      const left=make('div','bag-info-column'),right=make('div','bag-info-column');
      for(const key of ['等级','身高','体重','升级所需经验','性格'])left.append(stat(key,'','bag-value'));
      for(const key of ['图鉴序号','爱好','进化等级'])right.append(stat(key,'','bag-value'));
      empty.append(left,right,make('p','bag-biography','背景：'));
      panel.append(make('div','bag-empty','背包里还没有精灵。\n到仓库选择一只“带走”吧！'),empty);
    }
    const slots=make('div','bag-slots');for(let index=0;index<5;index++){
      const item=rows[index],control=button('bag-slot',item?item.name+' LV'+levelText(item):'空背包位置'+(index+1),()=>{if(item&&!busy){medicineReceipt=null;selectedSpirit=item.instanceId;renderStorage();}});control.disabled=busy||!item;control.setAttribute('aria-pressed',String(item?.instanceId===selectedSpirit));
      if(item){
        control.dataset.instance=item.instanceId;const viewport=make('span','bag-slot-art'),img=make('img');img.src='UI/companions/episode2/spirit-bag-selected-slot-r04.png';img.alt='';img.draggable=false;viewport.append(img);const ordinalArt=make('span','bag-slot-ordinal-art'),ordinalImage=make('img');ordinalImage.src=img.src;ordinalImage.alt='';ordinalImage.draggable=false;ordinalArt.append(ordinalImage);control.append(viewport,ordinalArt,make('span','bag-slot-ordinal',index+1),make('span','bag-slot-level','LV'+levelText(item)),bagPicture(item,'bag-slot-picture'));
        for(const [field,max,kindName]of[['hp','maxHp','hp'],['mp','maxMp','mp']]){const value=knownNumber(item[field]),limit=knownNumber(item.stats?.[max]),bar=make('span','bag-slot-'+kindName),fill=make('span','bag-slot-meter'),text=make('span','bag-slot-meter-text',(kindName==='hp'?'HP：':'MP：')+(value===null||limit===null?'—':value+'/'+limit));bar.setAttribute('aria-label',text.textContent);fill.style.width=value===null||limit===null||limit===0?'0%':Math.max(0,Math.min(100,value/limit*100))+'%';bar.append(fill,text);control.append(bar);}control.append(make('span','bag-slot-name',item.name));
        markPreferred(control,item);
      }slots.append(control);
    }panel.append(slots,statusText());utilityControls();
    if(spiritState&&!spiritState.tutorial?.bag&&rows.length)toolControl('了解背包','bag-tutorial-complete',()=>act({action:'tutorialBag'}));
    renderDecision();
  }
  function eggImage(id,className){const type=ROSTER.find(row=>row.id===id);const wrap=make('div',className);if(type){const img=make('img','incubator-egg');img.src='UI/companions/egg-'+type.egg+'-v1.png';img.alt='';wrap.append(img,picture(id,type.name,'incubator-baby'));}return wrap;}
  function eggName(id){
    const type=ROSTER.find(row=>row.id===id);
    if(id==='sprout')return '密使蛋 · 小绿芽';
    if(id==='bookworm')return '商城蛋 · 小书虫';
    if(id==='fireflyTorch')return '达人蛋 · 萤火虫手电';
    if(id==='frostDrop')return '暑期蛋 · 冰冰小不点';
    if(id==='iceBeard')return '冠军蛋 · 冰胡子';
    if(id==='moneyCat')return '稀有蛋 · 金钱猫';
    if(classic(id))return '老精灵蛋 · '+type.name;
    return (type?.baby||sourceRow(id)?.name||type?.name||'精灵')+'的蛋';
  }
  function waitingEgg(row){return !!row?.manual&&row.startedAt===null;}
  function readyEgg(row){return !!row&&!waitingEgg(row)&&Number.isSafeInteger(row.readyAt)&&Date.now()+clockOffset>=row.readyAt;}
  function openIncubator(load=true,focusEgg){
    const starter=courseEgg();
    if(!focusEgg&&starter)focusEgg={eggId:starter.eggId};
    selectedEgg=starter&&focusEgg?.eggId===starter.eggId?starter.eggId:'';
    eggPage=1;hatchReceipt=null;
    mount('incubator','精灵孵化箱');renderIncubator();if(load)reloadSpirits({focusEgg});
  }
  function locateStored(row){
    // A nursery warehouse omits the five bag slots: do not count them
    // when locating the pet that just hatched or returned from release.
    const index=warehouseRows(ownedSpirits()).findIndex(item=>instance(item)===instance(row));
    if(!row||index<0)return;
    selectedSpirit=instance(row);spiritTab='storage';spiritPage=Math.floor(index/9)+1;openStorage();
  }
  async function retrieveEgg(egg,instant=false){
    const token=revision,result=await act({action:instant?'instantHatch':'hatch',eggId:egg.eggId});
    if(!result||!layer||kind!=='incubator'||revision!==token)return;
    const row=ownedSpirits().find(item=>instance(item)===instance(result.hatched));
    if(!row)return;
    if(!egg.manual){
      if(!instant)locateStored(row);else{hatchReceipt=row;renderIncubator();}
      return;
    }
    selectedSpirit=instance(row);
    if(courseHatched(egg,row,result.firstDiscovery))return;
    askSpirit('取回成功！快去精灵\n仓库看看小宝贝吧。',[['知道了',()=>{
      if(result.firstDiscovery)askSpirit('恭喜，你的图鉴上\n又增加了一种新精灵。',[['知道了'],['去图鉴',()=>openAlbum(row.id)]],row.id);
    }]]);
  }
  function startEgg(egg){
    askSpirit((egg.mirror?'镜像蛋需要 '+egg.hatchMs/60000+' 分钟。\n':'')+'孵化开始后，不能取消，\n是否确认孵化？',[['确定',()=>act({action:'startHatch',eggId:egg.eggId})],['再想想']]);
  }
  function eggTray(eggs,selected){
    const stacks=new Map(),active=[];
    let nest=0;
    for(const row of eggs){
      if(!waitingEgg(row)){
        nest++;
        if(row!==selected||!row.manual)active.push({row,nest});
        continue;
      }
      const stack=row.mirror?row.id+'-mirror':row.id;
      if(!stacks.has(stack))stacks.set(stack,{row,count:0});
      const group=stacks.get(stack);
      if(selected===row)group.row=row;
      group.count++;
    }
    return [...stacks.values(),...active];
  }
  function renderIncubator(){
    if(kind!=='incubator')return;
    clearInterval(countdownTimer);countdownTimer=null;
    panel.replaceChildren();closeControl();panel.append(make('h2','incubator-title','孵化箱'));
    const eggs=spiritState?.eggs||[],rules=spiritCatalog?.rules;
    const occupied=eggs.filter(row=>!waitingEgg(row)).length,nests=knownNumber(rules?.incubatorSlots);
    const full=nests===null||occupied>=nests;
    if(!eggs.some(row=>row.eggId===selectedEgg))selectedEgg=eggs.find(row=>!waitingEgg(row))?.eggId||'';
    const selected=eggs.find(row=>row.eggId===selectedEgg),ready=readyEgg(selected);
    panel.dataset.readyKey=selected?selected.eggId+'/'+String(ready):'';
    panel.dataset.manual=String(!!selected?.manual||!selected&&!hatchReceipt);
    if(hatchReceipt){
      panel.append(picture(hatchReceipt.id,hatchReceipt.name||'孵化完成的精灵','incubator-ready-picture'),make('div','incubator-name',hatchReceipt.name||sourceRow(hatchReceipt.id)?.name),make('p','incubator-complete','孵化完成！'));
      toolControl('取回','incubator-hatch',()=>locateStored(hatchReceipt));
    }else if(selected){
      const name=sourceRow(selected.id)?.name||ROSTER.find(row=>row.id===selected.id)?.name;
      panel.append(ready?bagPicture({id:selected.id,name},'incubator-ready-picture'):eggImage(selected.id,'incubator-preview'),make('div','incubator-name',ready?name:eggName(selected.id)));
      if(waitingEgg(selected)){
        toolControl('孵化','incubator-hatch',()=>startEgg(selected),full);
        if(nests!==null&&full)panel.append(make('div','incubator-complete incubator-full','槽位已满，请先取回精灵'));
        else if(selected.mirror)panel.append(make('div','incubator-complete incubator-mirror','镜像蛋 · 孵化 '+selected.hatchMs/60000+' 分钟'));
      }
      else{
        if(ready)panel.append(make('div','incubator-complete','孵化完毕'));
        else{
          const remaining=make('span','incubator-remaining');remaining.dataset.readyAt=String(selected.readyAt);
          panel.append(make('div','incubator-remaining-label','孵化剩余时间：'),remaining);
        }
        if(ready||!selected.manual){
          const hatch=toolControl('取回','incubator-hatch',()=>retrieveEgg(selected),!ready);
          hatch.dataset.unlockAt=String(selected.readyAt);
        }
        const price=knownNumber(spiritCatalog?.rules?.instantHatchPrice);
        if(!ready)toolControl('瞬间孵化 '+(price??'—')+'币','incubator-instant',()=>{
          if(!selected.manual)return retrieveEgg(selected,true);
          askSpirit('花费 '+price+' 盒币瞬间孵化并取回？',[['确定',()=>retrieveEgg(selected,true)],['再想想']]);
        },price===null);
      }
    }else toolControl('孵化','incubator-hatch',()=>{},true);
    // The active egg is on the left, not a duplicate in the tray. Return it
    // to the tray when selecting another egg so parallel timers stay reachable.
    const tray=eggTray(eggs,hatchReceipt?null:selected),size=9,pages=Math.max(1,Math.ceil(tray.length/size));
    eggPage=Math.max(1,Math.min(eggPage,pages));
    const grid=make('div','incubator-grid');
    for(let index=0;index<size;index++){
      const entry=tray[(eggPage-1)*size+index],row=entry?.row;
      const label=row?'选择'+(row.mirror?'镜像蛋 · ':'')+eggName(row.id)+(entry.count?'':'（孵化槽'+entry.nest+'）'):'空孵化槽'+(index+1);
      const slot=button('incubator-slot',label,()=>{
        if(row&&!busy){hatchReceipt=null;selectedEgg=row.eggId;renderIncubator();}
      });
      slot.disabled=busy||!row;slot.setAttribute('aria-pressed',String(row?.eggId===selectedEgg));
      if(row){
        slot.append(eggImage(row.id,'incubator-slot-egg'));
        if(row.mirror)slot.append(make('span','incubator-classic','镜像蛋'));
        else if(row.id==='sprout')slot.append(make('span','incubator-classic','密使蛋'));
        else if(classic(row.id))slot.append(make('span','incubator-classic',row.id==='bookworm'?'商城蛋':row.id==='moneyCat'?'梦想蛋':row.id==='iceBeard'?'冠军蛋':row.id==='fireflyTorch'?'达人蛋':row.id==='frostDrop'?'暑期蛋':'老精灵'));
        if(entry.count){
          slot.append(make('span','incubator-stack',String(entry.count)));
          slot.setAttribute('aria-description','待孵化 '+entry.count+' 颗，每次孵化一颗');
        }else{
          const time=make('span','incubator-tray-time');time.dataset.readyAt=String(row.readyAt);slot.append(time);
        }
      }
      grid.append(slot);
    }
    const prev=button('incubator-arrow incubator-prev','上一页精灵蛋',()=>{eggPage--;renderIncubator();});
    const next=button('incubator-arrow incubator-next','下一页精灵蛋',()=>{eggPage++;renderIncubator();});
    prev.disabled=busy||eggPage<=1;next.disabled=busy||eggPage>=pages;
    panel.append(grid,prev,next,make('div','incubator-page',eggPage+'/'+pages),statusText());crystalLink();
    const capacity=knownNumber(rules?.maxOwned),used=(profile.inventory?.spirits?.length||0)+eggs.length+Number(spiritState?.fight?.mode==='boss'&&spiritState.fight.status==='active');
    const price=knownNumber(rules?.eggPrice),choices=make('div','incubator-buy');
    const reason=capacity!==null&&used>=capacity?'仓库已满':price!==null&&!spiritCanPay(price)?'盒币不足':'';
    panel.append(make('div','incubator-capacity','孵化槽 '+occupied+'/'+(nests??'—')));
    for(const row of STARTERS){
      const el=button('incubator-buy-egg',row.name+'的蛋',()=>{
        askSpirit('花费 '+price+' 盒币购买一颗\n'+eggName(row.id)+'？',[['确定',()=>act({action:'buyEgg',id:row.id,incubation:'manual'})],['再想想']]);
      });
      el.disabled=busy||price===null||capacity===null||!!reason;el.title=reason||'购买一颗'+eggName(row.id);el.append(eggImage(row.id,'incubator-buy-picture'),make('span','',row.name));choices.append(el);
    }
    panel.append(choices,make('div','incubator-price',(reason?reason+' · ':'精灵蛋 ')+(price??'—')+' 盒币'));
    showPodium();
    if(inNursery())toolControl('10 级成长礼','level-egg-link',openLevelGift);
    toolControl('精灵背包','incubator-bag',()=>{spiritTab='bag';openStorage();});
    if(!decision&&eggs.some(row=>!waitingEgg(row)&&!readyEgg(row)))countdown();
    else updateCountdowns();
    renderDecision();
  }
  function openAlbum(id){
    albumId=IDS.has(id)?id:'';albumStage=0;mount('album','精灵图鉴');renderAlbum();reloadSpirits();
  }
  function locateAlbumPet(row,released){
    if(!row||busy)return;
    const id=instance(row);
    if(!released){
      const current=ownedSpirits().find(item=>instance(item)===id);
      if(!current)return;
      if(current.location==='bag'){
        selectedSpirit=id;spiritTab='bag';detailTab='information';openStorage();reloadSpirits();
      }else openSpirits(id);
      return;
    }
    const index=spiritState?.released?.findIndex(item=>instance(item)===id)??-1;
    if(index<0)return;
    selectedSpirit=id;spiritPage=Math.floor(index/9)+1;spiritTab='release';openStorage();reloadSpirits();
  }
  function renderAlbum(){
    if(kind!=='album')return;
    panel.replaceChildren();closeControl();
    const owned=ownedSpirits(),released=spiritState?.released||[],all=[...owned,...released];
    const seen=new Set([...(spiritState?.discovered||[]),...all.map(item=>item.id)].filter(id=>IDS.has(id)));
    const evolved=new Set(all.filter(item=>IDS.has(item.id)&&item.evolution===1).map(item=>item.id));
    if(!seen.has(albumId)){albumId=ROSTER.find(row=>seen.has(row.id))?.id||'';albumStage=0;}
    const hasClassic=!!spiritState?.boss||!!spiritCatalog?.species?.some(row=>classic(row.id))||[...seen].some(id=>classic(id)||id==='sprout');
    const entries=hasClassic?ROSTER:STARTERS;
    if(!evolved.has(albumId))albumStage=0;
    panel.append(make('h2','guide-title','精灵图鉴'),make('div','album-progress','已发现 '+seen.size+' / '+entries.length),
      make('div','album-evolved','已进化 '+evolved.size+' / '+entries.filter(p=>!classic(p.id)).length));
    const book=make('div','album-book'),pages=make('div','album-pages');
    if(hasClassic)pages.classList.add('album-expanded');
    for(const row of entries){
      const found=seen.has(row.id),name=sourceRow(row.id)?.name||row.name;
      const rare=row.id==='moneyCat',winner=row.id==='iceBeard',summer=summerSpirit(row.id);
      const slot=button('album-slot',found?name:(row.id==='sprout'?'密使 · ':row.id==='bookworm'?'商城 · ':summer?'暑期 · ':winner?'冠军礼包 · ':rare?'梦想礼包 · ':classic(row.id)?'老精灵蛋 · ':'')+row.element+'系 · 尚未发现',()=>{albumId=row.id;albumStage=0;renderAlbum();});
      slot.disabled=!found;slot.setAttribute('aria-pressed',String(row.id===albumId));
      slot.append(found?picture(row.id,name,'album-art'):make('span','album-secret','？'),make('strong','',found?name:(row.id==='sprout'?'密使 · ':row.id==='bookworm'?'商城 · ':summer?'暑期 · ':winner?'冠军 · ':rare?'梦想 · ':classic(row.id)?'老精灵 · ':'')+row.element+'系'));
      if(evolved.has(row.id))slot.append(make('span','album-ribbon','进化'));
      pages.append(slot);
    }
    const page=make('div','album-detail'),row=ROSTER.find(item=>item.id===albumId);
    if(row){
      const known=evolved.has(albumId),stage={id:row.id,evolution:albumStage?1:0,appearance:albumStage===2?2:1},info=formRow(stage);
      const name=info?.name||row.name,forms=make('div','album-forms');
      for(const i of (classic(row.id)?[0]:[0,1,2])){
        const kind=row.id==='bookworm'?'商城精灵 · 初始形态':row.id==='fireflyTorch'?'暑期精灵 · 初始形态':row.id==='frostDrop'?'暑期精灵 · 无进化':classic(row.id)?'老精灵 · 无进化':i===2?'第二形象':i?'进化形态':'初始形态',locked=i&&!known;
        const selector=button('album-form',kind,()=>{albumStage=i;renderAlbum();});
        selector.disabled=!!locked;selector.setAttribute('aria-pressed',String(i===albumStage));
        selector.textContent=locked?(i===2?'未点亮':'进化后点亮'):kind;
        forms.append(selector);
      }
      const portrait=battlePortrait({...stage,name},'album-portrait');
      const header=make('div','album-heading'),caption=make('div','album-caption');
      caption.append(make('h3','',name),make('strong','',row.element+'系 · '+(albumStage?formTitles[row.id][albumStage-1]:'初始形态')));
      header.append(portrait,caption);
      page.append(forms,header,make('p','album-traits',row.traits));
      if(info?.description)page.append(make('p','',info.description));
      if(info?.hobby)page.append(make('p','','爱好：'+info.hobby));
      if(info?.skills?.length)page.append(make('p','','基础技能：'+info.skills.map(item=>item.name).join('、')));
      const match=item=>item.id===albumId&&(item.evolution===1?1:0)===stage.evolution;
      const wearing=item=>match(item)&&(!stage.evolution||(item.appearance===2?2:1)===stage.appearance);
      const pet=owned.find(wearing)||owned.find(match)||released.find(wearing)||released.find(match);
      if(pet){
        const stored=released.includes(pet),place=stored?'放生箱':pet.location==='bag'?'背包':'仓库';
        const locate=button('album-locate','在'+place+'查看'+name,()=>locateAlbumPet(pet,stored));
        locate.textContent='前往'+place+(wearing(pet)||stored?'查看':'换装')+' · LV'+levelText(pet)+'  ›';locate.disabled=busy;
        page.append(locate);
      }else page.append(make('span','album-memo',known?'已收录 · 可查看进化形态':'已收录 · 暂未饲养'));
    }else page.append(make('h3','','还没有发现精灵'),make('p','','去孵化箱取回精灵，就能点亮图鉴。'));
    book.append(pages,page);panel.append(book,statusText());
    toolControl('孵化箱','album-incubator',()=>openIncubator());
    toolControl('精灵仓库','album-storage',()=>{spiritTab='storage';spiritPage=1;openStorage();reloadSpirits();});
  }
  function openGrowth(id){if(id)selectedSpirit=id;mount('growth','培养精灵');renderGrowth();reloadSpirits();}
  function openTrial(){
    if(busy||!root.BoxAPI?.request)return false;const context=trialScope();if(!trialHere(context))return false;profile=root.BoxAPI.getProfile();trialContext=context;trialSelected='';trialPage=1;trialReady=false;trialLoading=true;trialProfileRevision=profile.revision;spiritState=null;mount('trial','精灵试炼');layer.classList.add('companion-storage');renderTrial();return reloadTrial();
  }
  // The warehouse, regular trials and tower share the same authoritative
  // instance list. A tower visit does not select, move or heal a pet.
  function openTower(keep=''){
    const context=trialScope();
    if(busy||!root.BoxAPI?.request||context.scene!=='spiritRoom'||!trialHere(context))return false;
    profile=root.BoxAPI.getProfile();trialContext={...context,tower:true};
    const index=ownedSpirits().findIndex(row=>row.instanceId===keep);
    trialSelected=index<0?'':keep;trialPage=index<0?1:Math.floor(index/9)+1;
    trialReady=false;trialLoading=true;trialProfileRevision=profile.revision;spiritState=null;
    mount('trial','精灵试炼之塔');layer.classList.add('companion-tower');renderTrial();return reloadTrial();
  }
  function isField(context){
    const map=root.BoxScenes?.scenes?.[context?.scene];
    return !!map?.mirrorFrom&&/^1000\d\d$/.test(context?.point)&&
      map.ops?.some(op=>op.glint&&op.id==='glint'+context.point);
  }
  function openMirror(point,showBook,keep='',huntKey=''){
    const context={...trialScope(),point,showBook,huntKey};
    if(busy||!root.BoxAPI?.request||!isField(context)||!trialHere(context))return false;
    profile=root.BoxAPI.getProfile();trialContext=context;
    const index=ownedSpirits().findIndex(row=>row.instanceId===keep);
    trialSelected=index<0?'':keep;trialPage=index<0?1:Math.floor(index/9)+1;
    trialReady=false;trialLoading=true;trialProfileRevision=profile.revision;spiritState=null;
    mount('trial','镜像精灵');layer.classList.add('companion-tower','companion-field');
    renderTrial();return reloadTrial();
  }
  function mirrorEgg(gate){return gate?.drop?.kind==='egg'?gate.drop:gate?.hunt?.drop;}
  function mirrorEggFits(result,body){
    const drop=result?.drop,stored=mirrorEgg(result?.spirits?.mirror?.entries?.find(e=>e.key===body.point));
    if(result?.point!==body.point||typeof result?.replayed!=='boolean'||drop?.kind!=='egg'||
       !drop.eggId||drop.pending||stored?.eggId!==drop.eggId||stored.id!==drop.id||
       mirrorEgg(spiritState?.mirror?.entries?.find(e=>e.key===body.point))?.id!==drop.id)return false;
    return result.replayed||result.spirits.eggs?.some(e=>e.eggId===drop.eggId&&e.mirror&&e.id===drop.id&&waitingEgg(e));
  }
  function mirrorLootText(drop){
    if(drop===undefined)return '旧战报 · 未记录额外奖励';
    if(!drop)return '本场没有额外掉落';
    return drop.pending?drop.name+' · 留在光点':drop.name+' ×1';
  }
  function mirrorLoot(field,context,ready){
    const list=make('div','field-loot'),{eggBase,medicine,minutes}=field.chances;
    const hunts=context.huntLog;
    const caption=make('p','field-chance',hunts?'再战寻蛋 · 每个光点最多一枚蛋，满仓时留在原地。':'首胜另有机会获得对手的蛋或药品。蛋需手动孵化 '+minutes+' 分钟。');
    caption.append(make('small','','本地概率　精灵蛋 ('+eggBase+' + 对手等级)%　·　'+
      (hunts?'寻蛋只掉蛋，不计经验和丝带':'药品 '+medicine+'%　·　其余无掉落')));
    panel.append(caption);
    for(const gate of field.entries){
      const {key,number,name}=gate,drop=hunts?mirrorEgg(gate):gate.drop;
      const card=make('div','field-prize');
      card.dataset.found=String(!!drop);
      const info=make('div','');
      info.append(make('strong','',number+' 号 · '+name),
        make('span','',hunts?(drop?mirrorLootText(drop):gate.won?'寻蛋胜利 '+(gate.hunt?.wins||0)+' 次':'请先战胜对手'):
          gate.won?mirrorLootText(drop):gate.eligible?'可能得同种蛋或'+gate.medicine:'本场沿用旧规则'));
      card.append(picture(gate.id,'',''),info);
      const option=(title,callback)=>{
        const el=button('field-collect',number+' 号'+title,()=>{
          if(ready()&&context.loot&&field===spiritState?.mirror)callback();
        });
        el.textContent=title;el.disabled=!ready();card.append(el);
      };
      if(drop?.pending)option('收下蛋',()=>act({action:'collectMirrorEgg',point:key}));
      else if(drop?.kind==='egg'){
        const egg=spiritState.eggs.find(e=>e.eggId===drop.eggId&&e.id===drop.id);
        if(egg)option(waitingEgg(egg)?'去孵化':'查看蛋',()=>openIncubator(true,{eggId:egg.eggId}));
        else card.append(make('b','','已取回'));
      }else if(drop?.kind==='medicine'){
        const n=spiritState.medicines.find(m=>m.id===drop.id)?.count||0;
        if(n)option('库存 '+n,()=>{
          if(ownedSpirits().some(row=>row.location==='bag'))return openMedicines(drop.id);
          close();root.BoxGame?.handbookAction?.('inventory');
          Promise.resolve().then(()=>root.BoxInventory?.locateMedicine?.(drop.id));
        });
        else card.append(make('b','','已用完'));
      }else{
        const seek=hunts&&gate.canHunt&&spiritState.fight?.status!=='active';
        option(seek?'去寻蛋':'看光点',()=>{
          context.point=key;context.huntKey=seek?key:'';context.loot=false;renderMirror();
        });
      }
      list.append(card);
    }
    toolControl(hunts?'首胜收获':'寻蛋记录','spire-reload field-log',()=>{
      if(ready()){context.huntLog=!hunts;errorText='';renderMirror();}
    },!ready());
    panel.append(list,make('p','spire-rule field-help',hunts?'首胜没拿到蛋，可以换精灵再战。胜利有机会获得对手的蛋。':
      '满仓时蛋留在原地。没拿到蛋，可去「寻蛋记录」再战。'),statusText());
  }
  function renderMirror(){
    const context=trialContext,token=revision,id=++trialRender;
    const live=()=>context===trialContext&&trialHere(context)&&token===revision&&
      kind==='trial'&&!busy&&id===trialRender;
    const ready=()=>live()&&trialReady&&!trialLoading;
    const field=spiritState?.mirror,gate=field?.entries?.find(e=>e.key===context.point);
    const active=spiritState?.fight?.status==='active'?spiritState.fight:null;
    panel.replaceChildren();closeControl();
    const heading=make('h2','spire-title',field?.name||'镜像精灵');
    panel.append(heading);
    toolControl('刷新进度','spire-reload',()=>{if(live())reloadTrial();},trialLoading);
    toolControl('精灵回声簿','field-echo',()=>{
      if(!live()||typeof context.showBook!=='function')return;
      close();context.showBook(context.point);
    },typeof context.showBook!=='function');
    if(!gate||field.scene!==context.scene){
      panel.append(make('p','spire-notice',trialLoading?'正在寻找邪恶精灵…':'请等待场景连好，再刷新进度。'),statusText());return;
    }
    const current=active?.mirror?.key===gate.key&&!gate.won;
    const doubled=gate.xpRate===2;
    if(!context.loot){
      const caption=current?'本场首胜按开战时'+(doubled?'双倍':'原值')+'结算':
        field.double&&juneBattle()?(gate.won?'首胜已记录 · 复战无经验':'本机 6.21–27 全天 · 首胜双倍'):battleHoursText()+(field.double?' · 首胜双倍进行中':' · 首胜双倍经验');
      if(spiritState.event?.june)heading.title='本机每年北京时间 6 月 21–27 日全天，首胜按开战时段结算，最高双倍。寻蛋和复战不加经验。';
      heading.classList.add('field-hours');heading.dataset.bonus=String(current?doubled:field.double&&!(gate.won&&juneBattle()));
      heading.append(make('small','',caption));
    }
    if(trialReady&&!trialLoading)countdown();
    const pending=field.entries.filter(e=>mirrorEgg(e)?.pending).length;
    toolControl(context.loot?'返回光点':pending?'待领蛋 '+pending:'本图收获','spire-reload field-switch',()=>{
      if(ready()){
        context.loot=!context.loot;
        context.huntLog=!!gate.hunt?.drop||field.entries.some(e=>e.hunt?.drop?.pending);
        errorText='';renderMirror();
      }
    },!ready());
    if(context.loot)return mirrorLoot(field,context,ready);
    const seek=gate.canHunt&&(active?active.mirror?.hunt&&active.mirror?.key===gate.key:context.huntKey===gate.key);
    const left=make('div','spire-chart');
    left.append(make('b','', '本图 '+field.entries.filter(e=>e.won).length+'/'+field.entries.length+'  ·  全部 '+field.won+'/'+field.total));
    for(const e of field.entries){
      const el=button('spire-step field-point','光点 '+e.number+' '+e.name+(e.won?' 已战胜':''),()=>{
        if(!ready()||!isField({...context,point:e.key}))return;
        context.point=e.key;context.huntKey='';renderMirror();
      });
      el.dataset.stage=gate===e?'current':e.won?'passed':'future';
      el.setAttribute('aria-pressed',String(e===gate));el.disabled=!ready();
      el.append(make('strong','',e.number+' 号'),picture(e.id,e.name,''),
        make('span','',e.name),make('small','',e.rematch?'再战':e.won?(mirrorEgg(e)?'获蛋':'已胜'):'+'+e.xp));
      left.append(el);
    }
    left.append(make('p','field-tally','本图经验　已得 '+field.earnedXp+'　剩 '+field.remainingXp),
      make('p','field-total',field.entries.every(e=>e.won)?'本图已领精灵活力瓶':'全部击败可得精灵活力瓶'));
    const middle=make('div','spire-target');
    const element=type=>STARTERS.find(row=>row.egg===type)?.element||'';
    middle.append(make('h3','',gate.number+' 号 · '+gate.name),picture(gate.id,gate.name,'spire-foe'),
      make('p','',element(gate.element)+'系邪恶精灵 · '+element(gate.weak)+'系克制'),
      make('p',!seek&&doubled&&!gate.rematch?'mirror-double':'',seek?'寻蛋战 · 已胜 '+(gate.hunt?.wins||0)+' 次':gate.rematch?'争霸赛复战 · 只计丝带':gate.won?'已经守住 · 首胜 +'+gate.earnedXp+' 经验'+(gate.xpEvent==='june'?'（六月双倍）':doubled?'（双倍）':''):'首胜 +'+gate.xp+' 经验'+(doubled?'（双倍）':'（本地）')));
    panel.append(left);
    const toggle=gate.canHunt&&!active;
    const find=toggle?button('field-find field-seek',seek?'返回普通光点':'再战寻蛋',()=>{
      if(!ready())return;
      context.huntKey=seek?'':gate.key;errorText='';renderMirror();
    }):make('p','field-find');
    if(toggle)find.disabled=!ready();
    middle.append(find);
    const {rows,selected,locked}=challengeTeam(middle,ready,'镜像');
    const offer=active?.mirror?.key===gate.key?active.mirror.bonus:null;
    const chance=offer?.eggChance??(selected?field.chances.eggBase+selected.level:null);
    const odds=chance?'本地蛋率 '+chance+'%':'请选择精灵';
    find.textContent=seek?odds+(toggle?'　‹ 返回光点':' · 续战'):
      toggle?(gate.hunt?'寻蛋已胜 '+gate.hunt.wins+' 次':gate.drop?.name||'尚未得到蛋')+'　再战寻蛋 ›':
      gate.won?mirrorLootText(mirrorEgg(gate)||gate.drop):!gate.eligible?'本场沿用旧规则':
      chance?'本地 · 同种蛋 '+chance+'%　'+gate.medicine+' '+field.chances.medicine+'%':'有机会得到同种蛋或'+gate.medicine;
    if(active)toolControl('继续已有战斗','spire-go',()=>{if(ready())openBattle();},!ready());
    else if((gate.won&&!gate.rematch&&!seek)||!rows.length){
      const other=field.entries.find(e=>!e.won||e.rematch);
      if(gate.won&&other)toolControl('下一处光点','spire-go',()=>{if(ready()){context.point=other.key;renderMirror();}},!ready());
      else toolControl(rows.length?'返回场景':'精灵指南','spire-go',()=>{if(ready()){close();if(!rows.length)openGuide();}},!ready());
    }else{
      const can=()=>ready()&&!!selected&&!locked&&selected.hp>0&&trialSelected===selected.instanceId;
      if(field.partyVersion===1&&gate.eligible&&!gate.won&&!seek&&!gate.rematch){
        const n=readyTeam(selected?.instanceId).length;
        const ok=()=>can()&&n>=2&&n<=5&&!profile.visitOwner&&!profile.visitTeamId;
        const link=toolControl('轮换挑战','field-party',()=>{if(ok())chooseTrial(selected,gate);},!ok());
        link.textContent='轮换挑战 · '+(n>=2?'背包 '+n+' 只':!n?'请选背包首发':'需两只可出战');
        link.title='本机首胜前可选。背包至少两只精灵有体力、未被占用。原挑战按钮仍是单只出战。';
      }
      toolControl(seek?'开始寻蛋战':gate.rematch?'复战赢丝带':'挑战邪恶精灵','spire-go',()=>{
        if(can())startBattle(selected.instanceId,'mirror',{point:gate.key,...(seek&&{hunt:true})});
      },!can());
      challengeRest(selected,locked,ready,context,token);
    }
    panel.append(make('p','spire-rule',seek?'胜利只尝试获得同种蛋。每点最多一枚，不计经验、药品和奥运丝带。':field.sportsWeek!=null?'争霸赛 · 胜利得敌方等级 + 5 条活力丝带，每个光点每周限计一次。':'星章表示已战胜，绿灯表示已点亮回声。两种进度分开保存。'),statusText());
    renderDecision();
  }
  function openFriendPractice(owner,rival){
    const context={...trialScope(),friend:{owner,rival},epoch:root.BoxOnline?.sceneEpoch};
    if(busy||!rival?.challenge||!IDS.has(rival.id)||!trialHere(context)||!root.BoxAPI?.request)return false;
    profile=root.BoxAPI.getProfile();trialContext=context;trialSelected='';trialPage=1;
    trialReady=false;trialLoading=true;trialProfileRevision=profile.revision;spiritState=null;
    settings.stopMovement?.();mount('trial',rival.ordinary?'好友精灵PK':'友谊PK赛');layer.classList.add('companion-tower','companion-friendship');
    renderTrial();return reloadTrial();
  }
  function renderFriendPractice(){
    const context=trialContext,token=revision,id=++trialRender,{owner,rival:first}=context.friend;
    const approval=first.challenge.split(':')[0];
    const updated=spiritState?.practiceRivals?.find(r=>r.challenge?.split(':')[0]===approval&&r.id===first.id);
    const rival=updated||first,withdrawn=trialReady&&!updated,left=rival.remaining,ordinary=!!rival.ordinary;
    const ready=()=>context===trialContext&&trialHere(context)&&token===revision&&id===trialRender&&
      kind==='trial'&&!busy&&trialReady&&!trialLoading;
    panel.replaceChildren();closeControl();
    panel.append(make('h2','spire-title',ordinary?'好友精灵PK':'友谊PK赛'));
    toolControl('重新读取','spire-reload',()=>reloadTrial(),busy||trialLoading);
    const guide=make('div','spire-chart practice-guide');
    if(ordinary)guide.append(make('b','','好友陪练'),make('strong','','精灵经验 +50'),
      make('p','','胜利获得 · 本地数值'),
      make('p','','每只陪练每天接受两次挑战。开战占一次，与友谊赛共用。'),
      make('p','','只消耗自己的体力、魔法和道具。本场不计奥运分。'));
    else guide.append(make('b','','第三季 · 团结圈圈'),make('strong','','胜一场 +10'),
      make('p','','周四、周五开放'),
      make('p','','每只陪练每天接受两次挑战。只消耗自己的体力、魔法和道具。'),
      make('p','','本地规则 · 开战扣一次，胜利另得 50 经验。'));
    panel.append(guide);
    const middle=make('div','spire-target');
    middle.append(make('h3','','好友的陪练精灵'),battlePortrait(rival,'spire-foe'),
      make('p','',rival.name+' LV'+levelText(rival)),make('p','practice-remaining',trialLoading?'正在读取陪练次数…':withdrawn?'本次陪练已结束':left===0?'今日两次挑战已满':'今日可挑战 '+left+' / 2 次'));
    const {rows,selected,locked}=challengeTeam(middle,ready,ordinary?'好友陪练':'友谊赛',true);
    const active=spiritState?.fight?.status==='active';
    if(active)toolControl('继续已有战斗','spire-go',()=>{if(ready())openBattle();},!ready());
    else if(!rows.length||left===0||withdrawn)toolControl('返回小屋','spire-go',close,false);
    else{
      toolControl(ordinary?'开始挑战':'开始友谊赛','spire-go',()=>{
        if(!ready()||!selected||locked||!selected.hp)return;
        startBattle(selected.instanceId,'friendship',{owner,challenge:rival.challenge});
      },!ready()||!selected||locked||!selected.hp);
      challengeRest(selected,locked,ready,context,token);
    }
    const tip=trialLoading?'正在读取背包…':!rows.length?'请先到自己的精灵小屋，把精灵放进背包。':'房主关门、停止陪练或领取培养经验后，当前挑战结束。';
    panel.append(make('p','spire-rule',errorText?'':tip),statusText());renderDecision();
  }
  function challengeTeam(middle,ready,label,bagOnly=false){
    const rows=ownedSpirits().filter(row=>!bagOnly||row.location==='bag'),pages=Math.max(1,Math.ceil(rows.length/9));
    trialPage=Math.max(1,Math.min(trialPage,pages));
    const selected=rows.find(row=>row.instanceId===trialSelected);
    const locked=selected&&spiritLocked(selected);
    const team=make('section','spire-team'),grid=make('div','spire-grid');
    team.append(make('h3','',rows.length?'选择出战精灵':'请先在小屋孵化精灵'));
    for(const pet of rows.slice((trialPage-1)*9,trialPage*9)){
      const pick=button('spire-pet','选择'+label+'精灵 '+pet.name+' LV'+levelText(pet),()=>{
        if(!ready())return;
        trialSelected=pet.instanceId;errorText='';renderTrial();
      });
      pick.disabled=!ready();pick.setAttribute('aria-pressed',String(selected===pet));
      pick.append(battlePortrait(pet,'spire-pic'),make('small','','Lv'+levelText(pet)));markPreferred(pick,pet);
      grid.append(pick);
    }
    const footer=make('div','spire-pages');
    const pageBtn=(change,title,caption,disable)=>{
      const el=button('spire-page',title,()=>{if(ready()){trialPage+=change;renderTrial();}});
      el.disabled=disable||!ready();el.textContent=caption;return el;
    };
    footer.append(pageBtn(-1,'上一页'+label+'精灵','‹',trialPage<=1),make('strong','',trialPage+'/'+pages),
      pageBtn(1,'下一页'+label+'精灵','›',trialPage>=pages));
    team.append(grid,footer);panel.append(team,middle);
    middle.append(make('div','spire-mine',selected?selected.name+' LV'+levelText(selected)+'  ·  '+(locked?'占用中':'HP '+selected.hp+'  MP '+selected.mp):rows.length?'在右侧选一只精灵':'孵化后再来选择出战精灵'));
    return {rows,selected,locked};
  }
  function challengeRest(selected,locked,ready,context,token,buttonClass='spire-rest'){
    const cost=restOffer()?.price;
    if(!selected)return;
    const valid=()=>context===trialContext&&trialHere()&&trialSelected===selected.instanceId&&
      profile.revision===trialProfileRevision&&token===revision&&trialReady&&!trialLoading;
    toolControl(cost===0?'密使免费恢复':'恢复 · '+(cost??'—')+'币',buttonClass,()=>{
      if(ready()&&!locked)askRest(selected,valid);
    },!ready()||locked||!spiritCanRest(selected)||!spiritCanPay(cost));
  }
  // The second Wings event tells new players to take a free egg and hatch
  // it before entering the course. Keep this shortcut local to that visit.
  let courseVisit=null;
  function courseVisitHere(v){
    const p=root.BoxAPI?.getProfile?.();
    return !!v&&v===courseVisit&&v.scene==='spiritRoom'&&v.scene===p?.scene&&
      v.epoch===root.BoxOnline?.sceneEpoch&&inNursery()&&trialHere(v)&&
      (!p.visitOwner||String(p.visitOwner)===v.account);
  }
  function visitStarter(context){
    if(context.scene==='spiritRoom'&&inNursery()&&trialHere(context)){
      const egg=spiritState.eggs?.find(it=>it.starter&&it.manual);
      if(egg||spiritState.canChooseStarter&&!spiritState.eggs?.length&&!spiritState.released?.length)
        courseVisit={...trialScope(),epoch:root.BoxOnline?.sceneEpoch,eggId:egg?.eggId};
    }
    openSpirits();
  }
  function courseEgg(v=courseVisit){
    if(!courseVisitHere(v)||!v.eggId)return;
    return spiritState?.eggs?.find(it=>it.eggId===v.eggId&&it.starter&&it.manual);
  }
  function showCourseEgg(){
    const visit=courseVisit,egg=courseEgg(visit);
    if(!egg)return;
    const toTray=toolControl('去孵化初始蛋','course-hatch-go',()=>{
      if(kind==='welcome'&&courseEgg(visit)?.eggId===egg.eggId)openIncubator(true,{eggId:egg.eggId});
    });
    toTray.focus?.();
    return toTray;
  }
  function courseHatched(egg,row,discovered){
    const visit=courseVisit,id=row.instanceId;
    if(!courseVisitHere(visit)||!egg.starter||!egg.manual||typeof id!=='string'||!id||egg.eggId!==visit.eggId||
      egg.id!==row.id||spiritState.eggs?.some(it=>it.eggId===egg.eggId))return false;
    const choices=[['知道了']];
    if(discovered)choices.push(['去图鉴',()=>openAlbum(row.id)]);
    choices.push(['带它回试炼场',()=>{
      const p=root.BoxAPI?.getProfile?.();
      if(!courseVisitHere(visit)||kind!=='incubator'||busy||!p?.inventory?.spirits?.some(it=>
        it.id===row.id&&it.instanceId===id))return;
      openCourse(id);
    }]);
    askSpirit(discovered?'取回成功，图鉴点亮了新精灵！\n带它回试炼场看看吗？':'取回成功！\n带它回试炼场看看吗？',
      choices,row.id,{coursePet:true});
    return true;
  }
  function openCourse(keep=''){
    const context=trialScope();
    if(busy||!root.BoxAPI?.request||!['spiritRoom','spriteTrial'].includes(context.scene)||!trialHere(context))return false;
    profile=root.BoxAPI.getProfile();trialContext={...context,course:true};
    const index=ownedSpirits().findIndex(row=>row.instanceId===keep);
    trialSelected=index<0?'':keep;trialPage=index<0?1:Math.floor(index/9)+1;
    trialReady=false;trialLoading=true;trialProfileRevision=profile.revision;spiritState=null;
    mount('trial','精灵试炼场闯关');layer.classList.add('companion-tower','companion-course');
    renderTrial();return reloadTrial();
  }
  const courseWalletOwner={};
  function courseFunds(context){
    const w=root.BoxCrystals?.state;
    if(!w?.canTrade||w.scope?.account!==context.account||String(w.scope?.server)!==context.server||
       w.scope?.scene!==context.scene)return null;
    return w.boxCrystals;
  }
  function paymentFits(result,body){
    const r=result?.purchase,w=result?.boxCrystals,book=result?.spirits?.course;
    if(!r||!w||!book||!r.id||r.requestId!==body.requestId||typeof result.replayed!=='boolean'||
       r.day!==body.day||r.stage!==body.stage||r.entries!==body.entries||r.kind!=='shopPurchase'||
       r.itemId!=='spirit-course:'+body.day+':'+body.entries||r.currency!=='crystals'||r.crystalsSpent!==79||
       r.walletRevision!==body.walletRevision+1||r.balanceBefore-79!==r.balanceAfter||
       !Number.isSafeInteger(r.balanceAfter)||r.balanceAfter<0)return false;
    if(result.replayed)return w.revision>=r.walletRevision;
    const before=root.BoxCrystals?.snapshot;
    return before?.balance===r.balanceBefore&&before.revision===body.walletRevision&&
      w.balance===r.balanceAfter&&w.revision===r.walletRevision&&book.chanceId===r.id&&!book.offer;
  }
  function askCourseEntry(context,book,token){
    const wallet=root.BoxCrystals,before=courseFunds(context);
    if(!before||before.balance<79||book.offer?.price!==79||book.offer.currency!=='crystals')return;
    const {day,entries,cleared,resetAt}=book;
    askSpirit('花 79 盒晶增加 1 次闯关机会？\n余额 '+before.balance+' → '+(before.balance-79)+' 盒晶\n不会自动开战，没用可留到明天。',[
      ['再想想'],['确认加次',async()=>{
        if(token!==revision||context!==trialContext||!trialHere(context)||busy||!layer)return;
        const current=courseFunds(context);
        if(!trialReady||trialLoading||spiritState?.course!==book||Date.now()+clockOffset>=resetAt||
           before.balance!==current?.balance||before.revision!==current.revision)return reloadTrial();
        let requestId;
        try{requestId=wallet.uuid();}catch(error){fail(error);return;}
        const release=wallet.reserveOperation?.(requestId,wallet.capture());
        if(!release)return reloadTrial();
        try{
          const result=await act({action:'buyCourseEntry',day,stage:cleared+1,entries,requestId,
            confirmed:true,price:79,currency:'crystals',walletRevision:before.revision});
          if(!result&&token===revision&&context===trialContext&&trialHere(context))await reloadTrial();
        }finally{
          release();
          if(token===revision&&context===trialContext&&layer)refresh();
        }
      }]
    ]);
  }
  function courseOffer(book,context,token,ready){
    const funds=courseFunds(context);
    toolControl('加 1 次 · 79 盒晶','spire-go course-purchase',()=>{
      if(ready())askCourseEntry(context,book,token);
    },!ready()||!funds||funds.balance<79);
    toolControl('兑换盒晶','spire-rest course-exchange',()=>{
      if(!ready())return;
      root.BoxCrystals?.open?.({owner:courseWalletOwner,onClose:()=>{
        if(token===revision&&context===trialContext&&layer&&trialHere(context))reloadTrial();
      }});
    },!ready()||!root.BoxCrystals?.open);
  }
  // Open only from the daily course. Keep the gift choice out of battle,
  // starter grants, the third/fifth stage chests and their turn counters.
  function courseGifts(chart,book,context,ready){
    if(!root.BoxSceneLoading?.prepareCourseGifts)return;
    const pending=knownNumber(book.pendingGifts)||0;
    const waiting=book.chest?.stage===5&&book.giftWaiting===true;
    const link=button('course-gift-link','通关加赠',async()=>{
      if(!ready())return;
      link.disabled=true;
      const selected=trialSelected;
      try{await root.BoxSceneLoading.prepareCourseGifts();}
      catch(error){if(ready()){link.disabled=false;fail(error);}return;}
      if(!ready())return;
      const page=mount('courseGifts','试炼场 · 通关加赠'),token=revision;
      layer.classList.add('companion-tower','companion-course');
      const here=()=>page===panel&&token===revision&&trialHere(context);
      root.BoxCourseGifts.open({page,context,here,make,button,closeControl,eggImage,
        back:()=>{if(here())openCourse(selected);},
        adopt:result=>here()&&trialFits(result,context)&&adoptResult(result),
        incubate:eggId=>{
          const eggs=spiritState?.eggs||[],row=eggs.find(e=>e.eggId===eggId);
          if(!here()||row?.id!=='seedBaby'||!row.manual||row.starter!==false||row.mirror)return;
          openIncubator(false);selectedEgg=eggId;
          eggPage=Math.max(1,Math.floor(eggTray(eggs,row).findIndex(item=>item.row===row)/9)+1);
          renderIncubator();
        }
      });
    });
    link.disabled=!ready();link.dataset.pending=String(!!pending);
    const hint=waiting?'本机 · 开齐后可选蛋或 5 盒币':'本机 · 新过第 5 关另选一份';
    const count=pending?' · 待领 '+pending+' 份':'';
    link.setAttribute('aria-description',hint+count);
    link.append(make('strong','','通关加赠'+count),make('small','',hint));
    chart.classList.add('course-with-gifts');chart.append(link);
  }
  function renderCourse(){
    const context=trialContext,token=revision,id=++trialRender;
    const live=()=>context===trialContext&&trialHere(context)&&token===revision&&id===trialRender&&kind==='trial'&&!busy;
    const ready=()=>live()&&trialReady&&!trialLoading;
    panel.replaceChildren();closeControl();
    const heading=make('h2','spire-title','试炼场 · 每日闯关');panel.append(heading);
    toolControl('刷新进度','spire-reload',()=>{if(live())reloadTrial();},trialLoading);
    toolControl('普通试炼','spire-reload course-back',()=>{if(live())openTrial();},trialLoading);
    const book=spiritState?.course;
    if(!book||!Array.isArray(book.stages)||!book.stages.length||book.compass?.itemId!=='16011'){
      panel.append(make('p','spire-notice',trialLoading?'正在查看关卡…':'请回到自己的精灵小屋重新读取。'),statusText());return;
    }
    const {day,stages,cleared,limit,entries,compass,chest,resetAt,opened}=book,gate=stages[cleared];
    const active=spiritState.fight?.status==='active';
    const chart=make('div','spire-chart course-map');
    const free=Math.max(0,limit-entries),pass=book.chanceId;
    if(Number.isSafeInteger(book.wingWeek)&&resetAt>book.wingWeek+3*86400000&&resetAt<=book.wingWeek+5*86400000&&
       Date.now()+clockOffset<resetAt){
      const current=active?spiritState.fight.course:null;
      const stage=active?current?.wingWeek===book.wingWeek&&current.stage:!chest&&free&&gate?.stage;
      heading.classList.add('course-season');heading.textContent='勇闯试炼场';
      heading.append(make('small','',stage?'过关得勇气之翼 × '+stage*20:!free&&gate?'额外挑战不计勇气之翼':'第五季 · 勇气之翼'));
    }
    const left=free+(pass?1:0),pay=!active&&gate&&!left&&!chest&&book.offer?.price===79&&book.offer.currency==='crystals';
    chart.append(make('b','',pass?'免费 '+free+' 次 · 额外 1 次':'今日剩余 '+free+' / '+limit+' 次'));
    for(const row of stages){
      const line=make('div','spire-step'),passed=row.stage<=cleared;
      line.dataset.stage=passed?'passed':gate===row?'current':'future';
      if(gate===row)line.setAttribute('aria-current','step');
      line.append(make('strong','',row.stage+' 关'),picture(row.id,row.name,''),make('span','',row.name),
        make('small','',passed?'已胜':row.chest?'有宝箱':gate===row?'出战':'未到'));
      chart.append(line);
    }
    chart.append(make('strong','course-stock','指南针 × '+compass.count));
    courseGifts(chart,book,context,ready);
    panel.append(chart);
    if(context.scene==='spiritRoom'&&root.BoxGame?.openActivity)
      toolControl('去藏宝图','spire-reload course-trip',()=>{
        if(!ready())return;
        close();root.BoxGame.openActivity('spiritTreasure','精灵寻宝',{wetland:true});
      },!ready()||!!active);
    const middle=make('div','spire-target'),target=gate||stages.at(-1);
    if(chest){
      middle.append(make('h3','','第 '+chest.stage+' 关 · 通关宝箱'),
        make('p','',chest.limit===2?'密使双宝箱 · 还可开 '+chest.remaining+' 个':'挑一个宝箱，奖励直接入包。'));
      for(const choice of chest.choices){
        const btn=button('course-chest','领取'+choice.name,()=>{
          if(ready())act({action:'openCourseChest',fightId:chest.fightId,choice:choice.id});
        });
        btn.disabled=!ready();
        const icon=make('img','');icon.src='UI/scene-gifts/ordinary-gift-today-v2.png';icon.alt='';
        btn.append(icon,make('span','',choice.name+' ×1'));middle.append(btn);
      }
      if(chest.limit===2&&chest.remaining===1&&opened?.fightId===chest.fightId){
        const received=make('p','course-received'),bottle=make('img','');
        bottle.src='UI/spirit-learning/'+opened.id+'-v1.svg';bottle.alt='';
        received.append(bottle,make('span','',opened.name+' 已领取'));middle.append(received);
      }
    }else if(pay){
      const w=courseFunds(context);
      middle.append(make('h3','','今天的免费次数已用完'),picture(target.id,target.name,'spire-foe'),
        make('p','','第 '+gate.stage+' 关 · '+target.name),
        make('p','course-funds',w?'余额 '+w.balance+' 盒晶'+(w.balance<79?' · 还差 '+(79-w.balance):''):'刷新进度查看盒晶'));
    }else{
      const done=!gate||!left&&!active;
      middle.append(make('h3','',done?(gate?'今天次数用完啦':'五关全部通过！'):'第 '+gate.stage+' 关 · '+gate.name),
        picture(target.id,target.name,'spire-foe'));
      const element=type=>STARTERS.find(row=>row.egg===type)?.element||'';
      middle.append(make('p','',done?'明天从第一关继续挑战':element(gate.element)+'系对手 · '+element(gate.weak)+'系技能克制'),
        make('p','',done?'指南针可以留到以后使用':'胜利 +'+gate.xp+' 经验 · 指南针 ×1'));
    }
    const {selected,locked,rows}=challengeTeam(middle,ready,'闯关');
    if(active)toolControl('继续已有战斗','spire-go',()=>{if(ready())openBattle();},!ready());
    else if(!rows.length&&!chest){
      const label=spiritState.eggs?.length?'去孵化箱':spiritState.canChooseStarter&&!spiritState.released?.length?'免费领精灵蛋':'查看精灵仓库';
      toolControl(label,'spire-go',()=>{if(ready())visitStarter(context);},!ready());
    }else if(!chest){
      if(Date.now()+clockOffset>=resetAt)toolControl('新一天 · 刷新','spire-go',()=>{if(live())reloadTrial();},trialLoading);
      else if(pay)courseOffer(book,context,token,ready);
      else if(!gate||!left)toolControl('返回场景','spire-go',close,busy);
      else{
        const can=()=>ready()&&!!selected&&!locked&&selected.hp>0&&trialSelected===selected.instanceId;
        const paid=!free&&pass;
        toolControl((paid?'额外挑战第 ':'挑战第 ')+gate.stage+' 关',paid?'spire-go course-paid-start':'spire-go',()=>{
          if(!can())return;
          if(Date.now()+clockOffset>=resetAt)return reloadTrial();
          startBattle(selected.instanceId,'course',{day,stage:gate.stage,entries,...(paid&&{chanceId:pass})});
        },!can());
        challengeRest(selected,locked,ready,context,token);
      }
    }
    const hint=opened&&!chest?(opened.limit===2?'双宝箱已领完。':'上次开箱 · '+opened.name+' 已入包。'):
      (chest?chest.limit===2:book.trialUntil)?'第 3、5 关 · 密使双宝箱。':'第 3、5 关可选一个宝箱。';
    const rule=pay?'明天免费 5 次。也可以用 79 盒晶加 1 次，未用会保留。兑换与加次需分别确认。':
      pass?'已购机会 ×1 · 先用当天免费次数。额外挑战开战时用掉 1 次，离开或战败不退。':
      hint+' 开战用 1 次，离开或战败不退。北京时间零点重置，不占普通试炼次数。';
    panel.append(make('p','spire-rule',errorText?'':rule),statusText());
    if(trialReady&&!trialLoading)countdown();
    renderDecision();
  }
  function renderTower(){
    const context=trialContext,token=revision,id=++trialRender;
    const ready=()=>context===trialContext&&trialHere(context)&&token===revision&&id===trialRender&&
      kind==='trial'&&!busy&&trialReady&&!trialLoading;
    panel.replaceChildren();closeControl();
    const book=spiritState?.tower,active=spiritState?.fight?.status==='active'?spiritState.fight:null;
    panel.append(make('h2','spire-title','精灵试炼之塔'));
    toolControl('刷新进度','spire-reload',()=>reloadTrial(),trialLoading);
    if(!book||!Array.isArray(book.floors)||!book.floors.length){
      panel.append(make('p','spire-notice',trialLoading?'正在读取本周挑战…':'未读到挑战，请刷新进度。'),statusText());return;
    }
    const {floors,cleared,record,resetAt}=book,gate=floors[cleared];
    const stage=make('div','spire-chart');
    stage.append(make('b','', '本周 '+cleared+' / '+floors.length+' 层 · 最高 '+record+' 层'));
    for(const floor of floors.slice().reverse()){
      const line=make('div','spire-step'),passed=floor.floor<=cleared;
      line.dataset.stage=passed?'passed':gate===floor?'current':'future';
      if(gate===floor)line.setAttribute('aria-current','step');
      line.append(make('strong','',floor.floor+' 层'),picture(floor.id,floor.name,''),
        make('span','',floor.name),make('small','',passed?'已胜':gate===floor?'挑战':floor.bottle?'有药品':'未到'));
      stage.append(line);
    }
    panel.append(stage);
    const middle=make('div','spire-target'),enemy=gate||floors.at(-1);
    middle.append(make('h3','',gate?'第 '+gate.floor+' 层 · '+gate.name:'本周已登顶！'),
      picture(enemy.id,enemy.name,'spire-foe'));
    const element=type=>STARTERS.find(row=>row.egg===type)?.element||'';
    const notes=gate?[element(gate.element)+'系守卫 · '+element(gate.weak)+'系技能克制',
      '胜利 +'+gate.xp+' 经验'+(gate.bottle?' · 活力瓶 ×1':'')]:['七层全部通过','下周再来挑战吧！'];
    for(const line of notes)middle.append(make('p','',line));
    const {selected,locked}=challengeTeam(middle,ready,'闯塔');
    const expired=Date.now()+clockOffset>=resetAt;
    if(active)toolControl('继续已有战斗','spire-go',()=>{if(ready())openBattle();},!ready());
    else if(expired)toolControl('新一周 · 刷新','spire-go',()=>reloadTrial(),trialLoading);
    else if(!gate)toolControl('返回精灵小屋','spire-go',()=>close(),busy);
    else {
      const can=()=>ready()&&!!selected&&!locked&&selected.hp>0&&trialSelected===selected.instanceId;
      toolControl('挑战第 '+gate.floor+' 层','spire-go',()=>{
        if(!can())return;
        if(Date.now()+clockOffset>=resetAt)return reloadTrial();
        startBattle(selected.instanceId,'tower',{week:book.start,floor:gate.floor});
      },!can());
    }
    if(!active&&gate)challengeRest(selected,locked,ready,context,token);
    panel.append(make('p','spire-rule','每周一重置 · 本机每层胜利得 1 个锻炼道具 · 不占试炼次数，不享双倍经验'),statusText());
    renderDecision();
  }
  function bossReason(event){
    const t=Date.now()+clockOffset;
    if(t>=event.start+12*3600000)return '请刷新试炼';
    if(event.claimed)return '今日已得蛋';
    if(t<event.start||t>=event.end)return '12:00–15:00';
    if((profile.inventory?.spirits?.length||0)+(spiritState?.eggs?.length||0)>=spiritCatalog?.rules?.maxOwned)return '请空出仓位';
    return '';
  }
  function paintBoss(){
    const button=panel?.querySelector('.trial-boss'),event=spiritState?.boss;
    if(!button||!event)return;
    const reason=bossReason(event),small=button.querySelector('small');
    const text=reason||'挑战得老精灵蛋';
    if(small.textContent!==text)small.textContent=text;
    button.disabled=!!reason||button.dataset.canStart!=='true'||busy||!!decision;
  }
  function bossOffer(selected,canStart){
    const event=spiritState?.boss,foe=classic(event?.id);
    if(!foe||trialContext?.scene!=='spiritRoom')return;
    const challenge=button('trial-boss','挑战小屋首领 '+foe.name,()=>{
      if(!canStart()||bossReason(event))return;
      const strong=STARTERS.find(row=>row.egg===event.weak)?.element;
      askSpirit('首领 · '+foe.name+'（'+foe.element+'系）\\n'+strong+'系技能克制它。今日首胜得一颗\\n'+eggName(foe.id)+'，不消耗试炼次数。',[
        ['再想想'],['挑战',()=>{
          if(kind!=='trial'||!trialHere()||trialSelected!==selected.instanceId||event.day!==spiritState?.boss?.day||bossReason(event))return reloadTrial();
          startBattle(selected.instanceId,'boss');
        }]
      ],foe.id);
    });
    challenge.dataset.canStart=String(!!canStart());
    challenge.title='北京时间 12:00–15:00，选好精灵再挑战，首胜得老精灵蛋。';
    challenge.append(picture(foe.id,foe.name,'boss-icon'),make('b','',foe.name),make('small',''));
    panel.append(challenge);paintBoss();
  }
  function minoFightFits(fight,body,context){
    const gate=fight?.shrine?.mino;
    if(!body.mino)return !gate;
    const last=spiritState?.mino?.gates?.find(g=>g.scene===context.scene);
    return !!gate&&fight.shrine.scene===context.scene&&gate.index===last?.count&&
      fight.enemy?.id===last?.id&&last?.next?.ticket===body.mino&&
      gate.leader===last.next.leader&&(!last.next.level||fight.enemy.level===last.next.level)&&
      gate.id+'/'+context.scene+'/'+gate.index===body.mino;
  }
  function renderTrial(){
    if(kind!=='trial')return;
    if(trialContext?.friend)return renderFriendPractice();
    if(trialContext?.point)return renderMirror();
    if(trialContext?.course)return renderCourse();
    if(trialContext?.tower)return renderTower();
    const context=trialContext,view=revision,renderGuard=++trialRender;panel.replaceChildren();closeControl();panel.append(make('h2','growth-title','精灵试炼'));
    const active=spiritState?.fight?.status==='active'?spiritState.fight:null;
    const mino=spiritState?.mino,gate=mino?.state==='active'&&mino.gates.find(g=>g.scene===context.scene);
    const target=gate?.next?.ticket?gate.next:null;
    const rows=ownedSpirits().filter(row=>typeof row.instanceId==='string'&&row.instanceId),pages=Math.max(1,Math.ceil(rows.length/9));trialPage=Math.max(1,Math.min(trialPage,pages));if(!rows.some(row=>row.instanceId===trialSelected))trialSelected='';const selected=rows.find(row=>row.instanceId===trialSelected),usable=()=>context===trialContext&&view===revision&&renderGuard===trialRender&&kind==='trial'&&trialHere(context)&&!busy&&!trialLoading&&trialReady;
    panel.append(make('div','storage-count',target?'营救米诺 · '+target.title+(target.level?' · 20 级':'')+'（'+(gate.count+1)+'/'+(gate.total??3)+'）':'本人共有 '+rows.length+' 只精灵'));
    if(selected){panel.append(make('div','storage-name',selected.name),bagPicture(selected,'storage-picture'),rating(selected),details(selected));const start=button('storage-cultivate','开始精灵试炼',()=>{if(usable()&&trialSelected===selected.instanceId&&ownedSpirits().some(row=>row.instanceId===selected.instanceId)&&!spiritLocked(selected)&&spiritState?.fight?.status!=='active'&&knownNumber(selected.hp)>0)startBattle(selected.instanceId,'trial',target?{mino:target.ticket}:{});});actionContents(start,target?'出战':'试炼','UI/bb_button/spirit.png');start.disabled=!usable()||spiritLocked(selected)||spiritState?.fight?.status==='active'||!(knownNumber(selected.hp)>0);panel.append(start);}else panel.append(make('p','storage-empty-bag',active?'有未完成的战斗，请点击上方的继续按钮。':rows.length?'请选择一只本人精灵，再开始试炼。':'还没有精灵，请先在精灵小屋孵化。'));
    const grid=make('div','storage-grid');for(const row of rows.slice((trialPage-1)*9,trialPage*9)){const pick=button('storage-slot','选择试炼精灵 '+row.name+' LV'+levelText(row),()=>{if(usable()&&ownedSpirits().some(item=>item.instanceId===row.instanceId)){trialSelected=row.instanceId;errorText='';renderTrial();}});pick.disabled=!usable();pick.dataset.instance=row.instanceId;pick.setAttribute('aria-pressed',String(trialSelected===row.instanceId));pick.append(battlePortrait(row,'storage-slot-picture'));markPreferred(pick,row);grid.append(pick);}panel.append(grid);
    const previous=button('storage-previous','上一页试炼精灵',()=>{if(usable()){trialPage--;renderTrial();}}),next=button('storage-next','下一页试炼精灵',()=>{if(usable()){trialPage++;renderTrial();}});previous.disabled=!usable()||trialPage<=1;next.disabled=!usable()||trialPage>=pages;panel.append(previous,next,make('div','storage-page',trialPage+'/'+pages));
    const canStart=()=>usable()&&!!selected&&selected.instanceId===trialSelected&&knownNumber(selected.hp)>0&&!spiritLocked(selected)&&!active;
    if(mino?.gates?.some(g=>g.scene===context.scene)&&selected&&!active){
      challengeRest(selected,spiritLocked(selected),usable,context,view,'mino-rest');
    }
    if(trialReady&&!active)bossOffer(selected,canStart);
    if(['spiritRoom','spriteTrial'].includes(context.scene)&&!active&&trialReady){
      const candidates=rows.filter(r=>r.location==='bag'&&r.hp>0&&!spiritLocked(r));
      if(candidates.length>1){
        const starter=selected||candidates[0];
        const party=button('trial-party-link','轮换试炼',()=>{
          if(usable()&&readyTeam(starter.instanceId).length>1)chooseTrial(starter);
        });
        party.disabled=!usable()||!candidates.includes(starter);
        party.textContent=party.disabled?'请选背包精灵':'轮换试炼 · '+candidates.length+' 只';
        panel.append(party);
      }
    }
    if(spiritState?.course&&['spiritRoom','spriteTrial'].includes(context.scene))
      toolControl('闯关拿指南针','course-link',()=>{if(usable())openCourse(trialSelected);},!usable());
    const first=rows.find(row=>row.instanceId===spiritState?.preferred);
    let hint='背包点「首选」可优先出战。';
    if(active)hint='完成当前战斗后可再次试炼。';
    else if(first&&trialReady){
      if(spiritLocked(first)||!(first.hp>0))hint='首选暂不能出战，请改选其他精灵。';
      else hint=first.instanceId===trialSelected?'已选首选，点右侧头像可换将。':'★ 表示首选，可自由选择。';
    }
    if(mino?.state==='paused'&&!active)hint='营救中断。恢复后回山洞继续，此处可练习。';
    if(target&&!active)hint='营救战 · 推荐'+({numbMonkey:'火',dropBaby:'水',seedBaby:'木',thunderMice:'雷'})[gate.weak]+'系，败退或逃跑会中断本次营救。';
    panel.append(make('p','storage-info-note',hint));
    const reload=toolControl('重新读取试炼','spirit-incubator-link',()=>{
      if(context===trialContext&&view===revision&&trialHere(context)&&!busy&&!trialLoading)reloadTrial();
    },trialLoading);
    if(trialLoading)reload.textContent='正在读取…';
    if(active)toolControl(active.mode==='trial'?'继续已有试炼':'继续已有战斗','spirit-fight-link',()=>{
      if(usable())openBattle();
    },!trialReady||trialLoading);
    else toolControl('精灵背包','spirit-fight-link',()=>{if(usable()){spiritTab='bag';openStorage();}},!trialReady||trialLoading);
    panel.append(statusText());if(trialReady&&spiritState?.event){eventHours();countdown();}
    renderDecision();
  }
  function renderLevelProgress(row){
    const level=knownNumber(row.level),xp=knownNumber(row.xp),levels=spiritCatalog?.levelThresholds;
    if(!level||xp===null||!Array.isArray(levels)||levels.length!==spiritCatalog.rules?.maxLevel)return;
    const base=knownNumber(levels[level-1]),next=knownNumber(levels[level]);
    if(base===null||xp<base||next!==null&&next<=base)return;
    const bar=make('div','growth-level-meter'),fill=make('span','');
    const done=next===null,value=done?1:Math.min(1,(xp-base)/(next-base));
    const caption=done?'LV'+level+' · 已满级':'LV'+level+'   '+(xp-base)+' / '+(next-base)+'   →   LV'+(level+1);
    fill.style.width=(100*value)+'%';
    bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','本级经验');
    bar.setAttribute('aria-valuenow',String(Math.floor(value*100)));bar.setAttribute('aria-valuetext',caption);
    bar.append(fill,make('strong','',caption));panel.append(bar);
  }
  function activePractice(task,offer){
    const share=task?.practice;
    return offer&&share&&share.door===offer.door&&share.week===offer.week&&(share.allFriends||offer.contest)?share:null;
  }
  function practiceControl(row,task){
    const offer=spiritState?.practice;
    if(!task||!offer?.slots?.includes(row.instanceId)||!inNursery())return;
    if(!offer.enabled){
      toolControl('去拜访簿开门','growth-practice',()=>openVisits('friends'));return;
    }
    const previous=activePractice(task,offer)?.id||null;
    const command={action:'shareTraining',instanceId:row.instanceId,startedAt:task.startedAt,
      week:offer.week,door:offer.door,enabled:!previous,previous};
    toolControl(previous?'停止陪练':'开放陪练','growth-practice',()=>{
      if(busy||!inNursery()||kind!=='growth'||spiritState?.practice!==offer)return;
      const send=friends=>{if(inNursery()&&kind==='growth'&&spiritState?.practice===offer)
        act(friends?{...command,audience:'friends'}:command);};
      if(previous)return send(false);
      const actions=[['再想想']];
      if(offer.contest)actions.push(['仅参赛好友',()=>send(false)]);
      actions.push(['全部好友',()=>send(true)]);
      askSpirit(row.name+'今天还可接受 '+offer.remaining[row.instanceId]+' 次挑战。\n'+
        (offer.contest?'参赛好友仅限周四、周五。\n':'')+'全部好友可陪练至周三结束，未报名也能玩。\n领取培养经验、停用或关门后结束。',actions,'',{practice:row});
    });
  }
  function renderGrowth(){
    if(kind!=='growth')return;panel.replaceChildren();closeControl();panel.append(make('h2','growth-title','精灵培养'));const row=chosen();if(!row){panel.append(make('div','bag-empty','请先孵化一只精灵'),statusText());return;}
    selectedSpirit=instance(row);
    panel.append(battlePortrait(row,'growth-picture'),make('div','growth-name',row.name+' LV'+levelText(row)));const rules=spiritCatalog?.rules,task=spiritState?.training?.find(item=>item.instanceId===row.instanceId),body=make('div','growth-details');
    [['经验',knownNumber(row.xp)],['升级还需',knownNumber(row.experienceToNextLevel)],['成长阶段',knownNumber(row.evolution)],['HP',knownNumber(row.hp)],['MP',knownNumber(row.mp)]].forEach(([label,value])=>body.append(stat(label,value,'growth-value')));panel.append(body);
    renderLevelProgress(row);addLookSwitch(row,'growth');
    if(task){const remaining=make('p','growth-countdown');remaining.dataset.readyAt=String(task.readyAt);panel.append(remaining);
      if(task.kind==='gym')toolControl(inNursery()?'查看锻炼':'请回精灵小屋','growth-train',()=>root.BoxSpiritGym.open(task.slot),!inNursery()||!root.BoxSpiritGym||busy);
      else{const complete=toolControl('领取培养经验','growth-train',()=>act({action:'finishTraining',instanceId:row.instanceId}));complete.dataset.unlockAt=String(task.readyAt);}}
    else if(rules?.maxLevel&&row.level>=rules.maxLevel)toolControl('已满级','growth-train',()=>{},true);
    else toolControl('培养 '+(knownNumber(rules?.trainPrice)??'—')+'币','growth-train',()=>act({action:'train',instanceId:row.instanceId}),!rules||!row.instanceId||spiritLocked(row)||!spiritCanPay(rules?.trainPrice));
    const price=restOffer()?.price;
    toolControl(price===0?'密使免费恢复':'恢复 '+(price??'—')+'币','growth-rest',()=>askRest(row),
      !rules||!row.instanceId||spiritLocked(row)||!spiritCanRest(row)||!spiritCanPay(price));
    toolControl(classic(row.id)?'无进化':row.evolution===1?'已进化':'进化 '+(knownNumber(rules?.evolutionPrice)??'—')+'币','growth-evolve',()=>confirmEvolution(row),!evolutionOffer(row));
    const fighting=spiritState?.fight?.status==='active';
    toolControl('教学战斗','growth-tutorial',()=>startBattle(row.instanceId,'tutorial'),fighting||!row.instanceId||!rules||!!task||row.location==='expedition'||row.hp<1);
    if(fighting)toolControl('继续战斗','growth-resume',()=>openBattle());
    else toolControl('精灵试炼','growth-trial',()=>startBattle(row.instanceId,'trial'),!row.instanceId||!rules||!!task||row.location==='expedition'||row.hp<1);
    if(row.location==='storage')toolControl('返回仓库','growth-back',()=>locateStored(row));
    else toolControl('返回背包','growth-back',()=>{spiritTab='bag';openStorage();});
    practiceControl(row,task);
    const shared=activePractice(task,spiritState?.practice);
    const trainingInfo=task?(task.kind==='gym'?'到小屋领取锻炼奖励，':'本次培养可领取 ')+task.xp+' 经验。'+(shared?(shared.allFriends?' 全部好友可挑战。':' 仅参赛好友可挑战。'):''):row.level===rules?.maxLevel?'当前已满级，不再收取培养费。':rules?'培养获得 '+rules.trainXp+' 经验，需 '+Math.ceil(rules.trainMs/1000)+' 秒。':'正在读取培养条件。';
    panel.append(make('p','growth-rule-notice',trainingInfo+(rules&&!row.evolution&&!classic(row.id)?' 进化需要 LV'+rules.evolutionLevel+'。':'')),statusText());
    eventHours();if(task||spiritState?.event)countdown();else{clearInterval(countdownTimer);countdownTimer=null;}
    renderDecision();
  }
  function readyTeam(first){
    const rows=ownedSpirits().filter(r=>r.location==='bag'&&r.instanceId&&r.hp>0&&!spiritLocked(r));
    if(!rows.some(r=>r.instanceId===first))return [];
    return [first,...rows.map(r=>r.instanceId).filter(id=>id!==first)];
  }
  function chooseTrial(selected,gate=null){
    const {instanceId:id,name}=selected,context=trialContext;
    const team=readyTeam(id);
    const point=gate?.key;
    if(team.length<2||(!point&&!['spiritRoom','spriteTrial'].includes(context?.scene)))return;
    const picked=trialSelected;
    function launch(){
      if(context!==trialContext||kind!=='trial'||!trialHere()||!trialReady||trialLoading||busy||picked!==trialSelected||
         spiritState?.fight?.status==='active'||JSON.stringify(team)!==JSON.stringify(readyTeam(id)))return reloadTrial();
      if(point){
        const field=spiritState.mirror;
        if(context.point!==point||field?.partyVersion!==1||!field.entries.includes(gate)||gate.won||
           !gate.eligible||profile.visitOwner||profile.visitTeamId||Date.now()+clockOffset>=field.refreshAt){
          if(!trialQueued)queueTrialRead();
          return;
        }
        return startBattle(id,'mirror',{point,team});
      }
      return startBattle(id,'trial',{team});
    }
    const offer=point?gate.number+' 号光点 · '+name+'首发，背包共 '+team.length+' 只参战。\n本机开战时锁定经验基数，当前 '+gate.xp+'。按实伤分配并取整。\n倒下无经验，份额不转给同伴。掉落只抽一次。':
      name+'先上场，背包共 '+team.length+' 只可出战。\n轮换时全队参战，按伤害分经验。\n倒下的精灵没有经验。';
    askSpirit(offer,[
      ['再想想'],['轮换出战',launch]
    ],'',{party:team,point});
  }
  function fieldPartyFits(f,result,body){
    const {party,mirror:m,enemy,reward:r}=f;
    if(!m||m.hunt||m.repeat||f.trialOrigin||!/^1000\d\d$/.test(m.key)||m.scene!==party.scene||
       m.server!==party.server||!Number.isInteger(m.server)||m.server<1||m.server>120||
       ![1,2].includes(m.xpRate)||!Number.isSafeInteger(m.xp)||m.xp<=0||enemy?.level!==party.members[0]?.level)return false;
    if(body?.action==='fightTurn'||body?.action==='startFight'){
      const field=result.spirits.mirror,gate=field?.entries?.find(e=>e.key===m.key);
      if(field?.partyVersion!==1||field.scene!==m.scene||gate?.id!==enemy.id||
         m.server!==result.profile.server||m.scene!==result.profile.scene||gate.won!==(f.status==='won')||
         m.xp!==gate.firstXp*m.xpRate||m.advantage!==(sourceRow(f.player.id)?.element===gate.weak)||
         (body.action==='startFight'?body.point!==m.key||f.turn!==0:
          spiritState?.fight?.mirror?.key!==m.key||spiritState.fight.mirror.xp!==m.xp)||
         gate.won&&gate.earnedXp!==r?.xp)return false;
    }
    if(f.status!=='won')return !r;
    if(!r||r.base!==m.xp||r.xpRate!==m.xpRate||'coins' in r||'limited' in r||r.repeat||r.hunt||
       !Array.isArray(r.shares)||r.shares.length!==party.members.length||!Number.isSafeInteger(r.won)||
       !Number.isSafeInteger(r.total)||r.won<1||r.total<r.won||typeof r.bottle!=='boolean'||
       r.sports&&(r.sports.kind!=='mirror'||r.sports.itemId!=='60011'||r.sports.week!==m.sportsWeek||
         r.sports.amount!==enemy.level+5))return false;
    const drop=r.drop,offer=m.bonus;
    if(!offer||!Object.hasOwn(r,'drop')||drop!==null&&(!drop||!['egg','medicine'].includes(drop.kind)||
       drop.id!==offer[drop.kind]?.id||drop.name!==offer[drop.kind]?.name||
       drop.kind==='egg'&&!!drop.eggId===!!drop.pending))return false;
    let raw=0,levels=0;
    const den=enemy.stats.maxHp*100;
    for(const [i,member] of party.members.entries()){
      const s=r.shares[i],rate=member.hp?[100,90,70,50,30,10][Math.max(0,Math.min(5,member.level-enemy.level))]:0;
      const portion=m.xp*member.damage*rate;
      if(!s||s.rate!==rate||s.xp<Math.floor(portion/den)||s.xp>Math.ceil(portion/den)||
         !Number.isSafeInteger(s.levels)||s.levels<0)return false;
      raw+=portion;levels+=s.levels;
    }
    return r.levels===levels&&r.xp===Math.floor(raw/den);
  }
  function partyValid(result,body){
    const f=result?.spirits?.fight,party=f?.party;
    const prior=spiritState?.fight;
    if(!party)return !body?.team&&!(body?.action==='fightTurn'&&prior?.party);
    const rows=result.profile?.inventory?.spirits,roster=party.members;
    const field=f.mode==='mirror';
    if(party.version!==1||!Array.isArray(roster)||!['active','won','lost','abandoned'].includes(f.status)||
       !field&&(f.mode!=='trial'||f.trialOrigin?.party!==1||!['spiritRoom','spriteTrial'].includes(party.scene)||
         party.scene!==f.trialOrigin.context?.scene||party.server!==f.trialOrigin.context?.server)||
       roster.length<2||roster.length>5||!Array.isArray(rows)||!Number.isSafeInteger(f.turn)||f.turn<0||
       !roster.every(m=>m&&IDS.has(m.id)&&typeof m.instanceId==='string'&&m.instanceId&&
        [m.damage,m.hp,m.mp].every(value=>Number.isSafeInteger(value)&&value>=0)&&m.hp<=m.stats?.maxHp&&m.mp<=m.stats?.maxMp))return false;
    const ids=roster.map(r=>r.instanceId),active=roster.find(m=>m.instanceId===party.activeId);
    if(!active||new Set(ids).size!==ids.length||f.instanceId!==ids[0]||f.player?.id!==active.id||
       active.hp!==f.player.hp||active.mp!==f.player.mp||!Number.isSafeInteger(f.enemy?.hp)||
       roster.reduce((s,r)=>s+r.damage,0)!==f.enemy.stats?.maxHp-f.enemy.hp)return false;
    if(f.status==='active'&&(!roster.some(r=>r.hp>0)||!roster.every(m=>rows.some(r=>r.id===m.id&&
       r.instanceId===m.instanceId&&r.location==='bag'&&m.hp===r.hp&&m.mp===r.mp&&m.xp===r.xp))))return false;
    if(field&&!fieldPartyFits(f,result,body))return false;
    if(body?.action==='startFight'&&(f.mode!==body.mode||JSON.stringify(ids)!==JSON.stringify(body.team)||party.activeId!==body.instanceId))return false;
    if(body?.action==='fightTurn'&&(!prior?.party||f.mode!==prior.mode||f.fightId!==body.fightId||f.turn!==body.expectedTurn+1||
       party.activeId!==(body.move==='switch'?body.nextId:prior.party.activeId)||
       JSON.stringify(ids)!==JSON.stringify(prior.party.members.map(m=>m.instanceId))))return false;
    if(f.status==='won'){
      const shares=f.reward?.shares;
      if(f.enemy.hp!==0||!active.hp||!field&&(f.reward?.base!==(f.reward?.limited?0:15*f.trialOrigin.xpRate)||
        f.reward.coins!==(f.reward.limited?0:5))||!Array.isArray(shares)||shares.length!==ids.length||!shares.every((s,i)=>s?.instanceId===ids[i]&&
        s.damage===roster[i].damage&&Number.isSafeInteger(s.xp)&&s.xp>=0&&(s.xp===0||roster[i].hp>0&&s.damage>0))||
        f.reward.xp!==shares.reduce((total,s)=>total+s.xp,0)||f.reward.xp>f.reward.base)return false;
      if(body?.action==='fightTurn'&&!shares.every((s,i)=>rows.some(r=>r.instanceId===s.instanceId&&
        r.xp===roster[i].xp+s.xp)))return false;
    }
    return true;
  }
  function partyBar(f,blocked,valid,submit){
    const down=!f.player.hp,open=down||fightTeam;
    const toggle=button('party-toggle',down?'请选择接替精灵':open?'收起换将':'更换精灵',()=>{
      if(!valid()||blocked||down)return;
      fightTeam=!fightTeam;fightItems=false;renderFight();
    });
    toggle.disabled=blocked||down;toggle.setAttribute('aria-expanded',String(open));
    toggle.textContent=down?'体力耗尽 · 请换将':open?'收起换将':'更换精灵';
    fightBar.append(toggle);
    if(!open)return;
    const tray=make('div','fight-log solo-tray party-tray');
    f.party.members.forEach((m,i)=>{
      const active=m.instanceId===f.party.activeId;
      const pick=button('party-tile','换上第 '+(i+1)+' 只精灵 '+m.name,()=>{
        if(!pick.disabled&&tray===fightBar?.querySelector('.party-tray'))submit('switch',null,m.instanceId);
      });
      pick.disabled=blocked||active||!m.hp;
      pick.dataset.state=!m.hp?'down':active?'current':'ready';
      const actor=ownedSpirits().find(r=>r.instanceId===m.instanceId)||m;
      pick.append(battlePortrait(actor,'party-icon'),make('b','',m.name),
        make('span','',!m.hp?'已倒下':(active?'出战 ':'')+'HP '+m.hp),make('small','','伤害 '+m.damage+' · MP '+m.mp));
      pick.title=m.name+' LV'+m.level+' · HP '+m.hp+'/'+m.stats.maxHp+' · MP '+m.mp+'/'+m.stats.maxMp;
      tray.append(pick);
    });
    fightBar.append(tray);
  }
  function partySummary(f,text){
    const box=make('section','party-result');
    const reward=f.reward;
    box.setAttribute('role','status');
    if(f.mirror){
      box.classList.add('field-result');
      box.append(make('h3','',text+(reward?' · 光点 '+reward.won+'/'+reward.total+
        (f.mirror.xpRate===2?' · 双倍经验':''):' · 全队倒下')));
    }else box.append(make('h3','',text+(reward?reward.limited?' · 今日已达上限':(reward.base===30?' · 双倍经验':'')+' · '+reward.coins+' 盒币':' · 全队倒下')));
    const line=(...cells)=>{
      const row=make('div','party-result-row');
      for(const cell of cells)row.append(typeof cell==='string'?make('span','',cell):cell);
      box.append(row);
    };
    line('参战精灵','伤害','等级系数','经验');
    f.party.members.forEach((m,i)=>{
      const s=reward?.shares?.[i],label=make('strong','');
      label.append(battlePortrait(m,'party-small'),make('span','',m.name));
      line(label,String(m.damage),!m.hp?'倒下':s?s.rate+'%':'—',s?'+'+s.xp+(s.levels?' ↑':''):'0');
    });
    if(f.mirror){
      box.append(make('p','',reward?'经验基数 '+reward.base+' · 实际经验 +'+reward.xp+' · 按实伤分，倒下无经验':'尚未取得首胜，恢复体力后可重试。'));
      if(reward)box.append(make('p','field-drops',[mirrorLootText(reward.drop),reward.bottle&&'精灵活力瓶 ×1',
        reward.sports&&'活力丝带 +'+reward.sports.amount].filter(Boolean).join('　')));
    }else box.append(make('p','',reward?'实际经验 +'+reward.xp+'　·　按伤害分配，倒下不获经验':'恢复体力后再来试炼吧。'));
    fightBar.append(box);
  }
  async function startBattle(id,mode,gate={}){
    const token=revision,result=await act({action:'startFight',instanceId:id,mode,...gate});
    if(!result&&layer&&revision===token&&mode==='mirror'&&gate.team&&!trialLoading&&trialHere()){
      // A lost start reply may hide a real fight. Only read the point back.
      await reloadTrial();
      return;
    }
    if(result&&layer&&revision===token){
      settings.stopMovement?.();mount('fight','精灵战斗');fightOpening=true;renderFight();
      if(trialContext&&(trialLoading||!trialReady))reloadTrial();
    }
  }
  async function openBattle(){
    if(trialContext&&!trialHere())return;
    settings.stopMovement?.();mount('fight','精灵战斗');
    const token=revision;
    renderFight();
    await reloadSpirits();
    if(revision===token&&kind==='fight'&&!spiritState?.fight){
      panel.replaceChildren(make('p','fight-result',errorText||'当前没有进行中的战斗。'));
      closeControl();
    }
  }
  function meter(target,statName,stats){const value=knownNumber(target[statName]),max=knownNumber(stats[statName==='hp'?'maxHp':'maxMp']),el=make('div','fight-meter fight-'+statName);const fill=make('span','fight-meter-fill');fill.style.width=value!==null&&max?Math.max(0,Math.min(100,100*value/max))+'%':'0%';el.append(fill,make('span','fight-meter-value',(value??'—')+'/'+(max??'—')));return el;}
  function appendMedicineBar(tray,grid,rows,page=0,total=1,turn){
    for(let i=0;i<rows.length;i++)grid.children[i].append(make('small','',rows[i].name));
    function arrow(delta){
      const icon=delta<0?'◀':'▶',cls='fight-medicine-arrow',to=page+delta;
      if(total===1)return make('span',cls,icon);
      const el=button(cls,delta<0?'上一页战斗道具':'下一页战斗道具',()=>turn(to));
      el.disabled=to<0||to>=total;el.textContent=icon;return el;
    }
    if(total>1){
      grid.setAttribute('role','group');grid.setAttribute('aria-label','战斗道具 '+(page+1)+' / '+total);
    }
    tray.replaceChildren(arrow(-1),grid,arrow(1));
  }
  function fightMedicineTray(fight,blocked,valid,submit){
    const tray=make('div','fight-log fight-medicines'),rows=spiritState.medicines||[];
    const total=Math.max(1,Math.ceil(rows.length/6));
    function paint(page){
      const items=rows.slice(page*6,page*6+6);
      const grid=medicineGrid(items,6,item=>{
        if(!valid()||blocked||!fightItems||!usableMedicine(item,fight.player))return;
        submit('medicine',item.id);
      },item=>blocked||!usableMedicine(item,fight.player));
      appendMedicineBar(tray,grid,items,page,total,to=>{
        if(valid()&&!blocked&&fightItems&&to>=0&&to<total)paint(to);
      });
    }
    paint(0);
    if(!rows.length)tray.append(make('strong','fight-medicine-empty','还没有药品，到精灵小屋看攻略吧！'));
    return tray;
  }
  function battlePortrait(actor,cls){
    return formArt(actor)?bagPicture(actor,cls):picture(actor.id,actor.name,cls);
  }
  // E1 08:39: the versus ribbon introduces the two actual combatants.
  // It is cosmetic; there is no fake server progress, timer or auto-turn.
  function versusRibbon(player,enemy){
    const ribbon=make('div','spirit-faceoff');
    ribbon.setAttribute('aria-hidden','true');
    for(const [actor,side] of [[player,'left'],[enemy,'right']]){
      const entry=make('div','faceoff-'+side);
      entry.append(battlePortrait(actor,'faceoff-avatar'),make('strong','','LV'+levelText(actor)+' '+actor.name));
      ribbon.append(entry);
    }
    ribbon.append(make('b','','VS'));panel.append(ribbon);
  }
  function paintSide(actor,side,events){
    const card=make('div','fight-card fight-card-'+side);
    const level=make('b','solo-level','LV'+levelText(actor));
    const badge=make('div','solo-badge');
    badge.append(battlePortrait(actor,'solo-avatar'),level,make('p','fight-name',actor.name));
    card.append(badge,meter(actor,'hp',actor.stats),meter(actor,'mp',actor.stats));
    panel.append(card,battlePortrait(actor,'fight-actor fight-actor-'+side));
    for(const [index,event] of events.filter(row=>row.target===side).entries()){
      const text=make('span','fight-float fight-float-'+side+' '+(event.kind!=='damage'?'healing':''),event.text);
      text.style.top=(152+index*41)+'px';panel.append(text);
    }
  }
  function returnFromFight(fight){
    if(fight.friendship)return close();
    if(fight.mirror&&trialContext?.point){
      const key=fight.mirror.scene===trialContext.scene?fight.mirror.key:trialContext.point;
      return openMirror(key,trialContext.showBook,fight.instanceId,fight.mirror.hunt?fight.mirror.key:'');
    }
    if(fight.mode==='course'&&['spiritRoom','spriteTrial'].includes(trialScope().scene))return openCourse(fight.instanceId);
    if(fight.mode==='tower'&&inNursery())return openTower(fight.instanceId);
    if(fight.mode==='boss'&&fight.reward?.eggId){
      const target=fight.reward.eggId;
      openIncubator(false);
      selectedEgg=target;
      const tray=eggTray(spiritState.eggs,null);
      const index=tray.findIndex(item=>item.row.id===fight.reward.id&&item.count);
      eggPage=Math.max(1,Math.floor(index/9)+1);renderIncubator();
      reloadSpirits();return;
    }
    if(fight.shrine&&trialContext){close();return;}
    selectedSpirit=fight.party?.activeId||fight.instanceId;
    const bag=ownedSpirits().filter(row=>row.location==='bag');
    if(bag.some(row=>row.instanceId===selectedSpirit))detailTab='information';
    spiritTab='bag';openStorage();
  }
  function courseScore(fight){
    const c=fight.course,r=fight.reward,w=r?.sports,day=86400000;
    if(fight.mode!=='course'||fight.status!=='won'||!c||!w||w.kind!=='course'||w.itemId!=='60015'||
       w.source!=='course:'+fight.fightId||r.compass?.source!==fight.fightId||r.compass.itemId!=='16011'||
       c.chanceId||!Number.isInteger(c.entry)||c.entry<1||c.entry>5||!Number.isInteger(c.stage)||
       c.stage<1||c.stage>c.entry||c.stage!==r.stage||w.amount!==c.stage*20||
       !Number.isSafeInteger(w.total)||w.total<w.amount||w.total%20||!Number.isSafeInteger(w.plays)||w.plays<1||
       !Number.isSafeInteger(w.week)||w.week!==c.wingWeek||!Number.isSafeInteger(fight.startedAt)||
       !Number.isSafeInteger(fight.endedAt)||fight.startedAt<w.week+3*day||fight.endedAt<fight.startedAt||
       fight.endedAt>=w.week+5*day||c.day!==Math.floor((fight.startedAt+28800000)/day))return null;
    return w;
  }
  function soloLayout(fight){
    const saved=ownedSpirits().find(item=>item.instanceId===(fight.party?.activeId||fight.instanceId)&&item.id===fight.player.id);
    const player={...fight.player,evolution:saved?.evolution,appearance:saved?.appearance};
    // Render the arena once per acknowledged turn. A profile broadcast
    // can arrive several times during the hit: rebuilding the actors there
    // used to cut off both the approach and the enemy counterattack.
    const events=battleEvents;
    battleEvents=[];
    panel.replaceChildren();
    panel.dataset.move=events.length?fightMove:'';
    panel.dataset.counter=String(events.some(row=>row.target==='player'&&row.kind==='damage'));
    panel.dataset.element=sourceRow(player.id)?.element||saved?.element||'';
    panel.append(make('div','fight-vs','VS'));
    panel.dataset.mirror=String(!!fight.mirror);
    if(fight.mirror&&fight.status==='active')
      panel.append(make('strong','fight-double',(fight.mirror.hunt?'寻蛋 · ':fight.mirror.xpRate===2?'双倍 · ':'镜像 · ')+fight.mirror.number+' 号光点'));
    if(fight.mode==='course'&&fight.status==='active')
      panel.append(make('strong','fight-double',(Number.isSafeInteger(fight.course.wingWeek)?'勇闯试炼场':'每日闯关')+' · 第 '+fight.course.stage+' 关'));
    if(fight.mode==='tower'&&fight.status==='active')
      panel.append(make('strong','fight-double','试炼之塔 · 第 '+fight.tower.floor+' 层'));
    if(fight.mode==='boss'&&fight.status==='active')
      panel.append(make('strong','fight-double',fight.boss?.advantage?'技能克制 × 1.25':'小屋首领挑战'));
    if(fight.trialOrigin?.xpRate===2&&fight.status==='active'&&spiritState?.event?.remaining)
      panel.append(make('strong','fight-double',fight.trialOrigin.xpEvent==='june'?'六月经验 × 2':'胜利经验 × 2'));
    paintSide(player,'player',events);paintSide(fight.enemy,'enemy',events);
    if(events.length&&fightMove==='element')panel.append(make('span','solo-projectile'));
    if(fightOpening){fightOpening=false;versusRibbon(player,fight.enemy);}
    fightBar=make('div','solo-command-panel');panel.append(fightBar);
  }
  function renderFight(){
    if(kind!=='fight')return;
    const fight=spiritState?.fight;
    if(!fight){
      paintedFight='';fightBar=null;
      panel.replaceChildren(make('p','fight-result',errorText||'正在读取战斗'));
      return;
    }
    const frame=fight.fightId+':'+fight.turn+':'+fight.status;
    if(!fightBar||(!busy&&frame!==paintedFight)){
      paintedFight=frame;soloLayout(fight);
    }
    fightBar.replaceChildren();
    const log=make('div','fight-log');log.setAttribute('aria-live','polite');
    for(const event of (fight.log||[]).slice(-4)){
      if(event.kind==='switch'){log.append(make('p','',event.text));continue;}
      const detail=event.kind==='damage'?'受到'+event.amount+'点伤害':event.kind==='mana'?'恢复'+event.amount+'点魔法':'恢复'+event.amount+'点生命';
      log.append(make('p','',(event.target==='player'?'我方':'对手')+' '+detail));
    }
    if(fight.status!=='active')fightBar.append(log);
    const controls=make('div','fight-controls');
    if(fight.status==='active'){
      const token=revision;
      const valid=()=>!busy&&kind==='fight'&&revision===token&&spiritState?.fight?.fightId===fight.fightId&&spiritState.fight.turn===fight.turn&&spiritState.fight.status==='active';
      const waiting=busy||!!trialContext&&(!trialReady||trialLoading||!trialHere());
      const origin=fight.party||fight.friendship||fight.mirror||fight.shrine||fight.boss||fight.tower||fight.course;
      const home=origin&&(origin.scene||'spiritRoom'),here=trialScope();
      const away=origin&&(here.scene!==home||here.server!==String(origin.server)||
        !!fight.friendship&&root.BoxSocial?.ownerForScene?.('spiritRoom')!==fight.friendship.owner);
      const blocked=waiting||away===true;
      const down=fight.party&&!fight.player.hp;
      const submit=async(move,medicineId,nextId)=>{
        if(!valid()||blocked)return;
        if(down&&move!=='switch')return;
        fightItems=false;fightTeam=false;fightMove=move;battleEvents=[];
        const result=await act({action:'fightTurn',fightId:fight.fightId,expectedTurn:fight.turn,move,...(medicineId?{medicineId}:{}),...(nextId?{nextId}:{})});
        // A lost response must be read back, not automatically resubmitted.
        if(!result&&token===revision&&kind==='fight'&&!trialLoading)reloadSpirits();
      };
      const skills=button('fight-action fight-action-skills','技能',()=>{
        if(blocked||!valid())return;
        if(fightItems||fightTeam){fightTeam=false;fightItems=false;renderFight();}
        panel.querySelector('.solo-ability:not(:disabled)')?.focus?.();
      });
      skills.textContent='技能';skills.setAttribute('aria-pressed',String(!fightItems));skills.disabled=blocked||!!down;
      const attack=button('fight-action fight-action-attack','普攻',()=>submit('attack'));
      attack.textContent='普攻';attack.disabled=blocked||!!down;
      const items=button('fight-action fight-action-items',fightItems?'收起道具':'道具',()=>{
        if(!valid()||blocked)return;
        fightTeam=false;fightItems=!fightItems;renderFight();
      });
      items.textContent=fightItems?'收起道具':'道具';items.setAttribute('aria-expanded',String(fightItems));items.disabled=blocked||!!down;
      const exit=button('fight-action fight-action-exit','离开战斗',async()=>{
        if(!valid()||waiting)return;
        const result=await act({action:'abandonFight',fightId:fight.fightId});
        if(result&&layer&&token===revision)returnFromFight(fight);
      });
      exit.textContent='逃跑';exit.disabled=waiting;
      if(trialContext&&!busy&&!trialLoading&&!trialReady){
        const retry=button('fight-action fight-action-done','重新读取战斗',()=>{
          if(valid()&&!trialLoading&&!trialReady)reloadTrial();
        });
        retry.textContent='重试';controls.append(retry);
      }else if(away){
        const leave=button('fight-action fight-action-done','暂离战斗',()=>{if(valid()&&!waiting)close();});
        leave.textContent='暂离战斗';leave.disabled=waiting;
        controls.append(leave,attack,exit);
      }else controls.append(skills,attack,items,exit);
      if(away){
        const name=root.BoxScenes?.scenes?.[home]?.name||'原场景';
        log.replaceChildren(make('p','solo-away','战斗尚未结束。暂离后回到 '+origin.server+' 号站台的'+name+'可继续，或选择逃跑结束本场。'));
        fightBar.append(log);
      }
      if(fight.party&&!away)partyBar(fight,blocked,valid,submit);
      if(away||fight.party&&(down||fightTeam)){
        fightBar.append(controls,statusText());return;
      }
      if(fightItems)fightBar.append(fightMedicineTray(fight,blocked,valid,submit));
      else{
        const tray=make('div','fight-log solo-tray');
        const entries=fight.player.skills||sourceRow(fight.player.id)?.skills||[];
        const strike=entries[0],recover=entries[1];
        const element=sourceRow(fight.player.id)?.element;
        if(fight.course?.advantage||fight.shrine?.advantage||fight.boss?.advantage||fight.tower?.advantage||fight.mirror?.advantage)log.append(make('p','','属性克制 · 攻击技能威力 +25%'));
        for(const [move,skill] of [['element',strike],['heal',recover]]){
          if(!skill)continue;
          const el=button('solo-ability fight-action-'+move,move==='heal'?'恢复':'使用'+skill.name,()=>submit(move));
          const shown=move==='element'&&skill.power==null?{...skill,power:65}:skill;
          skillFace(el,shown,element);
          el.disabled=blocked||knownNumber(fight.player.mp)<skill.mp;
          el.title=skill.name+' · 消耗 '+skill.mp+' MP'+(knownNumber(fight.player.mp)<skill.mp?' · 魔法不足':'');
          tray.append(el);
        }
        log.className='solo-history';
        if(!log.children.length)log.append(make('p','','点技能牌出招，或点「普攻」不消耗 MP。'));
        tray.append(log);fightBar.append(tray);
      }
    }else{
      const text=fight.status==='won'?'战斗胜利':fight.status==='lost'?'战斗结束':'已离开战斗';
      const reward=fight.reward;
      const detail=fight.mode==='course'?
        (reward?.compass?.itemId==='16011'&&reward.compass.source===fight.fightId?
          '\n经验 +'+reward.xp+' · 指南针 +1'+(reward.chestCount===2?'\n返回闯关页开两个宝箱':reward.chest?'\n返回闯关页挑选宝箱':''):'\n本次没有通关'):
        fight.mode==='friendship'?
        fight.friendship?.ordinary?
        (reward?.xp===50&&[1,2].includes(fight.friendship.attempt)&&!reward.sports?
          '\n经验 +50'+(reward.levels>0?' · 升级啦！':'')+'\n好友陪练 · 不计奥运分':'\n好友陪练 · 未得经验'):
        (reward?.sports?.itemId==='60013'&&reward.sports.source===fight.fightId&&reward.sports.amount===10?
          '\n团结圈圈 +10'+(reward.xp===50&&[1,2].includes(fight.friendship?.attempt)?'\n经验 +50'+(reward.levels>0?' · 升级啦！':''):''):'\n本场未计分'):
        reward&&fight.mode==='mirror'?
        (reward.hunt?'\n寻蛋第 '+reward.wins+' 次胜利':reward.repeat?'\n争霸赛复战':'\n光点 '+reward.won+'/'+reward.total+' · '+reward.xp+' 经验'+(reward.bottle?'\n精灵活力瓶 ×1':''))+
        (reward.hunt&&!reward.drop?'\n还没找到蛋，可以再战':reward.drop!==undefined?'\n'+mirrorLootText(reward.drop):'')+
        (reward.sports?'\n活力丝带 +'+reward.sports.amount:reward.repeat?' · 赛段已结束':''):
        reward?.floor?'\n'+(reward.top?'登顶成功':'通过第 '+reward.floor+' 层')+' · '+reward.xp+' 经验'+(reward.bottle?'\n精灵活力瓶 ×1':'')+(reward.gymDrop?.source==='tower'&&reward.gymDrop.id===fight.fightId&&reward.gymDrop.floor===reward.floor?'\n锻炼道具 ×1':''):reward?.eggId?'\n老精灵蛋 · '+reward.name:reward?'\n获得 '+reward.xp+' 经验 · '+reward.coins+' 盒币'+(reward.limited?'（今日奖励已达上限）':''):'';
      const seal=fight.shrine?.acquired,minoFight=fight.shrine?.mino;
      const progress=!minoFight?'':fight.status!=='won'?'回山洞继续营救':
        minoFight.leader?(spiritState?.mino?.state==='chest'?'回山洞开启大宝箱':'头领已败，回山洞选宫殿'):
        '本宫 '+(minoFight.index+1)+' / '+(spiritState?.mino?.revision===2?5:3)+' · 再点守卫继续';
      if(fight.party&&['lost','won'].includes(fight.status))partySummary(fight,text);
      else fightBar.append(make('div','fight-result',text+((reward?.xp===30&&fight.trialOrigin?.xpRate===2)||(fight.mirror?.xpRate===2&&reward?.xpRate===2&&reward.xp>0)?' · 双倍经验':'')+detail+(progress?'\n'+progress:seal?'\n获得「'+seal+'」印记':'')));
      const award=reward?.growth,start=fight.growthStart;
      if(fight.status==='won'&&award?.source===fight.fightId&&award.version===1&&start?.version===1&&
         award.kind===start.kind&&award.year===start.year&&award.at===fight.endedAt&&
         award.level===start.level&&award.opponent===start.opponent&&award.opponent===fight.enemy.level&&
         (award.opponent<award.level?[0,1].includes(award.stars):award.stars===1+award.opponent-award.level)){
        const label=award.stars?'成长星 +'+award.stars:'本次未掉落成长星';
        const own=trialScope().scene==='spiritRoom'&&!fight.friendship&&trialHere(trialContext??trialScope());
        const chip=own?button('fight-growth-season',label+'，查看精灵成长季',()=>{
          if(busy||kind!=='fight'||spiritState?.fight?.fightId!==fight.fightId||
             !trialHere(trialContext??trialScope())||trialScope().scene!=='spiritRoom')return;
          close();root.BoxGame?.openActivity('growthSeason','精灵成长季');
        }):make('span','fight-growth-season');
        chip.textContent=label+(own?'　›':'');fightBar.append(chip);
      }
      const milk=fight.bottles,entry=fight.bottleStart;
      if(fight.status==='won'&&milk?.kind==='bottles'&&milk.source==='spirit:'+fight.fightId&&
        milk.version===1&&entry?.version===1&&entry.battle===milk.battle&&
        milk.battle===(fight.mode==='trial'&&fight.shrine?.mino?'mino':fight.mode)&&
        ['course','mirror','mino','friendship'].includes(milk.battle)&&milk.at===fight.endedAt&&
        milk.day===Math.floor((milk.at+28800000)/86400000)&&Number.isSafeInteger(milk.stars)&&
        milk.stars>=1&&milk.stars<=30&&typeof milk.lit==='boolean'&&milk.level===entry.level&&
        milk.opponent===entry.opponent&&milk.opponent===fight.enemy.level&&
        milk.amount===Math.max(1,2+milk.opponent-milk.level)){
        const row=make('span','fight-bottles','奶瓶 +'+milk.amount+(milk.lit?' · 点亮活跃星':''));
        const chip=fightBar.querySelector('.fight-growth-season');
        if(chip){chip.classList.add('with-bottles');row.classList.add('with-growth');}
        fightBar.append(row);
      }
      const score=courseScore(fight);
      if(score){
        const context=trialContext??trialScope();
        const board=button('fight-wings','勇气之翼 +'+score.amount+'，查看第五季分榜',()=>{
          if(busy||kind!=='fight'||!trialHere(context)||spiritState?.fight?.fightId!==fight.fightId)return;
          close();root.BoxGame.openWingBoard();
        });
        board.textContent='勇气之翼 +'+score.amount+'　›';
        board.disabled=busy||!root.BoxGame?.openWingBoard||!trialHere(context);
        fightBar.querySelector('.fight-result').append(board);
      }
      const tower=fight.mode==='tower'&&inNursery();
      const course=fight.mode==='course'&&['spiritRoom','spriteTrial'].includes(trialScope().scene);
      const done=button('fight-action fight-action-done',course?'返回每日闯关':fight.friendship?'返回场景':fight.mirror&&trialContext?.point?'返回镜像光点':tower?'返回试炼之塔':reward?.eggId?'前往孵化箱':fight.shrine&&trialContext?'返回试炼地图':'返回精灵背包',()=>returnFromFight(fight));
      done.textContent=course?'返回闯关':fight.mirror&&trialContext?.point?'返回光点':tower?'返回塔内':reward?.eggId?'孵化箱':'返回';done.disabled=busy;controls.append(done);
    }
    fightBar.append(controls,statusText());
  }
  function tutorialArt(name,className,alt=''){const img=make('img',className);img.src='UI/companions/tutorial/'+name+'-v1.png';img.alt=alt;img.draggable=false;return img;}
  function openGuide(load=true){
    mount('guide','精灵攻略');renderGuide();if(load)reloadSpirits();
    const account=profile.account,token=revision;
    if(inNursery()&&root.BoxSpiritLearning?.read)Promise.resolve(root.BoxSpiritLearning.read()).then(value=>{
      if(token!==revision||kind!=='guide'||value?.profile?.account!==account||profile.account!==account)return;
      for(const row of value?.spiritLearning?.sessions||[])if(row.completed)watchedGuides.add(row.lesson);
      renderGuide();
    }).catch(()=>{});
  }
  function renderGuide(){
    if(kind!=='guide')return;panel.replaceChildren();closeControl();panel.append(make('h2','guide-title','精灵攻略'),make('p','guide-intro','请选择一个想要观看的教学动画'));
    const elder=make('div','guide-elder');elder.append(tutorialArt('kunta-elder','guide-elder-picture'));panel.append(elder);
    const cards=make('div','guide-cards');for(const [id,label]of[['hatch','精灵孵化'],['bag','精灵背包'],['battle','精灵战斗']]){
      const card=button('guide-card',label,()=>startTutorial(id)),complete=inNursery()&&root.BoxSpiritLearning?.paid
        ?root.BoxSpiritLearning.paid(id):watchedGuides.has(id)||!!spiritState?.tutorial?.[id];card.dataset.tutorial=id;
      const unpaid=inNursery()&&root.BoxSpiritLearning?.unpaid?.(id);
      if(unpaid){
        const collect=button('guide-collect','领取'+label+'奖励',()=>root.BoxSpiritLearning.collect(id));
        collect.textContent='领取课程奖励';collect.dataset.tutorial=id;
        collect.disabled=busy;panel.append(collect);
      }
      card.append(tutorialArt('guide-'+id,'guide-card-picture'),make('span','guide-card-label',label));card.setAttribute('aria-description',inNursery()?'首次完整观看：100盒币、青草露和蓝泉水各3瓶':'回到自己的精灵小屋可领取首次观看奖励');
      if(complete)card.append(make('span','guide-card-status','已完成'));else card.append(make('span',unpaid?'guide-card-status':'guide-card-unseen',unpaid?'待领取':'未完成'));card.disabled=busy;cards.append(card);
    }
    for(let index=0;index<5;index++){const empty=make('div','guide-card guide-card-empty');empty.setAttribute('aria-label','空教学卡槽'+(index+1));cards.append(empty);}panel.append(cards,statusText());const learning=button('spirit-learning-entry','好好学习',()=>{close();root.BoxSpiritLearning?.open();});learning.textContent='好好学习';panel.append(learning);
    if(spiritState?.eggs?.length)toolControl('去孵化','guide-incubator',()=>openIncubator());
  }
  // This example timeline never reads or writes player instances. LV20 and
  // 10000 XP below are visible video samples, not a seed or progression rule.
  const TUTORIAL_STEPS=Object.freeze({hatch:['hatch-intro','basket','egg','countdown','takeback','plate','carry-intro','carry','bag-button','hatch-end'],bag:['bag-info','bag-attributes','bag-skills','bag-items','bag-end'],battle:['battle-intro','battle-target','battle-attack','battle-skills','battle-end']});
  function startTutorial(id){if(busy||!Object.hasOwn(TUTORIAL_STEPS,id))return;settings.stopMovement?.();mount('tutorial','精灵教学示范');tutorial={id,index:0,phase:0,until:0};if(inNursery())root.BoxSpiritLearning?.begin(id);renderTutorial();}
  function advanceTutorial(state,index){if(kind!=='tutorial'||tutorial!==state||state.index!==index)return;state.index++;state.phase=0;if(inNursery())root.BoxSpiritLearning?.step(state.id,state.index);state.until=0;clearInterval(tutorialTimer);tutorialTimer=null;if(state.index>=TUTORIAL_STEPS[state.id].length){watchedGuides.add(state.id);openGuide(false);}else renderTutorial();}
  function tutorialControl(parent,className,label){const state=tutorial,index=state.index,control=button(className,label,()=>advanceTutorial(state,index));parent.append(control);return control;}
  function tutorialDialogue(text,action){
    const box=make('div','tutorial-dialogue');box.append(make('p','tutorial-dialogue-text',text));const state=tutorial,index=state.index;const next=button('tutorial-dialogue-next','继续教学',action||(()=>advanceTutorial(state,index)));box.append(next);next.append(make('span','tutorial-mouse'));panel.append(box,tutorialArt('kunta-elder','tutorial-elder','昆塔长老'));
  }
  function tutorialTip(text,where){const tip=make('div','tutorial-tip tutorial-tip-'+where,text);panel.append(tip);return tip;}
  function tutorialSheet(name){const sheet=make('section','tutorial-sheet tutorial-'+name);sheet.setAttribute('aria-label','教学示范');sheet.dataset.demo='true';panel.append(sheet);return sheet;}
  function demoIncubator(stage){
    const sheet=tutorialSheet('incubator');sheet.append(make('h2','incubator-title','孵化箱'));const grid=make('div','incubator-grid');
    for(let i=0;i<9;i++){const slot=stage==='egg'&&i===0?tutorialControl(grid,'incubator-slot tutorial-highlight','选择教学木蛋'):make('div','incubator-slot');if(i===0&&(stage==='egg'||stage==='countdown'))slot.append(eggImage('seedBaby','incubator-slot-egg'));grid.append(...(slot.parentNode?[]:[slot]));}sheet.append(grid,make('div','incubator-page','1/1'));
    if(stage==='countdown'){sheet.append(eggImage('seedBaby','incubator-preview'),make('div','incubator-name','种子娃娃的蛋'),make('div','incubator-remaining-label','孵化剩余时间：'),make('span','incubator-remaining tutorial-countdown','3秒'));const instant=button('spirit-tool incubator-instant','教学瞬间孵化',()=>{});instant.textContent='瞬间孵化';instant.disabled=true;sheet.append(instant);}
    else if(stage==='takeback'){sheet.append(picture('seedBaby','种子娃娃（教学示范）','incubator-ready-picture'),make('div','incubator-name','种子娃娃'));const take=tutorialControl(sheet,'spirit-tool incubator-hatch tutorial-highlight','教学取回');take.textContent='取回';}
    else{const confirm=button('spirit-tool incubator-hatch','教学确定',()=>{});confirm.textContent='确定';confirm.disabled=true;sheet.append(confirm);}return sheet;
  }
  function demoStorage(highlight){
    const sheet=tutorialSheet('warehouse');sheet.append(make('div','storage-name','种子娃娃'),picture('seedBaby','种子娃娃（教学示范）','storage-picture'));
    const info=make('div','storage-info');for(const [label,value]of[['等级',1],['升级所需经验',null],['进化等级',null],['性格',null]])info.append(stat(label,value,'storage-level'));sheet.append(info);
    const carry=highlight?tutorialControl(sheet,'storage-carry tutorial-highlight','教学带走'):button('storage-carry','教学带走',()=>{});carry.disabled=!highlight;actionContents(carry,'带走','UI/bb_button/backpack.png');if(!carry.parentNode)sheet.append(carry);
    const grid=make('div','storage-grid'),slot=make('div','storage-slot');slot.append(picture('seedBaby','','storage-slot-picture'));grid.append(slot);sheet.append(grid);return sheet;
  }
  // The demonstration is a separate model, never an owned spirit or a stock grant.
  const DEMO_SKILL={name:'种子飞弹',power:30,mp:3};
  const DEMO_MEDICINES=[
    {id:'lemon',name:'柠檬味胶囊',hp:20,count:1,image:'UI/spirit-learning/lemon-v1.svg'},
    {id:'berry',name:'草莓味胶囊',hp:40,count:1,image:'UI/spirit-learning/berry-v1.svg'}
  ];
  const DEMO_TOOLS=[
    ['first','首选','“首选”会把这只精灵设为优先出战的精灵。'],
    ['rest','恢复','“恢复”补满体力和魔法。确认前可看费用，密使免费。'],
    ['store','寄养','“寄养”可以把精灵送回精灵小屋的仓库。'],
    ['follow','跟随','“跟随”会让精灵陪你在盒子世界里散步。']
  ];
  function skillFace(card,skill,element){
    const title=make('strong','',skill?.name||'');
    const heal=skill?.type==='heal';
    if(heal||element)card.dataset.element=heal?'heal':element;
    card.append(title,make('span','',!skill?'':heal?'回复体力':'威力：'+(skill.power??'—')),
      make('span','',skill?'消耗：'+skill.mp+' MP':''));
    card.classList.add('spirit-skill-face');
    return card;
  }
  function demoBag(tab,interactive=true){
    const sheet=tutorialSheet('bag');sheet.classList.add('spirit-five-bag');
    const badge=make('div','bag-element');
    badge.append(elementArt({id:'seedBaby'},'bag-element-picture'));
    sheet.append(badge,make('div','bag-spirit-name','种子娃娃'),rating({stars:1}),picture('seedBaby','种子娃娃（教学示范）','bag-spirit-picture'));
    const tools=make('div','tutorial-bag-tools');
    const step=tab==='items'?tutorial.phase:0;
    DEMO_TOOLS.forEach(([id,label],index)=>{
      const tool=make('span','tutorial-bag-tool'),art=bagToolArt(id);
      if(step===index+1)tool.classList.add('tutorial-highlight');
      tool.append(art,make('small','',label));tools.append(tool);
    });
    sheet.append(tools);
    const tabs=make('div','bag-detail-tabs');
    for(const [id,label] of [['information','信息'],['attributes','属性'],['skills','技能'],['items','道具']]){
      const next=interactive&&{information:'attributes',attributes:'skills',skills:'items'}[tab]===id;
      const control=button('bag-detail-tab',next?'教学'+label:label+'（教学示范）',()=>advanceTutorial(tutorial,tutorial.index));
      control.disabled=!next;
      if(next)control.classList.add('tutorial-highlight');
      bagTabFace(control,label,tab===id);tabs.append(control);
    }
    sheet.append(tabs);
    const info=make('div','bag-details');
    if(tab==='information'){
      for(const [label,value] of [['等级',20],['升级所需经验',10000],['身高','17.6cm'],['爱好','吃药'],['体重','10kg'],['进化等级','无']])info.append(stat(label,value,'bag-value'));
      info.append(make('p','bag-biography','背景：从小就喜欢发呆的种子，有时也会害怕小精灵。'));
    }else if(tab==='attributes'){
      info.classList.add('demo-attributes');
      for(const [label,value] of [['攻击','100–120'],['防御',50],['速度',50],['意志',100],['强度',100],['血量',100],['魔力',100]]){
        info.append(stat(label,value,'bag-value'),stat(label+'资质','5.8','bag-value'));
      }
      info.append(stat('暴击','10%','bag-value'),stat('闪避','10%','bag-value'));
    }else if(tab==='skills'){
      info.classList.add('spirit-skill-book');
      for(let i=0;i<4;i++)info.append(skillFace(make('div',''),i?null:DEMO_SKILL));
      info.append(make('strong','spirit-switch-label','更换技能'));
    }else{
      info.classList.add('bag-medicines');
      info.append(medicineGrid(DEMO_MEDICINES,10,()=>{},()=>true),medicinePager());
    }
    sheet.append(info);
    const slots=make('div','bag-slots');
    for(let i=0;i<5;i++){
      const slot=make('div','bag-slot');
      if(i===0)slot.append(make('span','bag-slot-level','LV20'),picture('seedBaby','','bag-slot-picture'),make('span','bag-slot-name','种子娃娃'));
      slots.append(slot);
    }
    sheet.append(slots);
    if(step)sheet.classList.add('point-to-tool');
    return sheet;
  }
  function demoBagLesson(stage){
    const state=tutorial,tab=stage==='bag-info'?'information':stage.slice(4);
    if(tab==='information'&&state.phase===0){
      tutorialDialogue('现在已经有自己的精灵了，快去精灵背包看看它的详细资料吧！',()=>setPhase(state,1));
      return;
    }
    if(tab==='information'&&state.phase===1){demoBackpack(()=>setPhase(state,2));return;}
    demoBag(tab);
    const explanation={
      information:'可以查看精灵的背景资料。',attributes:'这里能看到精灵的详细属性和资质。',
      skills:'这里展示精灵装备的技能，每次更换技能要花500盒币。',
      items:state.phase?DEMO_TOOLS[state.phase-1][2]:'精灵道具都放在这里。点道具，就能给精灵使用。'
    };
    const follow=tab==='items'&&state.phase<DEMO_TOOLS.length;
    const next=follow?()=>setPhase(state,state.phase+1):()=>advanceTutorial(state,state.index);
    const slate=button('tutorial-slate',tab==='items'?'继续教学':'讲解后继续',next);
    slate.append(make('span','',explanation[tab]),make('span','tutorial-mouse'));
    panel.append(slate,tutorialArt('kunta-elder','tutorial-slate-elder','昆塔长老'));
  }
  function demoBackpack(next){
    const target=button('tutorial-backpack tutorial-highlight','打开教学精灵背包',next);
    const img=make('img','tutorial-backpack-picture');img.src='UI/bb_button/spirit.png';img.alt='';
    target.append(img,make('span','tutorial-arrow'));panel.append(target);tutorialTip('点这里打开精灵背包','backpack');
  }
  // Clicks within a scene do not add learning steps. Repainting on an ACK
  // uses the original deadline, so a pending animation cannot restart itself.
  function setPhase(state,phase){
    if(kind!=='tutorial'||tutorial!==state)return;
    clearInterval(tutorialTimer);tutorialTimer=null;
    state.phase=phase;state.until=0;
    renderTutorial();
  }
  function afterDemo(ms,fn){
    const state=tutorial,{index,phase}=state;
    if(!state.until)state.until=Date.now()+ms;
    clearInterval(tutorialTimer);
    tutorialTimer=setInterval(()=>{
      if(kind!=='tutorial'||tutorial!==state||state.index!==index||state.phase!==phase||Date.now()<state.until)return;
      clearInterval(tutorialTimer);tutorialTimer=null;
      fn();
    },60);
  }
  function demoBattleNotice(text){
    const note=make('div','demo-fight-notice');
    note.append(tutorialArt('kunta-elder','demo-fight-elder','昆塔长老'),make('span','',text));panel.append(note);
  }
  function demoFight(stage){
    const state=tutorial,index=state.index,phase=stage==='battle-attack'?'attack':stage==='battle-end'?'end':state.phase||'dash';
    panel.dataset.move=phase;
    if(phase==='attack'&&!state.introduced){
      state.introduced=true;
      const seed={id:'seedBaby',level:1,name:'种子娃娃'};
      versusRibbon(seed,seed);
    }
    for(const side of ['player','enemy']){
      const player=side==='player';
      const hp=['attack','dash'].includes(phase)||(player&&['hit','heal','retaliate'].includes(phase))?10:!player&&['impact','end'].includes(phase)?5:9;
      const actor={hp,mp:player&&['cast','impact','end'].includes(phase)?7:10};
      const card=make('div','fight-card fight-card-'+side);
      card.append(picture('seedBaby','','demo-fight-avatar'),make('p','fight-name','种子娃娃  LV1'),meter(actor,'hp',{maxHp:10}),meter(actor,'mp',{maxMp:10}));
      panel.append(card,picture('seedBaby','种子娃娃（教学示范）','fight-actor fight-actor-'+side));
    }
    panel.append(make('div','fight-vs','VS'));
    const controls=make('div','fight-controls demo-commands');
    for(const [key,label] of [['skill','技能'],['attack','普攻'],['items','道具'],['escape','逃跑']]){
      const active=phase===key&&['attack','items'].includes(key);
      const next=button('fight-action fight-action-'+key,'教学'+label,()=>{
        if(!active||tutorial!==state||state.index!==index)return;
        if(key==='attack')advanceTutorial(state,index);
        else setPhase(state,'tray');
      });
      next.textContent=label;next.disabled=!active;
      if(active)next.classList.add('tutorial-highlight');
      controls.append(next);
    }
    panel.append(controls);
    const tray=make('div','fight-log demo-tray');
    if(phase==='tray'){
      const grid=medicineGrid(DEMO_MEDICINES,6,()=>setPhase(state,'heal'),item=>item.id!=='lemon');
      grid.children[0].classList.add('tutorial-highlight');
      grid.children[0].setAttribute('aria-label','教学柠檬味胶囊');
      grid.children[0].append(make('span','tutorial-arrow'));
      tray.classList.add('fight-medicines');appendMedicineBar(tray,grid,DEMO_MEDICINES);
    }else{
      const skill=skillFace(button('demo-missile','教学种子飞弹',()=>setPhase(state,'cast')),DEMO_SKILL);
      skill.disabled=phase!=='skill';
      if(!skill.disabled){skill.classList.add('tutorial-highlight');skill.append(make('i','tutorial-arrow'));}
      tray.append(skill);
    }
    panel.append(tray);
    const flash=(side,text,cls='')=>panel.append(make('strong','fight-float fight-float-'+side+' '+cls,text));
    if(phase==='attack')demoBattleNotice('先试试普通攻击吧！');
    if(phase==='dash')afterDemo(480,()=>setPhase(state,'hit'));
    if(phase==='hit'){
      flash('enemy','−1');afterDemo(720,()=>setPhase(state,'items'));
    }
    if(phase==='items'){
      flash('player','−1');demoBattleNotice('自己的HP减少了？用道具就能恢复！');
    }
    if(phase==='tray')demoBattleNotice('点击黄色胶囊使用道具。');
    if(phase==='heal'){
      flash('player','+20','healing');afterDemo(1000,()=>setPhase(state,'retaliate'));
    }
    if(phase==='retaliate')afterDemo(480,()=>setPhase(state,'counter'));
    if(phase==='counter'){
      flash('player','−1');afterDemo(800,()=>setPhase(state,'skill'));
    }
    if(phase==='skill')demoBattleNotice('普通攻击不够力？试试用技能攻击吧！');
    if(phase==='cast'){
      panel.append(make('span','demo-missile-flight'));
      afterDemo(750,()=>setPhase(state,'impact'));
    }
    if(phase==='impact'){
      flash('enemy','−4');afterDemo(900,()=>advanceTutorial(state,index));
    }
    if(phase==='end')tutorialDialogue('战斗就是这么简单。别忘了关注双方的HP和MP，及时给精灵补充体力！');
  }
  function renderTutorial(){
    if(kind!=='tutorial'||!tutorial)return;panel.replaceChildren();const state=tutorial,index=state.index,stage=TUTORIAL_STEPS[state.id][index];panel.dataset.lesson=state.id;panel.dataset.step=stage;panel.dataset.demo='true';panel.dataset.move='';
    panel.append(make('div','tutorial-demo-label','教学示范'));const skip=button('tutorial-skip','跳过教学',()=>{if(tutorial===state&&kind==='tutorial')openGuide(false);});skip.textContent='跳过';panel.append(skip);
    if(stage==='hatch-intro')tutorialDialogue('让我们将蛋蛋孵化成精灵吧。首先打开孵化箱！');
    else if(stage==='basket'){const target=tutorialControl(panel,'tutorial-basket tutorial-highlight','打开教学孵化箱');target.append(tutorialArt('incubator-basket','tutorial-basket-picture'));tutorialTip('点这里打开孵化箱','basket');}
    else if(stage==='egg'){demoIncubator(stage);tutorialTip('点这里继续','egg');}
    else if(stage==='countdown'){
      demoIncubator(stage);if(!state.until)state.until=Date.now()+3000;clearInterval(tutorialTimer);tutorialTimer=setInterval(()=>{if(kind!=='tutorial'||tutorial!==state||state.index!==index)return;const seconds=Math.max(0,Math.ceil((state.until-Date.now())/1000));const el=panel.querySelector('.tutorial-countdown');if(el)el.textContent=seconds+'秒';if(!seconds)advanceTutorial(state,index);},250);
    }
    else if(stage==='takeback'){demoIncubator(stage);tutorialTip('点这里取回','takeback');}
    else if(stage==='plate'){const target=tutorialControl(panel,'tutorial-plate tutorial-highlight','打开教学精灵仓库');tutorialTip('点这里继续','plate');target.append(make('span','tutorial-arrow'));}
    else if(stage==='carry-intro'){demoStorage(false);tutorialDialogue('点击“带走”按钮，就能将精灵放入精灵背包。');}
    else if(stage==='carry'){demoStorage(true);tutorialTip('点击“带走”','carry');}
    else if(stage==='bag-button')demoBackpack(()=>advanceTutorial(state,index));
    else if(stage==='hatch-end'){demoBag('information',false);tutorialDialogue('精灵已成功放入精灵背包，孵化就是这么简单，请去自己试一下吧！');}
    else if(stage==='bag-end')tutorialDialogue('精灵背包的功能介绍就到这里啦，好好爱护和了解自己的精灵吧！');
    else if(stage.startsWith('bag-'))demoBagLesson(stage);
    else if(stage==='battle-intro')tutorialDialogue('马上点击一个目标进行战斗吧！');
    else if(stage==='battle-target'){const target=tutorialControl(panel,'tutorial-fight-target tutorial-highlight','选择教学战斗目标');target.append(picture('seedBaby','种子娃娃（教学示范）','tutorial-target-picture'),make('span','tutorial-arrow'));tutorialTip('点这里开始战斗','target');}
    else demoFight(stage);
    panel.focus();
  }
  const cardString=value=>typeof value==='string'&&value.trim()?value.trim().slice(0,500):null;
  const cardNumber=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=10000000?value:null;
  function publicSpirit(row){
    if(!row||typeof row!=='object'||!cardString(row.instanceId)||!cardString(row.id))return null;
    const out={instanceId:cardString(row.instanceId),id:cardString(row.id)};
    for(const field of ['name','element','elementName','temperament','hobby','description'])out[field]=cardString(row[field]);
    for(const field of ['level','xp','experienceToNextLevel','evolutionStage','catalogueNumber','hp','maxHp','mp','maxMp','attack','defense','speed'])out[field]=knownNumber(row[field],10000000);
    if(out.evolutionStage===1&&row.appearance===2)out.appearance=2;
    for(const field of ['height','weight'])out[field]=cardNumber(row[field]);out.stars=knownNumber(row.stars,5);
    out.skills=(Array.isArray(row.skills)?row.skills:[]).slice(0,16).filter(skill=>skill&&cardString(skill.name)).map(skill=>({id:cardString(skill.id),name:cardString(skill.name),mp:knownNumber(skill.mp,10000000),description:cardString(skill.description)}));
    return out;
  }
  function ownCardSpirit(row){
    if(!row)return null;const type=formRow(row);
    return publicSpirit({...row,name:row.name,element:type?.element,elementName:type?.elementName,hobby:cardString(row.hobby)||type?.hobby,height:cardNumber(row.height)??type?.height,weight:cardNumber(row.weight)??type?.weight,description:cardString(row.description)||type?.description,evolutionStage:row.evolution,...row.stats});
  }
  function cardData(){
    if(!cardContext)return null;if(cardContext.account!==profile.account)return cardContext.data;
    const id=cardContext.instanceId||profile.spiritInstance;
    const row=ownedSpirits().find(item=>instance(item)===id);
    return {owner:{account:profile.account,name:cardString(profile.name)||profile.account},spirit:ownCardSpirit(row)};
  }
  async function loadCard(){
    const context=cardContext;if(!context||kind!=='card')return null;
    const token=++cardVersion,actor=profile.account,view=revision;cardLoading=true;errorText='';renderCard();
    try{
      if(!root.BoxAPI?.request)throw Error('连接服务器失败，请重试');
      const result=await root.BoxAPI.request(context.account===actor?'/api/spirits':'/api/players/'+context.account+'/public',{adoptProfile:false});
      if(token!==cardVersion||actor!==profile.account||view!==revision||cardContext!==context||kind!=='card')return null;
      if(context.account===actor){if(!adoptResult(result))throw Error('资料已更新，请重新读取');}
      else {
        // Never adopt another owner's profile, inventory or wallet. Even an
        // accidentally expanded response is narrowed before it reaches DOM.
        const user=result?.user;if(user?.account!==context.account)throw Error('精灵主人资料不匹配');
        const spirit=publicSpirit(user.followingSpirit);
        context.data={owner:{account:user.account,name:cardString(user.name)||user.account},spirit:spirit&&(!context.instanceId||spirit.instanceId===context.instanceId)?spirit:null};
      }
      cardLoading=false;renderCard();return result;
    }catch(error){if(token===cardVersion&&actor===profile.account&&view===revision&&cardContext===context&&kind==='card'){cardLoading=false;fail(error);renderCard();}return null;}
  }
  function openCard(options={}){
    const account=String(options.account||profile.account||'');if(!/^[1-9]\d{6}$/.test(account))return false;
    const instanceId=cardString(options.instanceId);settings.stopMovement?.();
    mount('card','精灵资料');cardContext={account,instanceId,data:null};cardExpanded=account===profile.account&&options.aptitude===true;cardTab=cardExpanded?'aptitude':'information';cardLoading=false;renderCard();loadCard();return true;
  }
  function cardAction(parent,label,className,fn,disabled=false){const control=button(className,label,fn);control.textContent=label;control.disabled=disabled;parent.append(control);return control;}
  function cardClose(){const context=cardContext,view=revision;const control=button('spirit-card-close','关闭精灵资料',()=>{if(kind==='card'&&cardContext===context&&revision===view)close();});panel.append(control);}
  function renderCard(){
    if(kind!=='card'||!cardContext)return;panel.replaceChildren();panel.classList.remove('spirit-card-expanded');if(cardExpanded)panel.classList.add('spirit-card-expanded');cardClose();
    const data=cardData(),row=data?.spirit,context=cardContext,view=revision,own=context.account===profile.account;
    if(!row){
      panel.append(make('p','spirit-card-empty',cardLoading?'正在读取精灵资料':own?'这只精灵已不在你的背包或仓库中。':'这位盒子当前没有可查看的跟随精灵。'));
      cardAction(panel,'重新读取','spirit-card-retry',loadCard,cardLoading||busy);panel.append(statusText());return;
    }
    const starter=ROSTER.find(item=>item.id===row.id);
    if(starter){
      if(row.id!=='dropBaby')panel.append(make('div','spirit-card-floor'));
      panel.append(bagPicture(row,'spirit-card-picture'));
    }
    else panel.append(make('div','spirit-card-picture-unavailable','暂无精灵图片'));
    const badge=make('div','spirit-card-element');
    badge.setAttribute('role','img');badge.setAttribute('aria-label','属性：'+(starter?.element||'—'));
    if(starter)badge.append(elementArt(row,row.id==='dropBaby'?'storage-water-icon':'spirit-card-icon'));
    else badge.textContent='—';
    panel.append(make('div','spirit-card-name',row.name||'精灵'),badge,rating(row));
    const info=make('div','spirit-card-info');
    for(const [label,value]of [['等级',row.level],['图鉴序号',row.catalogueNumber],['身高',row.height],['体重',row.weight],['爱好',row.hobby],['性格',row.temperament?.split(/[（(]/,1)[0]||null]])info.append(stat(label,value,'spirit-card-value',label==='图鉴序号'?'未知':'—'));
    const owner=make('p','spirit-card-owner');owner.append(make('span','','主人：'));
    const canOwner=typeof settings.openOwner==='function'||typeof root.BoxCommunity?.openPlayer==='function';
    const ownerLink=cardAction(owner,data.owner.name,'spirit-card-owner-link',()=>{if(cardContext!==context||kind!=='card'||revision!==view)return;const account=data.owner.account;close();if(settings.openOwner)settings.openOwner(account);else root.BoxCommunity?.openPlayer?.(account);},!canOwner);ownerLink.setAttribute('aria-label','查看主人 '+data.owner.name+'（'+data.owner.account+'）');ownerLink.title='盒号：'+data.owner.account;
    owner.append(make('span','spirit-card-owner-account','盒号：'+data.owner.account));info.append(owner,make('p','spirit-card-biography','背景：'+(row.description||'暂无背景资料。')));panel.append(info);
    const actions=make('div','spirit-card-actions');
    if(own){
      const canChat=typeof root.BoxSpiritChat?.open==='function';
      cardAction(actions,canChat?'聊天':'聊天暂未开放','spirit-card-chat',()=>{if(cardContext!==context||kind!=='card'||revision!==view)return;root.BoxSpiritChat?.open(row.instanceId);},!canChat||cardLoading||busy);
    }
    const more=cardAction(panel,cardExpanded?'收起':'更多','spirit-card-more',()=>{if(cardContext!==context||kind!=='card'||revision!==view)return;cardExpanded=!cardExpanded;renderCard();},cardLoading||busy);more.setAttribute('aria-expanded',String(cardExpanded));more.setAttribute('aria-description','展开当前服务器提供的真实精灵资料');
    const online=typeof root.BoxSpiritPairs?.invite==='function';
    if(!own){
      const here=()=>cardContext===context&&kind==='card'&&revision===view;
      if(online){
        const ask=mode=>{
          if(here()&&root.BoxSpiritPairs.invite(mode,data.owner.account,row.instanceId))close();
        };
        cardAction(actions,'联谊','spirit-card-meet',()=>ask('meet'),cardLoading||busy);
        cardAction(actions,'切磋','spirit-card-duel',()=>ask('duel'),cardLoading||busy);
        cardAction(panel,'单人演练','spirit-card-solo',()=>{if(here())startPractice();},cardLoading||busy);
      }else cardAction(actions,'切磋','spirit-card-practice',()=>{if(here())startPractice();},cardLoading||busy);
    }
    panel.append(actions);
    if(cardExpanded)renderCardDetails(row);else if(!own&&!online)panel.append(make('p','spirit-card-note','切磋为本地演练，不发出对战邀请，也不产生奖励。'));
    panel.append(statusText());
  }
  function renderCardDetails(row){
    const context=cardContext,view=revision;
    const body=make('section','spirit-card-more-sheet');body.setAttribute('aria-label','更多精灵资料');
    const tabs=make('div','spirit-card-detail-tabs');for(const [id,label]of [['information','信息'],['attributes','属性'],['skills','技能'],['aptitude','资质']]){const control=cardAction(tabs,label,'spirit-card-detail-tab',()=>{if(kind==='card'&&cardContext===context&&revision===view){cardTab=id;renderCard();}});control.setAttribute('role','tab');control.setAttribute('aria-selected',String(id===cardTab));}tabs.setAttribute('role','tablist');body.append(tabs);
    const content=make('div','spirit-card-detail-content');
    if(cardTab==='information')for(const [label,value]of [['性格',row.temperament],['成长经验',row.xp],['升级所需经验',row.experienceToNextLevel],['进化阶段',row.evolutionStage],['图鉴序号',row.catalogueNumber]])content.append(stat(label,value,'spirit-card-extra'));
    else if(cardTab==='attributes')for(const [label,value]of [['HP',row.hp],['HP上限',row.maxHp],['MP',row.mp],['MP上限',row.maxMp],['攻击',row.attack],['防御',row.defense],['速度',row.speed]])content.append(stat(label,value,'spirit-card-extra'));
    else if(cardTab==='skills'){for(const skill of row.skills){const entry=make('p','spirit-card-skill',skill.name+' · MP '+(skill.mp??'—'));if(skill.description)entry.append(make('span','',skill.description));content.append(entry);}if(!row.skills.length)content.append(make('p','','暂无技能资料'));}
    else renderAptitude(content,row);
    body.append(content);panel.append(body);
  }
  function practiceActor(row,owner){
    if(!row||!IDS.has(row.id))return null;const fields=['hp','maxHp','mp','maxMp','attack','defense','speed'];
    if(fields.some(field=>knownNumber(row[field],10000000)===null)||row.hp<1||row.maxHp<1||row.hp>row.maxHp||row.mp>row.maxMp)return null;
    return {id:row.id,name:row.name||'精灵',evolutionStage:row.evolutionStage,appearance:row.appearance,owner:owner.name,level:row.level,hp:row.hp,mp:row.mp,stats:{maxHp:row.maxHp,maxMp:row.maxMp,attack:row.attack,defense:row.defense,speed:row.speed}};
  }
  function startPractice(){
    const target=cardData();if(!target?.spirit||cardContext.account===profile.account||busy)return;
    const mine=ownedSpirits().find(row=>row.instanceId===profile.spiritInstance&&row.location==='bag');
    const player=practiceActor(ownCardSpirit(mine),{name:cardString(profile.name)||profile.account}),enemy=practiceActor(target.spirit,target.owner);
    // This sandbox has no server action, room message or reward callback.
    // It copies public and own fields; source PvP formulas are not recovered.
    const context=cardContext;mount('practice','精灵本地演练');practice={context,player,enemy,turn:0,ended:false,log:[],error:!player?'请先让一只健康的精灵跟随你。':!enemy?'对方精灵当前缺少可演练的资料。':''};renderPractice();
  }
  function practiceTurn(move,state,view){
    if(kind!=='practice'||practice!==state||view!==revision||state.ended||state.error)return;
    const player=state.player,enemy=state.enemy,cost=move==='element'?12:move==='heal'?15:0;if(player.mp<cost)return;
    player.mp-=cost;state.turn++;
    if(move==='heal'){const gain=Math.min(player.stats.maxHp-player.hp,Math.max(1,Math.floor(player.stats.maxHp*.3)));player.hp+=gain;state.log.push('我方恢复 '+gain+' 点生命');}
    else{const damage=Math.max(1,Math.floor(player.stats.attack*(move==='element'?1.5:1))-Math.floor(enemy.stats.defense/2));enemy.hp=Math.max(0,enemy.hp-damage);state.log.push('对手受到 '+damage+' 点伤害');}
    if(enemy.hp===0){state.ended=true;state.log.push('演练结束：我方获胜');}
    else {const damage=Math.max(1,enemy.stats.attack-Math.floor(player.stats.defense/2));player.hp=Math.max(0,player.hp-damage);state.log.push('我方受到 '+damage+' 点伤害');if(player.hp===0){state.ended=true;state.log.push('演练结束：对手获胜');}}
    state.log=state.log.slice(-8);renderPractice();
  }
  function returnCard(){const context=practice?.context||cardContext;if(!context)return close();mount('card','精灵资料');cardContext=context;cardExpanded=false;renderCard();}
  function renderPractice(){
    if(kind!=='practice'||!practice)return;panel.replaceChildren();const state=practice,view=revision;
    panel.append(make('p','practice-label','本地演练 · 不发送邀请 · 不改变精灵状态 · 无奖励'));
    if(state.error)panel.append(make('p','fight-result',state.error));
    else{
      for(const side of ['player','enemy']){const actor=state[side],card=make('div','fight-card fight-card-'+side);card.append(make('p','fight-name',actor.owner+' · '+actor.name+' LV'+(actor.level??'—')),meter(actor,'hp',actor.stats),meter(actor,'mp',actor.stats));panel.append(card,battlePortrait(actor,'fight-actor fight-actor-'+side));}
      panel.append(make('div','fight-vs','VS'));const log=make('div','fight-log');log.setAttribute('aria-live','polite');for(const text of state.log)log.append(make('p','',text));panel.append(log);
      if(state.ended)panel.append(make('p','fight-result','演练结束\n没有获得经验或盒币'));
    }
    const controls=make('div','fight-controls');if(!state.error&&!state.ended)for(const [move,label,cost]of [['attack','普攻',0],['element','技能',12],['heal','恢复',15]])cardAction(controls,label+(cost?' MP'+cost:''),'fight-action',()=>practiceTurn(move,state,view),state.player.mp<cost);
    cardAction(controls,'返回精灵资料','fight-action',()=>{if(kind==='practice'&&practice===state&&revision===view)returnCard();});cardAction(controls,'关闭演练','fight-action',()=>{if(kind==='practice'&&practice===state&&revision===view)close();});panel.append(controls);
  }
  function avatarCopy(hat,scale,className){
    const mine=$('#move');if(!mine)return null;
    const direction=(3-Number(mine.dataset.dir??5)+8)%8,inv=root.BoxInventory;
    if(inv?.carPreview&&inv.describeHat(hat,direction)?.attachmentRole==='vehicle'){
      const row=profile.inventory?.transports?.find(r=>Array.isArray(r)&&String(r[0])===hat);
      const self=className==='garage-self';
      const car=inv.carPreview(hat,direction,inv.vehiclePaint(row),document,self?290:204,self?235:162);
      if(car){car.className='garage-car-view '+className;return car;}
    }
    const copy=mine.cloneNode(true);copy.removeAttribute('id');copy.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
    copy.querySelectorAll('.msg,.name,.emojiBox,.holoPlaceholder').forEach(node=>node.remove());
    copy.classList.remove('moving','walkani','greeting','dancing','immovable');copy.classList.add('garage-avatar-copy',className);
    root.BoxAvatarActions?.stop(copy);
    copy.style.cssText='';copy.style.setProperty('--garage-scale',String(scale));copy.style.setProperty('--ds','1');
    inv?.applyHat(copy,hat,direction);return copy;
  }
  function openGarage(preferred){
    const found=transports().findIndex(car=>car.id===(preferred||worn()));
    if(found>=0)garageIndex=found;
    mount('garage','跑跑车库');renderGarage();
  }
  async function equipTransport(id){
    if(busy)return;busy=true;errorText='';refresh();
    try{if(typeof settings.equipHat!=='function')throw Error('连接服务器失败，请重试');await settings.equipHat(id);const latest=root.BoxAPI?.getProfile?.();if(latest?.account)accept(latest);}
    catch(error){fail(error);}finally{busy=false;refresh();}
  }
  function renderGarage(){
    if(kind!=='garage')return;panel.replaceChildren();
    const rows=transports();garageIndex=Math.max(0,Math.min(garageIndex,Math.max(0,rows.length-1)));const selected=rows[garageIndex]||null;
    closeControl('garage-close');panel.append(make('div','garage-account','盒号：'+String(profile.account||'')));
    const portrait=make('div','garage-portrait'),selfConfig=root.BoxInventory?.describeHat(worn(),0),selfScale=selfConfig?.width>100?1.8:3.5,self=avatarCopy(worn(),selfScale,'garage-self');if(self)portrait.append(self);panel.append(portrait);
    panel.append(make('div','garage-title',selected?.name||'我的车库'));
    const vehicle=make('div','garage-vehicle');
    if(selected){const config=root.BoxInventory?.describeHat(selected.id,0),scale=config?.width>100?1.25:2.65;const preview=avatarCopy(selected.id,scale,'garage-selected');if(preview)vehicle.append(preview);else vehicle.append(make('div','garage-empty',selected.name));}
    else vehicle.append(make('div','garage-empty','还没有交通工具\n去盒子商城看看吧！'));
    panel.append(vehicle);
    const previous=button('garage-previous','上一辆',()=>{if(busy)return;garageIndex=Math.max(0,garageIndex-1);renderGarage();});previous.disabled=garageIndex<=0||busy;
    const next=button('garage-next','下一辆',()=>{if(busy)return;garageIndex=Math.min(rows.length-1,garageIndex+1);renderGarage();});next.disabled=garageIndex>=rows.length-1||busy;panel.append(previous,next);
    const mountControl=button('garage-mount','上车',()=>{if(selected)equipTransport(selected.id);});mountControl.textContent='上车';mountControl.disabled=!selected||worn()===selected.id||busy;
    const dismount=button('garage-dismount','下车',()=>equipTransport('default'));dismount.textContent='下车';dismount.disabled=!rows.some(row=>row.id===worn())||busy;
    panel.append(mountControl,dismount);
    panel.append(make('div','garage-coins',Number.isSafeInteger(profile.coins)?profile.coins:0),make('div','garage-owned',rows.length),make('div','garage-page',rows.length?(garageIndex+1)+'/'+rows.length:''));
    const cards=(profile.inventory?.items||[]).filter(row=>Array.isArray(row)&&String(row[1])==='12053').length;
    const energy=make('span','garage-battery',selected?'电量 '+selected.energy+' / 600':'充电卡 × '+cards);
    energy.title='一张充电卡补充 300 点电，能行驶 10 小时。';
    const charge=button('garage-charge','小车充电',()=>root.BoxGame.openCharge(selected?.id));
    charge.textContent='小车充电 · '+cards+' 张卡';
    charge.disabled=busy||typeof root.BoxGame?.openCharge!=='function';
    panel.append(energy,charge,statusText());
    const book=root.BoxGarageEntry||root.BoxGarageGrowth;
    const cars=button('garage-cars','我的赛车',()=>{close();book?.openCars();});cars.textContent='我的赛车';cars.disabled=typeof book?.openCars!=='function'||busy;panel.append(cars);
    const paint=button('garage-paint','小车美容器',()=>root.BoxGame.openCarPaint(selected.id));
    paint.textContent='小车美容器';
    paint.disabled=busy||!selected?.energy||worn()!==selected.id||typeof root.BoxGame?.openCarPaint!=='function'||
      root.BoxInventory?.describeHat(selected.id,0)?.attachmentRole!=='vehicle';
    paint.title=paint.disabled?'请先乘坐选中的小车':'试色后再决定，随时可还原';panel.append(paint);
    if(selected&&!selected.energy){mountControl.disabled=true;mountControl.title='你的小车没电了！去火焰山充电吧。';}
  }
  function refresh(){if(kind==='levelGift')renderLevelGift();else if(kind==='nurseryVisits')renderVisits();else if(kind==='album')renderAlbum();else if(kind==='starter')renderStarter();else if(kind==='storage'){panel.classList.remove('spirit-five-bag');renderStorage();}else if(kind==='trial')renderTrial();else if(kind==='garage')renderGarage();else if(kind==='incubator')renderIncubator();else if(kind==='growth')renderGrowth();else if(kind==='fight')renderFight();else if(kind==='guide')renderGuide();else if(kind==='tutorial')renderTutorial();else if(kind==='card')renderCard();else if(kind==='practice')renderPractice();}
  function onProfile(value){
    if(trialContext){if(!trialHere(trialContext)){writeVersion++;busy=false;spiritState=null;close();profile=value||{};return;}if(value?.account===trialContext.account&&knownNumber(value.revision)!==null&&value.revision!==trialProfileRevision&&!trialApplying){trialReady=false;trialProfileRevision=value.revision;queueTrialRead();}}
    if(!value?.account)return;if(value.account===profile.account&&Number.isSafeInteger(value.revision)&&Number.isSafeInteger(profile.revision)&&value.revision<profile.revision)return;if(profile.account&&value.account!==profile.account)resetSession();profile=value;
    if(kind==='starter'&&ownedSpirits().length)openStorage();else refresh();
  }
  function sceneChanged(){leaveNursery();close();}
  function resetSession(){
    writeVersion++;busy=false;spiritState=null;spiritCatalog=null;selectedSpirit='';selectedEgg='';
    watchedGuides.clear();leaveNursery();close();
  }
  function init(options={}){
    settings=options;profile=options.profile||root.BoxAPI?.getProfile?.()||{};
    if(!initialized){
      initialized=true;
      root.addEventListener('box:profile',event=>{if(trialContext)onProfile(event.detail);});
      root.addEventListener('box:scenechanged',()=>{if(trialContext||room)sceneChanged();enterNursery();});
      root.addEventListener('box:online-count',checkNursery);
      root.addEventListener('box:logout',resetSession);
      root.addEventListener('pagehide',resetSession);
    }
    enterNursery();return api;
  }
  const api={init,isPersonalSpirit,isFighter,formArt,follower,openSpirits,openMedicines,openIncubator,openAlbum,openGrowth,openTrial,openCourse,openTreasuryStorage,openTower,openMirror,openFriendPractice,openVisits,openGuide,startTutorial,openBattle,openGarage,openCard,onProfile,sceneChanged,close,refresh:()=>kind==='card'?loadCard():reloadSpirits(),get visible(){return !!layer;},get busy(){return busy;},get mode(){return kind;},get state(){return spiritState;}};
  root.BoxCompanions=api;
})(window);

/* Heroicons star image license (applies only to STAR_ICON above).
 * MIT License
 * Copyright (c) Tailwind Labs, Inc.
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
