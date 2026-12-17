// capSkill, footballCap and cookerCap were separate activities. Load this
// local lesson only from a live peer. No card view, meter or NPC grants items.
(function(root){
  'use strict';
  let active=null;
  function node(tag,cls,text){
    const el=document.createElement(tag);el.className=cls;
    if(text!==undefined)el.textContent=text;
    return el;
  }
  function button(cls,label,fn){
    const el=node('button',cls,label);el.type='button';
    el.addEventListener('click',()=>{if(!el.disabled&&document.body.contains(el))fn();});
    return el;
  }
  function close(focus=false){
    const prev=active;if(!prev)return;
    active=null;prev.layer.remove();
    if(focus&&document.body.contains(prev.hit))prev.hit.focus({preventScroll:true});
  }
  function valid(view){
    if(view!==active)return false;
    if(!view.current()||!document.body.contains(view.layer)){close();return false;}
    return true;
  }
  function question(view,q){
    const {choices,material}=q;
    if(view.target!==q.target||view.hatId!==q.hatId||!Array.isArray(choices)||choices.length!==3||
      !q.round||!material?.id||!material.name)throw Error('练习题暂时无法读取');
    view.q=q;view.title.textContent=q.title;view.descriptor.textContent=q.hatName;
    view.prompt.textContent=q.prompt;
    if(view.festive)view.panel.dataset.toy=material.id;
    const image=root.BoxInventory?.materialPicture?.(material.id,material.name);
    view.material.replaceChildren();
    if(image)view.material.append(image);
    view.material.append(node('span','hat-prize-text',q.claimed?material.name+' · 今天已领':'答对得 '+material.name+' ×1'));
    view.status.textContent=q.claimed?(view.festive?'今天已收下这件玩具，仍可拜年。':'今天已经领过这种材料，可以继续练习。'):'请选择一个答案。';
    view.choices.replaceChildren(...choices.map((choice,index)=>button('hat-answer',choice,()=>submit(view,index))));
    view.choices.querySelector('button').focus({preventScroll:true});
  }
  async function submit(view,choice){
    if(!valid(view)||view.busy||view.won)return;
    const old=view.q,read=choice===undefined;
    const body={action:read?'show':'answer',target:view.target,hatId:view.hatId};
    if(!read){body.round=old.round;body.choice=choice;}
    view.busy=true;
    if(read)view.panel.dataset.won='false';
    view.status.textContent=read?(view.festive?'正在拜年…':'正在请教…'):'正在核对答案…';
    view.status.dataset.kind='wait';
    const options=view.choices.querySelectorAll('button');
    for(const btn of options)btn.disabled=true;
    try{
      const data=await root.BoxAPI.request('/api/hat-skills/action',{method:'POST',body,adoptProfile:false});
      // Closing the lesson cannot undo a committed award. Adopt the receipt
      // for this account only; BoxAPI rejects older profile revisions.
      if(!read&&data.correct===true){
        if(!data.receiptId||data.material?.id!==old.material.id||!data.profile||
            data.profile.account!==view.account||view.account!==root.BoxAPI.getProfile()?.account)
          throw Error('请重新核对今日材料');
        root.BoxAPI.adopt(data.profile);
      }
      if(!valid(view))return;
      if(read){question(view,data);return;}
      if(data.correct===false){
        view.status.textContent=data.feedback;view.status.dataset.kind='hint';
        for(const btn of options)btn.disabled=false;
        options[choice].dataset.mark='miss';options[choice].focus({preventScroll:true});return;
      }
      if(data.correct!==true)throw Error('请重新核对今日材料');
      view.won=true;
      options[choice].dataset.mark='hit';view.status.dataset.kind='ok';
      view.panel.dataset.won='true';view.status.textContent=data.feedback;
      view.material.querySelector('.hat-prize-text').textContent=data.replayed?
        old.material.name+' · 今天已领':old.material.name+' ×1 已放入背包';
      let next;
      if(view.hatId==='10359'&&data.more===true){
        next=button('hat-lesson-next','再拜个年',()=>{view.won=false;submit(view);});
        view.choices.append(next);
      }
      const done=button('hat-lesson-done',view.festive?'收下祝福':'学会了',()=>close(true));
      view.choices.append(done);
      (next||done).focus({preventScroll:true});
    }catch(err){
      if(!valid(view))return;
      view.status.textContent=err.message||'暂时无法请教，请重试。';view.status.dataset.kind='hint';
      view.choices.replaceChildren(button('hat-lesson-retry',view.festive?'重新拜年':'重新请教',()=>submit(view)));
    }finally{view.busy=false;}
  }
  function open({target,name,hatId,skill,skin,hit,current}){
    if(!current())return;
    close();
    const layer=node('div','hat-lesson-shade'),panel=node('section','hat-lesson');
    const festive=skill==='拜年';
    panel.dataset.skill=skill;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');
    panel.setAttribute('aria-label','向'+name+skill);
    const exit=button('hat-lesson-close','',()=>close(true));exit.setAttribute('aria-label',festive?'结束拜年':'结束盒帽练习');
    const title=node('h2','hat-lesson-title',skill),stage=node('div','hat-lesson-stage');
    const teacher=node('div','hat-teacher'),descriptor=node('b','hat-descriptor');
    teacher.setAttribute('aria-hidden','true');
    stage.append(teacher,node('span','hat-teacher-name',name),descriptor,node('span','hat-lesson-prop'));
    const prompt=node('p','hat-lesson-prompt'),choices=node('div','hat-choices');
    const material=node('div','hat-material'),status=node('p','hat-status');
    for(const line of [material,status])line.setAttribute('aria-live','polite');
    panel.append(title,exit,stage,prompt,choices,status,material,node('p','hat-lesson-note',
      festive?'拜年小游戏 · 每种玩具每天一件 · 北京时间零点换题':'本地练习 · 每种材料每天一次 · 北京时间零点换题'));
    layer.append(panel);document.body.append(layer);
    root.BoxSocial?.portrait?.({skin:skin||'lightblue',outfit:{hat:hatId}},teacher);
    const view=active={account:root.BoxAPI.getProfile()?.account,target,hatId,festive,layer,panel,title,descriptor,prompt,choices,material,status,hit,current};
    layer.addEventListener('pointerdown',event=>event.stopPropagation());
    layer.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(event.key==='Escape'){event.preventDefault();close(true);}
      if(event.key==='Tab'){
        event.preventDefault();
        const buttons=[...panel.querySelectorAll('button')].filter(el=>!el.disabled);
        const ix=buttons.indexOf(document.activeElement);
        buttons[(ix+(event.shiftKey?-1:1)+buttons.length)%buttons.length]?.focus({preventScroll:true});
      }
    });
    exit.focus({preventScroll:true});submit(view);
  }
  root.BoxHatSkills=Object.freeze({open,close});
})(window);
