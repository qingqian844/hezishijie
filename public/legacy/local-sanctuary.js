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
    const note=v.mino?rescue.saved?'米诺已经获救！点米诺听听他的故事。':
      done.size===4?'四枚印记集齐了，点米诺解开封印。':'点四道门挑战使者，集齐四枚印记救出米诺。':
      map.mark?(done.has(v.scene)?'已获得「'+map.mark+'」印记，可以去其他宫殿了。':
      '点击使者挑战 · '+map.weak+'系精灵的攻击技能威力 +25%'):
      v.saved?'米诺已获救，可以随时回神秘山洞看他。':
      done.size===4?'四枚印记已集齐，点「营救米诺」进入神秘山洞。':
      '点种子娃娃试炼，或进入四道门收集印记。';
    const other=fight?.status==='active'&&fight.shrine?.scene;
    v.hint.textContent=other&&other!==v.scene?'还有一场战斗，请回'+(root.BoxScenes.scenes[other]?.name||"原地图")+'继续，或在精灵背包中逃跑。':note;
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
    plaque.append(hint,el('small','','本地重建 · '+(map.mark?'首胜获印记，战斗奖励与试炼共用':'四宫印记长期保留，每人可营救一次')));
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
      v.life.abort();plaque.remove();
    };
  }
  async function rescue(v){
    if(v.running)return;
    if(v.saved){v.hint.textContent='米诺：谢谢你！四道门都开了，我终于能回精灵小屋啦！';return;}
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
    else if(op.shrine==='mino')rescue(v);
    return true;
  }
  root.BoxSanctuary={mount,activate,update};
})(window);
