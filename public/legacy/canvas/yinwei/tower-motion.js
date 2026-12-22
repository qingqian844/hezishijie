/* Source-led poses, not original fightString/physics or server skill claims.
 * This display-only renderer receives accepted HP changes. It has no authority
 * transport, storage, rewards, damage formula or automatic-turn scheduling. */
(function(root){
  'use strict';
  const moves=Object.freeze({punch:'不胜拳拳',wheel:'无敌风火轮',kick:'闪电弹弹腿',spin:'急速旋转',leaf:'树叶飞镖',charge:'撞',skyKick:'凌空跳踢',guard:'格挡反击'});
  function create({stage,actors,paintDefeat}){
    const timers=new Set(),seen=new Set(),effects=new Set();let epoch=0,active=false,disposed=false;
    const reduced=()=>!!root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const make=(tag,cls)=>{const n=document.createElement(tag);n.className=cls;return n;};
    const pose=side=>actors[side].querySelector('.tw-pose')||actors[side];
    function later(fn,ms){const token=epoch,id=root.setTimeout(()=>{timers.delete(id);if(!disposed&&token===epoch)fn();},ms);timers.add(id);return id;}
    function effect(cls,side,life=500){const n=make('div',cls);n.setAttribute('aria-hidden','true');actors[side].append(n);effects.add(n);later(()=>{n.remove();effects.delete(n);},life);return n;}
    function transform(side,x=0,y=0,angle=0,sx=1,sy=1,ms=0){const n=pose(side);n.style.transition=ms?'transform '+ms+'ms ease-out, opacity '+ms+'ms linear':'';n.style.transform='translate('+x+'px,'+y+'px) rotate('+angle+'deg) scale('+sx+','+sy+')';}
    function clear(){epoch++;for(const id of timers)root.clearTimeout(id);timers.clear();for(const n of effects)n.remove();effects.clear();active=false;stage.classList.remove('tw-motion-active','tw-shaking');stage.removeAttribute('data-motion-phase');
      for(const side of ['me','enemy']){const a=actors[side],p=pose(side);a.classList.remove('tw-acting','tw-struck','tw-defeated','tw-winner','tw-entering');a.removeAttribute('data-visual-move');p.style.transform='';p.style.transition='';p.style.opacity='';paintDefeat?.(side,false);}}
    function project(snapshot){if(disposed)return;clear();const loser=snapshot.status==='won'&&snapshot.enemyHp===0?'enemy':snapshot.status==='lost'&&snapshot.playerHp===0?'me':null;if(loser){actors[loser].classList.add('tw-defeated');paintDefeat?.(loser,true);}}
    function caption(side,kind,skill){
      if(skill){
        const n=effect('tw-skill-caption tw-festival '+side,side,1100);
        if(skill.key==='summer-case'){
          n.className='tw-skill-caption tw-summer-case '+side;
          n.textContent='夏日惊喜 +'+skill.damage;n.title='夏日惊喜 · 首击额外伤害';
        }else{n.textContent=skill.name;n.title='新春法宝 · '+skill.name;}
        if(!reduced())effect('tw-festival-flare',side,680);return;
      }
      const n=effect('tw-skill-caption '+side,side,1100);n.textContent=moves[kind]||kind;n.title=kind==='skyKick'?'发条芭蕾熊的技能 · 本地动作':'原片动作造型；服务器回执未提供技能名称';n.setAttribute('aria-label','动作造型：'+n.textContent);}
    function echo(side,dir,offset,y,angle){if(reduced())return;const original=pose(side).querySelector('canvas')||pose(side).querySelector('img');if(!original)return;
      const n=effect('tw-actor-echo',side,360),copy=make(original.tagName==='CANVAS'?'canvas':'img','');if(original.tagName==='CANVAS'){copy.width=original.width;copy.height=original.height;copy.getContext('2d')?.drawImage(original,0,0);}else{copy.src=original.src;copy.alt='';}n.append(copy);n.style.transform='translate('+(offset-dir*45)+'px,'+y+'px) rotate('+angle+'deg)';}
    function distance(side){const width=stage.clientWidth||1024,me=Number.isFinite(actors.me.offsetLeft)?actors.me.offsetLeft:141,en=Number.isFinite(actors.enemy.offsetLeft)?actors.enemy.offsetLeft:width-311;return (side==='me'?en-me:me-en)-(side==='me'?58:-58);}
    function pop(side,value,positive=false,critical=false){if(!value)return;const n=effect('tw-damage'+(critical?' tw-critical':'')+(positive?' tw-heal':''),side,850);n.textContent=(critical?'暴击 ':'')+(positive?'+':'−')+value;n.setAttribute('aria-label',(positive?'体力增加':'体力减少')+value);}
    function netHp(plan){const delta=plan.playerHeal-plan.playerDamage,n=effect('tw-damage tw-net-hp'+(delta>0?' tw-heal':''),'me',850);n.textContent=delta===0?'本回合体力未变':'本回合体力净变化 '+(delta>0?'+':'−')+Math.abs(delta);n.setAttribute('aria-label',n.textContent);}
    function hit(side,value,guard,critical){actors[side].classList.add('tw-struck');effect('tw-blue-spark',side,360);effect('tw-impact-ring',side,460);if(guard){const n=effect('tw-guard-word',side,500);n.textContent='挡';}pop(side,value,false,critical);if(!reduced())transform(side,side==='me'?-20:20,10,side==='me'?-7:7,1.04,.87,70);stage.classList.add('tw-shaking');later(()=>stage.classList.remove('tw-shaking'),170);later(()=>{actors[side].classList.remove('tw-struck');transform(side,0,0,0,1,1,130);},170);}
    function action(side,kind,delta,onImpact,onEnd,{guard=false,critical=false,skill=null}={}){
      const dir=side==='me'?1:-1,target=side==='me'?'enemy':'me',travel=distance(side),short=reduced(),duration=short?260:1160;
      stage.setAttribute('data-motion-phase',side);actors[side].classList.add('tw-acting');actors[side].setAttribute('data-visual-move',kind);caption(side,kind,skill);
      if(short){later(()=>{hit(target,delta,guard,critical);onImpact?.();},100);later(()=>{actors[side].classList.remove('tw-acting');onEnd();},duration);return;}
      transform(side,-24*dir,6,-7*dir,1.03,.9,220);effect(kind==='spin'?'tw-spin-dust':'tw-step-dust',side,500);
      later(()=>{
        if(kind==='guard'){
          transform(side,travel*.18,-12,5*dir,1.04,.9,190);effect('tw-impact-ring',side,400);
        }else if(kind==='leaf'){
          transform(side,0,20,-5*dir,1.07,.76,180);const leaf=effect('tw-leaf-projectile',side,550);leaf.style.transition='transform 330ms linear';later(()=>{leaf.style.transform='translateX('+travel+'px) rotate('+(560*dir)+'deg)';},20);
        }else if(kind==='spin'){
          transform(side,travel*.46,-95,180*dir,1,.8,130);echo(side,dir,travel*.46,-95,160*dir);later(()=>{transform(side,travel,-12,720*dir,1.12,.8,200);echo(side,dir,travel*.75,-50,520*dir);},130);
        }else if(kind==='skyKick'){
          transform(side,travel*.33,-155,-48*dir,.96,1.06,165);
          echo(side,dir,travel*.23,-94,-33*dir);
          later(()=>{
            transform(side,travel,-12,28*dir,1.1,.94,170);
            pose(side).append(effect('tw-kick-streak',side,410));
            echo(side,dir,travel*.68,-78,13*dir);
          },166);
        }else if(kind==='charge'){
          transform(side,travel*.5,-3,8*dir,1.28,.69,130);echo(side,dir,travel*.45,0,8*dir);later(()=>{transform(side,travel,7,13*dir,1.25,.78,190);echo(side,dir,travel*.78,0,13*dir);},130);
        }else{
          const height=kind==='wheel'?-145:kind==='kick'?-112:-138;
          transform(side,travel*.43,height,(kind==='wheel'?140:-13)*dir,1,.95,140);echo(side,dir,travel*.4,height,-17*dir);
          if(kind==='punch')pose(side).append(effect('tw-punch-glove',side,480));if(kind==='kick')pose(side).append(effect('tw-kick-streak',side,480));
          later(()=>{transform(side,travel,-18,(kind==='wheel'?680:kind==='kick'?22:12)*dir,1.04,.85,190);echo(side,dir,travel*.75,-45,(kind==='wheel'?500:10)*dir);},140);
        }
      },240);
      later(()=>{hit(target,delta,guard,critical);onImpact?.();if(kind==='spin'||kind==='charge')effect('tw-spin-dust',target,430);},580);
      later(()=>{transform(side,kind==='leaf'?0:kind==='guard'?travel*.1:travel*.68,-48,-9*dir,1,1,160);},760);
      later(()=>{transform(side,0,0,0,1,1,280);effect('tw-step-dust',side,420);},880);
      later(()=>{pose(side).style.transform='';pose(side).style.transition='';actors[side].classList.remove('tw-acting');onEnd();},duration);
    }
    function finish(snapshot,onEnd){const loser=snapshot.status==='won'&&snapshot.enemyHp===0?'enemy':snapshot.status==='lost'&&snapshot.playerHp===0?'me':null;
      if(!loser){active=false;stage.classList.remove('tw-motion-active');stage.removeAttribute('data-motion-phase');onEnd();return;}
      const winner=loser==='me'?'enemy':'me';stage.setAttribute('data-motion-phase','ko');pose(loser).style.transform='';pose(loser).style.transition='';actors[loser].classList.add('tw-defeated');paintDefeat?.(loser,true);actors[winner].classList.add('tw-winner');
      if(!reduced()&&snapshot.receipt?.prize==='awarded'){
        for(const [key,cls]of [['worldCoins','coins'],['bandsAdded','band'],['ordersAdded','order']]){
          if(snapshot.receipt[key]>0)effect('tw-drop '+cls,'enemy',1230);
        }
      }
      if(!reduced()){later(()=>transform(winner,0,-38,0,1,1.03,190),140);later(()=>transform(winner,0,0,0,1.05,.93,200),350);later(()=>transform(winner,0,0,0,1,1,130),570);}
      later(()=>{active=false;stage.classList.remove('tw-motion-active');stage.removeAttribute('data-motion-phase');onEnd();},1300);
    }
    function playTurn(plan,{onImpact,onDone}={}){
      if(disposed||seen.has(plan.key))return false;seen.add(plan.key);clear();active=true;stage.classList.add('tw-motion-active');
      const done=()=>finish(plan.snapshot,()=>onDone?.());
      const skill=plan.snapshot?.skill?.turn===plan.snapshot?.turn?plan.snapshot?.skill:null;
      const net=plan.move==='focus'||skill?.heal>0;
      const reply=()=>{
        if(plan.counter)action('enemy',plan.enemyMove,net?0:plan.playerDamage,()=>{
          if(net)netHp(plan);onImpact?.('me');
        },done,{guard:plan.move==='defend'||plan.reply?.blocked||!!skill?.blocked,critical:plan.reply?.critical});
        else{if(net){netHp(plan);onImpact?.('me');}done();}
      };
      if(plan.move==='focus'){
        // The accepted snapshot exposes net HP only; do not invent separate heal and counter-hit amounts.
        stage.setAttribute('data-motion-phase','me');caption('me','凝神');effect('tw-focus-aura','me',reduced()?220:700);later(reply,reduced()?220:760);
      }else action('me',plan.playerMove,plan.enemyDamage,()=>onImpact?.('enemy'),reply,{guard:plan.attack?.blocked,critical:plan.attack?.critical,skill});
      return true;
    }
    function enter(){if(disposed)return;clear();if(reduced())return;stage.setAttribute('data-motion-phase','entry');for(const side of ['me','enemy']){actors[side].classList.add('tw-entering');pose(side).style.opacity='0';transform(side,side==='me'?-50:50,-75,side==='me'?-12:12,.78,.8);later(()=>{pose(side).style.opacity='1';transform(side,0,12,0,1.06,.85,220);effect('tw-step-dust',side,460);},side==='me'?120:250);later(()=>{transform(side,0,0,0,1,1,170);actors[side].classList.remove('tw-entering');},side==='me'?370:500);}later(()=>stage.removeAttribute('data-motion-phase'),700);}
    return {playTurn,enter,project,cancel:clear,destroy(){clear();disposed=true;seen.clear();},get active(){return active;},get timerCount(){return timers.size;}};
  }
  root.BoxTowerMotion=Object.freeze({create,moves});
})(window);
