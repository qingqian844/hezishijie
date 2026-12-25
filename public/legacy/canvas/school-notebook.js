// Shared notebook validation and layout. A returned old receipt is matched
// to its own page, which can precede the latest committed page.
(function(root){
 'use strict';
 root.SchoolNotebook=function({book,steps,chapters,art,paint,trigger,wait,labels}){
  function verify({story:d,receipt:r,serverTime:time,replayed},b,same){
   if(!same(d)||d.book!==book||!Number.isSafeInteger(time)||!Number.isSafeInteger(d.revision)||
      d.revision<0||d.revision>steps.length||d.done!==(d.revision===steps.length)||
      !Array.isArray(d.journal)||d.journal.length!==d.revision||
      typeof d.ticket!=='string'||!/^[a-f0-9]{32}$/.test(d.ticket))return false;
   const used=new Set();
   for(let i=0;i<d.revision;i++){
    const row=d.journal[i],[,action,choices]=steps[i];
    if(!row||row.action!==action||!choices.includes(row.choice)||!Number.isSafeInteger(row.at)||
       row.at>time||row.at<(d.journal[i-1]?.at??0)||used.has(action+'/'+row.choice))return false;
    used.add(action+'/'+row.choice);
   }
   const event=d.journal.findIndex(v=>v.action===trigger);
   if(event<0?d.readyAt!==null:d.readyAt!==d.journal[event].at+wait||
      d.journal.slice(event+1).some(v=>v.at<d.readyAt))return false;
   if(!b)return r===undefined&&replayed===undefined;
   if(!r||typeof replayed!=='boolean'||!Number.isSafeInteger(r.revision)||r.revision<1||
      r.revision>d.revision||!replayed&&r.revision!==d.revision)return false;
   const row=d.journal[r.revision-1];
   return r.book===book&&r.server===d.server&&r.scene===d.scene&&r.scene===steps[r.revision-1][0]&&
    r.ticket===b.ticket&&r.ticket!==d.ticket&&r.requestId===b.requestId&&r.action===b.action&&
    r.choice===b.choice&&r.choice===row.choice&&r.action===row.action&&r.at===row.at;
  }
  function draw({$,source:{story,serverTime},scene,list,nav,note,button,el,go,send,refresh,redisplay}){
   const n=story.revision,route=$('route'),left=Math.max(0,(story.readyAt||0)-serverTime);
   const index=left?story.journal.findIndex(v=>v.action===trigger):n;
   const place=steps[index]?.[0],target=place!==scene?place:null;
   route.replaceChildren();
   for(let i=0;i<chapters.length;i++){
    const [at,label]=chapters[i],next=chapters[i+1]?.[0]??steps.length;
    const past=index>=next,active=index>=at&&!past;
    const li=el('li',(past?'✓':i+1)+'  '+label,past?'past':active?'active':'');
    if(active)li.setAttribute('aria-current','step');route.append(li);
   }
   const stage=el('div',null,'stage'),page=el('div',null,'page'),tray=el('div',null,'tray');
   list.append(stage,page);
   function picture(box,key,cls=key,alt=''){
    const im=el('img',null,cls);im.alt=alt;im.draggable=false;im.src=art[key];box.append(im);return im;
   }
   function card(box,label,fn,cls,disabled=false){
    const b=button(box,null,fn,cls,disabled);b.setAttribute('aria-label',label);return b;
   }
   function narrate(tag,title,copy,hint){
    page.replaceChildren(el('b',tag,'tag'),el('h2',title),el('p',copy),tray);
    note(hint);
   }
   function choose(choice){
    if(!target&&!left&&!story.done)send({action:steps[n][1],choice,ticket:story.ticket});
   }
   paint({story,n,scene,left,target,stage,tray,nav,narrate,note,card,button,picture,el,choose,redisplay,refresh,
    travel:(id,label)=>button(nav,label,()=>go(id,book,true),'accept')});
   if(story.done&&labels)button(nav,'翻看线索',()=>{
    const clues=el('ol',null,'clues');
    for(const [i,row] of story.journal.entries()){
     const li=el('li');li.append(el('b',String(i+1)),el('span',labels[row.choice]));clues.append(li);
    }
    stage.className='stage summary';stage.replaceChildren(clues);
    tray.replaceChildren();nav.replaceChildren();
    narrate('故事回顾','我的线索簿','哪些事是你先做的？这里按照当时记下的顺序，从头到尾排好了。','翻看线索不会改动进度。');
    button(tray,'回到结局',redisplay,'accept').focus();
    button(nav,'合上手册',()=>go(),'quiet');
   });
   button(nav,'重读进度',refresh,'quiet');
   button(nav,'合上手册',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/'+book,draw,verify,changes:()=>false,watch:()=>null});
 };
})(window);
