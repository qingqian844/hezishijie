/* 公民背包的左页：角色档案、成长入口和称号夹。E1 24:03、55:09–55:15。 */
(function(root){
  'use strict';
  const profile=()=>root.BoxAPI.getProfile();
  const groups=['任务类','活动类','社区类','战斗类','昆塔堂','身份类'];
  const shortcuts=[['mushroom1','我的小家'],['farm','我的农场'],['garage','我的车库'],['spiritRoom','我的精灵小屋']];
  const fields={};
  let bag,view,popup,pencil,controls;
  function el(tag,cls,text){
    const n=document.createElement(tag);n.className=cls;
    if(text!==undefined)n.textContent=String(text);
    return n;
  }
  function button(cls,label,run){
    const n=el('button',cls);
    n.type='button';n.title=label;n.setAttribute('aria-label',label);
    n.addEventListener('click',event=>{
      event.stopPropagation();
      if(!n.disabled&&n.isConnected&&live(view))run(view);
    });
    return n;
  }
  function belongs(session,p){
    return !!session&&!!p&&session.account===p.account&&session.server===p.server;
  }
  const live=session=>!!session&&session===view&&belongs(session,profile());
  // Ignore position/chat updates. A change of grant invalidates even a pending read.
  const signature=p=>JSON.stringify([p.oath,p.athlete,p.team,p.citizen?.xp,p.yardExperience,p.spirit,p.spiritInstance,root.BoxCompanions?.follower?.(p)?.evolution]);
  function picture(slot,src,label,paint,charmId){
    slot.replaceChildren();slot.title=label;
    if(!src)return;
    const img=el('img','book-buddy');
    img.src=src;img.alt='';img.draggable=false;
    if(paint)img.dataset.paint=paint;
    slot.append((root.BoxGarageEntry||root.BoxGarageGrowth)?.dressCar?.(img,charmId)||img);
  }
  function paint(session){
    const p=profile(),book=session.book,age=book?.age,v=book?.vehicle,c=book?.citizen;
    const waiting=session.failed?'未读取':'…';
    const text=(key,value)=>{fields[key].textContent=String(value);};
    text('title',p.oath?.equipped===true?p.oath.title:p.athlete?.equipped===true?'奥运健将':'无');
    fields.title.title=fields.title.textContent;
    text('team',book?book.team?.name||'无':waiting);
    text('age',age?age.level+' (还差'+(age.remainingHours||'不足1')+'小时升级)':waiting);
    text('level',c?'Lv'+c.level:'');
    text('xp',c?c.needed===null?'满级':c.xp+' / '+c.needed:waiting);
    fields.track.title=c?'公民经验 '+fields.xp.textContent+' · 荣誉 '+c.honor:'公民经验';
    fields.track.setAttribute('aria-label',fields.track.title);
    fields.fill.style.width=(c?c.needed===null?100:Math.min(100,100*c.xp/Math.max(1,c.needed)):0)+'%';
    const levels=[book?.homeLevel,book?.farmLevel,book?.garageLevel];
    levels.forEach((level,i)=>text(shortcuts[i][0],Number.isInteger(level)?'Lv'+level:''));
    const companion=p.spirit===p.personalSpirit&&root.BoxCompanions?.isPersonalSpirit?.(p.spirit)?{name:'个性精灵'}:
      (['seedBaby','dropBaby','numbMonkey','thunderMice'].includes(p.spirit)||root.BoxCompanions?.isFighter?.(p.spirit))&&
      (root.BoxCompanions?.follower?.(p)||p.inventory?.spirits?.find(row=>row.id===p.spirit));
    picture(fields.spirit,companion?root.BoxCompanions?.formArt?.(companion)||'map/spirit/'+p.spirit+'.png':'',companion?.name||'精灵背包');
    const car=/^\/legacy\/UI\/garage\/(?:native-reference\/apple-car-v1\.png|(?:icecream\/41000\d{3}|classic\/(?:410000(?:0[34568]|1[0258]|2[237])|local-cake))-v1\.svg)$/.test(v?.image);
    picture(fields.racer,car?v.image:'',car?v.name:'我的赛车',v?.paintId,v?.charmId);
  }
  function fold(focus=false){
    if(!popup)return;
    popup.remove();popup=null;pencil.setAttribute('aria-expanded','false');
    if(focus)pencil.focus({preventScroll:true});
  }
  function renderPicker(session,focusKey){
    if(!popup||!live(session))return;
    const key=focusKey||document.activeElement?.dataset?.pickKey;
    const focus=new Map();
    function option(cls,id,label,fn){
      const n=button(cls,label,fn);n.dataset.pickKey=id;focus.set(id,n);return n;
    }
    const exit=option('book-picker-close','close','关闭称号修改',()=>fold(true));
    exit.textContent='×';
    const status=el('div','book-picker-status',session.failed?'称号读取失败':session.writing?'正在保存…':session.notice||'');
    status.setAttribute('role','status');status.hidden=!status.textContent;
    popup.replaceChildren(el('h3','book-picker-heading','称号修改'),exit);
    if(session.failed){
      const retry=option('book-picker-retry','retry','重新读取背包',()=>read(session));
      retry.textContent='重新读取';popup.append(status,retry);
    }else if(!session.book){
      popup.append(el('div','book-picker-status','正在查看称号…'));
    }else{
      groups.forEach((name,i)=>{
        const grant=i===2?session.book.oath:i===1?session.book.athlete:null,expanded=session.group===i;
        const label=name+'('+Number(!!grant)+')';
        const toggle=option('book-picker-group','cat'+i,label,()=>{
          session.group=expanded?-1:i;session.notice='';renderPicker(session,'cat'+i);
        });
        toggle.textContent=label;toggle.setAttribute('aria-expanded',String(expanded));popup.append(toggle);
        if(!expanded)return;
        if(!grant){popup.append(el('div','book-picker-empty','暂无此类称号'));return;}
        const pick=option('book-picker-item','title',(grant.equipped?'卸下':'佩戴')+grant.title,()=>choose(session,grant));
        pick.textContent=grant.title;pick.title=grant.title;
        pick.setAttribute('aria-pressed',String(grant.equipped));
        pick.setAttribute('aria-disabled',String(!!session.writing));
        popup.append(pick);
      });
      popup.append(status);
    }
    if(key)(focus.get(key)||exit).focus({preventScroll:true});
  }
  function togglePicker(session){
    if(popup){fold(true);return;}
    session.group=-1;
    popup=el('section','book-picker');popup.id='backpackTitles';
    popup.setAttribute('role','dialog');popup.setAttribute('aria-label','称号修改');
    pencil.setAttribute('aria-expanded','true');bag.append(popup);renderPicker(session,'cat0');
  }
  async function read(session){
    const seq=++session.read;
    session.failed=false;renderPicker(session);
    if(!session.book)root.BoxInventory?.stockChanged?.();
    try{
      const {book}=await root.BoxAPI.request('/api/backpack',{adoptProfile:false});
      if(!live(session)||seq!==session.read)return;
      if(!belongs(session,book)||!book.citizen||!book.age)throw Error('背包资料已变更');
      session.book=book;
    }catch{
      if(!live(session)||seq!==session.read)return;
      session.failed=true;session.book=null;
    }
    paint(session);renderPicker(session);
    root.BoxInventory?.stockChanged?.();
  }
  async function choose(session,grant){
    const sports=session.book?.athlete===grant;
    if(session.writing||(!sports&&session.book?.oath!==grant))return;
    session.writing=true;session.notice='';renderPicker(session,'title');
    const {groupId}=grant,equipped=!grant.equipped;
    try{
      const {profile:p}=await root.BoxAPI.request('/api/backpack/title',{
        method:'PATCH',body:sports?{id:'athlete',equipped}:{groupId,equipped},adoptProfile:false
      });
      if(!belongs(session,profile()))return;
      if(!belongs(session,p)||(sports?p.athlete?.equipped!==equipped:
          p.oath?.groupId!==groupId||p.oath.equipped!==equipped))
        throw Error('称号确认失败');
      if(p.revision>=profile().revision)root.BoxAPI.adopt(p);
    }catch{
      if(live(session))session.notice='未能修改，请重试';
    }finally{
      session.writing=false;
      if(live(session)){
        const {oath,athlete}=profile(),book=session.book;
        if(book?.oath&&oath?.groupId===book.oath.groupId)
          book.oath={groupId:oath.groupId,title:oath.title,equipped:oath.equipped===true};
        if(book?.athlete)book.athlete={...book.athlete,equipped:athlete?.equipped===true};
        paint(session);renderPicker(session);
        if(session.notice||session.dirty){session.dirty=false;read(session);}
      }
    }
  }
  // A stock row is a shortcut, not a second authority for spending it. Leave
  // the transaction and the final stock check to the destination scene.
  function openStock(page,id,stock){
    const session=view;
    if(!live(session)||stock!==session.book?.stock||!stock)return;
    if(page!=='warehouse'&&!stock[page]?.some(item=>item.id===id))return;
    const scene=['home','warehouse'].includes(page)?'mushroom1':
      ['equipment','paint'].includes(page)?'garage':'farm';
    root.BoxGame.closePanels();
    if(page==='eggs'){root.BoxCompanions.openIncubator();return;}
    if(page==='medicine'){root.BoxCompanions.openMedicines(id);return;}
    const same=()=>belongs(session,profile())&&root.BoxGame.scene===scene&&
      root.BoxSocial.ownerForScene(scene)===session.account&&!view;
    const onReady=async()=>{
      if(!same())return;
      if(scene==='mushroom1'){root.BoxHome.showWarehouse(page==='home'?'materials':'warehouse',true);return;}
      if(scene==='garage'){
        if(id==='toolboxes')root.BoxGarageGrowth.openEquipment();
        else root.BoxGarageGrowth.openCars();
        return;
      }
      const farm=root.BoxFarm;
      const own=()=>same()&&farm.active&&!farm.visible&&(!farm.ownerAccount||farm.ownerAccount===session.account);
      if(!own()||!(await farm.refresh({feedback:true}))||!own())return;
      if(id==='magicCrystals')farm.showStudy();
      else if(id==='butterflies')farm.showButterflies();
      else farm.showDrawer(page,null,id);
    };
    if(same())return onReady();
    return root.BoxSocial.goHome({scene,onReady});
  }
  function close(){fold();view=null;}
  function open(){
    const p=profile();if(!p?.account||!bag)return;
    close();
    view={account:p.account,server:p.server,signature:signature(p),read:0,group:-1};
    paint(view);read(view);
  }
  function showAthlete(){
    if(!live(view)||!profile().athlete)return;
    if(!popup)togglePicker(view);
    view.group=1;renderPicker(view,'cat1');
  }
  function profileChanged(p){
    if(!view)return;
    if(!live(view)||!belongs(view,p)){close();bag.style.display='none';return;}
    const key=signature(p);if(view.signature===key)return;
    view.signature=key;
    if(view.book?.athlete&&!p.athlete)view.book.athlete=null;
    if(view.book?.oath&&view.book.oath.groupId!==p.oath?.groupId)view.book.oath=null;
    paint(view);
    if(view.writing){view.dirty=true;renderPicker(view);return;}
    read(view);
  }
  function racer(session){
    const garage=()=>root.BoxSocial.ownerForScene('garage');
    root.BoxGame.closePanels();
    if(garage()===session.account){(root.BoxGarageEntry||root.BoxGarageGrowth).openCars();return;}
    // A visit can persist through the garden and house. Never show the host's
    // collection from our own bag or apply a delayed visit after a switch.
    root.BoxSocial.goHome({scene:'garage',onReady(){
      if(belongs(session,profile())&&root.BoxGame.scene==='garage'&&garage()===session.account)
        root.BoxGarageGrowth.openCars();
    }});
  }
  function init(){
    if(bag)return;
    bag=document.querySelector('#backpackPic');if(!bag)return;
    fields.title=bag.querySelector('.iTitle');fields.team=bag.querySelector('.iTeam');fields.age=bag.querySelector('.iAge');
    // init runs before the game API is installed. Resolve the action on click.
    fields.age.title='累计在线与成长剂加成每满10小时升级，点击查看盒龄与身份证';
    fields.age.setAttribute('role','button');fields.age.tabIndex=0;
    const openAge=()=>{if(live(view))root.BoxGame?.openGrowth?.('book');};
    fields.age.addEventListener('click',openAge);
    fields.age.addEventListener('keydown',e=>{
      if(['Enter',' '].includes(e.key)&&!e.repeat){e.preventDefault();e.stopPropagation();openAge();}
    });
    controls=el('div','book-left');
    const jump=action=>()=>{root.BoxGame.closePanels();action();};
    const medals=button('book-medals','勋章与公民资料',jump(()=>root.BoxMissions.openCitizen()));
    const travel=button('book-transport','交通工具',jump(()=>root.BoxCompanions.openGarage()));
    fields.spirit=button('book-spirit','精灵背包',jump(()=>root.BoxCompanions.openSpirits()));
    fields.racer=button('book-racer','我的赛车',racer);
    pencil=button('book-pencil','称号修改',togglePicker);
    pencil.setAttribute('aria-expanded','false');pencil.setAttribute('aria-controls','backpackTitles');
    fields.level=el('strong','book-citizen');fields.track=el('div','book-track');
    fields.track.setAttribute('role','img');fields.fill=el('i','book-fill');fields.xp=el('span','book-xp');
    fields.track.append(fields.fill,fields.xp);
    controls.append(medals,travel,fields.spirit,fields.racer,pencil,fields.level,fields.track);
    shortcuts.forEach(([scene,label])=>{
      const n=button('book-visit book-'+scene,label,jump(()=>root.BoxSocial.goHome({scene})));
      if(scene!=='spiritRoom'){fields[scene]=el('span','book-grade');n.append(fields[scene]);}
      controls.append(n);
    });
    bag.append(controls);
    bag.addEventListener('pointerdown',e=>{
      if(popup&&!e.target.closest('.book-picker,.book-pencil'))fold();
    });
    bag.addEventListener('keydown',e=>{
      if(!popup)return;
      if(e.key==='Escape'){e.stopPropagation();e.preventDefault();fold(true);}
      if(['ArrowDown','ArrowUp'].includes(e.key)&&e.target.closest('.book-picker')){
        const list=[...popup.querySelectorAll('button')];
        const next=(list.indexOf(e.target)+(e.key==='ArrowUp'?-1:1)+list.length)%list.length;
        list[next].focus({preventScroll:true});e.stopPropagation();e.preventDefault();
      }
    });
    root.addEventListener('box:logout',close);root.addEventListener('pagehide',close);
  }
  root.BoxBackpack=Object.freeze({init,open,close,profileChanged,showAthlete,openStock,
    get stock(){return live(view)?view.book?.stock:null;},
    get stockFailed(){return live(view)&&!!view.failed;},
    retry(){if(live(view)&&view.failed)read(view);}
  });
})(window);
