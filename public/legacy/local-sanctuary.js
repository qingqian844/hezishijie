// Mounted only after entering an authenticated private scene. Art and boss
// choices are local; do not infer seals or spend coins from an animation.
(function(root){
  'use strict';
  let current;
  const events=['box:online-count','box:profile','box:scenechanged'];
  const el=(tag,cls,text)=>{
    const n=document.createElement(tag);n.className=cls;
    if(text)n.textContent=text;
    return n;
  };
  function here(v){
    const p=root.BoxAPI?.getProfile?.();
    return !!v&&v===current&&root.BoxScenes.current===v.scene&&p?.account===v.account&&p.server===v.server;
  }
  function ready(v){
    const p=root.BoxAPI?.getProfile?.(),room=root.BoxOnline?.room;
    return here(v)&&root.BoxOnline?.ready&&room?.scene===v.scene&&room.server===v.server&&
      room.owner===p.account&&p.visitOwner===p.account&&p.scene===v.scene;
  }
  // Four-seal practice remains separate. The daily journey is confirmed
  // only in the player's own cave, with the server's current day and count.
  const order=['trialFire','trialWater','trialWood','trialThunder'];
  const labels={numbMonkey:'火',dropBaby:'水',seedBaby:'木',thunderMice:'雷'};
  const gateSize=g=>g.total??3;
  function validJourney(book){
    const size=book?.revision===2?5:3;
    return !!book&&[1,2].includes(book.revision??1)&&['ready','active','paused','chest','escort','home'].includes(book.state)&&
      Number.isInteger(book.used)&&book.used>=0&&book.used<=3&&book.remaining===3-book.used&&
      Number.isSafeInteger(book.day)&&Array.isArray(book.gates)&&book.gates.length===4&&
      book.gates.every((g,i)=>g?.scene===order[i]&&Number.isInteger(g.count)&&gateSize(g)===size&&g.count>=0&&g.count<=size&&
        Object.hasOwn(labels,g.id)&&Object.hasOwn(labels,g.weak)&&
        (g.count===size?g.next===null:typeof g.next?.title==='string'&&
          (g.total===undefined||g.next.leader===(g.count===size-1))&&
          (size!==5||!g.next.leader||g.next.level===20)&&
          (book.state!=='active'||typeof g.next.ticket==='string')))&&
      book.cleared===book.gates.filter(g=>g.count===size).length&&
      (book.state==='ready'?book.id===null:typeof book.id==='string')&&
      (!['chest','escort','home'].includes(book.state)||book.cleared===4);
  }
  function closeBrief(v){
    if(!v.sheet)return;
    v.sheet.close();v.sheet.remove();v.sheet=null;
  }
  function enterDoor(v,gate){
    if(!ready(v)||v.running||!gate?.isConnected||root.BoxCompanions.busy)return;
    closeBrief(v);gate.click();
  }
  function checked(v,data,body){
    const p=data?.profile,r=data?.spirits?.mino;
    if(!ready(v)||!validJourney(r)||p?.account!==v.account||p?.server!==v.server||
       p.scene!==v.scene||p.visitOwner!==v.account||!Number.isSafeInteger(p.revision)||
       p.revision<v.revision||p.revision<root.BoxAPI.getProfile().revision)return false;
    if(body.action==='startMino')return r.id!==body.previous&&r.state==='active'&&
      r.day===body.day&&r.used===body.used+1;
    if(r.id!==body.id||r.chest?.id!==body.id||r.chest?.item!=='vitality'||r.chest.quantity!==1)return false;
    if(body.action==='openMinoChest')return r.state==='escort'&&(data.replayed||
      data.medicinesGranted?.length===1&&data.medicinesGranted[0].id==='vitality'&&data.medicinesGranted[0].count===1);
    return r.state==='home'&&data.spirits.rescue?.saved;
  }
  async function mission(v,action){
    if(v.running||!ready(v)||!v.sheet)return;
    const {id,day,used}=v.journey;
    const body={action,server:v.server,confirmed:true,...(action==='startMino'?{day,used,previous:id}:{id})};
    v.running=true;
    const panel=v.sheet;
    for(const b of panel.querySelectorAll('button'))b.disabled=true;
    panel.querySelector('.mino-note').textContent='正在核对这次营救…';
    try{
      const data=await root.BoxAPI.request('/api/spirits/action',{
        method:'POST',body,signal:v.life.signal,adoptProfile:false});
      if(!here(v)||v.sheet!==panel)return;
      if(!checked(v,data,body))throw Error('进度有变化，请刷新营救记录。');
      root.BoxAPI.adopt(data.profile);
      update(data);
      if(!ready(v))return;
      v.running=false;
      if(action==='escortMino')return enterDoor(v,document.getElementById('trialCaveHome'));
      briefing(v,data.message);
    }catch(e){
      if(here(v)&&v.sheet===panel){
        v.running=false;
        briefing(v,e.message||'没有收到回执，刷新后再看看。',true);
      }
    }finally{v.running=false;}
  }
  function briefing(v,message='',retry=false){
    if(!here(v)||v.running||v.scene!=='trialCave'||!v.journey)return;
    const book=v.journey,{state,cleared,remaining}=book;
    const sheet=v.sheet||el('dialog','mino-sheet');
    if(!v.sheet){
      v.sheet=sheet;sheet.setAttribute('aria-labelledby','mino-title');
      sheet.addEventListener('cancel',e=>{e.preventDefault();if(!v.running)closeBrief(v);});
      sheet.addEventListener('keydown',e=>e.stopPropagation());
      sheet.addEventListener('click',e=>e.stopPropagation());
      document.body.append(sheet);
    }
    const section=el('div','mino-content');
    function button(text,fn,cls=''){
      const b=el('button',cls,text);b.type='button';
      b.addEventListener('click',()=>{
        if(!v.running&&here(v)&&v.sheet===sheet&&section.isConnected)fn();
      });
      return b;
    }
    const head=el('header','mino-head'),title=el('h2','','营救米诺');
    title.id='mino-title';
    head.append(el('span','','今日还可出发 '+remaining+' / 3 次'),title,el('span','','击败头领 '+cleared+' / 4'));
    const note=el('p','mino-note',message||({
      ready:'长老来信！怪博士的四位头领困住了米诺。打败小喽喽，才能向头领挑战。',
      active:'选择一座宫殿，点守卫选精灵。已获胜的宫殿会亮起金冠。',
      paused:'上一次营救中断了。已击败的敌人会保留，重新出发用一次机会。',
      chest:'四位头领全被打败了，米诺找到一个大宝箱！',
      escort:'精灵活力瓶 ×1 已放入精灵背包。快把米诺送回精灵小屋！',
      home:'米诺获救了，谢谢你的帮忙！可以重新挑战，旧宝箱不会重复发放。'
    })[state]);
    note.setAttribute('role','status');
    const row=el('div','mino-gates');
    for(const gate of book.gates){
      const {scene,name,label,weak,mark,count,id}=gate,size=gateSize(gate),win=count===size;
      const card=button('',()=>enterDoor(v,v.gates.get(scene)),'mino-card'+(win?' won':''));
      card.dataset.realm=scene;card.disabled=retry||state!=='active'||win;
      card.setAttribute('aria-label',label+(win?' 已获胜':' 挑战'+name+' · 已胜 '+count+' / '+size));
      const portrait=el('div','mino-portrait'),image=el('img','');
      image.alt='';image.src='/legacy/map/spirit/'+id+'.png';image.draggable=false;
      const steps=el('div','mino-steps');
      const order=size===5?'甲乙丙丁王':'甲乙王';
      steps.dataset.total=String(size);
      for(const [i,key] of [...order].entries())steps.append(el('i',i<count?'lit':i===count?'go':'',i<count?'✓':key));
      portrait.append(image,el('b','',mark));
      card.append(el('strong','',label),portrait,el('span','','推荐'+labels[weak]+'系精灵'),steps,
        el('small','',win?name+'已败':count===size-1?(size===5?'20 级 · ':'对决')+name:name+' · 喽喽'+order[count]));
      row.append(card);
    }
    const footer=el('div','mino-actions'),hint=el('p','mino-rule',
      (book.revision===2?'每宫四名守卫，最后挑战 20 级头领。':'旧局每宫两名守卫，救出米诺后新局为四名。')+
      '败退、逃跑或超时会中断。每天零点恢复三次机会。');
    const back=()=>enterDoor(v,document.getElementById('trialCaveHome'));
    if(!retry){
      if(['ready','paused','home'].includes(state)){
        if(remaining){
          const yes=button(state==='paused'?'接着营救 · 用 1 次':'开始营救 · 用 1 次',()=>mission(v,'startMino'),'primary');
          yes.disabled=!v.canFight;footer.append(yes);
        }
        if(!remaining)note.textContent='今天的机会已用完，明天可以再来。';
        else if(!v.canFight&&!message)note.textContent='先回小屋准备一只有体力的精灵，正在进行的战斗也要先结束。';
      }else if(state==='chest'||state==='escort'){
        const open=state==='chest',art=el('img','mino-chest');art.alt='';
        art.src='/legacy/UI/spirit-learning/'+(open?'mino-chest.svg':'mino-v1.svg');
        const prize=button(open?'打开神奇的大宝箱':'送米诺回家',()=>mission(v,open?'openMinoChest':'escortMino'),'primary');
        footer.append(art,prize);
        hint.textContent='本机宝箱 · 每次打败四位头领后获得一瓶精灵活力瓶。送米诺回家后可重新挑战。';
      }
      if(book.priorReward&&v.cleared.size===4)
        footer.append(button('领取旧四印奖励',()=>{closeBrief(v);rescue(v);}));
    }
    if(state!=='escort'||retry)footer.append(button('回精灵小屋',back));
    if(retry||state!=='active')footer.append(button('刷新记录',()=>{
      closeBrief(v);v.revision=-1;v.intro=true;read(v);
    }));
    footer.append(button('看山洞',()=>closeBrief(v)));
    section.append(head,note,row,footer,hint);sheet.replaceChildren(section);
    if(!sheet.open)sheet.showModal();
  }
  function journeyStatus(v,fight){
    const r=v.journey;
    if(!r)return;
    const active=r.state==='active',gate=r.gates.find(g=>g.scene===v.scene);
    if(v.mino){
      const label=({active:'营救中 '+r.cleared+' / 4',chest:'神奇的大宝箱',escort:'送米诺回家',home:'再遇米诺',
        ready:'营救米诺',paused:'继续营救'})[r.state];
      v.mino.classList.toggle('free',r.state==='home'||r.state==='escort');
      v.mino.classList.toggle('ready',r.state==='chest'||r.state==='escort');
      v.mino.querySelector('span').textContent=label;v.mino.setAttribute('aria-label',label);
      for(const g of r.gates){
        const node=v.gates.get(g.scene);
        if(!node)continue;
        const win=g.count===gateSize(g);
        node.classList.toggle('lit',win);
        node.setAttribute('aria-label',g.label+(win?' · 已获胜':''));
      }
      v.hint.textContent='点米诺查看营救手册 · 已击败 '+r.cleared+' 位头领';
      v.sub.textContent='今日还可出发 '+r.remaining+' 次　·　旧四宫印记 '+v.cleared.size+' / 4';
      if(v.intro){v.intro=false;briefing(v);}
    }else if(gate){
      const foe=document.getElementById(v.scene+'Fight'),go=document.getElementById(v.scene+'Cave');
      if(go){
        const label=r.state==='chest'?'回去开宝箱':r.state==='paused'?'继续营救':'营救米诺';
        go.textContent=label;go.setAttribute('aria-label',label);
      }
      const enemy=active&&gate.next?.title;
      if(foe){
        const label=enemy||gate.name+'使者';
        foe.querySelector('span').textContent=label+' · 挑战';foe.setAttribute('aria-label',label+' · 挑战');
        foe.classList.toggle('mino-leader',!!enemy&&gate.next.leader);
      }
      if(enemy){
        v.hint.textContent='营救米诺 · '+enemy+'　推荐'+labels[gate.weak]+'系精灵';
        v.sub.textContent='本宫已胜 '+gate.count+' / '+gateSize(gate)+(gate.next.level?'　·　头领 20 级':'')+'　·　属性克制时攻击技能威力 +25%';
      }else if(r.state==='paused')v.hint.textContent='营救中断，请回山洞继续。这里仍可以练习。';
      else if(r.state==='chest'||r.state==='escort')v.hint.textContent='四位头领都打败了，快回神秘山洞找米诺！';
      else if(active)v.hint.textContent=gate.name+'已败！回神秘山洞去下一个宫殿。';
      const other=fight?.status==='active'&&fight.shrine?.scene;
      if(other&&other!==v.scene)v.hint.textContent='请回'+root.BoxScenes.scenes[other].name+'继续未完的战斗。';
    }
  }
  function update(result){
    const v=current,p=result?.profile,rescue=result?.spirits?.rescue;
    if(!ready(v)||!rescue||p?.account!==v.account||p.visitOwner!==v.account||p.scene!==v.scene||
        p.server!==v.server||!Number.isSafeInteger(p.revision)||p.revision<v.revision||
        p.revision<root.BoxAPI.getProfile().revision||!Array.isArray(rescue.cleared))return;
    v.revision=p.revision;
    const done=new Set(rescue.cleared),fight=result.spirits.fight;
    for(const [key,gate] of v.gates){
      const lit=done.has(key);
      gate.classList.toggle('lit',lit);
      gate.setAttribute('aria-label',gate.dataset.label+(lit?' · 印记已获得':''));
    }
    if(v.mino){
      v.mino.classList.toggle('free',!!rescue.saved);
      v.mino.classList.toggle('ready',!rescue.saved&&done.size===4);
      const text=rescue.saved?'和米诺说话':done.size===4?'解开封印':'米诺 · '+done.size+' / 4';
      v.mino.querySelector('span').textContent=text;v.mino.setAttribute('aria-label',text);
    }
    v.saved=!!rescue.saved;v.cleared=done;
    const map=root.BoxScenes.scenes[v.scene];
    const caveGate=document.getElementById(v.scene==='spriteTrial'?'trialRescue':v.scene+'Cave');
    if(caveGate){
      const label=v.saved?'探望米诺':'营救米诺';
      caveGate.textContent=label;caveGate.setAttribute('aria-label',label);
    }
    const note=v.mino?rescue.saved?'米诺已经获救！点米诺听听她的故事。':
      done.size===4?'四枚印记集齐了，点米诺解开封印。':'点四道门挑战使者，集齐四枚印记救出米诺。':
      map.mark?(done.has(v.scene)?'已获得「'+map.mark+'」印记，可以去其他宫殿了。':
      '点击使者挑战 · '+map.weak+'系精灵的攻击技能威力 +25%'):
      v.saved?'米诺已获救，可以随时回神秘山洞看她。':
      done.size===4?'四枚印记已集齐，点「营救米诺」进入神秘山洞。':
      '点种子娃娃试炼，或进入四道门收集印记。';
    const other=fight?.status==='active'&&fight.shrine?.scene;
    v.hint.textContent=other&&other!==v.scene?'还有一场战斗，请回'+(root.BoxScenes.scenes[other]?.name||"原地图")+'继续，或在精灵背包中逃跑。':note;
    const book=result.spirits.mino;
    if(validJourney(book)){
      v.journey=book;
      v.canFight=fight?.status!=='active'&&result.spirits.owned?.some(r=>r.hp>0&&r.location!=='expedition'&&
        r.instanceId!==result.spirits.classmate&&!result.spirits.classmates?.includes(r.instanceId)&&!result.spirits.training.some(t=>t.instanceId===r.instanceId));
      journeyStatus(v,fight);
    }
  }
  async function read(v){
    if(!here(v)||v.running||v.reading||v.revision>=0||!ready(v))return;
    v.reading=true;
    try{const data=await root.BoxAPI.request('/api/spirits',{signal:v.life.signal,adoptProfile:false});if(here(v))update(data);}
    catch{if(here(v))v.hint.textContent='资料未载入，点精灵背包可重新读取。';}
    finally{v.reading=false;}
  }
  function mount(scene){
    const {account,server}=root.BoxAPI.getProfile(),map=root.BoxScenes.scenes[scene];
    const hint=el('span','shrine-message','正在读取精灵印记…');
    hint.setAttribute('role','status');
    const v=current={scene,account,server,hint,gates:new Map(),life:new AbortController(),revision:-1};
    const plaque=el('div','scene-decoration shrine-plaque');
    plaque.append(hint,el('small','','本地重建 · '+(map.mark?'首胜获印记，战斗奖励与试炼共用':'四宫印记长期保留，营救次数每天更新')));
    v.sub=plaque.querySelector('small');v.intro=scene==='trialCave';
    document.getElementById('mapContainer').appendChild(plaque);
    for(const op of map.ops){
      const n=document.getElementById(op.id);
      if(!n)continue;
      if(op.shrine==='gate'){
        const target=map.doors[op.id],mark=root.BoxScenes.scenes[target].mark;
        n.dataset.realm=target;n.replaceChildren(el('i','',mark),el('span','',op.label));
        v.gates.set(target,n);
      }else if(op.actor||op.shrine==='mino'){
        const img=el('img','');img.alt='';img.draggable=false;
        if(op.actor)img.src='/legacy/map/spirit/'+op.actor+'.png';
        else {img.src='/legacy/UI/spirit-learning/mino-v1.svg';v.mino=n;}
        n.replaceChildren(img,el('span','',op.actor?op.label+' · 挑战':'米诺'));
      }
    }
    function refresh(){read(v);}
    events.forEach(e=>root.addEventListener(e,refresh));read(v);
    return ()=>{
      if(current===v)current=null;
      events.forEach(e=>root.removeEventListener(e,refresh));
      v.life.abort();closeBrief(v);plaque.remove();
    };
  }
  async function rescue(v){
    if(v.running)return;
    if(v.saved&&!v.journey?.priorReward){v.hint.textContent='米诺：谢谢你！四道门都开了，我终于能回精灵小屋啦！';return;}
    if(v.cleared&&v.cleared.size<4){
      const missing=[...v.gates.keys()].filter(k=>!v.cleared.has(k));
      v.hint.textContent='米诺：还差'+missing.map(k=>root.BoxScenes.scenes[k].mark).join('、')+'印记。点还没打勾的门去找使者吧！';return;
    }
    v.running=true;v.mino.setAttribute('aria-busy','true');
    try{
      const result=await root.BoxAPI.request('/api/spirits/action',{
        method:'POST',body:{action:'rescueMino'},signal:v.life.signal,adoptProfile:false});
      if(!ready(v))return;
      update(result);
      if(result.profile?.account===v.account&&result.profile.scene===v.scene&&result.profile.server===v.server)
        root.BoxAPI.adopt(result.profile);
      if(here(v))v.hint.textContent=result.message;
    }catch(e){
      if(here(v)){v.hint.textContent=e.message||'暂未收到回复，请重试';v.revision=-1;}
    }finally{v.running=false;v.mino.removeAttribute('aria-busy');}
  }
  function activate(id){
    const v=current;
    if(!here(v))return false;
    const op=root.BoxScenes.scenes[v.scene].ops.find(o=>o.id===id);
    if(!op||op.type!==0)return false;
    root.BoxGame?.stop();
    if(!ready(v)){v.hint.textContent='正在确认所在的房间，请稍后再点一下。';return true;}
    if(v.running||root.BoxCompanions.busy)return true;
    if(op.actor)root.BoxCompanions.openTrial();
    else if(op.shrine==='shop')root.BoxCompanions.openIncubator();
    else if(op.shrine==='mino'){
      if(v.journey)briefing(v);
      else{v.intro=true;v.revision=-1;read(v);}
    }
    return true;
  }
  root.BoxSanctuary={mount,activate,update};
})(window);
