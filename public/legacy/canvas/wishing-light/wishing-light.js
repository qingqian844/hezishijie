(function(root){
 'use strict';
 const names=['桃红','蜜金','湖蓝'];
 const places=[['boxSchool','盒子校园'],['illusionSwamp','迷幻沼泽'],['gravelDesert','砂砾荒漠'],
  ['deepSea','深蓝海底'],['jurassicForest','侏罗森林'],['blackHole','发条星球']];
 const integer=n=>Number.isSafeInteger(n)&&n>=0;
 const validId=s=>typeof s==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(s);
 const stamp=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
 function validOrder(r,action,time){
  return !!r&&r.action===action&&validId(r.requestId)&&validId(r.id)&&stamp(r.ticket)&&integer(r.at)&&r.at<=time;
 }
 const party=root.BoxLightTeam({integer,validId,stamp,validOrder});
 function verify(data,body,same){
  const {cupid:c,serverTime:time,receipt,replayed,profile:p}=data,x=c?.lights;
  if(!same(c)||c.scene!=='4'||!integer(time)||!c.home||p.visitOwner||p.visitTeamId!=null||
     !stamp(c.ticket)||typeof c.enrolled!=='boolean'||c.goal!==3||!Array.isArray(c.finds)||c.finds.length>3||
     !c.finds.every((f,i)=>f?.slot===i+1&&['farm','tower'].includes(f.source)&&integer(f.at)&&f.at<=time)||
     (c.join===null?c.finds.length||c.claim:!validOrder(c.join,'join',time))||
     (c.claim!==null&&(!validOrder(c.claim,'claim',time)||c.claim.itemId!=='10272'||c.finds.length!==3||
       !p.inventory?.caps?.some(row=>String(row[0])==='10272')||!c.held)))return false;
  if(!x||typeof x.active!=='boolean'||![x.revision,x.flights,x.babies].every(integer)||
     (x.active||x.flights||x.babies)&&!x.revision||x.babies%5!==0||
     !Array.isArray(x.lit)||x.lit.length!==3||x.lit.reduce((a,n)=>a+n,0)!==x.flights||
     !x.lit.every(n=>integer(n)&&n>=2*Math.floor(x.flights/6)&&n<=2+2*Math.floor(x.flights/6)))return false;
  const match=(r,action)=>{
   if(!validOrder(r,action,time)||!integer(r.revision)||!r.revision||r.revision>x.revision)return false;
   if(action==='lightFly')return integer(r.flight)&&r.flight>0&&r.flight<=x.flights&&integer(r.babies)&&r.babies%5===0&&
     [1,2,3].includes(r.bottle)&&typeof r.repeat==='boolean'&&x.lit[r.bottle-1]>0&&
     Array.isArray(r.seeds)&&r.seeds.length===1&&r.seeds[0].id==='22000001'&&r.seeds[0].quantity===1;
   if(action==='lightGift')return !c.claim&&!x.lit.includes(0)&&Array.isArray(r.seeds)&&r.seeds.length===2&&
     r.seeds.every((v,i)=>v.id===['22000002','22000003'][i]&&v.quantity===3);
   return ['lightStart','lightPause'].includes(action)&&!r.seeds;
  };
  if(x.flights===0?x.last!==null:!match(x.last,'lightFly')||x.last.flight!==x.flights||
     x.last.repeat!==(x.lit[x.last.bottle-1]>1)||x.last.babies>x.babies||
     x.last.revision===x.revision&&x.last.babies!==x.babies)return false;
  if(x.gift!==null&&!match(x.gift,'lightGift'))return false;
  if(!party.valid(c,p,time))return false;
  if(!body)return receipt===undefined;
  if(body.action.startsWith('team'))return party.checkOrder(c,receipt,time,body,replayed);
  if(!match(receipt,body.action)||receipt.requestId!==body.requestId||receipt.ticket!==body.ticket||
     typeof replayed!=='boolean'||!replayed&&receipt.revision!==x.revision)return false;
  const saved=body.action==='lightFly'?x.last:body.action==='lightGift'?x.gift:null;
  if(body.action==='lightGift'||body.action==='lightFly'&&receipt.flight===x.flights)
   return !!saved&&JSON.stringify(receipt)===JSON.stringify(saved);
  if(!replayed)return x.active===(body.action==='lightStart');
  return true;
 }
 let page='desk';
 function draw(ctx){
  const {source,list,nav,el,button,check,note,go,refresh,redisplay}=ctx;
  const {cupid:c,receipt:r,replayed}=source,x=c.lights,lit=x.lit.filter(Boolean).length;
  const routed=to=>()=>go(to,'lantern',true);
  const show=next=>()=>{page=next;redisplay();};
  const confirm=(row,title,action,copy,caption,cls='accept',disabled=false)=>
   button(row,title,()=>check(copy,{action,confirmed:true,ticket:c.ticket},caption),cls,disabled);
  const back=()=>button(nav,'回放飞台',show('desk'),'accept');
  const footer=()=>{button(nav,'刷新',()=>refresh(),'quiet');button(nav,'返回场景',()=>go(),'quiet');};
  if(page==='team'||page==='friends')return party.draw(ctx,page,show);
  if(page==='sources'&&x.active){
   const field=el('article',null,'field'),paths=el('section',null,'paths');
   field.append(el('b','自己种，自己收'),el('i'),el('p','每块成熟作物救回 5 颗。'));
   button(field,'去我的农场',routed('farm'),'accept');
   const grid=el('div',null,'places');
   paths.append(el('h2','六处探险入口 · 挑战兔子怪'),el('p','隐卫每胜救回 10 颗，撤退和战败没有。'));
   for(const [key,name] of places)button(grid,name,routed(key),'place',!c.enrolled);
   paths.append(grid);
   if(!c.enrolled)button(paths,'去密道当隐卫',routed('guard'),'accept');
   else paths.append(el('small','海底戴鲨鱼帽，发条星球从黑洞进，戴太空头盔。'));
   list.append(field,paths);note('收获后从往期盒报的「寻找爱心宝宝」回来，战胜兔子怪可直接回城东。');
   back();footer();return;
  }
  const pig=el('article',null,'pig'),shelf=el('section',null,'shelf');
  pig.append(el('h2','城东 · 猪比特'),el('i',null,'guide'),
   el('strong',x.babies+' 颗爱心宝宝','count'),el('p','每 10 颗可放飞一次'));
  if(!x.active){
   confirm(pig,x.revision?'继续放飞':'开启放飞','lightStart',
    '跟猪比特一起找回爱心宝宝吗？\n先收集，再回城东，每 10 颗放飞一次。',
    '开启后，旧三瓶快线暂停，原进度保留。两边共用一次个人礼包。');
  }else{
   confirm(pig,'放飞一次','lightFly','交出 10 颗爱心宝宝，放飞一次？\n随机点亮一瓶，有可能重复。每次送棉花种子 1 颗。',
    '现在有 '+x.babies+' 颗，确认后剩 '+(x.babies-10)+' 颗。种子放进自家农场仓库。','launch',x.babies<10);
  }
  const jars=el('div',null,'jars');
  for(const [i,n] of x.lit.entries()){
   const hot=r?.action==='lightFly'&&r.id===x.last.id&&r.bottle===i+1;
   const jar=el('div',null,'jar tint'+i+(n?' lit':'')+(hot?' flare':''));
   jar.append(el('i'),el('b',names[i]+(n?' ×'+n:' · 未亮')));jars.append(jar);
  }
  const reward=el('div',null,'reward'),all=lit===3;
  shelf.append(el('h2','爱心瓶 '+lit+' / 3　·　已放飞 '+x.flights+' 次'),jars);
  reward.append(el('div',c.claim?'三瓶快线 · 已领爱之翼':x.gift?'已入库 · 草莓和土豆种子各 3 颗':'爱神大礼包 · 草莓和土豆种子各 3 颗'));
  if(!x.gift&&!c.claim)confirm(reward,'领取礼包','lightGift',
   '选放飞路线的礼包，收下草莓和土豆种子各 3 颗？\n领完不再发快线的爱之翼，原瓶一直保留。',
   '两条路线的个人礼包只能选一份。选好后不能替换。','accept',!all||!x.active);
  else button(reward,c.claim?'看旧收据':'去农场',routed(c.claim?'quick':'farm'),'quiet');
  shelf.append(reward);list.append(pig,shelf);
  const verified=replayed?'已核对原收据。':'';
  if(r?.action==='lightFly'&&x.last.id===r.id){
   note(verified+names[r.bottle-1]+(r.repeat?'瓶又亮了一次！':'瓶亮了！')+'棉花种子 +1，余 '+x.babies+' 颗宝宝。'+(all&&!x.gift&&!c.claim?'三瓶齐了！':''));
  }else if(r?.action==='lightGift')note(verified+'草莓和土豆种子各 3 颗已入仓。还可继续放飞领棉花种子。');
  else if(!x.active)note('收获自家作物或击败六地的兔子怪，救回爱心宝宝。'+(x.revision?'放飞已暂停，进度保留。':'先选择开启放飞，旧三瓶快线的进度保留。'));
  else note('本机每轮 6 签，三色各 2 签，随机抽完重洗。每次放飞都得棉花种子 1 颗。'+
    (c.claim?'快线已领个人礼。':x.gift?'个人礼已入库。':all?'三瓶全亮，可以领奖了。':''));
  if(x.active){
   button(nav,'去找宝宝',show('sources'),'accept');
   confirm(nav,'暂停放飞','lightPause','暂停放飞，切回三瓶快线吗？\n放飞记录、爱心瓶和剩余宝宝全部保留。','切回后如未接快线求助，先在三瓶快线里报名。','quiet');
  }
  const messages=party.pending(c);
  button(nav,'团队奖励',show('team'));
  if(messages)button(nav,'邀请 '+messages,show('friends'));
  button(nav,'三瓶快线',routed('quick'));footer();
 }
 root.BoxCounter({path:'/api/cupid',verify,draw,changes:(_,body)=>body.action==='teamWing',watch:p=>[p.visitOwner,p.visitTeamId,p.inventory?.caps]});
})(window);
