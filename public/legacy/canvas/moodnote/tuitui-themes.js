// 主题推推的报名墙。主盒号管理主题笔名，只用主题名和编号公开留言。
(function(root){
'use strict';
const path='/api/tuitui/themes/action';
const nat=n=>Number.isSafeInteger(n)&&n>=0,pos=n=>nat(n)&&n>0;
const id=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const title=s=>typeof s==='string'&&/^[\p{Script=Han}a-zA-Z]{2,12}$/u.test(s);
const str=s=>typeof s==='string'&&s.length>0&&s.length<50;
const states={waiting:'名字待审',ready:'已开通，待报名',open:'已报名',declined:'名字未通过',retired:'已停办'};
const running=r=>r&&['waiting','ready','open'].includes(r.state);
const base=r=>r&&id(r.id)&&pos(r.number)&&nat(r.category)&&r.category<5&&nat(r.fans);
const own=r=>r===null||base(r)&&Object.hasOwn(states,r.state)&&(running(r)?title(r.title):r.title===null)&&
  (r.state==='open'||r.fans===0);
function validBoard(d,b){
 const v=d?.desk;
 if(!v||d.profile||v.account!==b.owner||v.server!==b.server||v.scene!==b.scene||!nat(v.version)||
   !own(v.mine)||!Array.isArray(v.themes)||v.themes.length!==5||
   !v.themes.every(t=>t&&str(t.label)&&title(t.title)&&str(t.note)))return false;
 const row=r=>base(r)&&title(r.title)&&typeof r.following==='boolean'&&r.mine===(v.mine?.id===r.id)&&
   (!r.mine||!r.following&&v.mine.state==='open'&&r.number===v.mine.number&&r.title===v.mine.title&&
    r.category===v.mine.category&&r.fans===v.mine.fans)&&(!r.following||r.fans>0);
 if(b.action==='visit')return row(v.channel)&&v.channel.id===b.id;
 if(v.tab!==(b.tab||'all')||!pos(v.pages)||v.page!==Math.min(v.pages,b.page||1)||!Array.isArray(v.rows)||
   v.rows.length>4||!v.rows.every(r=>row(r)&&(v.tab!=='following'||r.following))||
   new Set(v.rows.map(r=>r.id)).size!==v.rows.length||new Set(v.rows.map(r=>r.number)).size!==v.rows.length)return false;
 if(b.action==='read')return true;
 const r=d.receipt;
 if(!r||r.action!==b.action||r.server!==b.server||r.scene!==b.scene||r.requestId!==b.requestId||
   !id(r.id)||b.id&&r.id!==b.id||!nat(r.at)||r.version!==b.version+1||
   typeof d.replayed!=='boolean'||(d.replayed?v.version<r.version:v.version!==r.version))return false;
 if(['follow','unfollow'].includes(b.action)){
  const hit=v.rows.find(k=>k.id===b.id);
  return r.following===(b.action==='follow')&&(d.replayed||!hit||!hit.mine&&hit.following===r.following);
 }
 const expected=b.action==='register'?(v.themes[b.category].title===b.title?'ready':'waiting'):
   b.action==='announce'?'open':'retired';
 return r.state===expected&&(d.replayed||v.mine?.id===r.id&&v.mine.state===expected&&
   (b.action!=='register'||v.mine.title===b.title&&v.mine.category===b.category));
}
function create({page,notice,profile,nonce,request,make,button,valid,back}){
 const {account,scene,server}=profile();
 let active=true,child=null,serial=0,busy=false,v=null,pending=null,draft=null,where=null;
 const here=()=>active&&valid()&&profile()?.account===account&&profile()?.server===server&&profile()?.scene===scene;
 const close=()=>{serial++;active=false;child?.close();pending=v=draft=where=child=null;};
 function stream(tab,channel,leave){
  if(child||!root.BoxThemeStream)return;
  serial++;
  child=root.BoxThemeStream.create({page,notice,profile,nonce,request,make,button,valid:here,
   back:()=>{child=null;if(here())leave();}});
  child.open(tab,channel);
 }
 function payroll(leave){
  if(child||!root.BoxThemePay)return;
  serial++;
  child=root.BoxThemePay.create({page,notice,profile,nonce,request,make,button,valid:here,
   back:()=>{child=null;if(here())leave();}});
  child.open();
 }
 function charts(leave,resume){
  if(child||!root.BoxThemeBoards)return;
  serial++;
  child=root.BoxThemeBoards.create({page,notice,profile,nonce,request,make,button,valid:here,
   stories:(id,where)=>{child=null;if(here())stream('channel',id,()=>charts(leave,where));},
   back:()=>{child=null;if(here())leave();}});
  child.open(resume);
 }
 const exit=()=>{close();back();};
 const btn=(key,label,fn,on=false,style='')=>{
  const born=serial;
  const item=button(label,()=>{if(here()&&!busy&&born===serial)fn();},(on?'primary ':'')+style);
  item.id='theme-'+key;return item;
 };
 const p=(label,cls='atNote')=>make('p',cls,label);
 const row=(cls,...kids)=>{const el=make('div',cls);el.append(...kids);return el;};
 const go=fn=>()=>{
  if(!draft?.changed){draft=null;fn();return;}
  const {area,foot}=screen('','要放弃这个名字吗？','你还没有申请开通这个主题号。',true);
  area.append(p(draft.title||'还没取好名字','atCall'));
  foot.append(btn('stay','继续取名',form),btn('discard','放弃并离开',()=>{draft=null;fn();},true));
 };
 function screen(tab,heading,sub,lock=false,msg=''){
  serial++;
  const rail=make('nav','atRail thRail'),sheet=make('section','atSheet thSheet');
  rail.append(row('atLogo',make('i','thMark'),make('b','','主题推推'),make('span','','十佳主题评选')));
  for(const [k,label,fn]of [
    ['all','报名墙',()=>list()],['following','我关注的',()=>list('following')],
    ['mine','我的主题号',()=>read(mine)],['rules','参加办法',rules],['back','回推推话题',exit]]){
   const e=btn(k,label,go(fn),k===tab);
   e.disabled=lock;e.setAttribute('aria-pressed',String(k===tab));rail.append(e);
  }
  const area=row('atMain'),foot=row('atFoot');
  sheet.append(make('h3','',heading),p(sub,'atSubtitle'),area,foot);
  page.replaceChildren(row('atHouse thDesk',rail,sheet));notice.textContent=msg;
  return {area,foot};
 }
 const read=next=>fetchPage({action:'read',tab:'all',page:1},next);
 function list(tab='all',page=1){
  fetchPage({action:'read',tab,page},()=>{where={tab,page:v.page};wall();});
 }
 const again=()=>list(where?.tab,where?.page);
 const why=m=>v.themes[m.category].note;
 const name=m=>m.title+' · '+m.number+' 号';
 const letter=m=>'【'+m.title+'】来报名啦！'+why(m);
 function rules(){
  const {area,foot}=screen('rules','十佳主题推推评选','原活动　2013 年 1 月 17 日至 2 月 17 日');
  area.append(p('先选自己感兴趣的主题，开通主题号，再用这个名字在报名墙留言。'),
   p('点别人的报名留言可以关注，成为这个主题号的盒粉。'),
   p('本机重温用当前盒号管理一个主题号，不用另设密码。大家只能看到主题名、编号和公开推推。报名后可以发推推。','thTip'));
  foot.append(btn('start','看我的主题号',()=>read(mine),true));
 }
 function wall(msg=''){
  const onlyFans=v.tab==='following',run=running(v.mine),page=v.page;
  const {area,foot}=screen(v.tab,onlyFans?'我关注的主题号':'十佳主题推推评选',
   (onlyFans?'我的盒粉收藏':'报名墙　点开主题名就能看报名留言')+'　'+page+' / '+v.pages,false,msg);
  if(!v.rows.length){
   area.append(p(onlyFans?'你还没有关注主题号。':'还没有人留言，来办一个主题号吧！','atCall'),
    p(onlyFans?'在报名墙挑一个喜欢的主题，点开留言，再点「成为盒粉」。':
     '你喜欢星座、生肖、笑话，还是课间故事？开通后记得用自己的主题号报名。','thTip'));
  }
  for(const m of v.rows){
   const e=btn('row-'+m.number,'',()=>visit(m.id),false,'thListing');
   e.append(make('b','',v.themes[m.category].label),make('span','',name(m)),make('small','',m.fans+' 位盒粉'),
     make('i','',m.mine?'我办的':m.following?'已关注':'看留言 ›'));
   e.setAttribute('aria-label',name(m)+'，'+m.fans+' 位盒粉，查看报名留言');area.append(e);
  }
  if(page>1)foot.append(btn('prev','上一页',()=>list(v.tab,page-1)));
  if(page<v.pages)foot.append(btn('next','下一页',()=>list(v.tab,page+1)));
  foot.append(btn('refresh','刷新',again));
  if(root.BoxThemeStream)foot.append(btn('stream',onlyFans?'关注动态':'读推推',
   ()=>stream(onlyFans?'following':'latest',null,again)));
  if(!onlyFans&&root.BoxThemeBoards)foot.append(btn('charts','每周推荐',()=>charts(again)));
  if(root.BoxThemePay)foot.append(btn('pay','周薪单',()=>payroll(again)));
  if(onlyFans)foot.append(btn('wall','去报名墙',()=>list(),true));
  else foot.append(btn('desk',run?'我的主题号':'开通主题号',()=>read(run?mine:start),true));
 }
 function visit(id){
  fetchPage({action:'visit',id},()=>{
   const m=v.channel;
   const {area,foot}=screen('',name(m),v.themes[m.category].label+'主题　'+m.fans+' 位盒粉');
   area.append(p(letter(m),'thLetter'),
    p(m.mine?'这是你办的主题号。':m.following?'你是这个主题号的盒粉。':'喜欢这个主题吗？关注后能在「我关注的」里找到它。','thTip'));
   foot.append(btn('directory','回目录',again),btn('update','刷新',()=>visit(m.id)));
   if(root.BoxThemeStream)foot.append(btn('articles','看主题推推',()=>stream('channel',m.id,()=>visit(m.id))));
   if(m.mine)foot.append(btn('manage','管理主题号',()=>read(mine),true));
   else if(m.following)foot.append(btn('unfollow','取消关注',()=>confirmFollow(m,false)));
   else foot.append(btn('follow','成为盒粉',()=>confirmFollow(m,true),true));
  });
 }
 function confirmFollow(m,join){
  const {area,foot}=screen('',join?'成为盒粉？':'取消关注？',name(m));
  area.append(p(join?'确认后加入「我关注的」。':'确认后从「我关注的」移出。','atCall'),
   p('你的主盒号和名字不会公开。'));
  foot.append(btn('wait','再想想',()=>visit(m.id)),
    btn('confirm',join?'确认关注':'确认取消',()=>send(join?'follow':'unfollow',{id:m.id}),true));
 }
 function mine(msg=''){
  const m=v.mine;
  const {area,foot}=screen('mine',running(m)?name(m):'我的主题号',m?states[m.state]:'一个主盒号可管理一个主题号',false,msg);
  if(root.BoxThemePay)foot.append(btn('pay','周薪单',()=>payroll(()=>read(mine))));
  if(!running(m)){
   area.append(p(m?.state==='declined'?'换个主题名再试一次吧。':'选一个感兴趣的主题，办自己的推推。','atCall'),
    p('从星座、生肖、笑话、校园里选一个，也可以自选。示例名可直接开通，自取的名字需要先审阅。'));
   foot.append(btn('start','选择主题',start,true));return;
  }
  if(m.state==='open')area.append(p(letter(m),'thLetter'),p('已经有 '+m.fans+' 位盒粉。','atCall'));
  else if(m.state==='ready')area.append(p('报名留言预览','atTip'),p(letter(m),'thLetter'),p('还没有公开。确认报名后，别人才可以看到并关注你。'));
  else area.append(p('主题名正在审阅中。','atCall'),p('主题名通过后，再用它到报名墙留言。'));
  foot.append(btn('retire',m.state==='waiting'?'撤回申请':'停办主题号',()=>confirmRetire(m)),
   btn('check','刷新',()=>read(mine)));
  if(m.state==='ready')foot.append(btn('announce','确认报名并留言',()=>send('announce',{id:m.id,publish:true}),true));
  if(m.state==='open'){
   foot.append(btn('post','看报名留言',()=>visit(m.id)));
   if(root.BoxThemeStream)foot.append(btn('write','发推推',()=>stream('write',null,()=>read(mine)),true));
  }
 }
 function confirmRetire(m){
  const open=m.state==='open';
  const {area,foot}=screen('mine',m.state==='waiting'?'撤回申请？':'停办主题号？',name(m));
  area.append(p(open?'停办将清空留言、正文和关注。达标周薪仍可领取。':'将撤回这个主题名。','atCall'),
    p('这个操作无法撤销。再开通会得到新编号。'));
  foot.append(btn('wait','再想想',()=>read(mine)),btn('confirm',open?'确认停办':'确认撤回',()=>send('retire',{id:m.id}),true));
 }
 function start(){
  if(running(v.mine)){mine();return;}
  draft={category:0,title:v.themes[0].title,changed:false};form();
 }
 function form(){
  const {area,foot}=screen('mine','你想办哪种主题推推？','主题名由当前盒号管理，不用另设密码。');
  const types=row('thTypes');
  v.themes.forEach((o,i)=>{
   const e=btn('cat-'+i,o.label,()=>{
    if(!draft.changed)draft.title=o.title;
    draft.category=i;form();
   },i===draft.category);
   e.setAttribute('aria-pressed',String(i===draft.category));types.append(e);
  });
  const field=make('input','thTitle');field.id='theme-title';field.maxLength=24;
  field.value=draft.title;field.autocomplete='off';field.setAttribute('aria-label','主题名');
  const counter=make('span','atCount'),next=btn('preview','预览申请',preview,true);
  const change=()=>{
   if(!draft)return;
   draft.title=field.value;draft.changed=draft.title!==v.themes[draft.category].title;
   const s=draft.title.trim();counter.textContent=[...s].length+' / 12';next.disabled=!title(s);
  };
  field.oninput=change;change();
  area.append(types,row('thField',make('b','','主题名'),field,counter),
   p('可用示例名或自取 2 到 12 个汉字或英文字母，请勿写个人信息。','atTip'),
   p(v.themes[draft.category].note,'thTip'));
  foot.append(btn('sample','用示例名',()=>{draft.changed=false;draft.title=v.themes[draft.category].title;form();}),next);
 }
 function preview(){
  const label=draft.title.trim(),o=v.themes[draft.category],custom=o.title!==label;
  const {area,foot}=screen('mine',label,o.label+'主题　'+(custom?'自取名先审阅':'本机示例名'));
  area.append(p(o.note,'thLetter'),p('开通后要另外确认报名。只有报名后才会出现在报名墙上。','thTip'));
  foot.append(btn('edit','改一改',form),btn('confirm',custom?'同意审阅并申请':'确认开通',
    ()=>send('register',{category:draft.category,title:label,review:true}),true));
 }
 function send(action,fields){
  let requestId;
  try{requestId=nonce();}catch{notice.textContent='请重新打开报名墙。';return;}
  pending={action,version:v.version,requestId,confirmed:true,...fields};fetchPage(pending);
 }
 function trouble(error,write){
  const code=error?.code||'';
  const known=String(code).startsWith('THEME_')||error?.status>=400&&error?.status<500;
  const hints={THEME_TITLE:'请用汉字或英文取名，避开官方称呼和联系方式。',THEME_GONE:'这个主题号暂时看不到了。',
    THEME_STALE:'主题号或关注有变化，请重新查看。',THEME_SELF:'不能给自己当盒粉。',THEME_ROOM:'请回当前站台重试。'};
  const retry=!known&&write;
  if(!retry)pending=null;
  const {area,foot}=screen('','核对主题推推','报名墙');
  area.append(p(hints[code]||(retry?'回信尚未确认，请先核对原单。':'暂时无法完成，请重新查看。'),'atCall'));
  if(retry)foot.append(btn('retry','核对原单',()=>fetchPage(pending),true));
  if(draft&&code==='THEME_TITLE')foot.append(btn('edit','回去取名',form));
  foot.append(btn('again','刷新报名墙',go(()=>list())));
 }
 async function fetchPage(fields,next){
  if(!here()||busy||!fields)return;
  const stamp=++serial,write=fields===pending,body={owner:account,scene,server,...fields};
  busy=true;notice.textContent='';page.replaceChildren(p('正在查看主题推推…','ttWaiting'));
  try{
   const d=await request(path,{method:'POST',body,adoptProfile:false});
   if(!here()||stamp!==serial)return;
   if(!validBoard(d,body))throw Error('回单不完整');
   v=d.desk;busy=false;
   if(!write){pending=null;next();return;}
   const msg=d.replayed?'核对原单后已显示最新记录。':
     ({follow:'已成为盒粉。',unfollow:'已取消关注。',register:d.receipt.state==='ready'?'已开通，请确认报名。':'已送审。',
       announce:'报名留言已展示。',retire:'已撤下主题号。'})[body.action];
   pending=draft=null;
   where={tab:'all',page:1};
   if(['register','retire','announce'].includes(body.action))mine(msg);
   else wall(msg);
  }catch(e){
   if(!here()||stamp!==serial)return;
   busy=false;trouble(e,write);
  }
 }
 return {open:()=>list(),close};
}
root.BoxTuituiThemes={create};
})(window);
