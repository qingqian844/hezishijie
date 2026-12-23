(function(root){
  'use strict';
  const entry=location.hash.slice(1),story='strange';
  const portraits={米诺:'../../UI/spirit-learning/mino-v1.svg',菠菜:'../summer/spinach.svg',
    奶泡:'../../map/npc/restored/park-snack.svg'};
  // 7k7k 530049、5068 115026 给出了相遇顺序。途中落点、对白和调查题为本地补写。
  const route=[
    ['wish','tribe','拾镜','米诺','土著部落的闪光',
      '草丛里有一面镜子！米诺捧起它，说想一下子就到花生星球。记一记，米诺想去哪里？',
      '去恐龙岛的土著部落，找一面缀着金边的镜子。没有魅影可以从城东码头租泳帽，乘哒哒号登岛。',
      [['中央车站','station'],['花生星球','peanut'],['太空站','space']]],
    ['consult','coffee','找菠菜','菠菜','镜子说了什么？',
      '米诺问谁最聪明，它说是我。它还对米诺说，只要我消失，她就最聪明了！这面镜子在挑拨我们，快去找她。',
      '米诺许完愿，一转眼就不见了。去巴拉布城西的咖啡馆，点小镜子，问问菠菜听见了什么。','和菠菜一起出发'],
    ['greet','10','遇见奶泡','奶泡','路上的熟面孔',
      '快看，是奶泡。菠菜举起双手用力挥了挥，你也来和她打声招呼吧！',
      '戴好太空头盔，去梦乡。路上有个眼熟的小盒子，点镜子和她打个招呼。','奶泡，你好！'],
    ['call','peanutplanet','找米诺','米诺','米诺就在眼前',
      '她站在那儿，低头看着手里的东西。你和菠菜从后面赶上来，快喊喊她。',
      '奶泡径直走开了，连头也没回。去花生星球找米诺，点小镜子试着喊她。','米诺，等一等！'],
    ['compare','1','车站调查','目击记录','还有人这样吗？',
      '车站里有人低着头，有人正在争吵。翻看两次打招呼的记录，奶泡和米诺有什么相同的反应？',
      '米诺也没理你和菠菜。回中央车站点小镜子，看一看别的小盒子怎么样了。',
      [['都挥了手','wave'],['都没回应','silent'],['都跟来了','follow']]]
  ];
  const valid=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  function verify({profile:p,summer:v,receipt:r,replayed},b,same){
    const state=v?.books?.[story],saved=p.summerStories?.[story];
    if(!same(v)||!valid(state?.ticket))return false;
    const {step,marks,done}=state;
    if(!Number.isSafeInteger(step)||step<0||step>route.length||step!==(saved?.step??0)||
       marks!==0||(saved?.marks??0)!==0||done!==(step===route.length))return false;
    if(!b)return !r;
    const task=route[step-1];
    return !!task&&!!r&&typeof replayed==='boolean'&&b.story===story&&r.story===story&&r.ticket===b.ticket&&
      r.after===state.ticket&&r.after!==r.ticket&&task[0]===b.action&&task[1]===v.scene&&
      r.answer===b.answer&&r.step===step&&r.marks===marks&&r.changed===true&&r.reward===undefined;
  }
  function draw({source,scene,list,nav,note,button,el,go,send}){
    const {step,done,ticket}=source.summer.books[story];
    const [action,room,,speaker,title,line,hint,control]=route[Math.min(step,route.length-1)];
    const here=!done&&scene===room&&entry==='clue';
    const path=el('ol');
    for(const [i,row] of route.entries()){
      const item=el('li',null,i<step?'past':i===step?'now':'');
      item.append(el('b',i<step?'✓':i+1),el('span',row[2]));path.append(item);
    }
    const image=(src,style)=>{const pic=el('img',null,style);pic.src=src;pic.alt='';return pic;};
    const page=el('div',null,'page'),card=el('figure'),copy=el('article');
    card.append(image('mirror.svg'));
    if(portraits[speaker])card.append(image(portraits[speaker],'character'));
    card.append(el('figcaption',speaker));
    copy.append(el('h2',done?'车站里的怪事':title),el('p',done?
      '不止米诺和奶泡。车站里好几个小盒子也像变了个人，有人还为了一点小事吵了起来。究竟发生了什么？':here?line:hint));
    page.append(card,copy);list.append(path,page);
    const move={story,action,ticket};
    if(done)note('第一章调查完成 · 你和菠菜记下了中央车站的变化。');
    else if(['dada','divingroom'].includes(scene))note('请先结束航行或潜水，进度已记在手册里。');
    else if(here&&Array.isArray(control)){
      const choices=el('div');
      if(action==='compare'){
        const records=el('div');
        for(const [name,detail] of [['奶泡','梦乡 · 你和菠菜挥手打招呼，奶泡没回头。'],['米诺','花生星球 · 喊了米诺的名字，她一直没有答话。']]){
          button(records,'回看'+name,()=>note(detail),'quiet');
        }
        copy.append(records);
      }
      for(const [label,answer] of control)button(choices,label,()=>send({...move,answer}));
      copy.append(choices);note('点选一条线索，把答案记进调查簿。');
    }else if(here){
      note('正在调查 · '+speaker);
      button(nav,control,()=>send(move),'accept');
    }else{
      const voyage={matou:'从码头乘船',beach:'从海滩上岛',dinosaur:'进土著部落',forest:'回恐龙岛',mouth:'回到丛林',stonehenge:'回恐龙岛'};
      const label=scene===room?'查看现场':[(voyage[scene]||'出发去恐龙岛'),'去咖啡馆','前往梦乡','去花生星球','回中央车站'][step];
      note(step===0&&scene==='matou'?'先点码头的泳帽租用并戴好，再乘哒哒号。':'到达后点金边小镜子，调查下一条线索。');
      button(nav,label,()=>go(room,story,true),'accept');
    }
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/summer',draw,verify,watch:p=>[p.summerStories?.[story],p.outfit?.hat]});
})(window);
