// 盒报 260 的母亲节涂鸦。只沿用纸上的笔迹，专题稿不进入普通公开墙、推推或秋季感恩盒帽赛。
(function(root){
  'use strict';
  const $=id=>document.getElementById(id);
  const label={pending:'等待审核',approved:'已匿名展出',rejected:'已退回'};
  const info={
    pending:'目前只有你和本机主持人能看。通过审核才会匿名展出。',
    approved:'其他人只在母亲节画展看到画面，不会看到你的昵称或盒号。',
    rejected:'画稿未展出。可在我的祝福中查看，也可以撤回。'
  };
  const errorText={
    STUDIO_DUPLICATE:'同一幅画已经投过，请到「我的作品」核对。',
    STUDIO_REPLAY:'这次投稿已处理，请先到「我的祝福」核对。',
    STUDIO_MISSING:'画稿已下架或暂时看不到，请返回列表刷新。',
    STUDIO_DAILY:'今天已经投了 8 幅画，明天再来吧。',
    STUDIO_FULL:'在册画稿已满 12 幅。请到「我的作品」查看。',
    STUDIO_SCENE:'请重新进入盒子书屋画室后核对。'
  };
  const exact=(o,keys)=>Object.keys(o).every(k=>keys.includes(k));
  const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
  function drawing(lines){
    if(!Array.isArray(lines)||!lines.length||lines.length>360)return false;
    let points=0,ink=false;
    for(const l of lines){
      if(!Array.isArray(l)||l.length<4||l.length%2||typeof l[0]!=='string'||!/^#[a-f0-9]{6}$/.test(l[0])||
         !Number.isSafeInteger(l[1])||l[1]<1||l[1]>36)return false;
      points+=l.length/2-1;
      if(points>6000)return false;
      if(l[0]!=='#ffffff')ink=true;
      for(let i=2;i<l.length;i++)if(!Number.isInteger(l[i])||l[i]<0||l[i]>=(i%2?540:720))return false;
    }
    return ink;
  }
  function valid(w){
    return w?.topic==='mother'&&validId(w.id)&&exact(w,['id','title','topic','submittedAt','mine','content','state'])&&
      Number.isSafeInteger(w.submittedAt)&&w.submittedAt>=0&&w.submittedAt<253402272000000&&
      (w.mine===true?w.title==='我的作品'&&typeof w.state==='string'&&Object.hasOwn(label,w.state):
        w.mine===false&&w.title==='匿名作品'&&w.state==='approved')&&drawing(w.content);
  }
  const sameArt=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const base=['account','scene','server','channel'];
  function matched(r,b,expected){
    const w=r.work,p=r.profile,action=b?.action;
    if(action==='list'){
      if((b.topic&&b.topic!=='mother')||b.topic!==r.topic||r.mine!==b.mine||b.topic!=='mother'&&!r.mine||
         !exact(r,[...base,'works','topic','page','pages','mine'])||!Array.isArray(r.works)||r.works.length>6||
         !Number.isSafeInteger(r.pages)||r.pages<1||r.pages>1000||r.page!==Math.min(b.page,r.pages)||
         r.page<r.pages&&r.works.length!==6||r.pages>1&&!r.works.length||
         new Set(r.works.map(v=>v?.id)).size!==r.works.length)return false;
      return r.works.every(v=>v?.topic==='mother'?valid(v)&&(r.mine?v.mine:v.state==='approved'):!b.topic&&v?.mine===true);
    }
    if(action==='withdraw')return expected?.mine&&expected.topic==='mother'&&b.id===expected.id&&
      exact(r,[...base,'withdrawn','replayed'])&&r.withdrawn===true&&typeof r.replayed==='boolean';
    if(!valid(w)||!exact(r,[...base,'work','advanced','profile',...(action==='submit'?['replayed']:[])]))return false;
    // 旧场景任务只在首次投稿或读到他人画稿时，按实际进度附上新人物资料。
    if(p!==undefined||r.advanced!==undefined){
      if(r.advanced!==true||p?.account!==r.account||p.scene!==r.scene||p.server!==r.server||
         !Number.isSafeInteger(p.revision)||p.revision<0||r.replayed||action==='view'&&w.mine)return false;
    }
    if(action==='submit')return b.topic==='mother'&&w.mine&&sameArt(w.content,b.content)&&
      typeof r.replayed==='boolean'&&(r.replayed||w.state==='pending');
    return action==='view'&&expected?.topic==='mother'&&b.id===expected.id&&w.id===b.id&&
      w.mine===expected.mine&&w.submittedAt===expected.submittedAt&&sameArt(w.content,expected.content);
  }

  // 只用原工具箱的小花、爱心和彩邮框排一张示意卡，不写入玩家的画纸。
  function sample(){
    const kit=root.BoxArtKit,lines=[];
    const stamp=(key,x,y,scale,color)=>{
      for(const [c,d,...pts] of kit.stamp(key,360,270,color)){
        lines.push([c,Math.round(d*scale),...pts.map((n,i)=>Math.round(i%2?y+(n-270)*scale:x+(n-360)*scale))]);
      }
    };
    for(const [x,y,k,color] of [[172,234,2.8,'#ff9462'],[544,218,2.9,'#f7899a'],[360,155,3.4,'#e95270']]){
      lines.push(['#489961',14,x,y,360,394,360+(360-x)*.22,462]);
      stamp('flower',x,y,k,color);
    }
    lines.push(['#6ba949',28,319,366,292,316,235,302,265,339,319,366],
      ['#87bb51',30,395,360,423,296,474,282,447,329,395,360]);
    stamp('heart',360,395,2.7,'#c74059');
    return root.BoxStrokes.paper([...lines,...kit.frame('post','#c74059')],'小花和爱心的画室小样');
  }

  root.BoxMotherDoodle=function({owner,active,signal,ready,go,show,perform,view,list,choose,confirmAction,current}){
    if(owner?.scene!=='paintingRoom')return;
    const who={account:owner.account,server:owner.server,scene:owner.scene};
    const preview=$('motherPreview');
    let mode=false,held=null,focus=null,inTopic=false;
    const here=()=>!signal.aborted&&active(who);
    const at=where=>here()&&ready(where);
    function unpreview(){
      if(!focus)return;
      preview.replaceChildren();preview.hidden=true;
      focus.focus();focus=null;
    }
    function confirm(content,action,note,yes,doIt){
      confirmAction(note,yes,doIt);
      focus=$(action);
      preview.replaceChildren(root.BoxStrokes.paper(content,action==='submit'?'送审前看画稿':'核对将撤回的画稿'));
      preview.hidden=false;
    }
    function screen(where){
      inTopic=where==='mother';
      $('mother').hidden=!inTopic;
      $('motherEvent').setAttribute('aria-pressed',String(mode));
      if(inTopic){
        $('joinMother').textContent=mode?'继续画祝福':'画给妈妈';
        $('motherArt').replaceChildren(sample());
      }
    }
    function open(){
      go('mother');$('joinMother').focus();
      if(held)show('上次送审结果未确认，先在「我的祝福」核对。');
    }
    function gallery(filter,mine){
      inTopic=filter==='mother';
      $('motherTopic').setAttribute('aria-pressed',String(inTopic));
      $('motherHint').hidden=!inTopic;
      if(!inTopic)return;
      $('motherWallNote').textContent=mine?'只看自己送审的祝福画。点画稿可刷新审核状态或撤回。':
        '审核通过后在这里匿名展出。点一幅画就能放大欣赏。';
      $('switchMother').textContent=mine?'看匿名画展':'我的祝福';
      $('switchMother').onclick=()=>{if(at('wall'))list(!mine,1,'mother');};
    }
    function tile(w,button,text){
      inTopic=true;
      text.className='mother-label';
      text.textContent='母亲节 · '+(w.mine?'我的祝福':'匿名作品')+'\n'+(w.mine?label[w.state]:'感谢有你！');
      button.setAttribute('aria-label',text.textContent.replace('\n',' · '));
    }
    function panel(w){
      const enabled=w.topic==='mother';
      $('motherPanel').hidden=!enabled;
      if(!enabled)return;
      inTopic=true;
      $('caption').textContent='感谢有你！ · 母亲节\n'+w.title;
      $('motherState').textContent=w.mine?label[w.state]:'匿名展出';
      $('motherInfo').textContent=w.mine?info[w.state]:'本机主持人已审核。请欣赏画面，尊重作者的隐私。';
      $('refreshMother').hidden=!w.mine;
    }
    function reply(r,b,expected){
      if(!here()||!matched(r,b,expected))return false;
      if(held&&[r.work,...(r.works||[])].some(w=>w?.topic==='mother'&&w.mine&&sameArt(w.content,held.content)))held=null;
      return true;
    }
    function retire(){
      $('display').replaceChildren();$('grid').replaceChildren();
      go('mother');
    }
    function failure(error,b){
      if(here()&&error.code==='STUDIO_MISSING')retire();
      if(error.status>=400&&error.status<500&&held===b)held=null;
      return errorText[error.code]||(b===held?'上次送审未确认，请到「我的祝福」核对。':
        b.action==='withdraw'&&!error.status?'撤回结果未确认，请在「我的祝福」核对。':error.message);
    }
    function submit(art){
      if(!mode||!at('edit'))return;
      if(!drawing(art)){show('请核对画纸上的笔迹后再预览。',true);return;}
      const content=JSON.parse(JSON.stringify(art)),retry=held&&sameArt(held.content,content)?held:null;
      const note='将这幅画交给本机主持人审核？通过后仅在母亲节专题匿名展出。请确认画中没有真实姓名、盒号和联系方式。';
      confirm(content,'submit',note+(retry?'若上次没有送达，会按原单继续送审。':held?'上次送审未确认，本次只投预览中的新画。':''),
        retry?'确认重试':'确认送审',()=>{
          if(!at('edit')||!mode)return;
          held=retry||{action:'submit',topic:'mother',confirmed:true,forReview:true,content,
            requestId:Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')};
          perform(held,r=>{
            held=null;mode=false;choose(r.work);
            show(r.replayed?'已查回原稿，没有重复投稿。':'已送审，可在「我的祝福」核对。');
          });
        });
    }
    function withdraw(w){
      if(!at('view')||current()!==w||!w.mine||w.topic!=='mother')return;
      confirm(w.content,'withdraw','撤回这幅母亲节画稿？它将从专题和我的作品移除，不能恢复。当前画纸仍在。','确认撤回',()=>{
        if(!at('view')||current()!==w)return;
        perform({action:'withdraw',id:w.id},r=>{
          retire();show(r.replayed?'已核对原单，这幅画已撤回。':'母亲节画稿已撤回。原画纸仍在。');
        },w);
      });
    }
    $('motherEvent').hidden=$('motherTopic').hidden=false;
    $('motherEvent').onclick=()=>{if(at('edit'))open();};
    $('guideMother').onclick=()=>{if(at('wall'))open();};
    $('motherTopic').onclick=()=>{if(at('wall'))list(null,1,'mother');};
    $('showMother').onclick=()=>{if(at('mother'))list(false,1,'mother');};
    $('mineMother').onclick=()=>{if(at('mother'))list(true,1,'mother');};
    $('wallMother').onclick=()=>{if(at('view')&&current()?.topic==='mother')list(false,1,'mother');};
    $('refreshMother').onclick=()=>{
      const w=current();
      if(!at('view')||w?.topic!=='mother'||!w.mine)return;
      perform({action:'view',id:w.id},r=>view(r.work),w);
    };
    function select(on){
      if(!at('mother'))return;
      mode=on;choose();
      show(on?'在画纸上画下给妈妈的祝福，再点「预览母亲节投稿」。':'已回普通创作，仍用原画纸。');
      $('cavs').focus();
    }
    $('joinMother').onclick=()=>select(true);
    $('leaveMother').onclick=()=>select(false);
    function expire(){
      if(here()||!(mode||inTopic||held||focus))return;
      mode=false;held=null;
      if(focus)$('no').click();
      $('grid').replaceChildren();$('display').replaceChildren();
      $('exhibition').hidden=$('controls').hidden=$('paper').hidden=true;
      show('连接已变化，请重新进入画室。',true);
    }
    for(const event of ['box:profile','box:scenechanged','box:logout'])root.parent.addEventListener?.(event,expire,{signal});
    return {screen,gallery,panel,tile,reply,failure,submit,withdraw,unpreview,selected:()=>mode,off:()=>{mode=false;}};
  };
})(window);
