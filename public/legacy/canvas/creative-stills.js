// 私人剧照本。图片由百盒汇的同一套舞台图集在本机绘制，文件不上传。
(function(root){
 'use strict';
 const route='/api/creative-cup/stills';
 const int=n=>Number.isSafeInteger(n)&&n>=0;
 const positive=n=>int(n)&&n>0;
 const el=(tag,cls='',text)=>{
  const node=document.createElement(tag);
  node.className=cls;if(text!==undefined)node.textContent=String(text);
  return node;
 };
 const wrap=(cls,...children)=>{const d=el('div',cls);d.append(...children);return d;};
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

 function create({api,where,here,valid}){
  const box=document.getElementById('stills'),keys=Object.keys(where);
  let cup,art,data,take,index,opening,locked=false,job=0,stamp=0,pending=null;
  const active=()=>here()&&box.open&&!!cup;
  const current=()=>cup?.phase==='done'?cup.version:null;
  const matches=()=>current()===data?.current;
  function received(r,b){
   const d=r?.stills;
   if(!d||r.profile||!keys.every(k=>d[k]===where[k])||!int(d.revision)||!Array.isArray(d.reels)||
      d.reels.length>3||new Set(d.reels.map(row=>row?.take)).size!==d.reels.length||
      d.current!==null&&!positive(d.current))return false;
   for(const row of d.reels){
    if(!row||!positive(row.take)||!int(row.finished)||!Array.isArray(row.shots)||!row.shots.length||row.shots.length>5||
       !row.shots.includes(row.cover)||!valid({...cup,phase:'done',script:row.script,cursor:row.script?.lines?.length,
        finished:row.finished,version:row.take})||
       !row.shots.every((i,n)=>int(i)&&i<row.script.lines.length&&(!n||row.shots[n-1]<i))||
       row.take===current()&&(!same(row.script,cup.script)||row.finished!==cup.finished))return false;
   }
   if(!b)return !r.receipt&&!r.replayed;
   const ack=r.receipt;
   if(!ack||typeof r.replayed!=='boolean'||!['action','requestId','server','scene','yard','take','index'].every(k=>ack[k]===b[k])||
      ack.revision!==b.revision+1||!int(ack.at)||!int(ack.total)||ack.total>5||
      (ack.total===0?ack.cover!==null:!int(ack.cover))||d.revision<ack.revision)return false;
   if(r.replayed&&d.revision>ack.revision)return true;
   if(d.revision!==ack.revision)return false;
   const old=data.reels.find(row=>row.take===b.take),after=d.reels.find(row=>row.take===b.take);
   const others=album=>album.reels.filter(row=>row.take!==b.take);
   if(!same(others(data),others(d)))return false;
   const shots=old?.shots.slice()||[];
   if(b.action==='snap')shots.push(b.index);
   if(b.action==='remove')shots.splice(shots.indexOf(b.index),1);
   shots.sort((a,z)=>a-z);
   const cover=b.action==='cover'?b.index:shots.includes(old?.cover)?old.cover:shots[0]??null;
   return ack.total===shots.length&&ack.cover===cover&&(!shots.length?!after:
    after?.cover===cover&&same(after.shots,shots)&&same(after.script,old?.script??cup.script)&&
    after.finished===(old?.finished??cup.finished));
  }
  function button(id,title,fn,off=false,cls=''){
   const c=el('button',cls,title),n=stamp;
   c.type='button';c.id=id;c.disabled=off;
   c.onclick=()=>{if(n===stamp&&!locked&&active()&&!c.disabled)fn();};
   return c;
  }
  function draw(canvas,script,i){
   root.CreativeStage.draw(canvas,art,cup,script,i);
  }
  function canvasFor(script,i){
   const canvas=el('canvas');canvas.width=1200;canvas.height=800;
   canvas.setAttribute('role','img');draw(canvas,script,i);
   return canvas;
  }

  function strip(row){
   const out=el('canvas');out.width=1200;out.height=112+row.shots.length*782;
   const g=out.getContext('2d');
   g.fillStyle='#3a1511';g.fillRect(0,0,out.width,out.height);
   g.fillStyle='#ffe8ac';g.font='bold 38px "PingFang SC","Microsoft YaHei",sans-serif';
   g.textAlign='center';g.textBaseline='middle';g.fillText('创意杯  ·  《'+row.script.title+'》',600,55,1090);
   for(let y=18;y+16<out.height;y+=46){
    g.fillStyle='#ffd584';g.fillRect(16,y,20,16);g.fillRect(1164,y,20,16);
   }
   const shot=el('canvas');shot.width=1200;shot.height=800;
   row.shots.forEach((i,n)=>{
    const y=108+n*782;
    draw(shot,row.script,i);
    g.fillStyle='#d49650';g.fillRect(56,y-4,1088,728);g.drawImage(shot,60,y,1080,720);
    g.fillStyle='#fff2bc';g.font='bold 25px "PingFang SC","Microsoft YaHei",sans-serif';
    const q=row.script.lines[i],name=cup.roles.find(r=>r.id===q.roleId).name;
    g.fillText('第 '+(i+1)+' 句   ·   '+name+(i===row.cover?'    ★ 封面':''),600,y+749);
   });
   return out;
  }
  function save(row,one){
   const n=stamp,feedback=document.getElementById('stillInfo');
   const fail=()=>{if(n===stamp&&active())feedback.textContent='图片没有准备好，请重试。';};
   try{
    const canvas=one?canvasFor(row.script,index):strip(row);
    const filename='创意杯-'+row.take+'-'+(one?'第'+(index+1)+'句':'剧照长图')+'.png';
    canvas.toBlob(blob=>{
     if(!blob)return fail();
     if(n!==stamp||!active())return;
     const url=URL.createObjectURL(blob);
     try{
      const link=el('a');link.href=url;link.download=filename;link.click();
      feedback.textContent='已将图片交给浏览器保存，文件只含这版演出的画面。';
     }catch{fail();}
     finally{root.setTimeout(()=>URL.revokeObjectURL(url),10000);}
    },'image/png');
   }catch{fail();}
  }

  function show(message=''){
   stamp++;box.replaceChildren();
   const close=button('exitStills','回工作本',leave);
   const header=wrap('stHead',el('h2','','我的剧照本'),el('span','','私人收藏  ·  三版演出，每版五张'),close);
   box.append(header);
   const info=el('p','stInfo',message);info.id='stillInfo';info.setAttribute('role','status');
   if(!data){
    box.append(wrap('stEmpty',el('p','',message||'正在打开剧照本…')));
    if(!locked)box.append(button('readStills','重新读取',()=>load()));
    return;
   }
   const tabs=wrap('stTabs'),rows=data.reels.slice();
   if(matches()&&current()&&!rows.some(r=>r.take===current()))
    rows.unshift({take:current(),script:cup.script,cover:0,shots:[]});
   if(!rows.length){
    box.append(wrap('stEmpty',el('h3','','还没有剧照'),
     el('p','',matches()?'排完一部剧，点谢幕。然后选中喜欢的台词，点拍剧照。':'工作本已在别处改过。请重开工作本后再拍。')));
    return;
   }
   let selected=rows.find(r=>r.take===take);
   if(!selected){selected=rows[0];take=selected.take;index=selected.cover;}
   for(const row of rows){
    const chosen=row.take===take;
    const number=rows.filter(v=>v.take<row.take).length+1;
    const prefix=row.take===current()?'本版 · ':rows.length>1?'存本 '+number+' · ':'';
    const c=button('take'+row.take,prefix+row.script.title,()=>{
     take=row.take;index=row.cover;show();
    },false,'stTab');
    c.setAttribute('aria-pressed',String(chosen));
    c.title=prefix+row.script.title+' · '+row.shots.length+' 张';
    c.setAttribute('aria-label',c.title);
    tabs.append(c);
   }
   const {shots,script,cover}=selected,stored=shots.includes(index);
   const total=script.lines.length;
   const canvas=canvasFor(script,index);canvas.id='stillStage';
   const desk=wrap('stPicture',canvas);
   const next=button('nextStill','下一句 ›',()=>{index++;show();},index===total-1);
   const prev=button('prevStill','‹ 上一句',()=>{index--;show();},index===0);
   const pick=wrap('stGrid');
   for(let i=0;i<total;i++){
    const has=shots.includes(i),star=has&&cover===i;
    const c=button('cueStill'+i,String(i+1),()=>{index=i;show();},false,'stNumber'+(has?' kept':'')+(star?' cover':''));
    c.setAttribute('aria-label','第 '+(i+1)+' 句'+(star?'，封面':has?'，已收藏':''));
    c.setAttribute('aria-current',String(i===index));pick.append(c);
   }
   const actor=cup.roles.find(r=>r.id===script.lines[index].roleId);
   const paper=wrap('stControls',el('h3','',actor.name+' · 第 '+(index+1)+' 句'),wrap('stStep',prev,next),
    wrap('stCount',el('b','','已收 '+shots.length+' / 5'),el('span','','★ 为封面')),pick);
   const full=shots.length===5||!shots.length&&data.reels.length>=3;
   if(stored){
    const set=button('makeCover',index===cover?'当前封面':'设为封面',()=>send('cover'),index===cover,'gold');
    const drop=button('removeStill','移除',()=>{
     const msg=shots.length===1?'这是这一版的最后一张。移除后剧照本不再保留这一版，确定吗？':'从剧照本移除这一张吗？';
     if(root.confirm(msg))send('remove');
    });
    paper.append(wrap('stStep mainStep',set,drop));
   }else paper.append(button('takeStill','收进剧照本',()=>send('snap'),full,'gold primary'));
   paper.append(wrap('stStep downloads',
    button('onePng','存单张',()=>save(selected,true),!stored),
    button('allPng','存长图',()=>save(selected,false),!shots.length)));
   info.textContent=message||(!stored&&full?(shots.length?'这一版已收满五张，先移除一张再拍。':'剧照本已满，请先整理旧版。'):
    stored?'已收下这张。点数字换句，长图会按剧本顺序排好。':'选中一句，收下当前画面。这一版的完整剧本也会留在本里。');
   box.append(tabs,wrap('stBody',desk,paper));
   const bottom=wrap('stFoot',info);
   if(pending&&!locked)bottom.append(button('retryStill','核对原单',()=>load(pending),false,'gold'));
   if(locked||pending){
    for(const c of [tabs,desk,paper])c.inert=true;
    close.disabled=locked;
   }
   box.append(bottom);
  }

  function send(action){
   if(!active()||locked||pending)return;
   const {scene,server,account:owner,yard}=where;
   const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
   pending={action,owner,scene,server,yard,revision:data.revision,requestId,confirmed:true,take,index};
   load(pending);
  }
  async function load(body){
   if(!active()||locked)return;
   const id=++job,currentJob=()=>active()&&job===id;
   locked=true;show(body?'正在核对剧照…':'');
   try{
    const r=await api.request(route+(body?'/action':''),{body,method:body?'POST':'GET',adoptProfile:false});
    if(!currentJob())return;
    if(!received(r,body))throw Error('没有核对到相应的剧照。');
    pending=null;locked=false;data=r.stills;
    const message=r.replayed?'已核对原单，显示最新的剧照本。':({
     snap:'已收进剧照本。点其他句子可以继续拍。',
     remove:'已从剧照本移除，工作本未改变。',cover:'封面已换好，长图仍按台词顺序排列。'
    })[body?.action];
    if(!body){
     if(opening!==null&&matches()&&current()){
      take=current();index=opening;
     }else{
      const first=data.reels[0];
      take=first?.take??current();index=first?.cover??0;
     }
    }
    show(message);
   }catch(e){
    if(!currentJob())return;
    locked=false;
    if(!body||e.status>=400&&e.status<500){
     pending=null;data=null;show(e.message||'未能读取剧照，请稍后再来。');
    }else show('暂时没收到回信。请用原单核对本次选片。');
   }
  }
  function leave(){
   stamp++;job++;locked=false;
   cup=art=data=pending=take=index=opening=null;
   box.replaceChildren();if(box.open)box.close();
  }
  function open(view,images,i){
   if(box.open||!here())return;
   cup=view;art=images;opening=i;
   box.showModal();load();
  }
  box.oncancel=e=>{e.preventDefault();if(!locked)leave();};
  return {open,close:leave,get busy(){return locked;}};
 }
 root.CreativeStills={create};
})(window);
