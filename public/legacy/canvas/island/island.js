import {play,WIDTH,HEIGHT,replayOuting} from './board.mjs?v=video-137';

(function(root){
  'use strict';
  const places={beach:'海滩',dinosaur:'恐龙岛',tribe:'土著部落',forest:'恐龙丛林',stonehenge:'巨石阵',mouth:'龙嘴',termitarium:'白蚁窝',bank:'盒子银行'};
  const art={light:'../../UI/item/12097.svg',tide:'../../UI/item/12096.svg',bird:'../../UI/item/12082.svg',nest:'fly.svg',glue:'glue.svg',fruit:'fruit.svg'};
  const scenePages={termitarium:'shop',bank:'bank',dinosaur:'glue',tribe:'fruit',stonehenge:'score'};
  const rules='本地重建规则 · 每场胜利得一枚龙牙或土贝 · 选择阵营后胜利还为本服阵营加 1 分';
  let page=location.hash.slice(1),lastRound='',moves=[];
  const taskMatches=(d,b)=>{
    if(b?.action!=='fossil-accept'&&b?.action!=='fossil-cancel')return true;
    const f=d.island.journal.fossils.find(f=>f.piece===b.piece);
    if(!f||f.camp!==b.camp||d.island.server!==b.server||d.island.scene!=='stonehenge'||d.receipt.changed)return false;
    return d.replayed||d.island.camp===b.camp&&
      (b.action==='fossil-accept'?f.ticket===b.requestId:f.ticket===null);
  };
  const sameBody=(body,receipt)=>!body||Object.keys(body).every(k=>JSON.stringify(body[k])===JSON.stringify(receipt?.[k]));
  const wallet=root.parent.BoxCrystals,scope=wallet?.capture?.(),owner={};
  const coolHats=[
    ['10162','荷叶伞','../mall/assets/wear/10162.png'],
    ['ice','冰冰凉','../mall/assets/wear/ice.png'],
    ['10160','冰凉企鹅','../../assets/wear/video/10160.svg'],
    ['10161','冰凉西瓜','../../assets/wear/video/10161.svg']
  ];
  const sports=[
    ['10211','糖果沙包',140],['10056','橄榄先锋',500],['10013','南包王',600],
    ['10006','跑跑摩托',400],['10149','帅气小贝',249]
  ];
  const school=[
    ['10210','钢笔帽',140],['10209','疯狂卷笔刀',140],['10212','顶顶棒',140],
    ['10208','强力橡皮擦',140],['10168','铅笔帽',100]
  ];
  const girls=[
    ['10065','小甜甜',300],['10052','红粉佳人',600],['10049','小红阿拉',400],
    ['10219','小红帽',400],['10016','黑妞妞',199,'crystals']
  ];
  const lights=[
    ['10091','彩灯小蓝',400],['10090','彩灯小黄',400],['10089','彩灯小红',400],
    ['10088','彩灯小绿',400],['10087','彩灯小紫',400]
  ];
  const masks=[['diaochan','貂蝉面具',10000,'coins',[6,1,2]],['zhenji','甄姬面具',10000,'coins',[6,2,1]]];
  const heroes=[
    ['liubei','刘备面具',10000,'coins',[8,1,1]],
    ['zhugeliang','诸葛亮面具',10000,'coins',[4,1,3]],
    ['simayi','司马懿面具',10000,'coins',[4,2,2]],
    ['xiahouyuan','夏侯渊面具',10000,'coins',[4,3,1]],
    ['zhoutai','周泰面具',10000,'coins',[6,2,1]]
  ];
  const may=[
    ['10163','长鼻子大象',199,'crystals',null,20],
    ['huangzhong','黄忠面具',10000,'coins',[6,1,2]],
    ['10083','响铛铛',99,'crystals'],
    ['taishici','太史慈面具',10000,'coins',[6,2,1]],
    ['10105','融融雪地靴',199,'crystals']
  ];
  function mayEnd(id,time){
    const day=['10163','liubei','huangzhong'].includes(id)?28:['10083','taishici','10105'].includes(id)?30:null;
    const d=new Date(time+28800000);
    return d.getUTCMonth()===4&&d.getUTCDate()===day&&d.getUTCHours()===19?Date.UTC(d.getUTCFullYear(),4,day,12):null;
  }
  function princessEnd(time){
    const end=Date.UTC(new Date(time+28800000).getUTCFullYear(),5,4)-28800000;
    return time>=end-4*86400000&&time<end?end:null;
  }
  function countWands(items){
    let count=0;
    for(const row of items){
      if(row?.[1]!=='princessWand')continue;
      const n=row[3]===undefined?1:row[3];
      if(!Number.isSafeInteger(n)||n<1||n>1000000)return -1;
      count+=n;
    }
    return count;
  }
  const messages={10091:'安静',10090:'光明与希望',10089:'热情',10088:'和平',10087:'神秘'};
  function saleEnd(time,month,first,days=7){
    const date=new Date(time+28800000);
    if(!Number.isFinite(date.getTime()))return false;
    return date.getUTCMonth()===month-1&&date.getUTCDate()>=first&&date.getUTCDate()<first+days?
      Date.UTC(date.getUTCFullYear(),month-1,first+days)-28800000:null;
  }
  const signs=[
    ['10236','双鱼座'],['10238','白羊座'],['10240','金牛座'],
    ['10246','巨蟹座'],['10252','狮子座'],['10259','处女座'],['10264','天秤座']
  ];
  const octoberTrio=[['10268','天蝎座',199,'crystals',null,20],['10270','大灰狼帽',99,'crystals',null,10],['10269','猎人帽',1000]];
  const starId=id=>id==='10243'||signs.some(row=>row[0]===id);
  function allHats({dentalHat,candle,gemini,otherStars,octoberHats,prince,princess,summerHats,sportsHats,schoolHats,girlsHats,lightHats,maskHats,heroHats,mayHats}){
    return [dentalHat,candle,gemini,...otherStars,...octoberHats,prince,princess,...summerHats,...sportsHats,...schoolHats,...girlsHats,...lightHats,...maskHats,...heroHats,...mayHats];
  }
  let lastQuote,lastWand;
  const displayAngles=new Map();
  const whole=n=>Number.isSafeInteger(n)&&n>=0;
  function hatMatches({dentalHat,candle,gemini,antTrialUntil,otherStars,octoberHats,prince,princess,summerHats,sportsHats,schoolHats,girlsHats,lightHats,maskHats,heroHats,mayHats,wand,antQuotedAt,boxCrystals:w,profile:p,receipt:r,replayed},b){
    if(!gemini)return dentalHat===undefined&&candle===undefined&&antTrialUntil===undefined&&!otherStars&&!octoberHats&&!prince&&!princess&&!wand&&!summerHats&&!sportsHats&&!schoolHats&&!girlsHats&&!lightHats&&!maskHats&&!heroHats&&!mayHats&&antQuotedAt===undefined&&!['ant-hat','ant-wand'].includes(b?.action);
    if(p.scene!=='termitarium'||!whole(w?.balance)||!whole(w.revision)||!whole(w.mallPoints))return false;
    if(!whole(antQuotedAt)||saleEnd(antQuotedAt,7,5)===false)return false;
    if(antTrialUntil!==null&&(!whole(antTrialUntil)||antTrialUntil<=antQuotedAt))return false;
    const october=saleEnd(antQuotedAt,10,11);
    const valid=(row,[id,name,base,currency,boost],month,first,days)=>{
      if(row?.id!==id||row.name!==name||!whole(row.listPrice)||!row.listPrice||!whole(row.points)||
        row.currency!==(currency||(typeof base==='number'?'coins':'crystals')))return false;
      const {expiresAt:end,bonuses}=row;
      const special=mayEnd(id,antQuotedAt),dated=first?saleEnd(antQuotedAt,month,first,days):null;
      if(boost){
        if(end!==(special??antTrialUntil??dated)||!bonuses||
          !['stamina','strength','agility'].every((key,i)=>bonuses[key]===boost[i]))return false;
      }else if(starId(id)){
        if(end!==(october??(id==='10243'?antTrialUntil:null))||row.listPrice!==199||row.points!==20)return false;
      }else if(id==='10244'){
        if(end!==princessEnd(antQuotedAt)||row.listPrice!==199||row.points!==20)return false;
      }else if(id==='10245'){
        if(end!==saleEnd(antQuotedAt,6,21))return false;
      }else if(end!==(special??dated))return false;
      const discounted=end||id==='10240'||id==='10246'||row.currency==='coins'&&!first&&!boost&&id!=='10269'&&id!=='10353';
      const rate=special?6:id==='10163'||id==='10244'||id==='10245'||boost&&!antTrialUntil?9:8;
      const expected=id==='10263'?(end?100:920):
        (discounted||id==='10163')?Math.floor(row.listPrice*rate/10):row.listPrice;
      return row.price===expected&&
        /^[0-9a-f]{32}$/.test(row.ticket)&&typeof row.listed==='boolean'&&
        row.owned===p.inventory.caps.some(c=>String(c[0])===id||id==='ice'&&String(c[0])==='10159');
    };
    const shelf=(list,items,month,first,days)=>Array.isArray(list)&&list.length===items.length&&
      items.every((hat,i)=>valid(list[i],hat,month,first,days)&&list[i].listPrice===hat[2]&&list[i].points===(hat[5]??0));
    if(!valid(candle,['10353','爱心烛焰',100])||candle.listPrice!==100||candle.points!==0||candle.bonuses!==undefined)return false;
    if(!valid(dentalHat,['10263','利牙八哥',920],9,20,1)||dentalHat.listPrice!==920||
       dentalHat.points!==0||typeof dentalHat.ticket!=='string'||dentalHat.bonuses!==undefined)return false;
    if(!shelf(octoberHats,octoberTrio))return false;
    if(!Array.isArray(otherStars)||otherStars.length!==signs.length||!signs.every((row,i)=>valid(otherStars[i],row)))return false;
    if(!valid(gemini,['10243','双子座'])||!valid(prince,['10245','酷酷王子'])||!valid(princess,['10244','贝贝公主'])||
      !Array.isArray(summerHats)||summerHats.length!==coolHats.length||
      !coolHats.every((hat,i)=>valid(summerHats[i],hat))||
      !whole(p.coins)||!shelf(sportsHats,sports)||!shelf(schoolHats,school,8,23)||!shelf(girlsHats,girls,8,16)||
      !shelf(lightHats,lights,7,5)||!shelf(maskHats,masks,5,17,1)||!shelf(heroHats,heroes)||!shelf(mayHats,may))return false;
    if(wand?.id!=='princessWand'||wand.name!=='公主魔法棒'||wand.price!==40||wand.currency!=='coins'||
      !whole(wand.count)||wand.count!==countWands(p.inventory.items)||!/^[a-f0-9]{32}$/.test(wand.ticket))return false;
    if(b?.action==='ant-wand'){
      const prev=lastWand,paid=r?.payment;
      return !!prev&&r?.changed===true&&typeof replayed==='boolean'&&b.server===p.server&&b.item===wand.id&&
        b.ticket===prev.wand.ticket&&b.price===wand.price&&b.currency===wand.currency&&r.coins===-wand.price&&
        r.balanceBefore===prev.coins&&r.balanceAfter===prev.coins-wand.price&&whole(r.balanceAfter)&&
        r.countBefore===prev.wand.count&&r.countAfter===prev.wand.count+1&&
        paid?.kind==='magicPurchase'&&paid.requestId===b.requestId&&paid.itemId===wand.id&&
        paid.currency===b.currency&&paid.quantity===1&&paid.price===wand.price&&paid.coinsSpent===wand.price&&
        (replayed||wand.count===r.countAfter&&p.coins===r.balanceAfter&&wand.ticket!==b.ticket);
    }
    if(b?.action!=='ant-hat')return true;
    const g=allHats({dentalHat,candle,gemini,otherStars,octoberHats,prince,princess,summerHats,sportsHats,schoolHats,girlsHats,lightHats,maskHats,heroHats,mayHats}).find(row=>row.id===b.item);
    const q=lastQuote?.get(b.item),paid=r?.payment;
    if(!q||!g||q.g.owned||q.g.listed||q.g.points!==g.points)return false;
    if(q.g.currency==='coins'){
      return r?.changed&&typeof replayed==='boolean'&&b.server===p.server&&b.currency==='coins'&&
        q.g.ticket===b.ticket&&g.ticket!==b.ticket&&q.g.price===b.price&&r.expiresAt===q.g.expiresAt&&
        r.coins===-b.price&&paid?.kind==='antHatCoins'&&paid.currency==='coins'&&paid.itemId===b.item&&
        paid.requestId===b.requestId&&paid.coinsSpent===b.price&&paid.balanceBefore===q.coins&&
        paid.balanceAfter===q.coins-b.price&&whole(paid.balanceAfter)&&whole(p.coins)&&
        (replayed||g.owned&&!g.listed&&p.coins===paid.balanceAfter);
    }
    const id=b.requestId.replace(/^([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/,'$1-$2-$3-$4-$5');
    return r?.changed&&typeof replayed==='boolean'&&r.expiresAt===q.g.expiresAt&&b.server===p.server&&
      q.g.ticket===b.ticket&&g.ticket!==b.ticket&&q.g.price===b.price&&paid?.kind==='shopPurchase'&&
      paid.requestId===id&&paid.itemId===g.id&&paid.currency==='crystals'&&paid.crystalsSpent===b.price&&
      paid.balanceBefore===q.w.balance&&paid.balanceAfter===q.w.balance-b.price&&whole(paid.balanceAfter)&&
      (g.points?paid.mallPointsAwarded===g.points:!Object.hasOwn(paid,'mallPointsAwarded'))&&
      paid.walletRevision===q.w.revision+1&&w.revision>=paid.walletRevision&&
      (w.revision!==paid.walletRevision||w.balance===paid.balanceAfter&&w.mallPoints===q.w.mallPoints+g.points)&&
      (replayed||g.owned&&!g.listed&&w.revision===paid.walletRevision);
  }
  root.addEventListener('pagehide',()=>wallet?.close?.({owner}),{once:true});
  root.BoxCounter({path:'/api/island',
    watch:p=>[p.coins,p.inventory?.items,p.inventory?.caps,p.inventory?.gems,p.islandRescue,p.summerStories?.rings?.step],
    changes:(d,b)=>d.receipt.changed&&(!d.replayed||b.action==='spoils'||b.action==='revive'||b.action==='ant-ammo'||b.action==='ant-hat'||b.action==='ant-wand'||b.action==='resupply'||b.action.startsWith('rescue')),
    verify:(d,b,same)=>same(d.island)&&d.island.rule==='local-island-v1'&&
      ['games','items','supplies','tokens','camps'].every(k=>Array.isArray(d.island[k]))&&
      ['posts','trips','fossils'].every(k=>Array.isArray(d.island.journal?.[k]))&&
      sameBody(b,d.receipt)&&(!b||typeof d.receipt.changed==='boolean')&&
      taskMatches(d,b)&&hatMatches(d,b)&&
      (b?.action!=='spoils'||d.receipt.changed&&d.island.scene==='stonehenge'&&d.island.server===b.server&&
        Array.isArray(d.receipt.rewards)&&d.receipt.rewards.length===1&&d.receipt.rewards[0]===b.item)&&
      (b?.action!=='revive'||Boolean(b.task)===Boolean(d.receipt.finished)&&d.receipt.changed&&d.island.scene==='stonehenge'&&
        Array.isArray(d.receipt.rewards)&&d.receipt.rewards.length===1&&d.receipt.rewards[0]===b.piece&&
        d.island.journal.fossils.some(f=>f.piece===b.piece&&f.awakened&&
          (!b.task||f.times>0&&(d.replayed||!f.ticket))))&&
      (b?.action!=='ant-ammo'||d.receipt.changed&&d.receipt.coins===-b.unitPrice*b.quantity&&
        b.scene==='termitarium'&&d.island.scene===b.scene&&d.island.server===b.server&&
        d.island.ammo?.some(row=>row.id===b.item&&row.unitPrice===b.unitPrice&&row.weapon===d.receipt.weapon))&&
      (b?.action!=='resupply'||d.receipt.changed&&d.receipt.coins===-b.unitPrice&&
        d.island.scene===b.scene&&d.island.server===b.server&&d.island.supplies.includes(b.item)&&
        d.island.items.some(row=>row.id===b.item&&row.price===b.unitPrice)),
    draw(ctx){
      const {$,source,scene,body,list,nav,el,note,check,send,button,go,refresh}=ctx;
      const {island:v,receipt:r,profile:p}=source;
      if(source.gemini){
        lastWand={wand:source.wand,coins:p.coins};
        lastQuote=new Map(allHats(source).map(g=>[g.id,{g,w:source.boxCrystals,coins:p.coins}]));
        if(scope&&!wallet.accept?.({boxCrystals:source.boxCrystals},scope))wallet.refresh?.()?.catch(()=>{});
      }
      const starSale=source.gemini&&saleEnd(source.antQuotedAt,10,11);
      const maskLabel=source.antTrialUntil?'面具八折':source.maskHats?.[0].expiresAt?'面具九折':'三国面具';
      const lightLabel=source.lightHats?.[0].expiresAt?'彩灯八折':'彩灯盒帽';
      const girlsLabel=source.girlsHats?.[0].expiresAt?'女孩八折':'女孩系列';
      const schoolLabel=source.schoolHats?.[0].expiresAt?'开学八折':'开学盒帽';
      const coast=scene==='matou'||scene==='beach';
      const item=id=>v.items.find(i=>i.id===id);
      const j=v.journal;
      const task=key=>j.fossils.find(f=>f.piece===key);
      const trip=key=>j.trips.find(t=>t.key===key);
      const post=key=>j.posts.find(u=>u.key===key);
      const game=key=>v.games.find(a=>a.key===key);
      const camp=id=>v.camps.find(c=>c.id===id)?.name||'未加入阵营';
      const image=(src,cls='icon')=>{const img=el('img',null,cls);img.src=src;img.alt='';return img;};
      const tab=(name,key,box=nav)=>button(box,name,()=>show(key),'quiet');
      const bar=()=>{
        if(page!=='guide')tab('探险罗盘','guide');
        if(coast&&page==='guide')tab('探险补给','supplies');
        if(v.rescue&&page==='guide')tab('拯救恐龙岛','rescue');
        tab('复活图鉴','revive');
        if(page!=='score')tab('龙牙 VS 土贝','score');
        if(page!=='bag')tab('行囊','bag');
        if(page==='guide'||page==='score')button(nav,'刷新',refresh,'quiet');
        button(nav,'返回场景',()=>go(),'quiet');
      };
      function show(next){
        page=next;list.replaceChildren();nav.replaceChildren();
        $('rules').textContent=rules;
        list.className='';list.scrollTop=0;nav.className='';
        if(['sport','school','girls','lights','masks','heroes','may28','may30'].includes(next)&&scene==='termitarium'&&source.sportsHats)return shelfPage(next);
        if(next==='princess'&&scene==='termitarium'&&source.princess)return princessShop();
        if(next==='cool'&&scene==='termitarium'&&source.summerHats)return cooling();
        if(next==='candle'&&scene==='termitarium'&&source.candle)return featuredHat(source.candle);
        if(next==='dental'&&scene==='termitarium'&&source.dentalHat)return featuredHat(source.dentalHat);
        if(next==='octoberNew'&&scene==='termitarium'&&source.octoberHats)return octoberNew();
        if(['stars','starsMore'].includes(next)&&scene==='termitarium'&&source.otherStars)return stars(next==='starsMore');
        if(['gemini','prince'].includes(next)&&scene==='termitarium'&&source.gemini)return singleHat(next);
        if(v.rescue&&['rescueLetter','rescue','vortex'].includes(next))return rescue();
        if(next==='tasks')return missions();
        if(next==='chest'||next==='revive')return chart();
        if(task(next))return revive(task(next));
        if(post(next))return exchange(post(next));
        if(trip(next))return field(trip(next));
        if(next==='score')return scores();
        if(next==='ammo'&&scene==='termitarium'&&v.ammo?.length)return ammunition();
        if(next==='supplies'&&coast)return counter(true,true);
        if(next==='shop'||next==='bank')return counter(next==='shop');
        if(next==='bag')return bag();
        if(game(next))return challenge(game(next));
        return guide();
      }
      function card(src,name,detail,box=list){
        const row=el('div',null,'ticket'),text=el('div');
        text.append(el('b',name),el('small',detail));
        row.append(image(src),text);box.append(row);return row;
      }
      function guide(){
        page='guide';$('title').textContent='恐龙岛 · 探险罗盘';
        list.className='tickets';
        const games=[...v.games,...j.trips].sort((a,b)=>Number(b.room===scene)-Number(a.room===scene));
        for(const a of games){
          const here=a.room===scene;
          const row=card(art[a.key],a.name,places[a.room]+(trip(a.key)?' · 宝藏线索':' · 胜 '+a.wins+' 场'));
          button(row,a.saved&&here?'续上局':here?'挑战':'玩法',()=>show(a.key),here?'accept':'quiet');
        }
        for(const [key,room,title,src] of [['shop','termitarium','蚂蚁商城','12074'],['bank','bank','兑换盒币','12080']]){
          const here=room===scene;
          const row=card(item(src).icon,title,places[room]+(here?' · 在这里':''));
          button(row,here?'办理':'查看',()=>show(key),here?'accept':'quiet');
        }
        note(({beach:'海滩向上到巨石阵选阵营，右上角进入恐龙岛。',dinosaur:'西边回海滩，中间的西瓜船去土著部落，右上通往恐龙丛林。',
          tribe:'部落的果摊可以搬运果实。下方西瓜船返回恐龙岛。',forest:'点击树枝捕鸟、鸟巢下的牌子救蛋。想去龙嘴？试试左下角的大花。',
          mouth:'从龙嘴直接回恐龙岛，再经海滩去巨石阵复活。',stonehenge:'点中央圆盘选阵营，再点圆盘查看任务。左下头骨也能领帽。',
          termitarium:'蚂蚁商城供应四种帮手；没有道具也能参加全部挑战。',bank:'在这里可以用龙牙、土贝兑换随身盒币。'})[scene]||
          '去码头乘哒哒号到海滩。由海滩到巨石阵选阵营，或去恐龙岛探险。');
        bar();
      }
      function scores(){
        $('title').textContent='龙牙 VS 土贝 · 同服战报';
        list.className='ranks';
        for(const c of v.camps){
          const coin=item(c.id==='konglong'?'12080':'12079');
          const side=el('div',null,'banner '+c.id);
          side.append(image(coin.icon),el('strong',c.name+' · '+coin.name),
            el('b',c.points+' 分'),el('span',v.camp===c.id?'我的阵营':'巨石阵'));
          list.append(side);
        }
        note('我的阵营：'+camp(v.camp)+'。以开局时的阵营与服务器计分。\n没有加入也能玩；兑换或交易不会改变积分。');
        bar();
      }
      function bag(){
        $('title').textContent='探险行囊 · 随身 '+p.coins+' 盒币';
        list.className='packs';
        for(const i of [...v.items].sort((a,b)=>Number(!!b.quantity)-Number(!!a.quantity))){
          const row=card(i.icon,i.name+' × '+i.quantity,i.note);
          const a=v.games.find(g=>g.tool===i.id||g.extra===i.id);
          if(v.tokens.includes(i.id))tab('银行','bank',row);
          else if(a)tab('玩法',a.key,row);
          else if(task(i.id))tab('拼图','chest',row);
          else if(v.rescue?.donations.some(m=>m.id===i.id))tab('救岛','rescue',row);
          else {
            const uses=j.fossils.filter(f=>f.needs.includes(i.id));
            const u=j.posts.find(q=>q.cost===i.id);
            for(const f of uses)tab(f.name,f.piece,row);
            if(i.id==='12107')tab('采摘','fungus',row);
            if(u)tab(u.name,u.key,row);
          }
        }
        note('在公民背包里点击岛上物品，也能随时打开罗盘。');
        bar();
      }
      function shelfPage(key){
        const {boxCrystals:w}=source;
        const day=key==='may28'?28:key==='may30'?30:null;
        const books=key==='school',mixed=key==='girls',glow=key==='lights',royal=key==='masks'||key==='heroes';
        const [label,hats]={
          girls:['女孩系列',source.girlsHats],school:['开学季',source.schoolHats],
          sport:['运动盒帽',source.sportsHats],lights:['彩灯盒帽',source.lightHats],
          masks:['三国面具',source.maskHats],heroes:['三国群英',source.heroHats],
          may28:['五月廿八日',[source.mayHats[0],source.heroHats[0],source.mayHats[1]]],
          may30:['五月三十日',source.mayHats.slice(2)]
        }[key];
        const active=day&&mayEnd(hats[0].id,source.antQuotedAt);
        $('title').textContent='蚂蚁商城 · '+(day?'5 月 '+day+' 日'+(active?'限时六折':'专场'):label);
        list.className=key==='sport'?'sport-hats':'sport-hats '+(day?'may':key)+'-hats';
        for(const g of hats){
          const tile=el('article'),sale=g.price<g.listPrice;
          const crystals=g.currency==='crystals',unit=crystals?' 盒晶':' 盒币',balance=crystals?w.balance:p.coins;
          const pic=day&&crystals?el('i',null,'may-'+g.id):
            day&&g.id!=='liubei'?image('generals/'+g.id+'-0.svg','swatch'):
            g.bonuses?image('../mall/assets/wear/custom/'+g.id+'/s.png','swatch'):
            g.id==='10168'?el('i',null,'pencil'):g.id==='10016'?el('i',null,'niuniu'):image(key+'/'+g.id+'-0.svg','swatch');
          const retail=sale?el('del',g.listPrice+unit):el('small','平日价');
          if(crystals)tile.className='crystal-card';
          const cut=mayEnd(g.id,source.antQuotedAt)?'限时六折':g.id==='10163'?'日常九折':
            g.bonuses?(source.antTrialUntil?'密使八折':'九折'):'八折';
          const badge=glow?(sale?'八折 · ':'')+messages[g.id]:sale?cut:day?'平日供应':label;
          tile.append(el('span',badge),pic,el('strong',g.name));
          if(g.bonuses){
            const {stamina,strength,agility}=g.bonuses;
            const detail='体力 +'+stamina+'　力量 +'+strength+'　敏捷 +'+agility;
            const stats=el('small',key==='heroes'?detail.replaceAll('　',' ').replaceAll(' +','+') :detail);
            stats.title=detail;tile.append(stats);
          }else if(day)tile.append(el('small',g.points?'商城积分 +'+g.points:'社区商城同款'));
          tile.append(retail,el('b',g.price+unit));
          if(g.listed)tile.append(el('em','跳蚤市场寄售中'));
          else if(g.owned)button(tile,'试戴'+g.name,()=>go(g.id,'ant-hat',true),'accept');
          else button(tile,'购买'+g.name,()=>check('确认购买'+g.name+'？\n'+(sale?'原价 '+g.listPrice+unit+'　'+cut+' ':'平日价 ')+g.price+unit+
            '\n余额 '+balance+' → '+(balance-g.price)+unit,
            {action:'ant-hat',item:g.id,price:g.price,currency:g.currency,scene,server:v.server,ticket:g.ticket,confirmed:true},
            '确认后扣除'+unit.trim()+'，存入公民背包。'+(g.points?'商城积分 +'+g.points+'。':'不会增加商城积分或比赛分数。')),'',balance<g.price);
          list.append(tile);
        }
        const wantsCrystals=(mixed||day)&&hats.some(g=>g.currency==='crystals'&&!g.owned&&!g.listed);
        if(day){
          note('现有 '+p.coins+' 盒币　'+w.balance+' 盒晶　·　商城积分 '+w.mallPoints+'\n'+
            (active?'北京时间 20 点结束，按原价打六折，优惠不叠加。':'每年 5 月 '+day+' 日北京时间 19 点到 20 点六折。现在按卡片标价出售。'));
          $('rules').textContent='面具按貂蝉定价，加成为本机设定 · '+(day===28?'黄忠':'太史慈')+'造型为补绘 · 隐卫面具栏空着时才有加成';
          nav.className='may-nav';
          button(nav,day===28?'5 月 30 日专场':'5 月 28 日专场',()=>show(day===28?'may30':'may28'),'accept');
          tab('公主驾到','princess');tab('三国群英','heroes');
          if(wantsCrystals&&wallet?.open)button(nav,'兑换盒晶',()=>wallet.open({owner,onClose:refresh}));
          tab('返回蚂蚁商城','shop');button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
          return;
        }
        note('现有 '+p.coins+' 盒币'+(mixed?'　'+w.balance+' 盒晶':'')+'　·　买好后可以去背包试戴。\n'+
          (royal?'在背包戴好，隐卫的面具栏空着时才有加成。':wantsCrystals?'黑妞妞用盒晶，另四顶用盒币。':hats.some(g=>g.currency==='coins'&&!g.owned&&!g.listed&&g.price>p.coins)?
            '盒币不足的款式暂时不能购买。':'这次购物不增加商城积分和奥运分数。'));
        $('rules').textContent=royal?
          (key==='heroes'?(mayEnd('liubei',source.antQuotedAt)?'刘备六折到 20 点 · 密使体验期八折，不叠加 · 参照貂蝉定价，加成为本机设定':'密使体验期八折 · 定价参照貂蝉，五款加成为本机设定 · 张飞面具仍在黄巾怪战斗中获得'):
            '5 月 17 日当天九折 · 密使体验期八折，不叠加 · 甄姬参照貂蝉的社区售价 · 加成为本机设定'):glow?
          '争霸赛开幕 · 北京时间 7 月 5 日至 11 日五色彩灯八折 · 五款补绘，按旧价格字段折作本机盒币':mixed?
          '8 月 16 日至 22 日按北京时间打八折 · 黑妞妞沿用社区商城标价 · 另四款补绘，旧价格字段按本机盒币折算':books?
          '8 月 23 日至 29 日按北京时间打八折 · 本机按旧价格字段用盒币结算 · 沿用铅笔帽，另四款补绘':
          '2012 争霸赛八折重温 · 原价按旧配置折作本机盒币，零头舍去 · 五款造型为补绘';
        if(wantsCrystals&&wallet?.open)button(nav,'兑换盒晶',()=>wallet.open({owner,onClose:refresh}));
        hatNavigation(key);
      }
      function cooling(){
        const {summerHats,boxCrystals:w}=source;
        $('title').textContent='蚂蚁商城 · 清凉系列';
        list.className='cool-hats';
        for(const [i,g] of summerHats.entries()){
          const tile=el('article',null,'cool-'+g.id),mask=el('i'),image=el('img');
          image.src=coolHats[i][2];image.alt='';mask.append(image);
          tile.append(el('span',i?'清凉系列':'8 月 10 日上架'),mask,el('strong',g.name),
            el('b',g.price+' 盒晶'),el('small','商城积分 +'+g.points));
          if(g.listed)tile.append(el('em','跳蚤市场寄售中'));
          else if(g.owned)button(tile,'试戴'+g.name,()=>go(g.id,'ant-hat',true),'accept');
          else button(tile,'购买'+g.name,()=>check('确认购买'+g.name+'？\n'+g.price+' 盒晶　·　积分 +'+g.points+
            '\n余额 '+w.balance+' → '+(w.balance-g.price)+' 盒晶',
            {action:'ant-hat',item:g.id,price:g.price,currency:'crystals',ticket:g.ticket,scene,server:v.server,confirmed:true},
            '买入后存进公民背包，与商城和秒杀同款共用。'),'accept',w.balance<g.price);
          list.append(tile);
        }
        note('现有 '+w.balance+' 盒晶　·　商城积分 '+w.mallPoints+'\n'+
          (summerHats.some(g=>!g.owned&&!g.listed&&w.balance<g.price)?'余额不足的款式可先兑换盒晶。':'点已买的款式去背包试戴，寄售中的盒帽要先取回。'));
        $('rules').textContent='2012 年 8 月清凉系列重温 · 售价与积分沿用盒子商城，和 1 盒币限时秒杀分开。';
        if(wallet?.open&&summerHats.some(g=>!g.owned&&!g.listed))button(nav,'兑换盒晶',()=>wallet.open({owner,onClose:refresh}));
        hatNavigation('cool');
      }
      function hatNavigation(key){
        nav.className='hat-nav';
        if(key==='masks')button(nav,'三国群英',()=>show('heroes'),'masks-tab');
        else if(key==='heroes')button(nav,'貂蝉与甄姬',()=>show('masks'),'masks-tab');
        else tab(maskLabel,'masks');
        if(key!=='lights')tab(lightLabel,'lights');
        if(key!=='girls')tab(girlsLabel,'girls');
        if(key!=='school')tab(schoolLabel,'school');
        if(key!=='sport')tab('运动八折','sport');
        if(key!=='prince')tab('酷酷王子','prince');
        if(key!=='gemini')tab(starSale?'星座八折':'星座盒帽',starSale?'stars':'gemini');
        if(key!=='cool')tab('清凉系列','cool');
        tab('返回蚂蚁商城','shop');button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
      }
      function princessShop(){
        const {princess:g,wand,boxCrystals:w}=source;
        $('title').textContent='蚂蚁商城 · 公主驾到';
        list.className='princess-shop';
        const hat=el('article'),magic=el('article'),sale=!!g.expiresAt;
        const picture=el('i',null,'coronet');
        const price=el('div',null,'royal-price');
        if(sale)price.append(el('del',g.listPrice+' 盒晶'));
        price.append(el('strong',g.price+' 盒晶'));
        hat.append(el('span',sale?'公主帽九折':'公主盒帽'),picture,el('b','贝贝公主帽'),price,el('small','商城积分 +'+g.points));
        if(g.listed)hat.append(el('em','跳蚤市场寄售中'));
        else if(g.owned)button(hat,'试戴贝贝公主帽',()=>go(g.id,'ant-hat',true),'accept');
        else button(hat,'购买贝贝公主帽',()=>check('买一顶贝贝公主帽？\n'+(sale?'九折 ':'')+g.price+' 盒晶　·　商城积分 +'+g.points+
          '\n余额 '+w.balance+' → '+(w.balance-g.price)+' 盒晶',
          {action:'ant-hat',item:g.id,price:g.price,currency:g.currency,scene,server:v.server,ticket:g.ticket,confirmed:true},
          '与社区商城同款。存入背包，不会自动戴上。'),'accept',w.balance<g.price);
        magic.append(el('span','皇冠魔法'),image('../../UI/item/magic-princess.svg','royal-wand'),el('b',wand.name),
          el('strong',wand.price+' 盒币'),el('small','魔法盒里有 '+wand.count+' 支'));
        const actions=el('div',null,'royal-actions');
        button(actions,'买一支',()=>check('购买一支公主魔法棒？\n'+p.coins+' → '+(p.coins-wand.price)+' 盒币\n魔法盒 '+wand.count+' → '+(wand.count+1)+' 支',
          {action:'ant-wand',item:wand.id,price:wand.price,currency:wand.currency,scene,server:v.server,ticket:wand.ticket,confirmed:true},
          '与社区魔法道具共用。每次施法用一支，不增加积分。'),'accept',p.coins<wand.price||wand.count>=1000000);
        if(wand.count)button(actions,'去背包施法',()=>go(wand.id,'ant-wand',true));
        magic.append(actions);list.append(hat,magic);
        note('现有 '+p.coins+' 盒币　'+w.balance+' 盒晶　·　商城积分 '+w.mallPoints+'\n'+
          (g.listed?'先取回寄售的贝贝公主帽再试戴。':'魔法棒可点自己或同场的小盒子，皇冠消失后仍是原来的装扮。'));
        $('rules').textContent='本机重温 · 北京时间 5 月 31 日至 6 月 3 日公主帽九折 · 魔法棒按商城单价，皇冠亮 10 秒';
        nav.className='may-nav';
        if(wallet?.open&&!g.owned&&!g.listed)button(nav,'兑换盒晶',()=>wallet.open({owner,onClose:refresh}));
        tab('五月专场','may28');tab('酷酷王子','prince');tab('返回蚂蚁商城','shop');
        button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
      }
      function featuredHat(g){
        const dental=g.id==='10263',base='../../assets/wear/community/';
        $('title').textContent='蚂蚁商城 · '+(dental?'全国爱牙日':'感恩盒帽');
        list.className=dental?'candle-shop dental-shop':'candle-shop';
        const turntable=el('div',null,'candle-stage'),stand=el('div',null,'candle-stand');
        const view=el('img'),caption=el('span'),story=el('article');
        caption.setAttribute('aria-live','polite');
        const angles=['s','se','e','ne','n','nw','w','sw'];
        const faces=['正面','右前方','右侧','右后方','背面','左后方','左侧','左前方'];
        function turn(step){
          const angle=((displayAngles.get(g.id)||0)+step+8)%8;
          displayAngles.set(g.id,angle);
          view.alt=g.name+' · '+faces[angle];
          if(dental){
            view.src='dental/10263-'+Math.min(angle,8-angle)+'.svg';
            view.className=angle>4?'flipped':'';
          }else view.src=base+(angle?'directions/10353/'+angles[angle]+'-v1.png':'10353-v1.png');
          caption.textContent=faces[angle]+'　'+(1+angle)+' / 8';
        }
        turn(0);
        stand.append(view);
        turntable.append(stand);
        button(turntable,'向左转',()=>turn(-1),'quiet');
        turntable.append(caption);
        button(turntable,'向右转',()=>turn(1),'quiet');
        if(dental){
          const price=el('b');
          if(g.expiresAt)price.append(el('del','原价 '+g.listPrice+' 盒币'));
          price.append(el('span',g.price+' 盒币'));
          story.append(el('strong',g.expiresAt?'爱牙日 · 今天省 820 盒币':'淘店长的爱牙日盒帽'),el('h2',g.name),
            el('p',g.expiresAt?'今天是 9 月 20 日。北京时间午夜过后恢复原价。':'9 月 20 日当天只要 100 盒币，其他日子按原价出售。'),price);
        }else story.append(el('strong','2012 年感恩盒帽设计大赛冠军'),el('h2',g.name),
          el('p','在画室里画下的心意，变成头顶的一簇烛光。'),
          el('b',g.price+' 盒币'));
        if(g.listed)story.append(el('em','跳蚤市场寄售中'));
        else if(g.owned)button(story,'试戴'+g.name,()=>go(g.id,'ant-hat',true),'accept');
        else button(story,'购买'+g.name,()=>check('确认购买'+g.name+'？\n'+g.price+' 盒币　·　不消耗盒晶\n余额 '+p.coins+' → '+(p.coins-g.price)+' 盒币',
          {action:'ant-hat',item:g.id,price:g.price,currency:g.currency,ticket:g.ticket,scene,server:v.server,confirmed:true},
          dental?'确认后存入公民背包，手动戴上。价格变动时请刷新后重新确认。':
          '与盒子商城第三页是同一顶。购买后到背包手动戴上。'),'accept',p.coins<g.price);
        list.append(turntable,story);
        note('现有 '+p.coins+' 盒币　·　'+(g.listed?'请先从跳蚤市场取回盒帽。':g.owned?'你已经有这顶盒帽啦，去公民背包试戴吧！':
          p.coins<g.price?'还差 '+(g.price-p.coins)+' 盒币。':'转一转，看看盒帽的另一面。'));
        $('rules').textContent=dental?'2012 年爱牙日 · 本机每年按北京时间重温 9 月 20 日特价，盒帽造型参照小剧场补绘。':
          '爱心烛焰是当年的冠军作品。参加本机重温活动获得的自创盒帽，请回画室领取。';
        nav.className='star-nav';
        if(dental)tab('同期上新 · 天秤座','starsMore');
        else tab('十月上新','octoberNew');
        tab('返回蚂蚁商城','shop');
        button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
      }
      function octoberNew(){
        const w=source.boxCrystals;
        $('title').textContent='蚂蚁商城 · 十月上新';
        list.className='oct-stars october-new';
        for(const g of source.octoberHats){
          const tile=el('article'),art=el('div',null,'star-art');
          const coin=g.currency==='coins',unit=coin?'盒币':'盒晶',balance=coin?p.coins:w.balance;
          const badge=g.id==='10268'?'星座盒帽 · 天蝎':g.id==='10270'?'小红帽剧场 · 大灰狼':'小红帽剧场 · 猎人';
          art.append(image(coin?'../../life/episode2/theater-hunter-cap-v1.png':
            '../../assets/wear/crystal-shop/'+g.id+'-front-v1.png','october-hat'));
          const amount=el('div',null,'star-price');
          amount.append(el('strong',g.price+' '+unit));
          tile.append(el('small',badge),art,el('h2',g.name),amount,
            el('span',coin?'本机定价 · 不送积分':'商城积分 +'+g.points));
          if(g.listed)tile.append(el('b','正在寄售'));
          else if(g.owned)button(tile,'试戴'+g.name,()=>go(g.id,'ant-hat',true),'accept');
          else button(tile,'购买'+g.name,()=>check('确认购买'+g.name+'？\n'+g.price+' '+unit+
            (coin?'　·　本机定价':'　·　积分 +'+g.points)+'\n余额 '+balance+' → '+(balance-g.price)+' '+unit,
            {action:'ant-hat',item:g.id,price:g.price,currency:g.currency,ticket:g.ticket,scene,server:v.server,confirmed:true},
            coin?'猎人帽沿用剧场配图，按原配置数值收取盒币。':'与盒子商城同款共用，买后可去背包试戴。'),
            coin?'accept':'buy-star',balance<g.price);
          list.append(tile);
        }
        note('现有 '+p.coins+' 盒币　·　'+w.balance+' 盒晶　·　商城积分 '+w.mallPoints+'\n'+
          '买下后到背包手动试戴。大灰狼帽和猎人帽不改变剧场角色。');
        $('rules').textContent='2012 年 10 月上新　·　天蝎座不参加此前的八折活动　·　猎人帽沿用剧场配图，盒币价为本机规则';
        nav.className='star-nav';
        if(wallet?.open)button(nav,'兑换盒晶',()=>wallet.open({owner,onClose:refresh}));
        tab('十月八款星座帽','stars');tab('冠军盒帽','candle');tab('返回蚂蚁商城','shop');
        button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
      }
      function stars(more){
        const {otherStars:rows,gemini,boxCrystals:w}=source;
        const group=more?rows.slice(3):[...rows.slice(0,3),gemini];
        $('title').textContent='蚂蚁商城 · 十月星座帽　'+(more?'2':'1')+' / 2';
        list.className='oct-stars';
        for(const g of group){
          const tile=el('article'),sale=g.price<g.listPrice;
          const tag=starSale?'萌萌周八折':g.id==='10243'&&sale?'密使八折':sale?'商城八折':'平日价';
          const art=el('div',null,'star-art');
          art.append(el('i',null,'cap-'+g.id));
          const ticket=el('div',null,'star-price');
          if(sale)ticket.append(el('del',g.listPrice));
          ticket.append(el('strong',g.price+' 盒晶'));
          tile.append(el('small',tag),art,el('h2',g.name),ticket);
          if(g.listed)tile.append(el('b','正在寄售'));
          else if(g.owned)button(tile,'试戴'+g.name,()=>go(g.id,'ant-hat',true),'accept');
          else button(tile,'购买'+g.name,()=>check('确认购买'+g.name+'盒帽？\n'+tag+'　'+g.price+' 盒晶　·　积分 +'+g.points+
            '\n余额 '+w.balance+' → '+(w.balance-g.price)+' 盒晶',
            {action:'ant-hat',item:g.id,price:g.price,currency:g.currency,ticket:g.ticket,scene,server:v.server,confirmed:true},
            '与盒子商城同款共用，买后可去公民背包试戴。'),'buy-star',w.balance<g.price);
          list.append(tile);
        }
        note('现有 '+w.balance+' 盒晶　·　商城积分 '+w.mallPoints+'　·　每顶赠 20 积分\n'+
          (starSale?'10 月 11 日至 17 日，八款一律八折。密使优惠不叠加。':'10 月 11 日至 17 日重温八折。其他日期按各款平日价和密使资格结算。'));
        $('rules').textContent='十月萌萌周　·　八款名单见当年藏宝路线图　·　以北京时间为准　·　折后舍去小数';
        nav.className='star-nav';
        button(nav,more?'上一页 · 双鱼到双子':'下一页 · 巨蟹到天秤',()=>show(more?'stars':'starsMore'),'accept');
        if(wallet?.open)button(nav,'兑换盒晶',()=>wallet.open({owner,onClose:refresh}));
        tab('十月上新','octoberNew');tab('双子座专柜','gemini');tab('返回蚂蚁商城','shop');
        button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
      }
      function singleHat(key){
        const g=source[key],w=source.boxCrystals,prince=key==='prince';
        $('title').textContent='蚂蚁商城 · '+(prince?'酷酷王子':'星座盒帽');
        list.className='hat-shop';
        const poster=el('article',null,key),offer=el('article',null,'offer');
        if(prince){
          poster.append(el('span','6 月 21 日至 27 日 · 王子帽九折'),el('i'));
          button(poster,'去农场找王子',()=>go('seeds','ant-prince',true),'accept');
        }else{
          poster.append(el('span','双子座　5.21 — 6.21'),el('i'));
          button(poster,'十月八款星座帽',()=>show('stars'),'accept');
        }
        const discounted=!!g.expiresAt,sale=prince?'人人九折':starSale?'十月八折':'密使八折';
        const label=discounted?sale+'　·　原价 '+g.listPrice+' 盒晶':prince?'普通价　·　当前不在优惠期':'普通价　·　密使享八折';
        offer.append(el('h2',g.name+'盒帽'),el('p',label),
          el('strong',g.price+' 盒晶'),el('p','购买可得 '+g.points+' 商城积分'));
        if(g.listed)offer.append(el('b','正在跳蚤市场寄售'));
        else if(g.owned)button(offer,'去背包试戴',()=>go(g.id,'ant-hat',true),'accept');
        else button(offer,'购买'+g.name,()=>check('确认购买'+g.name+'盒帽？\n'+(discounted?sale:'普通价')+'　'+g.price+' 盒晶　·　积分 +'+g.points+
          '\n余额 '+w.balance+' → '+(w.balance-g.price)+' 盒晶',
          {action:'ant-hat',item:g.id,price:g.price,currency:'crystals',ticket:g.ticket,scene,server:v.server,confirmed:true},
          '确认后存入公民背包，与盒子商城的同款共用。'),'accept',w.balance<g.price);
        list.append(poster,offer);
        note('现有 '+w.balance+' 盒晶　·　商城积分 '+w.mallPoints+'\n'+(g.listed?'取回后就能穿戴。':g.owned?g.name+'已经在你的盒帽栏。':
          prince?'王子在自家农场等你帮忙，领种子不用买帽子。':!discounted?'城东海报可领取密使体验，回来重新查看折扣。':w.balance<g.price?'盒晶不足，可在这里兑换。':'确认后扣除盒晶，不会自动换帽。'));
        $('rules').textContent=prince?'2012 年端午活动重温 · 每年按北京时间重开七天九折，原价和积分沿用商城，折后舍去小数。':
          '5 月 24 日上架 · 六一密使嘉年华与十月萌萌周八折不叠加 · 原价和积分沿用盒子商城。';
        if(wallet?.open&&!g.owned&&!g.listed)button(nav,'兑换盒晶',()=>wallet.open({owner,onClose:refresh}));
        hatNavigation(key);
      }
      function ammunition(){
        $('title').textContent='蚂蚁商城 · 巨蚊兽弹药 · '+p.coins+' 盒币';
        list.className='packs armory';
        for(const good of v.ammo){
          const fire=good.weapon==='fireball';
          const row=card('../../UI/item/'+good.weapon+'.png',good.name+' × '+good.quantity,
            (fire?'对付蓝色的冰属性':'对付橙黄色的火属性')+'巨蚊兽。每发 '+good.unitPrice+' 盒币。');
          for(const n of [1,10]){
            const cost=n*good.unitPrice;
            button(row,'买 '+n+' 发',()=>check('花 '+cost+' 盒币买 '+n+' 发'+good.name+'？',
              {action:'ant-ammo',item:good.id,quantity:n,unitPrice:good.unitPrice,scene,server:v.server},
              '收入道具背包，在巨蚊兽战斗栏里使用。'),'',p.coins<cost);
          }
        }
        note(p.coins<v.ammo[0].unitPrice?'随身盒币不足。也可以去火焰山捡火球、雪山捡冰弹。':
          '绿色巨蚊兽两种都能打。按 1 选火球、按 2 选冰弹，或直接点弹药图标。');
        $('rules').textContent='蚂蚁商城按件出售。战场另有本地补给，每包 10 发收 10 盒币，每天限 10 包。';
        tab('返回蚂蚁商城','shop');button(nav,'刷新',refresh,'quiet');
        button(nav,'返回场景',()=>go(),'quiet');
      }
      function counter(shop,stall=false){
        const room=shop?'termitarium':'bank',here=stall||scene===room;
        $('title').textContent=(stall?'路易88 · 探险补给':shop?'蚂蚁商城':'龙牙土贝兑换')+' · '+p.coins+' 盒币';
        list.className=stall?'packs pier':'packs counter';
        for(const id of (shop?v.supplies:v.tokens)){
          const i=item(id);
          const row=card(i.icon,i.name+' × '+i.quantity+(stall?'':'　每件 '+i.price+' 盒币'),i.note);
          if(!here)continue;
          for(const n of (shop?[1]:[...new Set([1,Math.max(1,Math.min(99,i.quantity))])])){
            const cost=n*i.price;
            const copy=shop?'花 '+cost+' 盒币购买 1 件'+i.name+'？':'用 '+n+' 枚'+i.name+'兑换 '+cost+' 盒币？';
            const order=stall?{action:'resupply',item:id,quantity:1,unitPrice:i.price,scene,server:v.server}:
              {action:shop?'buy':'exchange',item:id,quantity:n};
            const buy=button(row,stall?cost+' 币':(shop?'买 ':'兑 ')+n,()=>check(copy,order,
              shop?'购买后放入普通道具，使用或交换前不会扣除。':'兑入随身钱包，不影响阵营积分。'),'',shop?p.coins<cost:i.quantity<n);
            if(stall)buy.setAttribute('aria-label','购买'+i.name+'，'+cost+'盒币');
          }
        }
        if(stall){
          note(p.coins<Math.min(...v.supplies.map(id=>item(id).price))?'盒币不足。四项岛上挑战也可以免费开始。':
            '点击价格购买一件，确认后才扣盒币。四项挑战也能免费玩！');
          $('rules').textContent='码头和海滩都能补给，商品和白蚁窝的蚂蚁商城同价。';
          const host=root.parent.BoxGame;
          if(host?.openYinweiFrame)button(nav,'回收购摊',()=>host.openYinweiFrame('canvas/yinwei/merchant.html','路易88的收购摊',scene),'quiet');
          if(host?.openRaft)button(nav,'买发酵粉',()=>host.openRaft('stall'));
          tab('探险罗盘','guide');button(nav,'返回场景',()=>go(),'quiet');
          return;
        }
        note(!here?'这里只能查看。请到'+places[room]+'点击'+(shop?'蚂蚁商城，或在码头、海滩找路易88。':'龙牙土贝兑换。'):
          shop?'免费挑战不需要购买道具。道具局每局使用 1 件。':'每次最多兑换 99 枚。加入阵营前后获得的都可以换。');
        if(shop&&here&&!stall&&p.summerStories?.rings?.step===3){
          note('淘店长：要给五彩环除尘吗？清洁工具免费借，不必买道具。');
          button(nav,'借清洁工具',()=>go('tao','summer',true),'accept');
        }
        if(shop&&coast)tab('探险补给','supplies');
        if(shop&&here&&source.gemini){
          $('title').textContent='蚂蚁商城';
          $('title').append(el('small',p.coins+' 盒币',p.coins>=1000000000?'ant-balance wide':'ant-balance'));
          nav.className='ant-nav';button(nav,starSale?'星座八折':'星座盒帽',()=>show(starSale?'stars':'gemini'),'accept');
          button(nav,'十月上新',()=>show('octoberNew'),'latest-link');
          button(nav,'冠军盒帽',()=>show('candle'),'candle-link');
          const g=source.dentalHat;
          const dental=button(list,'利牙八哥',()=>show('dental'),'dental-link');
          dental.append(el('small',g.expiresAt?'爱牙日特价':'9 月 20 日 · 爱牙日'),
            image('dental/10263-0.svg','dental-icon'),
            el('b',g.listed?'寄售中':g.owned?'已拥有':g.price+' 盒币'),
            el('span','预览盒帽'));
          dental.setAttribute('aria-label',g.name);
          dental.setAttribute('aria-description','预览八向盒帽 · '+(g.listed?'寄售中':g.owned?'已拥有':g.price+' 盒币'));
          button(nav,maskLabel,()=>show('masks'),'masks-tab');
          button(nav,lightLabel,()=>show('lights'),'lights-tab');
          button(nav,'清凉系列',()=>show('cool'),'accept');
          button(nav,'运动八折',()=>show('sport'),'sport-link');
          const today=mayEnd('10083',source.antQuotedAt)?30:mayEnd('10163',source.antQuotedAt)?28:null;
          if(source.princess.expiresAt)button(nav,'公主九折',()=>show('princess'),'princess-link may-link');
          else button(nav,today?'限时六折':'五月专场',()=>show(today===30?'may30':'may28'),'may-link');
          button(nav,girlsLabel,()=>show('girls'),'girls-link');
          button(nav,schoolLabel,()=>show('school'),'school-link');
          button(nav,source.prince.expiresAt?'酷酷王子九折':'酷酷王子',()=>show('prince'),'prince-link');
        }
        if(shop&&here&&v.ammo?.length)tab('巨蚊兽弹药','ammo');
        bar();
      }
      function rescue(){
        const {status,donations,goal,station,reward}=v.rescue;
        const letter=page==='rescueLetter'&&scene==='1',here=scene==='beach',vortex=here&&page==='vortex';
        const accepted=status!=='available',thanks=status==='claimed',done=status==='ready';
        const total=donations.reduce((n,d)=>n+Math.min(d.delivered,goal),0);
        const extra=donations.reduce((n,d)=>n+Math.max(0,d.delivered-goal),0);
        const prize=reward.coins+' 盒币、'+reward.honor+' 荣誉值、香蕉炸弹 × '+reward.bombs;
        const title=letter?'闪电又又的求救信':vortex?'海底漩涡':'闪电又又';
        $('title').textContent='拯救恐龙岛 · '+title;
        $('rules').textContent='本线累计支援 '+station+' 份 · 三种材料各投入 '+goal+' 份，回海滩找闪电又又领取一次谢礼。';
        list.className='isle-aid';
        const left=el('aside',null,'isle-card');
        const cue=letter?'海水冲破了堤岸！请来岛上帮我合上漩涡吧。':
          !accepted?'先听听我的计划，再把三种材料放进漩涡。':
          thanks?'海滩已经安全啦！谢谢你，还有朋友在支援我们。':
          done?'漩涡变小了！快来收下我的谢礼吧。':'石头封住裂口，药水还能让浪花平静下来。';
        left.append(image(letter?'isleMail.svg':vortex?'whirlpool.svg':'youyou.svg'),el('b',title),el('small',cue),
          el('strong',thanks?'已获谢礼 · 再援 '+extra+' 份':done?'已集齐 · 可领奖':accepted?'已投入 '+total+' / '+(3*goal):'等待接取'));
        list.append(left);
        for(const {id,quantity,delivered} of donations){
          const prop=item(id),amount=thanks?Math.min(quantity,1):Math.min(quantity,goal-delivered);
          const row=card(prop.icon,prop.name+'　背包 '+quantity+'　已投 '+delivered+(thanks?'':' / '+goal),prop.note);
          if(delivered>=goal)row.className+=' done';
          if(!vortex||!accepted)continue;
          const copies=prop.name+' × '+amount;
          const drop=()=>check((thanks?'继续支援，投入':'投入')+copies+'？',
            {action:'rescueDrop',server:v.server,item:id,quantity:amount,previous:delivered},
            thanks?'只增加累计支援，不重复发放谢礼。':id==='12126'?'投进漩涡的回天石不能再卖给七大大。':'确认后从背包扣除，进度会保留。');
          const verb=thanks?'支援':'投入';
          const btn=button(row,amount?verb+' × '+amount:!thanks&&delivered>=goal?'已集齐':'暂缺',drop,amount?'accept':'quiet',!amount);
          if(amount)btn.setAttribute('aria-label',verb+prop.name+' '+amount+' 份');
        }
        note(letter?'先到城东码头，戴好救生圈上哒哒号。上岸后在海滩找闪电又又。':
          !here?'乘哒哒号到海滩，找闪电又又接取。也可以先收集材料。':
          thanks?'已领取：'+prize+'。之后的支援不再发奖。':
          vortex&&accepted&&!done?'按材料逐项确认投入，不会多扣。胜过章鱼后记得去海滩宝箱领宝石。':
          '任务谢礼：'+prize+'。');
        if(letter)button(nav,'我不怕，去恐龙岛',()=>go('matou','island-aid'),'accept');
        if(here){
          if(vortex)tab(accepted?'找闪电又又':'去接任务','rescue');
          else if(!accepted)button(nav,'接受任务',()=>send({action:'rescueStart',server:v.server}),'accept');
          else if(done)button(nav,'领取谢礼',()=>send({action:'rescueClaim',server:v.server}),'accept');
          if(!vortex&&accepted)tab('海底漩涡','vortex');
          if(j.seaChest)tab('海上宝藏','chest');
        }
        if(!letter)tab('探险罗盘','guide');
        button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
      }
      function missions(){
        const roster=j.fossils.filter(f=>f.camp&&f.camp===v.camp);
        if(!roster.length){page='revive';return chart();}
        const done=roster.filter(f=>f.times>0).length;
        $('title').textContent=camp(v.camp)+' · 复活任务　'+done+' / '+roster.length;
        $('rules').textContent='分组据当年攻略。动物为本地绘制，可同时接取、放下或重做。';
        list.className='mission-grid '+(v.camp==='tuzhu'?'native':'dino');
        for(const f of roster){
          const ready=f.needs.every(id=>item(id).quantity);
          const b=button(list,'',()=>show(f.piece),f.ticket?'underway':'quiet');
          b.setAttribute('aria-label',f.name+'复活任务');
          const portrait=el('span',null,'fossil-picture f'+f.piece);
          portrait.setAttribute('aria-hidden','true');
          const materials=el('span',null,'materials');
          for(const id of f.needs){
            const i=item(id);
            const mat=el('span',null,i.quantity?'collected':'waiting');
            mat.append(image(i.icon),el('span',i.name));materials.append(mat);
          }
          const status=f.ticket?(ready?'可以复活':'收集中'):f.times?'已完成 '+f.times+' 次':'查看任务';
          b.append(portrait,el('strong',f.name),materials,el('b',status));
        }
        note('点击化石查看条件。已接 '+roster.filter(f=>f.ticket).length+' 项，复活后获得相应的藏宝图碎片。');
        tab('复活图鉴','revive');tab('行囊','bag');tab('参战取石','stones');
        button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
      }
      function chart(){
        const held=j.fossils.filter(f=>item(f.piece).quantity>0).length;
        const progress=j.fossils.filter(f=>f.awakened).length;
        $('title').textContent=page==='chest'?'海滩宝箱 · '+(j.opened?'已开启':'藏宝图 '+held+' / 10'):'巨石阵 · 已复活 '+progress+' / 10';
        $('rules').textContent='本地重建规则 · 每次复活给一片，可以再次复活或交易。集齐十种碎片开一次宝箱。';
        list.className='chart';
        for(const f of j.fossils){
          const piece=item(f.piece),have=piece.quantity>0;
          const b=button(list,'',()=>show(f.piece),have?'owned':'quiet');
          b.setAttribute('aria-label',f.name+'任务');
          b.append(image(piece.icon),el('b',f.name),el('small',piece.name+' × '+piece.quantity),
            el('small',f.awakened?'已复活':f.needs.every(id=>item(id).quantity)?'材料已齐':'查看线索'));
        }
        if(page==='chest'){
          const ready=held===10&&!j.opened&&scene==='beach';
          note(j.opened?'宝箱已经打开，龙骨神王在公民背包的盒帽栏。':
            scene==='beach'?'使用十种碎片各一件，开启海滩宝箱获得龙骨神王盒帽。':'到海滩右侧点击宝箱，集齐十种碎片换龙骨神王盒帽。');
          if(j.seaChest&&scene==='beach'){
            const {departure,server,potion}=j.seaChest;
            const gift=potion?'琥珀和樱桃石':'琥珀、樱桃石和暂存的黄药水';
            note('你参与鸣笛赶跑了章鱼！先领海上宝藏：'+gift+'。不消耗藏宝图。');
            button(nav,'领取海上宝藏',()=>check('领取本航次的'+gift+'？',{action:'seaChest',departure,server},'每个胜利航次可领一次，不消耗碎片。'),'accept');
          }
          if(!j.opened)button(nav,'开启宝箱',()=>check('消耗十种藏宝图碎片各 1 件，打开宝箱？',{action:'open'},'龙骨神王为永久盒帽，每个盒号限领一次。'),'accept',!ready);
          tab('复活图鉴','revive');
        }else{
          note(!v.camp?'在巨石阵点中央圆盘选阵营，再点圆盘或四周的化石接任务。':
            '已加入'+camp(v.camp)+' · 行囊中的碎片 '+held+' / 10。点图标看材料，到巨石阵复活。');
          if(v.camp)tab('阵营任务','tasks');
          tab('海滩宝箱','chest');
          tab('参战取石','stones');
        }
        tab('探险罗盘','guide');button(nav,'返回场景',()=>go(),'quiet');
      }
      function revive(f){
        $('title').textContent='复活'+f.name+' · '+item(f.piece).name;
        $('rules').textContent='材料据旧道具说明和寻找仙菇攻略。每种一份为本地设定，甲龙和陆行鲸的配方、碎片仍是推定。';
        list.className='packs ritual';
        const here=scene==='stonehenge';
        for(const id of f.needs){
          const i=item(id);
          const row=card(i.icon,i.name+'　'+i.quantity+' / 1',i.note);
          const post=j.posts.find(a=>a.reward===id||id==='12111'&&a.key==='stones');
          const t=j.trips.find(a=>a.rewards.includes(id));
          const a=v.games.find(a=>a.extra===id);
          if(id==='12077'||id==='12078'){
            if(here)button(row,i.price+' 盒币配制',()=>check('花 '+i.price+' 盒币配制 1 瓶'+i.name+'？',{action:'potion',item:id},'配制后放进行囊，不会自动复活。'),'',p.coins<i.price);
          }else if(post)tab(post.name,post.key,row);
          else if(t||a)tab((t||a).name,(t||a).key,row);
        }
        const nameList=f.needs.map(id=>item(id).name+' × 1').join('、');
        const enough=f.needs.every(id=>item(id).quantity);
        const box=el('section',null,'clue');
        const mine=f.camp&&f.camp===v.camp;
        const tier=!f.camp?'':camp(f.camp)+(f.ticket?(mine?' · 已接取':' · 换回原阵营继续'):'')+
          (f.times?' · 完成 '+f.times+' 次':'')+'　';
        box.append(el('b',tier+(f.awakened?'这块化石已唤醒过':'复活线索')),el('p',f.hint));
        list.append(box);
        if(here&&mine){
          const base={piece:f.piece,server:v.server,camp:f.camp};
          if(!f.ticket)button(nav,'接任务',()=>check('接下复活'+f.name+'的任务？',
            {...base,action:'fossil-accept'},'接取不扣材料。复活时才会使用 '+nameList+'。'),'accept');
          else button(nav,'放下任务',()=>check('放下复活'+f.name+'的任务？',
            {...base,action:'fossil-cancel',ticket:f.ticket},'保留已收集的材料、完成次数和碎片，以后还能再接。'),'quiet');
        }
        note(!here?'带齐材料回巨石阵，点击对应化石。':!v.camp?'请先在巨石阵点中央圆盘选择阵营。':
          f.ticket&&!mine?'任务暂时保留，换回'+camp(f.camp)+'后可完成。':
          f.camp&&!f.ticket?(mine?'点「接任务」开始记录。':'仅'+camp(f.camp)+'可接任务。')+'直接复活也有碎片，不计任务。':
          !enough?'还缺材料，请查看复活线索。':'使用 '+nameList+' 可复活'+f.name+'。');
        button(nav,'复活'+f.name,()=>check('用 '+nameList+' 复活'+f.name+'，获得'+item(f.piece).name+'？',
          {action:'revive',piece:f.piece,needs:f.needs.slice(),...(f.ticket?{task:f.ticket}:{})}),'accept',
          !here||!v.camp||!enough||!!f.ticket&&!mine);
        if(v.camp)tab('阵营任务','tasks');
        tab('复活图鉴','revive');tab('海滩宝箱','chest');button(nav,'返回场景',()=>go(),'quiet');
      }
      function spoils(q){
        const here=scene===q.room,legacy=j.victory&&!j.spoils;
        const gift=item(j.spoils?.item),preview=item(v.camp==='tuzhu'?'12111':'12110');
        $('title').textContent='巨石阵 · 巨蚊兽战利品';
        $('rules').textContent='按击败时的任务发放。残骸保留一分钟，错过可回来补领。时限、补领和每次一件为本地规则。';
        const row=el('div',null,'intro');
        const prize=gift?gift.name+' × 1':'巨蚊石、古虾石各一枚';
        row.append(image((gift||preview).icon),el('h2',j.victory?(legacy?'旧胜场补领':'本场战利品')+' · '+prize:'先接复活任务，再击败巨蚊兽'),
          el('p','剑龙任务得巨蚊石，欧巴宾海蝎任务得古虾石。没有对应任务得土贝。'),
          el('p','土贝 × '+item('12079').quantity+'　巨蚊石 × '+item('12110').quantity+'　古虾石 × '+item('12111').quantity));
        if(here&&j.victory){
          const body=legacy?{action:'trade',post:'stones'}:{action:'spoils',item:gift.id,server:v.server,eventId:j.spoils.eventId};
          button(row,legacy?'领取双石':'领取'+gift.name,()=>check('领取 '+prize+'？',body,'和场内的残骸共用一次领取记录。'),'accept');
        }
        tab('剑龙','12090',row);tab('欧巴宾海蝎','12091',row);
        list.append(row);
        note(j.victory?(here?'每场仅领一次。战斗盒币、填海石按原胜场结算。':'请到巨石阵补领。'):
          '戴阵营帽去土鱼沟、火焰山或恐龙岛。胜利后点残骸拾取。');
        if(v.camp)tab('阵营任务','tasks');tab('复活图鉴','revive');tab('行囊','bag');
        button(nav,'刷新',refresh,'quiet');button(nav,'返回场景',()=>go(),'quiet');
      }
      function exchange(q){
        if(q.key==='stones')return spoils(q);
        const here=scene===q.room,cost=item(q.cost),gift=item(q.reward);
        $('title').textContent=places[q.room]+' · '+q.name;
        $('rules').textContent='本地重建规则 · 每次只换一份。仙菇每十分钟的前五分钟出现一次，不可交易。';
        const wait=j.mushroom.seconds;
        const label=cost?'交出 1 件'+cost.name+'，得到'+gift.name+'。':
          j.mushroom.ready?'仙菇冒出头啦！本轮可采一次，约 '+wait+' 秒后消失。':'下一轮仙菇约 '+wait+' 秒后出现，请到时刷新。';
        const can=cost?cost.quantity>0:j.mushroom.ready;
        const guide=cost?cost.name+' × '+cost.quantity+'　去蚂蚁商城或码头、海滩的路易88处购买。':
          '魅影说，复活梁龙和雕齿兽都需要仙菇。看见它冒出头就摘下来吧！';
        const row=el('div',null,'intro');
        row.append(image(gift.icon),el('h2',label),el('p',guide),el('p',gift.name+' × '+gift.quantity));
        if(cost)tab('蚂蚁商城','shop',row);
        if(here){
          const sendTrade=()=>check(label+' 确定吗？',{action:'trade',post:q.key},cost?'确认后才会扣除道具。':'本次不扣盒币。');
          button(row,cost?'交换':'采仙菇',sendTrade,'accept',!can);
          if(!cost)button(row,'刷新',refresh,'quiet');
        }
        list.append(row);note(!here?'请前往'+places[q.room]+'。':can?'准备好后点击确认。':cost?'缺少'+cost.name+'。':'这一轮没有可采的仙菇。');bar();
      }
      function field(trip){
        const tide=trip.key==='tide',here=scene===trip.room,prize=trip.rewards.map(id=>item(id).name).join('、');
        $('title').textContent='海滩 · '+trip.name;
        $('rules').textContent='本地重建规则 · '+prize+'各一件 · 不消耗道具，不记阵营分。';
        if(!here||!trip.saved){
          const row=el('div',null,'intro');
          row.append(image(item(trip.rewards[0]).icon),el('h2',trip.guide),el('p','通关获得：'+prize));
          if(here)button(row,'开始挑战',()=>send({action:'start',game:trip.key,boost:false}),'accept');
          list.append(row);note(here?'题面已准备好，中途离开仍可重试。':'请到海滩点击'+(tide?'海星。':'左上角的灯塔。'));bar();return;
        }
        const {id,board}=trip.saved;
        if(lastRound!==id){lastRound=id;moves=[];}
        const state=replayOuting(board,moves),{won,over,paired,used}=state;
        list.className='play';
        const tray=el('div',null,'field '+trip.key);const half=moves.length%2;
        for(let i=0;i<(tide?10:20);i++){
          const at=moves.at(-1);
          const seen=tide&&(paired.includes(i)||i===at||!half&&moves.at(-2)===i);
          const blocked=tide?(paired.includes(i)||half&&at===i):!state.next.includes(i);
          const cls=tide?paired.includes(i)?'paired':seen?'picked':'':moves.includes(i)?'picked':!board.safe.includes(i)?'pit':'';
          const pos=tide?'贝壳 '+(i+1):'第'+(4-Math.floor(i/5))+'层第'+(1+i%5)+'格';
          const k=button(tray,'',()=>{moves.push(i);show(trip.key);},'cell '+cls,over||!!blocked);
          let alt=pos;
          if(tide){
            const cardId=[...trip.rewards,'12079'][board.cards[i]];
            k.append(image(item(seen?cardId:'12079').icon));
            if(seen)alt+=' '+item(cardId).name;
            else k.append(el('b','?'));
          }else k.append(el('b',moves.includes(i)?'✓':board.safe.includes(i)?4-Math.floor(i/5):'×'));
          k.setAttribute('aria-label',alt);
        }
        const tips=el('aside',null,'tips');
        tips.append(el('b',won?'挑战成功':over?'这里走不通':tide?half?'再翻一个':state.match===false?'没配上':state.match?'配对成功':'翻开贝壳':'从下往上走'),
          el('p',trip.guide),el('strong',tide?'配对 '+paired.length/2+' / 5　剩余 '+(10-used)+' 次':'登塔 '+used+' / 4'));
        list.append(tray,tips);note(won?'点击领取奖励，放入公民背包。':'重试原题不会消耗道具。');
        if(over)button(nav,won?'领取奖励':'结束本局',()=>send({action:'finish',game:trip.key,round:id,moves:[...moves]}),'accept');
        button(nav,'重试原题',()=>{moves=[];show(trip.key);},'quiet',!moves.length);
        tab('探险罗盘','guide');button(nav,'返回场景',()=>go(),'quiet');
      }
      function challenge(a){
        $('title').textContent=a.name+' · '+places[a.room];
        const tool=item(a.tool),here=a.room===scene;
        if(!a.saved||!here){
          const intro=el('section',null,'intro');
          const token=v.camp==='konglong'?'12080':v.camp==='tuzhu'?'12079':a.token;
          intro.append(image(art[a.key]),el('h2',a.guide),el('p','胜利收获：'+item(token).name+(a.extra?'、'+item(a.extra).name:'')),
            el('p',tool.name+' × '+tool.quantity+'　'+tool.note));
          if(here){
            button(intro,'免费开始',()=>send({action:'start',game:a.key,boost:false}),'accept');
            button(intro,'用'+tool.name,()=>check('使用 1 件'+tool.name+'开始挑战？',{action:'start',game:a.key,boost:true}),'',!tool.quantity);
          }
          list.append(intro);note(here?'每局独立出题。中途离开后可重试同一题，不重复扣除道具。':'请先到'+places[a.room]+'，点击「'+a.name+'」。');
          bar();return;
        }
        const {id,board}=a.saved;
        if(lastRound!==id){lastRound=id;moves=[];}
        const state=play(board,moves),{won,over,last,next,goal,hits,max,turn}=state;
        const prev=moves[turn-1],hints={bird:'鸟',nest:'飞虫',fruit:'果实',glue:'鼻涕龙'};
        list.className='play';
        const grid=el('div',null,'field '+a.key);
        for(let i=0;i<HEIGHT*WIDTH;i++){
          const row=Math.floor(i/WIDTH)+1,col=1+i%WIDTH;
          const marked=state.left?.includes(i)||next?.[0]===i;
          const focus=prev===i,fruit=a.key==='fruit';
          const allowed=!over&&(!fruit||!turn||Math.abs(col-1-prev%WIDTH)+Math.abs(row-1-Math.floor(prev/WIDTH))===1);
          const pos='第'+row+'行第'+col+'列';
          const cell=button(grid,'',()=>{moves.push(i);show(a.key);},
            'cell'+(focus?' picked':'')+(fruit&&turn&&allowed?' reach':''),!allowed);
          cell.setAttribute('aria-label',pos+(marked?' '+hints[a.key]:''));
          if(marked)cell.append(image(art[a.key]));
          if(focus&&!marked)cell.append(el('b',last?(last.hit?'✓':'×'):String(turn)));
        }
        const tips=el('aside',null,'tips');
        const cue=next?'第 '+(1+Math.floor(next[0]/WIDTH))+' 排　'+(next[1]<0?'← 左移 ':'右移 → ')+Math.abs(next[1])+' 格':
          won?'全数完成！':over?'再试一次吧':a.key==='fruit'?'走到亮起的格子':a.key==='nest'?'驱赶飞虫':'撒谷招鸟';
        tips.append(el('b',cue),el('p',a.guide),el('strong','进度 '+hits+' / '+goal+'　剩余 '+(max-turn)+' 步'),
          el('small',board.boost?'已用 '+tool.name+' · '+tool.note:'免费挑战'));
        if(last)tips.append(el('small',last.hit?'刚才粘住了！':'上次落在第 '+(last.target%WIDTH+1)+' 列。'));
        list.append(grid,tips);
        note(won?'点击领取奖励，结算后道具才会放进公民背包。':over?'这一局可以重试原题，或结束后另开新题。':'离开只保留本局题面与已用道具；同一题只结算一次。');
        if(over)button(nav,won?'领取奖励':'结束本局',()=>send({action:'finish',game:a.key,round:id,moves:[...moves]}),'accept');
        button(nav,'重试原题',()=>{moves=[];show(a.key);},'quiet',!turn);
        tab('探险罗盘','guide');button(nav,'返回场景',()=>go(),'quiet');
      }
      if(body?.action==='start')page=body.game;
      if(body?.action==='finish'){page='guide';moves=[];lastRound='';}
      if(item(page)&&!task(page))page=v.rescue?.donations.some(d=>d.id===page)?'rescue':'bag';
      if(body?.action==='rescueDrop')page='vortex';
      if(body?.action==='rescueClaim'||body?.action==='rescueStart')page='rescue';
      if(body?.action==='revive')page=r.finished?'tasks':'revive';
      if(body?.action==='fossil-accept'||body?.action==='fossil-cancel')page=body.piece;
      if(body?.action==='open'||body?.action==='seaChest')page='chest';
      show(page||scenePages[scene]||'guide');
      if(body?.action==='spoils')note((source.replayed?'已核对原收据，未重复发放。':'已拾取战利品！')+item(body.item).name+' × 1');
      if(body?.action==='potion'||body?.action==='trade')note('已放入背包：'+r.rewards.map(id=>item(id).name+' × 1').join('、')+(r.coins?'　盒币 '+r.coins:''));
      if(body?.action==='rescueStart')note('已接受任务！可以分次投入，收集进度会保留。');
      if(body?.action==='rescueDrop')note((source.replayed?'已核对上次投料：':'已投入 ')+item(r.item).name+' × '+r.quantity+'。'+
        (v.rescue.status==='ready'?'三种材料都齐啦，找闪电又又领奖！':v.rescue.status==='claimed'?'谢谢支援，谢礼已领过。':'继续收集吧！'));
      if(body?.action==='rescueClaim')note('谢礼已入包：'+r.reward.coins+' 盒币、'+r.reward.honor+' 荣誉值、香蕉炸弹 × '+r.reward.bombs+'。打开魔法盒就能放烟花！');
      if(body?.action==='fossil-accept'||body?.action==='fossil-cancel'){
        const f=task(body.piece);
        note((source.replayed?'原收据已核对。':'')+(f.ticket?'已接取复活'+f.name+'的任务，收齐材料后回来吧！':
          f.name+'当前没有进行中的任务。材料和碎片仍在行囊里。'));
      }
      if(body?.action==='revive')note(source.replayed?'原收据已核对，'+task(body.piece).name+'已复活过，本次没有再扣材料。':(r.finished?'任务完成！':'复活成功！')+task(body.piece).name+'醒来了，你得到了'+item(body.piece).name+'！');
      if(body?.action==='seaChest')note('海上宝藏已入包：'+r.gems.join('、')+(r.rewards?'、黄药水':'')+'。'+(j.seaChest?'还有下一份可以领取。':''));
      if(body?.action==='open')note('宝箱开启！龙骨神王已放进公民背包的盒帽栏。');
      if(body?.action==='finish')note((r.won?'挑战成功！已放入背包：'+r.rewards.map(id=>item(id).name+' × 1').join('、')+'。':'本局已结束，可以再次挑战！')+(r.sagaStage===8?' 「败走麦城」可回中央车站找烦不怕领奖。':''));
      if(body?.action==='ant-hat'){
        const bill=r.payment,hat=allHats(source).find(g=>g.id===body.item);
        if(bill.currency==='coins'){
          note((source.replayed?'已核对原收据':'买到'+hat.name+'了')+'　'+bill.balanceBefore+' → '+bill.balanceAfter+' 盒币'+
            '\n现有 '+p.coins+' 盒币　·　可去背包试戴。');return;
        }
        note((source.replayed?'已核对原收据':'买到'+hat.name+'了')+'　'+bill.balanceBefore+' → '+bill.balanceAfter+' 盒晶'+
          (hat.points?'　·　商城积分 +'+hat.points:'')+
          '\n现有 '+source.boxCrystals.balance+' 盒晶　·　商城积分 '+source.boxCrystals.mallPoints);
      }
      if(body?.action==='ant-wand'){
        note((source.replayed?'已核对原收据':'买到公主魔法棒了')+'　'+r.balanceBefore+' → '+r.balanceAfter+' 盒币'+
          '\n这笔订单增加 1 支，魔法盒里现有 '+source.wand.count+' 支。');
        return;
      }
      if(body?.action==='ant-ammo'){
        const name=v.ammo.find(a=>a.id===body.item).name;
        note((source.replayed?'已核对原收据，未重复购买。':'已放入背包。')+name+' +'+body.quantity+'　盒币 '+r.coins+'　随身 '+p.coins+' 盒币');
      }
      if(['exchange','buy','resupply'].includes(body?.action))note((source.replayed?'已查到收据：':'')+item(body.item).name+(body.action==='exchange'?' −':' +')+body.quantity+'　盒币 '+(r.coins>0?'+':'')+r.coins+'　随身 '+p.coins+' 盒币');
    }
  });
})(window);
