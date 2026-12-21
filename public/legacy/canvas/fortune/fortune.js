(function(root){
  'use strict';
  let last=false,machine=false;
  const gifts={wealth:'财神红包',blessing:'福神红包',nian:'年兽来袭'};
  const packet={wealth:[2,4],blessing:[6,1]};
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  const valid=rows=>Array.isArray(rows)&&rows.length<=5&&rows.every((p,i)=>p?.rank===i+1&&
    (p.hidden===true?Object.keys(p).length===2:typeof p.mine==='boolean'&&typeof p.name==='string'&&natural(p.points)&&p.points>0));
  function verify({fortune:v,receipt:r,replayed},body,same){
    if(!same(v)||![v.day,v.period,v.level,v.total,v.weekly,v.today,v.dailyLimit].every(natural)||
       v.day-v.period<0||v.day-v.period>6||v.today>v.dailyLimit||v.total<v.weekly||
       !/^[a-f0-9]{32}$/.test(v.ticket)||!valid(v.current)||!valid(v.last)||!Array.isArray(v.awards)||
       v.awards.length!==(v.last.some(p=>p.mine)?7:6)||!v.awards.every((p,i)=>p&&
       typeof p.eligible==='boolean'&&typeof p.claimed==='boolean'&&[p.bands,p.orders].every(n=>natural(n)&&n>0)&&
       (i<6?p.id==='level:'+p.level&&natural(p.level)&&natural(p.points)&&p.eligible===(v.level>=p.level&&v.total>=p.points):
        p.id==='week:'+(v.period-7)&&p.rank===v.last.find(x=>x.mine)?.rank&&p.eligible)))return false;
    const c=v.capsules;
    if(c?.price!==3||![v.nian,c.draws,c.balance,c.wealth,c.blessing].every(natural)||c.wealth+c.blessing>c.draws)return false;
    if(!body)return !r;
    if(!r||r.ticket!==body.ticket||r.id!==body.id||r.server!==v.server||r.scene!==v.scene||!natural(r.day)||r.day>v.day)return false;
    if(body.action==='spin')return r.id==='capsule'&&r.spent===3&&natural(r.serial)&&r.serial>0&&
      natural(r.balance)&&Object.hasOwn(gifts,r.gift)&&r.serial<=c.draws&&
      (replayed===true||r.serial===c.draws&&r.balance===c.balance&&(r.gift==='nian'?v.nian>0:c[r.gift]>0));
    if(body.action==='unwrap')return Object.hasOwn(packet,r.id)&&r.bands===packet[r.id][0]&&r.orders===packet[r.id][1]&&
      natural(r.left)&&(replayed===true||c[r.id]===r.left);
    const prize=v.awards.find(p=>p.id===body.id);
    return [r.bands,r.orders].every(n=>natural(n)&&n>0)&&
      (prize?prize.claimed&&r.bands===prize.bands&&r.orders===prize.orders:replayed===true&&r.day<v.period);
  }
  const loot=p=>'橡皮筋 ×'+p.bands+'　密令 ×'+p.orders;
  function drawMachine({source:{fortune:v,receipt:r,replayed},list,nav,note,button,el,go,check,refresh,redisplay}){
    const c=v.capsules,result=r?.action==='spin',slot=el('section','',result?'capsule turning':'capsule');
    slot.append(el('strong','扭蛋币 ×'+c.balance));
    const roll=()=>check('花 3 枚扭蛋币，转动一次隐卫扭蛋机？\n当前 '+c.balance+' 枚　·　转动后 '+(c.balance-3)+' 枚',
      {action:'spin',id:'capsule',ticket:v.ticket},'只用扭蛋币，不消耗盒币、盒晶或运气点。');
    button(slot,c.balance<3?'还差 '+(3-c.balance)+' 枚':'扭一次 · 3 枚',roll,'crank',c.balance<3);
    const book=el('section','','folio packets');
    book.append(el('h2','隐卫扭蛋机　·　累计 '+c.draws+' 次'));
    for(const id of Object.keys(packet)){
      const row=el('div','','parcel '+id),details=el('section');
      const [bands,orders]=packet[id],name=gifts[id],contents=loot({bands,orders});
      details.append(el('b',name+' ×'+c[id]),el('p',contents));
      row.append(el('i',id==='wealth'?'财':'福'),details);
      const open=()=>check('拆开一个'+name+'？\n'+contents,{action:'unwrap',id,ticket:v.ticket},'道具放入隐卫背包。');
      button(row,'拆开',open,c[id]?'accept':'quiet',!c[id]).setAttribute('aria-label','拆开'+name);
      book.append(row);
    }
    const row=el('div','','parcel nian'),details=el('section');
    details.append(el('b','年兽来袭 ×'+v.nian),el('p','击退年兽得 3 运气，有机会掉面具。'));
    row.append(el('i'),details);
    button(row,'迎战',()=>go('nian','fortune',true),v.nian?'accept':'quiet',!v.nian);
    book.append(row,el('p','重温版概率：财神红包 40% · 福神红包 40% · 年兽 20%','caption'));
    list.append(slot,book);
    const history=replayed||r?.day<v.day?'上次收据：':'';
    note(result?history+'第 '+r.serial+' 次扭蛋 · '+(r.gift==='nian'?'遇到年兽！可立即迎战，也能留到以后。':'抽到了'+gifts[r.gift]+'！点右边的「拆开」查看。'):
      r?.action==='unwrap'?history+'拆开'+gifts[r.id]+'，获得 '+loot(r):
      '每场计分的副本或好友战获得 1 枚扭蛋币，每天最多 6 枚。\n扭蛋币和红包可以攒着用，换服、跨周不清零。');
    button(nav,'返回运气榜',()=>{machine=false;redisplay();});
    button(nav,'探险副本',()=>go('trail','fortune',true));
    button(nav,'好友对战',()=>go('duels','fortune',true));
    button(nav,'刷新',refresh,'quiet');button(nav,'关闭',()=>go(),'quiet');
  }
  function draw(ui){
    const {source:{fortune:v,receipt:r},list,nav,note,button,el,go,check,refresh,redisplay}=ui;
    if(machine)return drawMachine(ui);
    const book=el('section','','folio'),prizes=el('section','','folio');
    const tabs=el('div','','switch'),rank=last?v.last:v.current;
    book.append(el('h2','运气排行榜'),tabs);
    for(const prev of [false,true]){
      const b=button(tabs,prev?'上周':'本周',()=>{last=prev;redisplay();},prev===last?'':'quiet');
      b.setAttribute('aria-pressed',String(last===prev));
    }
    if(!rank.length)book.append(el('p',last?'上周还没有排名。':'本周第一位幸运隐卫会是谁？','empty'));
    for(const p of rank){
      const row=el('div','','entry'+(p.mine?' mine':'')+(p.rank<=3?' lead':''));
      const name=el('span',p.hidden?'已隐藏':p.name+(p.mine?'（我）':''));
      name.title=name.textContent;
      row.append(el('i',p.rank),name,el('b',p.hidden?'—':p.points+' 点'));book.append(row);
    }
    book.append(el('p','我的本周运气点：'+v.weekly+'　今日计分：'+v.today+'/'+v.dailyLimit,'caption'));
    prizes.append(el('h2',v.level?'隐卫 '+v.level+' 级　·　累计 '+v.total+' 运气点':'运气等级大礼包'));
    for(const p of [...v.awards].sort((a,b)=>Number(!!b.rank)-Number(!!a.rank))){
      const week=!!p.rank,row=el('div','','award'+(week?' week':''));
      const name=week?'上周第 '+p.rank+' 名':p.level+' 级';
      const needs=el('b',name);if(!week)needs.append(el('small','  /  '+p.points+' 点'));
      row.append(needs,el('span',loot(p)));
      const take=()=>check('领取「'+name+'礼包」吗？\n'+loot(p),{action:'claim',id:p.id,ticket:v.ticket},'领取不会扣除运气点。');
      const label=p.claimed?'已领取':p.eligible?'领礼包':'未达成';
      button(row,label,take,p.eligible&&!p.claimed?'accept':'quiet',p.claimed||!p.eligible)
        .setAttribute('aria-label',(p.eligible&&!p.claimed?'领取':label)+' '+name+'礼包');
      prizes.append(row);
    }
    if(v.awards.length===6)prizes.append(el('p','等级礼包各领一次，运气点跨周累计。','caption'));
    list.append(book,prizes);
    note(r?.action==='claim'?(r.day===v.day?'已放入隐卫背包：':'历史收据：')+loot(r):
      !v.level?'先去密道找铁甲守卫，登记成为隐卫后再来吧！':
      '好友对战、好友切磋或挑战副本：每天前 '+v.dailyLimit+' 场胜得 2 点，平或负得 1 点。\n同一好友每天只计一场，守卫和退出不计分。副本几率遇年兽，完成悬赏必遇！');
    const trip=key=>()=>go(key,'fortune',true);
    if(!v.level)button(nav,'前往密道',trip('guard'),'accept');
    else{
      button(nav,'扭蛋机 · '+v.capsules.balance+' 币',()=>{machine=true;redisplay();},'capsule-tab');
      button(nav,'好友对战',trip('duels'));
      button(nav,'道场切磋',trip('sparring'));
      button(nav,'探险副本',trip('trail'));
      if(v.nian)button(nav,'年兽来袭 ×'+v.nian,trip('nian'),'accept');
      button(nav,'怪物悬赏令',()=>go('desk','bounty',true));
    }
    button(nav,'刷新',refresh,'quiet');button(nav,'关闭',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/fortune',draw,verify,changes:()=>false});
})(window);
