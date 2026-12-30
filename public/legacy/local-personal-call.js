/* Private vocabulary for the personal companion. Text typed at the bottom of the
   game never enters a request, a receipt, a public draft or local storage. */
(function(scope){
  'use strict';
  function privateSpiritLine(value){
    if(typeof value!=='string')return false;
    const line=value.normalize('NFKC').replace(/[\s\p{Cc}\p{Cf}\uFE00-\uFE0F]/gu,'');
    return /精[灵靈][:∶꞉;]/u.test(line)||/^(?:精[灵靈])?(?:晚风|萤火|星砂|月光|雨滴|清泉)(?:带路|闪闪|敲门|出发|开花|转圈)$/u.test(line);
  }
  const groups=[
    ['云朵','花露','星星','雪花','蜜糖','小麦'],
    ['豆','球','铃','糕','角','团'],
    ['晚风','萤火','星砂','月光','雨滴','清泉'],
    ['带路','闪闪','敲门','出发','开花','转圈']
  ];
  const members='yk hmz ppg xxx hhh xlg llk pkx xlx mll bhz mxx'.split(' ');
  const number=n=>Number.isSafeInteger(n)&&n>=0;
  const pair=v=>Array.isArray(v)&&v.length===2&&number(v[0])&&number(v[1])&&v[0]<6&&v[1]<6;
  const same=(a,b)=>pair(a)&&pair(b)&&a[0]===b[0]&&a[1]===b[1];
  const title=v=>groups[0][v[0]]+groups[1][v[1]];
  const words=v=>groups[2][v[0]]+groups[3][v[1]];
  const call=v=>'精灵：'+words(v);
  function pick(text){
    if(typeof text!=='string'||text.length>120)return null;
    const match=/^精灵\s*:\s*(\S+)$/u.exec(text.normalize('NFKC').trim());
    if(!match)return null;
    for(let i=0;i<6;i++)for(let j=0;j<6;j++)if(words([i,j])===match[1])return [i,j];
    return null;
  }
  const orderKeys=['action','requestId','account','station','scene','companion','expectedRevision'];
  const metadata=b=>Object.fromEntries(orderKeys.map(k=>[k,b[k]]));
  const matches=(a,b)=>a&&b&&orderKeys.every(k=>a[k]===b[k]);
  const owns=p=>p.inventory?.items?.some?.(r=>Array.isArray(r)&&String(r[1])==='12044'&&
    (r[3]===undefined||number(r[3])&&r[3]>0&&r[3]<=1000000));
  const precise=(r,action,account)=>r?.action===action&&r.account===account&&
    typeof r.requestId==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(r.requestId)&&members.includes(r.companion)&&
    typeof r.scene==='string'&&/^[-a-zA-Z0-9_]{1,80}$/.test(r.scene)&&
    Number.isInteger(r.station)&&r.station>=1&&r.station<=120&&number(r.expectedRevision);
  function tickets(root,action,account){
    const key='box-companion-receipt/'+action+'/'+account;
    let memory;
    function saved(){
      let r=memory;
      try{r??=JSON.parse(root.sessionStorage.getItem(key));}catch{}
      return precise(r,action,account)&&Object.keys(r).every(k=>orderKeys.includes(k))?r:null;
    }
    function remember(b){
      if(!b?.check&&precise(b,action,account)){
        memory=metadata(b);
        try{root.sessionStorage.setItem(key,JSON.stringify(memory));}catch{}
      }
    }
    function clear(b){
      if(!matches(saved(),b))return;
      memory=null;
      try{root.sessionStorage.removeItem(key);}catch{}
    }
    function checkOrder(b){
      if(precise(b,action,account))return {note:'请核对上一次的回单，不会重复提交。',body:{...metadata(b),check:true}};
    }
    return {saved,remember,clear,checkOrder};
  }
  function valid(data){
    const {spiritCall:s,profile:p,ball:b}=data||{};
    return !!s&&!!p&&b?.account===p.account&&b.server===p.server&&b.scene===p.scene&&
      b.ring===owns(p)&&b.selected===(p.personalSpirit??null)&&s.companion===b.selected&&
      b.following===(members.includes(p.spirit)?p.spirit:null)&&(!b.following||b.following===b.selected)&&
      number(s.level)&&number(s.version)&&
      (s.version>0?members.includes(s.companion)&&pair(s.nick)&&pair(s.phrase):s.nick===null&&s.phrase===null);
  }
  function verify(data,b){
    if(!valid(data))return false;
    const {profile:p,ball,spiritCall:s,receipt:r}=data;
    if(!precise(b,b.action,p.account)||!matches(r,b)||!number(p.revision)||!number(r.version)||r.version===0||
       !number(r.revision)||r.revision!==b.expectedRevision+1||r.revision>p.revision||
       Object.keys(r).some(k=>!orderKeys.includes(k)&&k!=='version'&&k!=='revision'))return false;
    if(b.check)return data.replayed===true&&(s.companion!==r.companion||s.version>=r.version);
    if(data.replayed!==false||b.scene!==p.scene||b.station!==p.server||r.revision!==p.revision||
       s.companion!==b.companion||s.version!==r.version||!same(s.phrase,b.phrase))return false;
    return b.action==='setSpiritCall'?same(s.nick,b.nick):
      b.action==='callSpirit'&&s.level>=16&&ball.ring&&ball.following===s.companion&&!p.spiritInstance;
  }
  function composer(root,input){
    const api=root.BoxAPI,account=api.getProfile()?.account;
    const ticket=tickets(root,'callSpirit',account);
    let busy=false,active=false,stopped=false,version=0,box;
    const current=()=>!stopped&&api.getProfile()?.account===account;
    function hide(){
      box?.remove();box=null;
      input.removeAttribute('data-spirit-call');
      input.removeAttribute('aria-describedby');
      if(active||privateSpiritLine(input.value))input.value='';
      active=false;
    }
    function show(message,mode=true){
      if(!current())return;
      active=mode;
      const doc=root.document;
      const make=(tag,text)=>{const n=doc.createElement(tag);n.textContent=text;return n;};
      if(!box){box=make('div','');box.id='spiritCallTip';doc.getElementById('menu').append(box);}
      const text=make('span',message);
      text.id='spiritCallMessage';text.setAttribute('role','status');
      const label=make('b',mode?'私下召唤':'个性精灵');
      box.replaceChildren(label,text);
      if(!busy&&ticket.saved()){
        const check=make('button','核对召唤');
        check.type='button';check.onclick=()=>{const b=ticket.saved();if(b)submit({...b,check:true});};
        box.append(check);
      }
      const close=make('button',mode?'退出召唤':'知道了');
      close.type='button';close.disabled=busy;close.onclick=()=>{hide();input.focus();};
      box.append(close);
      if(mode)input.setAttribute('data-spirit-call','yes');else input.removeAttribute('data-spirit-call');
      input.setAttribute('aria-describedby',text.id);
    }
    function start(){
      if(!current()||busy)return;
      if(!active&&input.value.trim()&&!privateSpiritLine(input.value)){
        show('对话栏还有普通草稿，请先处理这句话。',false);return;
      }
      if(ticket.saved()){show('上一次召唤的结果还没核实。');return;}
      input.value='精灵：';show('在冒号后写下约定的短句。只有你能看见。');input.focus();
    }
    function reset(){
      version++;busy=false;hide();
    }
    root.addEventListener('box:scenechanged',reset);
    root.addEventListener('box:logout',()=>{stopped=true;reset();});
    root.addEventListener('pagehide',reset);
    root.addEventListener('box:profile',()=>{if(!current())reset();});
    root.addEventListener('box:online-count',()=>{
      if(current()&&!box&&!busy&&ticket.saved()&&!input.value)show('上次的召唤结果还没核实。',false);
    });
    input.addEventListener('input',()=>{
      if(privateSpiritLine(input.value)&&!active)show('这是召唤指令，只有你能看见。');
    });
    input.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&active&&!busy&&!e.isComposing){e.preventDefault();hide();}
    });
    function room(p){
      const online=root.BoxOnline;
      return current()&&online?.ready&&online.room.server===p.server&&online.room.scene===p.scene&&root.BoxScenes?.current===p.scene;
    }
    const notices={
      CALL_AGE:'角色盒龄还没满 16 岁，可以照常用原来的按钮。',
      CALL_UNSET:'先到个性精灵面板，为伙伴取名、设咒。',
      CALL_RING:'背包里还没有魔戒。去金字塔找蛇冠人像吧。',
      CALL_WORDS:'咒语没对上，请重新输入，或回个性精灵面板查看。',
      ACTIVE:'伙伴已经在你身边了。',BUSY:'请先完成当前精灵互动。',
      CHOOSE:'请先在魔法树屋选好伙伴。',STALE:'资料有变化，请重新打开个性精灵面板。',
      ROOM:'等场景连接好再试。',MISSING:'没查到原单，请查看伙伴后重新输入。'
    };
    async function submit(b){
      if(busy||!current())return;
      const p=api.getProfile();
      if(!room(p)){show('还没连上当前场景，召唤没有送出。');return;}
      const at=version;
      busy=true;ticket.remember(b);
      show(b.check?'正在核对上次的召唤…':'正在等待你的伙伴…');
      const live=()=>at===version&&room(p)&&api.getProfile()?.server===p.server&&api.getProfile()?.scene===p.scene;
      try{
        const data=await api.request('/api/crystal-ball/action',{method:'POST',body:b,adoptProfile:false});
        if(!live())return;
        if(data?.profile?.server!==p.server||data?.profile?.scene!==p.scene||!verify(data,b))
          throw Error('请核对原单。');
        ticket.clear(b);
        if(data.profile.revision>=api.getProfile().revision)api.adopt(data.profile);
        if(!live())return;
        busy=false;input.value='';
        show(b.check?'已核对第 '+b.station+' 站的召唤。当前第 '+p.server+' 站，不会再召一次。':
          '召唤成功！伙伴已来到身边，魔戒仍留在背包。',false);
      }catch(e){
        if(!live())return;
        busy=false;
        if(e.status>=400&&e.status<500&&e.status!==429){
          ticket.clear(b);
          const code=String(e.code||'').replace(/^CRYSTAL_BALL_/,'');
          show(notices[code]||'这次没有召唤，请在个性精灵面板查看。');
        }
      }finally{
        if(at===version){
          busy=false;
          if(current()&&ticket.saved())show('结果还没确认。请只查原单，不用再念一次。');
        }
      }
    }
    async function inspect(phrase){
      const p=api.getProfile(),at=version;
      if(!room(p)){show('等当前场景连接好再试。');return;}
      busy=true;show('正在查看伙伴和角色盒龄…');
      let data;
      try{data=await api.request('/api/crystal-ball',{method:'GET',adoptProfile:false});}
      catch{}finally{if(at===version)busy=false;}
      if(!current()||at!==version)return;
      if(!room(p)||!valid(data)||data.profile.account!==account||data.profile.server!==p.server||
         data.profile.scene!==p.scene||data.profile.revision<api.getProfile().revision){
        show('没能确认本人的伙伴，请重新打开个性精灵面板。');return;
      }
      const {ball:b,spiritCall:s}=data;
      if(!s.companion||s.companion!==p.personalSpirit){show(notices.CHOOSE);return;}
      if(!s.version){show(notices.CALL_UNSET);return;}
      if(s.level<16){show(notices.CALL_AGE);return;}
      if(!b.ring){show(notices.CALL_RING);return;}
      if(!same(s.phrase,phrase)){show(notices.CALL_WORDS);return;}
      if(b.following){show(notices.ACTIVE);return;}
      const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
      return submit({action:'callSpirit',account,scene:p.scene,station:p.server,companion:s.companion,expectedRevision:data.profile.revision,requestId,phrase});
    }
    function handle(raw){
      if(!current())return false;
      input.value='';
      if(busy)return true;
      if(ticket.saved()){show('先核对上一次的召唤结果。');return true;}
      const phrase=pick(raw),p=api.getProfile();
      if(!phrase){show('请用精灵、冒号和约定的短句。没对上也不会发给别人。');return true;}
      if(!members.includes(p.personalSpirit)){show(notices.CHOOSE);return true;}
      void inspect(phrase);
      return true;
    }
    return {handle,start,get active(){return active;}};
  }
  scope.BoxPersonalCall={privateSpiritLine,composer,valid,verify,tickets,title,call,groups,same};
})(window);
