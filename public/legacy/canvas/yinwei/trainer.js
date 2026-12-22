(function(root){
  'use strict';
  const host=root.parent,$=id=>document.getElementById(id),life=new AbortController();
  const p=host!==root&&host.BoxAPI?.getProfile?.();
  const owner=p&&{account:p.account,server:p.server,scene:p.scene};
  let busy=false,closed=false,model=null,chosen=null,pending=null;
  let category=root.location?.search==='?tab=mask'?'mask':'weapon',page=1;
  const pageSize=3;
  const same=v=>v&&owner&&owner.account===v.account&&v.scene===owner.scene&&v.server===owner.server;
  const here=()=>!closed&&!!owner&&/^tower[1-9]F$/.test(owner.scene)&&host.BoxScenes?.current===owner.scene&&same(host.BoxAPI.getProfile());
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const node=(tag,txt,cls)=>{const el=document.createElement(tag);el.textContent=txt;if(cls)el.className=cls;return el;};
  function valid(m){
    return same(m)&&count(m.revision)&&count(m.orders)&&count(m.bands)&&count(m.level)&&m.limit===3&&
      Array.isArray(m.gear)&&new Set(m.gear.map(g=>g?.instanceId)).size===m.gear.length&&
      m.gear.every(g=>g&&typeof g.name==='string'&&typeof g.instanceId==='string'&&typeof g.itemId==='string'&&
        typeof g.equipped==='boolean'&&((g.type==='weapon'&&g.increase===1)||
          (g.type==='mask'&&g.increase===2&&count(g.stamina)))&&
        count(g.strength)&&count(g.rank)&&g.rank<=3&&(g.rank===3?g.next===null:
          count(g.next?.level)&&count(g.next?.orders)&&count(g.next?.bands)));
  }
  function say(txt,bad=false){
    $('status').textContent=txt;$('status').classList.toggle('bad',bad);
  }
  function blocked(g){
    if(!g.next)return '已满星';
    if(model.busy)return '战斗中';
    if(model.level<g.next.level)return '等级不足';
    if(model.orders<g.next.orders||model.bands<g.next.bands)return '材料不足';
    return '';
  }
  function draw(){
    $('refresh').disabled=busy;
    $('orders').textContent=model?.orders??'—';$('bands').textContent=model?.bands??'—';
    $('level').textContent=model?.enrolled?'我的昆塔 Lv'+model.level:'我的昆塔';
    $('cancel').hidden=!chosen||!!pending;$('cancel').disabled=busy;
    $('forge').hidden=!chosen;$('forge').disabled=busy||!model||!chosen||!!blocked(chosen);
    $('forge').textContent=pending?'查收回执':'确认升级';
    const goods=$('goods');goods.replaceChildren();
    const list=model?.gear??[],entries=list.filter(g=>g.type===category);
    const pages=Math.max(1,Math.ceil(entries.length/pageSize));
    page=Math.min(page,pages);
    for(const [key,text,type] of [['weapons','武器','weapon'],['masks','面具','mask']]){
      const b=$(key);
      b.textContent=text+' '+list.filter(g=>g.type===type).length;
      b.setAttribute('aria-pressed',String(category===type));
      b.disabled=busy||!!pending||!model;
    }
    $('page').textContent=page+' / '+pages;
    $('prev').disabled=busy||!!pending||page<=1;
    $('next').disabled=busy||!!pending||page>=pages;
    if(!model)return;
    if(!entries.length)goods.append(node('p',!model.enrolled?'先到密道找铁甲守卫，登记昆塔。':
      category==='mask'?'还没有面具，去挑战守层首领或探险副本吧！':'背包里没有可升级的武器。','empty'));
    const current=model;
    for(const g of entries.slice((page-1)*pageSize,page*pageSize)){
      const row=node('div','','item'+(chosen===g?' selected':''));
      const title=node('h3',g.name+(g.equipped?' · 穿戴中':''));
      title.append(node('span','★'.repeat(g.rank)+'☆'.repeat(3-g.rank),'rank'));
      const n=g.next,copy=node('div',''),cost=n?'　Lv'+n.level+' · 密令 '+n.orders+' · 橡皮筋 '+n.bands:'　已达到上限';
      const mask=g.type==='mask',value=mask?g.stamina:g.strength;
      copy.append(title,node('p',(mask?'体力 +':'力量 +')+value+(n?' → +'+(value+g.increase):'')+cost));
      const icon=root.BoxKuntaCard?.icon(g);if(icon)row.append(icon);
      const button=node('button',blocked(g)||'升一星');
      button.disabled=busy||!!pending||!!blocked(g);button.setAttribute('aria-label',g.name+' · '+button.textContent);
      button.onclick=()=>{
        if(!here()||current!==model||busy||pending||blocked(g)||g.type!==category||!goods.children.length||!Array.from(goods.children).includes(row))return;
        chosen=g;draw();say('花费 '+n.orders+' 密令和 '+n.bands+' 橡皮筋，将「'+g.name+'」升到 '+(g.rank+1)+' 星？');
        $('forge').focus();
      };
      row.append(copy,button);goods.append(row);
    }
  }
  async function load(body){
    if(!here()||busy)return;
    busy=true;draw();say(body?'小强正在核对材料…':'正在读取装备…');
    try{
      const r=await root.BoxAPI.request('/api/kunta/'+(body?'action':'trainer'),{
        method:body?'POST':'GET',body,adoptProfile:false,signal:life.signal
      });
      if(!here())return;
      const m=body?r.trainer:r;
      if(!valid(m)||body&&(m.revision<=body.expectedRevision||r.upgrade?.instanceId!==chosen.instanceId||
        r.upgrade.itemId!==chosen.itemId||r.upgrade.rank!==chosen.rank+1||r.upgrade.orders!==chosen.next.orders||
        r.upgrade.bands!==chosen.next.bands||!m.gear.some(g=>g.instanceId===chosen.instanceId&&g.itemId===chosen.itemId&&
          g.type===chosen.type&&g.rank>=r.upgrade.rank&&(r.replayed||g.rank===r.upgrade.rank)&&
          (g.type==='mask'?g.stamina-chosen.stamina:g.strength-chosen.strength)===chosen.increase*(g.rank-chosen.rank))))
        throw Error('没有收到对应装备的升级回执');
      model=m;chosen=pending=null;
      if(body)say((r.replayed?'已查到回执：':'升级成功！')+'已升至 '+r.upgrade.rank+' 星。密令 −'+r.upgrade.orders+'，橡皮筋 −'+r.upgrade.bands+'。');
      else say(!m.enrolled?'还不是隐卫？快去密道看看吧。':m.busy?'请先结束正在进行的战斗。':'选一件升星吧！离开这里后，升星效果仍然保留。');
    }catch(error){
      if(!here())return;
      if(body&&(!error.status||error.status>=500))say('未收到升级回执，请点「查收回执」重查同一笔，或刷新。',true);
      else{model=chosen=pending=null;say((error.message||'读取失败')+'，请刷新。',true);}
    }finally{busy=false;if(here())draw();}
  }
  function browse(type,index){
    if(!here()||busy||pending||!model||index<1)return;
    category=type;page=index;chosen=null;
    say(type==='mask'?'面具每星体力 +2，未佩戴时保留星级。':'武器每星力量 +1，未佩戴时保留星级。');
    draw();
  }
  $('weapons').onclick=()=>browse('weapon',1);
  $('masks').onclick=()=>browse('mask',1);
  $('prev').onclick=()=>browse(category,page-1);
  $('next').onclick=()=>browse(category,page+1);
  $('forge').onclick=()=>{
    if(!here()||busy||!chosen||blocked(chosen))return;
    pending??={action:'temper',instanceId:chosen.instanceId,scene:model.scene,server:model.server,
      requestId:crypto.randomUUID(),expectedRevision:model.revision};
    load(pending);
  };
  $('cancel').onclick=()=>{if(!here()||busy||pending)return;chosen=null;draw();say('已取消升级，没有消耗材料。');};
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
