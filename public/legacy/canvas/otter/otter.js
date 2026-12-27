// 7k7k 173065 and 174723 give the route. Cooking, fruit, ice melon and
// theater checks use the server's current view. The notebook never runs them.
(function(root){
  'use strict';
  const host=root.parent,api=host.BoxAPI,current=()=>api?.getProfile?.();
  const {account,scene,server}=current()||{},target={account,scene,server};
  const actions=['enroll','horse','child','hut','continue','report','ask','melon','mother','invite','finish'];
  const rooms=[null,'inn','tribe','beach',null,'book','tribe','tribe','5','beach','5'];
  const labels=['接取第一章','问小马枪枪','请教小土著','找到小屋','接取第二章','问啾啾','再问小土著','核对冰西瓜','找克拉妈妈','邀请水獭','演出后回访'];
  const meals={'12071':'四宝盘盘','12070':'五宝盒盒','12069':'多宝锅锅'};
  const privateRooms=new Set(['home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1','garden1',
    'mushroom1','story1act1','spriteTrial','trialFire','trialWater','trialWood','trialThunder','trialCave','tang','hmos']);
  const confined=s=>s==='dada'||s==='divingroom';
  const publicRoom=s=>typeof s==='string'&&!!s&&!privateRooms.has(s)&&!confined(s);
  const owner=p=>p?.visitOwner||(privateRooms.has(scene)?account:'');
  const yard=owner(current()),team=current()?.visitTeamId??null;
  const isPublic=publicRoom(scene)&&!yard&&team===null;
  const shark=id=>['shark','10033'].includes(String(id));
  const owns=p=>p?.inventory?.caps?.some(row=>Array.isArray(row)&&shark(row[0]))===true;
  const wearing=p=>owns(p)&&shark(p.outfit?.hat);
  function melons(p){
    if(!Array.isArray(p?.inventory?.items))return NaN;
    let total=0;
    for(const row of p.inventory.items){
      if(!Array.isArray(row)||String(row[1])!=='12099')continue;
      const n=row[3]===undefined?1:row[3];
      if(Number.isSafeInteger(n)&&n>0&&n<=1000000)total+=n;
    }
    return total;
  }
  const get=id=>document.getElementById(id),list=get('list'),nav=get('nav'),hint=get('hint');
  const key='otter:pending:'+account,events=['box:profile','box:logout','box:scenechanged'];
  const nat=n=>Number.isSafeInteger(n)&&n>=0,station=n=>nat(n)&&n>=1&&n<=120;
  const ticket=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
  const date=ms=>new Date(ms+28800000).toISOString().slice(0,16).replace('T',' ');
  const same=p=>p?.account===account&&p.scene===scene&&p.server===server;
  const actor=p=>same(p)&&owner(p)===yard&&(p.visitTeamId??null)===team;
  const progress=(p,s)=>(p?.otterStory?.step??0)===s.step&&
    (s.step!==1||s.shark===wearing(p))&&(s.step!==7||s.melons===melons(p));
  let closed=false,loading=null,view=null,epoch,pending=null,mode='story';
  function present(){
    return !closed&&root.frameElement?.isConnected&&host.BoxAPI===api&&!location.hash&&
      typeof account==='string'&&/^[1-9]\d{6}$/.test(account)&&station(server)&&actor(current())&&host.BoxScenes?.current===scene;
  }
  function ready(){
    const net=host.BoxOnline,r=net?.room;
    return present()&&net?.ready&&r?.scene===scene&&r.server===server&&(r.owner||'')===yard&&(r.teamId??null)===team;
  }
  const site=(step,s)=>publicRoom(s)&&(!rooms[step]||s===rooms[step]);
  const sameLine=(a,b)=>['action','scene','server','at','step'].every(k=>a[k]===b[k]);
  function validOrder(o){
    const b=o?.body;
    return nat(b?.step)&&b.step<actions.length&&b.action===actions[b.step]&&Object.keys(b).length===5&&
      b.confirmed===true&&ticket(b.ticket)&&typeof b.requestId==='string'&&/^[-A-Za-z0-9_]{12,80}$/.test(b.requestId)&&
      station(o.server)&&site(b.step,o.scene);
  }
  function eligible(s){
    switch(s.step){
      case 1:return s.shark;
      case 2:return !!s.meal;
      case 3:return s.fruit;
      case 7:return s.melons>=5;
      case 10:return s.show;
      default:return !s.done;
    }
  }
  const here=s=>isPublic&&site(s.step,scene)&&eligible(s);
  function verified(data,b){
    const p=data?.profile,s=data?.story,r=data?.receipt;
    if(!actor(p)||!nat(p.revision)||!Array.isArray(p.inventory?.items)||!Array.isArray(p.inventory?.caps)||
       !same(s)||!ticket(s.ticket)||!Array.isArray(s.history)||s.history.length>actions.length||
       s.shark!==wearing(p)||!nat(s.melons)||s.melons!==melons(p))return false;
    const n=s.history.length;
    if(s.step!==n||s.done!==(n===actions.length)||!(p.otterStory===undefined&&n===0||p.otterStory?.step===n)||
       (s.meal===null?n>2:n<2||typeof s.meal!=='string'||!Object.hasOwn(meals,s.meal))||
       typeof s.fruit!=='boolean'||(s.fruit?n<3:n>3)||typeof s.show!=='boolean'||(s.show?n<10:n>10))return false;
    for(let i=0;i<n;i++){
      const h=s.history[i];
      if(h?.action!==actions[i]||h.step!==i+1||!site(i,h.scene)||!station(h.server)||!nat(h.at)||h.at>=8640000000000000-28800000)return false;
    }
    if(view&&(n<view.step||view.history.some((h,i)=>!sameLine(h,s.history[i]))||
       view.meal&&s.meal!==view.meal||view.fruit&&!s.fruit||view.show&&!s.show))return false;
    if(!b)return r===undefined&&data.replayed===undefined;
    const h=s.history[b.step];
    if(!h||!validOrder(pending)||!r||!sameLine(r,h)||r.ticket!==b.ticket||r.ticket===s.ticket||r.requestId!==b.requestId||
       r.server!==pending.server||r.scene!==pending.scene||typeof data.replayed!=='boolean')return false;
    if(data.replayed)return true;
    if(b.check||!isPublic||n!==b.step+1||r.scene!==scene||r.server!==server||b.action==='horse'&&!s.shark)return false;
    // The original account may use the melons later. Only a fresh check must
    // still have exactly the amount displayed before the player's confirmation.
    return b.action!=='melon'||s.melons>=5&&s.melons===view?.melons;
  }
  function remember(o){
    pending=o;
    try{
      if(o)root.sessionStorage.setItem(key,JSON.stringify(o));
      else root.sessionStorage.removeItem(key);
    }catch{}
  }
  function el(tag,label,cls){
    const n=document.createElement(tag);
    if(label!=null)n.textContent=label;
    if(cls)n.className=cls;
    return n;
  }
  function disable(){
    for(const layer of [list,nav])for(const b of layer.querySelectorAll('button'))if(b.id!=='leave')b.disabled=true;
  }
  let lastTap;
  function action(id,label,fn,cls,container=nav){
    const b=el('button',label,cls);b.id=id;b.type='button';
    b.addEventListener('click',event=>{
      if(closed||loading&&id!=='leave'||b.disabled||!b.isConnected)return;
      if(!present())return leave();
      // 快速回单可能在原位换上下一步的确认键。键盘激活不受影响。
      if(fn===send&&(event.detail>0||event.pointerType)){
        const {clientX:x,clientY:y,timeStamp:t}=event;
        if(lastTap&&t-lastTap.t<400&&Math.hypot(x-lastTap.x,y-lastTap.y)<16)return;
        lastTap={x,y,t};
      }
      fn();
    });
    container.append(b);
  }
  function trip(id,label,cls='accept',container=nav){
    action('to-'+id,label,()=>{
      if(!ready()||epoch!==host.BoxOnline.sceneEpoch)return blocked('站台已变化，请重读手记。');
      disable();
      host.postMessage({type:'box-world:journey-go',rule:'otter',destination:id,target:{...target}},location.origin);
    },cls,container);
  }
  function page(title,cls='words'){
    const sheet=el('article',null,'page'),body=el('div',null,cls);
    sheet.append(el('h2',title),body);list.append(sheet);return body;
  }
  function picture(s){
    const step=s.step,first=step<4,limit=first?4:7,done=first?step:step-4;
    const side=page(first?'第一章 · 海滩小屋':'第二章 · 一张请柬','spread');
    const [map,name]=[
      ['beach','海滩'],['inn','潜水客栈 · 小马枪枪'],s.meal?['tribe','土著部落']:['nongshe','农舍 · 食品加工机'],
      s.fruit?['beach','海滩 · 探险罗盘']:['tribe','土著部落 · 果实大丰收'],
      ['beach','海滩'],['book','盒子书屋 · 啾啾'],['tribe','土著部落 · 小土著'],
      s.melons>=5?['tribe','土著部落 · 核对冰西瓜']:['snowMount','冰淇淋雪山 · 挖宝'],
      ['5','妞妞小庄 · 克拉妈妈'],['beach','海滩 · 探望水獭'],
      s.show?['5','妞妞小庄 · 克拉妈妈']:['restored/home-yard-flower-clean-v1','自家院子 · 百盒汇'],
      ['5','妞妞小庄 · 克拉妈妈']
    ][step];
    const fig=el('figure',null,'picture');
    function img(src,cls,wrap=fig){
      const n=el('img',null,cls);n.alt='';n.src=src;n.draggable=false;wrap.append(n);
    }
    img('/map/'+map+(map.includes('/')?'.png':'.jpg'),'map');
    const character=step===1?'qiangqiang-classic':step===5?'jiujiu':step>=8&&!(step===10&&!s.show)?'kela-classic':null;
    if(character)img('../../world-atlas/assets/characters/'+character+'.png','portrait');
    if(step===1&&!s.shark)img('../mall/assets/wear/shark.png','icon');
    if(step===2&&!s.meal){
      const row=el('div',null,'food');
      for(const id of [0,1,2,4])img('../supperzzle/img/uni/'+id+'.png','',row);
      fig.append(row);
    }
    if(map==='tribe'&&step<4)img('../island/fruit.svg','icon');
    if(step===6||step===7)img('../../UI/item/12099.svg','icon');
    if(step===10&&!s.show)fig.append(el('span',null,'dragon'));
    fig.append(el('figcaption',name));
    const stats=el('div',null,'ledger'),bar=el('div',null,'track');
    bar.setAttribute('aria-hidden','true');
    for(let i=0;i<limit;i++)bar.append(el('i',null,i<done?'passed':''));
    const label=['准备出发',s.shark?'鲨鱼帽已戴好':'需要鲨鱼帽',s.meal?'新做了'+meals[s.meal]:'还没新做套餐',
      s.fruit?'已赢果实大丰收':'等待新的胜局','第一章完成','找啾啾','第二次问小土著',
      '冰西瓜现有 '+s.melons+' 块','已核对五块冰西瓜','和克拉妈妈一起去',
      s.show?'《丑小龙的梦想》已谢幕':'等待自家演出','两章已完成'][step];
    stats.append(el('b','本章进度'),el('span',done+' / '+limit+' 步'),bar,el('p',label));
    side.append(fig,stats);
  }
  function history(s){
    for(const [chapter,rows] of [['第一章 · 海滩小屋',s.history.slice(0,4)],['第二章 · 一张请柬',s.history.slice(4)]]){
      const items=page(chapter,'records');
      if(!rows.length)items.append(el('p','还没有接取这一章。','empty'));
      for(const r of rows){
        const row=el('div'),title=r.action==='child'?meals[s.meal]+' · 问路':labels[r.step-1];
        row.className='stamp';
        row.append(el('b',title),el('small',date(r.at)+' · '+r.server+' 站'));items.append(row);
      }
    }
    hint.textContent='按北京时间记录每步确认，回顾不重复办理。';
    action('back','返回手记',()=>{mode='story';draw();},'accept');
  }
  function island(destination){
    const shore=destination==='beach';
    const label=({tribe:shore?'回恐龙岛':destination==='fruit'?'去搬果实':'找小土著',
      dinosaur:shore?'去海滩':'去土著部落',beach:shore?'打开探险罗盘':'去恐龙岛',
      stonehenge:'回海滩',forest:'回恐龙岛',mouth:'回恐龙岛',matou:'回码头候船','4':'去码头'})[scene];
    trip(destination,label||'查看上岛路线');
    hint.textContent=({tribe:shore?'由西瓜船回恐龙岛，再从西边回海滩。':destination==='fruit'?'赢了记得点「领取奖励」，等结算后再翻手记。':'找小土著，选「寂寞的水獭」。',
      dinosaur:shore?'从恐龙岛西边回到海滩。':'点岛上的西瓜船，前往土著部落。',
      beach:'从海滩进恐龙岛，再乘西瓜船去土著部落。'})[scene]||
      '在城东码头戴好救生圈，乘哒哒号到海滩。具备直飞条件的也可登岛。';
  }
  function draw(message){
    const s=view,step=s.step,at=here(s),confirm=mode==='confirm',review=mode==='review';
    list.replaceChildren();list.focus({preventScroll:true});nav.replaceChildren();
    hint.className='';hint.textContent='到达后再打开手记，逐步确认。';
    if(review)history(s);
    else{
      picture(s);
      function say(title,line,detail,note){
        const column=page(title);
        column.append(el('p',line,'say'),el('p',detail));
        if(note)column.append(el('p',note,'note'));
      }
      const submit=label=>action('confirm-'+actions[step],label,send,'accept');
      if(s.done){
        say('留给水獭的座位','“下次来，还是给你留这个位置。”','你和克拉妈妈去探望了水獭，又为它演完了《丑小龙的梦想》。','两章的足迹都留在手记里，随时可以翻看。');
        hint.textContent='两章已完成。回顾不会重复演出或核对物品。';
      }else if(confined(scene)){
        say('等上岸再出发','手记已记下你的进度。',scene==='dada'?'请等哒哒号靠岸，再从任务书打开本章。':'先从潜水客栈的舱门退房，再从任务书打开本章。');
        hint.textContent='旅途中可以回顾已完成的步骤。';
      }else if(step===0||step===4){
        if(step===0)say('海边的小伙伴','听说海滩住着一只寂寞的水獭。它在哪儿呢？','接下第一章，戴上鲨鱼帽，去马里亚纳的潜水客栈找小马枪枪。','缺鲨鱼帽时，先去巴拉布城东的码头租借。');
        else say('找到它的家了！','海滩上的小屋静悄悄的。水獭为什么不愿出门呢？','从这里接取第二章，去盒子书屋向啾啾打听。','先前做的套餐和果实胜局已记在第一章。');
        if(at)submit(labels[step]);
        hint.textContent=at?'两章分开接取，做完第一章即可继续。':'请回到公共场景，从任务书接取。';
      }else if(step===1){
        if(!s.shark){
          const has=owns(current());
          say('先戴好鲨鱼帽',has?'背包里已经有鲨鱼帽了。':'去巴拉布城东的码头，找到鲨鱼帽出租处。',
            has?'在背包里换上帽子，再打开手记。':'自行选择租期和费用，确认租借并戴好，再去马里亚纳。','到潜水客栈后，点小马枪枪，选「寂寞的水獭」。');
          trip('shark',has?'去背包戴帽':'去码头看租期');
        }else if(!at){
          say('谁知道水獭住哪儿？','先去马里亚纳的潜水客栈。','找小马枪枪，选「寂寞的水獭」。','到场前请一直戴好鲨鱼帽。');
          trip('inn','找小马枪枪');
        }else{
          say('小马枪枪的请求','“能先帮我做一份套餐吗？水獭的事，你可以去问小土著。”','答应后，去妞妞小庄的农舍加工一份新套餐。','本机任选一种配方。原有成品不计，做完不用卖。');
          submit('答应小马枪枪');
        }
      }else if(step===2&&!s.meal){
        say('新做一份套餐','到农舍点「食品加工机」。任选一份，点「加工一份」再确认。','缺原料就到咖啡馆二楼玩「快餐对对碰 · 收食材」，记得收好食材。','四宝盘盘要啃得鸭、米当老、下气可乐和上好薯条各 3 份。');
        trip('coffee2','去收食材','');trip('nongshe','去农舍加工');
        hint.textContent='加工会消耗配方中的原料。手记不收走成品，做好后刷新。';
      }else if((step===2||step===6)&&!at){
        say(step===2?'带着线索去部落':'再问问小土著',step===2?meals[s.meal]+'做好了！去土著部落找小土著。':'啾啾请你回土著部落一趟。',
          '从海滩进恐龙岛，再点西瓜船去土著部落。到了以后找小土著。','点「寂寞的水獭」，这一步不用交换麻瓜。');
        island('tribe');
      }else if(step===2){
        say('小土著的果摊','“我知道海滩上有间小屋。你先帮我把这些果实搬完，好吗？”','答应后，在部落新开一局「果实大丰收」，同站赢一局再去海滩。','新开胜一局是本机重温规则。');
        submit('答应搬果实');
      }else if(step===3&&!s.fruit){
        say('果实大丰收','到土著部落点果摊，选「免费开始」。','任选起点，沿上下左右的相邻格移动。普通局用 14 步收齐 9 个果实。','不用买引力钩。先结束旧局，新开获胜后点「领取奖励」结算。');
        island('fruit');
      }else if((step===3||step===9)&&!at){
        say(step===3?'小屋就在海滩':'一起去看水獭',step===3?'果实都搬完了，该去海滩找小屋了。':'克拉妈妈准备好和你一起去海滩了。',
          '在部落可乘西瓜船回恐龙岛，再从岛西边回海滩。','到海滩后，从「探险罗盘」或任务书打开本章。');
        island('beach');
      }else if(step===3){
        say('海风里的小屋','沿着海滩找过去，你终于找到了水獭的小屋。','在手记里记下这次发现，就能翻到第二章。','小屋的原位置尚不明确，本机在这页确认找到。');
        submit('确认找到小屋');
      }else if(step===5){
        say('啾啾有话说',at?'“水獭一直不出门？小土著也许知道缘由，去问问他吧。”':'去巴拉布城东，进盒子书屋。',at?'这次要去问问小土著，水獭为什么总是独自待在家里。':'点啾啾，在对话里选「寂寞的水獭」。');
        if(at)submit('记下啾啾的线索');else trip('book','去找啾啾');
      }else if(step===6){
        say('小土著想吃冰西瓜','“我去问问老酋长。你能带五块冰西瓜回来吗？”','在冰淇淋雪山挖宝可以得到冰西瓜。','本机也认背包里的旧冰西瓜。回来后手动核对五块，不扣物品。');
        submit('答应找冰西瓜');
      }else if(step===7){
        if(s.melons<5){
          say('还缺 '+(5-s.melons)+' 块冰西瓜','去 BOX 乐园的冰淇淋雪山，点「雪山挖宝」。',
            '本机每局达到 100 分且结算成功，背包可得 1 块。凑齐 5 块再回土著部落。',
            '按当前持有量核对。木筏上用掉的冰西瓜要先补齐。');
          trip('snowMount','去雪山挖宝');hint.textContent='雪山分数门槛沿用本机挖宝规则，结算后可刷新手记。';
        }else if(!at){
          say('五块冰西瓜齐了','回土著部落找小土著。','从海滩上恐龙岛，乘西瓜船到部落，选「寂寞的水獭」。','本机只核对背包当前数量。确认前请至少保留 5 块。');
          island('tribe');
        }else if(confirm){
          say('确认核对五块？','背包现有 '+s.melons+' 块冰西瓜。','本机只核对其中 5 块，确认后背包仍有 '+s.melons+' 块。','确认后记下老酋长的消息。取消不会改变这一步。');
          action('cancel','暂不核对',()=>{mode='story';draw();});
          submit('确认核对 · 不扣除');
          hint.textContent='本机允许使用原有库存，核对不扣物品。';
        }else{
          say('把冰西瓜带给小土著','小土著等你带回五块冰西瓜，好告诉你老酋长的消息。','背包现有 '+s.melons+' 块，已经够了。','本机只核对数量，不会拿走背包里的冰西瓜。下一页可以取消。');
          action('prepare','查看核对数量',()=>{mode='confirm';draw();},'accept');
        }
      }else if(step===8||step===10&&s.show){
        if(step===8){
          say('水獭为什么躲起来？','老酋长说，过去有人取笑水獭的模样，它才一直不愿出门。',
            at?'克拉妈妈说：“咱们一起去看看它吧。百盒汇要开演了，你愿意请它来吗？”':'去妞妞小庄找克拉妈妈，选「寂寞的水獭」。','冰西瓜已经核对完，之后使用不影响手记。');
        }else{
          say('谢幕了！','你在自家院子演完了《丑小龙的梦想》。',at?'克拉妈妈笑着说：“谢谢你给水獭留了一个座位。下回也叫上它吧！”':'回妞妞小庄，把演出顺利结束的消息告诉克拉妈妈。');
        }
        if(at)submit(step===8?'一起去探望':'向克拉妈妈回报');else trip('5','找克拉妈妈');
      }else if(step===9){
        say('这张请柬送给你','“水獭，我想请你来看《丑小龙的梦想》。你愿意来吗？”','发出邀请后，回自己小家的院子开一场新戏。','这是手记里的邀请，不需要向好友发消息。');
        submit('邀请水獭看戏');
      }else{
        const own=['home','homeEarly'].includes(scene)&&yard===account&&team===null;
        say('为水獭演一场戏','在自家院子点「百盒汇」，选《丑小龙的梦想》。','新开演出，亲自扮演一个角色，在同一站演到谢幕。','本机可独演或合演。去别人家参演、只选角色或提前离开均不计。');
        trip('theater',own?'打开百盒汇':'回自家院子');hint.textContent='演完后再读手记，回妞妞小庄找克拉妈妈。';
      }
      if(!confirm&&step)action('record','回顾两章',()=>{mode='review';draw();});
      if(!confirm)action('refresh','刷新',()=>load(),'quiet');
    }
    if(message)hint.textContent=message;
    if(!confirm)trip('missions','任务书','quiet');
    action('leave','返回场景',leave,'quiet');
  }
  function blocked(message,missing=false){
    view=null;mode='story';list.replaceChildren();nav.replaceChildren();
    const one=page(pending?'核对收据':'重读手记'),two=page('下一步');
    one.append(el('p',message,'say'));
    if(pending){
      const b=pending.body;
      one.append(el('p','第 '+pending.server+' 站 · '+labels[b.step]),el('p','单号末八位 '+b.requestId.slice(-8),'note'));
      two.append(el('p','核对时只查询这一次的确认记录。'),el('p',missing?'若稍后仍然查不到，先读最新进度，再决定要不要重新确认。':'重登或换站后也可以查原收据。','note'));
    }else two.append(el('p','等当前站台和房间同步后，再点刷新。'));
    hint.className='error';hint.textContent=pending?'只核对原单，不会补交。':'重读手记后再确认。';
    if(pending)action('check',missing?'再次核对':'核对收据',()=>load({...pending.body,check:true}),'accept');
    if(!pending||missing)action('reload',missing?'查看当前进度':'刷新',()=>{remember(null);load();},'quiet');
    action('leave','返回场景',leave,'quiet');
  }
  function send(){
    if(!view||loading||pending||!here(view)||view.step===7&&mode!=='confirm')return;
    if(!ready()||epoch!==host.BoxOnline.sceneEpoch||!progress(current(),view))
      return blocked('站台、进度或物品有变化，请刷新后重新核对。');
    const requestId=Array.from(root.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    const {step,ticket}=view;
    const body={action:actions[step],step,ticket,requestId,confirmed:true};
    remember({body,scene,server});load(body);
  }
  async function load(body){
    if(loading||!present())return;
    if(!ready())return blocked('站台还没连好。请等房间同步后再试。');
    const op=loading=new AbortController(),stamp=host.BoxOnline.sceneEpoch;
    hint.className='';hint.textContent=body?.check?'正在核对原单……':body?'正在确认……':'正在重读手记……';
    disable();
    let packet,code;
    try{
      packet=await api.request('/api/otter-story'+(body?'/action':''),{
        method:body?'POST':'GET',body,adoptProfile:false,signal:op.signal
      });
    }catch(error){code=error?.code;}
    if(loading!==op)return;
    loading=null;
    if(!present())return leave();
    if(!ready()||stamp!==host.BoxOnline.sceneEpoch)return blocked('连接已变化，请核对进度。');
    if(!verified(packet,body)){
      const messages={
        FIELDS:'手记内容不完整。',ROOM:'请等当前场景连接好后再试。',PLACE:'请先回到相应地点。',
        SHARK:'请先戴好鲨鱼帽。',MEAL:'请先在农舍新做一份套餐。',FRUIT:'请在部落新开并赢一局果实大丰收。',
        MELONS:'请带齐五块冰西瓜。',SHOW:'请在自家完整演完《丑小龙的梦想》。',
        ORDER:'这一步的进度已变化。',STALE:'站台、位置或物品已变化。',
        RECORD:'手记和记录不符。',CONFLICT:'请核对原单和当前进度。',
        MISSING:'暂未查到这张收据。可以稍后再查，或查看最新进度。',PAUSE:'正在更新，请稍后再试。'
      };
      const prefix='OTTER_STORY_',kind=typeof code==='string'&&code.startsWith(prefix)?code.slice(prefix.length):'';
      const known=Object.hasOwn(messages,kind);
      if(body&&!body.check&&known&&kind!=='CONFLICT')remember(null);
      return blocked(known?messages[kind]:'没有收到相符的手记，请稍后重读。',kind==='MISSING'||kind==='CONFLICT');
    }
    const p=packet.profile;
    if(p.revision<current().revision)return blocked('资料已有更新，请重读手记。');
    if(!body&&pending)return blocked('上次确认后还没看到结果，请先查这张收据。');
    if(body)remember(null);
    const r=packet.receipt;
    epoch=stamp;view=packet.story;mode='story';
    // 刚到期的租帽会在读取时被移除，不一定提升资料版本。
    if(body||p.revision>current().revision&&(!progress(current(),view)||owns(p)!==owns(current()))||
       view.step===1&&owns(current())&&!owns(p))api.adopt(p);
    if(!present())return;
    draw(r?(packet.replayed?'原收据已核对 · ':'已记下 · ')+labels[body.step]+' · 第 '+r.server+' 站 · '+date(r.at)+'（北京时间）':'');
  }
  function close(){
    if(closed)return;
    closed=true;loading?.abort();loading=view=pending=null;
    for(const name of events)host.removeEventListener(name,change);
    for(const id of ['list','nav','hint'])get(id).replaceChildren();
  }
  function leave(){
    if(!closed&&root.frameElement?.isConnected)host.postMessage({type:'box-world-close-game'},location.origin);
    close();
  }
  function change(e){
    if(e.type==='box:logout'||!present())return leave();
    if(!loading&&!pending&&view&&!progress(current(),view))load();
  }
  root.BoxOtter=Object.freeze({close});
  root.addEventListener('pagehide',close,{once:true});
  root.addEventListener('hashchange',leave);
  root.addEventListener('keydown',e=>{
    if(closed)return;
    if(e.key==='Escape'){
      e.preventDefault();
      if(mode!=='story'&&!loading){mode='story';draw();}else leave();
    }
    if(e.repeat&&[' ','Enter'].includes(e.key))e.preventDefault();
  });
  if(!present()){
    hint.textContent='请在当前场景，从任务书或人物对话打开手记。';
    if(root.frameElement)action('leave','返回场景',leave);
    return;
  }
  for(const event of events)host.addEventListener(event,change);
  try{
    const order=JSON.parse(root.sessionStorage.getItem(key));
    if(validOrder(order))pending=order;
  }catch{}
  action('leave','返回场景',leave,'quiet');
  load();
})(window);
