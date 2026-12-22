(function(root){
  'use strict';
  const host=root.parent,$=id=>document.getElementById(id),life=new AbortController();
  const p=host!==root&&host.BoxAPI?.getProfile?.();
  const owner=p&&{account:p.account,server:p.server,scene:p.scene};
  let busy=false,closed=false,model=null,chosen=null,pending=null;
  let category=root.location?.search==='?tab=repair'?'repair':root.location?.search==='?tab=mask'?'mask':'weapon',page=1;
  const pageSize=3;
  const same=v=>v&&owner&&owner.account===v.account&&v.scene===owner.scene&&v.server===owner.server;
  const here=()=>!closed&&!!owner&&/^tower[1-9]F$/.test(owner.scene)&&host.BoxScenes?.current===owner.scene&&same(host.BoxAPI.getProfile());
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const node=(tag,txt,cls)=>{const el=document.createElement(tag);el.textContent=txt;if(cls)el.className=cls;return el;};
  const fixing=()=>category==='repair';
  const matches=(g,type)=>type==='repair'?g.repair!==null:g.type===type;
  function validWear(g){
    if(g.maxDurability!==20||!count(g.durability)||g.durability>20||!g.durability&&g.equipped)return false;
    const missing=20-g.durability,q=g.repair;
    if(!missing)return q===null;
    return q&&typeof q.envoy==='boolean'&&q.regular===10*missing&&q.coins===(q.envoy?5:10)*missing&&q.orders===Math.ceil(missing/5);
  }
  function valid(m){
    return same(m)&&count(m.coins)&&count(m.revision)&&count(m.orders)&&count(m.bands)&&count(m.level)&&m.limit===3&&
      Array.isArray(m.gear)&&new Set(m.gear.map(g=>g?.instanceId)).size===m.gear.length&&
      m.gear.every(g=>g&&validWear(g)&&typeof g.name==='string'&&typeof g.instanceId==='string'&&typeof g.itemId==='string'&&
        typeof g.equipped==='boolean'&&((g.type==='weapon'&&g.increase===1)||
          (g.type==='mask'&&g.increase===2&&count(g.stamina)))&&
        count(g.strength)&&count(g.rank)&&g.rank<=3&&(g.rank===3?g.next===null:
          count(g.next?.level)&&count(g.next?.orders)&&count(g.next?.bands)));
  }
  function say(txt,bad=false){
    $('status').textContent=txt;$('status').classList.toggle('bad',bad);
  }
  function blocked(g){
    if(fixing()){
      if(!g.repair)return '无需修复';
      if(model.busy)return '战斗中';
      if(model.coins<g.repair.coins)return '盒币不足';
      if(model.orders<g.repair.orders)return '密令不足';
      return '';
    }
    if(!g.next)return '已满星';
    if(model.busy)return '战斗中';
    if(model.level<g.next.level)return '等级不足';
    if(model.orders<g.next.orders||model.bands<g.next.bands)return '材料不足';
    return '';
  }
  function draw(){
    $('teaching').textContent=fixing()?'每点耐久收 10 盒币，密使半价。每 5 点另收 1 密令，不满 5 点算 5 点。':
      '每升一星，武器加 1 点力量，面具加 2 点体力。穿戴后生效！';
    $('refresh').disabled=busy;
    $('coins').textContent=model?.coins??'—';
    $('orders').textContent=model?.orders??'—';$('bands').textContent=model?.bands??'—';
    $('level').textContent=model?.enrolled?'我的昆塔 Lv'+model.level:'我的昆塔';
    $('cancel').hidden=!chosen||!!pending;$('cancel').disabled=busy;
    $('forge').hidden=!chosen;$('forge').disabled=busy||!model||!chosen||!!blocked(chosen);
    $('forge').textContent=pending?'查收回执':fixing()?'确认修复':'确认升级';
    const goods=$('goods');goods.replaceChildren();
    const list=model?.gear??[],entries=list.filter(g=>matches(g,category));
    const pages=Math.max(1,Math.ceil(entries.length/pageSize));
    page=Math.min(page,pages);
    for(const [key,text,type] of [['weapons','武器','weapon'],['masks','面具','mask'],['repairs','修复','repair']]){
      const b=$(key);
      b.textContent=text+' '+list.filter(g=>matches(g,type)).length;
      b.setAttribute('aria-pressed',String(category===type));
      b.disabled=busy||!!pending||!model;
    }
    $('page').textContent=page+' / '+pages;
    $('prev').disabled=busy||!!pending||page<=1;
    $('next').disabled=busy||!!pending||page>=pages;
    if(!model)return;
    if(!entries.length)goods.append(node('p',!model.enrolled?'先到密道找铁甲守卫，登记昆塔。':
      fixing()?'武器和面具都完好，不用修复。':category==='mask'?'还没有面具，去挑战守层首领或探险副本吧！':'背包里没有可升级的武器。','empty'));
    const current=model;
    for(const g of entries.slice((page-1)*pageSize,page*pageSize)){
      const row=node('div','','item'+(chosen===g?' selected':'')+(g.durability===0?' urgent':''));
      const title=node('h3',g.name+(g.equipped?' · 穿戴中':''));
      title.append(node('span','★'.repeat(g.rank)+'☆'.repeat(3-g.rank),'rank'));
      const n=g.next,copy=node('div',''),cost=n?'　Lv'+n.level+' · 密令 '+n.orders+' · 橡皮筋 '+n.bands:'　已达到上限';
      const mask=g.type==='mask',value=mask?g.stamina:g.strength;
      const price=g.repair,left=g.durability;
      const info=node('p','');
      info.append(node('span','耐久 '+left+'/20',left<=3?'wear low':'wear'));
      if(fixing()){
        info.append(node('span','　密令 '+price.orders+'　'+(price.envoy?'密使价 ':'')+price.coins+' 盒币'+
          (price.envoy?'（原价 '+price.regular+'）':''),price.envoy?'sale':''));
      }else{
        info.append(node('span','　'+(mask?'体力 +':'力量 +')+value+(n?' → +'+(value+g.increase):'')+cost));
      }
      copy.append(title,info);
      const icon=root.BoxKuntaCard?.icon(g);if(icon)row.append(icon);
      const button=node('button',blocked(g)||(fixing()?'修复':'升一星'));
      button.disabled=busy||!!pending||!!blocked(g);button.setAttribute('aria-label',g.name+' · '+button.textContent);
      button.onclick=()=>{
        if(!here()||current!==model||busy||pending||blocked(g)||!matches(g,category)||!Array.from(goods.children).includes(row))return;
        chosen=g;draw();
        if(fixing())say('修复「'+g.name+'」至 20 点耐久？'+(price.envoy?'密使价 ':'')+price.coins+' 盒币、'+price.orders+' 密令。');
        else say('花费 '+n.orders+' 密令和 '+n.bands+' 橡皮筋，将「'+g.name+'」升到 '+(g.rank+1)+' 星？');
        $('forge').focus();
      };
      row.append(copy,button);goods.append(row);
    }
  }
  function verified(r,body,m){
    if(m.revision<=body.expectedRevision)return false;
    const item=m.gear.find(g=>g.instanceId===chosen.instanceId&&g.itemId===chosen.itemId&&g.type===chosen.type);
    if(!item)return false;
    if(body.action==='repair'){
      const f=r.repair,q=chosen.repair;
      return same(r.profile)&&r.profile.coins===m.coins&&count(r.profile.revision)&&
        f?.kind==='repair'&&f.instanceId===chosen.instanceId&&f.itemId===chosen.itemId&&f.before===chosen.durability&&
        f.after===20&&f.coins===q.coins&&f.orders===q.orders&&f.envoy===q.envoy&&count(f.coinsAfter)&&count(f.ordersAfter)&&
        (r.replayed===true||item.durability===f.after&&item.rank===chosen.rank&&item.equipped===chosen.equipped&&
          m.coins===f.coinsAfter&&m.orders===f.ordersAfter&&m.orders===model.orders-f.orders);
    }
    const u=r.upgrade;
    return u?.instanceId===chosen.instanceId&&u.itemId===chosen.itemId&&u.rank===chosen.rank+1&&
      u.orders===chosen.next.orders&&u.bands===chosen.next.bands&&item.rank>=u.rank&&(r.replayed===true||item.rank===u.rank)&&
      (item.type==='mask'?item.stamina-chosen.stamina:item.strength-chosen.strength)===chosen.increase*(item.rank-chosen.rank);
  }
  async function load(body){
    if(!here()||busy)return;
    const repair=body?.action==='repair';
    busy=true;draw();say(body?'小强正在核对材料…':'正在读取装备…');
    try{
      const r=await root.BoxAPI.request('/api/kunta/'+(body?'action':'trainer'),{
        method:body?'POST':'GET',body,adoptProfile:false,signal:life.signal
      });
      if(!here())return;
      const m=body?r.trainer:r;
      if(!valid(m)||body&&!verified(r,body,m))throw Error('没有收到对应装备的回执');
      model=m;chosen=pending=null;
      if(repair){
        const f=r.repair;
        host.BoxAPI.adopt?.(r.profile);
        say((r.replayed?'已查到修复回执。':'修复成功！')+'耐久 '+f.before+' → '+f.after+'，'+(f.envoy?'密使价 ':'')+
          '盒币 −'+f.coins+'，密令 −'+f.orders+'。');
      }else if(body)say((r.replayed?'已查到回执：':'升级成功！')+'已升至 '+r.upgrade.rank+' 星。密令 −'+r.upgrade.orders+'，橡皮筋 −'+r.upgrade.bands+'。');
      else say(!m.enrolled?'还不是隐卫？快去密道看看吧。':m.busy?'请先结束正在进行的战斗。':fixing()?'选择受损装备，确认费用后恢复到满耐久。':'选一件升星吧！离开这里后，升星效果仍然保留。');
    }catch(error){
      if(!here())return;
      if(body&&(!error.status||error.status>=500||[408,429].includes(error.status)))say('未收到'+(repair?'修复':'升级')+'回执，请点「查收回执」重查同一笔，或刷新。',true);
      else{model=chosen=pending=null;say((error.message||'读取失败')+'，请刷新。',true);}
    }finally{busy=false;if(here())draw();}
  }
  function browse(type,index){
    if(!here()||busy||pending||!model||index<1)return;
    category=type;page=index;chosen=null;
    say(fixing()?'每点耐久 10 盒币，密使 5 盒币。每 5 点另收 1 密令，不足 5 点按 5 点算。':type==='mask'?'面具每星体力 +2，未佩戴时保留星级。':'武器每星力量 +1，未佩戴时保留星级。');
    draw();
  }
  $('weapons').onclick=()=>browse('weapon',1);
  $('masks').onclick=()=>browse('mask',1);
  $('repairs').onclick=()=>browse('repair',1);
  $('prev').onclick=()=>browse(category,page-1);
  $('next').onclick=()=>browse(category,page+1);
  $('forge').onclick=()=>{
    if(!here()||busy||!chosen||blocked(chosen))return;
    pending??={action:fixing()?'repair':'temper',instanceId:chosen.instanceId,scene:model.scene,server:model.server,
      requestId:crypto.randomUUID(),expectedRevision:model.revision,...fixing()&&{confirmed:true,
        expectedDurability:chosen.durability,expectedCoins:chosen.repair.coins,expectedOrders:chosen.repair.orders}};
    load(pending);
  };
  $('cancel').onclick=()=>{if(!here()||busy||pending)return;chosen=null;draw();say(fixing()?'已取消修复，没有扣费。':'已取消升级，没有消耗材料。');};
  $('refresh').onclick=()=>{if(here()&&!busy){chosen=pending=model=null;load();}};
  function leave(){
    closed=true;life.abort();
    for(const type of ['box:scenechanged','box:logout','box:profile'])host.removeEventListener(type,check);
  }
  function check(e){if(e.type!=='box:profile'||!here())leave();}
  root.addEventListener('pagehide',leave,{once:true});
  if(host!==root)for(const type of ['box:scenechanged','box:logout','box:profile'])host.addEventListener(type,check);
  root.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||!here()||busy)return;
    if(chosen&&!pending)$('cancel').click();else host.postMessage({type:'box-world-close-game'},location.origin);
  });
  if(here())load();else say('请从使命之塔的小强训练师进入。',true);
})(window);
