(function(root){
  'use strict';
  const host=root.parent,api=host.BoxAPI,get=id=>document.getElementById(id),events=['box:profile','box:logout','box:scenechanged'];
  const user=()=>api?.getProfile?.(),actor={account:user()?.account,scene:user()?.scene,server:user()?.server};
  const same=p=>p&&actor.account===p.account&&actor.server===p.server&&actor.scene===p.scene;
  const allowed=['square','book','1','snowMount','5','7','treeHouse','midao'];
  const present=()=>!closed&&root.frameElement?.isConnected&&!!actor.account&&same(user())&&!user().visitOwner&&
    user().visitTeamId==null&&host.BoxScenes?.current===actor.scene;
  const joined=()=>present()&&host.BoxOnline?.ready&&host.BoxOnline.room?.server===actor.server&&host.BoxOnline.room.scene===actor.scene;
  const getButton=(id)=>get(id)?.click();
  const main=get('party'),nav=get('nav'),content=get('content'),field=get('field');
  const specs=[
    ['novel','啾啾','趣味问答之红楼梦','12 月 28 日 周五 19:30','文学题','qqq'],
    ['songs','贝克','新年歌曲大猜想','12 月 29 日 周六 11:00','猜歌名','qqq'],
    ['secret','珊珊','挖掘盒子场景的秘密','12 月 29 日 周六 14:00','找物件','fff'],
    ['dance','羚羚','过关斩将我最棒','12 月 29 日 周六 19:30','记舞步','ddd'],
    ['year','蜗牛','元旦百科','12 月 30 日 周日 11:00','看物答题','qfqfq'],
    ['stars','点点','十二星座大碰面','12 月 30 日 周日 14:00','排座次','sss']
  ];
  // Candidate IDs are existing public signs. No substitute images or scene actions.
  const stops={
    'secret-0':['7','干巴巴湿地','rainmaking','moodnote','treeHouse'],
    'secret-1':['treeHouse','魔法树屋','summonSprit','alchemyPot','growthLab'],
    'secret-2':['midao','密道','marbleGame','winterSnowman','whisperCase'],
    'year-1':['1','中央车站','stationEgg','free-gift','holidayTree'],
    'year-3':['5','妞妞小庄','villageDuty','villageEgg','pastureRabbit']
  };
  const directions=['↑','→','↓','←'];
  const words=s=>typeof s==='string'&&s.length>0&&s.length<=160;
  const nat=n=>Number.isSafeInteger(n)&&n>=0;
  const list=(a,n)=>Array.isArray(a)&&a.length===n;
  const eq=(a,b)=>Array.isArray(a)&&list(b,a.length)&&a.every((v,i)=>v===b[i]);
  const key=s=>typeof s==='string'&&/^(?:[0-9a-f]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);
  const path=(slot,step)=>slot+'-'+step;
  const stage=()=>view.program.find(e=>e.slot===selected);
  const note=s=>get('note').textContent=s;
  let view=null,busy=false,closed=false,pending=null,serial=0,mode='list',selected='',picks=[],capture=null,landing=location.hash.slice(1);
  const equal=(a,b,keys)=>!!a&&!!b&&keys.every(k=>a[k]===b[k]);
  const bodyKeys=['issue','slot','scene','server','requestId','turn','step'];
  const matches=(a,b)=>equal(a,b,[...bodyKeys,'text','right','at'])&&eq(a.picks,b.picks);
  function rowOk(row,spec){
    if(!row||row.issue!=='108'||row.slot!==spec[0]||!allowed.includes(row.scene)||!nat(row.server)||row.server===0||
      !key(row.requestId)||!nat(row.turn)||!nat(row.at)||!nat(row.step)||row.step>=spec[5].length||
      !words(row.text)||typeof row.right!=='boolean')return false;
    const type=spec[5][row.step],a=row.picks;
    if(type==='f'){
      const stop=stops[path(row.slot,row.step)];
      return row.scene===stop[0]&&list(a,1)&&stop.slice(2).includes(a[0]);
    }
    return list(a,type==='s'?4:type==='d'?row.step+3:1)&&a.every(n=>nat(n)&&n<(type==='q'?3:4))&&
      (type!=='s'||new Set(a).size===4);
  }
  function cardOk(c,spec,step){
    if(step===spec[5].length)return c===null;
    if(!c||!words(c.question)||!Array.isArray(c.options)||!c.options.every(words)||
      c.key!==undefined||c.why!==undefined||c.hint!==undefined||new Set(c.options).size!==c.options.length)return false;
    const type=spec[5][step];
    if(type==='f'){
      const stop=stops[path(spec[0],step)];
      return c.kind==='spot'&&c.scene===stop[0]&&c.place===stop[1]&&eq(c.options,stop.slice(2));
    }
    if(c.scene!==undefined||c.place!==undefined)return false;
    if(type==='d')return c.kind==='dance'&&eq(c.options,['上','右','下','左'])&&list(c.pattern,step+3)&&c.pattern.every(n=>nat(n)&&n<4);
    if(type==='s')return c.kind==='stars'&&list(c.options,4);
    return c.kind==='quiz'&&list(c.options,3)&&c.picture===(spec[0]==='songs'?['calendar','bells','greeting'][step]:'');
  }
  function valid(d,b){
    const p=d?.party;
    if(!same(p)||p.issue!=='108'||!list(p.program,6))return false;
    for(const [i,e]of p.program.entries()){
      const s=specs[i],old=view?.program[i];
      if(!e||e.slot!==s[0]||e.host!==s[1]||e.title!==s[2]||e.time!==s[3]||!words(e.intro)||!words(e.role)||
        !nat(e.turn)||!nat(e.step)||e.step>e.turn||e.total!==s[5].length||e.step>e.total||
        !list(e.saved,e.step)||!cardOk(e.card,s,e.step))return false;
      if(e.saved.some((r,j)=>!rowOk(r,s)||!r.right||r.step!==j||r.turn>=e.turn||j&&e.saved[j-1].turn>=r.turn))return false;
      const r=e.recent;
      if(e.turn===0?r!==null:!rowOk(r,s)||r.turn!==e.turn-1||r.step+Number(r.right)!==e.step||
         (r.right?!matches(r,e.saved.at(-1)):e.saved.length&&e.saved.at(-1).turn>=r.turn))return false;
      if(old&&(e.turn<old.turn||e.step<old.step||old.saved.some((r,k)=>!matches(r,e.saved[k]))||
        e.turn===old.turn&&e.turn>0&&!matches(r,old.recent)))return false;
    }
    if(!b)return !d.receipt;
    const i=specs.findIndex(s=>s[0]===b.slot),e=p.program[i],r=d.receipt;
    return i>=0&&typeof d.replayed==='boolean'&&rowOk(r,specs[i])&&equal(r,b,bodyKeys)&&eq(r.picks,b.picks)&&
      matches(r,r.turn===e.turn-1?e.recent:e.saved[r.step]);
  }
  function make(tag,txt,cls=''){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(txt!==undefined)node.textContent=txt;
    return node;
  }
  function button(where,id,label,fn,cls=''){
    const el=make('button',label,cls);el.type='button';el.id=id;
    el.addEventListener('click',()=>{if(!busy&&present()&&!el.disabled&&el.isConnected)fn();});
    where.append(el);return el;
  }
  const icon=pic=>make('i',undefined,'icon '+pic);
  function route(destination){
    if(!joined())return note('请等站台连好以后再出发。');
    host.postMessage({type:'box-world:journey-go',rule:'weekendParty',destination,target:actor},location.origin);
  }
  function clear(type){
    stopLook();
    mode=type;nav.replaceChildren();content.replaceChildren();content.className=type;
    picks=[];
  }
  function home(){
    clear('list');selected='';
    button(nav,'desk','广场日程',()=>route('desk'));
    button(nav,'reload','重读',()=>load());
    const count=view.program.filter(e=>e.step===e.total).length;
    const heading=make('div',undefined,'calendar'),list=make('div',undefined,'index');
    heading.append(make('span','原报列出六场活动 · 本机新编路线与玩法，不限站台'),make('b','已完成 '+count+' / 6 场'));
    for(const [i,e]of view.program.entries()){
      const link=button(list,'open-'+e.slot,undefined,()=>{selected=e.slot;show('cover');},'invite');
      const who=make('div',e.host,'who');
      who.append(make('small',specs[i][4]+' · '+(e.step===e.total?'完成':e.step+'/'+e.total)));
      link.append(make('span',e.time,'when'),icon(e.slot),who,make('strong',e.title,'name'));
    }
    content.append(heading,list);note('本机重温不换站台，进度跟着盒号走。想找场景里的真物件，选珊珊或蜗牛的邀请函。');
    content.focus({preventScroll:true});
  }
  function paper(e,title,picture=e.slot){
    button(nav,'all','六场日程',home);
    button(nav,'desk','广场日程',()=>route('desk'));
    const stub=make('div',undefined,'stub'),right=make('div',undefined,'paper');
    const dots=make('div',undefined,'progress');
    for(let i=0;i<e.total;i++)dots.append(make('i',String(i+1),i<e.step?'filled':i===e.step?'now':''));
    stub.append(make('strong',e.host+' · '+e.role),icon(picture),make('h2',e.title),make('span',e.time),dots);
    const text=make('div',undefined,'copy'),tools=make('div',undefined,'tools');
    right.append(make('h3',title),text,tools);
    content.append(stub,right);
    note('本机重温 · 题目和路线为新编内容。每步确认后保存，退出再来可接着玩。');
    return {text,tools,line:(t,cls='')=>text.append(make('p',t,cls)),act:(id,label,fn,major=false)=>button(tools,id,label,fn,major?'major':'')};
  }
  function show(type,r=null,replayed=false,leaf=0){
    clear('play');mode=type;
    const e=stage();
    if(!e)return home();
    const c=e.card;
    if(type==='cover'){
      const {line,text,act}=paper(e,e.slot==='secret'||e.slot==='year'?'本机重温 · 实地路线':'本机重温 · '+e.title);
      if(!c)line('这一场完成啦！','done');
      line(e.intro);
      if(c?.kind==='spot'){
        const places=make('div',undefined,'places');
        for(const v of (e.slot==='secret'?['干巴巴湿地','魔法树屋','密道']:['中央车站','妞妞小庄']))places.append(make('b',v));
        text.append(places);
      }
      if(c)line(e.recent&&!e.recent.right?'上次的提示 · '+e.recent.text:'第 '+(e.step+1)+' 步 · '+c.question,'info');
      else line('用 '+e.turn+' 次尝试完成 '+e.total+' 步。每一步都能回看。','info');
      if(e.saved.length)act('review','回看记录',()=>show('review'),!c);
      if(c)act('start',e.turn?'继续这一场':'开始这一场',()=>show('play'),true);
    }else if(type==='result'){
      const {line,act}=paper(e,'第 '+(r.step+1)+' 步 · '+(replayed?'原单已核对':'选择已保存'));
      line(r.right?r.picks.every(x=>typeof x==='string')?'找到了！':'这一步答对啦！':'再试一次吧',r.right?'done':'prompt');
      line(r.text,'info');
      if(r.step!==e.step-Number(r.right))line('最新进度已经在前面了，按答题本继续。','tip');
      act('back','回邀请函',()=>show('cover'));
      act('next',!c?'完成这一场':r.right?'下一步':'再试一次',()=>show(c?'play':'cover'),true);
    }else if(type==='review'){
      const row=e.saved[leaf],{line,text,act}=paper(e,'回看已完成的步骤',e.slot==='songs'?['calendar','bells','greeting'][leaf]:e.slot);
      const pages=make('div',undefined,'review');
      e.saved.forEach((_,i)=>button(pages,'page-'+i,'第 '+(i+1)+' 步',()=>show('review',null,false,i))
        .setAttribute('aria-current',String(i===leaf)));
      text.append(pages);line(row.text,'info');
      const spot=stops[path(e.slot,leaf)];
      line('当时在 '+row.server+' 站台'+(spot?' · '+spot[1]:'')+'，现在在 '+actor.server+' 站台。','tip');
      act('back','回邀请函',()=>show('cover'),true);
    }else if(c)play(e,c,type);
    else return show('cover');
    content.focus({preventScroll:true});
  }
  function play(e,c,type){
    const {text,act,line}=paper(e,'第 '+(e.step+1)+' 步 / '+e.total+' · '+({dance:'记住舞步',stars:'安排座次',spot:'实地找物件',quiz:'选出答案'})[c.kind],c.picture||e.slot);
    const back=()=>show('cover');
    if(c.kind==='spot'){
      line(c.question,'prompt');
      line('本机路线 · '+c.place+'。找出场景里三个有编号的物件，点一个，再确认。','info');
      line('只观察物件，不启动原活动，不取物品。','tip');
      act('back','稍后再去',back);
      act('find',actor.scene===c.scene?'开始寻物':'去'+c.place,()=>actor.scene===c.scene?look(c):route(path(e.slot,e.step)),true);
      return;
    }
    if(c.kind==='dance'&&type!=='memory'){
      line(c.question,'prompt');
      const row=make('div',undefined,'arrows');
      for(const n of c.pattern)row.append(make('b',directions[n]));
      text.append(row);line('从左往右看。不计时，记好后把路线藏起来。','tip');
      act('back','回邀请函',back);act('remember','记好了',()=>show('memory'),true);return;
    }
    const dance=c.kind==='dance',stars=c.kind==='stars',n=dance?c.pattern.length:stars?4:1;
    line(dance?'跟着记忆跳完 '+n+' 步。可用方向键或点选箭头。':c.question,'prompt');
    const row=make('div',undefined,dance?'arrows':'lineup'),pads=make('div',undefined,'pads '+c.kind);
    if(stars||dance)text.append(row);
    text.append(pads);
    const buttons=c.options.map((value,i)=>button(pads,'pick-'+i,dance?directions[i]:value,()=>{
      if(stars&&picks.includes(i))return;
      if(n===1)picks=[i];else if(picks.length<n)picks.push(i);
      update();
    }));
    const undo=n>1?act('undo','退一步',()=>{picks.pop();update();}):null;
    if(dance)act('again','再看一遍',()=>show('play'));else act('back','回邀请函',back);
    const send=act('submit',n===1?'确认答案':stars?'确认座次':'确认舞步',()=>submit(),true);
    function update(){
      send.disabled=picks.length!==n;if(undo)undo.disabled=!picks.length;
      buttons.forEach((b,i)=>{
        if(stars||dance)b.disabled=picks.length===n||stars&&picks.includes(i);
        if(!dance)b.setAttribute('aria-pressed',String(picks.includes(i)));
      });
      if(n===1)return;
      row.replaceChildren();
      for(let j=0;j<n;j++)row.append(make('b',j<picks.length?dance?directions[picks[j]]:c.options[picks[j]]:String(j+1),j<picks.length?'':'empty'));
    }
    update();
    note(dance?'箭头键或按钮走一步。想重新记路线，点「再看一遍」。':stars?'按谜面顺序请客人就座。按数字 1–4 或点名字，选错可退一步。':
      '点选或按数字 1–3，选好后再确认。');
  }
  function problem(message){
    if(!present())return;
    busy=false;clear('problem');
    const buttons=make('div',undefined,'tools');
    content.append(make('h2',pending?'核对这一步':'重看邀请函'),make('p',message,'prompt'),buttons);
    if(pending)button(buttons,'retry','核对原单',()=>load(pending),'major');
    button(buttons,'reload','重读进度',()=>load());
    note('重读只看已保存的记录，不会重新提交。');content.focus({preventScroll:true});
  }
  // Observe the three real scene buttons. During this explicit mode, only the
  // spot selection is forwarded. Do not trigger their usual games or doors.
  function stopLook(){
    if(!capture)return;
    const c=capture;capture=null;
    host.removeEventListener('click',inspect,true);host.removeEventListener('keydown',fieldKey,true);
    for(const [el,tag]of c.nodes){tag.remove();el.classList.remove('party-sight');}
    c.layer.classList.remove('party-looking');document.body.classList.remove('looking');
    main.hidden=false;field.hidden=true;
  }
  function look(c){
    if(!joined())return problem('请等站台连好后再看现场。');
    if(c.kind!=='spot'||actor.scene!==c.scene||capture)return;
    const doc=host.document,map=doc.getElementById('mapContainer'),layer=root.frameElement.parentElement;
    const objects=c.options.map(id=>doc.getElementById(id));
    if(!map||layer?.id!=='game2'||objects.some(el=>!el||el.parentElement!==map||
      !el.isConnected||el.hidden||!el.offsetWidth||!el.offsetHeight))return problem('这组物件还没到齐。等场景准备好，再重读进度。');
    const nodes=objects.map((el,i)=>{
      const tag=doc.createElement('span');tag.className='party-tag';tag.textContent=String(i+1);
      tag.setAttribute('aria-hidden','true');el.appendChild(tag);el.classList.add('party-sight');
      return [el,tag];
    });
    capture={nodes,layer,map,epoch:host.BoxOnline.sceneEpoch,c};mode='field';
    get('place').textContent=c.place;get('riddle').textContent=c.question;
    get('fieldNote').textContent='点一个带编号的物件，或按数字 1–3。观察时不会启动原活动。';
    main.hidden=true;field.hidden=false;document.body.classList.add('looking');layer.classList.add('party-looking');
    host.addEventListener('click',inspect,true);host.addEventListener('keydown',fieldKey,true);
    get('cancel').focus({preventScroll:true});
  }
  function inspect(e){
    if(!capture||capture.layer.contains(e.target)||!capture.map.contains(e.target))return;
    e.preventDefault();e.stopImmediatePropagation();
    const i=capture.nodes.findIndex(([el])=>el.contains(e.target));
    if(i<0)get('fieldNote').textContent='看一看有编号的三个物件，点中一个再确认。';
    else chooseSpot(i);
  }
  function fieldKey(e){
    if(!capture||e.altKey||e.ctrlKey||e.metaKey||e.isComposing||e.repeat)return;
    if(e.key==='Escape'||/^[123]$/.test(e.key)){
      e.preventDefault();e.stopImmediatePropagation();
      if(e.key==='Escape')show('play');else chooseSpot(Number(e.key)-1);
    }
  }
  function chooseSpot(i){
    if(!capture||!capture.nodes[i])return;
    const {nodes,epoch,c,map}=capture,[el]=nodes[i];
    if(!joined()||epoch!==host.BoxOnline.sceneEpoch||!el.isConnected||el.parentElement!==map||el.id!==c.options[i])
      return problem('现场连接有变化，请重读本场进度。');
    const label=el.getAttribute('aria-label');
    if(!words(label))return problem('这件物品没有可用的场景名称，请退出后重读。');
    clear('play');mode='confirm';picks=[el.id];
    const {line,act}=paper(stage(),'本机寻物 · '+c.place);
    line(c.question,'prompt');line('选中了 '+(i+1)+' 号 · '+label,'info');
    line('只核对这次选择，不触发物件原有的操作。','tip');
    act('reselect','重新观察',()=>look(c));
    act('submit','就是它',()=>submit(),true);
    content.focus({preventScroll:true});
  }
  function submit(){
    if(!present()||pending||busy||!picks.length)return;
    if(!joined())return note('等重新连好站台，再确认这一步。');
    const e=stage();if(!e?.card)return;
    if(e.card.kind==='spot'&&(mode!=='confirm'||actor.scene!==e.card.scene))return;
    const requestId=root.crypto.randomUUID?.()||
      Array.from(root.crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    pending={owner:actor.account,server:actor.server,scene:actor.scene,issue:'108',slot:e.slot,
      turn:e.turn,step:e.step,picks:[...picks],requestId};
    load(pending);
  }
  async function load(body){
    if(!present()||busy)return;
    if(!joined())return problem('请等站台连好后重读。');
    busy=true;const ticket=++serial;
    const active=()=>present()&&ticket===serial;
    for(const el of main.querySelectorAll('button'))if(el.id!=='leave')el.disabled=true;
    note(body?'正在核对这一步……':'正在查找进度……');
    try{
      const d=await api.request('/api/weekend-party'+(body?'/answer':''),{method:body?'POST':'GET',body,adoptProfile:false});
      if(!active())return;
      if(!joined()||!valid(d,body))return problem('期次、现场或回信与本次选择不符，请核对。');
      view=d.party;busy=false;pending=null;
      if(body)return show('result',d.receipt,d.replayed);
      if(Object.hasOwn(stops,landing)){
        const key=landing;landing='';selected=key.split('-')[0];
        const e=stage();
        if(e?.card?.kind==='spot'&&key===path(selected,e.step)&&e.card.scene===actor.scene)return look(e.card);
      }
      if(selected&&stage())show('cover');else home();
    }catch(e){
      if(!active())return;
      if(['ROOM','STALE','END','CONFLICT'].some(v=>e?.code==='WEEKEND_PARTY_'+v)){
        pending=null;return problem('进度或地点已变化，请重读。');
      }
      problem(pending?'回信中断或格式不完整。用原单核对，已保存的选择不会记两次。':'请检查站台连接，再重读日程。');
    }
  }
  function close(){
    if(closed)return;
    closed=true;serial++;stopLook();
    view=pending=null;content.replaceChildren();nav.replaceChildren();note('');
  }
  function change(e){if(e.type==='box:logout'||!present())dispose();}
  function dispose(){
    close();for(const type of events)host.removeEventListener(type,change);
  }
  function leave(){
    if(!closed&&root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},location.origin);
  }
  root.BoxWeekendParty=Object.freeze({close:dispose});
  root.addEventListener('pagehide',dispose,{once:true});
  root.addEventListener('keydown',e=>{
    if(closed||busy||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
    if(capture)return fieldKey(e);
    if(e.key==='Escape'){
      e.preventDefault();
      if(mode==='list'||mode==='problem')leave();else home();
      return;
    }
    if(!['play','memory'].includes(mode))return;
    const i=mode==='memory'?['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].indexOf(e.key):/^[1234]$/.test(e.key)?Number(e.key)-1:-1;
    if(i>=0){e.preventDefault();getButton('pick-'+i);}
  });
  get('leave').addEventListener('click',leave);
  get('cancel').addEventListener('click',()=>{if(capture)show('play');});
  if(present()&&allowed.includes(actor.scene)){
    for(const type of events)host.addEventListener(type,change);
    load();
  }else{
    content.textContent='请从盒子广场的周末日程打开跨年六场。';
    get('leave').hidden=!root.frameElement;
  }
})(window);
