(function(root){
  'use strict';
  const keys=['shuicong','huoji','fengmi','tudou'],names=['水葱','火鸡','风蜜','土豆'],signs=['水','火','风','土'];
  const hour=3600000,limit=160*hour;
  const whole=n=>Number.isSafeInteger(n)&&n>=0;
  function count(rows,...ids){
    return rows.reduce((n,row)=>{
      if(!Array.isArray(row)||!ids.includes(String(row[1])))return n;
      const units=row[3]===undefined?1:row[3];
      return n+(whole(units)&&units<=1e6?units:0);
    },0);
  }
  const papers=root.BoxCivicPaper;
  function verify(data,body,same){
    const {growth:g,profile:p,receipt:r}=data;
    const a=g?.age,rules=g?.rules,bag=p.inventory.items;
    if(!same(g)||!whole(p.coins)||typeof p.name!=='string'||rules?.id!=='local-growth-v1'||rules.perBottle!==5||
       rules.hoursPerBottle!==5||rules.perYear!==10||rules.price!==10||rules.required!==16||
       !whole(a?.online)||!whole(a.credit)||a.credit>limit||a.inn!==undefined&&!whole(a.inn)||a.total!==a.online+a.credit+(a.inn||0)||
       a.level!==Math.floor(a.total/(10*hour))||a.nextDose!==Math.max(0,Math.min(5*hour,limit-a.total))||
       a.issuedAt!==null&&(!whole(a.issuedAt)||a.issuedAt>8.64e15)||g.hasCard!==(count(bag,'12052')>0)||
       !Array.isArray(g.kinds)||g.kinds.length!==4||
       !g.kinds.every((k,i)=>k?.id===String(12055+i)&&k.potion===String(16016+i)&&k.key===keys[i]&&
         k.name===names[i]&&k.label===signs[i]+'像成长剂'&&k.quantity===count(bag,k.id,k.key)&&k.bottles===count(bag,k.potion)))return false;
    if(!papers.valid(g))return false;
    if(!body)return true;
    if(papers.isExam(body))return whole(r?.at)&&papers.receipt(data,body);
    if(!whole(r.at)||!Object.keys(body).every(key=>r[key]===body[key]))return false;
    if(body.action==='print')return r.reward==='12052'&&g.hasCard&&a.issuedAt===r.at;
    const k=g.kinds.find(k=>(body.action==='use'?k.potion:k.id)===body.item);
    if(!k)return false;
    if(body.action==='sell')return whole(r.quantity)&&r.quantity>0&&r.coins===r.quantity*rules.price;
    if(body.action==='brew')return r.reward===k.potion&&r.spent===rules.perBottle;
    return body.action==='use'&&whole(r.credit)&&r.credit>0&&r.credit<=5*hour&&a.credit>=r.credit;
  }
  const tests=[
    ['路过中央车站，你最想做什么？','等老朋友一起坐船','赶上第一班赛车','跟着气球去梦乡','拍下今天的车站'],
    ['小伙伴迷路了，怎么办？','留在原地陪他','马上跑去探路','爬上高处找路标','画一张详细地图'],
    ['告别时，你想带走什么？','一颗有海浪声的贝壳','冠军奖杯','从云上落下的羽毛','一盆刚发芽的小树']
  ];
  const verdicts=[
    '你像海水一样温柔，肯花时间等一位慢慢走来的朋友。',
    '车灯刚亮，你就已经踩下了油门。热闹的地方总少不了你。',
    '下一站去哪里？有新鲜的事和故事，哪里都是你的乐园。',
    '你记得每一颗种子种下的地方。大家都愿意把小家托付给你。'
  ];
  const hash=location.hash.slice(1);
  if(hash==='affinity'&&root.BoxGrowthAffinity)return root.BoxGrowthAffinity.start(verify);
  const moment=ms=>ms===0?'0 小时':ms<60000?'不足 1 分钟':(ms>=hour?Math.floor(ms/hour)+' 小时'+(ms%hour>=60000?' ':''):'')+
    (ms%hour>=60000?Math.floor(ms%hour/60000)+' 分钟':'');
  const sheets=root.BoxPandaSheets||[];
  const issueLabel=id=>id.length===2?'第 '+id+' 期':id.slice(0,4)+'.'+id.slice(4,6)+'.'+id.slice(6);
  let sheet=sheets.findIndex(entry=>hash==='paper-'+entry.issue),leaf=Math.max(0,Math.floor(sheet/10));
  let mode,answers=[],selected=hash,reply=null;
  function paperQuiz(ctx,summary,link){
    const {$,el,list,nav,note,button,go}=ctx;
    const redraw=()=>{
      list.replaceChildren();nav.replaceChildren();draw({...ctx,body:null});
    };
    function turn(index){
      sheet=index;reply=null;mode=index<0?'shelf':'paper';if(sheet>=0)leaf=Math.floor(sheet/10);
      redraw();
    }
    $('rules').textContent='题意取自往期盒报，选项与回信为本地补写。选择不上传、不记入资料，也不发奖励。';
    if(mode==='shelf'){
      $('title').textContent='神叨叨研究所 · 盒报趣题';
      summary.append(el('b','Panda 神的剪报簿　'+(leaf+1)+' / '+Math.ceil(sheets.length/10)));
      const book=el('div',null,'paper-shelf');list.append(book);
      const start=leaf*10;
      sheets.slice(start,start+10).forEach((row,i)=>{
        const tab=button(book,'',()=>turn(start+i),'quiet');
        const label=issueLabel(row.issue);
        tab.setAttribute('aria-label',label+' · '+row.title);
        tab.append(el('small',label),el('b',row.title));
      });
      note('点一张剪报，看看当时的小盒子都在聊什么。');
      button(nav,'上一页',()=>{leaf--;redraw();},'quiet',leaf===0);
      button(nav,'下一页',()=>{leaf++;redraw();},'quiet',start+10>=sheets.length);
    }else{
      const row=sheets[sheet];
      $('title').textContent='神叨叨研究所 · '+row.title;
      summary.append(el('b',issueLabel(row.issue)+' 盒报　·　'+(reply===null?'趣味小调查':'Panda 神的回信')));
      const paper=el('article',null,'paper-sheet'),picture=el('img'),copy=el('div',null,'paper-question');
      picture.src='../../map/npc/panda.png';picture.alt='Panda 神';
      paper.append(picture,copy);list.append(paper);
      if(reply===null){
        copy.append(el('p',row.prompt));
        row.options.forEach(([label],i)=>button(copy,label,()=>{reply=i;redraw();},'quiet'));
        note('选一个最合心意的答案，拆开回信吧！');
      }else{
        const [choice,body]=row.options[reply];
        copy.append(el('b','你选了「'+choice+'」'),el('p',body));
        note('想看看另一种回答吗？可以重选，也可以接着读下一期。');
        if(row.issue==='28')button(nav,'去感恩合影',()=>go('thanks','panda'),'accept');
        if(row.issue==='43')button(nav,'去湿地踢球',()=>go('pitch','panda'),'accept');
        if(row.issue==='46'){
          const [where,name]=[['park','去乐园'],['wetland','去湿地'],['library','去书屋']][reply];
          button(nav,name,()=>go(where,'panda'),'accept');
        }
        button(nav,'重新选',()=>turn(sheet),'quiet');
        if(sheet+1<sheets.length)button(nav,'下一题',()=>turn(sheet+1),'accept');
      }
      button(nav,'趣题目录',()=>turn(-1),'quiet');
    }
    link(null,'魔法属性测试','quiz');link('treeHouse','去合成','lab');
    button(nav,'返回',()=>go(),'quiet');
  }
  function draw(ctx){
    const {$,source,body,scene,list,nav,note,button,el,go,check,refresh}=ctx;
    const {growth:g,profile:p,receipt:r}=source,{kinds,age:a}=g;
    const print=scene==='townHall',lab=scene==='treeHouse',shop=scene==='coffee2';
    if(!mode)mode=sheet>=0&&lab?'paper':hash==='quiz'&&lab?'quiz':hash==='card'?'card':hash==='book'||/^1601[6-9]$/.test(hash)?'book':
      lab?'lab':shop?'sell':print?'card':'book';
    if(mode==='exam'&&(!print||!g.paper||g.paper.state==='issued')){
      papers.reset();mode='card';
    }
    const photo=(src,alt)=>{const img=el('img');img.src=src;img.alt=alt;return img;};
    const potion=k=>photo('../../UI/item/'+k.potion+'.svg',k.label);
    const food=k=>photo('../alchemy/assets/items/'+k.key+'.png',k.name);
    const link=(where,text,next,cls='quiet')=>button(nav,text,()=>{
      if(where&&(scene!==where||where==='blackHole'))return go(where,'growth');
      mode=next;answers=[];list.replaceChildren();nav.replaceChildren();draw({...ctx,body:null});
    },cls);
    function done(){
      button(nav,'刷新',refresh,'quiet');button(nav,'返回',()=>go(),'quiet');
    }
    const summary=el('div',null,'summary'),options=el('div',null,'options');
    list.append(summary);document.body.className=mode;
    $('rules').textContent=mode==='quiz'?'本地趣味测试 · 不记录选择、不发奖励，也不限制你使用哪种成长剂':
      '本地规则：同种元素 5 件合成一瓶 · 每瓶最多增加 5 小时盒龄 · 不计入在线领奖时间';
    if(mode==='exam')return papers.draw(ctx,summary,()=>{mode='card';ctx.redisplay();});
    if(lab&&(mode==='paper'||mode==='shelf'))return paperQuiz(ctx,summary,link);
    if(mode==='quiz'){
      $('title').textContent='神叨叨研究所';
      const question=tests[answers.length];
      if(question){
        summary.append(el('b','第 '+(answers.length+1)+' / 3 题　'+question[0]));list.append(options);
        for(let i=0;i<4;i++){
          const slot=el('div',null,'choice');slot.append(food(kinds[i]));
          button(slot,question[i+1],()=>{answers.push(i);list.replaceChildren();nav.replaceChildren();draw({...ctx,body:null});},'quiet');
          options.append(slot);
        }
        note('Panda 神：选个你最想做的吧！');
      }else{
        const i=answers.find((n,j)=>answers.indexOf(n)!==j)??answers[2],k=kinds[i];
        const box=el('div',null,'quiz-result'),text=el('div');summary.append(el('b','Panda 神的测试结果'));
        text.append(el('b','你的魔法属性：'+signs[i]+'像'),el('p',verdicts[i]));
        box.append(potion(k),text);list.append(box);selected=k.id;
        note('试试用 5 个'+k.name+'合成一瓶'+k.label+'吧！');
        link(null,'再测一次','quiz');
      }
      if(sheets.length)link(null,'盒报趣题','shelf','accept');
      link('treeHouse','去合成','lab');button(nav,'返回',()=>go(),'quiet');return;
    }
    const gauge=el('progress');gauge.max=limit;gauge.value=Math.min(limit,a.total);gauge.setAttribute('aria-label','领证所需盒龄');
    summary.append(el('b','盒龄 '+a.level+' 岁'),gauge,el('span',a.nextDose?'距领证还差 '+moment(limit-a.total):'已满领证盒龄'),
        el('span',shop&&mode==='sell'?'钱包 '+p.coins+' 盒币':'成长剂加成 '+moment(a.credit)));
    if(mode==='lab'&&lab&&g.affinity&&root.BoxGrowthAffinity)
      button(summary,'同系药架',()=>root.parent.BoxGame?.openGrowth?.('affinity'),'accept');
    let hint='';
    if(mode==='card'){
      $('title').textContent=print?'议事厅 · 身份证打印':'盒子身份证';
      const cert=el('div',null,'certificate'),details=el('div');
      const head=el('b','盒子世界公民证');head.append(el('strong',g.hasCard?'已领取':'预览'));
      const stamp=a.issuedAt===null?'':new Date(a.issuedAt+8*hour).toISOString().slice(0,10);
      details.append(head,el('p','名字：'+p.name),el('p','盒号：'+p.account+'　　盒龄：'+a.level+' 岁'),
        el('p',g.hasCard?'签发：'+(stamp||'旧版已领取'):'签发地点：巴拉布议事厅'),
        el('em','游戏内纪念道具 · 仅自己可见'));
      cert.append(photo('../../UI/item/12052.svg','盒子身份证'),details);list.append(cert);
      hint=g.hasCard?'身份证保存在公民背包的普通道具页，点击它可以再次查看。':
        '满 16 岁就能到议事厅打印一张专属身份证。每满 10 小时盒龄增加一岁。';
      if(print&&g.paper&&g.paper.state!=='issued'){
        const label=g.paper.state==='passed'?'考试已通过':'2012 版考试';
        button(nav,label,()=>{mode='exam';papers.reset();ctx.redisplay();},'accept');
        if(g.paper.state==='passed')hint='考试已通过！点「考试已通过」查看讲解并领证。';
        $('rules').textContent='两种办法共用一张游戏证件 · 考试、打印均不收盒币';
      }
      if(print&&!g.hasCard&&g.paper?.state!=='passed')button(nav,a.nextDose?'盒龄不足':'打印身份证',()=>check(
        '为 '+p.name+' 领取一张盒子身份证吗？\n只使用游戏昵称、盒号和盒龄，不收盒币。',{action:'print'},
        '每个盒号只能领取一次。'),'accept',!!a.nextDose||a.issuedAt!==null);
      if(!print&&!g.hasCard)link('townHall','去议事厅','card');
      link(null,'成长手册','book');link('treeHouse','去魔法树屋','lab');
    }else{
      const brew=mode==='lab',sell=mode==='sell';
      $('title').textContent=brew?'魔法树屋 · 合成成长剂':sell?'咖啡馆 · 食品收购机':'我的成长手册';
      list.append(options);
      for(const k of kinds){
        const slot=el('div',null,'choice'+([k.id,k.key,k.potion].includes(selected)?' selected':''));
        options.append(slot);
        if(brew||sell){
          slot.append(food(k),el('b',k.name+' × '+k.quantity));
          if(brew){
            slot.append(el('small',k.label+' × '+k.bottles));
            button(slot,k.quantity>=5?'合成一瓶':'还差 '+(5-k.quantity)+' 件',()=>{
              selected=k.id;check('用 5 件'+k.name+'合成一瓶'+k.label+'吗？\n这些元素也能在炼金锅里用。',{action:'brew',item:k.id});
            },'accept',k.quantity<5);
          }else{
            slot.append(el('small','每件 10 盒币'));
            const actions=el('section'),amount=Math.min(10000,k.quantity);
            const sellN=n=>{selected=k.id;check('卖出 '+k.name+' × '+n+' 吗？\n会得到 '+(n*10)+' 盒币，不会出售成长剂。',{action:'sell',item:k.id,quantity:n});};
            button(actions,'卖 1 件',()=>sellN(1),'',!amount);
            if(amount>1)button(actions,'卖 '+amount+' 件',()=>sellN(amount),'quiet');slot.append(actions);
          }
        }else{
          slot.append(potion(k),el('b',k.label+' × '+k.bottles),el('small',k.name+' × '+k.quantity));
          button(slot,!a.nextDose?'已满16岁':!k.bottles?'暂无':'使用一瓶',()=>{
            selected=k.potion;check('使用一瓶'+k.label+'吗？\n盒龄增加 '+moment(a.nextDose)+'，最多补至 16 岁。',{action:'use',item:k.potion});
          },'accept',!k.bottles||!a.nextDose);
        }
      }
      hint=brew?'普通配方加 5 小时，在成长手册用。想按伙伴的系别调一岁药剂，点上方「同系药架」。':
        sell?'从梦乡黑洞带回来的元素，没有用完的可以卖给我。':'在线累计 10 小时增加一岁。成长剂只对盒龄不足 16 岁的小盒子有效。';
      if(!brew)link('treeHouse','去合成','lab');
      if(mode!=='book')link(null,'成长手册','book');
      if(!sell)link('coffee2','出售元素','sell');
      link('blackHole','去捕捉','catch');
      link(g.hasCard?null:'townHall',g.hasCard?'看身份证':'去领证','card');
      if(brew)link(null,'神叨叨测试','quiz');
      if(mode==='book'){
        if(a.inn)hint='住宿累计增加 '+moment(a.inn)+' 盒龄时长，已计入总进度。在线 10 小时增加一岁。';
        button(nav,'住宿单',()=>root.parent.BoxGame?.openYinweiFrame?.('canvas/diving-inn/index.html?v=video-787#book','潜水客栈 · 住宿单',scene),'quiet');
      }
    }
    if(body){
      if(body.action==='brew')hint='合成成功！已放入背包：'+kinds.find(k=>k.potion===r.reward).label+' × 1。';
      if(body.action==='use')hint='成长剂使用成功，盒龄增加 '+moment(r.credit)+'。'+(a.nextDose?'':'可以去议事厅领身份证啦！');
      if(body.action==='print'||body.action==='examPrint')hint='你的盒子身份证已放入公民背包。';
      if(body.action==='sell')hint='已售出 '+r.quantity+' 件，获得 '+r.coins+' 盒币。';
      if(source.replayed)hint='收据已核对，没有重复结算。'+hint;
    }
    note(hint);done();
  }
  root.BoxCounter({path:'/api/growth',draw,verify,receiptCheck:papers.receiptCheck,watch:p=>[p.inventory?.items,p.coins,p.name]});
})(window);
