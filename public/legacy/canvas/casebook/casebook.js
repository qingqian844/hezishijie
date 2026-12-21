(function(root){
  'use strict';
  const [story,entry]=location.hash.slice(1).split('-');
  const cases={
    plank:{
      title:'残缺的木板',
      steps:[
        {action:'bite',room:'1',key:'board',where:'中央车站',who:'菠菜和米诺',art:'duo',
         hint:'夏季争霸赛就要开幕啦！菠菜和米诺正在中央车站搭看台，快去看看地上那块缺了角的木板。',
         text:'米诺：我去拿锤子的工夫，木板怎么就缺了一大块？菠菜：边上有两排整齐的牙印！把印子描下来给啾啾看看吧。',
         label:'拓下木板上的牙印'},
        {action:'consult',room:'book',key:'bird',where:'盒子书屋',who:'啾啾',art:'bird',
         hint:'去巴拉布城东的盒子书屋，和啾啾聊聊「残缺的木板」。她看过那么多故事，说不定知道是谁。',
         text:'光看牙印，没法分清是谁咬的。回到看台边找找，有没有什么不是从木板上掉下来的东西？',
         label:'把拓片收好'},
        {action:'inspect',room:'1',key:'board',where:'中央车站',who:'看台下的线索',art:'board',
         hint:'回中央车站，点一下缺了角的木板，仔细看牙印下面。',
         text:'你在木板下找到三样东西。哪一样最有可能是咬木板的家伙留下的？',
         answers:[['sawdust','几片木屑','地上都是锯木板留下的木屑。'],['tuft','一撮白绒毛'],['nail','半根钉子','钉子是米诺搭看台用的。']]},
        {action:'reveal',room:'treeHouse',key:'panda',where:'魔法树屋',who:'Panda神',art:'panda',discover:'oracle',
         hint:'拿着找到的白绒毛去干巴巴湿地，找魔法树屋里的 Panda神。选「残缺的木板」让水晶球帮个忙。',
         text:'把白绒毛放到水晶球旁，转动底座，看看是谁在啃木板。',label:'转动水晶球',
         vision:'画面里闪过一对长耳朵、两颗大门牙……你看出是谁了吗？',
         answers:[['mouse','田鼠怪','再瞧瞧那双长耳朵！'],['pup','小狗怪','哪有这么大的两颗门牙？'],['rabbit','兔子怪']]},
        {action:'rescue',room:'1',key:'board',where:'中央车站',who:'菠菜和米诺',art:'duo',
         hint:'原来是怪博士派来的兔子怪！回中央车站，点木板，和小伙伴们一起想个办法。',
         text:'菠菜：别吓着它！米诺在工具箱里翻出三样东西。拿什么铺一条小路，能让爱啃东西的兔子怪自己离开呢？',
         answers:[['drum','大鼓','鼓声太响，会把它吓进看台底下。'],['carrot','胡萝卜',''],['rope','麻绳','绳子可拦不住那两颗大门牙。']]}
      ],
      end:{art:'mended',who:'修好的木板',title:'看台搭好啦！',
        text:'兔子怪一路追着胡萝卜跑远了。米诺换上新木板，菠菜把彩旗重新挂好，还在看台前给你留了一个好位置。',
        stamp:'夏日探案 · 牙印之谜已解开',note:'车站的木板已修好。回到中央车站看看吧！'}
    }
  };
  const book=Object.hasOwn(cases,story)&&cases[story];
  if(!book)return;
  const {steps,title,end}=book;
  const art={duo:['../summer/spinach.svg','../../UI/spirit-learning/mino-v1.svg'],
    bird:['../../world-atlas/assets/characters/jiujiu.png'],board:['board.svg'],mended:['mended.svg'],
    panda:['../../map/npc/panda.png'],oracle:['oracle.svg']};
  const to={board:'查看车站木板',bird:'去书屋找啾啾',panda:'去树屋找 Panda神'};
  function verify({profile:p,summer:v,receipt:r,replayed},body,same){
    const page=v?.books?.[story],saved=p.summerStories?.[story];
    if(!same(v)||!page||typeof page.ticket!=='string'||!/^[a-f0-9]{32}$/.test(page.ticket)||
      !Number.isInteger(page.step)||page.step<0||page.step>steps.length||
      page.done!==(page.step===steps.length)||page.step!==(saved?.step??0)||
      page.marks!==0||page.marks!==(saved?.marks??0))return false;
    if(!body)return !r;
    const row=steps[page.step-1];
    return !!row&&typeof replayed==='boolean'&&r.story===story&&body.story===story&&r.ticket===body.ticket&&
      r.after===page.ticket&&r.after!==r.ticket&&r.changed===true&&r.step===page.step&&r.marks===0&&
      row.action===r.action&&row.room===p.scene&&r.answer===body.answer&&
      (row.answers?row.answers.some(([key,,wrong])=>key===r.answer&&!wrong):r.answer===undefined)&&!r.reward;
  }
  function draw({$,source:{summer:v},scene,list,nav,note,el,button,go,send}){
    $('title').textContent=title;
    const {step,ticket,done}=v.books[story];
    const path=el('div',null,'track');
    steps.forEach(({where},i)=>{
      const stop=el('span',null,i<step?'done':i===step?'current':'');
      stop.append(el('i',i<step?'✓':i+1),el('b',where));path.append(stop);
    });
    const card=el('article'),piece=el('div'),memo=el('section',null,'memo');
    card.append(piece,memo);list.append(path,card);
    function show(key,caption){
      const pictures=el('div');
      for(const src of art[key]){
        const img=el('img');img.src=src;img.alt='';pictures.append(img);
      }
      piece.className='souvenir '+(key==='duo'?'duo':key==='oracle'?'mystery':'single');
      piece.replaceChildren(pictures,el('strong',caption));
    }
    if(done){
      show(end.art,end.who);
      memo.append(el('h2',end.title),el('p',end.text),el('b',end.stamp,'case-caption'));
      note(end.note);
    }else{
      const row=steps[step],{action,room,key,where,who,hint,text,label,answers,discover}=row;
      const here=scene===room&&entry===key;
      const advance=answer=>send({story,action,ticket,...(answer?{answer}:{})});
      show(row.art,who);
      const copy=el('p',here?text:hint);
      memo.append(el('h2',(here?who:where)+' · '+(step+1)+' / '+steps.length),copy);
      function choose(){
        const opts=el('div',null,'case-options');
        for(const [value,title,wrong] of answers){
          const b=button(opts,title,()=>{
            if(!wrong)return advance(value);
            b.className='checked';note(wrong,true);
          });
        }
        memo.append(opts);note('根据线索选一项。找错了可以再试。');
      }
      if(!here){
        note(where+'　→　'+({board:'残缺的木板',bird:'啾啾',panda:'Panda神'}[key]));
        button(nav,to[key],()=>go(key,story,true),'accept');
      }else if(discover){
        note('动手试一试，看看能不能找到线索。');
        button(nav,label,()=>{
          show(discover,'水晶球中的影子');copy.textContent=row.vision;nav.replaceChildren();
          choose();leave();
        },'accept');
      }else if(answers)choose();
      else{
        note('调查进度会自动保存。');
        button(nav,label,()=>advance(),'accept');
      }
    }
    function leave(){button(nav,'返回场景',()=>go(),'quiet');}
    leave();
  }
  root.BoxCounter({path:'/api/summer',draw,verify,watch:p=>p.summerStories?.[story]});
})(window);
