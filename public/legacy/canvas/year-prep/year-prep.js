(function(root){
 'use strict';
 const path='/api/year-prep';
 const track=['paper','pair','pair','buns','buns','rice','fish','cake','done'];
 const foods=['红枣','杏干','樱桃','葡萄干','青红丝'];
 const int=Number.isSafeInteger,eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const loose=(l,x,y)=>l.every(([,a,b])=>(a-x)**2+(b-y)**2>=196);
 const inside=(x,y)=>int(x)&&int(y)&&(x-50)**2+(y-50)**2<=1936;
 function validRun(r,p){
  if(r===null)return true;
  if(!r||r.server!==p.server||!['buns','fish','cake'].includes(p.task)||
     ![r.start,r.open,r.until,r.next].every(int)||r.start>p.time||r.until<=p.time||r.next<r.open||
     !Array.isArray(r.hits)||r.hits.length>5||!r.hits.every(n=>int(n)&&n>=0&&n<6))return false;
  if(p.task==='fish')return !r.hits.length&&r.next===r.open&&r.open-r.start>=2200&&r.open-r.start<=4600&&r.until===r.open+4000;
  if(r.open!==r.start)return false;
  if(p.task==='cake')return r.until===r.start+24000&&r.hits.every((n,i)=>n===i%2)&&r.next<=p.time+220;
  return r.next===r.start&&r.until===r.start+(p.step===3?12000:10000)&&new Set(r.hits).size===r.hits.length;
 }
 let previous=null;
 function verify({profile,prep:p,receipt:r,replayed},body,same){
  if(!same(p)||p.scene!=='newYearPlaza'||!int(p.step)||p.step<0||p.step>8||p.task!==track[p.step]||
    !int(p.completed)||p.completed<0||p.step===8&&!p.completed||!int(p.rev)||p.rev<p.step||!int(p.time)||
    typeof p.ticket!=='string'||!/^[0-9a-f]{32}$/.test(p.ticket)||!validRun(p.run,p))return false;
  const {pattern:a,plate:b,couplet:q}=p;
  if(!Array.isArray(a)||new Set(a).size!==a.length||!a.every(n=>int(n)&&n>=0&&n<8)||(p.step?a.length<2:a.length)||
     !Array.isArray(b)||b.length!==(p.step>=6?5:0)||new Set(b.map(v=>v?.[0])).size!==b.length||
     !b.every((v,i)=>Array.isArray(v)&&v.length===3&&int(v[0])&&v[0]>=0&&v[0]<5&&inside(v[1],v[2])&&loose(b.slice(0,i),v[1],v[2])))return false;
  if(!eq(p.toppings,p.task==='rice'?foods:[]))return false;
  if(p.task==='pair'?typeof q?.top!=='string'||q.top.length!==7||!Array.isArray(q.choices)||q.choices.length!==3||
     !q.choices.every(s=>typeof s==='string'&&s.length===7)||new Set(q.choices).size!==3:q!==null)return false;
  if(!body)return !r&&replayed===undefined;
  if(!r||typeof replayed!=='boolean'||r.ticket!==body.ticket||r.server!==profile.server||
    !eq(r.selection,body.selection)||!int(r.rev)||r.rev<1||r.rev>p.rev||!replayed&&r.rev!==p.rev||
    !int(r.from)||!int(r.to)||!int(r.at)||r.from<0||r.from>8||typeof r.passed!=='boolean'||typeof r.feedback!=='string')return false;
  if(r.to!==(r.action==='again'?0:r.from+Number(r.passed))||r.to>8||
     r.action==='again'&&(r.from!==8||r.passed)||r.action==='start'&&r.passed)return false;
  if(!previous||previous.ticket!==body.ticket||r.from!==previous.step||r.rev!==previous.rev+1)return false;
  if(r.rev!==p.rev)return replayed;
  if(p.completed!==previous.completed+Number(r.passed&&r.to===8)||
    !eq(p.pattern,r.action==='again'?[]:r.action==='paper'?body.selection:previous.pattern)||
    !eq(p.plate,r.action==='again'?[]:r.action==='rice'?body.selection:previous.plate))return false;
  if(r.action==='start')return r.to===p.step&&(replayed&&!p.run||p.run?.start===r.at&&!p.run.hits.length);
  if(r.action==='tap'){
   const round=previous.run;
   if(!round||r.at<round.next||r.at>=round.until||r.passed!==(r.from===6||round.hits.length===5))return false;
   if(!r.passed&&!(replayed&&!p.run)&&(!p.run||p.run.start!==round.start||p.run.until!==round.until||
     !eq(p.run.hits,[...round.hits,body.selection[0]])))return false;
  }else if(r.action==='pair'&&r.passed===Boolean(r.feedback)||!r.passed&&['paper','rice'].includes(r.action))return false;
  return r.to===p.step&&(!r.passed||!p.run);
 }
 const captions=['剪窗花','对春联','点馒头','八宝饭','钓鲤鱼','打年糕'];
 const marks=[1,3,5,6,7,8],headings=['剪一张团花','第七步 · 写春联','第七步 · 写春联','第九步 · 蒸馒头','第九步 · 蒸馒头','第十一步 · 做八宝饭','第十二步 · 钓鲤鱼','最后一步 · 打年糕','年夜饭开席啦'];
 const now=()=>root.performance?.now()??Date.now();
 const memo=['祭灶、扫尘、磨豆腐，窗上还少一朵红花。','红纸上有上联，来给它配个下联。','再对好一副春联就能贴上门啦！','贴完年画，把六个馒头都点上红。','第二笼出锅！六个馒头都要点到。','吃过春卷，来给糯米饭铺上五种配料。','年年有余，等鱼咬钩再收杆。','年年高，左右交替把米团捶成糕。','窗花上了窗，饭菜上了桌。祝你新年快乐！'];
 function draw(ui){
  const {$,source:{prep:p,receipt:r,replayed},list,nav,button,el,note,go,send,refresh,check,body}=ui;
  previous=p;
  const {step,run,task}=p,epoch=now();
  const order=(action,selection=[])=>({action,selection,ticket:p.ticket});
  const act=(action,selection)=>send(order(action,selection));
  const back=()=>go('festival','spring',true);
  $('counts').textContent='进度 '+step+' / 8';
  const ladder=el('div',null,'parade'),page=el('div',null,'play'),field=el('div',null,'field '+task);
  ladder.append(el('b','忙年手册'));
  marks.forEach((m,i)=>{
   const prev=marks[i-1]||0,lit=step>=m,active=!lit&&step>=prev;
   const row=el('div',captions[i],lit?'passed':active?'active':'');
   const stars=Math.max(0,Math.min(step,m)-prev);
   row.append(el('span','★'.repeat(stars)+'☆'.repeat(m-prev-stars)));
   ladder.append(row);
  });
  const clock=el('b',null,'clock');
  const h=el('h2',headings[step]);h.append(clock);
  page.append(h,el('p',memo[step],'lesson'),field);list.append(ladder,page);
  button(nav,'回广场',()=>go(),'quiet');
  const action=(label,fn,disabled=false)=>button(nav,label,fn,'accept',disabled);
  if(task==='paper')cut({field,el,button,action,act,note});
  if(task==='pair')pair({p,field,el,button,action,act,note});
  if(task==='rice')rice({field,el,button,action,act,note});
  if(task==='done'){
   const decor=el('div',null,'pattern');cutout(el,decor,p.pattern);
   const bowl=el('div',null,'bowl');serve(el,bowl,p.plate);
   field.append(decor,bowl,el('i',null,'carp'),el('b','福','blessing'));
   note('已经团圆 '+p.completed+' 回。年货铺会保留原来的点灯和领奖记录。');
   action('再玩一次',()=>check('再剪一张窗花，重新准备年夜饭？',order('again'),'本轮窗花和摆盘会重新开始，通关次数和年货不变。'));
  }
  if(['buns','fish','cake'].includes(task))timed({p,run,task,field,el,act,button,action,note,clock,epoch,refresh});
  button(nav,'去年货铺',()=>go('food','spring',true),'quiet');
  button(nav,'新年特辑',back,'quiet');
  if(body&&r?.feedback)note(r.feedback,true);
  else if(body&&replayed)note('已核对上次操作，进度按手册保留。');
 }

 function cutout(el,decor,parts){
  decor.replaceChildren();
  for(let i=0;i<8;i++){
   const leaf=el('i',null,'leaf ray-'+i);
   for(const v of parts)leaf.append(el('i',null,'hole cut-'+v));
   decor.append(leaf);
  }
  const centre=el('b','春','heart');decor.append(centre);
 }
 function cut({field,el,button,action,act,note}){
  const parts=[],decor=el('div',null,'pattern'),palette=el('div',null,'palette');
  decor.setAttribute('aria-hidden','true');field.append(decor,palette);
  palette.append(el('b','点花样，看红纸上剪出什么。'));
  const tiles=el('div',null,'cuts');palette.append(tiles);
  const names=['小水滴','菱角','圆月','花瓣','长叶','星星','小芽','点点'];
  const buttons=names.map((label,n)=>{
   const b=button(tiles,label,()=>{
    const i=parts.indexOf(n);
    if(i===-1)parts.push(n);else parts.splice(i,1);
    show();
   },'snip');
   b.setAttribute('aria-label','剪'+label);b.prepend(el('i',null,'sample cut-'+n));return b;
  });
  const reset=button(palette,'换一张纸',()=>{parts.length=0;show();},'quiet');
  const put=action('贴上窗花',()=>act('paper',[...parts]),true);
  function show(){
   cutout(el,decor,parts);
   buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(parts.includes(i))));
   put.disabled=parts.length<2;reset.disabled=!parts.length;
   note(parts.length<2?'至少选两种花样。每一剪会在八个方向同时绽开。':'喜欢这张窗花吗？贴好后，年夜饭时还能看到它。');
  }
  show();
 }
 function pair({p,field,el,button,action,act,note}){
  const {top,choices}=p.couplet;
  const wall=el('div',null,'gate'),out=el('span','选一副下联','strip');
  wall.append(out,el('b','福','diamond'),el('span',top,'strip'));
  const options=el('div',null,'pair-list');
  field.append(wall,options);
  let pick=-1;
  const put=action('贴上春联',()=>act('pair',[pick]),true);
  options.append(el('b',p.step===1?'第一副春联':'第二副春联'));
  const buttons=choices.map((s,i)=>button(options,s,()=>{
   pick=i;out.textContent=s;put.disabled=false;
   buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
   note('从右往左读一读。合适的话就贴上春联。');
  },'line'));
  note('右边是上联，左边是下联。对好两副春联，点亮两颗星。');
 }
 const anchors=[[28,30],[71,29],[52,51],[31,73],[72,72]];
 function serve(el,bowl,placed){
  bowl.replaceChildren();
  for(const [n,x,y] of placed){
   const t=el('i',null,'topping part-'+n);
   t.style.setProperty('--x',x+'%');t.style.setProperty('--y',y+'%');
   bowl.append(t);
  }
 }
 function rice({field,el,button,action,act,note}){
  const tray=el('div',null,'ingredients'),bowl=el('div',null,'bowl'),placed=[];
  bowl.setAttribute('aria-label','糯米饭');field.append(tray,bowl);
  let held=null;
  const put=action('端上八宝饭',()=>act('rice',placed.map(a=>[...a])),true);
  function show(){
   serve(el,bowl,placed);
   tiles.forEach((b,i)=>b.setAttribute('aria-pressed',String(placed.some(([n])=>n===i))));
   put.disabled=placed.length!==5;reset.disabled=!placed.length;
   note(put.disabled?'把五种配料拖到糯米饭上，也可以直接点配料放好。再点一下收回。':'五种颜色都齐了，端上桌吧！');
  }
  function place(i,x,y){
   const k=placed.findIndex(a=>a[0]===i),rest=placed.filter(a=>a[0]!==i);
   if(x===undefined){
    if(k>=0){placed.splice(k,1);show();return;}
    const auto=[anchors[i],...anchors,[50,20],[15,55],[82,50],[48,82]].find(([u,v])=>loose(rest,u,v));
    if(!auto){note('盘子挤满了，拖一下腾出空位吧。');return;}
    [x,y]=auto;
   }
   if(!inside(x,y)){note('把配料放进糯米饭中间，离盘边远一点。');return;}
   if(!loose(rest,x,y)){note('这里已经有配料了，换一块空地方吧。');return;}
   placed.splice(0,placed.length,...rest,[i,x,y]);show();
  }
  const tiles=foods.map((s,i)=>{
   const b=button(tray,s,()=>place(i),'ingredient');
   b.setAttribute('aria-label',s);b.prepend(el('i',null,'topping part-'+i));
   const click=b.onclick;
   // A pointer drag can generate a synthetic click on release. Keyboard
   // activation (detail 0) should still work after any cancelled drag.
   b.onclick=e=>{if(!held&&!e?.detail)click();};
   b.onpointerdown=e=>{
    if(held||e.button!==0||!e.isPrimary||!b.isConnected)return;
    e.preventDefault();b.setPointerCapture(e.pointerId);b.focus();
    held={b,x:e.clientX,y:e.clientY,id:e.pointerId};b.classList.add('grab');bowl.classList.add('aim');
   };
   const mine=e=>held?.b===b&&held.id===e.pointerId;
   b.onpointermove=e=>{
    if(!mine(e))return;
    b.style.setProperty('--dx',e.clientX-held.x+'px');b.style.setProperty('--dy',e.clientY-held.y+'px');
   };
   const stop=(e,ok)=>{
    if(!mine(e))return;
    const start=held;held=null;
    b.classList.remove('grab');bowl.classList.remove('aim');
    b.style.removeProperty('--dx');b.style.removeProperty('--dy');
    if(b.hasPointerCapture(e.pointerId))b.releasePointerCapture(e.pointerId);
    if(!ok||!b.isConnected)return;
    if(Math.hypot(e.clientX-start.x,e.clientY-start.y)<7){click();return;}
    const r=bowl.getBoundingClientRect();
    place(i,Math.round((e.clientX-r.left)*100/r.width),Math.round((e.clientY-r.top)*100/r.height));
   };
   b.onpointerup=e=>stop(e,true);
   b.onpointercancel=b.onlostpointercapture=e=>stop(e,false);
   b.oncontextmenu=e=>e.preventDefault();
   return b;
  });
  const reset=button(tray,'重新摆盘',()=>{placed.length=0;show();},'quiet');show();
 }

 let expired=null;
 function timed({p,run,task,field,el,act,button,action,note,clock,epoch,refresh}){
  const hits=run?.hits||[],tap=n=>act('tap',[n]);
  let update=()=>{},startText;
  if(task==='buns'){
   const tray=el('div',null,'steamer'),lot=p.step===3?'第一笼':'第二笼';
   field.append(tray);
   for(let i=0;i<6;i++){
    const dot=hits.includes(i);
    const bun=button(tray,null,()=>tap(i),'bun'+(dot?' dot':''),!run||dot);
    bun.setAttribute('aria-label','点红第'+(i+1)+'个馒头');
    bun.append(el('span',null,'smile'),el('i',null,'blush'));
   }
   startText='蒸'+lot;
   note(run?lot+'　已经点红 '+hits.length+' / 6 个。点过的馒头会笑起来。':
    lot+'限时 '+(p.step===3?12:10)+' 秒，给六个不同的馒头点上红。两笼各得一颗星。');
  }else if(task==='fish'){
   const pond=el('div',null,'pond'),float=el('div',null,'float');
   const rod=button(pond,'收杆',()=>tap(0),'reel',true);
   pond.append(el('i',null,'carp'),float);field.append(pond);
   startText='抛竿';note(run?'浮漂正在动，等收杆按钮亮起来！':'抛竿以后盯住浮漂，等收杆按钮亮起来再按。');
   let lit=false;
   update=time=>{
    if(lit||time<run.open)return;
    lit=true;rod.disabled=false;float.className='float bite';rod.className='reel signal';
    note('鲤鱼咬钩了，快收杆！');rod.focus();
   };
  }else{
   const bench=el('div',null,'bench'),left=hits.length%2;
   const tools=['左','右'].map((label,i)=>{
    const tool=button(bench,label+'边打',()=>tap(i),'mallet side-'+i,true);
    if(hits.at(-1)===i&&p.time<run.next)tool.className+=' struck';
    tool.append(el('i'));return tool;
   });
   const dough=el('i',null,'dough hit-'+hits.length);
   bench.append(el('div',null,'mortar'),dough);field.append(bench);
   update=time=>{
    const next=tools[left];
    if(next.disabled&&time>=run.next){next.disabled=false;next.focus();}
   };
   startText='开始打年糕';
   note(run?'已经敲了 '+hits.length+' / 6 下，等'+(left?'右':'左')+'边的木槌亮起来。':'从左边开始，亮起哪边就敲哪边。24 秒内敲完六下。');
  }
  if(!run){
   if(expired===task)note('这一轮时间到了。之前的星星都在，再试一次吧。');
   action(startText,()=>{expired=null;act('start');});return;
  }
  function tick(){
   if(!clock.isConnected)return;
   const t=p.time+Math.max(0,now()-epoch),left=run.until-t;
   if(left<=0){expired=task;refresh();return;}
   const bite=task==='fish'&&t<run.open;
   clock.textContent=bite?'等鱼上钩':(left/1000).toFixed(1)+' 秒';
   clock.className=left<=3500&&!bite?'clock hurry':'clock';
   update(t);
   root.setTimeout?.(tick,64);
  }
  tick();
 }
 root.BoxCounter({path,verify,draw,keepWhileSending:true,changes:()=>false,watch:()=>null});
})(window);
