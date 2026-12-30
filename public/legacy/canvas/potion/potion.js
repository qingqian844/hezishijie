(function(root){
 'use strict';
 const pages=root.BoxPotionPages,chapters=Object.keys(pages),story=location.hash.slice(1);
 if(!Object.hasOwn(pages,story))return;
 const page=pages[story],rows=page.rows;
 const places={'3':'巴拉布城西','4':'巴拉布城东',matou:'码头',oasis:'绿洲',square:'盒子广场'};
 const art={
  louis:'../../world-atlas/assets/characters/louis88.png',mino:'../../UI/spirit-learning/mino-v1.svg',
  spinach:'../summer/spinach.svg',flask:'flask.svg',silhouette:'silhouette.svg',pier:'pier.svg',print:'print.svg',
  egg:'egg.svg',green:'green.svg',measure:'measure.svg',warn:'warn.svg',opening:'opening.svg',rest:'rest.svg',
  cream:'../../map/npc/restored/park-snack.svg',yam:'../../world-atlas/assets/characters/yambean-classic.png',
  poster:'poster.svg',pin:'pin.svg',star:'star-bottle.svg',heroCure:'star-cure.svg',leafCure:'leaf-cure.svg'
 };
 const integer=n=>Number.isSafeInteger(n)&&n>=0;
 const ticket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
 const request=t=>typeof t==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(t);
 const exact=(a,b)=>!!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
 const bits=row=>(1<<row.facets.length)-1;
 const prefix=(row,n)=>row.order.slice(0,n).reduce((mask,bit)=>mask|(1<<bit),0);
 const validMarks=(row,marks)=>integer(marks)&&(!marks||!!row&&(
  row.facets?marks<bits(row)&&(!row.order||row.order.some((_,i)=>prefix(row,i)===marks)):
  row.turns&&marks<row.turns.length));
 // Rebuild the possible preceding position from the last successful action.
 // Its station need not be today's station. Its input must still match the step.
 function receiptOK(book,key,account){
  const r=book.last,{step,marks}=book,route=pages[key].rows;
  if(!step&&!marks)return r===null;
  const i=marks?step:step-1,row=route[i];
  if(!row||!r||r.account!==account||r.story!==key||r.scene!==row.room||r.action!==row.action||
     !integer(r.server)||r.server<1||r.server>120||!integer(r.createdAt)||!request(r.requestId)||
     !ticket(r.ticket)||!ticket(r.after)||r.ticket===r.after||r.changed!==true||r.step!==step||r.marks!==marks)return false;
  const allowed=['account','server','scene','story','action','requestId','ticket','step','marks','after','changed','createdAt'];
  if(row.facets){
   const after=marks||bits(row);
   if(!integer(r.facet)||r.facet>=row.facets.length||!(after&(1<<r.facet))||!validMarks(row,after^(1<<r.facet)))return false;
   allowed.push('facet');
  }else{
   const answer=row.turns?row.turns[(marks||row.turns.length)-1].answer:row.answer;
   if(answer!==undefined){if(r.answer!==answer)return false;allowed.push('answer');}
  }
  return allowed.length===Object.keys(r).length&&allowed.every(k=>Object.hasOwn(r,k));
 }
 function verify(data,body,same){
  const {profile:p,summer:s,receipt:r,replayed}=data;
  if(!same(s)||!same(p)||!s.books)return false;
  for(const [i,key] of chapters.entries()){
   const b=s.books[key],route=pages[key].rows,q=p.summerStories?.[key],previous=chapters[i-1]??null;
   if(!b||!ticket(b.ticket)||!integer(b.step)||b.step>route.length||!validMarks(route[b.step],b.marks)||
      b.step!==(q?.step??0)||b.marks!==(q?.marks??0)||b.done!==(b.step===route.length)||
      b.previous!==previous||b.next!==(chapters[i+1]??null)||b.place!==(route[b.step]?.room??null)||
      b.locked!==(!!previous&&!s.books[previous].done)||b.locked&&(b.step||b.marks)||
      !receiptOK(b,key,s.account))return false;
  }
  if(!body)return !r;
  const b=s.books[story];
  return !p.visitOwner&&!p.visitTeamId&&!b.locked&&typeof replayed==='boolean'&&body.story===story&&
   exact(r,b.last)&&r.ticket===body.ticket&&r.after===b.ticket&&r.requestId===body.requestId&&
   r.action===body.action&&r.scene===s.scene&&r.server===s.server&&r.answer===body.answer&&r.facet===body.facet;
 }
 let review=null,missing='';
 function draw({$,source,scene,list,nav,note,button,el,go,send,refresh,redisplay}){
  const {profile,summer}=source,book=summer.books[story],{step,marks,done,locked,last}=book;
  const active=chapters.find(key=>!summer.books[key].done);
  const previous=Number.isInteger(review)&&review>=0&&review<step;
  const idx=previous?review:step,row=rows[idx],turn=row?.turns?.[marks],spot=places[book.place];
  const route=(destination)=>go(destination,'potion',true);
  const link=(label,destination)=>button(nav,label,()=>route(destination),'accept');
  const pic=(name,caption='')=>{
   const img=el('img',null,'item item-'+name);img.src=art[name];img.alt=caption;img.draggable=false;return img;
  };
  const box=(cls,...kids)=>{const e=el('div',null,cls);e.append(...kids);return e;};
  const record=(value,name)=>send({story,action:row.action,ticket:book.ticket,...(name?{[name]:value}:{})});
  $('title').textContent=page.name;
  $('series').textContent='精灵药水手记 · '+(chapters.indexOf(story)+1);
  $('place').textContent='第 '+summer.server+' 站 · '+(places[scene]||'任务书');
  const track=box('track');
  track.setAttribute('role','group');track.setAttribute('aria-label','手记进度');
  rows.forEach((point,i)=>{
   const label=i<step?'✓ '+point.tag:(i+1)+' '+point.tag;
   const mark=button(track,label,()=>{review=i;redisplay();},i===idx?'now':i<step?'past':'future',i>=step||locked);
   if(i===idx)mark.setAttribute('aria-current','step');
  });
  const stage=box('stage'),card=box('card'),caption=el('b','','ribbon');
  const display=box('illustration'),heading=el('h2'),copy=el('p',null,'story'),choices=box('choices');
  list.append(track,box('leaf',stage,card));stage.append(caption,display);card.append(heading,copy,choices);
  function show(label,images,title,text){
   caption.textContent=label;heading.textContent=title;copy.textContent=text;
   display.setAttribute('data-count',String(images.length));
   for(const key of images)display.append(pic(key));
  }
  const returnHere=()=>{review=null;redisplay();};
  const info=value=>choices.append(el('p',value,'memo'));
  let tip=last?'上次记录在第 '+last.server+' 站 · '+places[last.scene]:'从药水手记中选一条线索。';
  if(locked){
   const target=pages[active];
   show('前章未完成',[page.cover],'还差一段线索','请先完成《'+target.name+'》，再继续这段故事。');
   link('去看'+target.name,'continue');tip='每章只接续自己的上一段记录。';
  }else if(previous){
   show('回看 · '+places[row.room],row.art,row.title,row.memory);
   info('本页只读，点击上方带勾的线索可以翻看。');
   button(nav,done?'回到结尾':'回到进度',returnHere,'accept');
  }else if(done){
   show('本章完成',[page.cover],page.name,page.finish);
   info('已记下 '+rows.length+' 条线索。');
   if(active&&active!==story)link('继续'+pages[active].name,'continue');
   else if(!active&&page.end&&scene!=='oasis')link('回绿洲',page.end);
   button(nav,'翻看线索',()=>{review=0;redisplay();},'quiet');
  }else if(scene!==book.place||profile.visitOwner||profile.visitTeamId){
   show('下一站 · '+spot,row.art,step?row.title:page.name,step?'到'+spot+'找发光的药瓶，沿着「'+row.tag+'」这条线索继续。':page.intro);
   if(book.place==='square'&&scene!=='4')info('先到巴拉布城东，从广场入口进去。');
   else if(book.place==='matou'&&scene!=='4')info('先到巴拉布城东，从码头入口进去。');
   else info('到达后，点场景中带叹号的药瓶继续。');
   link('去'+spot,book.place);
  }else{
   show(places[scene]+' · '+(idx+1)+' / '+rows.length,turn?.art||row.art,turn?.title||row.title,turn?.copy||row.copy);
   if(row.facets){
    display.replaceChildren();display.className='targets '+row.action;
    if(row.action==='poster')display.append(el('b','一秒变超人药水','advert'),el('small','巴拉布城西有售','where'));
    let total=0;
    for(const [i,[img,label]] of row.facets.entries()){
     const picked=!!(marks&(1<<i));
     if(picked)total++;
     const b=button(display,'',()=>{
      if(row.order&&i!==row.order.find(k=>!(marks&(1<<k)))){
       note('先看看'+row.facets[row.order.find(k=>!(marks&(1<<k)))][1]+'的脚印。',true);return;
      }
      record(i,'facet');
     },picked?'recorded':'',picked);
     b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(picked));
     b.append(pic(img),el('span',(picked?'✓ ':'')+label));
    }
    info(row.replies&&marks?row.replies[Math.log2(marks)]:'已记下 '+total+' / '+row.facets.length+' 处');
   }else if(row.options){
    const answer=turn?.answer??row.answer;
    function buttons(){
     if(row.action==='float')display.className='illustration floating';
     if(row.bottles){
      display.replaceChildren();display.className='targets trade';
      info(row.action==='offer'?'第一步 · 交出解药':'第二步 · 换回解药');
     }
     for(const [key,label] of row.options){
      const choose=()=>{
       if(key!==answer){note(turn?.wrong||row.wrong,true);return;}
       record(key,'answer');
      };
      if(!row.bottles){button(choices,label,choose);continue;}
      const bottle=button(display,'',choose);
      bottle.setAttribute('aria-label',label);
      bottle.append(pic(key==='hero'?'heroCure':'leafCure'),el('span',label));
     }
    }
    if(row.measure){
     display.className='illustration shell';
     button(choices,'用量尺比一比',()=>{
      display.className='illustration measure';display.replaceChildren(pic('measure','精灵蛋比虚线矮了'));
      choices.replaceChildren();buttons();note('虚线是用药前的轮廓，绿色是现在的精灵蛋。');
     },'accept');
    }else{
     if(turn)display.className='illustration trial';
     buttons();
    }
   }else button(choices,row.label,()=>record(),'accept');
  }
  if(missing){
   tip=last?.requestId===missing?'已查回第 '+last.server+' 站的原记录，进度没有重复推进。':'已重读当前进度，请按手记继续。';
   missing='';
  }
  note(tip);
  button(nav,'刷新',refresh,'quiet');button(nav,'剧情任务书',()=>route('book'),'quiet');
  button(nav,'返回场景',()=>go(),'quiet');
 }
 root.BoxCounter({path:'/api/summer',draw,verify,watch:p=>chapters.map(k=>p.summerStories?.[k]),
  onLoad:()=>{review=null;},
  receiptCheck:body=>{
   missing=body.requestId;
   return {readOnly:true,note:'这条线索还没核实。核对收据只会重读手记，不会再次作答。'};
  }});
})(window);
