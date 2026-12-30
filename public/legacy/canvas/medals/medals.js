(function(root){
  'use strict';
  const ids=['50005','50004','50006','50008','50000','50001','50002','50003','red-flag','ring-mystery','ring-battle','ring-all','ring-attacks','50015','ring-defenses','career-football','career-chef','career-gamer','career-angel','career-racer'];
  ids.push(...Array.from({length:9},(_,i)=>'trial-tower-'+(i+1)),...Array.from({length:14},(_,i)=>'trial-area-'+(i+1)));
  ids.push('weapon-broom',...[4,8,9,11,23,31,32].map(n=>'weapon-'+(61020000+n)));
  const masks=['塔层面具','三国面具','副本面具'];
  const saga=['guanhai','chengzhiyuan','zhangyan','zhangfei','zhangxiu','xushu'].map(id=>'mask-'+id);
  ids.push(...Array.from({length:9},(_,i)=>'mask-tower-'+(i+1)),...saga,
    'mask-pulse','mask-cicada',...[1,5,6,7,8,9,10].map(n=>'mask-area-'+n));
  const friendSets=[
    [['牛刀小试','磨刀擦枪','越战越勇','坚甲利兵'],'沙葫芦 × 10、密令 × 150、苦石莲 × 5'],
    [['百战不跆','身经百战','无往不利','好战之徒'],'狼头喇叭 × 10、密令 × 150、枸杞 × 5'],
    [['渐露锋芒','十战十胜','兵强马壮','精锐之师'],'大手巴掌 × 10（本机纪念物）、密令 × 150、金银花 × 5'],
    [['百战百胜','骁勇善战','武艺超群','战无不胜'],'隐卫战甲盒帽 × 1（外观为本机示意）']
  ];
  const friendNames=friendSets.flatMap(set=>set[0]),friendStart=ids.length;
  const friendIds=friendNames.map((_,i)=>'challenge-friend-'+(i+1));
  // Earlier versions expose only complete sets. Counts use one total capped
  // at each set's own final milestone, even when a later set is visible.
  function validFriend(m,i,total){
    const cap=4*(1+Math.floor(i/4)),n=Math.min(total,cap);
    return m.source==='challenge'&&m.name===friendNames[i]+'勋章'&&m.required===i+1&&
      whole(total)&&m.count===n&&m.eligible===(n>=m.required);
  }
  const trials=['守塔首领','勇者试炼 · 上','勇者试炼 · 下'];
  const group=m=>m.id.startsWith('mask-')?(m.id.startsWith('mask-tower-')?0:saga.includes(m.id)?1:2):
    m.id.startsWith('trial-tower-')?0:Number(m.id.slice(11))<=7?1:2;
  const titles={town:'公民勋章册',rally:'龙虎勋章',ring:'擂台勋章',traffic:'小交警',career:'职业勋章',trial:'隐卫试炼勋章',weapon:'武器勋章',mask:'面具勋章',minigame:'小游戏勋章'};
  let page=Object.keys(titles).find(id=>location.hash==='#'+id)||'town';
  let friendPage=location.hash==='#challenge4'?3:location.hash==='#challenge3'?2:location.hash==='#challenge2'?1:null;
  if(location.hash==='#challenge'||friendPage!==null)page='challenge';
  const recipes={diet:'不偏食',wash:'洗碗',cut:'切菜',grain:'五谷杂粮'};
  ids.push(...Object.keys(recipes).map(key=>'chef-'+key));
  const isRecipe=m=>m.id.startsWith('chef-');

  const miniGames={
    catchbaozi:['接包子勋章','个','../../map/npc/baoyilong.png'],
    digTreasure:['雪地挖宝勋章','分','../digTreasure/item/donut.png'],
    mailhelper:['邮局小帮手勋章','件','../../map/npc/emeimei.png'],
    zuma:['赛特的魔球勋章','分','mini-orbs.svg'],
    antguard:['灭蚁小勇士勋章','分','../antguard/images/hero_full.png'],
    supperzzle:['快餐碰碰碰勋章','份','../supperzzle/img/uni/0.png']
  };
  ids.push(...Object.keys(miniGames).map(key=>'mini-'+key.toLowerCase()));
  function miniValid(m){
    if(m.source!=='minigame'||!Object.hasOwn(miniGames,m.game)||typeof m.game!=='string'||
       m.id!=='mini-'+m.game.toLowerCase()||m.name!==miniGames[m.game][0])return false;
    const b=m.best;
    return b===null?!m.eligible:m.eligible&&whole(b?.score)&&b.score>0&&whole(b.server)&&
      b.server>0&&b.server<=120&&Object.keys(b).length===2;
  }
  // 7k7k 583994 identifies the space helmet. Only the server's verified
  // collection can light the medal. A visit or a preview cannot wear it.
  const capId='cap-space';
  const spaceId=id=>id==='space'||id==='10007'||id===10007;
  const helmetRow=r=>Array.isArray(r)&&spaceId(r[0])&&(r.length<4||r[3]==='Infinity')&&r[4]==null;
  function validCap(m,p){
    const has=Array.isArray(p.inventory?.caps)&&p.inventory.caps.some(helmetRow);
    const on=has&&spaceId(p.outfit?.hat??p.hat);
    return m.source==='cap'&&m.name==='太空头盔勋章'&&m.hat==='10007'&&m.automatic===true&&
      m.rule==='到盒子商城领取太空头盔，在公民背包里戴上。'&&m.hasHat===has&&m.wearing===on&&
      m.eligible===m.owned&&(!on||m.owned);
  }
  let series=false,showCap=false;
  function medalArt(el,m){
    const img=el('img');img.alt='';
    if(m.id===capId){
      img.setAttribute('data-cap','space');img.src='../mall/assets/wear/space.png';
    }else if(m.source==='minigame'){
      img.setAttribute('data-mini',m.game);img.src=miniGames[m.game][2];
    }else img.src=m.id+'.svg';
    return img;
  }
  let cookbook=location.hash==='#chefBook';
  if(cookbook)page='career';
  let stage=null;
  const section=m=>m.id===capId?'cap':friendIds.includes(m.id)?'challenge':m.id.startsWith('mini-')?'minigame':m.id.startsWith('mask-')?'mask':m.id.startsWith('weapon-')?'weapon':m.id.startsWith('trial-')?'trial':(m.id.startsWith('career-')||isRecipe(m))?'career':m.id==='50015'?'traffic':m.id.startsWith('ring-')?'ring':['50000','50001','50002'].includes(m.id)?'rally':'town';
  const papers={'':'原木','56001':'满天繁星','56002':'黑色格调','56003':'粉色格调','56004':'蓝色星空'};
  const trims={'':'无挂饰','53001':'红点点','53002':'五角星','53003':'圣诞袜','53004':'雪花','53005':'小叮当'};
  const read=look=>({paper:look?.paper??'',trim:look?.trim??''});
  const equal=(a,b)=>a.paper===b.paper&&a.trim===b.trim;
  const known=(options,id)=>typeof id==='string'&&Object.hasOwn(options,id);
  function paint(box,{paper,trim}){
    box.setAttribute('data-paper',paper);
    box.setAttribute('data-trim',trim);
  }
  const labels={claim:'领取',wear:'佩戴',remove:'摘下'};
  const token=s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s);
  const registered=p=>Array.isArray(p.inventory?.caps)&&p.inventory.caps.some(r=>Array.isArray(r)&&r[0]==='10035');
  const posts={'1':'中央车站','5':'妞妞小庄','7':'干巴巴湿地',dinosaur:'恐龙岛'};
  const whole=n=>Number.isSafeInteger(n)&&n>=0;
  let lastPay;
  function payroll(w,p){
    const r=w.trafficPay;
    if(!registered(p))return r===undefined;
    if(!r||r.amount!==300||!whole(r.level)||typeof r.day!=='string'||!/^\d{4}-\d\d-\d\d$/.test(r.day)||
       new Date(r.day).toJSON()?.slice(0,10)!==r.day||typeof r.island!=='boolean'||r.island&&w.scene!=='dinosaur'||
       !whole(p.coins))return false;
    if(r.status==='waiting')return r.post===null&&r.ticket===null;
    if(!known(posts,r.post)||r.level<16)return false;
    if(r.status==='paid')return r.ticket===null;
    return r.status==='ready'&&(r.ticket===null||token(r.ticket)&&known(posts,w.scene)&&
      (w.scene!=='dinosaur'||r.island)&&!p.visitOwner&&p.visitTeamId==null);
  }
  function wagePaid(w,p,out,body,replayed){
    const a=lastPay;
    return !!a&&typeof replayed==='boolean'&&out?.changed===true&&out.id==='10035'&&out.id===body.id&&
      out.ticket===body.ticket&&a.ticket===body.ticket&&out.day===a.day&&body.day===a.day&&out.post===a.post&&
      out.server===w.server&&out.scene===w.scene&&out.coins===300&&out.before===a.balance&&
      out.after===out.before+300&&whole(out.after)&&whole(out.at)&&
      new Date(out.at+28800000).toJSON()?.slice(0,10)===a.day&&
      (w.trafficPay?.day===a.day?w.trafficPay.status==='paid':replayed)&&
      (replayed||p.coins===out.after);
  }
  function verify({wall:w,profile:p,receipt:out,replayed},body,same){
    if(!same(w)||!token(w.ticket)||!Array.isArray(w.rows))return false;
    const order=ids.slice();
    let friends=0;
    while(friends<friendIds.length&&w.rows[friendStart+friends]?.id===friendIds[friends])friends++;
    const total=friends?w.rows[friendStart+friends-1].count:0;
    if(friends%4||!whole(total)||total>friends)return false;
    if(friends)order.splice(friendStart,0,...friendIds.slice(0,friends));
    // Earlier clients can omit the six minigames, the helmet, or both.
    if(!w.rows.some(m=>m?.source==='minigame'))order.splice(-Object.keys(miniGames).length);
    if(w.rows.at(-1)?.id===capId)order.push(capId);
    if(order.length!==w.rows.length)return false;
    const c=w.camp;
    if(!c||![0,1,2].includes(c.side)||![c.delivered,c.given].every(n=>Number.isSafeInteger(n)&&n>=0)||
      (!c.side&&(c.delivered||c.given)))return false;
    const owned=id=>Array.isArray(p.inventory.medals)&&p.inventory.medals.some(v=>String(Array.isArray(v)?v[0]:v)===id);
    if(w.worn!==(order.slice(0,w.rows.length).includes(p.medal)&&owned(p.medal)?p.medal:'')||
      (p.medal===capId&&w.worn!==capId)||
      w.rows.some((m,i)=>m?.id!==order[i]||(m.id.startsWith('mini-')?!miniValid(m):m.source==='minigame')||
      (m.id===capId?!validCap(m,p):m.source==='cap')||
      (friendIds.includes(m.id)?!validFriend(m,i-friendStart,total):m.source==='challenge')||
      (isRecipe(m)&&(m.source!=='chefBook'||m.skill!==m.id.slice(5)))||
      (section(m)==='mask'&&m.source!=='mask')||
      (section(m)==='weapon'&&m.source!=='weapon')||
      (section(m)==='trial'&&(m.source!=='trial'||group(m)>0&&(!Number.isInteger(m.count)||m.count<0||m.count>6||m.mushroom!==undefined&&!(m.id==='trial-area-2'&&m.mushroom===true)||m.lab!==undefined&&!(m.id==='trial-area-5'&&m.lab===true)||m.eligible!==(m.count===6||m.mushroom===true||m.lab===true))))||typeof m.eligible!=='boolean'||m.owned!==owned(m.id)||
      typeof m.name!=='string'||typeof m.rule!=='string'))return false;
    const saved=read(w.look);
    if(!known(papers,saved.paper)||!known(trims,saved.trim)||!equal(saved,read(p.honorWall))||saved.paper==='56004'&&!owned('50015'))return false;
    if(!payroll(w,p))return false;
    if(!body)return !out;
    if(body.action==='wage')return wagePaid(w,p,out,body,replayed);
    if(typeof replayed!=='boolean'||!out?.changed||out.after!==w.ticket||out.ticket!==body.ticket)return false;
    if(body.action==='decorate')return equal(out,body)&&equal(saved,body);
    if(body.action==='signup'||body.action==='uniform')
      return (body.action==='signup'?w.scene==='1':known(posts,w.scene))&&out.id==='10035'&&
        out.id===body.id&&registered(p)&&(body.action==='signup'||p.outfit?.hat==='10035');
    if(out.id!==body.id||!owned(body.id))return false;
    if(body.id===capId&&(body.action==='claim'||out.after===body.ticket||w.rows.at(-1)?.id!==capId))return false;
    if((body.id?.startsWith('mini-')||friendIds.includes(body.id))&&(out.after===body.ticket||
      !w.rows.some(m=>m.id===body.id&&m.owned&&(body.action!=='claim'||m.eligible))))return false;
    return body.action==='claim'||body.action==='wear'&&w.worn===body.id||body.action==='remove'&&!w.worn;
  }
  function decorate(ctx,back){
    const {$,list,el,nav,button,send,note,source:{wall,profile}}=ctx;
    const saved=read(wall.look),draft={...saved},choices=[];
    $('title').textContent='装扮荣誉墙';
    paint($('title'),read());
    list.className='closet';
    list.replaceChildren();nav.replaceChildren();paint(list,read());
    const controls=el('div',null,'choices'),rack=el('section',null,'honor-rack');
    rack.setAttribute('aria-label','荣誉墙预览');
    const held=wall.rows.filter(item=>item.owned);
    const header=el('h2',profile.name+' 的荣誉墙');header.title=header.textContent;
    rack.append(header);
    const gallery=el('div',null,'showcase');
    rack.append(gallery);
    for(const m of held){
      const tile=el('div',null,m.id===wall.worn?'worn':'');
      const img=medalArt(el,m);
      tile.append(img,el('span',m.name.replace(/勋章$/,'')));gallery.append(tile);
    }
    if(!held.length)gallery.append(el('p','先装扮好荣誉墙，等第一枚勋章住进来！'));
    list.append(controls,rack);
    const update=()=>{
      paint(rack,draft);
      for(const {btn,key,id} of choices)btn.setAttribute('aria-pressed',String(id===draft[key]));
      save.disabled=reset.disabled=equal(draft,saved);
      note((save.disabled?'当前装扮：':'预览中：')+papers[draft.paper]+' · '+trims[draft.trim]+
        '。\n免费装扮，保存后大家能在你的名片「勋章」页看到。不会更改小家。');
    };
    for(const [key,options,title] of [['paper',papers,'墙纸'],['trim',trims,'挂饰']]){
      const row=el('section',null,'swatches');
      controls.append(el('h2',title),row);
      for(const id of ['',...Object.keys(options).filter(Boolean)]){
        if(id==='56004'&&!held.some(m=>m.id==='50015'))continue;
        const btn=button(row,options[id],()=>{draft[key]=id;update();},'sample');
        btn.setAttribute('aria-label',title+' · '+options[id]);
        const chip=el('i');chip.setAttribute('aria-hidden','true');chip.setAttribute('data-'+key,id);btn.prepend(chip);
        choices.push({btn,key,id});
      }
    }
    button(nav,'返回勋章册',back,'quiet');
    const reset=button(nav,'撤销预览',()=>{Object.assign(draft,saved);update();},'quiet');
    button(nav,'恢复原木',()=>{Object.assign(draft,read());update();},'quiet');
    const save=button(nav,'保存装扮',()=>send({action:'decorate',ticket:wall.ticket,...draft}),'accept');
    update();
  }
  function station(ctx,m){
    const {source:{profile,wall},button,el,list,go,send,check}=ctx;
    const here=wall.scene==='1',onPost=known(posts,wall.scene),signed=registered(profile),dressed=signed&&profile.outfit?.hat==='10035';
    const booth=el('section',null,'booth'),row=el('div',null,'booth-art'),hat=el('img');
    hat.src='10035.svg';hat.alt='小红旗';
    const info=el('div');
    info.append(el('h2',dressed?'戴好小红旗，准备出发！':signed?'你已领到小红旗':'中央车站 · 小交警报名处'),
      el('p',signed&&onPost?posts[wall.scene]+' · 指路台　　四地共领一份日薪':'文明劝导，耐心指路。免费报名，盒龄满 16 岁可领薪。'));
    row.append(hat,info);
    button(row,'暑期报名',()=>go('summer-post','medals',true),'accept');
    const work=el('div',null,'briefing'),menu=el('div',null,'actions');
    booth.append(row,work,menu);list.append(booth);
    const duty=()=>go('station-duty','medals',true);
    function showPosts(){
      const grid=el('div',null,'post-grid');
      for(const id of ['1','5','7','dinosaur']){
        const target=id==='dinosaur'?'4':id,here=id===wall.scene;
        const label=here?'本站 · '+posts[id]:id==='dinosaur'?'恐龙岛 · 去码头':'去'+posts[id];
        button(grid,label,()=>here?draw(ctx,false):go('post-'+target,'medals',true),here?'accept':'');
      }
      work.className='briefing';
      work.replaceChildren(grid,el('small','恐龙岛要从城东码头乘船前往，限密使上岗。'));
      menu.replaceChildren();
      button(menu,'返回岗位',()=>draw(ctx,false),'quiet');
      ctx.note('暑期招募记录　·　四地共用一份日薪，正式值班需盒龄满 16 岁。\n本机全年重温，同一天帮人指路一次或认对三张牌，领 300 盒币。');
    }
    if(!onPost||!here&&!signed){
      work.append(el('h2',signed?'选择一个指路台':'小交警集合啦！'),
        el('p',signed?'中央车站、妞妞小庄、干巴巴湿地都有岗位。密使还可以去恐龙岛。':'请先到中央车站答题，免费领一顶小红旗。'));
      button(menu,'去车站报名处',()=>go('traffic','medals',true),'accept');
      if(onPost)button(menu,'我想问路',duty,'quiet');
      button(menu,'四地岗位',showPosts);
      return;
    }
    const input={ticket:wall.ticket,id:'10035'};
    if(!signed){
      const quiz=[
        ['车站来了好多人，大家都想先上车。',['push','挤到队伍前面'],['queue','请大家排队上车']],
        ['两位小盒子在争吵，怎么办？',['kind','提醒他们好好说话'],['fight','和他们一起吵']],
        ['新来的朋友找不到车站路牌。',['ignore','假装没听见'],['guide','耐心帮他指路']]
      ];
      const answers=[];
      function ask(wrong=false){
        work.replaceChildren();
        const [question,...choices]=quiz[answers.length];
        const prompt=el('h2',question);
        work.append(el('b','文明约定　'+(answers.length+1)+' / 3'),prompt);
        const opts=el('div',null,'actions');work.append(opts);
        for(const [id,label] of choices)button(opts,label,()=>{
          if(['push','fight','ignore'].includes(id))return ask(true);
          answers.push(id);
          if(answers.length<3)return ask();
          check('答对啦！报名成为小交警，并免费领取一顶小红旗吗？',{...input,action:'signup',answers},
            '小红旗会放入盒帽背包，不会自动换下你当前的装扮。');
        });
        if(wrong)work.append(el('p','小交警要耐心、有礼貌，再选一次吧。','try'));
      }
      ask();
      button(menu,'我想问路',duty,'quiet');
      return;
    }
    const pay=wall.trafficPay,blocked=wall.scene==='dinosaur'&&!pay.island;
    work.className+=' pay-slip';
    work.append(el('b',pay.day+'　·　'+posts[pay.post||wall.scene]+'　·　盒龄 '+pay.level+' 岁'));
    if(pay.status==='ready'){
      if(pay.ticket)button(work,'领取 300 盒币',()=>{
        lastPay={day:pay.day,post:pay.post,ticket:pay.ticket,balance:profile.coins};
        check('领取今天的小交警工资？\n'+posts[pay.post]+'　'+pay.day+'\n'+profile.coins+' → '+(profile.coins+300)+' 盒币',
          {action:'wage',id:'10035',ticket:pay.ticket,day:pay.day},'四个岗位共领一次。确认后放入随身盒币。');
      },'accept');
      else button(work,'回中央车站领薪',()=>go('traffic','medals',true),'accept');
    }else if(pay.status==='paid'){
      work.append(el('h2','今日工资已领　300 盒币'),el('p','明天还可以再上岗。'));
    }else{
      work.append(el('h2',blocked?'恐龙岛仅限密使上岗':pay.level<16?'见习指路 · 盒龄满 16 岁可领薪':'今日值班　300 盒币'),
        el('p',blocked?'仍可问路，或去其他三个岗位值班。':dressed?'每班两分钟，帮人指路一次，或认对三张路牌。':'点戴上小红旗，就可以去指路台上岗。'));
    }
    if(!dressed&&!blocked)button(menu,'戴上小红旗',()=>send({...input,action:'uniform'}),'accept');
    button(menu,dressed&&!blocked?'去指路台':'我想问路',duty,dressed&&!blocked?'accept':'quiet');
    button(menu,'四地岗位',showPosts);
    if(m.owned)button(menu,'装扮蓝色星空',()=>decorate(ctx,()=>draw(ctx,false)));
  }
  function drawFriends(ctx,rows,feedback,selected){
    const {source:{wall},el,button,nav,note,list,go,send,refresh,$}=ctx;
    $('title').textContent='隐卫挑战 · 挑战好友';
    list.className='friend-quests';
    const play=()=>go('friend-spar','medals',true);
    const n=rows.at(-1).count,sets=rows.length/4;
    if(friendPage===null){
      friendPage=0;
      while(n>(friendPage+1)*4&&rows.slice(friendPage*4,friendPage*4+4).every(m=>m.owned))friendPage++;
    }
    if(friendPage>=sets){
      friendPage=0;feedback=['','当前版本仅有第一组。','当前版本仅有前两组。','当前版本仅有前三组。'][sets];
    }
    const at=friendPage*4,current=rows.slice(at,at+4),held=current.filter(m=>m.owned).length;
    if(sets>1){
      const pages=el('div',null,'friend-pages');
      pages.setAttribute('aria-label','挑战好友分组');
      for(let i=0;i<sets;i++){
        const part=rows.slice(i*4,i*4+4),pending=part.filter(m=>m.eligible&&!m.owned).length;
        const b=button(pages,'第 '+(i+1)+' 组',()=>{friendPage=i;draw(ctx,false);},
          (friendPage===i?'accept':'quiet')+(pending?' pending':''));
        b.setAttribute('aria-pressed',String(i===friendPage));
        b.title='主动切磋 '+part[0].required+' 至 '+part[3].required+' 场'+(pending?'，可领 '+pending+' 枚':'');
      }
      nav.append(pages);
    }
    for(const m of current){
      const equipped=wall.worn===m.id,ready=m.owned||m.eligible;
      const card=el('article',null,'trial-card'+(equipped?' equipped':ready?' ready':''));
      const text=el('div'),name=m.name.slice(0,-2);
      const state=equipped?'佩戴中':m.owned?'已收藏':m.eligible?'可领取':'还差 '+(m.required-n)+' 场';
      text.append(el('h2',name),el('p','主动切磋 '+m.required+' 场 · '+state));
      card.append(medalArt(el,m),text);
      const action=equipped?'remove':m.owned?'wear':'claim';
      const b=ready?button(card,labels[action],()=>send({action,id:m.id,ticket:wall.ticket}),equipped?'quiet':m.owned?'':'accept'):
        button(card,'去切磋',play,'quiet');
      b.setAttribute('aria-label',ready?labels[action]+m.name:'去切磋 · '+name);
      list.append(card);
    }
    const summary=el('aside',null,'trial-progress'),copy=el('div');
    copy.append(el('h2','挑战好友 '+n+' / '+rows.length+' 场　·　本组已收藏 '+held+' / 4 枚'),
      el('p','集齐可单独组合领取'+friendSets[friendPage][1]+'。'));
    summary.append(copy);
    button(summary,'去切磋',play);
    const profile=ctx.source.profile;
    button(summary,profile.visitOwner||profile.visitTeamId?'去密道组合':'成就达人',()=>go(friendPage?'friend-collect'+(friendPage+1):'friend-collect','medals',true),held===4?'accept':'quiet');
    list.append(summary);
    const caveat=friendPage===3?'“百战百胜”是勋章名，无需连胜。':friendPage===2?'“十战十胜”是勋章名，无需连胜。':friendPage===1?'“百战不跆”沿用攻略写法，原名待核。':'收徒、反抗、应战和联机 PK 不计。';
    note(feedback+(selected?'佩戴中 · '+selected.name+'。':'')+'仅计结算时仍是好友的主动普通切磋，胜负均计。'+
      '\n本机图样与门槛 · 累计 '+(at+1)+' 至 '+(at+4)+' 场逐枚解锁。'+caveat+'领章后可自行佩戴。');
    button(nav,'关闭荣誉墙',()=>go(),'quiet');
    button(nav,'刷新进度',refresh);
    button(nav,'试炼勋章',()=>{page='trial';stage=null;draw(ctx,false);});
    button(nav,'登记隐卫',()=>go('trial-guard','medals',true));
    button(nav,'公民勋章册',()=>{page='town';draw(ctx,false);},'quiet');
  }
  function drawKunta(ctx,rows,feedback,selected){
    const weapon=page==='weapon',mask=page==='mask';
    const {source:{wall},el,button,nav,note,list,go,send,refresh,$}=ctx;
    if(wall.rows[friendStart]?.source==='challenge'){
      const jump=button(nav,'挑战好友',()=>{page='challenge';draw(ctx,false);},'friend-tab');
      if(wall.rows.some(m=>m.source==='challenge'&&m.eligible&&!m.owned))jump.className+=' pending';
    }
    if(!weapon&&stage===null)stage=group(rows.find(m=>m.eligible&&!m.owned)||rows[0]);
    $('title').textContent=weapon?'隐卫武器勋章':mask?'隐卫面具勋章 · '+masks[stage]:'隐卫试炼勋章 · '+trials[stage];
    list.className='trials';
    const current=weapon?rows:rows.filter(m=>group(m)===stage);
    for(const m of current){
      const equipped=wall.worn===m.id,ready=m.owned||m.eligible;
      const card=el('article',null,'trial-card'+(equipped?' equipped':ready?' ready':''));
      const icon=el('img');icon.alt='';icon.src=m.id+'.svg';
      const text=el('div');
      const short=m.name.replace(/(?:武器)?勋章$/,'');
      const goal=mask?m.rule:weapon?'合成或重铸一次':stage?'首胜 '+m.count+' / 6 关':m.rule;
      const source=mask?'已获得面具':weapon?'已合成':stage?m.mushroom?'勇者迷宫':m.lab?'勇者挑战':'六关全胜':m.rule.slice(2);
      text.append(el('h2',short),el('p',ready?(equipped?'佩戴中':m.owned?'已收藏':'可领取')+' · '+source:goal));
      card.append(icon,text);
      const action=equipped?'remove':m.owned?'wear':'claim';
      const btn=ready?button(card,labels[action],()=>send({action,id:m.id,ticket:wall.ticket}),equipped?'quiet':m.owned?'':'accept'):
        button(card,mask?'前往':weapon?'合成':stage?'前往':'进塔',()=>go(m.id,'medals',true),'quiet');
      btn.setAttribute('aria-label',ready?labels[action]+m.name:(mask?'找面具 · ':weapon?'去合成':stage?'前往':'挑战')+short);
      list.append(card);
    }
    if(weapon){
      const info=el('aside',null,'trial-help');
      info.append(el('h2','武器合成'),el('p','任务、兑换或掉落所得，可在配方页重铸原件。'));
      list.append(info);
    }else if(mask&&stage===1){
      const info=el('aside',null,'trial-help saga-help');
      info.append(el('h2','勇斗黄巾怪 · 大战华雄'),el('p','张梁、张宝和张角处可选冬季挑战。找张角拿张飞面具需密使。'),
        el('p','想要张绣或徐庶面具，去昆塔山洞看招募帖，挑战华雄。'));
      list.append(info);
    }else if(!mask&&stage){
      const summary=el('aside',null,'trial-progress'),info=el('div');
      const next=current.find(m=>m.count>0&&m.count<6)||current.find(m=>m.count<6);
      const total=current.reduce((sum,m)=>sum+m.count,0);
      info.append(el('h2','本页已过 '+total+' / '+(current.length*6)+' 关'),
        el('p',next?'在'+next.name.replace(/勋章$/,'')+'选第 '+(next.count+1)+' 关，已过关卡可以重玩。':'本页的七处试炼都通过了，记得领取勋章。'));
      summary.append(info);
      if(next)button(summary,'去'+next.name.replace(/勋章$/,''),()=>go(next.id,'medals',true),'accept');
      list.append(summary);
    }
    const count=rows.filter(m=>m.owned).length,pending=rows.filter(m=>m.eligible&&!m.owned).length;
    note(feedback+'已收藏 '+count+' / '+rows.length+' 枚，可领取 '+pending+' 枚。'+(selected?'佩戴中 · '+selected.name:'')+
      (mask?'\n本地重温 · 盒报记载 29 枚，暂选 24 种。拿到面具就能领，同名不同品级只记一次。':
        weapon?'\n本地重温 · 盒报记载 47 枚，现收录 8 件。已用法宝配方合成的也记入。':
        '\n本机重温 · 打败塔主或过副本六关。蘑菇沼泽和实验楼也可过勇者试炼。'));
    button(nav,'关闭荣誉墙',()=>go(),'quiet');
    button(nav,'刷新进度',refresh);
    if(!weapon)(mask?masks:trials).forEach((name,i)=>{
      const jump=button(nav,name,()=>{stage=i;draw(ctx,false);},stage===i?'accept':'quiet');
      jump.setAttribute('aria-pressed',String(stage===i));
      if(rows.some(m=>group(m)===i&&m.eligible&&!m.owned))jump.className+=' pending';
    });
    for(const id of ['trial','weapon','mask'])if(id!==page){
      const buttonTo=button(nav,id==='trial'?'试炼勋章':titles[id],()=>{page=id;stage=null;draw(ctx,false);});
      if(wall.rows.some(m=>section(m)===id&&!m.owned&&m.eligible))buttonTo.className+=' pending';
    }
    button(nav,'登记隐卫',()=>go('trial-guard','medals',true));
    button(nav,'公民勋章册',()=>{page='town';stage=null;draw(ctx,false);},'quiet');
  }
  function validRanking(r,wall){
    const count=n=>Number.isInteger(n)&&n>0&&n<=ids.length+friendIds.length+1;
    if(!r||r.account!==wall.account||r.server!==wall.server||r.scene!==wall.scene||
       !Number.isSafeInteger(r.total)||r.total<0||!Array.isArray(r.rows)||r.rows.length!==Math.min(10,r.total)||
       !r.mine||r.mine.count!==wall.rows.filter(m=>m.owned).length)return false;
    const {mine,rows,total}=r;
    if(mine.count===0?mine.rank!==null:!Number.isInteger(mine.rank)||mine.rank<1||mine.rank>total)return false;
    let matches=0;
    for(let i=0;i<rows.length;i++){
      const row=rows[i],last=rows[i-1];
      if(!row||typeof row.mine!=='boolean'||typeof row.name!=='string'||!row.name.trim()||!count(row.count)||
         (last&&row.count>last.count)||row.rank!==(last?.count===row.count?last.rank:i+1))return false;
      if(row.mine&&(++matches>1||row.rank!==mine.rank||row.count!==mine.count))return false;
    }
    if(!mine.count)return !matches;
    const ahead=rows.filter(row=>row.count>mine.count).length;
    if(ahead<rows.length&&mine.rank!==ahead+1||ahead===rows.length&&mine.rank<=ahead)return false;
    return matches===1||total>rows.length&&mine.count<=rows.at(-1).count;
  }
  async function ranking(ctx){
    const {source:{wall},el,$,list,nav,note,button,go}=ctx;
    const pending=el('p','正在清点勋章…','check');
    $('title').textContent='勋章排行榜';
    paint(list,read());
    list.className='ranking';
    list.setAttribute('aria-label','勋章排行榜');
    list.replaceChildren(pending);
    nav.replaceChildren();
    note('只统计已领取的不同勋章。');
    function controls(label){
      nav.replaceChildren();
      button(nav,'返回勋章册',()=>draw(ctx,false),'quiet');
      if(label)button(nav,label,()=>ranking(ctx),'accept');
      button(nav,'关闭荣誉墙',()=>go(),'quiet');
    }
    controls();
    const current=()=>{
      const p=root.parent.BoxAPI.getProfile();
      return pending.isConnected&&p?.account===wall.account&&p.server===wall.server&&
        p.scene===wall.scene&&root.parent.BoxScenes.current===wall.scene;
    };
    try{
      const data=await root.BoxAPI.request('/api/medals/rank',{method:'GET',adoptProfile:false});
      if(!current())return;
      const r=data?.ranking;
      if(!validRanking(r,wall))throw Error('ranking');
      const {rows,total,mine}=r;
      controls('刷新榜单');
      list.replaceChildren();
      if(!rows.length)list.append(el('p','还没有人上榜。回勋章册领取第一枚勋章吧！','check'));
      for(const row of rows){
        const line=el('article',null,'rank-entry'+(row.mine?' mine':''));
        const order=el('b',String(row.rank),'place');
        order.setAttribute('aria-label','第 '+row.rank+' 名');
        if(row.rank<=3)order.className+=' podium place-'+row.rank;
        const label=el('span',row.name,'rank-name');
        label.title=row.name;
        line.append(order,label);
        if(row.mine)line.append(el('em','我'));
        line.append(el('strong',row.count+' 枚'));
        list.append(line);
      }
      note('我的收藏 · '+mine.count+' 枚   '+(mine.rank?'第 '+mine.rank+' 名':'暂未上榜')+'    共 '+total+' 人上榜'+
        '\n本机各站台合榜，展示前十位。只算已领的不同勋章，数量相同并列。');
    }catch{
      if(!current())return;
      controls('重读榜单');
      list.replaceChildren(el('p','还没核对上榜单。可重新读取，或回勋章册刷新。','check'));
      note('收藏不受影响。',true);
    }
  }
  function citizenShelf(ctx,m){
    const {button,el,list}=ctx;
    list.className='citizen-index';
    const bar=el('div',null,'citizen-path');
    const toggle=button(bar,'公民系列',()=>{
      series=!series;draw(ctx,false);
    },'series-switch');
    toggle.setAttribute('aria-expanded',String(series));
    if(series){
      bar.append(el('strong','公民勋章册'));
      const hats=button(bar,'盒帽系列',()=>{showCap=true;draw(ctx,false);},'accept');
      hats.title='查看太空头盔勋章';
      bar.append(el('span',m.owned?'太空头盔已点亮':'太空头盔待点亮'));
    }else bar.append(el('strong','公民勋章册'),el('span','点「公民系列」查看盒帽徽章'));
    list.append(bar);
  }
  function drawCap(ctx,m,showReceipt){
    const {source,el,button,nav,note,list,go,send,refresh,$}=ctx;
    const {wall,receipt}=source,worn=wall.worn===capId;
    $('title').textContent='荣誉墙 · 盒帽系列';
    list.className='cap-shelf';
    list.setAttribute('aria-label','公民系列 · 盒帽系列');
    const plate=el('section',null,'cap-plate'),guide=el('section',null,'cap-guide');
    plate.setAttribute('data-lit',String(m.owned));
    plate.append(el('strong',worn?'佩戴中':m.owned?'已点亮':'未点亮'));
    const art=button(plate,'',reveal,'cap-icon');
    art.setAttribute('aria-label','查看太空头盔勋章的获得方式');
    art.title=m.rule;
    art.append(medalArt(el,m));
    art.onmouseenter=art.onfocus=()=>{if(art.isConnected)reveal();};
    plate.append(el('h2',m.name));
    const lead=el('p',m.owned?'已经收藏，摘下头盔也会保留。':m.hasHat?'头盔就在背包里，点头盔戴上就能点亮。':'去城西的盒子商城，找左边的圆展台。');
    const summary=lead.textContent;
    const more=button(plate,'看获得方式',()=>{
      if(lead.textContent!==m.rule)return reveal();
      lead.textContent=summary;more.textContent='看获得方式';more.setAttribute('aria-expanded','false');
    },'cap-how');
    function reveal(){
      lead.textContent=m.rule;
      more.textContent='收起获得方式';
      more.setAttribute('aria-expanded','true');
    }
    more.setAttribute('aria-expanded','false');
    guide.append(el('h2','太空头盔'),lead);
    const line=(text,done,n)=>{
      const row=el('div',null,'cap-step');
      row.setAttribute('data-done',String(done));
      row.append(el('b',done?'✓':n),el('span',text));
      guide.append(row);
    };
    line(m.hasHat?'太空头盔已在盒帽栏':'免费领取太空头盔',m.hasHat,'1');
    line(m.wearing?'正在戴太空头盔':m.owned?'已戴过太空头盔':'在公民背包点头盔戴上',m.owned,'2');
    line(worn?'勋章已显示在名字旁':m.owned?'点下方按钮佩戴勋章':'点亮后可佩戴勋章',worn,'3');
    const actions=el('div',null,'cap-actions');
    const locate=()=>{
      const online=root.parent.BoxOnline;
      if(online&&(!online.ready||online.room?.scene!==wall.scene||online.room.server!==wall.server)){
        note('还没连上本站，等场景同步后再试。',true);return;
      }
      go(m.hasHat?'cap-bag':'cap-mall','medals',true);
    };
    if(m.owned){
      const action=worn?'remove':'wear';
      button(actions,labels[action]+m.name,()=>send({id:m.id,action,ticket:wall.ticket}),worn?'quiet':'accept');
    }
    button(actions,m.hasHat?(m.wearing?'去背包看头盔':'去背包戴头盔'):'去领太空头盔',locate,m.owned?'quiet':'accept');
    guide.append(actions);list.append(plate,guide);
    const changed=showReceipt&&receipt?.id===m.id;
    note((changed?(source.replayed?'已核对原收据，':'已')+labels[receipt.action]+m.name+'。':'')+
      '盒帽系列 · 已收藏 '+Number(m.owned)+' / 1\n'+
      (m.owned?'勋章和盒帽分开佩戴。同场小盒子可以查看你的勋章。':'只看或领到头盔还不会点亮，要在背包点头盔戴上。'));
    button(nav,'公民系列',()=>{showCap=false;series=true;draw(ctx,false);},'quiet');
    button(nav,'刷新进度',()=>refresh());
    button(nav,'装扮荣誉墙',()=>decorate(ctx,()=>draw(ctx,false)),'quiet');
    button(nav,'关闭荣誉墙',()=>go(),'quiet');
  }
  function draw(ctx,showReceipt=true){
    const {source,el,button,nav,note,list,go,send,refresh,check,$}=ctx;
    const {wall}=source,camp=wall.camp,receipt=showReceipt&&source.receipt;
    const oldChallenge=page==='challenge'&&wall.rows[friendStart]?.source!=='challenge';
    if(oldChallenge)page='town';
    const supportsMini=wall.rows.some(m=>m.source==='minigame'),unavailable=!supportsMini&&page==='minigame';
    if(unavailable)page='town';
    function miniBoard(key=''){
      const online=root.parent.BoxOnline;
      if(online&&(!online.ready||online.room?.scene!==wall.scene||online.room.server!==wall.server)){
        note('还没连上本站，等房间同步后再点一次。',true);return;
      }
      go(key?'mini-'+key:'mini','medals',true);
    }
    const teams=page==='rally',rings=page==='ring',mini=page==='minigame';
    const entries=wall.rows.filter(m=>section(m)===page);
    const waiting=wall.rows.filter(m=>!m.owned&&m.eligible&&section(m)==='ring').length;
    const total=wall.rows.filter(m=>m.owned).length;
    const rival=m=>!m.owned&&(camp.side===1&&m.id==='50001'||camp.side===2&&m.id==='50002');
    const available=wall.rows.filter(m=>!rival(m)).length;
    list.replaceChildren();nav.replaceChildren();
    list.setAttribute('aria-label','我的勋章');
    button(nav,'勋章排行榜',()=>ranking(ctx),'rank-tab');
    const traffic=page==='traffic',jobs=page==='career';
    list.className=mini?'mini-games':teams?'teams':rings?'rings':traffic?'traffic':jobs?'careers':'';
    const look=read(wall.look);
    paint(list,look);
    paint($('title'),look);
    $('title').textContent='荣誉墙 · '+titles[page];
    if(page==='town'){
      const cap=wall.rows.find(m=>m.id===capId);
      if(cap&&showCap)return drawCap(ctx,cap,showReceipt);
      if(cap)citizenShelf(ctx,cap);
      else series=showCap=false;
    }
    if(traffic)station(ctx,entries[0]);
    if(jobs){
      const tabs=el('div',null,'career-pages');
      const group=(book,label)=>{
        const pending=entries.filter(m=>isRecipe(m)===book&&!m.owned&&m.eligible).length;
        const link=button(tabs,label+(pending?' ('+pending+')':''),()=>{
          cookbook=book;draw(ctx,false);
        },cookbook===book?'accept':'quiet');
        link.setAttribute('aria-pressed',String(cookbook===book));
      };
      group(false,'职业起步');group(true,'宝典本领');
      button(tabs,'厨师帽工坊',()=>go('chef-hats','medals',true),'quiet');
      list.append(tabs);
      if(cookbook)list.className+=' cookbook';
    }
    if(page!=='challenge'&&page!=='trial'&&page!=='weapon'&&page!=='mask')for(const m of entries){
      if(jobs&&isRecipe(m)!==cookbook)continue;
      const card=el('article',null,'medal'),equipped=m.id===wall.worn;
      const img=medalArt(el,m);
      const ready=m.owned||m.eligible;
      const opposite=teams&&rival(m);
      const caption=el('span',opposite?'仅限'+(m.id==='50001'?'虎队':'龙队'):equipped?'佩戴中':m.owned?'已收藏':ready?(m.source==='memory'?'可以兑换':'可以领取'):'尚未获得',equipped?'worn':ready?'ready':'locked');
      if(!ready)img.className='dim';
      if(mini){
        const line=m.best?'第 '+m.best.server+' 站 · 最佳\n'+m.best.score+' '+miniGames[m.game][1]:'任一站台\n取得一次有效正分';
        card.append(caption,img,el('h2',m.name),el('p',line));
        if(ready){
          const action=equipped?'remove':m.owned?'wear':'claim',body={action,id:m.id,ticket:wall.ticket};
          const take=()=>action==='claim'?check('免费领取'+m.name+'吗？',body,
            '每项只领一次，领取后可自行佩戴。'):send(body);
          button(card,labels[action]+'勋章',take,equipped?'quiet':m.owned?'':'accept')
            .setAttribute('aria-label',labels[action]+m.name);
        }else button(card,'看榜挑战',()=>miniBoard(m.game),'quiet')
          .setAttribute('aria-label','前往'+miniGames[m.game][0].slice(0,-2)+'风云榜');
        list.append(card);continue;
      }
      card.append(caption,img,el('h2',m.name),el('p',m.rule));
      if(ready){
        const action=equipped?'remove':m.owned?'wear':'claim';
        const body={action,id:m.id,ticket:wall.ticket};
        const trade=action==='claim'&&m.source==='memory';
        button(card,(trade?'兑换':labels[action])+m.name,()=>trade?
          check('用 1 张勋章兑换卡，换取记忆勋章吗？',body,'首次兑换后保留勋章，佩戴和摘下不消耗卡。'):
          send(body),equipped?'quiet':m.owned?'':'accept');
      }else if(jobs&&isRecipe(m)){
        button(card,'去学'+recipes[m.skill],()=>go('career-chef','medals',true),'quiet');
      }else if(jobs){
        const target=m.id.slice('career-'.length);
        const title={football:'足球小将',chef:'妙手小厨师',gamer:'游戏达人',angel:'白衣小天使',racer:'小赛车手'}[target];
        button(card,'去学'+title,()=>go(m.id,'medals',true),'quiet');
      }else if(traffic){
        card.append(el('b','完成一次指路任务','requirement'));
      }else if(rings){
        card.append(el('b',({
          'ring-mystery':'神秘隐卫','ring-battle':'战斗隐卫','ring-all':'全体隐卫',
          'ring-attacks':'主动挑战','ring-defenses':'接受挑战'
        })[m.id],'requirement'));
      }else if(teams){
        if(opposite)card.append(el('b','另一队专属','rival'));
        else button(card,camp.side?'查看队伍宝典':'查看报名地点',()=>go('rally','medals'),'quiet');
      }else if(m.source==='flag'){
        button(card,'找小红旗',()=>go('flag','medals'),'quiet');
      }else if(m.source==='duty'){
        button(card,'去轮值板',()=>go('duty','medals'),'quiet');
      }else if(m.source==='memory'){
        button(card,'去找小太阳',()=>go('suns','medals'),'quiet');
      }else{
        const rules=m.source==='rules';
        button(card,rules?'读公民守则':m.source==='presents'?'回家学交换':'回家学授粉',()=>go(rules?'rules':'home','medals'),'quiet');
      }
      list.append(card);
    }
    const selected=wall.rows.find(m=>m.id===wall.worn);
    const done=wall.rows.find(m=>m.id===receipt?.id);
    const feedback=receipt?.action==='wage'?(source.replayed?'已核对原收据':'领到工资')+'　'+receipt.before+' → '+receipt.after+' 盒币。':
      receipt?.action==='signup'?'报名成功！小红旗已放入背包。':receipt?.action==='uniform'?'小红旗已戴好。':
      receipt?.action==='decorate'?'已保存：'+papers[look.paper]+' · '+trims[look.trim]+'。':done?(source.replayed?'已核对原收据：':'已')+(done.source==='memory'&&receipt.action==='claim'?'兑换':labels[receipt.action])+done.name+'。':'';
    if(page==='challenge')return drawFriends(ctx,entries,feedback,selected);
    if(page==='trial'||page==='weapon'||page==='mask')return drawKunta(ctx,entries,feedback,selected);
    const route=camp.side?(camp.side===1?'龙队':'虎队')+' · 交仓 '+camp.delivered+' 份 · 加油 '+camp.given+' 次。只计算本人的贡献。':
      '中央车站双旗处报名。两队各有一枚专属勋章，选队后不能换队。';
    const guide=total===available?'勋章与盒帽、称号可以同时佩戴。':'交换礼物盒和授粉的玩法，见小家院子的「蜂巢储物柜」。';
    note(feedback+'我的收藏：'+total+(camp.side?' / '+available:' 枚')+'。'+(selected?'正在佩戴：'+selected.name+'。':'尚未佩戴。')+
      '\n'+(oldChallenge?'本版暂无挑战好友勋章，其余勋章仍可查看。':unavailable?'当前版本暂无小游戏勋章，仍可查看原勋章。':mini?
        '本机成就 · 六项各一枚，认跨站历史有效正分。图案为本机示意，领到后可自行佩戴。':
        jobs?'职业起步看第一步课程，宝典本领看四项练习。领到后可自行佩戴。':traffic?'本机全年重温 · 北京时间当天领薪，四地共一次。领勋章解锁蓝色星空。':rings?'每周五 20:00 分服结榜。同分先达到者优先，已获资格保留，可跨服领取。':teams?route:guide));
    button(nav,'关闭荣誉墙',()=>go(),'quiet');
    button(nav,'刷新进度',()=>refresh());
    button(nav,'装扮荣誉墙',()=>decorate(ctx,()=>draw(ctx,false)),'quiet');
    for(const [id,name] of Object.entries(titles))if(page!==id&&(id!=='minigame'||supportsMini)){
      const link=button(nav,name,()=>{page=id;draw(ctx,false);},'accept');
      if(id==='trial'||id==='weapon'||id==='mask'){
        link.className+=' '+id+'-tab';
        const pending=wall.rows.filter(m=>(section(m)===id||id==='trial'&&m.source==='challenge')&&!m.owned&&m.eligible).length;
        if(pending){link.className+=' pending';link.title='有 '+pending+' 枚'+(id==='trial'?'试炼或挑战勋章':titles[id])+'可以领取';}
      }
      if(id==='minigame'){
        link.className+=' mini-tab';
        const pending=wall.rows.filter(m=>m.source==='minigame'&&!m.owned&&m.eligible).length;
        if(pending){link.className+=' pending';link.title='有 '+pending+' 枚小游戏勋章可以领取';}
      }
      if(id==='career'&&wall.rows.some(m=>section(m)==='career'&&!m.owned&&m.eligible)){
        link.className+=' pending';link.title='有职业勋章可以领取';
      }
      if(id==='ring'&&waiting){link.className+=' pending';link.title='有 '+waiting+' 枚擂台勋章可以领取';}
    }
    if(mini)button(nav,'小游戏风云榜',()=>miniBoard());
    else if(teams)button(nav,'龙争虎斗',()=>go('rally','medals'));
    else if(rings)button(nav,wall.scene==='leitai'?'回擂台战报':wall.scene==='midao'?'找擂台入口':'去中央车站',()=>go('arena','medals'));
    else if(jobs)button(nav,'盒子职业',()=>go('careers','medals',true));
    else if(!traffic)button(nav,'捕捉记忆',()=>go('suns','medals'));
    button(nav,'公民资料',()=>go('citizen','medals'));
    if(page==='town'&&entries.some(m=>m.source==='duty'&&(m.owned||m.eligible)))button(nav,'轮值板',()=>go('duty','medals'));
    if(page==='town'&&!entries.some(m=>!m.owned&&!m.eligible&&m.source!=='rules'))button(nav,'回我的小家',()=>go('home','medals'));
  }
  root.BoxCounter({path:'/api/medals',verify,draw,watch:p=>[p.coins,registered(p),p.outfit?.hat,p.inventory?.caps?.filter(helmetRow),p.honorWall,p.medal,p.inventory?.medals,p.inventory?.items?.filter(r=>String(r?.[1])==='12137')]});
})(window);
