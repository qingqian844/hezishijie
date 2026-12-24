(function(root){
 'use strict';
 const host=root.parent,controller=new AbortController(),api=root.BoxAPI;
 const $=id=>document.getElementById(id);
 const items={goggles:'防风镜',bottles:'奶瓶',ties:'头绳',canes:'手杖'};
 const pets={frostDrop:'冰冰小不点',fireflyTorch:'萤火虫手电'};
 const kinds=Object.keys(items),titles={today:'今日',yesterday:'昨日'};
 const choice=location.hash.slice(1);
 let kind=kinds.includes(choice)?choice:'goggles',side='today';
 let view=null,busy=false,closed=false,ask='',pending=null;
 const current=()=>host!==root&&host.BoxAPI?.getProfile?.();
 const p0=current(),target=p0&&{account:p0.account,scene:p0.scene,server:p0.server};
 const same=p=>!!target&&p?.account===target.account&&p.server===target.server&&p.scene===target.scene;
 const own=p=>same(p)&&!p.visitTeamId&&(!p.visitOwner||p.visitOwner===p.account);
 const live=()=>!closed&&own(current())&&host.BoxScenes?.current===target.scene;
 function close(){
  if(closed)return;
  closed=true;controller.abort();view=null;pending=null;
  for(const event of ['box:profile','box:scenechanged'])host.removeEventListener(event,changed);
  host.removeEventListener('box:logout',close);root.removeEventListener('keydown',key);
 }
 function go(destination){
  if(closed)return;
  const leave=destination&&live();
  const eggId=destination==='goldEgg'?view?.waiting?.eggId:null;
  close();
  if(host!==root)host.postMessage(leave?{type:'box-world:journey-go',rule:'summerTreasure',target,destination,
   ...eggId&&{eggId}}:{type:'box-world-close-game'},location.origin);
 }
 function key(e){
  if(e.key!=='Escape'||e.isComposing||e.repeat)return;
  e.preventDefault();
  if(ask&&!busy){ask='';draw();}else go();
 }
 function changed(){
  if(!live())return go();
  if(!busy&&view&&current().revision>view.revision)load();
 }
 const nat=n=>Number.isSafeInteger(n)&&n>=0,positive=n=>nat(n)&&n>0;
 const id=s=>typeof s==='string'&&/^[\w-]{12,80}$/.test(s);
 const dayAt=t=>Math.floor((t+28800000)/86400000);
 const score=r=>positive(r?.place)&&positive(r.amount);
 function rank(x,day){
  if(x?.day!==day||!Array.isArray(x.rows)||x.rows.length>10||x.mine!==null&&!score(x.mine))return false;
  if(!x.rows.every((r,i)=>score(r)&&r.place===i+1&&(!i||x.rows[i-1].amount>=r.amount)&&
     (r.name===null&&!r.mine||typeof r.name==='string'&&r.name.length>0&&r.name.length<=64)&&
     r.mine===(x.mine?.place===i+1)&&(!r.mine||r.amount===x.mine.amount)))return false;
  return !x.mine||(x.mine.place<=10?x.rows.length>=x.mine.place:x.rows.length===10&&x.mine.amount<=x.rows[9].amount);
 }
 const validEgg=r=>id(r?.eggId)&&Object.hasOwn(pets,r.id)&&positive(r.serial);
 function order(r){
  if(!id(r?.requestId)||!nat(r.day)||!nat(r.at)||!nat(r.before)||!nat(r.after)||r.confirmed!==true||
     !positive(r.server)||typeof r.scene!=='string'||!r.scene)return false;
  if(r.action==='claimKey')return dayAt(r.at)===r.day+1&&kinds.includes(r.kind)&&score(r)&&
    r.place<=10&&r.after===r.before+1&&!r.eggId;
  return r.action==='openGold'&&dayAt(r.at)===r.day&&r.expectedBalance===r.before&&
    r.after===r.before-1&&nat(r.expectedSpent)&&r.serial===r.expectedSpent+1&&validEgg(r);
 }
 function valid(v,p){
  if(!same(v)||!own(p)||!nat(v.revision)||p.revision!==v.revision||!nat(v.day)||
     ![v.balance,v.spent,v.earned].every(nat)||v.spent+v.balance!==v.earned||
     typeof v.space!=='boolean'||typeof v.needsStarter!=='boolean'||v.ready!==(v.space&&!v.needsStarter&&v.balance>0))return false;
  if(v.spent?(!order(v.last)||v.last.action!=='openGold'||v.last.serial!==v.spent||v.last.after>v.balance||v.last.day>v.day):v.last!==null)return false;
  const w=v.waiting;
  if(w!==null&&(!validEgg(w)||w.serial>v.spent||w.serial===v.spent&&(w.id!==v.last.id||w.eggId!==v.last.eggId)))return false;
  let awards=0;
  for(const k of kinds){
   const board=v.scores?.[k];
   if(!rank(board?.today,v.day)||!rank(board?.yesterday,v.day-1))return false;
   const {receipt:r,ready,yesterday:{mine}}=board;
   if(ready!==(!r&&!!mine&&mine.place<=10))return false;
   if(r!==null){
    if(!order(r)||r.action!=='claimKey'||r.day!==v.day-1||r.kind!==k||r.after>v.earned)return false;
    awards++;
   }
  }
  return awards<=v.earned;
 }
 function verified(data,body){
  const {profile:p,summerTreasure:v,receipt:r,replayed}=data;
  if(!valid(v,p)||p.revision<current().revision)return false;
  if(!body)return !r;
  if(typeof replayed!=='boolean'||!order(r)||Object.keys(body).some(k=>r[k]!==body[k]))return false;
  if(r.action==='claimKey'){
   if(replayed&&r.day<v.day-1)return true;
   const {receipt:s,yesterday:{mine}}=v.scores[r.kind];
   return s?.requestId===r.requestId&&s.at===r.at&&s.place===r.place&&s.amount===r.amount&&s.after===r.after&&
    (replayed||r.after===v.balance&&mine?.place===r.place&&mine.amount===r.amount);
  }
  if(replayed&&v.spent>r.serial)return true;
  return v.last?.requestId===r.requestId&&v.last.id===r.id&&v.last.eggId===r.eggId&&v.last.serial===r.serial&&
    v.last.at===r.at&&v.last.after===r.after&&(replayed||v.waiting?.eggId===r.eggId&&r.after===v.balance);
 }
 function action(text,onClick,cls=''){
  const b=document.createElement('button');
  b.type='button';b.className=cls;b.textContent=text;
  b.onclick=()=>{if(live()&&!busy&&$('actions').contains(b))onClick();};
  $('actions').append(b);
 }
 function lines(k,v){
  const {rows,mine}=v.scores[k][side];
  $('ranks').replaceChildren();
  if(!rows.length){
   const li=document.createElement('li');
   li.textContent=titles[side]+'还没有收集记录';li.className='empty';$('ranks').append(li);
  }
  for(const row of rows){
   const li=document.createElement('li'),n=document.createElement('b'),who=document.createElement('span'),points=document.createElement('strong');
   n.textContent=String(row.place);who.textContent=row.name===null?'已隐藏':(row.mine?'我 · ':'')+row.name;
   points.textContent=String(row.amount);
   if(row.mine)li.className='me';
   li.append(n,who,points);$('ranks').append(li);
  }
  $('place').textContent=mine?'我排第 '+mine.place+' 名　·　'+items[k]+' × '+mine.amount:titles[side]+'未上榜';
 }
 function draw(message='',bad=false){
  const v=view,frozen=!v||busy||!!ask;
  const row=v?.scores[kind],winner=row?.ready;
  $('hint').className=bad?'bad':'';$('hint').textContent=message;
  $('actions').replaceChildren();
  for(const k of kinds){
   $(k).setAttribute('aria-pressed',String(k===kind));
   $(k).setAttribute('data-ready',String(!!v?.scores[k].ready));$(k).disabled=frozen;
  }
  for(const k of Object.keys(titles)){
   $(k).setAttribute('aria-pressed',String(k===side));$(k).disabled=frozen;
  }
  $('trend').textContent=items[kind]+'榜';
  $('icon').src=kind+'.svg';$('balance').textContent=v?'× '+v.balance:'…';
  $('claim').textContent=winner?(side==='today'?'看昨日奖':'领金钥匙'):row?.receipt?'昨日已领':'暂无可领';
  $('claim').disabled=frozen||!winner;
  $('open').disabled=frozen||!v.ready;
  $('nursery').disabled=frozen;
  $('nursery').textContent=v?.waiting?'去孵化箱':'精灵小屋';
  $('stars').disabled=busy||!!ask;
  $('gift').hidden=true;$('island').className='';
  $('summary').textContent=!v?'达人的金宝箱':v.needsStarter?'开箱前先在小屋选择初始精灵':!v.space?'请先整理精灵仓库':
   '每箱用 1 把钥匙　·　已开 '+v.spent+' 箱';
  if(v){
   lines(kind,v);
   if(v.waiting){
    const egg=v.waiting;
    $('island').className='won';$('gift').hidden=false;
    $('gift').src='../../UI/companions/classic/'+egg.id+'.svg';$('gift').alt=pets[egg.id];
    $('summary').textContent='第 '+egg.serial+' 箱　·　'+pets[egg.id]+'的蛋';
   }
  }else{$('ranks').replaceChildren();$('place').textContent='';}
  if(busy)return;
  if(pending){action('核对原单',()=>load(pending),'go');action('刷新记录',()=>load());return;}
  if(!v){action('重新读取',()=>load(),'go');return;}
  if(ask){
   const claim=ask==='claimKey';
   $('hint').textContent=claim?'昨日'+items[kind]+'榜第 '+row.yesterday.mine.place+' 名，领一把达人金钥匙？':
    '用 1 把达人金钥匙开箱？剩余 '+(v.balance-1)+' 把。\n精灵蛋进入孵化箱，需要手动孵化。';
   action('再想想',()=>{ask='';draw();});
   action(claim?'确认领钥匙':'确认开箱',submit,'go');return;
  }
  if(!message)$('hint').textContent=winner?'昨天进了前十名，快来领一把金钥匙吧！':
   kinds.some(k=>v.scores[k].ready)?'点有红点的活动，查看昨天可领的金钥匙。':
   v.needsStarter?'请先到精灵小屋选初始精灵，金钥匙会保留。':
   !v.space?'精灵仓库已满，整理后还可以回来开箱。':
   v.waiting?'精灵蛋已入箱，点「去孵化箱」可以找到它。':
   v.balance?'每次开箱用一把达人金钥匙，不消耗梦境寻宝钥匙。':'参加达人活动，争取进入今日前十！';
  action('刷新记录',()=>load());
 }
 function submit(){
  if(!ask||!view||busy||!live())return;
  const {scene,server,day,balance,spent}=view;
  const requestId=root.crypto.randomUUID?.()||Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  load({action:ask,requestId,confirmed:true,server,scene,...(ask==='claimKey'?{kind,day:day-1}:{day,expectedBalance:balance,expectedSpent:spent})});
 }
 async function load(body){
  if(!live()||busy)return;
  busy=true;ask='';draw(body?'正在核对这张收据…':'正在核对达人榜…');
  let message='',bad=false;
  try{
   const result=await api.request('/api/summer-treasure'+(body?'/action':''),{
    ...body&&{method:'POST',body},adoptProfile:false,signal:controller.signal});
   if(!live())return;
   if(!verified(result,body))throw Error();
   if(result.profile.revision>current().revision)host.BoxAPI.adopt(result.profile);
   if(!live())return;
   view=result.summerTreasure;pending=null;
   const r=result.receipt;
   if(r)message=(result.replayed?'已核对原单。':'')+(r.action==='claimKey'?
     items[r.kind]+'榜奖励，达人金钥匙 +1。':'第 '+r.serial+' 箱，获得了'+pets[r.id]+'的蛋！');
  }catch(e){
   if(!live())return;
   view=null;bad=true;
   const definitive=e.status>=400&&e.status<500&&e.status!==408&&e.status!==429;
   pending=body&&!definitive?body:null;
   message=pending?'回执尚未确认，核对原单不会重复开箱或领奖。':definitive?e.message:'暂时无法读取达人记录，请重新读取。';
  }finally{busy=false;if(live())draw(message,bad);}
 }
 function select(k,s){
  if(live()&&view&&!busy&&!ask){kind=k;side=s;draw();}
 }
 for(const k of kinds)$(k).onclick=()=>select(k,view?.scores[k].ready?'yesterday':'today');
 for(const s of Object.keys(titles))$(s).onclick=()=>select(kind,s);
 $('claim').onclick=()=>{
  if(!view?.scores[kind].ready||!live()||busy||ask)return;
  if(side==='today')return select(kind,'yesterday');
  ask='claimKey';draw();
 };
 $('open').onclick=()=>{if(live()&&view?.ready&&!busy&&!ask){ask='openGold';draw();}};
 $('nursery').onclick=()=>{if(live()&&view&&!busy&&!ask)go(view.waiting?'goldEgg':'nursery');};
 $('stars').onclick=()=>{if(!busy&&!ask)go('stars');};
 $('leave').onclick=()=>go();
 host.addEventListener('box:logout',close);
 for(const event of ['box:profile','box:scenechanged'])host.addEventListener(event,changed);
 root.addEventListener('keydown',key);root.addEventListener('pagehide',close);
 if(live())load();else go();
})(window);
