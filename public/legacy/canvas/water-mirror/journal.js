(function(root){
  'use strict';
  const host=root.parent,profile=host!==root&&host.BoxAPI?.getProfile?.();
  const anchor=profile&&{account:profile.account,server:profile.server,scene:profile.scene};
  const entry=location.hash.slice(1),$=id=>document.getElementById(id);
  const page=$('page'),trail=$('trail'),actions=$('actions'),notice=$('notice');
  const notes=[
    {key:'book',title:'龙骸石的召唤',place:'探险队集结',art:'8',heading:'咦，石头里有声音！',
      words:'豆翘翘刚把龙骸石贴到耳边，胖丁、兔灵和昆冻哥就从里头蹦了出来。四个小伙伴数齐了人，石面忽然亮起四个字：马里亚纳。',
      hint:'小马枪枪在海底住了很多年，先去潜水客栈向他打听吧。',save:'加入冒险队'},
    {key:'xiaoma',scene:'inn',title:'客栈的访客',place:'潜水客栈',art:'inn',heading:'小马枪枪 · 谁借走了气筒？',
      portrait:'world-atlas/assets/characters/qiangqiang-classic.png',
      words:'“我记得那位客人。他把一只铜罐子拴在背上，叮叮当当地走了，说要去找一面会发光的镜子。作作替他带过路，你可以去问问。”',
      hint:'在马里亚纳左下角找到土鱼沟。',save:'记下作作的名字'},
    {key:'zuozuo',scene:'ditch',title:'作作的口诀',place:'土鱼沟',art:'ditch',heading:'作作 · 小声点，听浪花！',
      portrait:'world-atlas/assets/characters/zuozuo.png',
      words:'“我只送他到了那块蓝石前。他朝着石头说了六个字：潮起、月明、石开。再往下就是深海了，那台潜水器他是怎么做的呢？”',
      hint:'口诀记在这一页。到干巴巴湿地的魔法树屋问问 Panda 神。',save:'抄下六字口诀'},
    {key:'pandaGod',scene:'treeHouse',title:'潜水器的主人',place:'魔法树屋',art:'treeHouse',heading:'Panda 神 · 那小子叫楚娃',
      portrait:'map/npc/panda.png',
      words:'“那台深海潜水器是楚娃亲手装起来的。下海那天他还向我借走了扳手，我等了这么久，连个气泡也没等到。”',
      hint:'回土鱼沟看看。在铜色潜水器右边有块裂开的蓝石。',save:'记下楚娃的下落'},
    {key:'mirrorStone',scene:'ditch',title:'蓝石里的回声',place:'土鱼沟',art:'ditch',heading:'神秘的石块',
      words:'有谁在石头底下敲了三下。依次点字，念出作作教的口诀。',save:'念口诀'},
    {title:'本章结局',place:'土鱼沟 · 楚娃',art:'ditch',heading:'水龙神的传人',
      words:'石块裂开，一只沾满泥沙的扳手先探了出来。楚娃盯着豆翘翘的手心：“这就是龙骸石！这么说，你们是水龙神的传人？”',
      hint:'龙骸石突然闪出“海齿怪”三个字。水流打了个旋，等大家站稳，石头已被卷进漩涡……'}
  ];
  const controller=new AbortController();
  let closed=false,busy=false,record=null,view=0,spelling='',showClue=false;
  const same=p=>!!anchor&&p?.account===anchor.account&&p.server===anchor.server&&p.scene===anchor.scene;
  const current=()=>!closed&&same(host.BoxAPI?.getProfile?.())&&host.BoxScenes?.current===anchor.scene;
  function el(tag,label,cls){
    const node=document.createElement(tag);node.className=cls||'';
    if(label!=null)node.textContent=label;return node;
  }
  function btn(node,label,fn,cls,disabled=false){
    const b=el('button',label,cls);b.type='button';b.disabled=disabled;
    b.onclick=()=>{if(!busy&&!b.disabled&&b.isConnected&&current())fn();};
    node.append(b);return b;
  }
  function note(text,error=false){notice.textContent=text;notice.className=error?'error':'';}
  function close(){
    if(closed)return;
    closed=true;controller.abort();
    for(const name of ['box:profile','box:scenechanged','box:logout'])host.removeEventListener(name,changed);
    root.removeEventListener('keydown',key);
  }
  function leave(destination){
    if(closed)return;
    const travel=typeof destination==='string'&&current()&&ready();
    if(typeof destination==='string'&&!travel){note('等场景同步后，再出发吧。',true);return;}
    close();
    if(root!==host)host.postMessage(travel?{type:'box-world:journey-go',rule:'water-mirror',destination,target:anchor}:{type:'box-world-close-game'},location.origin);
  }
  function ready(){
    const online=host.BoxOnline;
    return !!online?.ready&&online.room?.scene===anchor.scene&&online.room?.server===anchor.server&&!host.BoxScenes?.loading;
  }
  function changed(e){if(e?.type==='box:logout'||!current())leave();}
  function key(e){if(e.key==='Escape'&&!e.isComposing&&!e.repeat)leave();}
  function image(art,portrait,label){
    const box=el('div',null,'picture');
    const bg=el('img');bg.alt='';bg.src='/map/'+art+'.jpg';box.append(bg);
    if(portrait){const npc=el('img',null,'portrait');npc.alt='';npc.src='../../'+portrait;box.append(npc);}
    box.append(el('b',label));return box;
  }
  function travel(row){
    const wet=row.scene==='treeHouse',here=anchor.scene,inRoom=here===row.scene;
    const door=wet?here==='7':here==='8',back=!wet&&['inn','ditch'].includes(here);
    const label=inRoom?(row.key==='mirrorStone'?'调查蓝石':'找'+row.heading.split(' · ')[0]):
      door?'去'+row.place:wet?'去干巴巴湿地':back?'回马里亚纳':'去马里亚纳';
    const hint=inRoom?'已到'+row.place+'，请点'+(row.key==='mirrorStone'?'潜水器右边的蓝石。':row.heading.split(' · ')[0]+'，选择“水龙神的传人”。'):
      wet?'从干巴巴湿地进魔法树屋，找到 Panda 神。':
      '戴上鲨鱼帽去马里亚纳，'+(row.scene==='inn'?'点击海底中央的潜水客栈。':'点击左下角的土鱼沟。');
    page.append(el('p',hint,'tip'));
    btn(actions,label,()=>leave(row.key),'primary');
  }
  function pictureIndex(i){return Math.max(0,Math.min(record.step,i));}
  function turn(index){
    view=pictureIndex(index);draw();page.focus({preventScroll:true});
  }
  function puzzle(){
    page.className='puzzle';
    const line=el('p');line.id='answer';line.setAttribute('aria-live','polite');page.append(line);
    const tokens=el('div',null,'tokens');page.append(tokens);
    const letters=[...record.clue];
    const tip=el('p','','tip');page.append(tip);
    function paint(){
      line.textContent=spelling.padEnd(letters.length,'·');
      for(const button of keys)button.disabled=spelling.includes(button.textContent);
      tip.textContent=showClue?'作作留下的口诀：'+letters.join('　'):'想不起来？打开左边第三枚书签，或点“看提示”。';
      undo.disabled=!spelling;send.disabled=spelling.length!==letters.length;
      hint.textContent=showClue?'藏提示':'看提示';
    }
    const keys=[4,2,0,5,1,3].map(i=>btn(tokens,letters[i],()=>{
      spelling+=letters[i];note('');paint();
      (keys.find(b=>!b.disabled)||send).focus({preventScroll:true});
    }));
    const hint=btn(actions,'看提示',()=>{showClue=!showClue;paint();});
    const undo=btn(actions,'退一字',()=>{spelling=spelling.slice(0,-1);note('');paint();});
    const send=btn(actions,'念口诀',()=>submit(spelling),'primary');
    paint();
  }
  function draw(){
    trail.replaceChildren();actions.replaceChildren();page.replaceChildren();page.className='';note('');
    const step=record.step,complete=step===5;
    $('count').textContent='线索　'+step+' / 5　·　'+(complete?'本章完成':'自动记录');
    notes.slice(0,5).forEach((n,i)=>{
      const b=btn(trail,n.title,()=>turn(i),'',i>step);
      const tick=el('span',i<step?'✓':String(i+1),i<step?'saved':'');tick.setAttribute('aria-hidden','true');
      b.prepend(tick);if(i===view)b.setAttribute('aria-current','page');
    });
    const row=notes[view],here=entry===row.key&&(!row.scene||anchor.scene===row.scene);
    const locked=view===step&&!complete&&!here;
    page.append(image(row.art,row.portrait,row.place));
    if(locked){
      if(!step){
        page.append(el('h2','龙骸石还在沉睡'),el('p','打开任务书，点“水龙神的传人”，加入探险队后再来调查。','words'));
        btn(actions,'打开任务书',()=>leave('book'),'primary');
        return;
      }
      page.append(el('h2','下一站 · '+row.place),el('p',notes[step-1].hint,'words'));travel(row);
      return;
    }
    page.append(el('h2',row.heading));
    if(view===4&&step===5){
      page.append(el('p','蓝石下传来一声脆响，裂缝露出了一道光。','words'),el('p','你念出的口诀：'+record.clue,'tip'));
    }else{
      page.append(el('p',row.words,'words'));
      if(row.hint)page.append(el('p',row.hint,'tip'));
    }
    if(view<step){
      btn(actions,complete?'查看结局':'当前线索',()=>turn(step),'primary');
    }else if(complete){
      note('第一章已记入探险笔记，点左侧书签可重读。');
      btn(actions,'从头回顾',()=>turn(0),'primary');
    }else if(step===4)puzzle();
    else btn(actions,row.save,()=>submit(),'primary');
  }
  function submit(answer){
    const row=notes[record.step];
    if(!row.key||entry!==row.key||(row.scene&&row.scene!==anchor.scene))return;
    const body={action:row.key,ticket:record.ticket};
    if(answer!==undefined)body.answer=answer;
    read(body);
  }
  async function read(body){
    if(!current()||busy)return;
    busy=true;note(body?'正在记下线索…':'正在翻开探险笔记…');
    try{
      const next=await root.BoxAPI.request('/api/water-mirror'+(body?'/action':''),{
        method:body?'POST':'GET',body,signal:controller.signal,adoptProfile:false
      });
      if(!current())return;
      const ok=Number.isInteger(next?.step)&&next.step>=0&&next.step<=5&&same(next)&&
        /^[0-9a-f]{32}$/.test(next.ticket)&&typeof next.clue==='string'&&
        (next.step>=3?next.clue.length===6&&new Set(next.clue).size===6:next.clue==='');
      if(!ok||(body&&(next.ticket!==record.ticket||typeof next.correct!=='boolean'||
        next.step!==record.step+Number(next.correct)||(!next.correct&&next.step!==4))))throw Error('笔记没有对上，请重新读取。');
      const old=record;record=next;spelling='';showClue=false;
      turn(next.step);
      if(body&&!next.correct)note('石头没有回应。顺序不对，再试一次吧。',true);
      else if(body&&next.step<5)note('已记下“'+notes[old.step].title+'”，下次可从任务书继续。');
    }catch(e){
      if(!current())return;
      note(e.message||'线索暂时没取到。',true);
      actions.replaceChildren();page.replaceChildren();trail.replaceChildren();
      page.append(el('h2','重新核对笔记'),el('p','已记下的线索不会丢。重新读取后，再继续这一章。','words'));
      btn(actions,'重新读取',()=>read(),'primary');
    }finally{busy=false;}
  }
  $('leave').onclick=()=>leave();
  root.addEventListener('pagehide',close,{once:true});root.addEventListener('keydown',key);
  root.BoxWaterMirror={close};
  if(!current()){note('请从盒子世界里的任务书进入。',true);return;}
  for(const name of ['box:profile','box:scenechanged','box:logout'])host.addEventListener(name,changed);
  read();
})(window);
