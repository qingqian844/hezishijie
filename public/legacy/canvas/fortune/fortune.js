(function(root){
  'use strict';
  let last=false;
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
    if(!body)return !r;
    const prize=v.awards.find(p=>p.id===body.id);
    return r?.ticket===body.ticket&&r.id===body.id&&r.server===v.server&&r.scene===v.scene&&
      natural(r.day)&&r.day<=v.day&&[r.bands,r.orders].every(n=>natural(n)&&n>0)&&
      (prize?prize.claimed&&r.bands===prize.bands&&r.orders===prize.orders:replayed===true&&r.day<v.period);
  }
  const loot=p=>'橡皮筋 ×'+p.bands+'　密令 ×'+p.orders;
  function draw({source:{fortune:v,receipt:r},list,nav,note,button,el,go,check,refresh,redisplay}){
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
    note(r?(r.day===v.day?'已放入隐卫背包：':'历史收据：')+loot(r):
      !v.level?'先去密道找铁甲守卫，登记成为隐卫后再来吧！':
      '好友对战、好友切磋或挑战副本：每天前 '+v.dailyLimit+' 场胜得 2 点，平或负得 1 点。\n同一好友每天只计一场，守卫和退出不计分。副本几率遇年兽，完成悬赏必遇！');
    const trip=key=>()=>go(key,'fortune',true);
    if(!v.level)button(nav,'前往密道',trip('guard'),'accept');
    else{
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
