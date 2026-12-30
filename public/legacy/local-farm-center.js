/* Visiting and owning a farm use the same view. Only an owner's center is
 * ever included by the server. All timings and exchanges come from that view. */
(function(root){
  'use strict';
  if(root.createFarmSeedCenter)return;
  root.createFarmSeedCenter=function(ui){
    const {make,button}=ui;
    const known=n=>Number.isSafeInteger(n)&&n>=0;
    let selected='',offer=null,notice='',startedNotice=false;
    const center=()=>ui.farm?.seedCenter;
    const star=()=>ui.farm?.starStudy;
    const name=id=>ui.crop(id)?.name||'种子';
    const valid=p=>!!p&&!!ui.crop(p.seedId)&&!!ui.crop(p.produceId)&&
      ['locked','idle','research','ready'].includes(p.phase)&&
      [p.level,p.seeds,p.crystals,p.produce,p.pollenCost,p.durationMs].every(v=>known(v)&&v>0)&&
      known(p.coins)&&known(p.exchanged)&&typeof p.pollen==='string'&&
      (p.recipeId==='star'||typeof p.quoteHash==='string'&&/^[0-9a-f]{64}$/.test(p.quoteHash))&&
      (p.phase==='idle'||p.phase==='locked'||(typeof p.id==='string'&&known(p.readyAt)));
    function cards(){
      const c=center(),first=star();
      if(!ui.own()||!first?.rules||c?.version!==1||!known(c.level)||!Array.isArray(c.cards)||c.cards.length!==5)return [];
      const rows=[{...first.rules,...first,level:1,recipeId:'star'},...c.cards];
      return rows.every(valid)?rows:[];
    }
    // The extra recipe can be researched alongside any of the six regular ones.
    const scoopId='study-scoop';
    function scoop(c){
      const p=c?.scoop;
      if(!ui.own()||c?.version!==1||!known(c.level)||c.level<1||c.level>7||
         !Array.isArray(c.cards)||c.cards.length!==5||!valid(p)||p.recipeId!==scoopId||
         p.level!==1||p.produceId!=='22000002'||p.produce!==1||p.crystals!==1||p.coins!==170||
         p.durationMs!==45000||p.seedId!=='22000049'||p.seeds!==1||p.pollen!=='white'||p.pollenCost!==1||
         ui.seed(p.seedId)?.level!==9||p.phase==='locked')return null;
      if(p.phase==='idle')return p.exchanged===0&&p.id===undefined?p:null;
      return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(p.id)&&known(p.startedAt)&&
        p.readyAt-p.startedAt===p.durationMs&&(p.phase==='ready'||p.exchanged===0)?p:null;
    }
    function pollenPlan(id){
      const rows=cards();
      if(!rows.length)return null;
      return id===scoopId?scoop(center()):rows.find(p=>p.recipeId===id&&p.phase!=='locked');
    }
    function choose(prefer){
      const all=cards();
      const next=(all.length&&prefer===scoopId&&scoop(center()))||all.find(p=>p.recipeId===prefer&&p.phase!=='locked')||
        all.find(p=>p.phase==='research'||p.phase==='idle')||all.at(-1);
      selected=next?.recipeId||'';offer=null;notice='';return !!next;
    }
    const current=panel=>ui.current(panel)&&ui.own()&&!ui.busy;
    function trigger(panel,fromStar=false){
      if(!cards().length)return null;
      const go=button('farm-pollen-guide farm-center-link','种子培育中心',()=>{
        if(current(panel))ui.open(fromStar?'':cards().some(p=>p.recipeId===ui.recipeId)?ui.recipeId:selected);
      });
      go.textContent='培育中心 · '+center().level+' 级';go.disabled=ui.busy;
      return go;
    }
    function clear(){selected='';offer=null;notice='';}
    function needs(plan,start){
      if(start){
        if((ui.farm.produce[plan.produceId]||0)<plan.produce)return '先收获'+name(plan.produceId);
        if(ui.farm.magicCrystals<plan.crystals)return '水晶不足';
        if(ui.coins<plan.coins)return '盒币不足';
        return '';
      }
      if(plan.recipeId===scoopId&&ui.limit>0&&(ui.farm.seeds?.[plan.seedId]||0)>=ui.limit)return '种子已满';
      return (ui.farm.pollen?.stock?.[plan.pollen]||0)<plan.pollenCost?'花粉不足':'';
    }
    function matches(plan){
      return offer&&offer.actor===ui.actor&&offer.server===ui.server&&offer.body.recipeId===plan.recipeId&&
        plan.quoteHash===offer.body.quoteHash&&(offer.start?plan.phase==='idle':
          plan.phase==='ready'&&plan.id===offer.body.studyId&&plan.exchanged===offer.body.round);
    }
    function prepare(plan,start){
      const requestId=ui.uuid();
      if(!requestId){ui.message('请重新打开培育中心核对配方。',true);return;}
      const body={recipeId:plan.recipeId,requestId,studyVersion:center().version,server:ui.server,confirmed:true,
        quoteHash:plan.quoteHash,...(start?{}:{studyId:plan.id,round:plan.exchanged})};
      offer={actor:ui.actor,server:ui.server,body,start};notice='';ui.paint();
    }
    function render(panel){
      panel.classList.add('farm-center');
      const rows=cards(),data=center();
      if(!rows.length){panel.append(make('p','','配方还没读完整，请重新打开农场。'));return;}
      const extra=scoop(data);
      const plan=(selected===scoopId&&extra)||rows.find(p=>p.recipeId===selected&&p.phase!=='locked')||rows[0];
      const special=plan===extra;
      if(startedNotice&&plan.phase!=='research'){notice='';startedNotice=false;}
      selected=plan.recipeId;
      if(offer&&!matches(plan))offer=null;
      const started=plan.phase==='research',ready=plan.phase==='ready',first=selected==='star';
      const action=(label,caption,run,primary=false)=>{
        const b=button('farm-center-button'+(primary?' main':''),label,()=>{
          if(current(panel)&&b.isConnected&&!b.disabled)run();
        });
        b.disabled=ui.busy;b.textContent=caption;return b;
      };
      if(extra){
        const tile=button('farm-ice-shortcut farm-center-scoop','选择冰淇淋球配方',()=>{
          if(!current(panel)||!tile.isConnected||special)return;
          choose(scoopId);ui.paint();
        });
        tile.setAttribute('aria-pressed',String(special));tile.disabled=ui.busy;
        tile.append(ui.jar?.(extra.seedId)||ui.harvest(extra.seedId),make('strong','',name(extra.seedId)),
          make('small','',extra.phase==='ready'?'可换种子':extra.phase==='research'?'研发中':'独立配方'));
        panel.append(tile);
      }
      const count=rows.filter(p=>p.phase==='ready').length;
      const status=make('div','farm-center-level');
      const progress=make('span','farm-center-progress');
      for(const p of rows){
        const dot=make('i','');dot.dataset.phase=p.phase;progress.append(dot);
      }
      status.append(make('b','','中心等级 '+data.level),progress,make('span','',(extra?'常规已研发 ':'已研发 ')+count+' / '+rows.length));
      const rail=make('div','farm-center-rail');
      for(const p of rows){
        const title=name(p.seedId),locked=p.phase==='locked';
        const tile=button('farm-center-card','选择'+title+'配方',()=>{
          if(!current(panel)||!tile.isConnected||locked||p.recipeId===selected)return;
          choose(p.recipeId);ui.paint();
        });
        tile.dataset.phase=p.phase;tile.disabled=ui.busy||locked;
        tile.setAttribute('aria-pressed',String(selected===p.recipeId));
        tile.append(ui.harvest(p.seedId),make('strong','',title),make('span','',locked?p.level+' 级开放':
          p.phase==='idle'?'待研发':p.phase==='ready'?'可兑换':'研发中'));
        rail.append(tile);
      }
      const seed=name(plan.seedId),input=name(plan.produceId),powder=ui.colour(plan.pollen);
      const owned=ui.farm.seeds?.[plan.seedId]||0,stock=ui.farm.pollen?.stock?.[plan.pollen]||0;
      const steps=make('div','farm-center-steps');
      const left=make('section',''),right=make('section','');
      left.dataset.open=String(!ready);right.dataset.open=String(ready);
      left.append(make('h3','','① 研发一次'),ui.harvest(plan.produceId));
      const material=input+' × '+plan.produce+'、水晶 × '+plan.crystals+'、'+plan.coins+' 盒币';
      const duration=plan.durationMs%60000===0?plan.durationMs/60000+' 分钟':ui.duration(plan.durationMs);
      const exchange=plan.pollenCost+' 份'+powder+'换 '+plan.seeds+' 颗'+seed+'种子';
      if(ready){
        left.append(make('b','','配方已学会'),make('span','','兑换时只扣花粉'),make('span','','已兑换 '+plan.exchanged+' 次'));
      }else{
        left.append(make('b','',material),
          make('span','','已有 '+(ui.farm.produce[plan.produceId]||0)+' 份收获物 · '+ui.farm.magicCrystals+' 水晶 · '+ui.coins+' 盒币'),
          make('span',started?'farm-center-timer':'',started?'正在研发':'需要 '+duration));
      }
      const icon=make('span','farm-center-powder farm-pollen-stock');
      const glass=make('span','');glass.dataset.pollen=plan.pollen;glass.append(make('i',''));icon.append(glass);
      right.append(make('h3','','② 用花粉换种子'),icon,make('b','',exchange),
        make('span','','现有 '+stock+' 份'+powder+' · '+owned+' 颗种子'),
        make('span','','农场 '+ui.seed(plan.seedId).level+' 级可播种'));
      steps.append(left,right);
      const note=make('p','farm-center-notice');note.setAttribute('role','status');
      const controls=make('div','farm-center-actions');
      if(offer){
        const pending=offer;
        note.textContent=pending.start?'确认扣除'+material+'？':'确认用 '+exchange+'？';
        const cancel=action('取消本次培育','再看看',()=>{offer=null;ui.paint();});
        const confirm=action(pending.start?'确认研发'+seed:'确认兑换'+seed+'种子',pending.start?'确认研发':'确认兑换',()=>{
          if(pending!==offer||!matches(plan))return;
          ui.act(pending.start?'startSeedStudy':'exchangeStudiedSeeds',pending.body);
        },true);
        confirm.disabled=ui.busy||!!needs(plan,pending.start);
        controls.append(cancel,confirm);
      }else{
        const next=rows[plan.level],reason=started?'':needs(plan,!ready);
        note.textContent=notice||(started?'请等研发完成，离开农场也会继续计时。':
          special?(ready?'独立配方已学会。每换一颗种子，请单独确认。':'用收获的草莓研发。可和常规配方同时进行，中心等级不变。'):
          ready?count===rows.length?(extra?'六款常规配方全部学会了，左上角还可查看冰淇淋球。':'六款配方全部学会了。'):'已解锁下一款 · '+name(next.seedId):
          '完成后培育中心升到 '+(plan.level+1)+' 级，研发用的是收获物。');
        controls.append(action('回到单次培育','单次培育',()=>ui.study(first||special?undefined:selected)));
        if(!ready&&reason.startsWith('先收获'))controls.append(action('去找'+input+'种子','去找'+input,()=>ui.idea(plan.produceId)));
        if(first)controls.append(action('查看满天星培育',ready?'去换满天星':started?'查看满天星':'去研发满天星',ui.star,true));
        else if(!started){
          const pay=action(ready?'用花粉换'+seed+'种子':'研发'+seed,reason||(ready?'换种子':'开始研发'),()=>prepare(plan,!ready),true);
          pay.disabled=ui.busy||!!reason;controls.append(pay);
        }
        controls.append(action('去采'+powder,'去采粉',()=>ui.collect(plan.pollen,plan.recipeId)));
        if(owned){
          const early=special&&ui.farm.level<ui.seed(plan.seedId).level;
          controls.append(action(early?'查看冰淇淋球种子':'去仓库播种'+seed,early?'看种子':'去播种',()=>ui.seeds(plan.seedId)));
        }
      }
      panel.append(status,rail,steps,note,controls,
        make('small','farm-center-tip',special?'本机设定 · 材料、耗时、花粉和用量。收获后到跑跑车库 → 我的赛车 → 冰淇淋赛车换车。':
          '本机复原 · 满天星首研 30 分钟。后五款的次序、花粉配对、耗时和用量采用本机规则。'));
      tick(panel);
    }
    function tick(panel){
      const timer=panel?.querySelector('.farm-center-timer');
      const extra=scoop(center());
      const background=selected===scoopId?cards().find(p=>p.phase==='research'):extra;
      if(background?.phase==='research'&&background.readyAt<=ui.time()&&!ui.busy)ui.refresh();
      if(!timer)return;
      const plan=selected===scoopId?extra:cards().find(p=>p.recipeId===selected);
      if(plan?.phase!=='research')return;
      const ms=plan.readyAt-ui.time();
      timer.textContent=ms>0?'还需 '+ui.duration(ms):'正在确认研发进度';
      if(ms<=0&&!ui.busy)ui.refresh();
    }
    function verified(action,result,body){
      const r=result.centerReceipt,home=result.farm,p=result.profile,next=home?.seedCenter;
      const special=body.recipeId===scoopId;
      const get=c=>special?scoop(c):c?.cards?.find(v=>v.recipeId===body.recipeId);
      const plan=get(center()),saved=get(next);
      if(special&&(!plan||!saved||!home.starStudy||
          next.level!==1+Number(home.starStudy.phase==='ready')+next.cards.filter(v=>v?.phase==='ready').length))return false;
      if(!r||!result.receiptId||result.requestId!==body.requestId||p?.account!==ui.actor||
         p.scene!=='farm'||p.server!==body.server||p.visitOwner!==ui.actor||p.visitTeamId!=null||
         home?.owner?.account!==ui.actor||r.version!==body.studyVersion||r.action!==action||
         !['recipeId','requestId','quoteHash','server'].every(key=>r[key]===body[key])||!valid(plan)||!valid(saved)||
         !known(next.level)||next.level<(special?1:2)||next.level>7||!known(r.level)||r.level<plan.level||
         next.level<r.level||(!result.replayed&&r.level!==next.level)||
         next.version!==body.studyVersion||saved.id!==r.id||r.quoteHash!==plan.quoteHash||r.quoteHash!==saved.quoteHash||
         typeof result.replayed!=='boolean')return false;
      if(action==='startSeedStudy')return (special?result.replayed||saved.exchanged===0:r.level===plan.level)&&r.id===result.receiptId&&['ready','research'].includes(saved.phase)&&
        r.produceId===plan.produceId&&r.produce===plan.produce&&r.coins===plan.coins&&r.crystals===plan.crystals&&
        r.startedAt===saved.startedAt&&r.readyAt===saved.readyAt&&r.readyAt-r.startedAt===plan.durationMs&&
        [r.left,r.balance,r.magic].every(known)&&(result.replayed||
          home.produce[plan.produceId]===r.left&&home.magicCrystals===r.magic&&p.coins===r.balance);
      return (special||r.level>plan.level)&&saved.phase==='ready'&&r.id===body.studyId&&r.round===body.round&&saved.exchanged>body.round&&
        r.pollen===plan.pollen&&r.pollenCost===plan.pollenCost&&r.seedId===plan.seedId&&r.seeds===plan.seeds&&
        known(r.remaining)&&known(r.total)&&r.total>=r.seeds&&(result.replayed||saved.exchanged===r.round+1&&
          home.pollen?.stock?.[r.pollen]===r.remaining&&home.seeds?.[r.seedId]===r.total);
    }
    function settled(result){
      offer=null;
      const r=result.centerReceipt;
      startedNotice=r.action==='startSeedStudy'&&!result.replayed;
      notice=result.replayed?'已核对原收据，没有重复扣料。':startedNotice&&r.recipeId===scoopId?
        '已扣除材料，研发完成后可用白色花粉换冰淇淋球种子。':r.action==='startSeedStudy'?'材料已扣除，研发完成后中心会升级。':
        name(r.seedId)+'种子 × '+r.seeds+' 已放入仓库。';
    }
    function failed(status){
      if([400,403,404,409].includes(status))offer=null;
      notice='';
    }
    return {choose,trigger,render,tick,verified,settled,failed,clear,pollenPlan};
  };
})(window);
