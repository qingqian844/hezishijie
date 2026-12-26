// 创意杯获奖盒报列明每个奖项的一件装扮和 5,000 盒币。
// 本机另外评选。每组一份，由当时的导演在原班人员中确认一人。
(function(root){
 'use strict';
 const path='/api/creative-cup/honors';
 const prizes=[
  ['idea','最佳创意奖','cupTeacher','语文老师面具'],
  ['story','最佳故事奖','10102','扎士尼'],
  ['friendship','最友爱故事奖','10100','哈士奇']
 ];
 const angles=['正面','右前','右侧','右后','背面','左后','左侧','左前'];
 const nat=n=>Number.isSafeInteger(n)&&n>=0;
 const pos=n=>nat(n)&&n>0;
 const cash=n=>nat(n)&&n<=1000000000;
 const equal=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
 const request=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(s);
 const label=s=>typeof s==='string'&&s.trim()&&[...s].length<=16&&!/[\p{Cc}\p{Cf}\p{Cs}<>\u2028\u2029]/u.test(s);
 const el=(tag,cls='',text)=>{
  const n=document.createElement(tag);n.className=cls;if(text!==undefined)n.textContent=text;return n;
 };
 const wrap=(cls,...items)=>{const n=el('div',cls);n.append(...items);return n;};
 function create({api,where,here,bag}){
  const box=document.getElementById('honors');
  let cup,back,rows,selected,choice,pending,locked=false,stamp=0,job=0,dir=0,timer=null;
  const active=()=>here()&&box.open&&!!cup;
  const roleName=id=>id==='director'?'导演':cup.roles.find(r=>r.id===id)?.name;
  const current=()=>rows?.[selected];
  const inBag=(p,id)=>p?.inventory?.caps?.some(row=>String(row?.[0])===id);
  function button(id,text,fn,off=false,cls=''){
   const n=el('button',cls,text),tick=stamp;
   n.id=id;n.type='button';n.disabled=locked||off;
   n.onclick=()=>{if(active()&&stamp===tick&&!locked&&!n.disabled)fn();};
   return n;
  }

  function validSlip(r,a){
   return r?.action==='claim'&&r.id===a.team.id&&r.entry===a.entry&&r.category===a.category&&
    r.role===a.team.mine&&request(r.requestId)&&nat(r.at)&&pos(r.server)&&
    ['home','homeEarly','story1act1'].includes(r.scene)&&typeof r.yard==='string'&&r.yard&&
    r.hat===a.hat&&typeof r.kept==='boolean'&&r.coins===a.coins&&cash(r.balance)&&r.balance>=r.coins&&pos(r.revision);
  }
  function validAward(a,i){
   if(!a||!equal([a.category,a.award,a.hat,a.name],prizes[i])||a.coins!==5000||
      a.title!==null&&!label(a.title))return false;
   const t=a.team;
   if(!t)return t===null&&(a.title?pos(a.entry):a.entry===null);
   if(!pos(a.entry)||!pos(t.id)||!Array.isArray(t.roles)||t.roles.length<2||t.roles.length>5||
      t.roles[0]!=='director'||!t.roles.every(id=>roleName(id))||new Set(t.roles).size!==t.roles.length||
      !t.roles.includes(t.mine)||t.recipient!==null&&!t.roles.includes(t.recipient)||
      typeof t.paid!=='boolean'||t.paid&&!t.recipient)return false;
   return t.paid&&t.mine===t.recipient?validSlip(t.slip,a):t.slip===null;
  }
  function wallet(p,awards){
   const mine=awards.filter(a=>a.team?.slip);
   if(!mine.length)return p===undefined;
   if(!p||p.account!==where.account||p.scene!==where.scene||p.server!==where.server||
      (p.scene==='story1act1'?p.account:p.visitOwner||p.account)!==where.yard||
      !cash(p.coins)||!pos(p.revision)||!Array.isArray(p.inventory?.caps))return false;
   return mine.every(a=>{
    const slip=a.team.slip;
    return p.revision>slip.revision||p.revision===slip.revision&&p.coins===slip.balance&&(slip.kept||inBag(p,a.hat));
   });
  }
  function matches(r,b){
   const d=r?.honors,x=d?.awards;
   if(!d||!Object.keys(where).every(k=>where[k]===d[k])||!Array.isArray(x)||x.length!==3||
      !x.every(validAward)||!wallet(r.profile,x))return false;
   for(const ids of [x.filter(a=>a.entry).map(a=>a.entry),x.filter(a=>a.team).map(a=>a.team.id)]){
    if(new Set(ids).size!==ids.length)return false;
   }
   if(!b)return !r.receipt&&r.replayed===undefined;
   const a=x[selected],t=a.team,prior=current(),ack=r.receipt;
   if(!ack||typeof r.replayed!=='boolean'||!nat(ack.at)||ack.category!==a.category||
      !['id','entry','requestId','action','server','scene','yard'].every(k=>b[k]===ack[k])||
      !t||!prior?.team||t.id!==b.id||a.entry!==b.entry||t.mine!==prior.team.mine||
      !equal(t.roles,prior.team.roles))return false;
   if(b.action==='designate')return t.mine==='director'&&t.recipient===b.role&&ack.role===b.role;
   return t.mine===t.recipient&&t.paid&&validSlip(ack,a)&&equal(ack,t.slip);
  }

  function turn(step){
   dir=(dir+step+8)%8;
   for(const a of rows){
    const art=document.getElementById('honArt'+a.category);
    art.src='paint/'+a.hat+'-'+Math.min(dir,8-dir)+'.svg';
    art.className=dir>4?'honMirror':'';
    art.alt=a.name+' · '+angles[dir]+'补绘';
   }
   document.getElementById('honSide').textContent=angles[dir];
  }
  function card(a,i){
   const key='honCard'+a.category;
   const n=button(key,'',()=>{if(selected!==i){selected=i;choice='';show();document.getElementById(key)?.focus();}},false,'honCard '+a.category);
   n.setAttribute('aria-pressed',String(i===selected));
   const art=el('img'),stand=el('span','honStand');
   art.id='honArt'+a.category;stand.append(art);
   const result=a.title?'《'+a.title+'》':a.team?'第 '+a.entry+' 号 · 已撤展':'暂无公开作品';
   n.append(el('span','honRibbon',a.award),stand,el('span','honItem',a.name+' × 1'),
    el('span','honGold','5,000 盒币'),el('span','honTitle',result));
   if(a.team)n.append(el('span','honOurs','本组'));
   return n;
  }
  function details(){
   const a=current(),t=a.team,info=wrap('honDetail'),ops=wrap('honActions');
   const note=(title,body)=>{
    info.append(el('h3','',title),el('p','',body));
   };
   if(!t){
    note(a.title?'第 '+a.entry+' 号作品获奖':'本机评选 · '+a.award,
     a.title?'这场合演已获奖，只有当时的剧组成员能看领奖进度。':'合演谢幕、全组同意参赛，作品通过本机审核、开始展映后才可参评。');
   }else if(!t.recipient){
    if(t.mine==='director'){
     note('导演，请确认一位领奖人','从原班成员中选一人领取整份奖励。选定后不能更改。');
     const sel=el('select');sel.id='honRole';sel.setAttribute('aria-label','选择领奖人');
     for(const id of ['',...t.roles]){
      const o=el('option','',!id?'请选择':roleName(id)+(id===t.mine?'（我）':''));
      o.value=id;sel.append(o);
     }
     sel.value=choice;
     const go=button('honChoose','确认人选',()=>send('designate'),!choice,'gold'),tick=stamp;
     sel.onchange=()=>{
      if(active()&&!locked&&tick===stamp){
       choice=t.roles.includes(sel.value)?sel.value:'';
       go.disabled=!choice;
      }
     };
     ops.append(sel,go);
    }else note('你是本组的'+roleName(t.mine),'请等原导演在领奖台上选定一位成员。这里会自动更新。');
   }else if(t.slip){
    const p=api.getProfile(),s=t.slip;
    note('已领 5,000 盒币 · 领取后余额 '+s.balance.toLocaleString('zh-CN'),
     s.kept?'背包或跳蚤市场已有同款，已保留原装扮。':a.name+'已发到你的背包。');
    if(inBag(p,a.hat))ops.append(button('honBag','去背包试戴',()=>{if(inBag(api.getProfile(),a.hat))bag(a.hat);else load();},false,'teal'));
    else ops.append(el('strong','','当前不在背包中'));
   }else if(t.mine===t.recipient){
    note('请你代表剧组领奖','已有同款或正放在跳蚤市场时，保留原装扮，盒币照发。');
    ops.append(button('honClaim','领取本组奖励',()=>send('claim'),false,'gold'));
   }else{
    note('本组领奖人 · '+roleName(t.recipient),t.paid?'已领取，感谢大家一起演出！':'已确认人选，请这位成员从自己的工作本进来领取。');
   }
   return wrap('honDesk '+a.category,info,ops);
  }
  function show(message=''){
   stamp++;box.replaceChildren();
   const head=wrap('honHead',el('h2','','创意杯领奖台'),el('b','honLocal','本机评选'));
   if(rows&&!pending){
    const side=el('span');side.id='honSide';side.setAttribute('aria-live','polite');
    const left=button('honLeft','‹',()=>turn(-1)),right=button('honRight','›',()=>turn(1));
    left.setAttribute('aria-label','向左转');right.setAttribute('aria-label','向右转');
    head.append(wrap('honTurn',el('b','','转看奖品'),left,side,right),button('honRefresh','刷新',()=>load()));
   }
   head.append(button('honExit','回展映厅',()=>leave(true)));
   box.append(head);
   const note=el('p','honInfo',message);note.id='honInfo';note.setAttribute('role','status');
   if(!rows||pending){
    const waiting=wrap('honWait',note);
    if(!locked)waiting.append(pending?button('honRetry','核对原单',()=>load(pending),false,'gold'):
      button('honReload','重新读取',()=>load()));
    box.append(waiting);return;
   }
   if(!message)note.textContent='本机每个获奖组一份，由原导演指定一人领取。三件装扮均为本机补绘。';
   box.append(wrap('honCards',...rows.map(card)),details(),note);
   turn(0);
  }

  function send(action){
   const a=current(),t=a?.team;
   if(!active()||!t||locked||pending)return;
   const name=roleName(choice);
   if(action==='designate'&&!name)return;
   const what=a.name+'一件和 5,000 盒币';
   if(!root.confirm(action==='designate'?'确定由'+name+'领取'+what+'吗？选定后不能更改。':
     '确定领取'+what+'吗？每组一份，已有同款不重复发装扮。'))return;
   const {account:owner,scene,server,yard}=where;
   const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
   pending={action,id:t.id,entry:a.entry,owner,scene,server,yard,requestId,confirmed:true};
   if(action==='designate')pending.role=choice;
   load(pending);
  }
  function stop(){
   if(timer!==null)root.clearTimeout(timer);
   timer=null;
  }
  function poll(){
   stop();
   if(active()&&root.setTimeout&&!locked&&!pending)timer=root.setTimeout(()=>load(null,true),5000);
  }
  async function load(body=null,quiet=false){
   if(!active()||locked)return;
   stop();
   const id=++job,valid=()=>active()&&id===job;
   if(!quiet){locked=true;show(body?'正在核对领奖存单…':'正在查看本机评选…');}
   try{
    const r=await api.request(path+(body?'/action':''),{method:body?'POST':'GET',body:body||undefined,adoptProfile:false});
    if(!valid())return;
    if(!matches(r,body))throw Error('没有核对到对应的获奖记录。');
    const newer=r.profile&&r.profile.revision>api.getProfile().revision;
    if(newer)api.adopt(r.profile);
    if(!valid())return;
    const next=r.honors.awards;
    if(quiet&&!newer&&equal(rows,next)){poll();return;}
    const mine=next.findIndex(a=>a.team&&!a.team.paid),first=next.findIndex(a=>a.team);
    if(!rows)selected=mine>=0?mine:Math.max(0,first);
    else if(!current().team&&mine>=0&&!rows[mine].team)selected=mine;
    const t=next[selected].team;
    if(!t||t.recipient||current()?.team?.id!==t.id||!t.roles.includes(choice))choice='';
    rows=next;pending=null;locked=false;
    show(r.replayed?'已核对原单，奖励只会发一份。':body?.action==='designate'?'人选已确认。请由领奖人本人领取。':
      body?'领取成功。可在这里查看自己的领取记录。':'');
    poll();
   }catch(e){
    if(!valid())return;
    locked=false;
    if(!body||e.status>=400&&e.status<500){
     rows=pending=null;choice='';show(e.message||'暂时无法读取奖项，请稍后再试。');
    }else show('没有收到完整回信，请核对原单。');
   }
  }
  function leave(resume=false){
   const next=back;
   stop();stamp++;job++;locked=false;
   cup=rows=pending=back=null;selected=dir=0;choice='';
   box.replaceChildren();if(box.open)box.close();
   if(resume&&here())next?.();
  }
  function open(view,resume){
   if(box.open||!here())return;
   cup=view;back=resume;dir=selected=0;choice='';
   box.showModal();load();
  }
  box.oncancel=e=>{e.preventDefault();if(!locked)leave(true);};
  return {open,close:leave,get busy(){return locked;}};
 }
 root.CreativeHonors={create};
})(window);
