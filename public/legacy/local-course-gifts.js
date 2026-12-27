/* 2012-07-27 504449 and Gazette 84 establish the prize categories.
 * The final-stage choice, amounts and claim order are local replay rules. */
(function(root){
  'use strict';
  const url='/api/spirits/course-gifts',memory=new Map(),dayMs=86400000,maxCoins=1000000000;
  const uint=n=>Number.isSafeInteger(n)&&n>=0;
  const coins=n=>uint(n)&&n<=maxCoins;
  const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
  const nonce=id=>uuid(id)&&id[14]==='4'&&/[89ab]/.test(id[19]);
  const venue=r=>r&&['spiritRoom','spriteTrial'].includes(r.scene)&&uint(r.server)&&r.server>=1&&r.server<=120;
  const at=ms=>uint(ms)&&ms<8640000000000000-28800000;
  const victory=(r,time=r?.at)=>r&&uuid(r.fightId)&&uint(r.day)&&at(time)&&r.day<=Math.floor((time+28800000)/dayMs);
  const date=day=>new Date(day*dayMs).toISOString().slice(0,10);
  const stamp=time=>new Date(time+28800000).toISOString().slice(0,16).replace('T',' ');
  const validChoice=r=>r&&['egg','coins'].includes(r.choice)&&nonce(r.requestId)&&venue(r);
  const receipt=r=>validChoice(r)&&r.action==='claim'&&victory(r,r.wonAt)&&at(r.at)&&r.at>=r.wonAt&&
    coins(r.coinsBefore)&&coins(r.coinsAfter)&&(r.choice==='egg'?
      uuid(r.eggId)&&r.coinsAfter===r.coinsBefore:r.eggId===null&&r.coinsAfter===r.coinsBefore+5);
  const matches=(r,b)=>['requestId','fightId','choice','server','scene','day','wonAt'].every(k=>r[k]===b[k]);
  function valid(v,site,proof){
    if(!venue(v)||v.account!==site.account||v.scene!==site.scene||String(v.server)!==site.server||
      !coins(v.coins)||typeof v.space!=='boolean'||typeof v.needsStarter!=='boolean'||!uint(v.pending))return false;
    const {offer:o,waiting:w,latest:l,checked:c}=v;
    if(v.pending?(!victory(o)||typeof o.ticket!=='string'||!/^[a-f0-9]{32}$/.test(o.ticket)):o!==null)return false;
    if(w!==null&&(!victory(w)||![1,2].includes(w.limit)||![1,2].includes(w.remaining)||w.remaining>w.limit||
      w.fightId===o?.fightId))return false;
    if(l!==null&&(!receipt(l)||l.fightId===o?.fightId||l.fightId===w?.fightId))return false;
    if(c!==null){
      if(!proof||!l||!receipt(c)||c.fightId!==proof.fightId||c.day!==proof.day||c.wonAt!==proof.wonAt||
        c.fightId===o?.fightId||c.fightId===w?.fightId||c.requestId===proof.requestId&&!matches(c,proof))return false;
      if(c.fightId===l.fightId&&!sameReceipt(c,l))return false;
    }else if(proof&&proof.fightId===l?.fightId)return false;
    return true;
  }
  const sameReceipt=(r,b)=>matches(r,b)&&['at','coinsBefore','coinsAfter','eggId'].every(k=>r[k]===b[k]);
  function fits(data,b,v,site){
    const {receipt:r,replayed,profile:p,spirits:s,courseGifts:next}=data;
    if(typeof replayed!=='boolean'||!receipt(r)||!matches(r,b)||!valid(next,site)||
      !next.latest||next.offer?.fightId===r.fightId||next.waiting?.fightId===r.fightId||
      p?.coins!==next.coins||!s?.course||!Array.isArray(s.eggs)||(s.course.pendingGifts??0)!==next.pending||
      !!s.course.giftWaiting!==!!next.waiting)return false;
    if(replayed)return next.latest.fightId!==r.fightId||sameReceipt(next.latest,r);
    if(!sameReceipt(next.latest,r)||r.coinsBefore!==v.coins||r.coinsAfter!==p.coins)return false;
    if(r.choice==='coins')return true;
    const rows=s.eggs.filter(e=>e?.eggId===r.eggId),e=rows[0];
    return rows.length===1&&e.id==='seedBaby'&&e.starter===false&&e.manual===true&&!e.mirror&&
      e.startedAt===null&&e.readyAt===null&&e.ready===false&&e.remainingMs===null;
  }
  function newId(){
    if(root.crypto.randomUUID)return root.crypto.randomUUID();
    const b=root.crypto.getRandomValues(new Uint8Array(16));
    b[6]=64|(b[6]&15);b[8]=128|(b[8]&63);
    return Array.from(b,(x,i)=>([4,6,8,10].includes(i)?'-':'')+x.toString(16).padStart(2,'0')).join('');
  }
  // Only enough to compare with a read-only receipt. No ticket is retained.
  function remember(key,proof){
    if(proof)memory.set(key,proof);else memory.delete(key);
    try{
      if(proof)root.sessionStorage.setItem(key,JSON.stringify(proof));
      else root.sessionStorage.removeItem(key);
    }catch{}
  }
  function pending(key){
    if(memory.has(key))return memory.get(key);
    try{
      const proof=JSON.parse(root.sessionStorage.getItem(key));
      if(validChoice(proof)&&victory(proof,proof.wonAt))return proof;
    }catch{}
    return null;
  }
  const errors={
    SPIRIT_GIFT_WAIT:'先开齐这场的宝箱，再按顺序领取。',
    SPIRIT_GIFT_STALE:'领取信息有变化，请重新核对。',
    SPIRIT_GIFT_CONFLICT:'这张单号对应另一份选择。',SPIRIT_GIFT_CLAIMED:'这场已经领过了。',
    SPIRIT_GIFT_STARTER:'请先选新手蛋，或改选盒币。',SPIRIT_GIFT_COINS:'盒币快满了，可以稍后领。',
    SPIRIT_CAPACITY:'精灵仓库已满，可以稍后领。',SPIRIT_GIFT_PAUSE:'正在更新，请稍后再试。',
    SPIRIT_COURSE_ROOM:'请回自己小屋或试炼场，等连好后再试。',SPIRIT_COURSE_BUSY:'请先结束精灵互动。'
  };
  function open({page,context,here,make,button,closeControl,eggImage,back,adopt,incubate}){
    const {account,scene,server}=context,key='box:course-gift:'+account;
    let v=null,proof=pending(key),show=null,epoch=null,choice='',note='',loading='',view=0;
    const ready=()=>{
      const p=root.BoxAPI.getProfile(),online=root.BoxOnline,live=online?.room;
      return here()&&p?.account===account&&String(p.server)===server&&p.scene===scene&&
        (p.visitOwner||account)===account&&p.visitTeamId==null&&online?.ready&&
        live?.scene===scene&&live.owner===account&&String(live.server)===server&&live.teamId==null;
    };
    const same=()=>ready()&&epoch===root.BoxOnline.sceneEpoch;
    const eggAllowed=()=>!!v?.offer&&v.space&&!v.needsStarter;
    const moneyAllowed=()=>!!v?.offer&&v.coins<=maxCoins-5;
    function fail(error){
      const hint=errors[error?.code]||'还未确认，请等连接稳定。';
      loading='';choice='';show=v=null;
      note=hint+(proof?' 核对只查原单，不会再领。':'');
      draw();
    }
    async function read(){
      if(loading||!here())return;
      if(!ready())return fail({code:'SPIRIT_COURSE_ROOM'});
      epoch=root.BoxOnline.sceneEpoch;
      proof=pending(key);loading=proof?'正在核对原单…':'正在查看通关记录…';
      note=choice='';show=v=null;draw();
      try{
        const data=await root.BoxAPI.request(url+(proof?'?fightId='+proof.fightId:''),{adoptProfile:false});
        if(!here())return;
        const next=data?.courseGifts;
        if(!same()||!valid(next,context,proof))throw Error();
        if(proof){
          if(next.checked){
            show=next.checked;
            note=matches(show,proof)?'已核对原单，没有重复领取。':'这场已用另一张单领取，以下是实际记录。';
            // A lost write may also have left the balance and egg tray stale.
            try{
              const fresh=await root.BoxAPI.request('/api/spirits',{adoptProfile:false});
              if(!here())return;
              if(!same()||!adopt(fresh))throw Error();
            }catch{note+=' 背包请再刷新。';}
            if(!same())throw Error();
          }else note='未查到这笔领取。请核对场次，仍要领时再选一次。';
          remember(key,null);proof=null;
        }
        v=next;loading='';draw();
      }catch(error){if(here())fail(error);}
    }
    async function claim(){
      if(loading||proof||!choice||!(choice==='egg'?eggAllowed():moneyAllowed()))return;
      if(!same())return fail({code:'SPIRIT_COURSE_ROOM'});
      const {fightId,day,at:wonAt,ticket}=v.offer;
      let requestId;
      try{requestId=newId();if(!nonce(requestId))throw Error();}
      catch{note='没能生成单号，请重新打开再试。';choice='';draw();return;}
      const body={action:'claim',fightId,choice,server:v.server,scene,ticket,requestId,confirmed:true};
      proof={fightId,choice,server:v.server,scene,requestId,day,wonAt};remember(key,proof);
      loading='正在核实领取结果…';note='';draw();
      try{
        const data=await root.BoxAPI.request(url+'/action',{method:'POST',adoptProfile:false,body});
        if(!here())return;
        if(!same()||!fits(data,proof,v,context)||!adopt(data))throw Error();
        if(!here())return;
        remember(key,null);proof=null;show=data.receipt;v=data.courseGifts;
        note=data.replayed?'这是原领取记录，没有重复到账。':'本场已领取，随时可回看最近一份。';
        loading=choice='';draw();
      }catch(error){if(here())fail(error);}
    }
    async function hatch(){
      if(loading||!show?.eggId||!here())return;
      if(!same())return fail({code:'SPIRIT_COURSE_ROOM'});
      loading='正在找这颗蛋…';note='';draw();
      try{
        const data=await root.BoxAPI.request('/api/spirits',{adoptProfile:false});
        if(!here())return;
        const eggs=data?.spirits?.eggs;
        if(!same()||!Array.isArray(eggs)||!adopt(data))throw Error();
        const row=eggs.find(e=>e.eggId===show.eggId);
        if(row?.id==='seedBaby'&&row.starter===false&&row.manual===true&&!row.mirror)return incubate(row.eggId);
        note='孵化箱里没有这颗蛋了，已取回可去精灵仓库看看。';
      }catch{note='还没找到这颗蛋，请等连接稳定后再试。';}
      if(here()){loading='';draw();}
    }
    function art(kind){
      if(kind==='egg')return eggImage('seedBaby','cg-picture cg-egg');
      const coin=make('img','cg-picture');coin.src='UI/spirit-learning/coins-v1.png';coin.alt='';return coin;
    }
    function draw(){
      if(!here())return;
      const serial=++view;
      const control=(text,cls,fn,disabled=false)=>{
        const b=button('cg-button '+cls,text,()=>{if(here()&&serial===view&&!loading)fn();});
        b.textContent=text;b.disabled=!!loading||disabled;
        return b;
      };
      page.replaceChildren();closeControl();
      page.append(make('h2','spire-title','试炼场 · 通关加赠'),
        control(v?.waiting?'返回开箱':'返回闯关','cg-back',back),
        control(proof?'核对原单':'重新读取','cg-reload',read));
      const guide=make('aside','cg-guide');
      guide.append(make('h3','','本机重温规则'),
        make('p','','新过第 5 关，开齐宝箱后再选一份。加次过关也算，密使同样只领一份。'),
        make('p','','按通关先后领取，跨天保留。旧通关不补发。'),
        make('p','','加赠属于日常试炼，和奥运勇气之翼分开。'));
      if(v&&!loading){
        const actions=make('div','cg-history');
        const switchTo=r=>{show=r;choice=note='';draw();};
        const list=control('待领取 '+v.pending+' 份','cg-list',()=>switchTo(null),!show&&!choice);
        list.setAttribute('aria-pressed',String(!show));
        actions.append(list);
        if(v.latest)actions.append(control('最近领取','cg-last',()=>switchTo(v.latest),show===v.latest));
        guide.append(actions);
      }
      const card=make('div','cg-card');
      if(loading||!v){
        const msg=make('p','cg-message',loading||note);msg.setAttribute('role',loading?'status':'alert');
        card.append(msg);
        if(!loading)card.append(control(proof?'再查这笔领取':'再试一次','cg-main',read));
      }else if(show){
        const egg=show.choice==='egg';
        card.append(make('h3','',date(show.day)+' 闯关 · 本场已领'),
          art(show.choice),make('strong','cg-won',egg?'种子娃娃的蛋 × 1':'盒币 +5'),
          make('p','cg-sub',egg?'领取时放入孵化箱，点「孵化」再开始。':
            '当时余额 '+show.coinsBefore+' → '+show.coinsAfter+' 盒币'),
          make('p','cg-line','北京时间 '+stamp(show.at)+' · '+show.server+' 号站领取'));
        const actions=make('div','cg-row');
        if(egg)actions.append(control('去孵化箱','cg-main cg-hatch',hatch));
        if(v.pending)actions.append(control('查看待领','cg-next',()=>{choice=note='';show=null;draw();}));
        if(!egg&&!v.pending)actions.append(control('回到闯关','cg-main',back));
        card.append(actions);
      }else if(choice){
        const egg=choice==='egg';
        card.append(make('h3','',date(v.offer.day)+' 闯关 · 确认选择'),
          art(choice),make('strong','cg-won',egg?'领取种子娃娃的蛋 × 1':'领取 5 盒币'),
          make('p','cg-sub',egg?'普通待孵蛋，占一个仓库位置。新手蛋不受影响。':
            '盒币余额 '+v.coins+' → '+(v.coins+5)),
          make('p','cg-line','本场只能领一份，确认后不能更换。'));
        const actions=make('div','cg-row');
        actions.append(control('重新选择','cg-cancel',()=>{choice='';draw();}),control('确认领取','cg-main cg-confirm',claim));
        card.append(actions);
      }else{
        const w=v.waiting,o=v.offer;
        card.append(make('h3','',o?date(o.day)+' 闯关 · 请选一份':w?'开齐宝箱再来吧':'目前没有待领的加赠'));
        const options=make('div','cg-options');
        for(const kind of ['egg','coins']){
          const egg=kind==='egg',label=egg?'种子娃娃的蛋 × 1':'5 盒币';
          const hint=!o?(egg?'普通待孵蛋':'直接入账'):egg?(v.needsStarter?'先选免费新手蛋':v.space?'领取后手动孵化':'仓库满了，可稍后领'):
            (moneyAllowed()?'现在有 '+v.coins+' 盒币':'余额快满了');
          const opt=control(label,'cg-option cg-'+kind+'-option',()=>{
            if(!same())return fail({code:'SPIRIT_COURSE_ROOM'});
            choice=kind;note='';draw();
          },!(egg?eggAllowed():moneyAllowed()));
          opt.replaceChildren(art(kind),make('strong','',label),make('small','',hint));
          opt.setAttribute('aria-description',hint);options.append(opt);
        }
        card.append(options);
        if(w)card.append(make('p','cg-line',date(w.day)+' 第 5 关还要开 '+w.remaining+' 个宝箱'+(o?'，上面是更早的一场。':'。')));
        else card.append(make('p','cg-line',!o?'回到每日闯关，过第 5 关后开齐宝箱。':eggAllowed()||moneyAllowed()?
          '点选后还需确认，稍后领取不影响下次闯关。':'两项都暂时不能领，可先闯关，稍后再来。'));
        if(!o)card.append(control(w?'去开通关宝箱':'回到每日闯关','cg-main',back));
      }
      const status=make('p','cg-status',v&&!loading?note:'');
      status.setAttribute('role','status');status.setAttribute('aria-live','polite');
      page.append(guide,card,status);
      if(!loading)(card.querySelector('.cg-cancel')||card.querySelector('button:not(:disabled)')||page).focus?.();
    }
    read();
  }
  root.BoxCourseGifts={open};
})(window);
