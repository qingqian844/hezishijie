/* Box News 83 and config.xml 443–449. Colours are documented. Thresholds,
   separate free claims and tinting the white headband are local choices. */
(function(root){
  'use strict';
  const host=root.parent,profile=()=>host.BoxAPI?.getProfile?.(),start=profile();
  const who=start?.account,owner=start?.visitOwner||'',hall=start?.visitTeamId??null;
  const action='claimScarf',key='box:club-scarf:'+who;
  const colours=Array.from('黄绿蓝紫橙红黑',(name,i)=>({itemId:String(10199+i),name:name+'色头巾',required:i+1}));
  const find=id=>colours.find(c=>c.itemId===id);
  const bag=p=>p.inventory.caps;
  const owns=(p,id)=>bag(p).some(row=>Array.isArray(row)&&String(row[0])===id);
  const room=p=>p?.account===who&&(p.visitOwner||'')===owner&&(p.visitTeamId??null)===hall;
  const safe=n=>Number.isSafeInteger(n)&&n>=0;
  const positive=n=>safe(n)&&n>0;
  const stamp=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
  let open=false,preview=null;

  function valid(c,p){
    const q=c.scarves,g=c.contribution;
    if(!room(p)||!room(profile()))return false;
    if(q===null)return g===null;
    return !!g&&positive(q?.teamId)&&q.teamId===g.teamId&&safe(q.total)&&q.total===g.total&&
      stamp(q.ticket)&&q.ticket!==g.ticket&&q.ticket!==c.ticket&&q.full===(bag(p).length>=10000)&&
      Array.isArray(q.rows)&&q.rows.length===7&&colours.every(({itemId,name,required},i)=>{
        const s=q.rows[i];
        return s?.itemId===itemId&&s.name===name&&s.required===required&&s.eligible===(q.total>=required)&&
          s.owned===owns(p,itemId)&&typeof s.reserved==='boolean'&&typeof s.claimed==='boolean'&&
          s.canClaim===(s.eligible&&!s.owned&&!s.reserved&&!s.claimed&&!q.full);
      });
  }
  function watch(p){
    return [p.outfit?.hat,bag(p)?.length,bag(p)?.filter(r=>find(String(r?.[0])))];
  }
  function order(b){
    return b?.action===action&&b.confirmed===true&&positive(b.teamId)&&!!find(b.itemId)&&stamp(b.ticket)&&
      typeof b.requestId==='string'&&/^[-_a-zA-Z0-9]{12,80}$/.test(b.requestId);
  }
  function save(value){
    (host.BoxClubScarfOrders??=new Map()).set(who,value);
    try{root.sessionStorage?.setItem(key,JSON.stringify(value));}catch{}
  }
  function pending(){
    let s=host.BoxClubScarfOrders?.get(who);
    if(s===undefined)try{s=JSON.parse(root.sessionStorage?.getItem(key)||'null');}catch{}
    return s?.who===who&&order(s.body)&&positive(s.total)&&safe(s.before)&&s.before<10000?s:null;
  }
  function receiptCheck(b){
    if(!order(b))return;
    return {body:{action,itemId:b.itemId,teamId:b.teamId,ticket:b.ticket,requestId:b.requestId,confirmed:true,check:true},
      note:'头巾领取尚未核实。核对收据只查原单，不会再领。'};
  }
  function request(b){
    if(b?.check)return;
    const p=profile(),q=preview?.quote;
    if(!order(b)||!room(p)||pending()||q?.ticket!==b.ticket||q.teamId!==b.teamId||
       b.itemId!==preview.id||!q.rows.some(s=>s.itemId===b.itemId&&s.canClaim)||
       p.revision>preview.revision&&JSON.stringify(bag(p))!==preview.hats)
      throw Object.assign(Error('头巾资格或背包已变化，请刷新。'),{status:409});
    save({who,body:b,total:q.total,before:preview.before});
  }
  function reject(e,b){
    if(b?.requestId!==pending()?.body.requestId)return;
    if(b.check?e.code==='CLUB_MISSING':e.status>=400&&e.status<500)save(null);
  }
  function verify(c,p,r,replayed,b){
    const s=pending(),colour=find(b.itemId),q=c.scarves;
    if(!valid(c,p)||!s||!order(b)||typeof replayed!=='boolean'||b.check&&!replayed||
       r?.changed!==true||r.action!==action||r.name!==colour.name||r.required!==colour.required||
       !['requestId','ticket','itemId','teamId'].every(k=>s.body[k]===b[k]&&r[k]===b[k])||
       r.total!==s.total||r.total<colour.required||r.before!==s.before||r.after!==s.before+1||
       !positive(r.server)||typeof r.scene!=='string'||!r.scene||!safe(r.at)||r.at>=8640000000000000-28800000)return false;
    if(!replayed){
      const hats=bag(p),item=q?.rows.find(row=>row.itemId===r.itemId);
      if(!preview||preview.id!==r.itemId||c.scene!==r.scene||c.server!==r.server||p.revision<=preview.revision||
         !item?.owned||!item.claimed||q.ticket===r.ticket||q.teamId!==r.teamId||q.total!==r.total||
         hats.length!==r.after||JSON.stringify(hats.slice(0,-1))!==preview.hats||
         JSON.stringify(hats.at(-1))!==JSON.stringify([r.itemId,r.name,0,'Infinity','club-v1'])||
         String(p.outfit?.hat)===r.itemId)return false;
    }
    save(null);return true;
  }
  function supported(ui){
    return ui.source.club.member&&'scarves'in ui.source.club&&typeof ui.lookup==='function'&&
      typeof host.BoxInventory?.scarfFilter==='function';
  }
  function entry(ui,stamp){
    if(supported(ui))ui.button(stamp,pending()?'领巾待核对':'堂员变色头巾',()=>{open=true;ui.refresh();},'scarf-link');
  }
  function draw(ui){
    const {$,source,button,check,lookup,go,el,nav,list,note,refresh,redisplay}=ui;
    const {profile:p,club:c,receipt:r,replayed}=source,q=c.scarves,g=c.contribution,saved=pending();
    preview=null;
    if(!open||!supported(ui))return false;
    $('title').textContent='昆塔手册 · 堂员变色头巾';
    const back=()=>{
      button(nav,'刷新头巾',refresh,'quiet');
      button(nav,'返回手册',()=>{open=false;redisplay();},'quiet');
      button(nav,'合上手册',()=>go(),'quiet');
    };
    if(!valid(c,p)){
      note('头巾目录与当前堂籍或背包不一致，请刷新。',true);back();return true;
    }
    const rack=el('section',null,'scarf-rack'),head=el('div',null,'scarf-heading');
    head.append(el('strong',g?g.teamName+' · 本次入堂累计 '+q.total+' 点':'暂未入堂 · 旧头巾仍能戴'),
      el('span',q?'换药不影响资格 · 领巾不扣贡献':'加入堂后，累计贡献解锁新颜色'));
    rack.append(head);list.append(rack);
    function tile(row,white=false){
      const {itemId:id,name,required}=row,owned=white?c.scarf:owns(p,id);
      const wearing=owned&&(white?['scarfw','10028'].includes(String(p.outfit?.hat)):String(p.outfit?.hat)===id);
      const cell=el('div',null,'scarf-tile'+(wearing?' scarf-on':'')),img=el('img'),label=el('div');
      img.src='../mall/assets/wear/scarfw.png';img.alt='';
      if(!white)img.style.filter=host.BoxInventory.scarfFilter(id);
      label.append(el('strong',name),el('small',wearing?'正在佩戴':white?'昆塔会':'累计 '+required+' 点'));
      cell.append(img,label);rack.append(cell);
      if(owned)return button(cell,'找'+name,()=>white?go('bag','kuntaClub'):go(id,'kuntaClub',true),'quiet');
      const blocked=white?'未持有':!q?'尚未入堂':row.reserved?'正在寄售':row.claimed?'已领取':
        !row.eligible?'还差 '+(required-q.total)+' 点':q.full?'盒帽已满':saved?'先核对原单':'';
      if(blocked)return button(cell,blocked,()=>{},'quiet',true);
      button(cell,'领取'+name,()=>{
        preview={id,quote:q,revision:p.revision,before:bag(p).length,hats:JSON.stringify(bag(p))};
        check('确认免费领取'+name+'？\n'+g.teamName+' · 累计 '+q.total+' 点，需 '+required+' 点'+
          '\n保留已有头巾，不扣贡献，不自动佩戴。',
          {action,teamId:q.teamId,itemId:id,ticket:q.ticket,confirmed:true},
          '本机每色限领一次。新头巾放入盒帽背包，不可寄售。');
      },'accept');
    }
    tile({name:'白头巾'},true);
    for(const row of q?.rows||colours)tile(row);
    if(saved)button(nav,'核对领巾原单',()=>lookup(saved.body),'accept');
    if(q)button(nav,'去本堂打堂战',()=>go('war-'+q.teamId,'kuntaClub',true),'quiet');
    else button(nav,'堂花名册',()=>go('teams','kuntaClub'),'quiet');
    back();
    const claim=r?.action===action?r:null;
    note(saved?find(saved.body.itemId).name+'尚未核实，核对原单只查结果。':
      claim?(replayed?'原单 · 第 '+claim.server+' 站 · '+claim.name+'，当时帽栏 '+claim.before+' → '+claim.after+'。上方显示当前状态。':
        '已领'+claim.name+'。点「找'+claim.name+'」，再在背包点头巾即可佩戴。'):
      q?.full?'盒帽背包已满，请先整理。已有头巾仍可定位。':
      '点「找」去背包手动佩戴。离堂保留旧头巾，再入堂从头累计。');
    $('rules').textContent='七色有旧资料记载。本机用白巾图染色，累计 1 到 7 点可任选达标颜色，每色免费领一次。';
    return true;
  }
  root.BoxClubScarves={entry,draw,verify,watch,request,reject,receiptCheck};
})(window);
