import {courses,drive} from './road-rules.mjs?v=video-167';

const arrows=['↑','→','↓','←'],names=['上','右','下','左'];
const warnings={order:'按数字顺序经过所有旗子，再进车位。',crash:'前面没路了，换个方向试试。',limit:'步数不够了，可退一步或重新练。',
  face:'车头和箭头方向不一致，请换个方向。',reverse:'这关要倒车停入 P 格。'};
const commands={ArrowUp:'F',ArrowDown:'B',ArrowLeft:'L',ArrowRight:'R',Backspace:'undo'};
export function mount(root){
  const host=root.parent,online=host!==root,doc=root.document,$=id=>doc.getElementById(id);
  const profile=()=>host.BoxAPI?.getProfile?.(),startProfile=online&&profile();
  const owner=startProfile&&{account:startProfile.account,scene:startProfile.scene,server:startProfile.server};
  const same=p=>owner&&owner.scene==='raceTrack'&&p?.account===owner.account&&p?.scene===owner.scene&&p.server===owner.server;
  const current=()=>!closed&&(!online||same(profile())&&host.BoxScenes?.current==='raceTrack');
  const pad=Array.from(doc.querySelectorAll('[data-key]')),buttons=[],controller=new AbortController();
  let closed=false,busy=false,ready=false,passed=0,stage=0,path='',track,flags=[],angle=0,proceed;
  function close(){
    if(closed)return;
    closed=true;controller.abort();
    for(const type of ['box:logout','box:scenechanged','box:profile'])host.removeEventListener(type,check);
    root.removeEventListener('keydown',onKey);
  }
  function check(event){if(event.type==='box:logout'||!current())close();}
  function exit(){close();if(online)host.postMessage({type:'box-world-close-game'},root.location.origin);}
  function info(message,bad=false){
    $('note').textContent=message;$('note').className=bad?'bad':'';
  }
  function toolbar(){
    const active=ready&&!busy&&$('result').hidden;
    buttons.forEach((b,i)=>{
      b.disabled=!ready||busy||i>passed;
      b.className=i<passed?'done':'';
      b.textContent=(i<passed?'✓ ':i+1+' · ')+courses[i].name;
      if(i===stage)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');
    });
    for(const btn of pad)btn.disabled=!active;
    $('undo').disabled=$('reset').disabled=!active||!path;
    $('progress').textContent='已过 '+passed+' / '+courses.length+' 关';
  }
  function result(title,detail,label,fn,showLicense=false){
    $('result').hidden=false;$('title').textContent=title;$('detail').textContent=detail;
    $('license').hidden=!showLicense;$('next').textContent=label;$('next').hidden=!label;
    proceed=fn;toolbar();
  }
  function render(car,snap=false){
    const el=$('car');
    el.hidden=false;el.className=snap?'snap':'';
    el.style.left=75*car.x+'px';el.style.top=75*car.y+'px';el.style.transform='rotate('+angle+'deg)';
    el.setAttribute('aria-label','第 '+(car.y+1)+' 行，第 '+(car.x+1)+' 列，车头朝'+names[car.face]);
    $('compass').textContent=arrows[car.face];
    $('steps').textContent='剩余 '+(track.limit-path.length)+' 步';
    flags.forEach((node,i)=>{
      node.className='tile flag'+(i+1===car.next?' active':i+1<car.next?' done':'');
      node.firstChild.textContent=i+1<car.next?'✓':i+1;
    });
    if(car.parked)info('停车到位！');
    else if(path.length===track.limit)info(warnings.limit,true);
    else if(car.next<=flags.length)info('下一面旗：'+car.next+' 号');
    else info((track.reverse?'倒车入库':'开进车位')+'，车头朝'+names[track.face]+' '+arrows[track.face]);
    toolbar();
  }
  function select(index){
    if(busy||!current()||!courses[index]||index>passed)return;
    stage=index;track=courses[stage];path='';angle=0;flags=[];
    $('cells').replaceChildren();$('result').hidden=true;proceed=null;
    $('tip').textContent=track.tip;
    for(const tile of track.rows.join('')){
      const node=doc.createElement('div');
      node.className='tile';
      if(tile==='#')node.className+=' block';
      else if(tile==='P'){node.className+=' park';node.textContent='P'+arrows[track.face];}
      else if(tile==='S'){node.className+=' start';node.textContent='起点';}
      else if(Number(tile)){node.append(doc.createElement('b'));flags[Number(tile)-1]=node;}
      $('cells').append(node);
    }
    render(drive(track,path),true);
  }
  function take(key){
    if(!current()||busy||!ready||!$('result').hidden)return;
    if(key==='reset')return select(stage);
    const undo=key==='undo',next=undo?path.slice(0,-1):path+key;
    const car=drive(track,next);
    if(car.error)return info(warnings[car.error]||'请重新练习。',true);
    const turn=undo?path.at(-1):key;
    angle+=(turn==='L'?-90:turn==='R'?90:0)*(undo?-1:1);
    path=next;render(car);
    if(car.parked)return submit();
  }
  function onKey(e){
    if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
    if(e.key==='Escape')return exit();
    if(commands[e.key]){e.preventDefault();if(!e.repeat)take(commands[e.key]);}
  }
  async function sync(body){
    busy=true;toolbar();
    try{
      const {profile:p,driving:d,receipt}=await root.BoxAPI.request('/api/driving'+(body?'/action':''),{
        method:body?'POST':'GET',body,adoptProfile:false,signal:controller.signal
      });
      if(!current())return;
      if(!same(p)||!Number.isSafeInteger(p.revision)||!d||!Number.isInteger(d.passed)||d.passed<0||
          d.passed>courses.length||typeof d.basic!=='boolean'||d.licensed!==(d.passed===courses.length)||
          body&&(receipt?.stage!==body.stage||d.passed<body.stage||typeof receipt.changed!=='boolean'))
        throw Error('未能核对路考记录，请重试。');
      if(profile().revision<p.revision)host.BoxAPI.adopt(p);
      if(!current())return;
      passed=d.passed;ready=d.basic;
      return d;
    }finally{busy=false;if(current())toolbar();}
  }
  async function submit(){
    const practice=stage<passed;
    if(online&&!practice){
      info('正在核对驾驶记录…');
      try{if(!await sync({stage:stage+1,path}))return;}
      catch(e){
        if(current()){
          info('成绩尚未确认',true);
          result('未能保存',e.message||'连接中断了。','重试保存',submit);
        }
        return;
      }
    }else if(!online)passed=Math.max(passed,stage+1);
    const last=stage===courses.length-1,awarded=online&&last&&!practice;
    info('本关用了 '+path.length+' 步');
    result(awarded?'拿到中级驾照啦！':track.name+' · 通过',
      awarded?'已放进公民背包的道具栏。\n可以再来练车，不会重复发证。':
      !online?'这是单机练习，不发证。':practice?'本关已通过，重练不重复发证。':'进度已保存，下次回来可以接着考。',
      last?'再练一次':'下一关',()=>select(last?0:stage+1),awarded);
  }
  async function start(){
    if(!current())return;
    if(!online){ready=true;select(0);return;}
    ready=false;result('正在读取路考记录…','','');
    try{
      const d=await sync();
      if(!current()||!d)return;
      select(Math.min(passed,courses.length-1));
      if(!ready){
        info('需要初级驾驶证');
        result('先来考初级驾驶证吧',
          '通过基础知识考试后，回到赛车场再点舞台上的「中级驾照」。',
          '去考初级',()=>{close();root.location.replace('index.html');});
      }else if(passed===courses.length)info('已领证，可任选一关练车。');
    }catch(e){
      if(current())result('未能读取进度',e.message||'连接中断了。','再试一次',start);
    }
  }
  courses.forEach((_,index)=>{
    const button=doc.createElement('button');button.onclick=()=>{if(ready)select(index);};
    buttons.push(button);$('levels').append(button);
  });
  pad.forEach(b=>b.onclick=()=>take(b.dataset.key));
  $('exit').hidden=!online;$('exit').onclick=exit;
  $('undo').onclick=()=>take('undo');$('reset').onclick=()=>take('reset');
  $('next').onclick=()=>{if(!busy&&current())return proceed?.();};
  for(const type of ['box:logout','box:scenechanged','box:profile'])host.addEventListener(type,check);
  root.addEventListener('pagehide',close,{once:true});root.addEventListener('keydown',onKey);
  if(!current()){result('请从赛车场进入','等到所在的场景连接后再来考试。','');return;}
  return start();
}

if(typeof window!=='undefined')mount(window);
