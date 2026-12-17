const directions=['正面','右前','右侧','右后','背面','左后','左侧','左前'];
const vehicles=['40030','40031','40032','40033'];
export function mount(root){
  const host=root.parent,doc=root.document,$=id=>doc.getElementById(id);
  const profile=()=>host.BoxAPI?.getProfile?.(),start=host!==root&&profile();
  const owner=start&&{account:start.account,server:start.server};
  const same=p=>p&&owner&&p.account===owner.account&&p.server===owner.server&&p.scene==='raceTrack';
  const current=()=>!closed&&same(profile())&&host.BoxScenes?.current==='raceTrack';
  const controller=new AbortController();
  let closed=false,busy=false,cars,driving,tab=0,face=1,confirm;
  const tabs=[];
  function close(){
    if(closed)return;
    closed=true;controller.abort();root.removeEventListener('keydown',key);
    for(const type of ['box:scenechanged','box:profile','box:logout'])host.removeEventListener(type,check);
  }
  function check(e){
    if(e.type==='box:logout'||!current()){close();return;}
    // A late profile notification for this same receipt must not erase the confirmation.
    if(cars&&$('cover').hidden&&!busy)update($('status').textContent);
  }
  function leave(destination){
    close();
    if(host!==root)host.postMessage(destination?{type:'box-world:journey-go',destination,rule:'paddock',carId:cars[tab].id}:
      {type:'box-world-close-game'},root.location.origin);
  }
  function dialog(title,text,label,fn,cancel=false){
    confirm=fn;$('title').textContent=title;$('message').textContent=text;
    $('cancel').hidden=!cancel;$('confirm').hidden=!label;$('confirm').textContent=label;
    $('cover').hidden=false;$('board').inert=true;
    if(label)$('confirm').focus();
  }
  function dismiss(){
    confirm=null;$('cover').hidden=true;$('board').inert=false;
    update();$('action').focus();
  }
  function draw(node,id,dir,size){
    const cfg=host.BoxInventory.describeHat(id,dir);
    if(!cfg||cfg.attachmentRole!=='vehicle'||!cfg.vehicleDirection)throw Error('车辆图册暂时不可用，请刷新游戏。');
    const f=cfg.frame,w=size,h=size*cfg.height/cfg.width;
    Object.assign(node.style,{display:'block',width:w+'px',height:h+'px',
      backgroundImage:'url("/legacy/'+cfg.src+'")',backgroundRepeat:'no-repeat',
      backgroundSize:f?f.sheetWidth*w/f.width+'px '+f.sheetHeight*h/f.height+'px':'contain',
      backgroundPosition:f?-f.x*w/f.width+'px '+-f.y*h/f.height+'px':'center',
      transform:cfg.mirror?'scaleX(-1)':'none'});
  }
  function update(message=''){
    if(!cars||!current())return;
    const car=cars[tab],p=profile(),has=car.owned||p.inventory.transports.some(row=>String(row[0])===car.id);
    $('wallet').textContent='我的盒币：'+p.coins;
    $('name').textContent=car.name;$('stats').textContent='车速 '+car.speed+'　·　'+(has?'已收入车库':'中级驾照');
    draw($('display'),car.id,face,213);
    $('face').textContent=directions[face]+'　'+(face+1)+' / 8';
    tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(tab===i)));
    const ok=driving.basic&&driving.licensed;
    $('license').textContent=ok?'中级驾照已到手！四辆车都可以选。买车后，点「去车库」再上车。':
      '商城小车用初级驾驶证就能开。这里的四辆车要通过中级路考才能买。';
    $('exam').textContent=!driving.basic?'去考初级':ok?'再练路考':'去考中级';
    $('price').textContent=has?'已经拥有':car.price+' 盒币';
    $('action').textContent=has?'去车库':ok?'购买这辆':'需中级驾照';
    $('action').disabled=!has&&!ok;
    $('status').textContent=message||(has?'到车库查看电量、上车或下车。':'每款限购一辆，不能转卖或赠送。看车和换方向不扣费。');
  }
  function turn(offset){
    if(!current()||busy||!$('cover').hidden)return;
    face=(face+offset+8)%8;update();
  }
  function key(e){
    if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing||e.repeat)return;
    if(e.key==='Escape'){
      if($('cover').hidden)leave();
      else if(!$('cancel').hidden)dismiss();
    }else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();turn(e.key==='ArrowRight'?1:-1);
    }
  }
  function display(data,body){
    const {cars:rows,profile:p,receipt:r,driving:d}=data;
    if(!same(p)||!Number.isSafeInteger(p.revision)||!Number.isSafeInteger(p.coins)||p.coins<0||
      !Array.isArray(p.inventory?.transports)||!d||typeof d.basic!=='boolean'||typeof d.licensed!=='boolean'||
      !Array.isArray(rows)||rows.length!==4||rows.some((row,i)=>row.id!==vehicles[i]||typeof row?.name!=='string'||
        !Number.isSafeInteger(row.price)||row.price<1||!Number.isSafeInteger(row.speed)||row.speed<1||
        row.owned!==p.inventory.transports.some(item=>String(item[0])===row.id))||
      body&&(r?.id!==body.id||!rows[tab].owned||r.changed!==!data.replayed||r.cost!==(data.replayed?0:body.price)))
      throw Error('未能核对车库记录。');
    if(p.revision>profile().revision)host.BoxAPI.adopt(p);
    if(!current())return;
    cars=rows;driving=d;
    if(!tabs.length){
      for(const [i,car] of cars.entries()){
        const b=doc.createElement('button'),icon=doc.createElement('span');
        draw(icon,car.id,1,57);
        b.append(icon,car.name);b.onclick=()=>{if(current()&&!busy&&$('cover').hidden){tab=i;face=1;update();}};
        tabs.push(b);$('cars').append(b);
      }
    }
    $('board').hidden=false;$('board').inert=false;$('cover').hidden=true;
    update(body?(r.changed?cars[tab].name+'已入库，花费 '+r.cost+' 盒币。':'车库已有这辆车，没有再次扣费。'):'');
  }
  async function sync(body){
    if(!current()||busy)return;
    busy=true;dialog(body?'正在核对车库…':'正在打开小车贴士…','','');
    try{
      const data=await root.BoxAPI.request('/api/driving/'+(body?'buy':'cars'),{
        method:body?'POST':'GET',body,adoptProfile:false,signal:controller.signal
      });
      if(current())display(data,body);
    }catch(e){
      if(!current())return;
      const known=body&&['ROAD_GARAGE_FULL','INSUFFICIENT_FUNDS'].includes(e.code);
      dialog(known?'没能买下这辆车':body?'请先核对车库':'暂时看不到小车',
        e.message||'连接中断。',known?'返回展台':'重新查看',known?dismiss:()=>sync());
    }finally{busy=false;}
  }
  $('exit').onclick=()=>leave();
  $('cancel').onclick=dismiss;$('confirm').onclick=()=>{if(!busy&&current())return confirm?.();};
  $('prev').onclick=()=>turn(-1);$('next').onclick=()=>turn(1);
  $('charge').onclick=()=>leave('chargeFriend');
  $('exam').onclick=()=>leave(driving.basic?'middleDriving':'drivingTest');
  $('action').onclick=()=>{
    if(!current()||busy||!$('cover').hidden)return;
    const {id,name,price,owned}=cars[tab],p=profile();
    if(owned||p.inventory.transports.some(row=>String(row[0])===id))return leave('garageBook');
    if(!driving.licensed||!driving.basic)return;
    if(p.coins<price)return dialog('还差 '+(price-p.coins)+' 盒币','先去赚点盒币，再来找我吧！','返回展台',dismiss);
    dialog('购买「'+name+'」？','需要 '+price+' 盒币，预计剩下 '+(p.coins-price)+' 盒币。\n购入后永久保留，不能转卖或赠送。','确认购买',
      ()=>sync({...owner,id,price}),true);
  };
  if(!current()){
    dialog('请从赛车场进入','在 BOX 乐园的赛车场，点舞台边的「小车贴士」。','');
    return;
  }
  for(const type of ['box:scenechanged','box:profile','box:logout'])host.addEventListener(type,check);
  root.addEventListener('keydown',key);root.addEventListener('pagehide',close,{once:true});
  return sync();
}
if(typeof window!=='undefined')mount(window);
