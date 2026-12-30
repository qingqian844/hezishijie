// 2012-12-06 盒报 73 记有六次颠球、八八七材料和带球这条路线。
// 训练册样本与选招是本机练习，不推断原版掉率、价格或材料扣除。
const kit=[['71000017','丫丫棍',8],['71000023','丝线',8],['71000024','布料',7]];
const number=n=>Number.isSafeInteger(n)&&n>=0;
const ticket=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const session=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const request=x=>typeof x==='string'&&/^[\w-]{8,80}$/.test(x);
const place=(v,p)=>!!v&&!!p&&v.owner===p.account&&v.server===p.server&&v.scene===p.scene;
const order=['top','left','right','bottom'],hat='10315';
const stage=v=>v.juggles<6?'juggle':!v.unlocked?'collect':v.dribbles<3?'dribble':
  !v.assembled?'assemble':v.stops<3?'stop':'done';
function hatOK(book,v,p){
  const current=Array.isArray(book.hats)&&book.hats.find(h=>h?.id===hat);
  return ['locked','ready','reserved','owned','claimed'].includes(v.hatStatus)&&current?.status===v.hatStatus&&
    Array.isArray(p.inventory?.caps)&&
    (v.hatStatus==='owned')===p.inventory.caps.some(row=>Array.isArray(row)&&String(row[0])===hat);
}
const receiptOK=(r,owner)=>r?.owner===owner&&number(r.at)&&number(r.serial)&&r.serial>0&&
  request(r.requestId)&&ticket(r.ticket)&&typeof r.scene==='string'&&number(r.server)&&r.server>0&&r.server<=120&&
  (r.op==='begin'?r.result==='began':r.op==='finish'?['retry','correct','sample','enough'].includes(r.result):
   r.op==='cancel'?r.result==='cancelled':r.op==='unlock'?r.result==='unlocked':
   r.op==='assemble'&&r.result==='assembled'&&r.hatId===hat&&typeof r.awarded==='boolean'&&
   (session(r.hatReceiptId)||r.awarded===false&&r.hatReceiptId===null));
export function validDebut(book,p){
  const v=book?.debut,courses=Array.isArray(book?.careers)&&book.careers.find(c=>c?.id==='football')?.courses;
  const old=Array.isArray(courses)&&courses.find(c=>c?.id==='football-juggle');
  if(!place(v,p)||!p.account||book.owner?.account!==v.owner||v.version!==2||!hatOK(book,v,p)||!number(v.serial)||!ticket(v.ticket)||
     v.public!==(!p.visitOwner&&p.visitTeamId==null)||!number(v.juggles)||v.juggles>6||old?.completed!==v.juggles||
     typeof v.unlocked!=='boolean'||v.unlocked&&v.juggles<6||!number(v.dribbles)||v.dribbles>3||
     v.dribbles&&!v.unlocked||typeof v.assembled!=='boolean'||v.assembled&&v.dribbles<3||
     !number(v.stops)||v.stops>3||v.stops&&!v.assembled||v.stage!==stage(v)||!Array.isArray(v.materials)||v.materials.length!==3||
     !Array.isArray(p.inventory?.items))return false;
  if(!kit.every(([id,name,need],i)=>{
    const m=v.materials[i];
    const count=p.inventory.items.filter(r=>Array.isArray(r)&&String(r[1])===id).length;
    return m?.id===id&&m.name===name&&m.need===need&&m.bag===count&&number(m.samples)&&m.samples<=need&&
      m.missing===Math.max(0,need-count-m.samples);
  }))return false;
  if(v.serial===0?v.last!==null:!receiptOK(v.last,v.owner)||v.last.serial!==v.serial)return false;
  const a=v.active;
  if(a===null)return true;
  if(!session(a?.id)||!number(a.index)||!number(a.startedAt)||a.readyAt!==a.startedAt+8000||
     a.courseId!=='football-'+a.kind||!Array.isArray(a.choices))return false;
  if(a.kind==='juggle')return v.stage==='collect'&&a.index===v.materials.reduce((n,m)=>n+m.samples,0)%6&&
    v.materials.some(m=>m.id===a.materialId)&&a.choices.length===0&&a.question==='';
  return ['dribble','stop'].includes(a.kind)&&v.stage===a.kind&&
    a.index===(a.kind==='stop'?v.stops:v.dribbles)&&a.materialId===null&&
    typeof a.question==='string'&&a.question.length>0&&a.choices.length===3&&
    a.choices.every(x=>typeof x==='string'&&x.length>0)&&new Set(a.choices).size===3;
}
export function validResult(data,body,before){
  const r=data?.receipt,v=data?.professions?.debut;
  if(!validDebut(data?.professions,data?.profile)||!place(before,data.profile)||
     body?.action!=='debut'||body.owner!==before.owner||!number(data.serverTime)||
     typeof data.replayed!=='boolean'||!receiptOK(r,before.owner)||!place(r,data.profile)||
     r.requestId!==body.requestId||r.op!==body.op||r.ticket!==body.ticket||r.ticket!==before.ticket||
     r.serial!==before.serial+1||v.serial!==r.serial||v.ticket===body.ticket||typeof data.message!=='string'||
     !Object.keys(r).every(k=>r[k]===v.last?.[k])||Object.keys(v.last).length!==Object.keys(r).length)return false;
  const a=body.op==='begin'?v.active:before.active;
  const plus=r.result==='sample'?a?.materialId:null;
  if(v.juggles!==before.juggles||v.unlocked!==(before.unlocked||r.result==='unlocked')||
    v.dribbles!==before.dribbles+Number(r.result==='correct'&&r.kind==='dribble')||
    v.assembled!==(before.assembled||r.result==='assembled')||
    v.stops!==before.stops+Number(r.result==='correct'&&r.kind==='stop')||
    v.materials.some((m,i)=>m.samples!==before.materials[i].samples+Number(m.id===plus)))return false;
  if(body.op==='assemble'){
    const fresh=before.hatStatus==='ready';
    return before.stage==='assemble'&&!before.active&&!v.active&&v.stage==='stop'&&body.confirmed===true&&
      body.hatId===hat&&Array.isArray(body.parts)&&body.parts.length===order.length&&
      order.every((part,i)=>part===body.parts[i])&&['ready','owned','claimed'].includes(before.hatStatus)&&
      r.awarded===fresh&&v.hatStatus===(fresh?'owned':before.hatStatus)&&
      (before.hatStatus!=='claimed'||session(r.hatReceiptId));
  }
  if(body.op==='unlock')return body.confirmed===true&&Array.isArray(body.materials)&&body.materials.length===3&&
    kit.every(([id,,need],i)=>body.materials[i]?.[0]===id&&body.materials[i]?.[1]===need)&&
    !before.active&&!v.active&&v.stage==='dribble'&&!before.unlocked&&before.materials.every(m=>!m.missing);
  if(!a||r.sessionId!==a.id||r.kind!==a.kind||r.index!==a.index||r.materialId!==a.materialId)return false;
  if(body.op==='begin')return !before.active&&a.kind===body.kind&&a.materialId===(body.materialId??null);
  if(body.sessionId!==a.id)return false;
  if(body.op==='cancel')return !v.active;
  if(a.readyAt>r.at||r.choice!==body.choice)return false;
  if(a.kind==='juggle')return !v.active&&['sample','enough'].includes(r.result);
  return r.result==='retry'?v.active?.id===a.id&&v.active.readyAt===a.readyAt:r.result==='correct'&&!v.active;
}

// Every button belongs to one live rendering. A lost reply uses the same order.
export function createDebut(host){
  const {root,panel,make,button,live,current,profile,now,accept,course,footballStage}=host;
  let working=false,unanswered=null,message='',problem=false,confirm=false,clock=null,round=0,painted='';
  const room=()=>root.BoxOnline?.room;
  const ready=v=>!root.BoxOnline||!!(root.BoxOnline.ready&&room()?.server===v.server&&room().scene===v.scene);
  function control(parent,cls,text,fn,disabled=false,label=text){
    const mark=round,btn=button('debut-btn '+cls,label,()=>{
      if(!working&&mark===round&&!btn.disabled&&panel.contains(btn)&&live())fn();
    });
    btn.textContent=text;btn.disabled=working||disabled;parent.append(btn);return btn;
  }
  function status(text,error=false){message=text;problem=error;draw(true);}
  async function submit(op,fields={},retry=false){
    if(working||!live())return;
    const old=current().debut;
    if(op&&!ready(old))return status('等本站连好后再试。',true);
    const body=op?retry?unanswered:{action:'debut',op,owner:old.owner,ticket:old.ticket,
      requestId:root.crypto.randomUUID(),...fields}:null;
    if(op&&!body)return;
    working=true;confirm=false;problem=false;message=op?'正在核对本次训练…':'正在读取训练册…';draw(true);
    try{
      const data=body?await root.BoxAPI.request('/api/professions/action',{method:'POST',body,adoptProfile:false}):
        await root.BoxAPI.request('/api/professions',{adoptProfile:false});
      if(!live())return;
      if(!validDebut(data?.professions,data?.profile)||!place(data.professions.debut,profile())||
        !number(data.serverTime)||data.profile.revision<profile().revision||
        body&&!validResult(data,body,old))throw Error('未核对上本次回单');
      const checked=!!unanswered&&data.professions.debut.last?.requestId===unanswered.requestId;
      unanswered=null;
      message=(checked||data.replayed?'已核对原单。':'')+(body?data.message:'已刷新训练册。');
      problem=data.receipt?.result==='retry';
      accept(data);
    }catch(e){
      if(!live())return;
      problem=true;
      if(body&&!(e.status>=400&&e.status<500)){
        unanswered=body;message='未确认结果，请核对原单或刷新训练册。';
      }else message=e.message||'暂时无法读取训练册。';
    }finally{
      working=false;
      if(live())draw(true);
    }
  }

  function draw(force=false){
    if(!live())return;
    const book=current(),v=book.debut;
    const key=JSON.stringify([v,book.active?.id,profile().scene,profile().server,profile().inventory?.items?.length]);
    if(!force&&key===painted)return;
    painted=key;round++;clock=null;
    const focus=root.document?.activeElement?.getAttribute?.('aria-label');
    panel.replaceChildren();panel.className='prof-panel prof-debut';panel.setAttribute('aria-label','足球小将首发训练册');
    panel.append(make('h2','prof-title-ribbon','足球小将 · 首发训练册'));
    const close=button('prof-close','关闭首发训练册',()=>{if(live()&&!working&&panel.contains(close))host.close();});
    close.disabled=working;panel.append(close);
    const route=make('div','debut-route'),field=make('div','debut-field'),foot=make('div','debut-foot');
    panel.append(route,field,foot);
    let hint='';
    if(validDebut(book,profile())){
      const enough=v.materials.every(m=>!m.missing);
      const parts=[['颠球',v.juggles,6],['材料',v.materials.reduce((n,m)=>n+m.need-m.missing,0),23],['带球',v.dribbles,3],
        ['拼帽',Number(v.assembled),1],['停球',v.stops,3]];
      for(const [i,[name,have,goal]] of parts.entries()){
        const done=i===1?v.unlocked:have===goal;
        const step=make('span','debut-milestone',(done?'✓ ':'')+name+' '+(i===1&&done?'已解锁':have+' / '+goal));
        step.dataset.done=String(done);route.append(step);
      }
      if(unanswered){
        field.append(make('h3','','这张训练单还没核对完'),make('p','','核对时只查原来那一次，换站后请刷新。'));
        control(field,'take','核对原单',()=>submit(unanswered.op,{},true));
      }else if(!v.public){
        field.append(make('h3','','请到公共场景再练习'),make('p','','先离开拜访的小家或队伍场景，当前记录会保留。'));
      }else if(book.active){
        field.append(make('h3','','正在学习普通职业课程'),make('p','','先完成或暂停那一课。'));
        if(v.active)control(field,'quiet','取消本段练习',()=>submit('cancel',{sessionId:v.active.id}));
      }else if(v.active)hint=practice(field,v);
      else if(v.stage==='collect')hint=collect(field,v,enough);
      else if(v.stage==='assemble')hint=tango(field,v);
      else if(v.stage==='dribble'||v.stage==='stop')hint=drill(field,v);
      else hint=opening(field,v);
    }else field.append(make('h3','','训练册与当前背包没有对上'),make('p','','请刷新，核对本人的课程和材料。'));
    control(foot,'back','回足球小将',host.back);
    const note=make('p','debut-message',message||hint);
    if(clock)clock.note=note;
    note.dataset.issue=String(problem);note.setAttribute('role','status');foot.append(note);
    control(foot,'quiet','刷新训练册',()=>submit(null));
    tick();
    if(focus)[...panel.querySelectorAll('button')].find(b=>!b.disabled&&b.getAttribute('aria-label')===focus)?.focus({preventScroll:true});
  }

  function split(field,kind,index,active=null){
    field.className+=' split';
    const row=course('football-'+kind),clip=row.lessons[index];
    const frame=make('div','debut-pitch'),screen=make('div','debut-screen'),side=make('section','debut-side');
    const running=!!active&&now()<active.readyAt;
    footballStage(screen,row,running,index,active?Math.max(0,now()-active.startedAt):0);
    const tag=screen.querySelector('.prof-drill-name');
    if(tag)tag.textContent=clip.title;
    frame.append(screen);field.append(frame,side);
    return {clip,screen,frame,side};
  }
  function opening(field,v){
    const first=v.stage==='juggle',kind=first?'juggle':'stop';
    const {side}=split(field,kind,first?v.juggles:2);
    side.append(make('h3','',first?'先学会颠球':'停球三招都练成了'),
      make('p','',first?'回足球小将看完六节颠球课。学过的节数会直接记在这里。':'脚内侧停球、脚底停球、向外领球。首发训练全部完成。'),
      make('p','small',first?'接着集齐丫丫棍 8 根、丝线 8 份、布料 7 份，解锁带球。':'原来的课程进度和职业帽领取记录仍然保留。'));
    if(first)control(side,'take',v.juggles?'继续学颠球':'去学颠球',host.juggle);
    else{
      control(side,'take','查看原有课程',host.back);
      control(side,'quiet','查看职业帽架',host.rack);
    }
    return first?'原课每节按原规则消耗活力。复练不扣活力。':'首发训练册里的动作和原课程分别记录。';
  }
  function collect(field,v,enough){
    field.className+=' stock';
    const head=make('div','debut-material header');
    for(const t of ['材料','背包实物','训练册样本','还缺','复练颠球'])head.append(make('span','',t));
    field.append(head);
    for(const m of v.materials){
      const row=make('div','debut-material'),name=make('b','debut-item');
      row.dataset.id=m.id;row.dataset.full=String(!m.missing);
      const art=make('i','debut-art');art.setAttribute('aria-hidden','true');
      name.append(art,make('span','',m.name+' × '+m.need));
      row.append(name,make('span','bag',m.bag),make('span','sample',m.samples),make('b','missing',m.missing||'齐了'));
      control(row,'practice',m.missing?'复练补一份':'已足够',()=>submit('begin',{kind:'juggle',materialId:m.id}),
        !m.missing||confirm,'复练补'+m.name);
      field.append(row);
    }
    const bar=make('div','debut-actions');
    if(confirm){
      bar.append(make('b','','丫丫棍 8、丝线 8、布料 7，保留全部实物。'));
      control(bar,'quiet','再想想',()=>{confirm=false;status('');});
      control(bar,'take','确认解锁带球',()=>submit('unlock',{confirmed:true,materials:kit.map(([id,,need])=>[id,need])}));
    }else{
      control(bar,'quiet','去车站修垃圾箱',host.station);
      bar.append(make('b','','修理可得丫丫棍。复练只记样本，不放入背包。'));
      control(bar,'take','核对材料',()=>{confirm=true;status('请核对三样材料的数量。');},!enough);
    }
    field.append(bar);
    return '这里用足球课的布料对应棉布。家装棉布不计入。';
  }
  // 盒报提到先打造探戈12，四片试拼是本机交互。只在确认时使用原职业帽领取权。
  let pattern='',count=0;
  function tango(field,v){
    if(pattern!==v.ticket){pattern=v.ticket;count=0;}
    const names={top:'上片',left:'左片',right:'右片',bottom:'下片'};
    const fresh=v.hatStatus==='ready',reserved=v.hatStatus==='reserved',full=count===4;
    const blocked=reserved||v.hatStatus==='locked';
    const policy=reserved?'探戈12正在跳蚤市场托管，取回后请刷新。':
      blocked?'请先完成原课的六节颠球。':
      fresh?'免费打造一顶探戈12，送进背包。保留材料，不会自动戴帽。':
      v.hatStatus==='owned'?'背包里已有探戈12，只记试拼，不再发帽。':'探戈12以前领过了，只记试拼，不再发帽。';
    const next=full?'帽样拼好了':('第 '+(count+1)+' 步，装'+names[order[count]]);
    field.className+=' tango';
    const desk=make('section','tango-desk'),board=make('div','tango-board'),side=make('section','debut-side');
    board.setAttribute('role','img');board.setAttribute('aria-label','探戈12已拼好 '+count+' 片');
    function shape(part,on){
      const out=make('i','tango-patch');
      out.dataset.part=part;out.dataset.on=String(on);out.setAttribute('aria-hidden','true');return out;
    }
    order.forEach((part,i)=>board.append(shape(part,i<count)));
    desk.append(make('h3','','探戈12　·　'+count+' / 4'),board,make('b','tango-guide',next));
    field.append(desk,side);
    if(full){
      side.append(make('h3','','确认拼装探戈12？'),make('p','small',policy));
      control(side,'take',fresh?'确认免费打造':'确认完成试拼',
        ()=>submit('assemble',{hatId:hat,parts:[...order],confirmed:true}),blocked);
      control(side,'quiet','再想想',()=>{count=0;status('没有提交，四片可以重新拼。');});
    }else{
      side.append(make('h3','','按上、左、右、下拼帽'),make('p','small',policy));
      const tiles=make('div','tango-tiles');
      for(const part of ['right','bottom','left','top']){
        const used=order.indexOf(part)<count;
        const tile=control(tiles,'tango-piece',names[part],()=>{
          if(order[count]!==part)return status('这片还放不上，先拼'+names[order[count]]+'。',true);
          count++;
          status(count===4?'四片齐了。请先核对帽子和领取情况。':names[part]+'装好了，接着拼'+names[order[count]]+'。');
        },used||blocked,'拼探戈12'+names[part]);
        tile.dataset.placed=String(used);
        tile.append(shape(part,true));
      }
      side.append(tiles);
      control(side,'quiet','退回上一步',()=>{count--;status('已经退回一片。');},count===0);
    }
    return '先试拼四片，确认后才能练停球。';
  }
  function drill(field,v){
    const kind=v.stage,stop=kind==='stop',index=stop?v.stops:v.dribbles;
    const {clip,side}=split(field,kind,index);
    side.append(make('h3','',clip.title),make('p','',clip.caption.split('：').at(-1)),
      make('p','small','看完 8 秒示范后，选一个合适的动作。选错了可以再试。'));
    control(side,'take',(stop?'学停球第 ':'学带球第 ')+(index+1)+' 招',()=>submit('begin',{kind}));
    return '本机实习共三招，完成后记入训练册。';
  }

  function practice(field,v){
    const a=v.active,solo=a.kind==='juggle',{clip,side,screen,frame}=split(field,a.kind,a.index,a);
    const timer=make('b','debut-time'),strip=make('i','debut-strip'),stops=[];
    frame.append(timer,strip);
    let cue=null;
    if(solo){
      const m=v.materials.find(row=>row.id===a.materialId);
      const result=make('p','debut-touch','球落到头顶时点一下，试试你的节奏。');
      const seen=new Set();
      cue=control(frame,'debut-tap','跟着颠球',()=>{
        const elapsed=now()-a.startedAt;
        if(elapsed>=8000)return;
        const beat=Math.round(elapsed/1200);
        if(Math.abs(elapsed-1200*beat)>265){
          result.textContent='再等球落低些。接到 '+seen.size+' 次';
        }else if(!seen.has(beat)){
          seen.add(beat);result.textContent='接住啦！共 '+seen.size+' 次';
        }
      });
      side.append(make('h3','',clip.title),make('p','',clip.caption.split('：').at(-1)),result);
      stops.push(control(side,'take','记下'+m.name+'样本',()=>submit('finish',{sessionId:a.id}),true));
    }else{
      side.append(make('h3','debut-question',a.question));
      for(const [choice,value] of a.choices.entries())
        stops.push(control(side,'choice',value,()=>submit('finish',{sessionId:a.id,choice}),true));
    }
    control(side,'quiet','取消本段练习',()=>submit('cancel',{sessionId:a.id}));
    clock={a,timer,strip,stops,cue,stage:screen.querySelector('.prof-football-stage')};
    return solo?'跟球只练节奏。示范结束后，点按钮记一份样本。':'看完示范再选招，选错可重选。';
  }
  function tick(){
    if(!clock||!live())return;
    const {a,timer,strip,stops,cue,stage}=clock;
    const remain=Math.max(0,a.readyAt-now());
    timer.textContent=remain?'还剩 '+Math.ceil(remain/1000)+' 秒':'示范结束';
    strip.style.width=(100-Math.min(100,remain/80))+'%';
    for(const btn of stops)btn.disabled=working||remain>0;
    if(!remain&&clock.note&&!working&&!problem&&(!message||message.startsWith('请看「'))){
      const text=cue?'示范结束，点右边的按钮记下一份样本。':'示范结束，请选一招。选错了可以再试。';
      if(clock.note.textContent!==text)clock.note.textContent=text;
    }
    if(cue){
      cue.hidden=!remain;
      if(!remain)stage.dataset.playing='false';
    }
  }
  return {draw,tick,get pending(){return working;}};
}
