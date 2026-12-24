(function(root){
  'use strict';
  const id='10357',name='欢乐圣诞帽',day=86400000,zone=28800000;
  const valid=n=>Number.isSafeInteger(n)&&n>0;
  function calendar(t){
    const d=new Date(t+zone),year=d.getUTCFullYear()-(d.getUTCMonth()===0?1:0);
    const first=Date.UTC(year,11,20)/day,last=Date.UTC(year+1,0,9)/day,n=Math.floor((t+zone)/day);
    return year>=2012&&n>=first&&n<=last?{season:year,first,last}:null;
  }
  function claim(r,t){
    return !!r&&typeof r.id==='string'&&!!r.id&&r.action==='claim'&&r.item===id&&valid(r.server)&&
      typeof r.requestId==='string'&&!!r.requestId&&valid(r.at)&&r.at<=t&&valid(r.season)&&calendar(r.at)?.season===r.season;
  }
  const materials=[['60034','小彩虹'],['60033','毛绒球'],['60035','金丝球']];
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  function supplies(s){
    const v=s.supplies;
    if(!s.window)return v===null;
    return !!v&&v.limit===3&&natural(v.today)&&v.today<=v.limit&&natural(v.earned)&&v.earned>=v.today&&
      v.earned<=(s.day-s.window.first)*3+v.today&&materials.every(([id])=>v.counts?.[id]===v.earned);
  }
  function verify({profile:p,tree:s,serverTime:t,receipt:r,replayed},q){
    if(!s||!valid(t)||p?.scene!=='1'||p.visitOwner||p.visitTeamId!=null||
       s.account!==p.account||s.server!==p.server||s.scene!==p.scene||!valid(p.server)||
       s.day!==Math.floor((t+zone)/day)||s.item!==id||s.name!==name||typeof s.listed!=='boolean'||
       !Array.isArray(p.inventory?.caps)||s.owned!==p.inventory.caps.some(v=>Array.isArray(v)&&String(v[0])===id)||
       s.wearing!==(s.owned&&p.outfit?.hat===id)||s.claim!==null&&!claim(s.claim,t))return false;
    const span=calendar(t);
    if(span?['season','first','last'].some(k=>s.window?.[k]!==span[k]):s.window!==null)return false;
    if(!supplies(s))return false;
    if(!q)return !r;
    return typeof replayed==='boolean'&&q.action==='claim'&&q.item===id&&q.confirmed===true&&
      claim(r,t)&&q.season===r.season&&q.server===s.server&&q.server===r.server&&q.requestId===r.requestId&&
      ['id','action','requestId','at','item','server','season'].every(k=>s.claim?.[k]===r[k])&&
      (replayed||s.owned&&!s.listed&&r.at===t&&p.inventory.caps.some(v=>v[0]===id&&v[1]===name&&v[4]==='station-tree-v1'));
  }
  let update;
  const earned=()=>update?.();
  root.parent.addEventListener('box:stockings',earned);
  root.addEventListener('pagehide',()=>root.parent.removeEventListener('box:stockings',earned));
  function draw({source,list,nav,note,el,button,check,go,refresh,poll}){
    const {tree:s,replayed}=source;
    const view=el('section',null,'glade'),card=el('section',null,'hat-card');
    view.append(el('i',null,'tree-art'),el('strong','双诞嘉年华'));
    const state=s.wearing?'正在佩戴':s.owned?'已放入背包':s.listed?'市场托管中':s.claim?'已领取':s.window?'免费领取':'活动预告';
    const label=el('div',null,'ribbon');
    label.append(el('b',name),el('span',state));
    card.append(label,el('i',null,'hat-art'),el('p',s.owned?'公民背包 → 盒帽 → 欢乐圣诞帽':'这顶帽子和车站旧牌上的圣诞帽各有一顶。'));
    if(s.owned){
      button(card,'去背包看帽子',()=>go(id,'stationTree',true),'accept');
    }else if(s.listed||s.claim){
      card.append(el('strong',s.listed?'请先去市场取回盒帽。':'这份礼物已经领过了。'));
    }else if(s.window){
      button(card,'免费领取欢乐圣诞帽',()=>check('要把欢乐圣诞帽放进公民背包吗？',
        {action:'claim',item:id,season:s.window.season,server:s.server,confirmed:true},
        '免费领取一顶。原来的装扮会保留。'),'accept');
    }else{
      card.append(el('strong','12 月 20 日起可领取'));
    }
    const v=s.supplies;
    update=()=>poll(data=>data.tree.supplies?.earned!==v?.earned||data.tree.day!==s.day);
    if(v){
      card.className+=' in-season';
      const row=el('div',null,'threads');
      for(const [id,label] of materials)row.append(el('span',label+' ×'+v.counts[id]));
      card.append(el('b','编织材料　·　今日已收 '+v.today+' / '+v.limit+' 次','progress'),row);
    }
    list.append(view,card);
    note(replayed?'已核对原收据，没有重复发帽。':s.wearing&&v?
      (v.today===v.limit?'今天的材料收齐了，明天还可以跟伙伴一起过圣诞。':'点同场的小盒子，选「圣诞快乐」。对方同意后，两人都能收到三种材料。'):
      s.owned?(s.window?'去背包戴好帽子，再点同场的小盒子邀请过圣诞。':'帽子保存在盒帽栏里，过了节也能戴。'):
      s.window?'选好后再确认，不会扣除盒币或盒晶。':'圣诞树会在每年 12 月 20 日迎来新一季。');
    if(s.window)button(nav,'回家许愿',()=>go('home','stationTree',true),'apple');
    button(nav,'刷新记录',()=>refresh(),'quiet');
    button(nav,'返回车站',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/station-tree',draw,verify,watch:p=>[p.inventory?.caps,p.outfit?.hat]});
})(window);
