(function(root){
 'use strict';
 const host=root.parent,api=root.BoxAPI,life=new AbortController();
 const profile=()=>host!==root&&host.BoxAPI?.getProfile?.();
 const p0=profile(),target=p0&&{account:p0.account,server:p0.server,scene:p0.scene};
 const $=id=>document.getElementById(id),status=$('status'),actions=$('actions'),track=$('track');
 const same=p=>!!target&&p?.account===target.account&&p.server===target.server&&p.scene===target.scene;
 const own=p=>same(p)&&!p.visitTeamId&&(!p.visitOwner||p.visitOwner===p.account);
 const valid=()=>!closed&&own(profile())&&host.BoxScenes?.current===target.scene;
 const number=n=>Number.isSafeInteger(n)&&n>=0;
 const owns=p=>p.inventory?.caps?.some(c=>String(c[0])==='10371');
 const seal=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
 let closed=false,busy=false,view=null,asking=false,pending=null;
 const cards={
  racing:{item:'goggles',name:'菠菜的防风镜',noun:'防风镜',next:'去小车挑战赛 ›',dest:'race',
   rules:'小车挑战赛或好友对赛\n第一名得 5～10 个，其余得 3 个。',
   hint:'跑完一场挑战赛，就能点亮今天的星星。跳过不计。',again:'再跑一场还能收集防风镜。'},
  spirits:{item:'bottles',name:'奶泡泡的奶瓶',noun:'奶瓶',next:'去吉祥仙境 ›',dest:'paradise',
   rules:'战斗获胜或仙境修炼。院子每分钟\n普通仙境得 30 个，密使得 60 个。',
   hint:'点战斗收集，或带冰冰小不点修炼。收取奶瓶可点星。',again:'精灵战斗和仙境修炼都可以继续收集奶瓶。'},
  planting:{item:'ties',name:'嘎嘎的头绳',noun:'头绳',next:target?.scene==='farm'?'回到我的农场 ›':'去农场收获 ›',dest:'garden',
   rules:'在自己的农场收获普通作物\n每株得 2 根，多产也只算一株。',
   hint:'达人种子在农场兑换，每株得 5、20 或 50 根头绳。',again:'达人种子每株可得 5、20 或 50 根头绳。'},
  battle:{item:'canes',name:'长老的钻石手杖',noun:'手杖',next:'去副本扭蛋机 ›',dest:'machine',
   rules:'隐卫在扭蛋机挑战多多\n战胜一次得 16 根钻石手杖。',
   hint:'先在副本战斗收集扭蛋币，再去扭蛋机挑战多多。',again:'打赢多多还能继续收集手杖。'}
 };
 let mode=location.hash==='#battle'?'battle':target?.scene==='farm'?'planting':target?.scene==='home'?'spirits':'racing';
 for(const id of Object.keys(cards))$(id).onclick=()=>{
  if(valid()&&view&&!busy&&!asking&&mode!==id){mode=id;draw();}
 };
 function close(){
  if(closed)return;
  closed=true;life.abort();view=null;pending=null;
  root.removeEventListener('keydown',key);
  host.removeEventListener('box:logout',close);
  for(const event of ['box:profile','box:scenechanged'])host.removeEventListener(event,changed);
 }
 function go(destination){
  if(closed)return;
  const leave=destination&&valid();
  close();
  if(host!==root)host.postMessage(leave?{type:'box-world:journey-go',target,rule:'summerStars',destination}:
    {type:'box-world-close-game'},location.origin);
 }
 function key(e){
  if(e.key!=='Escape'||e.isComposing||e.repeat)return;
  e.preventDefault();
  if(asking&&!busy){asking=false;draw();}else go();
 }
 function changed(){
  if(!valid())return go();
  if(!busy&&view&&owns(profile())!==view.owned)request();
 }
 function receipt(s){
  return s?.action==='collect'&&s.hat==='10371'&&s.stars===30&&s.confirmed===true&&seal(s.ticket)&&
   number(s.at)&&number(s.server)&&s.server>0&&typeof s.scene==='string'&&!!s.scene&&
   typeof s.requestId==='string'&&/^[a-zA-Z0-9_-]{12,80}$/.test(s.requestId);
 }
 function verify(v,p){
  if(!same(v)||!own(p)||!number(v.revision)||p.revision!==v.revision||!number(v.today)||
     !number(v.goggles)||!number(v.ties)||!number(v.bottles)||!number(v.canes)||v.canes%16!==0||v.goal!==30||v.prize!=='10371'||typeof v.listed!=='boolean'||
     typeof v.owned!=='boolean'||v.owned!==owns(p)||!Array.isArray(v.history)||v.history.length!==v.stars||
     v.stars>30||!v.history.every((d,i)=>number(d)&&d<=v.today&&(!i||d<v.history[i-1]))||
     v.lit!==v.history.includes(v.today))return false;
  if(v.receipt!==null&&(!receipt(v.receipt)||v.stars!==30||!v.owned))return false;
  const ready=v.stars===30&&!v.receipt&&!v.owned&&!v.listed;
  return v.ready===ready&&(ready?seal(v.ticket):v.ticket===undefined);
 }
 function issue(){
  if(!asking||!view?.ready)return;
  const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  request({action:'collect',server:view.server,scene:view.scene,requestId,ticket:view.ticket,confirmed:true});
 }
 async function request(body){
  if(!valid()||busy)return;
  const expected=body||pending;
  busy=true;asking=false;draw(body?'正在收好活跃星套装…':'正在核对星星册…');
  let message='',bad=false;
  try{
   const data=await api.request('/api/summer-stars'+(body?'/action':''),{
    ...(body?{method:'POST',body}:{}),adoptProfile:false,signal:life.signal});
   if(!valid())return;
   const {summerStars:v,profile:p}=data;
   if(!verify(v,p)||p.revision<profile().revision)throw Error();
   const found=expected&&v.receipt&&Object.keys(expected).every(k=>expected[k]===v.receipt[k]);
   if(body&&(!found||typeof data.replayed!=='boolean'||JSON.stringify(data.receipt)!==JSON.stringify(v.receipt)))throw Error();
   if(p.revision>profile().revision)host.BoxAPI.adopt(p);
   if(!valid())return;
   if(owns(profile())!==v.owned)throw Error();
   view=v;pending=null;
   if(found)message=(body&&!data.replayed?'领取成功。':'已核对原单。')+'套装在背包的盒帽栏，原装扮不变。';
   else if(expected){bad=true;message='没有查到这笔领奖，请核对当前星星册。';}
  }catch(e){
   if(!valid())return;
   bad=true;view=null;pending=expected||null;
   if(body&&e.status>=400&&e.status<500&&e.status!==408){pending=null;message=e.message;}
   else message=pending?'没有收到完整回执，请核对领奖记录。':'暂时无法读取星星册，请重新打开。';
  }finally{busy=false;if(valid())draw(message,bad);}
 }
 function button(text,cb,primary=false){
  const b=document.createElement('button');
  b.type='button';b.textContent=text;if(primary)b.className='yes';
  b.onclick=()=>{if(valid()&&!busy&&b.isConnected)cb();};
  actions.append(b);
 }
 function draw(message='',bad=false){
  actions.replaceChildren();$('stars').replaceChildren();
  const v=view;
  $('lit').textContent=v?'已点亮 '+v.stars+' / 30 颗星':'暑期星星册';
  $('today').textContent=!v?'':v.stars===30?'星星已集齐':v.lit?'今天已点亮':'今天还没点亮';
  const card=cards[mode];
  for(const id of Object.keys(cards)){
   $(id).disabled=!v||asking||busy;
   $(id).setAttribute('aria-pressed',String(id===mode));
  }
  $('item').src=card.item+'.svg';$('itemName').textContent=card.name;
  $('amount').textContent=v?card.noun+' × '+v[card.item]:'核对中…';
  $('rules').textContent=card.rules;track.textContent=card.next;
  $('need').textContent=!v?'30 颗星可领':v.receipt?'已领到盒帽栏':v.owned?'已拥有':v.listed?'同款寄售中':v.ready?'现在可以领取':'还差 '+(30-v.stars)+' 颗星';
  for(let i=1;i<=30;i++){
   const el=document.createElement('li'),d=v?.history[v.stars-i];
   const day=number(d)?new Date(d*86400000).toISOString().slice(0,10):'';
   el.textContent=String(i);
   el.className=day?'lit'+(d===v.today?' fresh':''):'';
   el.title='第 '+i+' 颗星'+(day?' · '+day+' 点亮':' · 待点亮');
   el.setAttribute('aria-label',el.title);$('stars').append(el);
  }
  track.disabled=!v||asking||busy;
  status.className=bad?'bad':'';
  status.textContent=message;
  if(busy)return;
  if(!v){button(pending?'核对领奖记录':'重新读取',()=>request(),true);return;}
  if(asking){
   status.textContent='确认领取一顶活跃星套装盒帽？保留星星与收集品，不会自动换装。';
   button('再想想',()=>{asking=false;draw();});button('确认领取',issue,true);return;
  }
  if(!message)status.textContent=v.receipt?'活跃星套装已经收好，试试新装扮吧！':
   v.ready?'三十颗星都亮了，快来领活跃星套装！':v.owned||v.listed?'已有同款盒帽，每人限领一次。':
   v.lit?'今天已点亮。'+card.again:card.hint;
  if(v.ready)button('领取活跃星套装',()=>{asking=true;draw();},true);
  if(v.owned)button('去试戴',()=>go('10371'),true);
  button('达人的宝藏',()=>go(card.item),true);
  button('刷新记录',()=>request());
 }
 $('leave').onclick=()=>go();
 track.onclick=()=>{if(valid()&&view&&!busy&&!asking&&!track.disabled)go(cards[mode].dest);};
 root.BoxSceneCounter={close};
 if(!valid()){status.textContent='请从游戏中的成就达人或自己的车库、农场进入。';return;}
 root.addEventListener('keydown',key);
 host.addEventListener('box:logout',close);
 for(const event of ['box:profile','box:scenechanged'])host.addEventListener(event,changed);
 root.addEventListener('pagehide',close,{once:true});
 request();
})(window);
