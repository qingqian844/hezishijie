// 7k7k 166640 describes the route and 50 crackers. Bundle size, alternating
// spots and dialogue are local. Never alter an inventory or play a reward here.
(function(root){
  'use strict';
  const host=root.parent,api=host.BoxAPI,current=()=>api?.getProfile?.();
  const {account,scene,server,dreamMonster:atOpen}=current()||{},target={account,scene,server};
  const places=['2','5','7','6','4'];
  const names={'2':'BOX 乐园','5':'妞妞小庄','7':'干巴巴湿地','6':'吐哈拉沙漠','4':'巴拉布城东',
    book:'盒子书屋',volcano:'火焰山','10':'梦乡'};
  const actions=['enroll','report','ask','pickup','return','scare'];
  const locations=[null,'book','volcano',null,'volcano','10'];
  const labels=['接取第二章','读完报道','询问七大大','拾取鞭炮','和七大大会合','放鞭炮'];
  const hash=location.hash,pickup=hash==='#pickup',openedCount=atOpen?.step===3?atOpen.count:null;
  const privateRooms=new Set(['home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1','garden1',
    'mushroom1','story1act1','spriteTrial','trialFire','trialWater','trialWood','trialThunder','trialCave','tang','hmos']);
  const confined=s=>s==='dada'||s==='divingroom';
  const publicRoom=s=>typeof s==='string'&&!!s&&!privateRooms.has(s)&&!confined(s);
  const owner=p=>p?.visitOwner||(privateRooms.has(scene)?account:'');
  const yard=owner(current()),team=current()?.visitTeamId??null;
  const isPublic=publicRoom(scene)&&!yard&&team===null;
  const space=id=>['space','10007'].includes(String(id));
  const hasHelmet=p=>p?.inventory?.caps?.some(row=>Array.isArray(row)&&space(row[0]))===true;
  const wearing=p=>hasHelmet(p)&&space(p.outfit?.hat);
  const get=id=>document.getElementById(id),list=get('list'),nav=get('nav'),hint=get('hint');
  const key='dream-monster:pending:'+account,events=['box:profile','box:logout','box:scenechanged'];
  const nat=n=>Number.isSafeInteger(n)&&n>=0,station=n=>nat(n)&&n>=1&&n<=120;
  const ticket=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
  const date=ms=>new Date(ms+28800000).toISOString().slice(0,16).replace('T',' ');
  const same=p=>p?.account===account&&p.scene===scene&&p.server===server;
  const actor=p=>same(p)&&owner(p)===yard&&(p.visitTeamId??null)===team;
  const progress=(p,s)=>(p?.dreamMonster?.step??0)===s.step&&(p?.dreamMonster?.count??0)===s.count;
  let closed=false,loading=null,view=null,epoch,pending=null,mode='story',picked=false;
  function present(){
    return !closed&&root.frameElement?.isConnected&&host.BoxAPI===api&&location.hash===hash&&
      typeof account==='string'&&/^[1-9]\d{6}$/.test(account)&&station(server)&&actor(current())&&host.BoxScenes?.current===scene;
  }
  function ready(){
    const net=host.BoxOnline,r=net?.room;
    return present()&&net?.ready&&r?.scene===scene&&r.server===server&&(r.owner||'')===yard&&(r.teamId??null)===team;
  }
  const stepAt=n=>n<=3?n:n<=12?3:n-9;
  const countAt=n=>Math.min(50,Math.max(0,n-3)*5);
  const spotAt=n=>stepAt(n)===3?(n-3)%2:null;
  const validScene=(step,s)=>step===0?publicRoom(s):step===3?places.includes(s):s===locations[step];
  const numberOf=b=>b.step<3?b.step:b.step===3?3+b.count/5:b.step+9;
  const sameLine=(a,b)=>['action','scene','server','at','step','count','spot'].every(k=>a[k]===b[k]);
  function validOrder(o){
    const b=o?.body;
    if(!nat(b?.step)||b.step>=6||!nat(b.count)||Object.keys(b).length!==7)return false;
    const i=numberOf(b);
    return b.action===actions[b.step]&&stepAt(i)===b.step&&nat(i)&&b.count===countAt(i)&&b.spot===spotAt(i)&&
      b.confirmed===true&&ticket(b.ticket)&&typeof b.requestId==='string'&&/^[-A-Za-z0-9_]{12,80}$/.test(b.requestId)&&
      station(o.server)&&validScene(b.step,o.scene);
  }
  function verified(data,b){
    const p=data?.profile,s=data?.story,r=data?.receipt;
    if(!actor(p)||!nat(p.revision)||!Array.isArray(p.inventory?.items)||!Array.isArray(p.inventory?.caps)||
       !same(s)||!Array.isArray(s.history)||s.history.length>15||!ticket(s.ticket)||s.helmet!==wearing(p))return false;
    const n=s.history.length;
    if(s.step!==stepAt(n)||s.count!==countAt(n)||s.spot!==spotAt(n)||s.done!==(n===15)||
       !(p.dreamMonster===undefined&&n===0||p.dreamMonster?.step===s.step&&p.dreamMonster?.count===s.count))return false;
    for(let i=0;i<n;i++){
      const h=s.history[i],step=stepAt(i);
      if(h?.action!==actions[step]||!validScene(step,h.scene)||!station(h.server)||!nat(h.at)||h.at>=8640000000000000-28800000||
          h.step!==stepAt(i+1)||h.count!==countAt(i+1)||h.spot!==spotAt(i))return false;
    }
    if(view&&(n<view.history.length||view.history.some((h,i)=>!sameLine(h,s.history[i]))))return false;
    if(!b)return r===undefined&&data.replayed===undefined;
    const i=numberOf(b);
    return !!s.history[i]&&validOrder(pending)&&!!r&&sameLine(r,s.history[i])&&r.requestId===b.requestId&&r.ticket===b.ticket&&
      r.ticket!==s.ticket&&r.server===pending.server&&r.scene===pending.scene&&typeof data.replayed==='boolean'&&
      (data.replayed||!b.check&&n===i+1&&r.server===server&&r.scene===scene&&isPublic&&(b.action!=='scare'||s.helmet));
  }
  function remember(o){
    pending=o;
    try{
      if(o)root.sessionStorage.setItem(key,JSON.stringify(o));
      else root.sessionStorage.removeItem(key);
    }catch{}
  }
  function el(tag,label,cls){
    const n=document.createElement(tag);
    if(label!=null)n.textContent=label;
    if(cls)n.className=cls;
    return n;
  }
  function disable(){
    for(const layer of [list,nav])for(const b of layer.querySelectorAll('button'))if(b.id!=='leave')b.disabled=true;
  }
  let lastTap;
  function action(id,label,fn,cls,container=nav){
    const b=el('button',label,cls);b.id=id;b.type='button';
    b.addEventListener('click',event=>{
      if(closed||loading&&id!=='leave'||b.disabled||!b.isConnected)return;
      if(!present())return leave();
      // 快速回单可能在原位换上下一步的确认键。键盘激活不受影响。
      if(fn===send&&(event.detail>0||event.pointerType)){
        const {clientX:x,clientY:y,timeStamp:t}=event;
        if(lastTap&&t-lastTap.t<400&&Math.hypot(x-lastTap.x,y-lastTap.y)<16)return;
        lastTap={x,y,t};
      }
      fn();
    });
    container.append(b);
  }
  function trip(id,label,cls='accept',container=nav){
    action('to-'+id,label,()=>{
      if(!ready()||epoch!==host.BoxOnline.sceneEpoch)return blocked('站台已变化，请重读手记。');
      disable();
      host.postMessage({type:'box-world:journey-go',rule:'dream-monster',destination:id,target:{...target}},location.origin);
    },cls,container);
  }
  const canPick=s=>pickup&&!picked&&s.step===3&&s.count===openedCount;
  function here(s){
    if(!isPublic||s.done||!validScene(s.step,scene))return false;
    if(pickup)return canPick(s);
    return s.step!==3&&(s.step!==5||s.helmet);
  }
  function path(s){
    const index=[0,1,2,3,3,4,5][s.step],ol=el('ol',null,'steps');
    for(const [i,label] of ['接取任务','书屋看报道','问七大大',s.step===4?'回火焰山':'集齐鞭炮','梦乡赶怪兽'].entries()){
      const li=el('li',(i<index?'✓ ':i+1+'　')+label,i<index?'past':i===index?'now':'');
      if(i===index)li.setAttribute('aria-current','step');
      ol.append(li);
    }
    return ol;
  }
  function picture(s,celebrate){
    const at=['book','book','volcano',places.includes(scene)?scene:'2','volcano','10','10'][s.step];
    const fig=el('figure'),bird='../../world-atlas/assets/characters/jiujiu.png',merchant='../../map/npc/qiDada.png';
    const crackers='../yinwei/assets/kunta-equipment-v1/festival-cracker.svg';
    function img(src,cls){
      const n=el('img',null,cls);n.alt='';n.src=src;n.draggable=false;fig.append(n);
    }
    img('/map/'+at+'.jpg','map');
    let caption=names[at];
    if(s.step===3){
      caption=places.includes(scene)?caption+' · 位置 '+(s.spot?'B':'A'):'五地任选 · 鞭炮示意';
      img(crackers,'gather');
    }else if(s.step<2){
      caption+=' · 啾啾';img(bird,'portrait');
    }else if(s.step===5&&!s.helmet){
      caption+=' · 入场准备';img('../mall/assets/wear/space.png','portrait');
    }else{
      caption+=' · 七大大';img(merchant,s.step>3?'together':'portrait');
      if(s.done)fig.append(el('span','✦','burst'+(celebrate?' celebrate':'')));
      else if(s.step>3)img(crackers,'carry');
    }
    const meter=el('div',null,'meter'),bar=el('span');
    bar.setAttribute('aria-hidden','true');
    for(let i=0;i<10;i++)bar.append(el('i',null,i<s.count/5?'full':''));
    meter.append(el('b',s.done?'已使用 50 个任务鞭炮':'任务鞭炮　'+s.count+' / 50 个'),bar);
    fig.append(el('figcaption',caption),meter);return fig;
  }
  function history(s){
    const records=el('ol',null,'records');
    for(const [i,r] of s.history.entries()){
      const item=el('li'),title=r.action==='pickup'?names[r.scene]+' · '+(r.spot?'B':'A')+' · +5 个':labels[stepAt(i)];
      item.append(el('b',String(i+1).padStart(2,'0')+'　'+title),el('small',date(r.at)+' · 第 '+r.server+' 站'));
      records.append(item);
    }
    list.append(records);
    hint.textContent='记录按北京时间显示。回看不会重新拾取或使用鞭炮。';
    action('back','返回手记',()=>{mode='story';draw();},'accept');
  }
  function draw(message,celebrate=false){
    const s=view,at=here(s),review=mode==='review',confirm=mode==='confirm';
    const status=['等待接取','去盒子书屋','找七大大',s.count+' / 50 个','集齐 50 个','结伴去梦乡','第二章完成'];
    get('counts').textContent=review?'沿途记录':status[s.step];
    list.replaceChildren(path(s));list.focus({preventScroll:true});nav.replaceChildren();
    hint.textContent='';hint.className='';
    let closeLabel='返回场景';
    if(review)history(s);
    else{
      const sheet=el('article',null,'sheet'),words=el('div',null,'words');
      sheet.append(picture(s,celebrate),words);list.append(sheet);
      const story=(title,text,note)=>{
        words.append(el('h2',title),el('p',text));
        if(note)words.append(el('p',note,'note'));
      };
      const submit=label=>action('confirm-'+actions[s.step],label,send,'accept');
      const finding=()=>{
        const row=el('div',null,'places');words.append(row);
        for(const id of places){
          if(id===scene)action('to-'+id,'回'+names[id],leave,'here',row);
          else trip(id,names[id],'',row);
        }
      };
      if(s.done){
        story('怪兽跑掉了！','你和七大大一起放响了 50 个鞭炮。梦乡安静了下来。','它真是年兽吗？从恐龙岛失踪的小家伙又去了哪儿？这一章没有揭晓。');
        hint.textContent='第二章已完成。任务鞭炮已用完，头盔和背包物品保留。';
      }else if(confined(scene)){
        story('上岸后再出发',scene==='dada'?'请先下船，再从任务书打开本章。':'请先点潜水客栈的舱门退房，再从任务书打开本章。');
      }else if(s.step===0){
        story('小家伙去哪儿了？','恐龙岛的神秘蛋孵出了一个小家伙，可它却不见了。啾啾带来一条消息，梦乡出现了怪兽！','先接取第二章，跟着啾啾去盒子书屋看看报道。');
        if(at)submit('接取第二章');
        else hint.textContent='请回到公共场景，从任务书接取这一章。';
      }else if(s.step===1){
        if(at){
          story('盒子书屋 · 梦乡惊现怪兽','啾啾翻开报道。梦乡里出现了怪兽，最先报信的是七大大。','读完报道，去吐哈拉沙漠的火焰山问七大大。');
          submit('读完报道');
        }else{
          story('啾啾的报道','去巴拉布城东的盒子书屋，找啾啾看报道。','在啾啾的对话里选「梦乡惊现怪兽」。');
          trip('book','去找啾啾');
        }
      }else if(s.step===2||s.step===4){
        const full=s.step===4;
        if(at){
          if(full){
            story('鞭炮都找齐了','七大大数了数，十束正好 50 个。和他一起去梦乡看看吧！','这一步只会合。到梦乡后，由你确认何时使用。');
            submit('和七大大会合');
          }else{
            story('七大大的猜想','“会不会是年兽呢？咱们找来 50 个鞭炮，试试看能不能把它吓跑。”','记下请求后，就能在地图上找到鞭炮。');
            submit('记下七大大的请求');
          }
        }else{
          story(full?'50 个都齐了！':'谁看见了怪兽？',full?'回吐哈拉沙漠的火焰山，告诉七大大鞭炮已经找齐。':'去吐哈拉沙漠的火焰山，找报信的七大大问个明白。','点七大大，选「梦乡惊现怪兽」。');
          trip('volcano','去找七大大');
        }
      }else if(s.step===3){
        if(at){
          story('要拾起这一束吗？','在'+names[scene]+'找到一束任务鞭炮。拾取后增加 5 个，一共 '+(s.count+5)+' 个。',
            s.count===45?'这是最后一束。拾完就回火焰山找七大大。':'拾完回到原地，下一束会在另一个位置出现。');
          submit('拾取这一束 · 5 个');
          closeLabel='先不拾取';
        }else{
          story(picked?'这一束收好了！':'还差 '+(50-s.count)+' 个鞭炮',
            '到下面任意一地，点场景里的鞭炮。每束 5 个，拾取后换个位置出现，可以一直留在同一处。');
          finding();
          hint.textContent=pickup&&!picked?'请回到场景，重新点当前的鞭炮。':'选一处就行，不用跑遍五地。';
          if(places.includes(scene))closeLabel='回原地找鞭炮';
        }
      }else if(!s.helmet){
        const have=hasHelmet(current());
        story('先戴好太空头盔',have?'背包里已经有太空头盔了。戴上它，再和七大大去梦乡。':'去巴拉布城西的盒子商城，在左侧圆展台领取免费的太空头盔。',have?'戴好后从任务书回到这里。':'领取后记得在背包里戴上，再从任务书回到这里。');
        trip('helmet',have?'去背包戴头盔':'去城西领头盔');
      }else if(!at){
        story('一起去梦乡','头盔戴好了，七大大也准备好了。现在就去梦乡找怪兽吧！','到场后再确认使用 50 个任务鞭炮。');
        trip('10','去梦乡');
      }else if(confirm){
        story('确认放响 50 个鞭炮？','你和七大大已经到了梦乡。这一步将用完手记里收集的 50 个任务鞭炮。','不扣背包物品，保留太空头盔。放响后完成第二章。');
        // Keep the final button away from the previous “prepare” tap.
        action('cancel','暂不使用',()=>{mode='story';draw();});
        submit('确认使用 50 个');
      }else{
        story('梦乡里有动静','你带着 50 个鞭炮，和七大大来到了梦乡。准备好一起吓跑怪兽了吗？','点「准备放鞭炮」后还能取消。');
        action('prepare','准备放鞭炮',()=>{mode='confirm';draw();},'accept');
      }
      if(!confirm&&s.step)action('record','沿途记录',()=>{mode='review';draw();});
      if(!confirm)action('refresh','刷新',()=>load(),'quiet');
    }
    if(message)hint.textContent=message;
    if(!confirm)trip('missions','任务书','quiet');
    action('leave',closeLabel,leave,closeLabel==='回原地找鞭炮'?'accept':'quiet');
  }
  function blocked(message,missing=false){
    view=null;mode='story';
    const label=pending?'核对收据':'重新读取';
    get('counts').textContent=label;
    const box=el('article',label,'check');
    box.append(el('p',message));
    if(pending){
      const b=pending.body,amount=b.step===3?' · 第 '+(b.count/5+1)+' 束':'';
      box.append(el('p','第 '+pending.server+' 站 · '+labels[b.step]+amount+' · 单号末八位 '+b.requestId.slice(-8)));
    }
    list.replaceChildren(box);nav.replaceChildren();
    hint.className='error';hint.textContent=pending?'只核对原单，不会补交。':'重读手记后再确认。';
    if(pending)action('check',missing?'再次核对':'核对收据',()=>load({...pending.body,check:true}),'accept');
    if(!pending||missing)action('reload',missing?'查看当前进度':'刷新',()=>{remember(null);load();},'quiet');
    action('leave','返回场景',leave,'quiet');
  }
  function send(){
    if(!view||loading||pending||!here(view)||view.step===5&&mode!=='confirm')return;
    if(!ready()||epoch!==host.BoxOnline.sceneEpoch||!progress(current(),view)||view.step===5&&!wearing(current()))
      return blocked('站台、任务或装备已经变化，请重新核对。');
    const requestId=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    const {step,count,spot,ticket}=view;
    const body={action:actions[step],step,count,spot,ticket,requestId,confirmed:true};
    remember({body,scene,server});load(body);
  }
  async function load(body){
    if(loading||!present())return;
    if(!ready())return blocked('站台还没连好。请等房间同步后再试。');
    const op=loading=new AbortController(),stamp=host.BoxOnline.sceneEpoch;
    hint.className='';hint.textContent=body?.check?'正在核对原单……':body?'正在确认……':'正在重读手记……';
    disable();
    let packet,code;
    try{
      packet=await api.request('/api/dream-monster'+(body?'/action':''),{
        method:body?'POST':'GET',body,adoptProfile:false,signal:op.signal
      });
    }catch(error){code=error?.code;}
    if(loading!==op)return;
    loading=null;
    if(!present())return leave();
    if(!ready()||stamp!==host.BoxOnline.sceneEpoch)return blocked('连接已变化，请核对进度。');
    if(!verified(packet,body)){
      const messages={
        FIELDS:'手记内容不完整。',ROOM:'请等当前场景连接好后再试。',PLACE:'请先回到相应地点。',
        HELMET:'请戴好太空头盔，再去梦乡。',ORDER:'这一步的进度已变化。',STALE:'站台、登录或拾取位置已变化。',
        RECORD:'手记和记录不符。',CONFLICT:'请核对原单和当前进度。',
        MISSING:'暂未查到这张收据。可以稍后再查，或查看最新进度。',PAUSE:'正在更新，请稍后再试。'
      };
      const prefix='DREAM_MONSTER_',kind=typeof code==='string'&&code.startsWith(prefix)?code.slice(prefix.length):'';
      const known=Object.hasOwn(messages,kind);
      if(body&&!body.check&&known&&kind!=='CONFLICT')remember(null);
      return blocked(known?messages[kind]:'没有收到相符的手记，请稍后重读。',kind==='MISSING'||kind==='CONFLICT');
    }
    const p=packet.profile;
    if(p.revision<current().revision)return blocked('资料已有更新，请重读手记。');
    if(!body&&pending)return blocked('上次确认后还没看到结果，请先查这张收据。');
    if(body)remember(null);
    const r=packet.receipt;
    if(r?.action==='pickup')picked=true;
    epoch=stamp;view=packet.story;mode='story';
    if(body||p.revision>current().revision&&(!progress(current(),view)||wearing(current())!==view.helmet||
        hasHelmet(p)!==hasHelmet(current())))api.adopt(p);
    if(!present())return;
    const caption=r?.action==='pickup'?'拾取 5 个 · 累计 '+r.count+' 个':labels[body?.step];
    draw(r?(packet.replayed?'原收据已核对 · ':'已记下 · ')+caption+' · 第 '+r.server+' 站 · '+date(r.at)+'（北京时间）':'',
      r?.action==='scare'&&!packet.replayed);
  }
  function close(){
    if(closed)return;
    closed=true;loading?.abort();loading=view=pending=null;
    for(const name of events)host.removeEventListener(name,change);
    for(const id of ['list','nav','hint','counts'])get(id).replaceChildren();
  }
  function leave(){
    if(!closed&&root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},location.origin);
    close();
  }
  function change(e){
    if(e.type==='box:logout'||!present())return leave();
    if(!loading&&!pending&&view&&(!progress(current(),view)||view.helmet!==wearing(current())))load();
  }
  root.BoxDreamMonster=Object.freeze({close});
  root.addEventListener('pagehide',close,{once:true});
  root.addEventListener('hashchange',leave);
  root.addEventListener('keydown',e=>{
    if(closed)return;
    if(e.key==='Escape'){
      e.preventDefault();
      if(mode!=='story'&&!loading){mode='story';draw();}else leave();
    }
    if(e.repeat&&[' ','Enter'].includes(e.key))e.preventDefault();
  });
  if(hash&&!pickup||pickup&&!places.includes(scene)||!present()){
    hint.textContent='请从任务书、人物对话或场景里的鞭炮打开手记。';
    if(root.frameElement)action('leave','返回场景',leave);
    return;
  }
  for(const event of events)host.addEventListener(event,change);
  try{
    const order=JSON.parse(root.sessionStorage.getItem(key));
    if(validOrder(order))pending=order;
  }catch{}
  action('leave','返回场景',leave,'quiet');
  load();
})(window);
