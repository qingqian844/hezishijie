(function(root){
  'use strict';
  const entry=location.hash.slice(1);
  const herbs=[
    {key:'mugwort',room:'5',bit:1,name:'艾草',place:'妞妞小庄',clue:'认一认，叶片边缘有缺刻，像一把把小扇子。'},
    {key:'calamus',room:'7',bit:2,name:'菖蒲',place:'干巴巴湿地',clue:'水边一丛细长的叶子，像一把把小剑。'}
  ];
  const steps=[
    ['basket','nongshe'],['pick'],['hang','nongshe'],['tale','book','quyuan'],
    ['cone','nongshe','leaf'],['rice','nongshe','rice'],['knot','nongshe','cord']
  ];
  const images={granny:'../../world-atlas/assets/characters/gourmand-classic.png',
    bird:'../../world-atlas/assets/characters/jiujiu.png',mugwort:'mugwort.svg',calamus:'calamus.svg',
    date:'date.svg',zongzi:'zongzi.svg'};
  function verify({profile:p,summer:v,receipt:r,replayed},body,same){
    const page=v?.books?.duanwu,story=p.summerStories?.duanwu;
    if(!same(v)||!page||typeof page.ticket!=='string'||!/^[a-f0-9]{32}$/.test(page.ticket))return false;
    const {step,marks,dates,done}=page;
    if(step!==(story?.step??0)||!Number.isInteger(step)||step<0||step>steps.length||
       marks!==(story?.marks??0)||!(step===0?marks===0:step===1?[0,1,2].includes(marks):marks===3)||
       dates!==(story?.dates??0)||!(dates===0||done&&dates===1)||done!==(step===steps.length))return false;
    if(!body)return !r;
    if(!r||r.story!=='duanwu'||body.story!==r.story||r.action!==body.action||r.ticket!==body.ticket||
       r.after!==page.ticket||r.after===r.ticket||r.changed!==true||typeof replayed!=='boolean'||
       r.step!==step||r.marks!==marks||r.answer!==body.answer||r.facet!==undefined)return false;
    if(done?!(r.reward?.id==='duanwuDate'&&r.reward.count===1&&dates===1):r.reward!==undefined)return false;
    if(r.action==='pick')return step>=1&&step<=2&&herbs.some(h=>h.room===p.scene&&h.key===r.answer&&(marks&h.bit));
    const task=steps[step-1];
    return !!task&&task[0]===r.action&&task[1]===p.scene&&task[2]===r.answer;
  }
  function draw({source:{summer:v},scene,list,nav,note,el,button,go,send}){
    const {step,ticket,marks,done,dates}=v.books.duanwu;
    const trail=el('ol',null,'duanwu-trail');
    const stage=Math.min(step,4)+(done?1:0);
    ['领竹篮','采香草','挂门边','听故事','包粽子','尝新鲜'].forEach((s,i)=>{
      trail.append(el('li',(i<stage?'✓ ':i+1+' ')+s,i===stage?'selected':i<stage?'past':''));
    });
    const card=el('article'),picture=el('div',null,'picture'),text=el('section',null,'copy');
    card.append(picture,text);list.append(trail,card);
    const image=(name,alt)=>{
      const img=el('img',null,name);img.src=images[name];img.alt=alt;return img;
    };
    const art=(name,title)=>picture.append(image(name,title),el('strong',title));
    const say=(head,story)=>text.append(el('h2',head),el('p',story));
    const accept=(label,fn)=>button(nav,label,fn,'accept');
    const travel=(label,key)=>accept(label,()=>go(key,'duanwu',true));
    const advance=answer=>send({story:'duanwu',action:steps[step][0],ticket,...(answer?{answer}:{})});
    function choose(choices){
      const options=el('div',null,'ingredients');
      for(const [answer,label,tip] of choices){
        const b=button(options,label,()=>{
          if(answer===steps[step][2])return advance(answer);
          b.className='tried';note(tip,true);
        });
      }
      text.append(options);
    }
    const granny=scene==='nongshe'&&entry==='granny';
    if(done){
      art('zongzi','端午安康');
      say('粽香飘满了农舍！','食神奶奶把第一只粽子留给了你。你们捧着热乎乎的粽子，坐在挂满香草的门边看龙舟。');
      const gift=el('div',null,'sweet');gift.append(image('date','蜜枣'),el('b',dates?'竹篮里多了 1 颗蜜枣':'蜜枣已交给酷酷王子'));
      text.append(gift);note(dates?'收好这颗蜜枣，去农场看看「王子的使命」。':'你已经用蜜枣换过王子的礼物啦。');
      travel('去农场找王子','prince');
    }else if(step===1){
      const herb=herbs.find(h=>h.room===scene&&entry===h.key&&!(marks&h.bit));
      if(herb)art(herb.key,herb.name);
      else art('granny','食神奶奶');
      say(herb?'找到'+herb.name+'啦！':'竹篮里还缺什么？',
        herb?herb.clue:'小庄的草地上长着艾草，湿地的水边有菖蒲。两种各采一束，就可以回农舍了。');
      const basket=el('div',null,'herbs');
      for(const h of herbs){
        const have=!!(marks&h.bit);
        const item=el('span',null,have?'got':'');
        item.append(image(h.key,h.name),el('b',h.name+(have?'　✓':'　待采')));basket.append(item);
        if(!herb&&!have)travel('去'+h.place,h.key);
      }
      text.append(basket);
      if(herb)accept('采一束'+herb.name,()=>advance(herb.key));
      note(herb?'采好后放入任务竹篮。':'到达后，找头顶有感叹号的香草。');
    }else if(step===3){
      art('bird','啾啾');
      if(entry==='bird'&&scene==='book'){
        say('书页里的端午','有个传说，诗人屈原投江后，乡亲们划船去寻他，还把米团投入江里。后来，人们用赛龙舟、吃粽子来纪念他。故事里的诗人是谁？');
        choose([['libai','李白','再读一遍，留意「诗人」后面的两个字。'],['quyuan','屈原'],['dufu','杜甫','别着急，答案就在故事的第一句。']]);
        note('啾啾说，各地流传着不同的端午故事。');
      }else{
        say('去借一本故事书','端午为什么要吃粽子、赛龙舟？啾啾主编知道一个流传很久的故事，去盒子书屋听她讲吧。');
        travel('去盒子书屋','bird');note('巴拉布城东 → 盒子书屋 → 啾啾 → 快乐过端午');
      }
    }else if(!granny){
      art('granny','食神奶奶');
      say(step===0?'农舍飘来一阵粽香':step===2?'两束香草都齐了':'轮到你动手啦',
        step===0?'要过端午了，食神奶奶正在忙着准备过节的东西。带上好心情，去农舍帮帮她吧！':
        step===2?'竹篮里装着艾草和菖蒲。回农舍，把它们一起挂在门边吧。':'奶奶已经泡好糯米，备好粽叶和棉绳，就等你回来一起包粽子了！');
      travel('去找食神奶奶','granny');note('妞妞小庄 → 农舍 → 食神奶奶 → 快乐过端午');
    }else if(step===0){
      art('granny','食神奶奶');
      say('来帮奶奶过端午吧！','每到农历五月初五，咱们就吃粽子、赛龙舟，还要在门边挂香草。小盒子，能帮我采一束艾草和一束菖蒲吗？');
      accept('接过竹篮',()=>advance());note('领好竹篮再出发，两种香草先采哪一种都行。');
    }else if(step===2){
      const bunch=el('div',null,'bunch');bunch.append(image('mugwort','艾草'),image('calamus','菖蒲'));picture.append(bunch,el('strong','一对香草'));
      say('把清香留在门边','艾草叶子像小扇，菖蒲叶子像长剑。咱们把它们扎成一束，倒挂在农舍的门边。');
      note('香草齐了，奶奶已经备好了红绳。');accept('挂上艾草和菖蒲',()=>advance());
    }else{
      const i=step-4;
      const recipe=[['把粽叶折成小漏斗','奶奶铺开两片宽粽叶，叠在一起。先选一样材料，卷出能盛糯米的小漏斗吧。'],
        ['往叶筒里装馅','一只手轻轻握住叶筒，另一只手舀起泡好的白米。留一点空隙，这样才能把叶子盖严。'],
        ['把叶尖折回来','用长出的粽叶包住米，再拿一样东西，绕着粽子横竖各扎一圈，打个结。']][i];
      picture.append(el('div',null,'wrap stage-'+i),el('strong','包粽子　'+(i+1)+' / 3'));
      say(...recipe);
      choose([['rice','糯米',i===0?'现在还没有装糯米的叶筒呢。':'叶筒里已经装好米了。'],
        ['cord','棉绳','先把粽叶折好、装进糯米，再系棉绳吧。'],['leaf','粽叶','粽叶已经卷成小漏斗啦。']]);
      note('选下一步要用的材料。奶奶备好了食材，不会扣掉农场收获。');
    }
    button(nav,'返回场景',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/summer',draw,verify,watch:p=>p.summerStories?.duanwu});
})(window);
