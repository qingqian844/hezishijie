(function(root){
  'use strict';
  const places=['oasis','5','2','gamehall','gamehall'];
  const stops=['绿洲','妞妞小庄','BOX乐园','游戏大棚','大眼小鬼'];
  const titles=['谁的豆田？','郊游的零食袋','米诺的公主妆','一起夹娃娃','兔子怪怪哭了','郊游日记'];
  const art={bunny:'../../UI/tower/bunny.svg',imp:'../../UI/tower/imp.svg',mino:'../../UI/spirit-learning/mino-v1.svg',
    spinach:'../summer/spinach.svg',key:'key.svg',bean:'bean.svg'};
  const brushes={rouge:'腮红',star:'金星',crown:'小皇冠'};
  const slots={left:['rouge','左脸'],right:['rouge','右脸'],sun:['star','左眉'],moon:['star','右眉'],head:['crown','头顶']};
  const fruit={'16006':'香蕉','16007':'西红柿','16008':'葡萄','16009':'西瓜'};
  const code=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
  function verify({bean:d,receipt:r,replayed},b,same){
    if(!same(d)||!code(d.ticket)||typeof d.claimed!=='boolean'||![0,1].includes(d.keys)||d.keys&&!d.claimed||
       !Number.isInteger(d.step)||d.step<0||d.step>5||d.step===5&&!d.claimed||!Array.isArray(d.marks)||
       d.marks.some(s=>typeof s!=='string'||!Object.hasOwn(slots,s))||new Set(d.marks).size!==d.marks.length)return false;
    const {step,marks,revision,claw}=d,n=marks.length;
    if((step<2?n!==0:step===2?n>=5:n!==5)||revision!==[0,1,2+n,7,8,9][step]||
       (step<4?claw!==null:!claw||!(claw.caught===null||typeof claw.caught==='string'&&Object.hasOwn(fruit,claw.caught))))return false;
    if(!b)return true;
    if(!r||!code(r.digest)||r.ticket!==b.ticket||d.ticket===b.ticket||r.server!==d.server||r.scene!==d.scene||
       !Number.isInteger(r.revision)||r.revision>revision||typeof replayed!=='boolean'||!replayed&&r.revision!==revision||
       !Object.keys(b).every(k=>JSON.stringify(b[k])===JSON.stringify(r[k])))return false;
    if(b.action==='comfort')return r.revision===9&&[0,1].includes(r.key)&&b.gift==='cloth'&&step===5&&(!r.key||replayed||d.keys===1);
    return r.key===0&&(b.action==='field'?r.revision===1&&b.plots.join()==='1,5':
      b.action==='picnic'?r.revision===2&&b.bag==='rose':
      b.action==='paint'&&r.revision>=3&&r.revision<=7&&marks.includes(b.spot)&&slots[b.spot][0]===b.tool);
  }
  let chosen=null;
  function draw({$,source:{bean:d,receipt:r,replayed},body,list,nav,note,button,el,go,send,refresh}){
    const {step,marks}=d;
    const stage=el('div',null,'stage'),page=el('article',null,'story');
    const cast=(key,cls=key)=>{
      const i=el('img',null,cls);i.src=art[key];i.alt='';i.draggable=false;return i;
    };
    const stamp=step===5?'尾声':'第 '+(step+1)+' 幕 · '+stops[step];
    $('title').textContent='迷糊豆';
    $('route').replaceChildren(...stops.map((place,i)=>{
      const item=el('li',(step>i?'✓ ':i+1+' ')+place,i<step?'done':i===step?'here':'next');
      if(i===step)item.setAttribute('aria-current','step');
      return item;
    }));
    list.append(stage,page);
    page.append(el('b',stamp,'stamp'),el('h2',titles[step]));
    function tell(line,promise){page.append(el('p',line),el('p',promise,'task'));}
    function save(fields){return send({ticket:d.ticket,...fields});}
    function trip(id,label){button(nav,label,()=>go(id,'bean',true),'accept');}
    function mirror(){
      const face=el('div',null,'mirror');face.append(cast('bunny','face'));stage.append(face);
      const tools={},targets={},free=Object.keys(slots).filter(k=>!marks.includes(k));
      if(!free.some(k=>slots[k][0]===chosen))chosen=slots[free[0]]?.[0]||null;
      const hint=()=>note('已画 '+marks.length+' / 5 · 选好'+brushes[chosen]+'了，点'+
        free.filter(k=>slots[k][0]===chosen).map(k=>slots[k][1]).join('或')+'。');
      function select(tool){
        chosen=tool;
        for(const [k,b] of Object.entries(tools))b.setAttribute('aria-pressed',String(tool===k));
        for(const [k,b] of Object.entries(targets))b.className='point '+k+(slots[k][0]===chosen?' lit':'');
        hint();
      }
      for(const [spot,[tool,name]] of Object.entries(slots)){
        if(marks.includes(spot)){face.append(el('i',null,'paint '+spot+' '+tool));continue;}
        const b=button(face,'',()=>{
          if(tool!==chosen)return note(name+'要用'+brushes[tool]+'，先在右边选好。');
          save({action:'paint',spot,tool});
        });
        b.setAttribute('aria-label',name);targets[spot]=b;
      }
      if(!free.length)return;
      const set=el('div',null,'palette');page.append(set);
      for(const [tool,name] of Object.entries(brushes)){
        const off=!free.some(k=>slots[k][0]===tool);
        const b=button(set,name,()=>select(tool),'brush '+tool,off);
        b.setAttribute('aria-label',name);tools[tool]=b;
      }
      select(chosen);
      if(body?.action==='paint')Object.values(targets).find(t=>t.className.includes(' lit'))?.focus();
    }
    if(step<5&&places[step]!==d.scene){
      if(step<2)stage.append(cast('bunny'),cast(step===0?'bean':'spinach'));
      if(step===2)stage.append(cast('mino'),cast('bunny'));
      if(step>=3){mirror();stage.append(cast('mino','guest'));}
      const lines=[
        ['绿洲里冒出一块新田。兔子怪怪起得比太阳还早，浇了水，又把豆子装进兜里。','跟菠菜去瞧瞧，地里究竟长了些什么？'],
        ['豆子上绕着一圈又一圈花纹，看久了头晕。兔子怪怪抱着一捧豆子，往妞妞小庄去了。','菠菜和米诺正在那里郊游。'],
        ['米诺咔嚓一声咬下迷糊豆，转身就拉起兔子怪怪的手，要和这个新朋友去游乐园！','菠菜说，快跟上去，别让米诺走丢了。'],
        ['米诺把小镜子往前一推。兔子怪怪眨眨眼，头上的皇冠也跟着一闪。','米诺还想和新朋友去夹娃娃。'],
        ['兔子怪怪一瘸一拐地跑开了。','回游戏大棚看看它往哪里去了。']
      ];
      tell(...lines[step]);
      trip(places[step],'去'+stops[Math.min(step,3)]);
      note(d.claimed?'你已经领过本篇的金钥匙，可以继续看故事。':'每走一步都会记在手册里，随时可以合上。');
    }else if(step===0){
      tell('兔子怪怪前脚刚走，菠菜就捡到一颗紫豆。豆皮上有个浅黄色的旋涡。','从田里选出两株同样的迷糊豆。再点一次可以取消。');
      const garden=el('div',null,'garden'),selected=new Set();stage.append(garden);
      const check=button(nav,'对比豆苗',()=>{
        const plots=[...selected].sort();
        if(plots.join()!=='1,5')return note('有一株不一样。先点它取消，再找找卷起来的花纹。');
        save({action:'field',plots});
      },'accept',true);
      ['carrot','seed','peas','peas','carrot','seed'].forEach((kind,i)=>{
        const b=button(garden,'',()=>{
          if(selected.has(i))selected.delete(i);
          else if(selected.size===2)return note('已经选好两株了。再点选中的一株，可以换一换。');
          else selected.add(i);
          b.setAttribute('aria-pressed',String(selected.has(i)));check.disabled=selected.size!==2;
          note(selected.size===2?'选好了，和菠菜捡到的豆子比一比。':'已经找到 '+selected.size+' / 2 株。');
        },'plot '+kind);
        b.append(el('span',String(i+1)));b.setAttribute('aria-pressed','false');
        b.setAttribute('aria-label','第'+(i+1)+'株'+({carrot:'胡萝卜',peas:'青豌豆',seed:'旋涡豆'}[kind]));
      });
      note('先看看果实上的花纹。');
    }else if(step===1){
      tell('米诺和菠菜在草地上铺好餐布。兔子怪怪悄悄钻到篮子边，往一只零食袋里塞了把豆子。','袋口还露着一点紫色，快找找是哪个袋子！');
      stage.append(cast('mino','picnic-mino'),cast('spinach','picnic-spinach'));
      const cloth=el('div',null,'cloth');stage.append(cloth);
      for(const [bag,name] of [['blue','蓝袋子'],['rose','粉袋子'],['green','绿袋子']]){
        const b=button(cloth,name,()=>{
          if(bag!=='rose')return note('这袋只有苹果和饼干。再找找有旋涡的豆子。');
          save({action:'picnic',bag});
        },'bag '+bag);
        if(bag==='rose')b.append(cast('bean','crumb'));
      }
      note('选一只袋子，看看兔子怪怪做了什么。');
    }else if(step===2){
      tell('“新朋友，坐好！”米诺拿出妆匣，拉着兔子怪怪坐到镜子前。','两边脸颊抹腮红，眉梢点金星，最后戴上小皇冠。');
      stage.className+=' dressing';mirror();
    }else if(step===3){
      mirror();stage.append(cast('mino','guest'));
      tell('兔子怪怪还没来得及擦掉腮红，就被米诺带到了抓娃娃机前。','帮他们瞄准一只水果，下爪一次，再追上兔子怪怪。');
      trip('claw','去夹娃娃');
      note('夹空了也能继续。水果照常按每天每种一份结算。');
    }else if(step===4){
      stage.className+=' sunset';mirror();
      stage.append(el('span',null,'tear'),cast('imp'));
      const text=d.claw.caught?'抓到了'+fruit[d.claw.caught]+'！':'抓手只差一点点。';
      tell(text+'一转眼，受了伤的兔子怪怪跑去找大眼小鬼，靠在它身上直掉眼泪。','大眼小鬼想帮它擦擦眼泪，递什么过去好呢？');
      for(const [gift,name] of [['beans','迷糊豆'],['cloth','软手帕'],['horn','迷音喇叭']]){
        button(nav,name,()=>{
          if(gift!=='cloth')return note('不行不行，别再吓它啦！找一件柔软的东西。');
          save({action:'comfort',gift});
        });
      }
      note('选一样交给大眼小鬼。');
    }else{
      stage.className+=' ending';stage.append(cast('bunny'),cast('imp'),cast('key'));
      tell('“别哭，明天我陪你玩。”大眼小鬼给兔子怪怪擦去眼泪。米诺揉揉眼睛，终于认出了来接她的菠菜。',
        d.keys?'金钥匙已经放进城东的羊皮卷，找到金宝箱就能用。':'这一把金钥匙已经用过啦。可以回城东看看藏宝图。');
      trip('4','去城东看羊皮卷');
      note(body?.action==='comfort'&&r.key&&!replayed?'故事完成 · 金钥匙 +1':(replayed?'已核对原收据 · ':'')+'本篇已完成 · 金钥匙只领一次。');
    }
    button(nav,'刷新',refresh,'quiet');
    button(nav,'合上手册',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/bean-story',draw,verify,changes:()=>false,watch:()=>null});
})(window);
