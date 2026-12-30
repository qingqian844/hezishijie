(function(root){
  'use strict';
  const art='yk hmz ppg xxx hhh xlg llk pkx xlx mll bhz mxx'.split(' ');
  const signs='水火风土',months=[[3,7,11],[4,8,12],[2,6,10],[1,5,9]];
  const H=3600000,Y=10*H,goal=16*Y,natural=n=>Number.isSafeInteger(n)&&n>=0;
  const indexOf=month=>months.findIndex(row=>row.includes(month));
  const gem='../dig_mine/assets/item/12.png',portrait=key=>'../../map/spirit/'+key+'.png';
  const food=k=>'../alchemy/assets/items/'+k.key+'.png';
  const dose=total=>Math.max(0,Math.min(Y,goal-total));
  function time(ms){
    if(!ms)return '0 秒';
    const hh=Math.floor(ms/H),mm=Math.floor(ms/60000)%60,ss=Math.floor(ms/1000)%60,part=ms%1000;
    return [hh&&hh+' 小时',mm&&mm+' 分',ss&&ss+' 秒',part&&part+' 毫秒'].filter(Boolean).join(' ');
  }
  function validOrder(b,account){
    if(!b||typeof b!=='object'||b.owner!==account||b.confirmed!==true||
       !['sameBrew','sameDrink'].includes(b.action)||typeof b.requestId!=='string'||
       !/^[a-zA-Z0-9_-]{12,80}$/.test(b.requestId)||!natural(b.server)||!natural(b.expectedRevision)||
       !natural(b.expectedLevel)||b.expectedLevel>=16||!natural(b.expectedInn)||!natural(b.expectedCredit)||
       !natural(b.expectedDose)||!b.expectedDose||b.expectedDose>Y||!natural(b.expectedStock)||b.expectedStock>16||
       !art.includes(b.companion)||b.item!==String(12055+indexOf(art.indexOf(b.companion)+1)))return false;
    if(b.action==='sameBrew'){
      if(typeof b.turns!=='string'||!/^[0-3]{5}$/.test(b.turns)||
         !('01230123'.includes(b.turns)||'03210321'.includes(b.turns)))return false;
    }else if(b.turns!==undefined)return false;
    const fields=['action','requestId','owner','server','companion','item','confirmed','turns',
      'expectedRevision','expectedLevel','expectedCredit','expectedInn','expectedDose','expectedStock'];
    return Object.keys(b).every(k=>fields.includes(k)||k==='check'&&b.check===true);
  }
  function valid(data,b){
    const {profile:p,growth:g,receipt:r}=data,a=g?.affinity,age=g?.age;
    const month=art.indexOf(p.personalSpirit)+1,i=indexOf(month);
    if(p.scene!=='treeHouse'||p.visitOwner||p.visitTeamId||p.inventory.gems!=null&&!Array.isArray(p.inventory.gems)||a?.v!==1||
       a.companion!==(art[month-1]||null)||a.month!==month||a.item!==(i<0?null:String(12055+i))||
       a.dose!==dose(age.total)||a.overflow!==Y-a.dose||!Array.isArray(a.shelf)||a.shelf.length!==4||
       !a.shelf.every(n=>natural(n)&&n<=16)||
       a.gemCount!==(p.inventory.gems||[]).filter(row=>Array.isArray(row)&&['12027','12'].includes(String(row[0]))).length)return false;
    if(!b)return !r;
    const brew=b.action==='sameBrew',delta=brew?1:-1;
    if(!validOrder(b,p.account)||!r||r.check!==undefined||!natural(r.at)||typeof data.replayed!=='boolean'||
       b.check&&!data.replayed||!Object.keys(b).every(k=>k==='check'||b[k]===r[k])||
       r.month!==art.indexOf(b.companion)+1||!natural(r.beforeMs)||r.expectedLevel!==Math.floor(r.beforeMs/Y)||
       r.expectedDose!==dose(r.beforeMs)||r.beforeMs<r.expectedInn+r.expectedCredit||
       !natural(r.materials)||!natural(r.gems)||r.spent!==(brew?5:0)||r.stones!==(brew?1:0)||
       r.materials<r.spent||r.gems<r.stones||r.after!==b.expectedStock+delta||!natural(r.after)||r.after>16||
       r.credit!==(brew?0:r.expectedDose)||r.overflow!==(brew?0:Y-r.credit)||r.afterMs!==r.beforeMs+r.credit||
       p.revision<=r.expectedRevision||age.credit<r.expectedCredit+r.credit||age.total<r.afterMs)return false;
    // A lost reply is checked against the original order, while the current
    // partner, station and counts may have changed after that order.
    return data.replayed||p.revision===r.expectedRevision+1&&p.server===r.server&&r.month===a.month&&
      a.shelf[i]===r.after&&a.gemCount===r.gems-r.stones&&g.kinds[i].quantity===r.materials-r.spent&&
      age.total===r.afterMs&&age.credit===r.expectedCredit+r.credit&&(age.inn||0)===r.expectedInn;
  }
  function start(verifyGrowth){
    const game=root.parent.BoxGame,account=root.parent.BoxAPI?.getProfile?.()?.account;
    const key='growth-affinity-v1:'+account;
    let unresolved=null,preview=null,mix=null;
    try{
      const entry=JSON.parse(root.sessionStorage?.getItem(key)||'null');
      if(validOrder(entry,account)&&entry.check===undefined)unresolved=entry;
    }catch{}
    function remember(b){
      unresolved=b;
      try{if(b)root.sessionStorage.setItem(key,JSON.stringify(b));else root.sessionStorage.removeItem(key);}catch{}
    }
    function draw(ctx){
      const {$,list,nav,el,button,source,body,note,go,refresh,redisplay,lookup,check}=ctx;
      const {profile:p,growth:{affinity:a,age,kinds},receipt:r}=source,i=indexOf(a.month),k=kinds[i],stock=a.shelf[i];
      function image(src,alt=''){const img=el('img');img.src=src;img.alt=alt;return img;}
      const back=()=>{mix=null;preview=null;redisplay();};
      const exit=()=>go();
      const speak=(b,where='')=>where+b.month+' 月伙伴 · '+signs[indexOf(b.month)]+'系';
      const actual=()=>a.dose?'本次增加 '+time(a.dose)+(a.overflow?'，超出 '+time(a.overflow)+'不计入':'，相当于一岁'):'已满 16 盒龄，停止调制与饮用';
      function finish(){
        button(nav,'回药架',back,'accept');
        if(!a.dose&&!source.growth.hasCard)button(nav,'去领证',()=>go('townHall','growth',true));
        button(nav,'返回场景',exit,'quiet');
      }
      document.body.className='affinity';
      $('title').textContent='魔法树屋 · 同系成长剂';
      $('rules').textContent='本机按交接图形与月中星座推定月份分组。每系最多存 16 瓶，和普通成长剂分开。';
      if(body){
        remember(null);mix=null;preview=null;
        const brew=r.action==='sameBrew',j=indexOf(r.month);
        $('title').textContent=(source.replayed?'原单已核对 · ':'')+(brew?'调制完成':'饮用完成');
        const ticket=el('article',null,'aff-ticket'),copy=el('section');
        ticket.append(image(portrait(r.companion)),copy);
        copy.append(el('h2',speak(r,'第 '+r.server+' 站　')),
          el('b',brew?'用掉 '+kinds[j].name+' 5 件、炫彩石 1 颗':'实际增加 '+time(r.credit)+(r.overflow?'，超出 '+time(r.overflow)+'不计入':'')),
          el('p',signs[j]+'系药剂　'+r.expectedStock+' → '+r.after+' 瓶'),
          el('p',brew?'已放入本人的同系药架。':'当时盒龄　'+r.expectedLevel+' → '+Math.floor(r.afterMs/Y)+' 岁'),
          el('small','原单尾号 '+r.requestId.slice(-8)+(source.replayed?'　只查原单，没有再扣。':'')));
        list.append(ticket);
        note('现在在第 '+p.server+' 站　'+(k?speak(a):'未选伙伴')+'　'+signs[j]+'系药架还有 '+a.shelf[j]+' 瓶。');
        finish();return;
      }
      if(unresolved){
        const month=art.indexOf(unresolved.companion)+1;
        list.append(el('p','第 '+unresolved.server+' 站的'+(unresolved.action==='sameBrew'?'调制':'饮用')+'单还没核对。\n'+
          speak({month})+'　尾号 '+unresolved.requestId.slice(-8),'check'));
        note('只核对原单，不会重新调制或饮用。');
        button(nav,'核对收据',()=>lookup(unresolved),'accept');button(nav,'返回场景',exit,'quiet');
        return;
      }
      const canBrew=!!k&&a.dose>0&&k.quantity>=5&&a.gemCount>0&&stock<16;
      const canDrink=!!k&&a.dose>0&&stock>0;
      function next(action){
        preview={action,turns:mix?.turns,companion:a.companion,revision:p.revision};
        refresh();
      }
      let changed=false;
      if(preview){
        const q=preview;preview=null;mix=null;
        const brew=q.action==='sameBrew';
        if(q.companion===a.companion&&q.revision===p.revision&&(brew?canBrew:canDrink)){
          const order={action:q.action,owner:p.account,server:p.server,companion:a.companion,item:k.id,
            expectedRevision:p.revision,expectedLevel:age.level,expectedCredit:age.credit,expectedInn:age.inn||0,
            expectedDose:a.dose,expectedStock:stock,confirmed:true,...(brew?{turns:q.turns}:{})};
          const message=brew?'用 '+k.name+' 5 件、炫彩石 1 颗调制 1 瓶？':'从药架饮用 1 瓶？';
          check(speak(a)+'　盒龄 '+age.level+' 岁\n'+message+'\n'+(brew?'若现在饮用，':'')+actual()+'。\n'+
            signs[i]+'系药架　'+stock+' → '+(stock+(brew?1:-1))+' 瓶',order,
            brew?'确认才扣料，调好后自己决定何时喝。':'确认才扣药。已结算的住宿时长计入盒龄，药剂最多补到 16 岁。');
          return;
        }
        changed=true;
      }
      if(mix&&(mix.companion!==a.companion||mix.revision!==p.revision||!canBrew)){changed=true;mix=null;}
      if(mix){
        $('title').textContent='药盆 · 搅出一瓶'+signs[i]+'系成长剂';
        const table=el('div',null,'aff-table'),recipe=el('section',null,'aff-recipe');
        const bowl=el('section',null,'aff-bowl ink-'+i),steps=mix.turns.length;
        table.append(recipe,bowl);list.append(table);
        recipe.append(el('h2',speak(a)),el('p','备好 '+k.name+' 5 件 · 炫彩石 1 颗'));
        const ingredients=el('div',null,'aff-pair');
        ingredients.append(image(food(k),k.name),el('b','＋'),image(gem,'炫彩石'));
        recipe.append(ingredients);
        button(recipe,mix.stone?'已放炫彩石':'放入炫彩石',()=>{mix.stone=true;redisplay();},'accept',mix.stone);
        const centre=el('div',null,'aff-center');
        centre.append(el('b',!mix.stone?'等炫彩石':!steps?'任选起点':steps===5?'搅好了':'已走 '+(steps-1)+' / 4'),
          el('small',steps===5?'一圈完成':steps>1&&((+mix.turns[1]-+mix.turns[0]+4)%4===3)?'逆时针':steps>1?'顺时针':'沿着盆边'));
        bowl.append(centre);
        for(let j=0;j<4;j++){
          const used=mix.turns.includes(j),ok=steps<5&&(!steps||steps===1&&Math.abs(j-Number(mix.turns[0]))%2===1||
            steps>1&&j===(2*Number(mix.turns.at(-1))-Number(mix.turns.at(-2))+4)%4);
          const dot=button(bowl,used?'✓':'✦',()=>{
            if(!ok){note('顺着同一方向点相邻亮星，最后回到第一颗。刚才的进度还在。',true);return;}
            mix.turns+=j;redisplay();
          },'aff-dot at-'+j+(mix.stone&&ok?' lit':'')+(used?' used':''),!mix.stone||steps===5);
          dot.setAttribute('aria-label','上右下左'[j]+'方星点');
        }
        note(!mix.stone?'把炫彩石放进药盆，星点就会亮起来。':steps===5?'搅好一圈了！核对配方后再决定是否扣料。':
          steps?'沿同一个方向依次点亮相邻星点，绕一圈回到起点。':'点任意一颗亮星起步，顺时针或逆时针都可以。');
        button(nav,'核对配方',()=>next('sameBrew'),'accept',steps!==5);
        button(nav,'重新搅拌',()=>{mix.turns='';redisplay();},'quiet',!steps);
        button(nav,'取消调制',back,'quiet');
        $('rules').textContent='本机配方与搅拌步骤。点「确定」前不扣材料，也不会自动喝掉。';
        return;
      }
      const top=el('section',null,'aff-banner'),who=el('div'),clock=el('div');
      top.append(image(a.companion?portrait(a.companion):'../../UI/item/12044.svg'),who);
      who.append(el('b',k?speak(a):'先选一只个性精灵'),el('small',k?'换伙伴，原药按系保留':'任选月份，无需真实生日'));
      button(top,k?'换伙伴':'选伙伴',()=>game?.openCrystalBall?.(),k?'quiet':'accept');
      clock.append(el('b','盒龄 '+age.level+' 岁'),el('small',age.inn?'含住宿 '+time(age.inn):'在线 10 小时长一岁'));
      top.append(clock,image(gem),el('b','炫彩石 × '+a.gemCount));
      const tray=el('section',null,'aff-tray');
      list.append(top,tray);
      for(const [j,row] of kinds.entries()){
        const tile=el('section',null,'aff-tile ink-'+j+(i===j?' current':''));
        const assets=el('div',null,'aff-icons');
        assets.append(image(food(row)),image('../../UI/item/'+row.potion+'.svg'));
        tile.append(el('b',signs[j]+'系　'+months[j].join('·')+' 月'),assets,
          el('small',row.name+' × '+row.quantity+'　药架 '+a.shelf[j]+' 瓶'));
        const label=!a.dose?'已满 16 岁':i!==j?'需'+signs[j]+'系伙伴':stock>=16?'药架已满':
          row.quantity<5?'缺 '+(5-row.quantity)+' 件'+row.name:!a.gemCount?'缺炫彩石':'选'+row.name;
        button(tile,label,()=>{mix={companion:a.companion,revision:p.revision,stone:false,turns:''};redisplay();},
          i===j?'accept':'quiet',i!==j||!canBrew);
        tray.append(tile);
      }
      note(changed?'伙伴、进度或背包变了，本次未扣。请按新药架重选。':
        !a.dose?'已满 16 盒龄，余药仍在架上。可以去议事厅领证。':
          !k?'去水晶球选月份，按个性精灵的系别来调药。已选伙伴即使收回也有效。':
          '本机配方　'+k.name+' 5 件 ＋ 炫彩石 1 颗　调好后在这里饮用。\n'+actual()+'，最多补到 16 岁。',changed);
      if(a.dose)button(nav,k?'饮用'+signs[i]+'系药剂':'未选伙伴',()=>next('sameDrink'),'accept',!canDrink);
      else button(nav,source.growth.hasCard?'看身份证':'去领证',()=>source.growth.hasCard?game?.openGrowth?.('card'):go('townHall','growth',true),'accept');
      button(nav,'去捕捉',()=>go('blackHole','growth',true));
      button(nav,'找炫彩石',()=>go('mine','growth',true));
      button(nav,'普通配方',()=>game?.openGrowth?.('lab'),'quiet');
      button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',exit,'quiet');
    }
    root.BoxCounter({path:'/api/growth',draw,
      verify:(data,b,same)=>verifyGrowth(data,undefined,same)&&valid(data,b),
      watch:p=>[p.personalSpirit,p.inventory?.items,p.inventory?.gems,p.revision],
      onLoad:b=>{if(b&&!b.check)remember(b);},
      onReject:(e,b)=>{
        preview=null;mix=null;
        if(b&&e.status>=400&&e.status<500&&(!b.check||['AFFINITY_MISSING','AFFINITY_CONFLICT','AFFINITY_FIELDS'].includes(e.code)))remember(null);
      },
      receiptCheck:b=>({body:{...b,check:true},note:'结果待确认，只查这一单，不会重新调制或饮用。'})
    });
  }
  root.BoxGrowthAffinity={start};
})(window);
