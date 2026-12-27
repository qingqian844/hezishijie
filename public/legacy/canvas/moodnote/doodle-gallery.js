// 推推涂鸦板。画室是原作的唯一来源，放大前再次读取公开状态。
(function(root){
'use strict';
const path='/api/tuitui/doodles/action';
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const name=s=>typeof s==='string'&&!!s.trim()&&s.length<=120&&!/[\p{Cc}\u2028\u2029]/u.test(s);
const stamp=t=>nat(t)&&t<=8640000000000000-28800000;
function strokes(lines){
 let points=0;
 return Array.isArray(lines)&&lines.length>0&&lines.length<=360&&lines.every(a=>{
  if(!Array.isArray(a)||a.length<4||a.length%2||typeof a[0]!=='string'||!/^#[a-f0-9]{6}$/.test(a[0])||
     !nat(a[1])||a[1]<1||a[1]>36||(points+=a.length/2-1)>6000)return false;
  return a.every((v,i)=>i<2||nat(v)&&v<(i%2?540:720));
 })&&lines.some(a=>a[0]!=='#ffffff');
}
const row=r=>r&&uuid(r.id)&&name(r.name)&&typeof r.mine==='boolean'&&strokes(r.art)&&
 stamp(r.submittedAt)&&stamp(r.featuredAt);
function validGallery(d,b){
 const v=d?.gallery;
 if(!v||d.profile||d.receipt||v.account!==b.owner||v.server!==b.server||v.scene!==b.scene||v.feed!==b.feed)return false;
 if(b.action==='view')return row(v.entry)&&v.entry.id===b.id;
 return nat(v.total)&&v.pages===Math.max(1,Math.ceil(v.total/4))&&v.page===Math.min(b.page,v.pages)&&
  Array.isArray(v.rows)&&v.rows.length===Math.min(4,v.total-(v.page-1)*4)&&
  v.rows.every(row)&&new Set(v.rows.map(r=>r.id)).size===v.rows.length;
}
const date=t=>{const d=new Date(t+28800000);return d.getUTCFullYear()+' 年 '+(d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';};
function create({page,notice,profile,request,make,button,valid,back}){
 const {account,scene,server}=profile();
 const scope=page.ownerDocument?.getElementById('ttScope'),old=scope?.textContent;
 const caption='画室公开作品 · 显示作者昵称';
 let active=true,serial=0,busy=false,place=1;
 const here=()=>active&&valid()&&profile()?.account===account&&profile()?.scene===scene&&profile()?.server===server;
 function close(){
  active=false;serial++;
  if(scope&&scope.textContent===caption)scope.textContent=old;
 }
 const exit=()=>{close();back();};
 const p=(s,style='atNote')=>make('p',style,s);
 const box=(style,...kids)=>{const el=make('div',style);el.append(...kids);return el;};
 const btn=(key,label,fn,style='')=>{
  const born=serial;
  const el=button(label,()=>{if(born===serial&&here()&&!busy)fn();},style);
  el.id='doodle-'+key;return el;
 };
 function screen(tab,title,note){
  serial++;notice.textContent='';
  const rail=make('nav','atRail dgRail'),sheet=make('section','atSheet');
  rail.append(box('atLogo',make('i','dgPencil','✎'),make('b','','推推涂鸦板'),make('span','','小画家画廊')));
  for(const [k,label,fn]of [['featured','推荐作品',()=>read(1)],
    ['rules','作品怎么来',rules],['back','回推推话题',exit]]){
   const el=btn(k,label,fn,k===tab?'primary':'');el.setAttribute('aria-pressed',String(k===tab));rail.append(el);
  }
  const area=box('atMain dgArea'),foot=box('atFoot');
  sheet.append(make('h3','',title),p(note,'atSubtitle'),area,foot);
  page.replaceChildren(box('atHouse dgDesk',rail,sheet));
  return {area,foot};
 }
 function draw(){
  root.parent.postMessage({type:'box-world:journey-go',rule:'artistTalk',destination:'draw',
   target:{account,server,scene}},root.location.origin);
 }
 function rules(){
  const {area,foot}=screen('rules','推荐作品从哪里来','涂鸦板与画室共用原画');
  area.append(p('到画室画一幅涂鸦，确认以昵称公开，再把作品送审。'),
   p('本机主持人从画室已公开的作品里挑选，推荐页按推荐时间展示。点小图可以放大欣赏。','atCall'),
   p('原画撤回或被退回后，涂鸦板也会撤图。移出推荐仍可在画室查看原作。'));
  foot.append(btn('return','回推荐作品',again),btn('draw','去画室画画',draw,'primary'));
 }
 const again=()=>read(place);
 function read(target){
  load({action:'read',page:target},v=>{
   place=v.page;
   const {area,foot}=screen('featured','推荐作品','共 '+v.total+' 幅　点小图放大　'+v.page+' / '+v.pages);
   if(!v.total)area.append(p('画框在等第一幅作品','atCall'),
    p('可以先到画室创作。已公开的作品经过推荐，才会出现在这里。'));
   else{
    const grid=box('dgGrid');
    v.rows.forEach((r,i)=>{
     const tile=btn('row-'+i,'',()=>view(r.id),'dgTile');
     const author=r.name+(r.mine?' · 我':'');
     tile.append(root.BoxStrokes.paper(r.art,author+'的涂鸦'),
      box('dgLabel',make('b','',author),make('small','',date(r.submittedAt)),make('em','','放大看 ›')));
     tile.setAttribute('aria-label',author+'，'+date(r.submittedAt)+'的涂鸦，放大看');grid.append(tile);
    });
    area.append(grid);
   }
   if(v.page>1)foot.append(btn('prev','上一页',()=>read(v.page-1)));
   if(v.page<v.pages)foot.append(btn('next','下一页',()=>read(v.page+1)));
   foot.append(btn('refresh','刷新作品',again),btn('draw','去画室画画',draw,'primary'));
  });
 }
 function view(id){
  load({action:'view',id},v=>{
   serial++;
   const r=v.entry;
   const side=make('section','dgInfo');
   side.append(p('✦　推荐作品　✦','dgTag'),make('h3','',r.name),p(r.mine?'我画的':'画室小画家','atTip'),
    p('投稿于 '+date(r.submittedAt),'dgTime'),p('推荐于 '+date(r.featuredAt),'dgTime'),
    btn('return','回涂鸦板',again,'primary'),btn('update','重读原作',()=>view(id)));
   page.replaceChildren(box('dgView',box('dgCanvas',root.BoxStrokes.paper(r.art,r.name+'的涂鸦')),side));
  });
 }
 async function load(fields,show){
  if(!here()||busy)return;
  const born=++serial,body={owner:account,scene,server,feed:'featured',...fields};
  busy=true;notice.textContent='';page.replaceChildren(p('正在打开涂鸦板…','ttWaiting'));
  try{
   const d=await request(path,{method:'POST',body,adoptProfile:false});
   if(!here()||born!==serial)return;
   if(!validGallery(d,body))throw Error('涂鸦记录不全');
   busy=false;show(d.gallery);
  }catch{
   if(!here()||born!==serial)return;
   busy=false;
   const {area,foot}=screen('','请重新查看涂鸦板','画室公开作品');
   area.append(p('画作或连接有变化，请刷新看看。','atCall'));
   foot.append(btn('restart','刷新作品',again,'primary'));
  }
 }
 return {open(){if(here()){if(scope)scope.textContent=caption;again();}},close};
}
root.BoxDoodleGallery={create};
})(window);
