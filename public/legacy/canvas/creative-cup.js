(function(root){
 'use strict';
 const host=root.parent,api=host.BoxAPI,get=id=>document.getElementById(id);
 const book=get('book'),desk=get('desk'),actions=get('actions'),notice=get('notice'),stage=get('stage');
 let cup,script,art,baseline,position=0,editing=true,closed=false,busy=false,pending=null,stamp=0,seq=0;
 const over=n=>[...n].length;
 const profile=()=>api?.getProfile?.(),owner=profile()?.account;
 const locationOf=p=>({account:p?.account,server:p?.server,scene:p?.scene,
  yard:p?.scene==='story1act1'?p.account:p?.visitOwner||p?.account});
 const where=locationOf(profile());
 const same=p=>Object.keys(where).every(k=>p?.[k]===where[k]);
 const here=()=>!closed&&!!owner&&same(locationOf(profile()))&&root.frameElement?.isConnected;
 const changes=()=>editing&&!!script&&baseline!==JSON.stringify(script);
 const mayClose=()=>!here()||!busy&&!photos?.busy&&!company?.busy&&!festival?.busy&&!honors?.busy&&(!changes()||root.confirm('还有改动没保存，确定离开吗？'));
 const copy=obj=>JSON.parse(JSON.stringify(obj));
 const line=()=>script.lines[position];
 const nat=n=>Number.isSafeInteger(n)&&n>=0;
 const list=(xs,n)=>Array.isArray(xs)&&xs.length===n;
 const ids=['10219','10220','10222','10221','10223'],sets=[1022,1024,1025];
 const text=(s,n)=>typeof s==='string'&&![...s].some(c=>/[\p{Cc}\p{Cs}\p{Cf}<>\u2028\u2029]/u.test(c))&&over(s)<=n;
 const actor=id=>cup.roles.find(r=>r.id===id).name;
 const mode=()=>cup.phase==='rehearsal'?'play':editing?'write':'review';
 const defaultLine=(roleId,sceneId=1022,words='')=>({roleId,sceneId,text:words});
 function empty(){
  return {title:'',cast:[...ids],lines:ids.map(id=>defaultLine(id))};
 }
 function sample(){
  return {title:'给风寄封信',cast:['10223','10221','10219','10220','10222'],lines:[
   defaultLine('10219',1022,'风总是给我捎来花香，我也想给它寄封信。'),
   defaultLine('10220',1022,'我认得风的脚印！你瞧，这一串打着旋儿的叶子。'),
   defaultLine('10221',1022,'可风跑得太快，我的靴子追不上呀。'),
   defaultLine('10222',1024,'用这根细线试试，信纸折个角，再系一条长尾巴。'),
   defaultLine('10223',1025,'看！风把回信写在天上了，好大一只蝴蝶！')
  ]};
 }
 function valid(c){
  if(!same(c)||!nat(c.version)||!nat(c.cursor)||!['draft','rehearsal','done'].includes(c.phase)||
     !list(c.roles,5)||!list(c.sets,3)||
     !ids.every((id,i)=>c.roles[i]?.id===id&&c.roles[i].artIndex===i&&text(c.roles[i].name,5))||
     !sets.every((id,i)=>c.sets[i]?.sceneId===id&&c.sets[i].artIndex===i&&text(c.sets[i].name,8)))return false;
  const s=c.script,ready=c.phase!=='draft';
  if(c.phase==='done'?!nat(c.finished):c.finished!==null)return false;
  if(!s)return s===null&&c.version===0&&!c.cursor&&!ready;
  return c.version>0&&text(s.title,16)&&list(s.cast,5)&&ids.every(id=>s.cast.includes(id))&&
   Array.isArray(s.lines)&&s.lines.length>0&&s.lines.length<=15&&c.cursor<=s.lines.length&&
   s.lines.every(l=>ids.includes(l?.roleId)&&sets.includes(l.sceneId)&&text(l.text,42))&&
   (!ready?!c.cursor:s.title.trim()&&s.lines.every(l=>l.text.trim())&&ids.every(id=>s.lines.some(l=>l.roleId===id)))&&
   (c.phase!=='done'||c.cursor===s.lines.length);
 }
 function received(data,b){
  const c=data?.cup;
  if(!valid(c)||data.profile)return false;
  if(!b)return !data.receipt&&!data.replayed;
  const r=data.receipt;
  const phase=({start:'rehearsal',speak:'rehearsal',save:'draft',stop:'draft',finish:'done'})[b.action];
  const cursor=b.action==='speak'?b.index+1:b.action==='finish'?cup.script.lines.length:0;
  if(!r||r.version!==b.version+1||r.requestId!==b.requestId||r.action!==b.action||
     r.phase!==phase||r.cursor!==cursor||!nat(r.at)||r.scene!==where.scene||r.server!==where.server||
     r.yard!==where.yard||typeof data.replayed!=='boolean')return false;
  if(data.replayed&&c.version>r.version)return true;
  return c.version===r.version&&c.phase===phase&&c.cursor===cursor&&
   (phase!=='done'||r.at===c.finished)&&JSON.stringify(c.script)===JSON.stringify(b.script||cup.script);
 }
 function btn(id,label,click,disabled=false,cls=''){
  const b=element('button',cls,label),n=stamp;
  b.type='button';b.id=id;b.disabled=disabled;
  b.onclick=()=>{if(n===stamp&&!busy&&!b.disabled&&here())click();};
  return b;
 }
 function element(tag,cls='',words){
  const el=document.createElement(tag);el.className=cls;
  if(words!==undefined)el.textContent=words;
  return el;
 }
 function wrap(cls,...children){
  const div=element('div',cls);div.append(...children);return div;
 }
 function label(id,words){
  const el=element('label','',words);el.htmlFor=id;return el;
 }
 function select(id,rows,value,fn){
  const el=element('select'),n=stamp;el.id=id;
  for(const row of rows){
   const op=element('option','',row.name);op.value=String(row.id??row.sceneId);el.append(op);
  }
  el.value=String(value);
  el.onchange=()=>{if(n===stamp&&!busy&&here()){fn(el.value);render();}};
  return el;
 }

 function paint(){
  root.CreativeStage.draw(stage,art,cup,script,position,{show:mode()!=='play'||cup.cursor>0});
 }
 function defaultMessage(){
  if(pending)return '没收到完整回信。请用原单核对，台词不会多说一次。';
  if(mode()==='play')return '排练到第 '+cup.cursor+' 句，共 '+script.lines.length+' 句。离开后可接着排。';
  if(mode()==='review')return '谢幕啦！点左边的台词回看。剧本和排练只对你可见。';
  if(changes())return '有改动还没保存。存稿或开始排练时，会替换原来的工作本。';
  return '选一句台词，再到右边改写。每个角色至少说一句。';
 }
 function badge(){
  return mode()==='play'?'排练中':mode()==='review'?'已谢幕':changes()?'未保存':cup.script?'已保存':'私人草稿';
 }
 function changed(){
  get('state').textContent=badge();
  const save=get('save');if(save)save.disabled=!changes();
  notice.textContent=defaultMessage();paint();
 }
 function input(id,placeholder,value,max,oninput){
  const el=element('input'),n=stamp;
  el.type='text';el.id=id;el.placeholder=placeholder;el.value=value;el.autocomplete='off';
  function update(e){
   if(e.isComposing||n!==stamp||busy||!here())return;
   const s=[...el.value].slice(0,max).join('');
   if(el.value!==s)el.value=s;
   oninput(s);changed();
  }
  el.oninput=update;el.oncompositionend=update;
  return el;
 }
 function showBook(){
  const write=mode()==='write',play=mode()==='play';
  const title=input('title','给你的故事起个名',script.title,16,s=>script.title=s);
  title.readOnly=!write;
  const seal=element('span','seal'+(mode()==='review'?' done':''),badge());seal.id='state';
  book.append(wrap('ribbon',element('h2','',write?'我的剧本':play?'排练本':'回看剧本'),seal),
   wrap('nameRow',label('title','剧名'),title));
  const lines=element('ol','lines'),rows=script.lines,n=rows.length;
  const page=Math.floor(position/5);
  for(let i=page*5;i<Math.min(page*5+5,n);i++){
   const q=rows[i],pick=btn('line'+i,'',()=>{position=i;render();},play);
   const words=element('span','words'+(q.text?'':' empty'),q.text||'点这里写台词');
   words.id='cue'+i;
   pick.append(element('span','num',String(i+1)),element('b','',actor(q.roleId)),words);
   pick.setAttribute('aria-current',String(position===i));
   const row=element('li');row.append(pick);lines.append(row);
  }
  book.append(lines,wrap('paging',
   btn('prev','‹ 上一页',()=>{position=page*5-5;render();},play||!page),
   element('span','',(page+1)+' / '+Math.ceil(n/5)+' 页'),
   btn('next','下一页 ›',()=>{position=page*5+5;render();},play||page*5+5>=n)));
  if(write){
   book.append(wrap('toolbar',
    btn('up','上移',()=>move(-1),!position),btn('down','下移',()=>move(1),position===n-1),
    btn('remove','删句',()=>{
     if(line().text&&!root.confirm('删去选中的这句台词吗？'))return;
     rows.splice(position,1);position=Math.min(position,rows.length-1);render();
    },n===1),
    btn('add','＋ 添句',()=>{
     const id=ids.find(r=>!rows.some(l=>l.roleId===r))||line().roleId;
     rows.splice(position+1,0,defaultLine(id,line().sceneId));
     position++;render();get('words').focus();
    },n>=15,'gold')));
   book.append(wrap('templates',btn('sample','读示范剧本',()=>replace(sample),false,'teal'),
    btn('empty','换空白本',()=>replace(empty))));
  }else book.append(element('p','summary',play?'按顺序说台词。请留意每一幕的布景和角色。说完最后一句，别忘了谢幕。':
   '这一版排练已完成。选中任意一句，就能重看这一幕。改稿后可以再次排练。'));
 }
 function replace(make){
  if((changes()||cup.script)&&!root.confirm('替换眼前的剧本吗？已存的版本要到下次保存时才会改变。'))return;
  script=make();position=0;render(make===sample?'《给风寄封信》是本机示范剧本。你可以改写它。':'');
 }
 function move(offset){
  const dest=position+offset;
  [script.lines[position],script.lines[dest]]=[script.lines[dest],line()];
  position=dest;render();
 }
 function swap(i,j){
  [script.cast[i],script.cast[j]]=[script.cast[j],script.cast[i]];render();
 }

 function showDesk(){
  if(mode()==='write'){
   const i=script.cast.indexOf(line().roleId);
   const count=element('span','',over(line().text)+'/42');count.id='counter';
   const words=input('words','在这里写台词',line().text,42,s=>{
    line().text=s;count.textContent=over(s)+'/42';
    const preview=get('cue'+position);preview.textContent=s||'点这里写台词';
    preview.className='words'+(s?'':' empty');
   });
   desk.append(wrap('row',label('role','角色'),select('role',cup.roles,line().roleId,id=>line().roleId=id),
    label('set','布景'),select('set',cup.sets,line().sceneId,id=>line().sceneId=Number(id)),
    element('span','tag block','站位'),btn('left','向左',()=>swap(i,i-1),i===0),btn('right','向右',()=>swap(i,i+1),i===4)),
    wrap('row',label('words','第 '+(position+1)+' 句'),words,count));
   actions.append(btn('save','存草稿',()=>save('save'),!changes()),btn('start','开始排练',()=>save('start'),false,'gold'));
   if(cup.phase==='done')actions.prepend(btn('review','回看',()=>{
    if(changes()&&!root.confirm('放下未保存的改动，回看上次谢幕的版本吗？'))return;
    script=copy(cup.script);position=Math.min(position,script.lines.length-1);editing=false;render();
   }));
   return;
  }
  const play=mode()==='play',next=script.lines[cup.cursor];
  const tip=play?(next?'下一句 · '+actor(next.roleId):'台词已说完'):'第 '+(position+1)+' 句 · '+actor(line().roleId);
  desk.append(wrap('playLine',element('span','tag',tip),element('p','',play?(next?.text||'大家一起向观众鞠躬吧！'):line().text)));
  if(play){
   actions.append(btn('stop','结束排练',()=>{
    if(root.confirm('要退出本次排练从头再来吗？剧本会保留。想下次续排，请点回书架。'))send('stop');
   }));
   if(next)actions.append(btn('speak','说第 '+(cup.cursor+1)+' 句',()=>
    send('speak',{index:cup.cursor,roleId:next.roleId,sceneId:next.sceneId}),false,'gold'));
   else actions.append(btn('finish','谢幕',()=>send('finish'),false,'gold'));
  }else actions.append(...(photos?[btn('shoot','拍剧照',()=>openPhotos(true),false,'teal')]:[]),btn('edit','改剧本',()=>{editing=true;render();}),
   btn('again','再排一次',()=>save('start'),false,'gold'));
 }
 function render(message=''){
  stamp++;book.replaceChildren();desk.replaceChildren();actions.replaceChildren();
  if(cup){showBook();showDesk();paint();}
  book.inert=desk.inert=busy||!!pending;
  if(busy)actions.replaceChildren();
  else if(pending)actions.replaceChildren(btn('retry','核对原单',()=>load(pending),false,'gold'));
  else if(!cup)actions.append(btn('read','重新打开',()=>load()));
  if(festival)get('festival').disabled=!cup||busy||!!pending;
  if(company)get('company').disabled=!cup||busy||!!pending;
  if(photos)get('album').disabled=!cup||busy||!!pending;
  notice.textContent=message||defaultMessage();
 }
 function save(action){
  const next=copy(script);
  next.title=next.title.trim().normalize('NFC');
  for(const q of next.lines)q.text=q.text.trim().normalize('NFC');
  if(action==='start'){
   if(!next.title){notice.textContent='先给故事起个名字吧。';get('title').focus();return;}
   const empty=next.lines.findIndex(q=>!q.text);
   if(empty>=0){position=empty;render('第 '+(empty+1)+' 句还没写好。');get('words').focus();return;}
   const missing=ids.filter(id=>!next.lines.some(q=>q.roleId===id));
   if(missing.length){notice.textContent='还需要给'+missing.map(actor).join('、')+'写一句台词。';return;}
  }
  if(action==='save'&&JSON.stringify(next)===JSON.stringify(cup.script)){
   script=next;render('这份剧本已经保存。');return;
  }
  if(cup.phase==='done'&&!root.confirm('这次操作会替换上一次排练。确定继续吗？'))return;
  send(action,{script:next});
 }

 function send(action,fields={}){
  if(!here()||busy||pending||!cup)return;
  const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  pending={action,version:cup.version,confirmed:true,requestId,owner,scene:where.scene,server:where.server,yard:where.yard,...fields};
  load(pending);
 }
 async function load(body){
  if(!here()||busy)return;
  busy=true;const job=++seq;
  const current=()=>job===seq&&here();
  render(body?'正在核对工作本…':'正在搭舞台…');
  try{
   art=art||await root.CreativeStage.ready();
   if(!current())return;
   const data=await api.request('/api/creative-cup'+(body?'/action':''),
    {method:body?'POST':'GET',body,adoptProfile:false});
   if(!current())return;
   if(!received(data,body))throw Error('无法确认这份剧本的记录。');
   cup=data.cup;busy=false;pending=null;
   script=cup.script?copy(cup.script):empty();baseline=JSON.stringify(script);
   editing=cup.phase==='draft';
   position=body?.action==='save'?Math.min(position,script.lines.length-1):Math.max(0,cup.cursor-1);
   render(data.replayed?'已按原单核对，当前显示最新进度。':body?.action==='save'?'剧本已存好。下次打开书架，可以接着写。':'');
  }catch(e){
   if(!current())return;
   busy=false;
   if(body&&e.status>=400&&e.status<500){
    pending=null;
    render(e.message);
    if(e.code==='CUP_STALE')actions.replaceChildren(btn('read','读取新进度',()=>{
     if(!changes()||root.confirm('要放下手边的改动，读取新进度吗？'))load();
    }));
   }else render(pending?'回信没能核对。请核对原单，避免重复操作。':e.message||'没有打开工作本。');
  }
 }
 function close(){
  if(closed)return;
  closed=true;seq++;stamp++;
  for(const event of ['box:profile','box:logout','box:scenechanged'])host.removeEventListener(event,check);
  honors?.close();festival?.close();company?.close();photos?.close();script=cup=baseline=pending=null;
  book.replaceChildren();desk.replaceChildren();actions.replaceChildren();
  stage.width=stage.width;notice.textContent='已离开这间剧场。';
 }
 function check(event){
  if(event.type!=='box:profile'||!same(locationOf(profile())))close();
 }
 get('back').onclick=()=>{
  if(!here()){
   // WebKit needs the child frame to stay on the stack while posting.
   host.postMessage({type:'box-world-close-game'},location.origin);
   return;
  }
  if(mayClose())host.postMessage({type:'box-world:journey-go',rule:'creativeCup',destination:'library',target:where},location.origin);
 };
 const photos=root.CreativeStills?.create({api,where,here,valid});
 function openPhotos(shoot=false){
  if(cup&&here()&&!busy&&!pending)photos?.open(cup,art,shoot?position:null);
 }
 if(photos)get('album').onclick=()=>openPhotos();
 function bag(hat){
  if(here()&&mayClose())host.postMessage({type:'box-world:journey-go',rule:'creativeCup',destination:hat,target:where},location.origin);
 }
 const honors=root.CreativeHonors?.create({api,where,here,bag});
 const festival=root.CreativeShowcase?.create({api,where,here,valid,openHonors:honors?.open});
 function openShow(mine=false){
  if(cup&&here()&&!busy&&!pending)festival?.open(cup,art,mine);
 }
 if(festival)get('festival').onclick=()=>openShow();
 const company=root.CreativeTroupe?.create({api,where,here,valid,openShow});
 if(company)get('company').onclick=()=>{
  if(cup&&here()&&!busy&&!pending)company.open(cup,art);
 };
 get('guide').onclick=()=>get('about').showModal();
 root.BoxCreativeCup={mayClose,close};
 for(const event of ['box:profile','box:logout','box:scenechanged'])host.addEventListener(event,check);
 root.addEventListener('pagehide',close,{once:true});
 if(here())load();else notice.textContent='请从百盒汇书架进入创意杯。';
})(window);
