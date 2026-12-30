import {levels,course,replay,dirs} from './training.mjs?v=video-175';
(function(root){
  'use strict';
  const path='/api/whisper',digits=/^[1-9]$/,keyMap={ArrowLeft:'l',ArrowRight:'r',ArrowDown:'d',ArrowUp:'u'};
  const stock=(p,id)=>p.inventory.items.some(row=>Array.isArray(row)&&String(row[1])===id&&
    (row[3]===undefined||Number.isSafeInteger(row[3])&&row[3]>0&&row[3]<=1_000_000));
  const names={'10193':'红卫队帽','10194':'蓝卫队帽','10066':'密语行动'};
  const colors=['10193','10194'];
  function checkGear(profile,camp){
    const {gear}=camp,caps=profile.inventory?.caps;
    if(!Array.isArray(caps)||!gear||!Array.isArray(gear.owned)||!Number.isSafeInteger(gear.version)||
      gear.version<0||!['locked','ready','claimed','owned'].includes(gear.special))return false;
    const loan=r=>Array.isArray(r)&&colors.includes(r[0])&&r[4]==='whisper-rental-v1';
    const row=caps.find(loan);
    if(row?gear.lease?.id!==row[0]||!Number.isSafeInteger(row[3])||gear.lease.expiresAt!==row[3]:gear.lease!==null)return false;
    return Object.keys(names).every(id=>gear.owned.includes(id)===caps.some(
      r=>Array.isArray(r)&&String(r[0])===id&&!loan(r)))&&
      (gear.special==='owned')===gear.owned.includes('10066')&&(gear.special!=='ready'||camp.unlocked);
  }
  function verify({profile,camp,receipt},body,same){
    if(!same(camp)||!checkGear(profile,camp)||!Array.isArray(camp.codes)||camp.codes.length!==levels.length||
      !camp.codes.every(n=>n===null||typeof n==='string'&&digits.test(n))||
      !/^[a-f0-9]{32}$/.test(camp.ticket)||camp.owned!==stock(profile,'16024')||
      camp.ball!==stock(profile,'12121')||typeof camp.unlocked!=='boolean'||
      camp.unlocked&&camp.codes.includes(null))return false;
    if(!body)return !receipt;
    if(!camp.owned||!receipt||typeof receipt.changed!=='boolean'||body.ticket!==camp.ticket||
      Object.keys(body).some(k=>body[k]!==receipt[k]))return false;
    if(body.action==='map')return true;
    if(body.action==='gear')return receipt.changed&&camp.gear.version===body.version+1;
    if(body.action==='solve')return !receipt.changed&&replay(body.id,body.moves)?.won&&
      receipt.digit===camp.codes[levels.indexOf(course(body.id))];
    return body.action==='unlock'&&receipt.correct===(body.code===camp.codes.join(''))&&
      (!receipt.correct||camp.unlocked)&&(!receipt.changed||receipt.correct);
  }
  let controls={};
  root.addEventListener('keydown',event=>{
    const b=controls[keyMap[event.key]];
    if(!b?.isConnected||event.altKey||event.ctrlKey||event.metaKey)return;
    event.preventDefault();if(!event.repeat)b.click();
  });
  function draw({$,source:{camp,receipt,replayed},body,list,nav,note,button,el,go,send,check}){
    const {codes,ticket}=camp,ready=codes.every(Boolean);
    function page(title,cls){
      controls={};list.className=cls;list.replaceChildren();nav.replaceChildren();
      $('title').textContent=title;
    }
    function back(){
      button(nav,'行动地图',()=>map(),'quiet');button(nav,'离开训练营',()=>go(),'quiet');
    }
    function safe(){
      page('黑色密码箱','safe');
      const box=el('div',null,'case'),row=el('div',null,'wheels'),pad=el('div',null,'pad');
      box.append(row);list.append(box,pad);
      let value='';
      const keys=[];
      for(const n of '123456789')keys.push(button(pad,n,()=>{value+=n;update();}));
      const del=button(nav,'退一位',()=>{value=value.slice(0,-1);update();},'quiet');
      const open=button(nav,'打开密码箱',()=>send({action:'unlock',code:value,ticket}),'accept');
      back();
      function update(){
        row.replaceChildren(...[0,1,2].map(i=>el('b',value[i]||'–')));
        open.disabled=value.length!==3;del.disabled=!value;
        for(const key of keys)key.disabled=value.length===3;
      }
      note('按地图从左到右的顺序输入三位密语：'+codes.join(' · '));
      update();
    }
    function locker(){
      page('密语行动 · 行动装备','map locker');
      const {gear}=camp,{version,lease,special}=gear,previous=lease?.id||'';
      function request(hatId){
        const perm=hatId==='10066',name=names[hatId];
        const copy=!hatId?'要归还'+names[previous]+'吗？':perm?'免费领取并戴上密语行动特别装备？':
          previous?'换上'+name+'？原来的队帽将归还，时间不延长。':'免费领取并戴上'+name+'？30 分钟后自动归还。';
        list.className='';check(copy,{action:'gear',ticket,hatId,version,previous},
          perm?'特装可永久保留，不会归还或续时已有的队帽。':'只归还临时队帽，不扣盒币。');
      }
      for(const id of [...colors,'10066']){
        const name=names[id],perm=id==='10066',card=el('article',null,'gear-'+id);
        const mine=gear.owned.includes(id),current=id===previous;
        const label=perm?'领取特别装备':mine?'背包里已有':current?'已领用':(previous?'换':'领')+name;
        const tip=perm?({ready:'免费永久领取',locked:'开箱后可领',owned:'已放入背包',claimed:'已领取'})[special]:
          (current?'领用中':mine?'保留原帽':'免费 · 限时');
        card.append(el('strong',perm?'密语行动特别装备':name),el('div',null,'gear-icon'),el('b',tip,'stamp'));
        button(card,label,()=>request(id),'',perm?special!=='ready':current||mine);
        list.append(card);
      }
      if(previous)button(nav,'归还队帽',()=>request(''));
      back();
      const toast=body?.action==='gear'?(replayed?'已核对领用记录，以当前状态为准。':
        receipt.hatId?'已戴上'+names[receipt.hatId]+'。':'已归还队帽。'):'';
      note(toast+(lease?names[previous]+' · '+new Date(lease.expiresAt).toLocaleString('zh-CN',{hour12:false})+' 到期归还，换帽不延长。':
        '任选一顶借用 30 分钟，到期自动归还。换帽不改变盗梦危机的报名。'));
    }
    function map(message){
      page('密语行动 · 训练营','map');
      for(const [i,level] of levels.entries()){
        const card=el('article',null,level.theme);
        card.append(el('strong','第 '+(i+1)+' 关 · '+level.short),
          el('div',null,'scene'),el('b',codes[i]?'密语  '+codes[i]:'密语  ？','stamp'));
        button(card,level.name,()=>train(level,''),codes[i]?'quiet':'');
        list.append(card);
      }
      button(nav,'行动装备',locker);
      button(nav,'盗梦危机',()=>go('open','dreamWar',true),'war');
      button(nav,'最佳密语拍档',()=>go('gamehall','partner'));
      if(!camp.unlocked)button(nav,'黑色密码箱',safe,'accept',!ready);
      else if(camp.ball)button(nav,'去找七大大',()=>go('volcano','whisper'),'accept');
      button(nav,'离开训练营',()=>go(),'quiet');
      const status=camp.unlocked?(camp.ball?'已开箱 · 密语魔法球可到火焰山找七大大卖 10 盒币。':'已开箱 · 再练习不会重复发放魔法球。'):
        ready?'密语收齐了！按三关顺序打开黑色密码箱。':'已收集 '+codes.filter(Boolean).length+' / 3 位密语，每过一关记一位。';
      note((message?message+'\n':'')+status);
    }
    function train(level,moves){
      const {id,theme,cells,tip}=level,s=replay(id,moves),sky=theme==='sky';
      page('密语行动 · '+level.name,'play '+theme);
      const area=el('div',null,'grid'),aside=el('div',null,'tools'),arrows=el('div',null,'arrows');
      const token={F:['油','油箱'],K:['钥','钥匙'],D:[s.unlocked?'开':'门','铁门'],B:['瓶','漂流瓶'],P:['友','同伴'],
        E:[sky?'降':theme==='water'?'岸':'出',sky?'跑道':theme==='water'?'码头':'出口']};
      for(const [y,line] of cells.entries())for(const [x,c] of Array.from(line).entries()){
        const here=x===s.x&&y===s.y,trail=s.trail.some(([a,b])=>a===x&&b===y);
        const symbol=s.collected.includes(x+','+y)?null:token[c];
        const cls=c==='#'?'block':symbol?'site '+c:trail?'trail':'';
        const cell=el('span',here?null:symbol?.[0],here?'actor'+(s.lost?' lost':''):cls);
        if(symbol||here)cell.title=here?'你在这里':symbol[1];
        area.append(cell);
      }
      const mark=sky?'油量 '+s.fuel:theme==='water'?(s.cargo?'已捞到漂流瓶':'寻找漂流瓶'):
        s.cargo?'带同伴到出口':s.unlocked?'已开门 · 找同伴':'寻找钥匙';
      aside.append(el('b',mark),el('small','已走 '+moves.length+' 步 · 最多 '+(sky?9:64)+' 步'),arrows);
      list.append(area,aside);
      const words=sky?{u:'↗ 爬升',r:'→ 平飞',d:'↘ 下降'}:{u:'↑ 上',r:'→ 右',d:'↓ 下',l:'← 左'};
      for(const k of Object.keys(dirs)){
        if(words[k])controls[k]=button(arrows,words[k],()=>train(level,moves+k),'dir-'+k,!replay(id,moves+k));
      }
      if(s.won)button(nav,'领取密语',()=>send({action:'solve',ticket,id,moves}),'accept');
      button(nav,'退一步',()=>train(level,moves.slice(0,-1)),'quiet',!moves);
      button(nav,'重新开始',()=>train(level,''),'',!moves);
      back();
      note(s.lost?(sky?'未能平稳降落，退一步调整航线吧！':'到达 64 步上限，退一步或重新开始。'):
        s.won?'训练完成！点“领取密语”记下这一位。':tip,s.lost);
      if(s.won)nav.querySelector('.accept')?.focus();
    }
    if(!camp.owned){
      page('黑色密码箱 · 密语行动','welcome');
      const rules=el('div',null,'intro');
      rules.append(el('b','箱子上有三道密码锁'),el('p','先拿走行动地图，再完成三项训练。密码记在地图上，随时能接着玩。'),
        el('strong','开箱奖品 · 密语魔法球'));
      list.append(el('div',null,'map-icon'),rules);
      button(nav,'领取行动地图',()=>send({action:'map',ticket}),'accept');
      button(nav,'返回密道',()=>go(),'quiet');note('免费领取一张，放在背包 → 道具 → 普通。');
      return;
    }
    if(body?.action==='gear')return locker();
    if(body?.action==='unlock'&&!receipt.correct){safe();note('密码不对。再试试 '+codes.join(' · ')+'，没有消耗道具。',true);return;}
    map(body?.action==='solve'?course(body.id).name+' · 密语是 '+receipt.digit+'。':
      body?.action==='map'?'行动地图已放进背包。':body?.action==='unlock'?'咔哒！密码正确。':'');
  }
  root.BoxCounter({path,draw,verify,changes:data=>data.receipt.changed,
    watch:p=>[stock(p,'16024'),stock(p,'12121'),p.inventory.caps?.filter(row=>Object.hasOwn(names,row[0]))]});
})(window);
