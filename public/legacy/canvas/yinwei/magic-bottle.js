// 2012 年麻辣课堂第二课。每次各用一份和瓶中变化为本机重温设定。
(function(root){
'use strict';
const colours=['white','red','purple','three','five','seven'];
const names=['白色花粉','红色花粉','紫色花粉','三色花粉','五色花粉','七色花粉'];
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const stamp=n=>uint(n)&&Number.isFinite(new Date(n+28800000).getTime());
const title=id=>names[colours.indexOf(id)];
const item=(v,id)=>v.rows[colours.indexOf(id)];
function valid(v,owner,server){
 if(!v||v.account!==owner||v.scene!=='4'||v.server!==server||typeof v.ticket!=='string'||
   !/^[a-f0-9]{32}$/.test(v.ticket)||!uint(v.total)||!uint(v.stones)||typeof v.enrolled!=='boolean'||
   !v.enrolled&&(v.stones!==0||v.total!==0)||!Array.isArray(v.rows)||v.rows.length!==6||
   !colours.every((id,i)=>{
    const row=v.rows[i];
    return row?.id===id&&row.name===names[i]&&uint(row.held)&&uint(row.times);
   })||v.rows.reduce((sum,row)=>sum+row.times,0)!==v.total)return false;
 const last=v.last;
 return v.total===0?last===null:last?.number===v.total&&stamp(last.at)&&item(v,last.colour)?.times>0;
}
function checked(data,b,prev){
 const v=data.bottle,r=data.receipt,a=r?.after,z=r?.before,old=item(prev,b.colour);
 if(typeof data.replayed!=='boolean'||!v.enrolled||v.ticket===prev.ticket||!stamp(r?.at)||
   r.requestId!==b.requestId||r.ticket!==b.ticket||r.action!=='mix'||r.colour!==b.colour||
   r.scene!=='4'||r.server!==prev.server||r.number!==prev.total+1||v.total<r.number||
   z?.stones!==prev.stones||z.held!==old.held||z.times!==old.times||
   a?.stones!==z.stones-1||a.held!==z.held-1||a.times!==z.times+1)return false;
 if(v.total===r.number&&(v.last.at!==r.at||v.last.colour!==r.colour))return false;
 if(!data.replayed&&(v.total!==r.number||v.stones!==a.stones))return false;
 return v.rows.every((row,i)=>{
  const add=Number(row.id===b.colour),before=prev.rows[i];
  return row.times>=before.times+add&&(data.replayed||row.held===before.held-add);
 });
}
function time(ms){
 const d=new Date(ms+28800000);
 return d.toISOString().slice(0,16).replace('T',' ');
}
function nonce(){
 return Array.from(root.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
}
const messages={
 BOTTLE_RECORD:'实验记录与配料有出入，请重新核对。',
 BOTTLE_STALE:'配料或记录有变化，请重新核对。',
 BOTTLE_STONES:'恶魔石不够了，请先核对余量。',
 BOTTLE_POLLEN:'这种花粉不够了，请先核对余量。',
 BOTTLE_PAUSE:'正在更新，请稍后核对原单。',
 BOTTLE_ROOM:'站台有变化，请回城东重新上课。',
 BOTTLE_PLACE:'请到巴拉布城东找啾啾。',
 BOTTLE_CONFLICT:'与已保存的回单不符，请重新核对。'
};
function create({stage,owner,server,request,live,el,button,back,go}){
 let v=null,mode='loading',selected=null,pending=null,receipt=null,replayed=false,
  notice='',reading=false,saving=false;
 const move=next=>{
  mode=next;notice='';
  if(next==='history')selected=v.last?.colour??null;
  if(next==='choose')selected=selected&&item(v,selected).held?selected:null;
  draw();
 };
 const tap=(key,label,fn,cls='',off=false)=>{
  const btn=button(label,()=>{if(live()&&!saving&&stage.contains(btn))fn();},'mbButton '+cls,off||saving);
  btn.dataset.mb=key;return btn;
 };
 const image=(src,alt='')=>{
  const img=el('img');img.src=src;img.alt=alt;img.draggable=false;return img;
 };
 const p=(s,c='')=>el('p',c,s);
 const heading=s=>el('h2','',s);
 const group=(cls,...kids)=>{const d=el('div',cls);d.append(...kids);return d;};
 const line=(label,before,after)=>group('mbLine',el('span','',label),el('b','',before+' → '+after));
 async function read(){
  if(reading||saving||!live())return;
  reading=true;notice='';mode='loading';v=receipt=pending=selected=null;draw();
  try{
   const data=await request('/api/magic-bottle',{adoptProfile:false});
   if(!live())return;
   if(!valid(data?.bottle,owner,server))throw Error();
   v=data.bottle;mode='choose';
  }catch(e){
   mode='error';notice=messages[e?.code]||'还没读到完整记录，请重新核对。';
  }finally{reading=false;if(live())draw();}
 }
 async function mix(){
  if(reading||saving||!live()||!v)return;
  if(!pending){
   if(mode!=='confirm'||!selected||!v.enrolled||!v.stones||!item(v,selected).held)return;
   try{pending={action:'mix',colour:selected,ticket:v.ticket,requestId:nonce(),confirmed:true};}
   catch{mode='error';notice='没有生成实验编号，请重新打开课堂。';draw();return;}
  }
  const body=pending;
  saving=true;notice='';mode='confirm';draw();
  try{
   const data=await request('/api/magic-bottle/action',{method:'POST',body,adoptProfile:false});
   if(!live())return;
   if(!valid(data?.bottle,owner,server)||!checked(data,body,v))throw Error();
   v=data.bottle;receipt=data.receipt;replayed=data.replayed;
   pending=null;mode='done';
  }catch(e){
   if(!e?.status||e.status>=500){
    notice=messages[e?.code]||'结果还未确认。请按原单重试，不会重复扣料。';
    mode='retry';
   }else{
    pending=null;mode='error';notice=messages[e?.code]||'这次实验没有核对上，请重读记录。';
   }
  }finally{saving=false;if(live())draw();}
 }
 function bench(){
  const active=mode==='done'||mode==='history'&&selected;
  const home=mode==='choose'||mode==='confirm'||mode==='retry';
  const board=el('section','mbBench');
  board.dataset.colour=selected||'none';
  const key=active?'mixed':home&&selected?'ready':'empty';
  board.dataset.flask=key;
  const flavour=active?title(selected)+' · 瓶中变化':home&&selected?
   title(selected)+(pending?' · 待核对':' · 尚未投入'):'魔法瓶';
  const bottle=group('mbFlask',el('i','mbLiquid'),image('../cupid/bottle.svg','魔法瓶'));
  for(let i=0;i<6;i++)bottle.append(el('i','mbBubble'));
  const strip=group('mbStock',image('../rafts/stone.svg'),el('span','','恶魔石'),
    el('strong','',v.stones+' 颗'));
  strip.setAttribute('aria-label','当前剩余配料');
  if(selected)strip.append(el('i','mbDust'),el('span','',title(selected).slice(0,-2)),
    el('strong','',item(v,selected).held+' 份'));
  board.append(el('b','mbChalk',flavour),bottle,strip);
  return board;
 }
 function swatches(history){
  const palette=el('div','mbPalette');
  for(const row of v.rows){
   const chosen=row.id===selected;
   const b=tap('colour-'+row.id,'',()=>{
    selected=row.id;draw();
    stage.querySelector('[data-mb="colour-'+row.id+'"]')?.focus?.({preventScroll:true});
   },'mbColour',history&&!row.times);
   b.dataset.colour=row.id;b.setAttribute('aria-pressed',String(chosen));
   b.setAttribute('aria-label',row.name);
   b.append(el('i','mbDust'),el('span','',row.name),el('b','',history?row.times+' 次':row.held+' 份'));
   palette.append(b);
  }
  return palette;
 }
 function chooser(page){
  const row=selected&&item(v,selected),any=v.rows.some(r=>r.held>0);
  const missing=!v.enrolled?'先去密道登记昆塔，再挑战浮石小怪。':
   !v.stones&&!any?'缺恶魔石和花粉，先去收集配料吧！':
   !v.stones?'缺 1 颗恶魔石，去挑战浮石小怪吧！':
   !any?'没有花粉，去农场放飞蝴蝶吧！':
   row&&!row.held?'这种花粉用完了，可以换一种。':'';
  const ready=!!row&&!missing;
  page.append(heading('选一种花粉'),swatches(false),
   p(missing||(row?'已选'+row.name+'，预览不会扣料。':'挑一份花粉，和恶魔石一起放进瓶子。'),'mbHint'),
   group('mbBar',tap('refresh','刷新配料',read),
    missing?tap('get','去取配料',()=>move('sources'),'mbPrimary'):
     tap('preview','预览配料',()=>move('confirm'),'mbPrimary',!ready)));
 }
 function sources(page){
  const stone=group('mbSource',image('../../UI/expeditions/pumice.svg'),
   group('mbText',el('b','','恶魔石'),p(v.enrolled?'战胜浮石小怪，本机每胜得 1 颗。':'先到密道找铁甲守卫，登记昆塔。'),p('原文中的热砂荒漠，在地图上找砂砾荒漠。','mbSmall')));
  const farm=group('mbSource',el('i','mbButterfly'),
   group('mbText',el('b','','花粉'),p('到农场放飞蝴蝶，等它采好再回蝴蝶之家取粉。')));
  const paths=v.enrolled?[tap('swamp','去迷幻沼泽',()=>go('illusionSwamp')),
   tap('desert','去砂砾荒漠',()=>go('gravelDesert'))]:
   [tap('enroll','前往密道',()=>go('enroll'))];
  page.append(heading('配料在哪里？'),farm,group('mbBar',tap('pollen','去蝴蝶之家',()=>go('pollen'))),
   stone,group('mbBar',...paths));
 }
 function confirm(page){
  const row=item(v,selected);
  page.append(heading(saving?'正在核对实验记录…':pending?'这次实验完成了吗？':'把配料投入魔法瓶？'),
   group('mbReceipt',line('恶魔石 · 颗',v.stones,v.stones-1),line(row.name+' · 份',row.held,row.held-1)),
   p(notice||(saving?'正在确认，请稍等。':'确认后消耗以上配料，自动保存实验记录。'),'mbHint'));
  if(mode==='retry')page.append(group('mbBar',tap('retry','重试原操作',mix,'mbPrimary')));
  else page.append(group('mbBar',tap('cancel','再想想',()=>move('choose')),tap('mix','确认投入',mix,'mbPrimary')));
 }
 function done(page){
  const {before,after,number,colour}=receipt;
  page.append(heading('第 '+number+' 次实验成功！'),
   group('mbReceipt',line('恶魔石 · 颗',before.stones,after.stones),
    line(title(colour)+' · 份',before.held,after.held)),
   p(replayed?'已核对原回单，没有再次扣料。':'看，瓶里的颜色变了！记录已保存。','mbHint'),
   group('mbBar',tap('records','查看记录',()=>move('history')),tap('again','继续实验',()=>move('choose'),'mbPrimary')));
 }
 function history(page){
  if(!v.last){
   page.append(heading('实验记录'),p('还没有做过实验。把恶魔石和一份花粉投入魔法瓶，看看会发生什么！','mbHint'),
    group('mbBar',tap('start','回实验桌',()=>move('choose'),'mbPrimary')));
   return;
  }
  page.append(heading('实验记录 · 共 '+v.total+' 次'),swatches(true),
   p('最近一次　'+time(v.last.at)+'　'+title(v.last.colour),'mbHint'),
   p('点亮过的颜色可以反复重温，不扣配料。','mbSmall'));
 }
 function draw(){
  if(!live())return;
  const panel=el('section','mbCard'),head=el('header'),body=el('div','mbBody');
  panel.dataset.mode=mode;
  const locked=reading||saving||mode==='retry'||mode==='error';
  head.append(image('../../world-atlas/assets/characters/jiujiu.png'),el('h1','','趣味实验课'));
  for(const [id,label] of [['choose','实验桌'],['sources','取配料'],['history','实验记录']]){
   const tab=tap(id,label,()=>move(id),'mbTab',locked||mode==='confirm');
   tab.setAttribute('aria-pressed',String(id===mode));head.append(tab);
  }
  head.append(tap('back','返回课堂',back,'mbBack'));
  if(!v||mode==='error'){
   body.classList.add('mbWaiting');
   body.append(heading(notice||'正在清点配料…'));
   if(!reading)body.append(tap('reload','重新核对',read,'mbPrimary'));
  }else{
   const page=el('section','mbPage');page.setAttribute('aria-live','polite');
   ({choose:chooser,sources,confirm,retry:confirm,done,history})[mode](page);
   body.append(bench(),page);
  }
  panel.append(head,body,el('footer','','麻辣课堂第二课　·　2012 年 9 月 20 日至 26 日　　本机重温设定　·　恶魔石和花粉各用一份，观察瓶中变色。'));
  stage.replaceChildren(panel);
 }
 read();
 return {draw,writing:()=>saving};
}
root.BoxMagicBottle=Object.freeze({create});
})(window);
