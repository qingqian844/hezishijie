(function(root){
  'use strict';
  const host=root.parent,$=id=>document.getElementById(id),life=new AbortController();
  const owner=host!==root&&host.BoxAPI?.getProfile?.(),scene=owner?.scene;
  const cafe=scene==='coffee2',cook=scene==='nongshe';
  const titles={coffee2:'快餐对对碰 · 食材篇',nongshe:'农舍 · 食品加工机',inn:'潜水客栈 · 送餐台'};
  const same=p=>owner&&p&&p.scene===scene&&p.server===owner.server&&p.account===owner.account;
  const here=()=>!closed&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===scene;
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  const validBoard=a=>Array.isArray(a)&&a.length===64&&a.every(c=>natural(c)&&c<5);
  const el=(tag,value,cls)=>{const node=document.createElement(tag);if(value!=null)node.textContent=value;if(cls)node.className=cls;return node;};
  const pause=ms=>new Promise(done=>setTimeout(done,ms));
  let model,selected=-1,drag=null,hints=[],locked=false,closed=false,pending,clock=0,timer,confirm=null;
  const slots=[],pics=[],art=n=>'../supperzzle/img/uni/'+n+'.png';
  const seconds=()=>model?.round?Math.max(0,Math.ceil((model.round.ends-clock-Date.now())/1000)):0;
  const say=(message,bad=false)=>{$('status').textContent=message;$('status').classList.toggle('bad',bad);};
  const busy=()=>!here()||!model||locked||!!pending;
  function check(m){
    const r=m?.round;
    return same(m)&&natural(m.time)&&natural(m.revision)&&natural(m.cap)&&natural(m.sold)&&
      m.ingredients?.length===8&&m.ingredients.every(f=>typeof f.name==='string'&&natural(f.n))&&
      m.recipes?.length===3&&m.recipes.every(v=>typeof v.name==='string'&&natural(v.price)&&natural(v.n)&&
        typeof v.id==='string'&&v.needs?.length===8&&v.needs.every(natural))&&
      (r===null||cafe&&typeof r.id==='string'&&natural(r.ends)&&validBoard(r.cells)&&
        r.gains?.length===5&&r.gains.every(natural));
  }
  function tick(){
    if(!here()||!model||!cafe)return;
    const r=model.round,left=seconds();
    $('timer').textContent=r?(left?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'时间到'):'3:00';
    $('hint').disabled=busy()||!left;
    $('pack').disabled=busy()||(!r?.gains.some(Boolean)&&!!left);
    if(!left&&r)$('pack').textContent=r.gains.some(Boolean)?'收好本局食材':'结束空局';
  }
  function mark(){
    slots.forEach((b,i)=>{
      b.classList.toggle('chosen',i===selected);
      b.setAttribute('aria-pressed',String(i===selected));
      b.classList.toggle('guide',hints.includes(i));
    });
  }
  function cells(a,hit=[]){
    a.forEach((c,i)=>{
      const p=pics[i],button=slots[i];
      if(p.food!==c){
        p.food=c;p.src=art(c);
        button.setAttribute('aria-label',(Math.floor(i/8)+1)+'行'+(i%8+1)+'列 '+model.ingredients[c].name);
      }
      button.classList.toggle('hit',hit.includes(i));
    });
    mark();
  }
  const neighbor=(a,b)=>Math.abs(a-b)===8||Math.abs(a-b)===1&&Math.floor(a/8)===Math.floor(b/8);
  function take(i){
    if(busy()||!seconds())return;
    hints=[];
    if(selected<0||!neighbor(selected,i)){
      selected=selected===i?-1:i;mark();
    }else{
      const a=selected;selected=-1;mark();
      act('swap',{roundId:model.round.id,a,b:i});
    }
  }
  function setup(){
    for(let i=0;i<64;i++){
      const b=el('button'),p=el('img');
      p.alt='';p.draggable=false;
      b.append(p);slots.push(b);pics.push(p);$('board').append(b);
      b.onclick=()=>take(i);
      b.onpointerdown=e=>{
        if(busy()||!seconds()||e.button!==0)return;
        drag={i,id:e.pointerId};b.setPointerCapture?.(e.pointerId);
      };
      b.onpointercancel=()=>{drag=null;};
      b.onpointerup=e=>{
        if(!drag||e.pointerId!==drag.id)return;
        drag=null;
        const j=slots.indexOf(document.elementFromPoint(e.clientX,e.clientY));
        if(j>=0&&neighbor(i,j)){selected=i;take(j);}
      };
      b.onkeydown=e=>{
        const j=i+({ArrowRight:1,ArrowLeft:-1,ArrowUp:-8,ArrowDown:8}[e.key]||0);
        if(j>=0&&j<64&&neighbor(i,j)){e.preventDefault();slots[j].focus();}
      };
    }
  }
  function hint(){
    if(busy()||!seconds())return;
    const a=model.round.cells.slice();
    function triple(i){
      for(const d of [1,8]){
        const row=j=>j>=0&&j<64&&(d===8||Math.floor(j/8)===Math.floor(i/8));
        let n=1;
        for(const step of [-d,d])for(let j=i+step;row(j)&&a[j]===a[i];j+=step)n++;
        if(n>=3)return true;
      }
      return false;
    }
    for(let i=0;i<64;i++)for(const j of [i+1,i+8]){
      if(j>=64||!neighbor(i,j))continue;
      [a[i],a[j]]=[a[j],a[i]];
      if(triple(i)||triple(j)){
        selected=-1;hints=[i,j];mark();
        say('试着交换 '+(Math.floor(i/8)+1)+' 行 '+(i%8+1)+' 列 和 '+(Math.floor(j/8)+1)+' 行 '+(j%8+1)+' 列的食物。');return;
      }
      [a[i],a[j]]=[a[j],a[i]];
    }
  }
  function menu(){
    $('menuTitle').textContent=cook?'选一份套餐加工':'客栈今日订单';
    $('orders').textContent=cook?'成品存入食材柜':'已送 '+model.sold+' / '+model.cap+' 份';
    $('dishes').replaceChildren();
    for(const r of model.recipes){
      const dish=el('div',null,'dish'),price=el('div',null,'price'),row=el('div',null,'order');
      price.append(el('b',r.name),el('small','已有 '+r.n+' 份 · 客栈 '+r.price+' 盒币'));
      const list=el('p');
      const short=r.needs.some((n,i)=>n>model.ingredients[i].n);
      r.needs.forEach((n,i)=>{
        if(n)list.append(el('span',model.ingredients[i].name+'×'+n+' ',cook&&n>model.ingredients[i].n?'lack':''));
      });
      const disabled=cook?short:!r.n||model.sold>=model.cap;
      const label=confirm===r.id?'确认'+(cook?'加工':'送餐'):cook?(short?'缺食材':'加工一份'):!r.n?'待加工':disabled?'已送完':'送出一份';
      const btn=el('button',label);
      btn.setAttribute('aria-label',r.name+' '+label);btn.disabled=busy()||disabled;
      btn.onclick=()=>{
        if(busy()||disabled)return;
        if(confirm===r.id){confirm=null;act(cook?'cook':'sell',{id:r.id});return;}
        confirm=r.id;menu();say(cook?'加工将消耗这份配方中的食材，确认做一份'+r.name+'吗？':'交出一份'+r.name+'，客栈付给你 '+r.price+' 盒币。确认送餐吗？');
      };
      row.append(list,btn);dish.append(price,row);$('dishes').append(dish);
    }
  }
  function draw(){
    $('refresh').disabled=locked;$('retry').hidden=locked||!pending;
    if(!model){$('play').hidden=$('menu').hidden=true;$('stock').replaceChildren();$('guide').replaceChildren();return;}
    const round=model.round;
    $('stock').replaceChildren();
    model.ingredients.forEach((f,i)=>{
      const item=el('div',null,'item'),pic=i<5?el('img'):el('span',['✿','❀','☘'][i-5],'herb');
      if(i<5){pic.src=art(i);pic.alt='';}
      const n=round&&i<5?round.gains[i]:f.n;
      item.append(pic,el('span',f.name),el('b',(round&&i<5?'+':'')+n));$('stock').append(item);
    });
    $('play').hidden=!cafe;$('menu').hidden=cafe;
    $('guide').replaceChildren(el('b',cafe?(round?'本局新增 · 收好后入柜':'食材路线'):'本地配方 · 食材来源'),
      el('p',cafe&&round?'交换相邻食物，横竖三个一起收走。连锁消除也算！':'咖啡馆二楼碰食物，去好友小家除草。到农舍加工，再把套餐送到马里亚纳的潜水客栈。'));
    if(!cafe){menu();return;}
    $('board').hidden=!round;$('covered').hidden=!!round;
    $('pack').hidden=!round;$('begin').disabled=busy()||!!model.otherServer;
    if(round){
      cells(round.cells);$('pack').textContent='收好食材 · '+round.gains.reduce((a,b)=>a+b,0)+' 份';
    }
    tick();
  }
  async function animate(r){
    const frames=r.frames;
    if(!Array.isArray(frames)||frames.some(f=>!validBoard(f.cells)||!Array.isArray(f.hit)))throw Error('棋盘回执不完整');
    for(const f of frames.slice(0,5)){
      if(!here())return;
      cells(f.cells);await pause(80);
      if(!here())return;
      cells(f.cells,f.hit);await pause(155);
    }
  }
  function notice(r){
    if(!r)return model.otherServer?'还有一局在 '+model.otherServer+' 服，请回原服收好食材。':
      cafe?'选相邻的两格交换，也可以直接划动。':cook?'红字表示原料不够，缺少的原料要先去收集哦。':'每日零点（北京时间）更新订单。每份套餐只交一次。';
    if(r.action==='start')return '计时开始，横竖都可以！';
    if(r.action==='swap')return (r.frames.length>1?r.frames.length+' 连消！':'收获：')+
      r.gains.map((n,i)=>n?model.ingredients[i].name+' +'+n:'').filter(Boolean).join('，')+(r.shuffled?' · 已重排棋盘':'');
    if(r.action==='pack')return '已收好 '+r.score+' 份食材。'+(r.advanced?'任务进度已更新！':'')+'去妞妞小庄的农舍加工吧。';
    if(r.action==='cook')return r.name+' 做好啦！去马里亚纳的潜水客栈送餐吧。';
    return '已送出 '+r.name+'，收到 '+r.coins+' 盒币。';
  }
  async function load(body){
    if(locked||!here())return;
    locked=true;drag=null;selected=-1;hints=[];confirm=null;
    pending=body;draw();
    try{
      const reply=await root.BoxAPI.request('/api/kitchen'+(body?'/action':''),{
        method:body?'POST':'GET',body,signal:life.signal,adoptProfile:false
      });
      if(!here())return;
      const m=reply.kitchen,r=reply.receipt;
      if(!check(m)||body&&(m.revision!==body.expectedRevision+1||r?.action!==body.action||
         r.requestId!==body.requestId||body.id&&r.id!==body.id||body.action==='sell'&&!reply.profile)||
         reply.profile&&!same(reply.profile))throw Error('食材柜回执不匹配');
      clock=m.time-Date.now();
      if(r?.action==='swap'&&!reply.replayed)await animate(r);
      if(!here())return;
      model=m;pending=null;
      if(reply.profile)host.BoxAPI.adopt(reply.profile);
      if(here())say((reply.replayed?'已查到回执：':'')+notice(r));
    }catch(e){
      if(!here())return;
      if(!body||e.status&&e.status<500){
        pending=null;
        if(!['KITCHEN_MISS','KITCHEN_FAST','KITCHEN_END'].includes(e.code))model=null;
        say((e.message||'读取失败')+(model?'':' 请刷新。'),true);
        if(e.code==='KITCHEN_MISS')for(const i of [body.a,body.b]){
          const b=slots[i];b.classList.toggle('miss',true);setTimeout(()=>b.classList.toggle('miss',false),280);
        }
      }else say('没收到回执，可重查同一笔或刷新食材柜。',true);
    }finally{locked=false;if(here())draw();}
  }
  function act(action,fields={}){
    if(busy())return;
    load({action,...fields,requestId:crypto.randomUUID(),expectedRevision:model.revision,server:owner.server,scene});
  }
  function leave(){
    closed=true;life.abort();clearInterval(timer);
    for(const e of ['box:logout','box:scenechanged','box:profile'])host.removeEventListener(e,checkScope);
  }
  function checkScope(e){if(e.type!=='box:profile'||!here())leave();}
  if(!Object.hasOwn(titles,scene)||!here()){say('请从咖啡馆二楼、农舍或潜水客栈进入。',true);return;}
  $('title').textContent=titles[scene];$(scene).classList.toggle('here',true);
  if(cafe){setup();timer=setInterval(tick,250);$('hint').onclick=hint;}
  $('refresh').onclick=()=>load();
  $('begin').onclick=()=>act('start');
  $('retry').onclick=()=>{if(pending)load(pending);};
  $('pack').onclick=()=>{if(!busy()&&model.round)act('pack',{roundId:model.round.id});};
  for(const e of ['box:logout','box:scenechanged','box:profile'])host.addEventListener(e,checkScope);
  root.addEventListener('pagehide',leave,{once:true});
  root.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||!here()||locked)return;
    if(confirm){confirm=null;menu();say('已取消。');}else if(selected>=0){selected=-1;mark();}
    else host.postMessage({type:'box-world-close-game'},location.origin);
  });
  load();
})(window);
