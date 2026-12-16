/* 赛车场好友互助 / 火焰山电霸。道具和行驶时间只取已连接账号的服务器记录。 */
(function(root){
  'use strict';
  const $=id=>document.getElementById(id),host=root.parent,api=root.BoxAPI;
  const start=host!==root&&host.BoxAPI?.getProfile?.(),scene=start?.scene,controller=new AbortController();
  const anchor=start&&{account:start.account,server:start.server,scene};
  const track=scene==='raceTrack',volcano=scene==='volcano';
  const list=$('list'),hint=$('hint'),bar=$('toolbar'),nav=$('nav');
  let pending=false,closed=false,data=null,confirming=false,queued=false;
  let preferred=location.hash.slice(1);
  const relevant=()=>!closed&&anchor&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===scene;
  function same(p){return p?.account===anchor.account&&p?.server===anchor.server&&p.scene===scene;}
  function el(tag,text,style){
    const obj=document.createElement(tag);
    if(text!=null)obj.textContent=text;
    if(style)obj.className=style;
    return obj;
  }
  function button(box,text,fn,style,disabled=false){
    const b=el('button',text,style);b.type='button';b.disabled=disabled;
    b.onclick=()=>{if(!pending&&!closed&&b.isConnected&&!b.disabled)fn();};
    box.append(b);return b;
  }
  function note(text,error=false){hint.textContent=text;hint.className=error?'error':'';}
  function close(){
    if(closed)return;
    closed=true;controller.abort();
    root.removeEventListener('keydown',keys);
    host.removeEventListener('box:profile',changed);
    host.removeEventListener('box:logout',close);
    host.removeEventListener('box:scenechanged',changed);
  }
  function exit(destination){
    if(!relevant())destination=null;
    close();
    if(host!==root)host.postMessage(destination?{type:'box-world:journey-go',rule:'charge',destination,carId:preferred}:{type:'box-world-close-game'},location.origin);
  }
  function changed(){
    if(!relevant()){exit();return;}
    const p=host.BoxAPI.getProfile();
    if(!data||p.revision<=data.profile.revision)return;
    const count=rows=>rows?.filter(r=>String(r?.[1])==='12053').length;
    if(count(p.inventory?.items)===data.charge.cards&&JSON.stringify(p.inventory?.transports)===JSON.stringify(data.profile.inventory?.transports))return;
    if(pending||confirming)queued=true;
    else load();
  }
  function keys(e){
    if(e.key!=='Escape')return;
    e.preventDefault();
    if(confirming&&!pending)render();
    else exit();
  }
  function uid(){
    return root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  }
  function verify(response,body){
    const c=response?.charge,p=response?.profile,r=response?.receipt;
    if(!p||!c||!same(p)||!same(c)||!Number.isSafeInteger(p.revision)||!Array.isArray(c.cars)||!Array.isArray(c.friends)||
      !Array.isArray(p.inventory?.items)||!Number.isSafeInteger(c.cards)||c.cards!==p.inventory.items.filter(row=>String(row?.[1])==='12053').length||
      c.rules?.units!==300||c.rules.maximum!==600||typeof c.day!=='string'||c.cars.some(row=>!Number.isInteger(row.energy)||row.energy<0||row.energy>600))return false;
    if(!body)return true;
    if(!r||r.action!==body.action||r.requestId!==body.requestId||r.day!==body.day)return false;
    if(r.action==='help')return r.friend===body.friend&&r.cards===1;
    return r.carId===body.carId&&r.cards===-1&&r.before===body.energy&&r.after===r.before+c.rules.units&&
      (response.replayed||c.cars.some(car=>car.id===r.carId&&car.energy===r.after));
  }
  async function load(body,summary){
    if(!relevant()||pending)return;
    pending=true;queued=false;confirming=false;
    const at=list.scrollTop;
    note(body?'正在核对充电记录…':'正在读卡…');
    list.replaceChildren();bar.replaceChildren();nav.replaceChildren();
    try{
      const result=await api.request('/api/transport'+(body?'/action':''),{method:body?'POST':'GET',body,adoptProfile:false,signal:controller.signal});
      if(!relevant())return;
      if(!verify(result,body))throw Error('充电记录没有核对上，请重新查收。');
      data=result;queued=false;
      if(body?.action==='charge')preferred=body.carId;
      if(host.BoxAPI.getProfile().revision>data.profile.revision)changed();
      else if(body?.action==='charge')host.BoxAPI.adopt(data.profile);
      if(!relevant())return;
      render(summary||(body?(result.replayed?'已核对上次记录，未重复操作。':body.action==='help'?
        '充电卡已放入好友的背包！':'充电成功，增加 300 点电量。现在可以开车啦！'):''));
      list.scrollTop=at;
    }catch(e){
      queued=false;
      if(!relevant())return;
      bar.textContent='充电机';
      const retry=!!body&&(!e.status||e.status>=500);
      list.append(el('p',retry?'结果待确认。\n点「核对收据」不会重复扣卡或重复帮助。':'点刷新，重新读取今天的充电信息。','empty'));
      note(e.message||'请检查连接后重试。',true);
      if(retry)button(nav,'核对收据',()=>load(body));
      button(nav,'刷新',()=>load());button(nav,'返回',()=>exit(),'off');
    }finally{
      pending=false;
      if(queued&&relevant()&&!confirming)load(undefined,hint.textContent);
    }
  }
  function check(message,choice){
    if(!relevant())return;
    confirming=true;
    bar.textContent='请确认';
    nav.replaceChildren();
    const box=el('div',message+'\n','check');
    const confirm=button(box,'确定',()=>load({day:data.charge.day,requestId:uid(),...choice}),'go');
    button(box,'再想想',()=>render());
    list.replaceChildren(box);note('请核对后再点确定。');confirm.focus();
  }
  function row(name,desc){
    const box=el('div',null,'row'),about=el('div'),title=el('b',name);
    title.title=name;about.append(title,el('small',desc));box.append(about);list.append(box);return box;
  }
  function friendRows(c){
    bar.append(el('span','我的好友 · '+c.friends.length+' 位'));
    if(!c.friends.length)list.append(el('p','还没有可以互助的好友。\n先去「唛唛好友」互相加为好友，再回来吧！','empty'));
    for(const f of c.friends){
      const box=row(f.name,'盒号 '+f.account),label=f.helped?'今天已帮':c.sent>=c.rules.perDay?'明天再来':'帮忙充电';
      const b=button(box,label,()=>check('帮「'+f.name+'」（'+f.account+'）充电？\n好友得到 1 张充电卡，不扣你的道具和盒币。',{action:'help',friend:f.account}),null,label!=='帮忙充电');
      b.setAttribute('aria-label',label+' · '+f.name+' '+f.account);
    }
  }
  function vehicles(c){
    bar.append(el('span','我的小车 · '+c.cars.length+' 辆'));
    if(!c.cars.length)list.append(el('p','还没有交通工具。\n去商城挑辆喜欢的车，在赛车场考取驾照吧！\n赛车训练用的能量不在这里充。','empty'));
    const chosen=preferred||c.cars.find(car=>car.riding)?.id;
    for(const car of [...c.cars].sort((a,b)=>Number(b.id===chosen)-Number(a.id===chosen))){
      const name=car.name+(car.riding?' · 乘坐中':''),box=row(name,'电量 '+car.energy+' / '+c.rules.maximum);
      if(car.id===chosen)box.className='row selected';
      const gauge=el('progress');gauge.max=c.rules.maximum;gauge.value=car.energy;
      gauge.setAttribute('aria-label',car.name+'的电量');box.append(gauge);
      if(!volcano)continue;
      const label=car.energy+c.rules.units>c.rules.maximum?'电量充足':!c.cards?'缺充电卡':'充电';
      const b=button(box,label,()=>check('使用 1 张充电卡为「'+car.name+'」充电？\n电量 '+car.energy+' → '+(car.energy+c.rules.units)+'，不扣盒币。',{action:'charge',carId:car.id,energy:car.energy}),null,label!=='充电');
      b.setAttribute('aria-label',label+' · '+car.name);
    }
  }
  function render(summary){
    confirming=false;
    if(queued&&!pending)return load();
    const c=data.charge;
    $('stock').textContent='充电卡 × '+c.cards;
    $('counts').textContent='今日已帮 '+c.sent+' 次\n收到 '+c.received+' 张好友卡';
    bar.replaceChildren();list.replaceChildren();nav.replaceChildren();
    if(track)friendRows(c);else vehicles(c);
    button(bar,'刷新',()=>load());
    if(track)button(nav,'唛唛好友',()=>exit('friends'));
    if(!track)button(nav,'去赛车场',()=>exit('raceTrack'));
    if(!volcano)button(nav,'去火焰山',()=>exit('volcano'));
    if(volcano)button(nav,'看交通工具',()=>exit('garageBook'),'off');
    button(nav,'返回',()=>exit(),'off');
    note(summary||(track?'选一位好友，把充电卡送到对方背包。\n自己想要卡？请好友来这里帮你充电吧！':
      volcano?'电量不超过 300 点时可充，每次用一张卡。\n充电不花盒币，离线和下车后不耗电。':'点赛车场帮好友充电，点火焰山给自己的小车充电。\n已有的车保留初始电量，离线不耗电。'));
  }
  root.BoxCharge={close};
  root.addEventListener('pagehide',close,{once:true});
  root.addEventListener('keydown',keys);
  $('title').textContent=track?'朋友充电':volcano?'电霸充电机':'跑跑车库 · 小车充电';
  if(!relevant()){note('请从游戏里的交通工具、赛车场或火焰山打开。',true);return;}
  host.addEventListener('box:profile',changed);
  host.addEventListener('box:logout',close);
  host.addEventListener('box:scenechanged',changed);
  load();
})(window);
