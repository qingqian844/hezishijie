import {arena,initialAngle,rotate,stone,lands,validTicket,bookId} from './palm-drill.mjs?v=video-763';

const validId=n=>typeof n==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(n);
export function verify(data,body){
  if(!data||typeof data!=='object')return false;
  const {profile,palm:p,receipt:r,replayed}=data;
  if(!p||p.book!==bookId||p.scene!=='9'||profile?.scene!=='9'||p.server!==profile.server||
    !Number.isSafeInteger(p.server)||p.server<1||typeof p.account!=='string'||!p.account||
    p.account!==profile.account||!validTicket(p.ticket))return false;
  const v=p.record;
  if(v!==null&&(!v||!Number.isSafeInteger(v.server)||v.server<1||
     !Number.isSafeInteger(v.recordedAt)||v.recordedAt<=0||v.recordedAt>8640000000000000||!validId(v.requestId)))return false;
  if(!body)return !r;
  return !!v&&body.action==='record'&&body.owner===p.account&&r?.owner===body.owner&&r.action==='record'&&r.changed===false&&
    r.requestId===v.requestId&&v.requestId===body.requestId&&v.server===r.server&&v.recordedAt===r.recordedAt&&
    typeof replayed==='boolean'&&(body.check===true?replayed:
      body.confirmed===true&&body.server===p.server&&body.server===v.server&&p.ticket===body.ticket);
}

export function scaledPoint(rect,x,y){
  if(!rect||![rect.left,rect.top,rect.width,rect.height,x,y].every(Number.isFinite)||rect.height<=0||rect.width<=0)return null;
  const px=(x-rect.left)*arena.width/rect.width,py=(y-rect.top)*arena.height/rect.height;
  return px>=0&&py>=0&&px<arena.width&&py<arena.height?[Math.floor(px),Math.floor(py)]:null;
}

export function draw({source,$,list,nav,note,button,el,go,send}){
  const {palm:{account:owner,record,server,ticket}}=source;
  let turns=[],hits=[],angle=initialAngle(ticket);
  function page(name,cls){
    $('title').textContent=name;list.className=cls;list.replaceChildren();nav.replaceChildren();
    list.scrollTop=0;
  }
  function close(){button(nav,'返回山洞',()=>go(),'quiet');}
  const image=(file,cls,alt)=>{
    const node=el('img',null,cls);node.src=file+'?v=video-763';node.alt=alt;node.draggable=false;return node;
  };
  function start(){
    turns=[];angle=initialAngle(ticket);
    page('昆塔转盘','disc-page');
    const frame=el('div',null,'dial'),wheel=image('wheel.svg','wheel','有红珠的阴阳转盘');
    const guide=el('div',null,'guide'),level=el('strong',null,'bearing');
    const axle=el('div',null,'axle');
    axle.append(wheel);frame.append(axle);list.append(frame,guide);
    guide.append(el('strong','第一式 · 找到秘籍','ribbon'),el('h2','让红珠对准上方的箭头'),
      el('p','点左右按钮旋转。对准以后，展开昆塔秘籍，选硬功或轻功。'),level,
      el('small','铁砂掌攻略提到 IQ 与 EQ 合计 2,000。本机保留操作体验，轻功没有这项限制。','history'));
    let offset=angle;
    function spin(step){
      if(step){
        angle=rotate(angle,step);offset+=step;
        if(turns.at(-1)===-step)turns.pop();else turns.push(step);
        if(turns.length===8)turns=[];
      }
      wheel.style.setProperty('--rotation',String(offset*45)+'deg');
      level.textContent=angle?'红珠在'+['正上','右上','正右','右下','正下','左下','正左','左上'][angle]+'方':'对准了！秘籍现身';
      unlock.disabled=angle!==0;
      note(angle?'每次转一格，红珠转到正上方就能打开秘籍。':'对准了！打开秘籍，看看练习口诀。');
    }
    const left=button(nav,'向左转',()=>spin(-1),'quiet');
    const right=button(nav,'向右转',()=>spin(1),'quiet');
    const unlock=button(nav,'展开秘籍',manual,'accept',true);
    for(const control of [left,right])control.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();(e.key==='ArrowLeft'?left:right).click();
    };
    close();spin(0);left.focus();
  }
  function manual(){
    if(angle!==0)return;
    hits=[];page('昆塔秘籍','open-book');
    const leaf=el('div',null,'leaf'),pages=el('div',null,'instruction');
    const name=el('strong','硬功','cover-title');
    leaf.append(name,el('span','铁砂掌 · 练习篇'));
    pages.append(el('strong','第二式 · 看准落点','ribbon'),el('h2','掌落石心，稍稍向下'),
      el('p','瞄准石块中间偏下，点一下出掌。打偏可以再试。每块击碎后，自己决定何时换下一块。'),
      el('p','也可用方向键移动准星，用空格或回车出掌。','tip'));
    list.append(leaf,pages);
    button(nav,'硬功',train,'accept').focus();
    const brick=button(nav,'硬功 · 练三块石头',async()=>{
      if(angle!==0||brick.disabled)return;
      brick.disabled=true;
      try{
        const {openBricks}=await import('./brick.mjs?v=video-793');
        if(brick.isConnected&&angle===0)openBricks({owner,server,ticket,turns:turns.slice(),
          back:manual,page,button,note,list,nav,el,go,scaledPoint,$});
      }catch{if(brick.isConnected)note('练习石还没有准备好，请稍后再试。',true);}
      finally{brick.disabled=false;}
    },'brick-entry');
    const light=button(nav,'轻功 · 珠峰绝顶',async()=>{
      if(angle!==0||light.disabled)return;
      light.disabled=true;
      try{
        const {openSummit}=await import('./summit.mjs?v=video-788');
        if(light.isConnected&&angle===0)openSummit({owner,server,ticket,turns:turns.slice(),back:manual,go});
      }catch{if(light.isConnected)note('轻功页还没有准备好，请再试一次。',true);}
      finally{light.disabled=false;}
    },'light-skill');
    button(nav,'重转一次',start,'quiet');close();
    note('选硬功练铁砂掌，另选练三块石头看堂贡献。轻功仍可登珠峰。');
  }
  function train(){
    if(angle!==0||hits.length>=3)return;
    const index=hits.length,s=stone(ticket,index);
    page('硬功 · 铁砂掌','strike-page');
    const board=el('div',null,'quarry'),guide=el('div',null,'guide');
    const art=image('stone.svg','rock',''),mark=el('span',null,'aim'),pulse=el('span',null,'impact');
    let aim=[s.cx,Math.round(s.y+s.h*.28)],direct=null,broken=false;
    function place(){
      mark.style.setProperty('--x',aim[0]+'px');mark.style.setProperty('--y',aim[1]+'px');
    }
    const stage=button(board,'',strike,'stone-stage');
    stage.setAttribute('aria-label','向第 '+(index+1)+' 块石头出掌');
    stage.setAttribute('aria-describedby','hint');
    const score=el('strong','已击碎 '+index+' / 3','ribbon');
    const name=el('h2','第 '+(index+1)+' 块练习石'),tip=el('p','点击石块中间偏下处。','tip');
    guide.append(score,name,tip,el('p','方向键移动准星，空格或回车出掌。','keys'));
    stage.append(art,mark,pulse);list.append(board,guide);
    for(const [key,v] of Object.entries(s))stage.style.setProperty('--'+key,v+'px');
    place();
    function strike(){
      if(broken)return;
      const point=direct||aim;direct=null;aim=point;place();mark.className='aim active';
      if(!lands(s,point)){
        const [x,y]=point;
        const help=Math.abs(x-s.cx)>s.rx?'先往'+(x<s.cx?'右':'左')+'移一点。':y<s.cy?'再往下一点。':'再往上一点。';
        score.textContent='再试一次';tip.textContent=help;note('擦过石头了。'+help+'打偏不扣精力。',true);return;
      }
      broken=true;stage.disabled=true;stage.className+=' broken';
      const shard=image('stone.svg','rock shard','');stage.append(shard);
      hits.push(point.slice());score.textContent='已击碎 '+hits.length+' / 3';
      name.textContent=hits.length===3?'铁砂掌练成！':'这一掌正好！';
      tip.textContent=hits.length===3?'三块练习石都开裂了。':'下一块石头会换位置。';
      nav.replaceChildren();
      if(hits.length===3){
        button(nav,'看看成果',finish,'accept').focus();
        note(record?'再次练成，原来的练习记录仍保留。':'三掌齐了，去看看练习成果。');
      }else{
        button(nav,'下一块',train,'accept').focus();
        note('好身手！这一掌击中了石头中间偏下的位置。');
      }
      button(nav,'回秘籍',manual,'quiet');close();
    }
    // Capture the point before the shared counter checks current scene, owner and attached button.
    stage.addEventListener('click',e=>{
      direct=null;
      if(e.detail===0)return;
      direct=scaledPoint(stage.getBoundingClientRect(),e.clientX,e.clientY);
      if(!direct)e.stopImmediatePropagation();
    },true);
    stage.onkeydown=e=>{
      const delta={ArrowUp:[0,-10],ArrowDown:[0,10],ArrowLeft:[-10,0],ArrowRight:[10,0]};
      if(!Object.hasOwn(delta,e.key)||broken||!stage.isConnected)return;
      e.preventDefault();const [dx,dy]=delta[e.key];
      aim=[Math.max(0,Math.min(479,aim[0]+dx)),Math.max(0,Math.min(243,aim[1]+dy))];
      mark.className='aim active';place();
    };
    button(nav,'重练本式',train,'quiet');button(nav,'回秘籍',manual,'quiet');close();
    note('掌心对准石块的中线，稍稍往下。');stage.focus({preventScroll:true});
  }
  function finish(){
    if(!record&&hits.length!==3)return;
    page('铁砂掌 · 练习记录','result-page');
    const seal=el('div',null,'seal'),copy=el('div',null,'guide');
    seal.append(el('b','铁砂掌'),el('span',record?'已记入':'已练成'));
    const when=record?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'numeric',day:'numeric'}).format(record.recordedAt):'';
    copy.append(el('strong',record?'首次练成 · '+when:'三块练习石全部击碎','ribbon'),
      el('h2',record?'秘籍已留下掌印':'要把成果记下来吗？'),
      el('p',record?'第一次练成的记录已在第 '+record.server+' 站保存。随时可以回转盘再练。':'只保存这次练习的记录。取消后还能回到秘籍从头再练。'),
      el('small','原攻略要求 IQ 与 EQ 合计达到 2,000。本机仅重温操作，不解锁额外能力。','history'));
    list.append(seal,copy);
    if(!record){
      button(nav,'确认记下',()=>send({action:'record',owner,server,ticket,turns,hits,confirmed:true}),'accept').focus();
      button(nav,'先不记',manual,'quiet');
    }else{
      button(nav,'再练铁砂掌',start,'accept').focus();
      button(nav,'回转盘选轻功',start,'light-skill');
      button(nav,'回转盘练三块石头',start,'brick-entry');
    }
    close();
    note(record?(source.replayed?'已核对原练习单，没有重复记入。':'铁砂掌的首次记录已保存。'):'不会增加或扣除木人桩的日课点数。');
  }
  $('rules').textContent='本机练习 · 八格转盘、目标方位和击石次数为复原设计。';
  if(record)finish();else start();
}

if(typeof window!=='undefined'&&window.BoxCounter)window.BoxCounter({
  path:'/api/iron-palm',draw,verify,changes:()=>false,watch:()=>null,
  receiptCheck:({action,requestId,owner})=>({body:{action,owner,requestId,check:true},
    note:'练习单尚未核实。核对只查原记录，不会代你重新提交。'})
});
