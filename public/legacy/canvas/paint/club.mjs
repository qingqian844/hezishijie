import {angles,states,clean,manuscript,same,orderKey} from './club-words.mjs?v=video-777';
import {verify} from './club-checks.mjs?v=video-777';

export function install(root){
  const host=root.parent,doc=root.document,$=id=>doc.getElementById(id);
  const dialog=$('filmClub'),open=$('filmOpen');
  if(!dialog||!open||host===root)return;
  const profile=()=>host.BoxAPI?.getProfile?.(),p=profile();
  if(!p?.account||p.scene!=='book')return;
  const owner=p.account,server=p.server;
  const tabs={home:'fcHome',write:'fcWrite',mine:'fcMine',selected:'fcBest'};
  const panes={home:'fcWelcome',write:'fcEditor',mine:'fcShelf',selected:'fcShelf',detail:'fcDetail'};
  const prompts={feeling:'fcFeeling',pace:'fcPace',idea:'fcIdea'};
  const title=$('fcTitle'),text=$('fcText'),session=new AbortController();
  const {signal}=session;
  let busy=null,ask=null,club=null,shelf='mine',page=1,screen='',angle='feeling',entry=null,missing=null,stale=false;
  const here=()=>!signal.aborted&&profile()?.account===owner&&profile()?.scene==='book'&&
    profile()?.server===server&&host.BoxScenes?.current==='book';
  const body=(action,values)=>({action,owner,server,...values});
  const note=(s,error=false)=>{
    $('fcNotice').textContent=s;
    $('fcNotice').classList.toggle('fc-error',error);
  };
  const current=()=>title.value.trim()||text.value.trim()?{angle,title:clean(title.value),text:clean(text.value)}:null;
  const changed=()=>screen==='write'&&club&&!same(current(),club.draft);
  const active=()=>dialog.open&&here()&&!ask&&!busy;
  function lock(){
    const inspect=!!ask||!!busy;
    for(const id of ['fcTabs','fcPage'])$(id).inert=inspect||!!missing;
    $('fcExit').disabled=!!ask;
    $('fcCheck').hidden=!missing;$('fcCheck').disabled=inspect;
    dialog.setAttribute('aria-busy',String(!!busy));
  }
  function stage(name){
    screen=name;
    for(const k of new Set(Object.values(panes)))$(k).hidden=k!==panes[name];
    for(const [k,id] of Object.entries(tabs))$(id).setAttribute('aria-pressed',String(k===(name==='detail'?shelf:name)));
    note('');
  }
  function cancel(){
    const prior=ask?.focus;ask=null;$('fcAsk').hidden=true;
    $('fcAgree').checked=false;$('fcOriginal').hidden=true;
    $('fcPreviewTitle').textContent=$('fcPreviewText').textContent='';
    lock();prior?.focus();
  }
  function question(label,why,yes,next,preview=null){
    if(!active()||missing)return;
    ask={next,preview,focus:doc.activeElement};
    $('fcQuestion').textContent=label;$('fcExplain').textContent=why;
    $('fcPreview').hidden=!preview;$('fcOriginal').hidden=!preview;
    if(preview){
      $('fcPreviewTitle').textContent=preview.title;
      $('fcPreviewText').textContent=preview.text;$('fcPreview').scrollTop=0;
    }
    $('fcAgree').checked=false;$('fcYes').disabled=!!preview;$('fcYes').textContent=yes;
    $('fcAsk').hidden=false;lock();$('fcNo').focus();
  }
  $('fcNo').onclick=cancel;
  $('fcAgree').onchange=()=>{$('fcYes').disabled=!!ask?.preview&&!$('fcAgree').checked;};
  $('fcYes').onclick=()=>{
    if(!ask||busy||!here()||ask.preview&&!$('fcAgree').checked)return;
    const next=ask.next;cancel();next();
  };
  function reset(){
    busy?.abort();busy=null;missing=null;stale=false;entry=null;club=null;screen='';
    cancel();title.value=text.value='';
    $('fcCards').replaceChildren();
    for(const id of ['fcHeadline','fcContent','fcPreviewTitle','fcPreviewText','fcNotice','fcStatus','fcAbout','fcMember'])$(id).textContent='';
    $('fcRemove').onclick=null;
  }
  function close(){
    if(!dialog.open)return;
    reset();dialog.close();open.focus();
  }
  function leave(next=close){
    if(ask){cancel();return;}
    if(changed())question('放下没保存的改动？','只保留最后一次保存的私稿。已投的影评不会改变。','放下稿纸',next);
    else next();
  }
  async function request(b,apply,before=null){
    if(!active()||missing&&b.action!=='filmCheck')return;
    const job=new AbortController();busy=job;lock();note('正在核对观影团记录…');
    let response;
    try{
      response=await root.BoxAPI.request('/api/story/action',{method:'POST',body:b,signal:job.signal,adoptProfile:false});
      if(busy!==job)return;
      if(!here()){close();return;}
      if(!verify(b,response,before))throw Error('记录不符');
    }catch(error){
      if(busy!==job)return;
      if(!here()){close();return;}
      if(!error.status&&['filmSend','filmWithdraw'].includes(b.action)){
        missing={requestId:b.requestId,id:b.id||null,withdraw:b.action==='filmWithdraw'};
        if(missing.withdraw){
          $('fcStatus').textContent='撤回待核对';
          $('fcAbout').textContent='还不知道这篇影评是否已撤回。请点下方「核对原单」。';
        }else $('fcDraftState').textContent='投稿待核对';
      }
      if(['filmSave','filmErase'].includes(b.action)&&(!error.status||error.status===409)){
        stale=true;sync();
      }
      note(missing?'回信未核对。只查原单，不会重发。':stale?'私稿有变化，请重读后再操作。':
        error.status?error.message:'没有核对到本次结果。请重新打开对应栏目。',true);
      return;
    }finally{
      if(busy===job){busy=null;lock();}
    }
    if(dialog.open&&here())apply(response);
  }
  function home(){
    stage('home');
    $('fcMember').textContent=club?'第 '+club.station+' 站 · 已加入':'欢迎参加';
    $('fcJoin').textContent=club?'去写影评':'加入观影团';
    note(club?'本机观影团 · '+(club.receipt?'上次稿件'+states[club.receipt.state]:club.draft?'已存一份私稿':'可以开始写了'):
      '不加入也可以读优秀影评。');
  }
  function load(edit=false){
    request(body('filmOpen'),r=>{
      club=r.club;stale=false;
      if(edit&&club)compose();
      else{home();if(edit)note('请先阅读约定，点「加入观影团」。');}
    });
  }
  open.onclick=()=>{
    if(!here()||dialog.open||!$('busy').hidden||!$('check').hidden||$('controls').inert)return;
    reset();home();dialog.showModal();load();
  };
  $('fcHome').onclick=()=>leave(()=>load());
  $('fcWrite').onclick=()=>leave(()=>load(true));
  $('fcMine').onclick=()=>leave(()=>list('mine'));
  $('fcBest').onclick=()=>leave(()=>list('selected'));
  $('fcRead').onclick=()=>list('selected');
  $('fcExit').onclick=()=>leave();
  $('fcJoin').onclick=()=>{
    if(club){load(true);return;}
    question('加入本机观影团？','只在本机记下参加状态，不收费，不改变密使身份。加入后仍须自己确认每一次投稿。','确认加入',()=>
      request(body('filmJoin',{confirmed:true}),r=>{
        club=r.club;compose();note('已加入本机观影团。请用自己的话，写下看完电影后的想法。');
      }));
  };
  function compose(){
    entry=null;stage('write');stale=false;
    const c=club.draft;angle=c?.angle||'feeling';title.value=c?.title||'';text.value=c?.text||'';
    text.scrollTop=0;sync();
    const o=club.receipt;
    note(o?'第 '+o.station+' 站投稿 · '+states[o.state]+(o.state==='withdrawn'?'。想再投，请重新保存。':'。可到「我的投稿」查看。'):
      c?'已读回自己的私稿，修改后请先保存。':'换个角度试试看。灵感提示不会进入稿件。');
  }
  function sync(){
    if(!club||screen!=='write')return;
    for(const [k,id] of Object.entries(prompts))$(id).setAttribute('aria-pressed',String(k===angle));
    $('fcHint').textContent=angles[angle][1];
    const value=current(),changedNow=changed(),state=club.receipt?.state;
    $('fcCount').textContent='标题 '+[...clean(title.value)].length+' / 24　正文 '+[...clean(text.value)].length+' / 320';
    $('fcDraftState').textContent=changedNow?'私稿 · 有新改动':state?'私稿 · '+states[state]:club.draft?'私稿已保存':'写一份私稿';
    $('fcSave').disabled=stale||!value||!changedNow&&state!=='withdrawn';
    $('fcErase').disabled=stale||!club.draft;
    $('fcSend').disabled=stale||!club.draft||changedNow||!!state;
    $('fcSend').textContent=state&&!changedNow&&state!=='withdrawn'?'已投稿':'预览投稿';
  }
  function edited(){
    sync();if(!stale)note('只写自己的观点，不要摘录台词、附上链接或留下个人信息。');
  }
  title.oninput=text.oninput=edited;
  for(const [k,id] of Object.entries(prompts))$(id).onclick=()=>{angle=k;edited();};
  $('fcReload').onclick=()=>leave(()=>load(true));
  $('fcSave').onclick=()=>{
    if(screen!=='write'||!club||stale||!changed()&&club.receipt?.state!=='withdrawn')return;
    const content=manuscript(current());
    if(!content)return note('标题最多 24 字，正文最多 320 字。请勿填写网址、联系方式或特殊符号。',true);
    const save=()=>request(body('filmSave',{version:club.version,content}),r=>{
      club=r.club;compose();note('私稿已保存，只有自己能读。本次保存不会投稿。');
    },club);
    if(club.draft)question('更新本机私稿？','替换观影团上次保存的私稿。已送出的文稿不会一同变更。','更新私稿',save);
    else save();
  };
  $('fcErase').onclick=()=>{
    if(!club?.draft||stale)return;
    question('删除自己的私稿？','当前纸上的字和观影团私稿会一起清空。已投出的影评不会撤回。','删除私稿',()=>
      request(body('filmErase',{version:club.version,confirmed:true}),r=>{club=r.club;compose();note('私稿已删除。');},club));
  };
  $('fcSend').onclick=()=>{
    if(!club?.draft||stale||changed()||club.receipt)return;
    const content=manuscript(club.draft,true);
    if(!content)return note('原创影评需标题 1～24 字、正文 12～320 字，标题与正文都应有文字或数字。',true);
    const b=body('filmSend',{version:club.version,requestId:orderKey(club.version),content,confirmed:true,original:true});
    question('投稿前再读一次','这篇短评会交给本机编辑匿名审核。通过初审后还要选登，入选才会公开。','确认投稿',()=>
      request(b,r=>{
        club={...club,receipt:r.receipt};
        page=1;shelf='mine';read({id:r.receipt.id,content:r.content,receipt:r.receipt});
        note(r.replayed?'已找到原投稿。':'已交本机编辑审阅。私稿仍为自己保留。');
      },club),content);
  };

  const info={
    pending:'编辑还在匿名审稿。其他读者现在看不到这篇影评。',
    approved:'已经通过初审，正在等编辑选登。目前仅自己可读。',
    selected:'这篇稿件已在优秀影评里匿名展出。撤回后会从两个栏目同时移除。',
    rejected:'这篇稿件没有进入展厅。可以修改私稿，重新保存后再投。'
  };
  function part(tag,value){
    const el=doc.createElement(tag);el.textContent=value;return el;
  }
  function list(book,index=1){
    const mine=book==='mine';
    request(body('filmList',{shelf:book,page:index}),r=>{
      shelf=book;page=r.page;entry=null;stage(book);
      $('fcLabel').textContent=mine?'我的观影团投稿':'优秀影评欣赏';
      $('fcCards').replaceChildren();
      $('fcEmpty').hidden=!!r.works.length;
      $('fcEmpty').textContent=mine?'还没有短评。先到「写影评」保存私稿，再主动投稿。':'这里还没有本机编辑选登的影评。';
      for(const card of r.works){
        const b=part('button','');b.type='button';
        b.append(part('small',angles[card.angle][0]),part('strong',card.title),
          part('span',mine?states[card.receipt.state]:'匿名影评 · 点开读'));
        b.onclick=()=>{
          if(screen!==book||!$('fcCards').contains(b))return;
          request(body('filmView',{shelf:book,id:card.id}),data=>read(data.work),card);
        };
        $('fcCards').append(b);
      }
      $('fcPrev').disabled=page===1;$('fcNext').disabled=page===r.pages;
      $('fcIndex').textContent=page+' / '+r.pages;
      note(mine?'本机每人每天可投 8 次，可保留 12 篇。私稿另存。':'本机编辑选登 · 这里只展示文字，不显示作者资料。');
    });
  }
  $('fcPrev').onclick=()=>list(shelf,page-1);
  $('fcNext').onclick=()=>list(shelf,page+1);
  $('fcBack').onclick=()=>list(shelf,page);
  function read(w){
    stage('detail');entry=w;
    const mine=shelf==='mine',o=w.receipt;
    $('fcHeadline').textContent=w.content.title;$('fcContent').textContent=w.content.text;
    $('fcAngle').textContent=angles[w.content.angle][0]+' · '+(mine?'我的影评':'优秀影评');
    $('fcHeadline').parentElement.scrollTop=0;
    $('fcStatus').textContent=mine?states[o.state]:'匿名选登';
    $('fcAbout').textContent=mine?info[o.state]:'这是本机观影团的原创观点。读完后，可以回去看看其他短评。';
    $('fcRemove').hidden=!mine;$('fcRemove').onclick=null;
    if(mine){
      note('第 '+o.station+' 站投稿 · 本机影评');
      $('fcRemove').onclick=()=>{
        if(entry!==w||screen!=='detail'||shelf!=='mine')return;
        question('撤回这篇影评？','撤回会从自己的投稿和优秀影评中移除，无法恢复。已保存的私稿不受影响。','确认撤回',()=>
          request(body('filmWithdraw',{id:w.id,requestId:o.requestId,confirmed:true}),r=>removed(r.receipt),o));
      };
    }
  }
  function removed(o){
    if(club&&o.requestId===orderKey(club.version))club={...club,receipt:o};
    entry=null;home();note('已撤回这篇影评。保留的私稿仍可自己处理。');
  }
  $('fcCheck').onclick=()=>{
    if(!missing)return;
    const pending=missing;
    request(body('filmCheck',{requestId:pending.requestId}),r=>{
      const o=r.receipt;
      missing=null;lock();
      if(!o){
        if(pending.withdraw)home();else sync();
        note('没有查到原单，请重新打开「我的投稿」核对。',true);return;
      }
      if(club&&orderKey(club.version)===o.requestId)club={...club,receipt:o};
      if(o.state==='withdrawn'){removed(o);return;}
      if(pending.withdraw){home();note('原稿仍在，请重新打开「我的投稿」查看。');return;}
      sync();note('已核对第 '+o.station+' 站的原单 · '+states[o.state]+'。可到「我的投稿」查看。');
    },pending);
  };
  dialog.oncancel=e=>{e.preventDefault();leave();};
  root.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||!dialog.open)return;
    e.stopImmediatePropagation();e.preventDefault();if(!e.repeat&&!e.isComposing)leave();
  },{capture:true,signal});
  for(const event of ['box:profile','box:scenechanged','box:logout']){
    host.addEventListener(event,()=>{if(event==='box:logout'||!here())close();},{signal});
  }
  root.addEventListener('pagehide',()=>{close();session.abort();},{once:true});
  open.hidden=false;
}
if(typeof window!=='undefined')install(window);
