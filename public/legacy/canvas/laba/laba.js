(function(root){
 'use strict';
 const lessons=[
  ['什么是腊八节','每逢农历十二月初八，家里就会飘起粥香。农历十二月也叫腊月。','在日历上先选月份，再选日子。',['腊月','初八']],
  ['动手做腊八粥','各地煮的粥不一样。今天奶奶用白白的糯米、红红的豆子和枣。','把三样食材放进锅，最后用勺子搅拌。',['糯米','红豆','红枣','搅拌']],
  ['为什么喝腊八粥','煮好粥，给家人、朋友和邻居各盛一碗。送粥也送上祝福。','点三位客人，分完这三碗热粥。',['家人','邻居','朋友']],
  ['腊八面的起源','腊八面从哪里来？陕西关中一带在腊八吃面，面上还要加浇头。','依次选地方、主食和浇头。',['陕西关中','面条','浇头']],
  ['腊八豆腐','在安徽黟县，腊八前后有晒豆腐的习俗。豆腐晒好，外皮金灿灿。','依次选原料、天气和晒好的颜色。',['白豆腐','太阳','金黄色']],
  ['泡腊八蒜','蒜瓣放进罐子，加醋再盖好。等上一阵，蒜瓣变得像玉一样绿。','先放蒜瓣，选调料和下一步，再猜最后的颜色。',['蒜瓣','米醋','盖罐子','碧绿色']]
 ];
 const words={early:'冬月',month:'腊月',moon:'八月',day:'初八',fifteen:'十五',newyear:'初一',
  bean:'红豆',turnip:'萝卜',stir:'搅拌',rice:'糯米',date:'红枣',neighbor:'邻居',friend:'朋友',home:'家人',
  tofu:'白豆腐',huizhou:'安徽黟县',topping:'浇头',guanzhong:'陕西关中',noodles:'面条',
  salt:'食盐',gold:'金黄色',sun:'太阳',rain:'下雨',vinegar:'米醋',jade:'碧绿色',garlic:'蒜瓣',red:'红色',lid:'盖罐子'};
 const choices=['early month moon day fifteen newyear','bean turnip stir rice date','neighbor friend home',
  'tofu huizhou topping guanzhong noodles','salt gold sun tofu rain','vinegar jade garlic red lid'];
 const material={rice:'粗糙糯米',leaf:'嫩树叶',date:'红枣',stick:'丫丫棍',worm:'幼毛虫',
  white:'初级白水晶',clover:'三叶草',other:'劣等材料',mushroom:'劣等香味菇'};
 const costs=[{rice:5,stick:10},{rice:5,leaf:7,clover:8},{rice:7,mushroom:5,worm:8},
  {rice:8,date:5,white:6},{rice:10,date:3,other:6}];
 let review=-1;
 const sameList=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
 function verify({profile:p,laba:v,receipt:r,replayed},body,same){
  if(!same(v)||p.scene!=='newYearPlaza'||!Number.isInteger(v.seq)||v.seq<0||v.seq>11)return false;
  const {seq,stamps,basket}=v,i=Math.floor(seq/2),done=Math.ceil(seq/2),learn=!(seq%2);
  const bill=seq!==11&&!learn?costs[i]:{};
  if(v.action!==(seq===11?null:learn?'learn':'unlock')||v.done!==done||
    (seq===11?v.ticket!==null:typeof v.ticket!=='string'||!/^[0-9a-f]{32}$/.test(v.ticket))||
    v.picks!==(learn?lessons[i][3].length:Object.keys(bill).length)||
    !sameList(v.choices,learn?choices[i].split(' '):[]))return false;
  if(!Array.isArray(stamps)||stamps.length!==6||!stamps.every((s,j)=>s?.title===lessons[j][0]&&s.lit===(j<done)&&
    typeof s.date==='boolean'&&(j>=3?!s.date:j<done?s.date:!s.date||!j||stamps[j-1].date)))return false;
  if(!Array.isArray(basket)||basket.length!==9||new Set(basket.map(row=>row.id)).size!==9)return false;
  if(!basket.every(({id,name,have,need})=>{
    const held=id==='date'?[0,3,3,6,6,8,8,8,3,3,0,0][seq]:bill[id]??0;
    return Object.hasOwn(material,id)&&name===material[id]&&have===held&&need===(bill[id]??0);
  }))return false;
  if(!body)return r===undefined&&replayed===undefined;
  if(!r||r.server!==p.server||r.ticket!==body.ticket||!sameList(r.selection,body.selection)||
     typeof replayed!=='boolean'||typeof r.correct!=='boolean'||typeof r.changed!=='boolean'||
     !Number.isInteger(r.seq)||r.seq<0||r.seq>seq||!replayed&&r.seq!==seq)return false;
  if(!r.correct)return !r.changed&&!replayed&&!!r.feedback&&v.action===body.action&&v.ticket===body.ticket;
  return r.seq>0&&r.action===(r.seq%2?'learn':'unlock')&&Number.isSafeInteger(r.revision)&&r.revision<=p.revision&&
    (!r.changed||r.seq<=5&&r.action==='learn'&&(replayed&&p.revision>r.revision||
      p.inventory.items.some(row=>row?.[0]==='红枣'&&row[1]==='71000035'&&row[2]===3)));
 }
 function draw({$,source:{laba:l,receipt:r,replayed},body,list,nav,el,button,note,go,send,redisplay}){
  const unlock=l.action==='unlock',finished=!l.action,current=finished?5:l.done,reading=review>=0&&review<l.done;
  const index=reading?review:current,[title,info,question,record]=lessons[index];
  const saved=body&&r?.correct,wrong=body&&!r?.correct;
  const browse=j=>{review=j;redisplay();};
  $('counts').textContent='已学 '+l.done+' / 6 步';
  const menu=el('nav',null,'scroll'),page=el('section',null,'work');
  menu.setAttribute('aria-label','腊八手册');menu.append(el('b','食神奶奶的课堂'));
  l.stamps.forEach((s,j)=>{
   const row=button(menu,(j+1)+'　'+s.title,()=>browse(j===current&&!finished?-1:j),
    'lesson'+(j===index?' current':'')+(s.lit?' lit':''),!s.lit&&j!==current);
   row.setAttribute('aria-label','第'+(j+1)+'步 '+s.title);
   row.setAttribute('aria-pressed',String(j===index));
   row.append(el('span',s.lit?'✓':j===current&&unlock?'锁':j===current?'›':''));
  });
  list.append(menu,page);
  const lead=el('div',null,'lead'),icon=el('i',null,'dish dish-'+index);
  icon.setAttribute('aria-hidden','true');
  const speech=el('div',null,'speech'),pack=unlock&&!reading;
  const heading=pack?'解锁第'+(index+1)+'步　'+title:'第'+(index+1)+'步　'+title;
  speech.append(el('h2',heading),el('p',pack?'上一课的材料已放进小篮子。按清单选齐材料，打开下一课吧！':info));
  lead.append(icon,speech);page.append(lead);
  button(nav,'回广场',()=>go(),'quiet');
  if(reading||finished){
   const keeps=el('div',null,'plates');
   const label=el('p',finished&&!reading?'六步都学完啦！点任一盏灯，重温腊八习俗。':'食神奶奶的笔记','question');
   page.append(label,keeps);
   if(finished&&!reading)lessons.forEach(([name],j)=>{
    const tile=button(keeps,String(j+1),()=>browse(j),'mini');
    tile.append(el('i',null,'dish dish-'+j));tile.setAttribute('aria-label','回顾'+name);
   });
   else record.forEach(text=>keeps.append(el('b',text,'slip')));
   if(reading)button(nav,finished?'回到手册':'回到当前课',()=>browse(-1),'accept');
   note(finished?'腊八课圆满，年货铺的前三盏灯也都亮了。':'这是学过的内容，查看笔记不消耗材料。');
  }else{
   const needed=l.basket.filter(x=>x.need),labels=pack?material:words;
   const cards=pack?l.basket.filter(x=>x.have).map(x=>x.id):l.choices;
   const chosen=[],options=el('div',null,'choices'),tray=el('div',null,'tray');
   const copy=pack?needed.map(q=>q.name+' ×'+q.need).join('　'):question;
   tray.setAttribute('aria-live','polite');page.append(el('p',copy,'question'),options,tray);
   const controls=cards.map(id=>{
    const b=button(options,labels[id],()=>{
     const n=chosen.indexOf(id);
     if(n>=0)chosen.splice(n,1);else if(chosen.length<l.picks)chosen.push(id);
     else{note('已经选满。再点一下选中的牌可以收回。');return;}
     paint();
    },'tile');
    b.setAttribute('aria-label',labels[id]);
    if(pack)b.append(el('small','有 '+l.basket.find(m=>m.id===id).have+' 份'));
    return b;
   });
   const reset=button(nav,'重选',()=>{chosen.length=0;paint();},'quiet');
   const commit=button(nav,pack?'用材料解锁':'交给奶奶',()=>send({action:l.action,ticket:l.ticket,selection:[...chosen]}),'accept');
   function paint(){
    tray.replaceChildren();
    controls.forEach((b,i)=>b.setAttribute('aria-pressed',String(chosen.includes(cards[i]))));
    for(let i=0;i<l.picks;i++){
     const id=chosen[i],label=labels[id];
     tray.append(el('b',label||String(i+1),label?'slip':'slip empty'));
    }
    commit.disabled=chosen.length!==l.picks;reset.disabled=!chosen.length;
    note(!commit.disabled?(pack?'只用清单上的课内份数，多出的红枣会留在篮子里。':'都选好啦，交给奶奶看看吧！'):
     pack?'选出清单上的 '+l.picks+' 种，点错了可以收回。':'选 '+l.picks+' 张牌，点选过的牌就能撤回。');
   }
   paint();
   if(saved){
    const earned=r.changed?'红枣 ×1 已入背包。':r.action==='learn'&&r.seq<=5?'年货铺已领过这颗红枣。':'';
    note((replayed?'原收据已核对。':'')+earned+(pack?'下一课的清单准备好了。':'解锁成功，继续跟奶奶学吧！'));
   }else if(wrong)note(r.feedback,true);
  }
  button(nav,'新年特辑',()=>go('festival','spring',true),'quiet');
 }
 root.BoxCounter({path:'/api/laba',draw,verify,changes:d=>d.receipt.changed});
})(window);
