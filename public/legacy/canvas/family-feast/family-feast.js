(function(root){
  'use strict';
  const tasks=['wrap','sweet','serve','hang','again'];
  const titles=['包饺子','做汤圆','准备年夜饭','挂灯笼','团圆开饭啦'];
  const savory=['猪肉','韭菜','白菜'],sugars=['黑芝麻','红豆','花生'];
  const dishes=['饺子','汤圆','鲫鱼','八宝饭'],lamps=['福字灯','鲤鱼灯','春字灯','玉兔灯'];
  const int=Number.isSafeInteger,eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const tray=a=>Array.isArray(a)&&a.length<=3&&new Set(a).size===a.length&&a.every(n=>int(n)&&n>=0&&n<3);
  const four=a=>Array.isArray(a)&&a.length===4&&a.every(n=>int(n)&&n>=0&&n<4);
  const plates=a=>four(a)&&new Set(a).size===4&&a[0]===2&&a[2]===3;
  const pairs=a=>four(a)&&a[0]!==a[1]&&a[1]===a[2]&&a[0]===a[3];
  const cabbages=p=>p.inventory.items.filter(row=>row[0]==='白菜'&&row[1]==='71000037'&&row[2]===3).length;
  const sameRound=(a,b)=>['wraps','sweets','places','lights','stamps','completed'].every(k=>eq(a[k],b[k]));
  let last;
  function verify({profile,family:f,receipt:r,replayed},body,same){
    if(!same(f)||f.scene!=='newYearPlaza'||!int(f.step)||f.step<0||f.step>4||f.task!==tasks[f.step]||
      !int(f.rev)||!int(f.completed)||f.completed<0||f.step===4&&!f.completed||
      typeof f.ticket!=='string'||!/^[a-f0-9]{32}$/.test(f.ticket)||!tray(f.wraps)||!tray(f.sweets)||
      (f.step===0?f.wraps.length>=3||f.sweets.length:f.wraps.length!==3)||
      (f.step===1?f.sweets.length>=3:f.step>1&&f.sweets.length!==3)||
      (f.step<3?!eq(f.places,[]):!plates(f.places))||(f.step<4?!eq(f.lights,[]):!pairs(f.lights))||
      f.rev!==f.completed*9+(f.step===4?-1:f.wraps.length+f.sweets.length+Number(f.step===3))||
      !Array.isArray(f.stamps)||f.stamps.length!==4||
      f.stamps.some((on,i)=>typeof on!=='boolean'||on&&i&&!f.stamps[i-1]||!on&&(f.completed||i<f.step)))return false;
    if(!body)return !r&&replayed===undefined;
    const prev=last?.family;
    if(!prev||prev.ticket!==body.ticket||!r||r.ticket!==body.ticket||!eq(r.selection,body.selection)||
      typeof replayed!=='boolean'||r.server!==profile.server||r.rev!==prev.rev+1||r.rev>f.rev||
      !int(r.revision)||r.revision>profile.revision||r.from!==prev.step||prev.task!==body.action)return false;
    const next={...prev,stamps:prev.stamps.slice()},a=body.selection;
    let to=prev.step;
    if(to<2){
      const key=to?'sweets':'wraps';
      next[key]=[...prev[key],a[0]];
      if(next[key].length===3)to++;
    }else if(to===2){next.places=a;to++;}
    else if(to===3){next.lights=a;next.completed++;to++;}
    else{next.wraps=[];next.sweets=[];next.places=[];next.lights=[];to=0;}
    const changed=to>prev.step&&prev.step!==1&&!prev.stamps[prev.step];
    if(to>prev.step)next.stamps[prev.step]=true;
    if(r.to!==to||r.changed!==changed)return false;
    if(replayed&&r.rev<f.rev)return true;
    return r.rev===f.rev&&to===f.step&&sameRound(next,f)&&
      (!changed||r.revision>last.profile.revision&&
        (r.revision!==profile.revision||cabbages(profile)>cabbages(last.profile)));
  }

  // Follow a finger around the bowl or across the seam. The same buttons
  // remain ordinary focusable controls for taps and the keyboard.
  function stroke(buttons){
    let pointer;
    const hit=b=>{if(!b.disabled)b.click();};
    for(const b of buttons){
      b.onpointerdown=e=>{
        if(pointer!==undefined||e.button!==0||!e.isPrimary||b.disabled)return;
        b.setPointerCapture(e.pointerId);pointer=e.pointerId;hit(b);
      };
      b.onpointermove=e=>{
        if(pointer!==e.pointerId)return;
        const target=buttons.find(item=>{
          const r=item.getBoundingClientRect();
          return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
        });
        if(target)hit(target);
      };
      b.onlostpointercapture=b.onpointercancel=b.onpointerup=e=>{
        if(pointer===e.pointerId)pointer=undefined;
      };
    }
  }

  function knead(ui,board,side,finish){
    const {el,button,note,source:{family:f}}=ui;
    const sweet=f.step===1,done=sweet?f.sweets:f.wraps,labels=sweet?sugars:savory;
    const order=[],names=sweet?['上','右','下','左']:['左边','左褶','中间','右褶','右边'];
    let filling=-1,flat=sweet;
    board.className+=' worktop '+(sweet?'sugar':'savory');
    board.append(el('div',null,'dust'));
    const work=el('div',null,'dough'),food=el('i'),tray=el('div',null,'tray');
    work.append(food);board.append(work,tray);
    for(let i=0;i<3;i++){
      const space=el('div',null,'space'),n=done[i];
      if(n!==undefined){
        space.append(el('i',null,sweet?'round':'jiaozi'),el('span',labels[n]));
      }else space.append(el('span',i===done.length?'这一个':'待做'));
      tray.append(space);
    }
    const pin=!sweet&&button(work,'擀面皮',()=>{flat=true;update();bowls.find(b=>!b.disabled)?.focus();},'pin');
    side.append(el('h3',sweet?'选一颗甜馅':'选一碗馅'),el('small','每种口味做一个'));
    const bowls=labels.map((name,i)=>{
      const b=button(side,name+'馅',()=>{
        if(i!==filling){filling=i;order.length=0;}
        update();dots[sweet?0:2].focus();
      },'filling');
      b.prepend(el('i',null,'bowl filling-'+(i+(sweet?3:0))));
      if(done.includes(i))b.append(el('small','做好了'));
      b.setAttribute('aria-label',name+'馅');return b;
    });
    const dots=names.map((name,n)=>{
      const b=button(work,'',()=>{
        if(!ready(n))return;
        order.push(n);update();
        const next=dots.find((_,i)=>ready(i));
        if(next)next.focus();else submit.focus();
      },'dot dot-'+n);
      b.setAttribute('aria-label',(sweet?'搓到':'捏')+name);
      return b;
    });
    stroke(dots);
    const submit=finish(sweet?'放进甜碗':'饺子装盘',()=>[filling,...order]);
    function ready(n){
      if(order.length>=5||filling<0)return false;
      if(sweet){
        if(!order.length)return true;
        if(order.length===1)return Math.abs(order[0]-n)%2===1;
        const dir=(order[1]+4-order[0])%4;
        return n===(order.at(-1)+dir)%4;
      }
      if(!order.length)return n===2;
      return !order.includes(n)&&order.some(j=>Math.abs(j-n)===1);
    }
    function update(){
      const count=order.length,complete=count===5;
      if(pin)pin.hidden=flat;
      work.className='dough '+(!flat?'ball':filling<0?'flat':complete?'finished':'filled')+' creases-'+count;
      food.className=complete?(sweet?'round':'jiaozi'):filling<0?'':'mound filling-'+(filling+(sweet?3:0));
      bowls.forEach((b,n)=>{
        b.disabled=!flat||done.includes(n);
        b.setAttribute('aria-pressed',String(n===filling));
      });
      dots.forEach((b,n)=>{
        const can=ready(n);
        b.hidden=filling<0||complete;
        // Keep the captured pointer while a stroke is in progress.
        b.setAttribute('aria-disabled',String(!can));
        b.tabIndex=can?0:-1;
        b.className='dot dot-'+n+(can?' next':order.includes(n)?' sealed':'');
        b.textContent=can?(!sweet?'捏':count===4?'合':count+1):order.includes(n)?'✓':'';
      });
      submit.disabled=!complete;
      note(complete?(sweet?'汤圆搓好啦！放进甜碗吧。':'五道褶都捏紧了，装盘吧！'):
        !flat?'点擀面杖，把面团擀成饺子皮。':filling<0?'从右边挑一种还没包过的馅。':
        sweet?(count===4?'回到起点，把这一圈搓圆。':'沿着亮点搓一圈，顺时针或逆时针都可以。可以滑动，也可以点。'):
        count?'从已捏好的地方向两边捏紧，点金色亮点。':'先捏紧中间，再往两边捏。');
    }
    update();
  }
  function decorate(ui,board,side,finish){
    const {el,button,note,source:{family:f}}=ui;
    const serve=f.step===2,done=f.step===4;
    const labels=serve?dishes:lamps;
    const slots=serve?['上席','右席','下席','左席']:['左外侧','左内侧','右内侧','右外侧'];
    const scene=el('div',null,'table'),beam=el('div',null,'beam');
    scene.append(el('span','团圆','luck'));
    board.append(scene,beam);board.className+=' dining '+(serve?'serving':done?'dinner':'hanging');
    function paint(b,n,isPlate,pos){
      const name=isPlate?'plate':'lamp';
      b.className='target '+name+' pos-'+pos+(n!==-1?' full':'');
      b.replaceChildren();
      if(n===-1){
        const hint=isPlate?['鲫鱼','右席','八宝饭','左席'][pos]:['一','二','三','四'][pos];
        b.append(el('span',hint,'label'));
      }else b.append(el('i',null,name+'-art art-'+n));
    }
    const show=(values,isPlate)=>values.forEach((n,i)=>{
      const seat=el('div');paint(seat,n,isPlate,i);(isPlate?scene:beam).append(seat);
    });
    show(f.places,true);show(f.lights,false);
    if(done){
      side.append(el('h3','新春大团圆'),el('div','福','blessing'));
      for(const tray of [f.wraps.map(i=>savory[i]),f.sweets.map(i=>sugars[i])])
        side.append(el('p',tray.join(' · ')));
      side.append(el('b','四盏灯笼已点亮'));
      return;
    }
    const values=[-1,-1,-1,-1];
    let chosen=-1;
    const take=i=>{chosen=chosen===i?-1:i;update();};
    const put=i=>{
      if(chosen<0){
        if(values[i]===-1){note(serve?'先点右边的菜，再点要放的位置。':'先选灯，再点挂钩。');return;}
        chosen=values[i];values[i]=-1;
      }else{
        if(serve&&((chosen===2)!==(i===0)||(chosen===3)!==(i===2))){
          note('鱼放上席，八宝饭放下席。饺子和汤圆分放在两侧。');return;
        }
        if(serve){
          const old=values.indexOf(chosen);
          if(old!==-1)values[old]=values[i];
        }
        values[i]=chosen;chosen=-1;
      }
      update();
    };
    const spots=slots.map((name,i)=>{
      const b=button(serve?scene:beam,'',()=>put(i));
      b.setAttribute('aria-label',name);return b;
    });
    side.append(el('h3',serve?'四道团圆菜':'挑两对花灯'));
    const tile=labels.map((name,n)=>{
      const b=button(side,name,()=>take(n),'piece');
      b.setAttribute('aria-label',name);
      b.prepend(el('i',null,(serve?'plate':'lamp')+'-art art-'+n));
      let drag=null;
      const press=b.onclick;
      b.onpointerdown=e=>{
        if(drag||e.button!==0||!e.isPrimary||!b.isConnected)return;
        b.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,id:e.pointerId};
      };
      b.onpointermove=e=>{
        if(drag?.id!==e.pointerId)return;
        const x=e.clientX-drag.x,y=e.clientY-drag.y;
        if(Math.hypot(x,y)>6)drag.moved=true;
        if(drag.moved){
          b.style.transform='translate('+x+'px,'+y+'px)';
          b.setAttribute('data-held','yes');
        }
      };
      function clear(){drag=null;b.style.transform='';b.removeAttribute('data-held');}
      b.onpointercancel=b.onlostpointercapture=clear;
      b.onpointerup=e=>{
        if(drag?.id!==e.pointerId)return;
        const moved=drag.moved;clear();
        if(!moved)return press();
        const i=spots.findIndex(t=>{
          const r=t.getBoundingClientRect();
          return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
        });
        if(i!==-1){chosen=n;spots[i].click();}
      };
      b.onclick=e=>{if(!e?.detail)press();};
      return b;
    });
    const submit=finish(serve?'开席':'点亮花灯',()=>values.slice());
    function update(){
      tile.forEach((b,i)=>{
        b.setAttribute('aria-pressed',String(chosen===i));
        b.setAttribute('data-count',String(values.filter(v=>v===i).length));
      });
      spots.forEach((b,i)=>{
        paint(b,values[i],serve,i);
        b.setAttribute('aria-description',labels[values[i]]||'空位');
      });
      submit.disabled=serve?!plates(values):!pairs(values);
      note(!submit.disabled?(serve?'年夜饭摆好啦，开席吧！':'两对花灯左右对称，点亮它们吧！'):
        serve?'点菜再点座位，也能直接拖放。鱼放上席，八宝饭放下席。':
        values.every(n=>n!==-1)?'外侧两盏一样，内侧两盏一样，内外换个花色。点原位可以取下。':
        '挂两对不同的花灯。左右外侧一对，左右内侧一对。');
    }
    update();
  }

  function draw(ui){
    const {$,source,body,button,go,el,list,nav,note,send,redisplay,check}=ui;
    const {family:f,receipt:r}=source;
    last=source;
    $('counts').textContent='白菜 '+f.stamps.filter((on,i)=>on&&i!==1).length+' / 3';
    $('title').textContent='合家欢乐';
    const head=el('div',null,'line');
    for(let i=0;i<4;i++)head.append(el('span',(i<f.step?'✓ ':i+1+' ')+titles[i],i===f.step?'current':i<f.step?'past':'later'));
    const board=el('section',null,'board'),side=el('aside',null,'side step-'+f.step);
    list.replaceChildren(head,board,side);
    button(nav,'回广场',()=>go(),'quiet');
    button(nav,'新年特辑',()=>go('festival','spring',true),'quiet');
    button(nav,'去年货铺',()=>go('food','spring',true),'quiet');
    function finish(label,selection){
      button(nav,f.step<2?'重新包':'重新摆',redisplay,'quiet');
      return button(nav,label,()=>send({action:f.task,ticket:f.ticket,selection:selection()}),'accept',true);
    }
    if(f.step<=1)knead(ui,board,side,finish);
    else decorate(ui,board,side,finish);
    if(f.step===4){
      button(nav,'再摆一桌',()=>check('从包饺子重新开始吗？',{action:'again',ticket:f.ticket,selection:[]},
        '会替换这桌菜和花灯。点亮的灯笼与领到的白菜仍保留。'),'quiet');
      button(nav,'小小财神',()=>go('craft','spring',true),'accept');
      note('团圆开饭啦！三份白菜都记在年货铺了，可以去打造小小财神。');
    }
    if(body&&r.changed&&r.rev===f.rev)note('白菜 ×1 已入包。'+$('hint').textContent);
  }
  root.BoxCounter({path:'/api/family-feast',verify,draw,changes:({receipt})=>receipt.changed});
})(window);
