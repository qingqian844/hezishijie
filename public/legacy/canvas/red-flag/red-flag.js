(function(root){
  'use strict';
  const stages=['翻山越岭','守住阵地','热气腾腾','传递心意'];
  const games=[
    ['digTreasure','雪山挖宝','冰淇淋雪山','canvas/digTreasure/UI/player.png','避开地雷，挖到宝物。'],
    ['zuma','赛特的魔球','金字塔','UI/item/12044.svg','打出小球，凑齐三颗同色球。'],
    ['antguard','灭蚁小卫士','白蚁窝','canvas/antguard/images/hero_full.png','跳上光桥，赶走白蚁。'],
    ['tetris','俄罗斯方块','游戏大棚','map/npc/niannian.png','至少消掉一行，再正常结算。'],
    ['catchbaozi','接包子','包子铺','map/npc/baoyilong.png','接住包子，等这一局结束。'],
    ['jiaozi','食神饺子会','农舍','map/npc/gourmand.png','包好饺子，凑齐一盘上桌。'],
    ['supperzzle','快餐碰碰碰','咖啡馆2楼','canvas/supperzzle/img/uni/0.png','移动食物，连起三个相同的。'],
    ['mailhelper','邮局小帮手','邮局','map/npc/emeimei.png','把贴纸放在对应的位置上。']
  ];
  const keys=games.map(g=>g[0]);
  function verify({book:b,profile:p,receipt:r,replayed},body,same){
    if(!same(b)||!Number.isInteger(b.step)||b.step<0||b.step>4||!Array.isArray(b.cleared)||
      typeof b.ticket!=='string'||!/^[a-f0-9]{32}$/.test(b.ticket)||
      ![b.accepted,b.delivered,b.medal].every(v=>typeof v==='boolean'))return false;
    const done=b.cleared;
    if((!b.accepted&&done.length)||(b.delivered&&(b.step!==4||!b.medal))||
      b.step!==Math.floor(done.length/2)||done.length>8||new Set(done).size!==done.length||
      done.some(k=>!keys.includes(k)||keys.indexOf(k)>=b.step*2+2)||
      keys.slice(0,2*b.step).some(k=>!done.includes(k)))return false;
    const owned=Array.isArray(p.inventory.medals)&&p.inventory.medals.some(v=>(Array.isArray(v)?v[0]:v)==='red-flag');
    if(owned!==b.medal)return false;
    if(!body)return !r;
    if(typeof replayed!=='boolean'||r.after!==b.ticket||r.ticket!==body.ticket||!b.accepted||
      typeof r.changed!=='boolean'||r.after===r.ticket)return false;
    return body.action==='join'?b.scene==='1'&&done.length===0&&!r.changed:
      body.action==='deliver'&&b.scene==='townHall'&&b.delivered;
  }
  function draw({source,el,button,nav,note,list,go,send,refresh,check,$}){
    const {book:b}=source,{ticket,account,server,scene}=b;
    const move=destination=>root.parent.postMessage({
      type:'box-world:journey-go',rule:'red-flag',target:{account,server,scene},destination
    },location.origin);
    const image=path=>{const img=el('img');img.src=path;img.alt='';return img;};
    const first=!b.accepted,last=b.step===4;
    $('title').textContent=first?'市长来信 · 寻找遗失的国旗':'红旗小卫士宝典';
    list.className=first?'opening':last?'finale':'playing';
    if(!first){
      const strip=el('ol',null,'route');
      for(const [i,name] of stages.entries()){
        const won=i<b.step,now=i===b.step;
        const cell=el('li',null,won?'won':now?'current':'waiting');
        const count=b.cleared.filter(k=>Math.floor(keys.indexOf(k)/2)===i).length;
        cell.append(el('b',won?'✓':String(i+1)),el('strong',name),el('span',won?'已得旗':now?count+' / 2':'未解锁'));
        strip.append(cell);
      }
      list.append(strip);
    }
    if(first||last){
      const letter=el('article',null,'letter');
      const body=el('div'),award=b.delivered;
      letter.append(image(award?'../medals/red-flag.svg':'../../map/npc/mayor.png'),body);
      body.append(el('small',first?'国庆旧事　/　中央车站':award?'荣誉墙　/　已收藏':'最后一步　/　议事厅'),
        el('h2',first?'小盒子，能帮我个忙吗？':award?'红旗小卫士勋章':'四面小红旗都找齐啦！'),
        el('p',first?'盒子广场上的国旗不见了！当年约好在十月七日下午四点升旗，可不能让大家空手而归。':award?
          '多亏你带回这些小红旗，广场又可以升旗了。快去荣誉墙戴上勋章，给大家看看吧！':
          '请把小红旗带回议事厅，交给巴拉布市长。市长正等着为你颁发红旗小卫士勋章。'));
      if(first)body.append(el('p','走过四关，每关完成两项游戏，就能找回一面小红旗。集齐后，请到议事厅找我。'));
      body.append(el('strong','—— 巴拉布市长'));
      list.append(letter);
    }else{
      const row=el('div',null,'pair');
      for(const [key,label,place,src,how] of games.slice(b.step*2,b.step*2+2)){
        const cleared=b.cleared.includes(key),card=el('article',null,cleared?'game done':'game');
        card.append(image('../../'+src),el('small',place),el('h2',label),el('p',how));
        if(cleared)card.append(el('strong','✓ 已完成'));
        else button(card,'去玩'+label,()=>move(key),'accept');
        row.append(card);
      }
      list.append(row);
    }
    button(nav,'合上宝典',()=>go(),'quiet');
    button(nav,'刷新进度',refresh);
    if(first){
      const here=scene==='1';
      note(here?'从这里报名，第一关是「翻山越岭」。活动常驻，不用等待升旗时间。':'先到中央车站读信报名。到站后再点「立刻行动」。');
      button(nav,here?'立刻行动':'去中央车站',()=>here?send({action:'join',ticket}):move('station'),'accept');
    }else if(b.delivered){
      note('四关全过 · 小红旗已交还，勋章已收入荣誉墙。');
      button(nav,'去荣誉墙',()=>move('wall'),'accept');
    }else if(last){
      const here=scene==='townHall';
      note(here?'小红旗 4 / 4 · 交旗后勋章自动收入荣誉墙。':'小红旗 4 / 4 · 到议事厅，选市长的「红旗小卫士」。');
      button(nav,here?'交给市长':'去找巴拉布市长',()=>here?
        check('将四面小红旗交给巴拉布市长吗？',{action:'deliver',ticket},'只交本次任务的旗，不扣盒币或背包物品。'):
        move('mayor'),'accept');
    }else note('小红旗 '+b.step+' / 4 · 两项任选先后。得分大于 0，等结算成功再退出，自动回到宝典。');
  }
  root.BoxCounter({path:'/api/red-flag',verify,draw,watch:p=>p.inventory?.medals,changes:d=>d.receipt.changed});
})(window);
