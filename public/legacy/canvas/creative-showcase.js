// 百盒汇创意杯。展映只读取匿名作品，不从个人剧照本取图。
(function(root){
 'use strict';
 const path='/api/creative-cup/showcase';
 const el=(tag,cls='',text)=>{
  const n=document.createElement(tag);n.className=cls;
  if(text!==undefined)n.textContent=String(text);
  return n;
 };
 const wrap=(cls,...children)=>{const d=el('div',cls);d.append(...children);return d;};
 const int=n=>Number.isSafeInteger(n)&&n>=0;
 const pos=n=>int(n)&&n>0;
 const bool=b=>typeof b==='boolean';
 const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
 const retired=e=>!e||e.state==='withdrawn'||e.state==='returned';
 const labels={signing:'等全组确认',review:'本机审核中',published:'正在展映',returned:'已退回',withdrawn:'已撤回'};
 const prizes=[
  ['最佳创意奖','生命之树','语文老师面具'],
  ['最佳故事奖','密使之女','扎士尼盒帽'],
  ['最友爱故事奖','大灰狼找妈妈','哈士奇盒帽']
 ];

 function create({api,where,here,valid,openHonors}){
  const box=document.getElementById('showcase');
  const active=()=>here()&&box.open&&!!cup;
  let cup,art,data,tab,locked=false,stamp=0,job=0,timer=null,pending=null;
  let chosen=0,index=0,shots=[],cover=null;
  const good=s=>s&&valid({...cup,version:1,script:s,phase:'done',cursor:s.lines?.length,finished:0});
  const selection=(r,s)=>Array.isArray(r.shots)&&r.shots.length>0&&r.shots.length<=5&&r.shots.includes(r.cover)&&
    r.shots.every((i,k)=>int(i)&&i<s.lines.length&&(!k||i>r.shots[k-1]));
  function validate(d){
   if(!d||!Object.keys(where).every(k=>where[k]===d[k])||!int(d.count)||!pos(d.page)||d.page>d.pages||
      d.pages!==Math.max(1,Math.ceil(d.count/4))||!Array.isArray(d.items)||
      d.items.length!==Math.min(4,d.count-(d.page-1)*4)||new Set(d.items.map(s=>s?.id)).size!==d.items.length||
      !d.items.every(p=>pos(p?.id)&&good(p.script)&&selection(p,p.script)))return false;
   const m=d.mine;
   if(!m)return m===null;
   if(!pos(m.troupe)||!pos(m.version)||!bool(m.director)||!bool(m.complete)||!good(m.script)||
     (m.director?m.roleId!==null:!m.script.cast.includes(m.roleId))||
     !int(m.partners)||m.partners>4||m.complete&&!m.partners)return false;
   const r=m.entry;
   if(!r)return r===null;
   if(!m.complete||!pos(r.id)||!pos(r.revision)||!Object.hasOwn(labels,r.state)||!bool(r.agreed)||
     !int(r.count)||r.count>m.partners)return false;
   if(retired(r))return !r.agreed&&!r.count&&r.cover===null&&same(r.shots,[]);
   if(!selection(r,m.script)||m.director&&!r.agreed||!m.director&&r.agreed&&!r.count||
     (r.state==='signing'?r.count>=m.partners:r.count!==m.partners||!r.agreed))return false;
   const listed=d.items.find(p=>p.id===r.id);
   return !listed||r.state==='published'&&same(m.script,listed.script)&&same(r.shots,listed.shots)&&r.cover===listed.cover;
  }
  function received(r,b,n){
   const d=r?.showcase;
   if(r?.profile||!validate(d))return false;
   if(!b)return !r.receipt&&!r.replayed&&d.page===Math.min(n,d.pages);
   const ack=r.receipt,m=d.mine,e=m?.entry;
   if(!ack||!bool(r.replayed)||!pos(ack.entry)||!int(ack.at)||
      !['action','requestId','server','scene','yard','troupe'].every(k=>ack[k]===b[k])||
      (b.action==='submit'?ack.revision!==1||ack.entry===b.entry||ack.state!=='signing':
       ack.entry!==b.entry||ack.revision!==b.revision+1||
       (b.action==='withdraw'?ack.state!=='withdrawn':!['signing','review'].includes(ack.state))))return false;
   if(r.replayed)return !e||e.id!==ack.entry||e.revision>=ack.revision;
   if(m?.troupe!==b.troupe||m.version!==b.version||e?.id!==ack.entry||e.revision!==ack.revision||
      e.state!==ack.state||!same(m.script,data.mine.script))return false;
   if(b.action==='withdraw')return retired(e);
   const base=b.action==='submit'?b:data.mine.entry;
   return e.agreed&&same(e.shots,base.shots)&&e.cover===base.cover;
  }
  function btn(id,label,fn,off=false,cls=''){
   const q=el('button',cls,label),token=stamp;
   q.type='button';q.id=id;q.disabled=off||locked;
   q.onclick=()=>{if(active()&&token===stamp&&!q.disabled&&!locked)fn();};return q;
  }
  function draw(s,i,thumbnail=false){
   const c=el('canvas');c.width=1200;c.height=800;
   if(!thumbnail)c.id='shStage';
   c.setAttribute('role','img');root.CreativeStage.draw(c,art,cup,s,i);
   return c;
  }

  function winners(){
   const cards=wrap('shWinners');
   for(const [award,name,prize] of prizes){
    cards.append(wrap('shTicket',el('b','shAward',award),el('h3','','《'+name+'》'),
     el('p','',prize+' × 1'),el('p','','5,000 盒币')));
   }
   return wrap('shHistory',el('p','shDate','2012 年 11 月 7 日  ·  获奖盒报'),cards,
    el('p','shNote','原帖剧本正文尚未找回。这里按当年盒报列出剧名、奖项和奖品。'));
  }
  function gallery(){
   if(!data.items.length){
    const play=wrap('shCurtain',el('b','','百盒汇 · 创意杯'),el('h3','','等待第一场演出'));
    const note=data.mine?'你们已经谢幕，来看看这一版的参赛进度。':'和好友演完一场戏，就能让导演选片，全组一起决定是否参赛。';
    const link=btn('shVisit',data.mine?'看参赛进度':'怎样参赛',()=>{tab='mine';index=cover??0;show();},false,'gold');
    const intro=wrap('shMenu',el('h3','','今日节目单'),el('p','','本机还没有通过审核的合演。'),
     el('p','',note),el('p','shNote','在当年获奖榜里，也能看看 2012 年的三部获奖作品的剧名和奖项。'),link);
    return wrap('trBody',play,intro);
   }
   const list=wrap('shGrid count'+data.items.length);
   for(const p of data.items){
    const view=btn('shRead'+p.id,'看演出',()=>{chosen=p.id;index=p.cover;tab='reader';show();},false,'teal');
    const card=wrap('shCaption',el('b','','《'+p.script.title+'》'),
     el('p','','第 '+p.id+' 号  ·  '+p.script.lines.length+' 句'),el('p','',p.shots.length+' 张剧照'),view);
    if(data.items.length===1){
     const frame=el('p','shFrame','第 '+(p.cover+1)+' 句  ·  封面');
     const film=wrap('shFilm');
     for(const i of p.shots)film.append(el('span',i===p.cover?'marked':'',i+1));
     card.prepend(el('span','shNow','百盒汇  ·  正在展映'));
     card.append(film,el('p','shHint','从封面开始回看，或翻到第一句。'));
     list.append(wrap('shPoster',wrap('shFilmStage',draw(p.script,p.cover,true),frame),card));
    }else list.append(wrap('shPoster',draw(p.script,p.cover,true),card));
   }
   return list;
  }
  function screen(s){
   const line=s.lines[index],role=cup.roles.find(r=>r.id===line.roleId);
   const title=(index+1)+' / '+s.lines.length+'  ·  '+role.name;
   return wrap('trStage',draw(s,index),
    wrap('trScreening',btn('shPrev','‹ 上一句',()=>{index--;show();},!index),el('b','',title),
      btn('shNext','下一句 ›',()=>{index++;show();},index===s.lines.length-1)));
  }
  function numbers(s,selected,star){
   const out=wrap('shIndices');
   s.lines.forEach((_,i)=>{
    const label='第 '+(i+1)+' 句'+(star===i?'，封面':selected.includes(i)?'，剧照':'');
    const k=btn('shLine'+i,i+1,()=>{index=i;show();},false,(selected.includes(i)?'picked ':'')+(star===i?'star':''));
    k.setAttribute('aria-label',label);k.setAttribute('aria-current',String(index===i));out.append(k);
   });
   return out;
  }
  function reader(){
   const p=data.items.find(i=>i.id===chosen);
   const note=el('p','shNote','绿色为剧照，★ 是封面。可选一句回看，也能从头按剧情读完。');
   return wrap('trBody',screen(p.script),wrap('shMenu',el('h3','','第 '+p.id+' 号作品'),
    numbers(p.script,p.shots,p.cover),note,
    btn('shBeginning','从头看',()=>{index=0;show();},!index),
    btn('shList','回展映列表',()=>{tab='list';show();},false,'gold')));
  }
  function select(){
   if(shots.includes(index)){
    shots=shots.filter(n=>n!==index);
    if(index===cover)cover=shots[0]??null;
   }else if(shots.length<5){
    shots.push(index);shots.sort((a,b)=>a-b);
    if(cover===null)cover=index;
   }
   show();
  }
  function offer(m){
   const e=m.entry,menu=wrap('shMenu');
   if(!m.complete){
    menu.append(el('h3','','原班人马已变动'),el('p','','这场演出仍可回看。请导演重新开组，和现在的伙伴完整演出，再来参赛。'));
   }else if(retired(e)&&m.director){
    const kept=shots.includes(index);
    menu.append(el('h3','',(e?labels[e.state]+' · ':'')+'选剧照  '+shots.length+' / 5'),
     numbers(m.script,shots,cover),
     wrap('shRow',btn('shPick',kept?'取消选中':'选为剧照',select,!kept&&shots.length>=5,'teal'),
      btn('shCover',index===cover?'当前封面':'设为封面',()=>{cover=index;show();},!kept||index===cover)),
     el('p','shNote','选一到五张。全组同意并通过审核后，在本机匿名展映完整剧本和选片。'),
     btn('shSubmit','送给组员确认',()=>send('submit'),!shots.length,'gold'));
   }else if(retired(e)){
    menu.append(el('h3','',e?labels[e.state]:'等待导演选片'),
     el('p','','导演选好剧照后，请先看一遍。只有全组同意，作品才会送审。'));
   }else{
    const count=e.count+' / '+m.partners+' 位演员同意';
    const can=!e.agreed&&e.state==='signing';
    menu.append(el('h3','',labels[e.state]),numbers(m.script,e.shots,e.cover),
     el('b','shVotes',count),el('p','shNote',can?'同意后，完整剧本和选片经本机审核可匿名展映。你可以随时撤回。':
      e.state==='published'?'本机展映厅已可回看。有人撤回、退组或解散时，展映会停止。':
      '你已同意展示这版剧本和剧照。绿色为选片，★ 是封面。'));
    if(can)menu.append(btn('shAgree','同意参赛',()=>send('agree'),false,'gold'));
    menu.append(btn('shWithdraw',can?'不参加':'撤回作品',()=>send('withdraw')));
   }
   return wrap('trBody',screen(m.script),menu);
  }
  function desk(){
   if(!data.mine)return wrap('shHistory shStart',el('p','shDate','从一场好友合演开始'),
    el('h3','','还没有谢幕的合演'),el('p','','回工作本，点上方的「好友合演」。导演分工，好友接演。'),
    el('p','','演到最后一句，导演带大家谢幕，就能在这里选剧照参赛。'),
    el('p','shNote','私人排练和剧照本不会自动送来。'));
   return offer(data.mine);
  }

  function show(message=''){
   stamp++;box.replaceChildren();
   const head=wrap('shHead',el('h2','','创意杯展映厅'));
   if(data&&!pending){
    for(const [key,label] of [['list','本机展映'],['mine','我们参赛'],['history','当年获奖榜']]){
     const on=key===tab||key==='list'&&tab==='reader';
     const q=btn('shTab'+key,label,()=>{tab=key;chosen=0;index=key==='mine'?cover??0:0;show();},false,on?'teal':'');
     q.setAttribute('aria-pressed',String(on));head.append(q);
    }
    if(openHonors)head.append(btn('shHonors','领奖台',()=>{
     stop();job++;
     openHonors(cup,()=>{if(active())load(data.page);});
    },false,'gold'));
    head.append(btn('shUpdate','刷新',()=>load(data.page)));
   }
   head.append(btn('shExit','返回',leave));
   box.append(head);
   const note=el('p','',message);note.id='shInfo';note.setAttribute('role','status');
   if(!data||pending){
    const wait=wrap('shWaiting',note);
    if(!locked)wait.append(pending?btn('shRetry','核对原单',()=>load(1,pending),false,'gold'):btn('shReload','重新读取',()=>load(1)));
    box.append(wait);return;
   }
   const foot=wrap('shFoot',note);
   if(!message)note.textContent=({
    list:'共 '+data.count+' 部合演通过本机展映审核。',reader:'只读回看，不改变私人剧本或合演进度。',
    mine:'展示剧本和剧照，隐藏全组姓名和账号。退组或解散会撤展。',
    history:'原榜记载的是 2012 年的三个剧组。'
   })[tab];
   if(tab==='list'&&data.pages>1){
    const row=wrap('shStep',btn('shOlder','‹ 上一页',()=>load(data.page-1),data.page===1),
     el('span','',data.page+' / '+data.pages),
     btn('shNewer','下一页 ›',()=>load(data.page+1),data.page===data.pages));
    foot.append(row);
   }
   box.append(tab==='mine'?desk():tab==='reader'?reader():tab==='history'?winners():gallery(),foot);
  }
  function update(d){
   const m=d.mine,prior=data?.mine;
   if(!prior||!m||prior.troupe!==m.troupe||prior.version!==m.version||!same(prior.entry,m.entry)){
    shots=m?.entry?.shots.slice()||[];cover=m?.entry?.cover??null;
    if(tab==='mine')index=cover??0;
   }
   if(tab==='reader'&&!d.items.some(p=>p.id===chosen))tab='list';
   data=d;
  }
  function send(action){
   const m=data?.mine;
   if(!m||!active()||locked||pending)return;
   const ask=action==='withdraw'?'这会撤回全组的参赛作品，好友合演和私人工作本仍保留。确定吗？':
    '同意将《'+m.script.title+'》的完整剧本和 '+shots.length+' 张选片交给本机审核，供本机玩家匿名回看吗？';
   if(!root.confirm(ask))return;
   const {account:owner,scene,server,yard}=where;
   const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
   const extra=action==='submit'?{release:true,cover,shots:shots.slice()}:action==='agree'?{release:true}:{};
   pending={action,owner,scene,server,yard,troupe:m.troupe,version:m.version,
    entry:m.entry?.id??0,revision:m.entry?.revision??0,requestId,confirmed:true,...extra};
   load(1,pending);
  }

  function stop(){
   if(timer!==null)root.clearTimeout(timer);
   timer=null;
  }
  function poll(){
   stop();
   if(active()&&root.setTimeout&&!locked&&!pending)timer=root.setTimeout(()=>load(data.page,null,true),4000);
  }
  async function load(n=1,body=null,quiet=false){
   if(!active()||locked)return;
   stop();
   const id=++job,current=()=>active()&&id===job;
   if(!quiet){locked=true;show(body?'正在核对参赛操作…':'正在打开展映厅…');}
   try{
    const r=await api.request(path+(body?'/action':'?page='+n),{method:body?'POST':'GET',body:body||undefined,adoptProfile:false});
    if(!current())return;
    if(!received(r,body,n))throw Error('没有核对到对应的展映作品。');
    if(quiet&&same(data,r.showcase)){poll();return;}
    pending=null;locked=false;
    const before=tab;
    update(r.showcase);
    show(r.replayed?'已核对原单，显示最新参赛进度。':before!==tab?'作品已移出本页。':({
     submit:'已发给演员确认。',agree:'你已同意这一版。',withdraw:'本次投稿已撤回，合演仍可回看。'
    })[body?.action]);
    poll();
   }catch(e){
    if(!current())return;
    locked=false;
    if(!body||e.status>=400&&e.status<500){
     data=pending=null;show(e.message||'读取失败，请稍后再试。');
    }else show('没有收到完整回信，请核对原单。');
   }
  }
  function leave(){
   stop();stamp++;job++;locked=false;
   chosen=index=0;shots=[];cover=cup=art=pending=data=null;
   box.replaceChildren();if(box.open)box.close();
  }
  function open(view,images,mine){
   if(box.open||!here())return;
   cup=view;art=images;tab=mine?'mine':'list';box.showModal();load();
  }
  box.oncancel=e=>{e.preventDefault();if(!locked)leave();};
  return {open,close:leave,get busy(){return locked;}};
 }
 root.CreativeShowcase={create};
})(window);
