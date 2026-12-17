/* Historical stone colour UI; account changes are settled only by the server. */
(function(root){
  'use strict';
  let layer=null,profile=null,catalog=null,chosen=null,busy=false,phase='idle',returnFocus=null,revision=0;
  const gemOrder=['9','8','10','6','7','5','4','11','3','12','1','2'];
  const gemChoices={9:'cherry',8:'amber',10:'amethyst',6:'spinel',7:'ruby',5:'emerald',4:'catseye',11:'diamond',3:'moon',1:'glass'};
  const get=id=>document.getElementById(id);
  function node(tag,className,text){const el=document.createElement(tag);el.className=className||'';if(text!==undefined)el.textContent=text;return el;}
  function owned(){return root.BoxAPI?.getProfile?.()||profile;}
  function quantity(id){const native={1:'12039',2:'12038',3:'12028',4:'12030',5:'12031',6:'12033',7:'12032',8:'12036',9:'12037',10:'12034',11:'12029',12:'12027'}[id];return (profile?.inventory?.gems||[]).filter(row=>[id,native].includes(String(row[0]))).length;}
  function colorKey(value){
    if(typeof value!=='string')return '';
    const name=value.trim().toLowerCase(),names={lightblue:'#add8e6',pink:'#ffc0cb',yellow:'#ffff00',white:'#ffffff',black:'#000000',red:'#ff0000',green:'#008000',blue:'#0000ff'};
    const color=names[name]||name;
    if(/^#[\da-f]{3}$/.test(color))return '#'+color.slice(1).split('').map(c=>c+c).join('');
    return color.replace(/\s+/g,'');
  }
  function sameColor(a,b){return colorKey(a)===colorKey(b);}
  function eligibility(selection){
    if(sameColor(selection.color,profile.skin))return '已经是这个颜色。';
    if(profile.coins<(selection.mode==='custom'?2000:100))return '盒币不足，颜色未修改。';
    if(selection.mode==='custom'&&!quantity('12'))return '自定义颜色需要1颗炫彩石。';
    return '';
  }
  function avatar(id,color,hat){
    // The fitted front hat must use the front body, not the last direction walked.
    const current=get('bpAvatar')||get('move');if(!current)return node('div','appearance-avatar');
    const copy=current.cloneNode(true);copy.id=id;
    copy.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
    copy.querySelectorAll('.name,.bubble,.emojiBox,.native-avatar-wear-layer,.native-head-defs,.native-hat-lining').forEach(el=>el.remove());
    copy.querySelectorAll('[data-head-clip]').forEach(el=>{el.removeAttribute('clip-path');el.removeAttribute('data-head-clip');});
    copy.classList.remove('moving','walkani','spring');copy.classList.add('appearance-avatar');
    copy.style.cssText='';copy.dataset.dir='3';
    root.BoxInventory?.applyHat(copy,hat||'default',0);
    copy.querySelectorAll('.spriteFace,.spriteMouth,.native-avatar-skin').forEach(el=>el.style.fill=color);
    return copy;
  }
  function sync(){
    if(!layer)return;
    const active=chosen?.color||profile.skin;
    const preview=get('appearancePreview');preview.replaceChildren(avatar('appearanceAvatar',active,'default'));
    get('appearancePortrait').replaceChildren(avatar('appearancePortraitAvatar',profile.skin,profile.outfit?.hat));
    get('appearanceSample').style.backgroundColor=active;
    get('appearanceName').textContent=chosen?.name||'当前颜色';
    get('appearanceCoins').textContent='盒币：'+profile.coins;
    layer.querySelectorAll('.appearance-mineral').forEach(button=>{
      const id=button.dataset.gem;button.querySelector('span').textContent=String(quantity(id));
      button.disabled=busy||!catalog||id==='2';button.setAttribute('aria-pressed',String(chosen?.gem===id));
    });
    get('appearanceCustom').disabled=busy||!catalog;
    get('appearanceApply').disabled=busy||!chosen||sameColor(active,profile.skin)||profile.coins<(chosen.mode==='custom'?2000:100)||(chosen.mode==='custom'&&!quantity('12'));
    get('appearanceRestore').disabled=busy;get('appearanceClose').disabled=busy;
    get('appearanceStatus').textContent=busy?(phase==='confirm'?'请确认变色费用…':'正在保存颜色…'):chosen?.mode==='custom'?'自定义：2000盒币 + 1颗炫彩石':'普通变色：100盒币';
  }
  function selectGem(id){
    if(busy||!catalog)return;
    if(id==='12'){
      const input=get('appearanceCustom');input.focus();input.click();return;
    }
    const entry=catalog.skinColors.find(row=>row.id===gemChoices[id]);if(!entry)return;
    chosen={...entry,gem:id,mode:'standard'};sync();
  }
  async function apply(){
    if(busy||!chosen)return;
    const selection={...chosen},price=selection.mode==='custom'?2000:100,token=revision;
    profile=owned();const blocked=eligibility(selection);
    if(blocked){chosen=null;sync();get('appearanceStatus').textContent=blocked;return;}
    busy=true;phase='confirm';sync();
    try{
      const answer=await root.swal?.({title:'确认变色',text:'更换为'+selection.name+'需要'+price+'盒币'+(selection.mode==='custom'?'和1颗炫彩石':'')+'。',buttons:['恢复','变色']});
      if(!layer||token!==revision)return;
      chosen=null;if(!answer)return;
      profile=owned();const changed=eligibility(selection);
      if(changed){get('appearanceStatus').textContent=changed;return;}
      phase='saving';sync();
      const result=await root.BoxAPI.request('/api/appearance/color',{method:'POST',body:{mode:selection.mode,color:selection.color}});
      if(layer&&token===revision){profile=result.profile||owned();sync();get('appearanceStatus').textContent=result.appearance?.changed?'换肤成功！':'已经是这个颜色。';}
    }catch(error){if(layer&&token===revision){chosen=null;sync();get('appearanceStatus').textContent=error.message||'变色未完成，请重试。';}}
    finally{if(token===revision){busy=false;phase='idle';if(layer){const message=get('appearanceStatus').textContent;sync();get('appearanceStatus').textContent=message==='请确认变色费用…'?'普通变色：100盒币':message;}}}
  }
  function close(force=false){if(busy&&!force)return false;if(!layer)return true;revision++;layer.remove();layer=null;chosen=null;catalog=null;busy=false;phase='idle';returnFocus?.focus?.();returnFocus=null;return true;}
  function isolateKey(event){
    event.stopPropagation();
    if(event.key==='Escape'){event.preventDefault();close();return;}
    if(event.key!=='Tab')return;
    const controls=Array.from(layer.querySelectorAll('button:not(:disabled),input:not(:disabled)'));
    if(!controls.length){event.preventDefault();layer.focus();return;}
    const index=controls.indexOf(document.activeElement);
    if(index===-1||(event.shiftKey&&index===0)||(!event.shiftKey&&index===controls.length-1)){
      event.preventDefault();controls[event.shiftKey?controls.length-1:0].focus();
    }
  }
  async function open(){
    profile=owned();if(!profile)return;
    if(layer){layer.focus();return;}
    const token=++revision;catalog=null;chosen=null;busy=false;phase='idle';
    returnFocus=document.activeElement;
    layer=node('section','appearance-layer');layer.id='appearanceLayer';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label','变色屋');layer.tabIndex=-1;
    layer.addEventListener('click',event=>event.stopPropagation());
    layer.addEventListener('pointerdown',event=>event.stopPropagation());layer.addEventListener('keydown',isolateKey);
    const art=node('img','appearance-shell');art.src='UI/appearance/stone-color-v3.png';art.alt='';layer.append(art);
    const closeButton=node('button','appearance-close','×');closeButton.id='appearanceClose';closeButton.type='button';closeButton.setAttribute('aria-label','关闭变色屋');closeButton.onclick=()=>close();layer.append(closeButton);
    const grid=node('div','appearance-minerals');
    for(const id of gemOrder){
      const button=node('button','appearance-mineral');button.type='button';button.dataset.gem=id;button.setAttribute('aria-label','矿石'+id);
      const icon=node('img');icon.src='canvas/dig_mine/assets/item/'+id+'.png';icon.alt='';button.append(icon,node('span','appearance-quantity'));button.onclick=()=>selectGem(id);grid.append(button);
    }
    layer.append(grid);
    const preview=node('div','appearance-preview');preview.id='appearancePreview';layer.append(preview);
    const sample=node('div','appearance-sample');sample.id='appearanceSample';layer.append(sample);
    const portrait=node('div','appearance-portrait');portrait.id='appearancePortrait';layer.append(portrait);
    const name=node('span','appearance-name');name.id='appearanceName';layer.append(name);
    const custom=node('input','appearance-custom');custom.id='appearanceCustom';custom.type='color';custom.value='#FFBF0C';custom.setAttribute('aria-label','自定义肤色');custom.title='自定义颜色需要2000盒币和1颗炫彩石';custom.oninput=()=>{if(busy||!catalog)return;chosen={name:'自定义颜色',color:custom.value,mode:'custom',gem:'12'};sync();};layer.append(custom);
    const applyButton=node('button','appearance-apply','变色');applyButton.id='appearanceApply';applyButton.type='button';applyButton.onclick=apply;layer.append(applyButton);
    const restore=node('button','appearance-restore','恢复');restore.id='appearanceRestore';restore.type='button';restore.onclick=()=>{chosen=null;sync();};layer.append(restore);
    const coins=node('span','appearance-coins');coins.id='appearanceCoins';layer.append(coins);
    const status=node('p','appearance-status');status.id='appearanceStatus';status.setAttribute('role','status');layer.append(status);
    get('mapContainer').append(layer);layer.focus();sync();
    try{const response=await root.BoxAPI.request('/api/catalog');if(layer&&token===revision){catalog=response;sync();grid.querySelectorAll('button').forEach(button=>{const id=button.dataset.gem,entry=catalog.skinColors?.find(row=>row.id===gemChoices[id]);button.setAttribute('aria-label',entry?entry.name:id==='12'?'炫彩石，自定义颜色':'花生石');});}}
    catch(error){if(layer&&token===revision){get('appearanceStatus').textContent='无法读取变色屋，请稍后重试。';grid.querySelectorAll('button').forEach(button=>button.disabled=true);}}
  }
  root.BoxAppearance={open,close};
  root.addEventListener('box:profile',()=>{profile=owned();if(layer&&profile)sync();});
  root.addEventListener('box:scenechanged',()=>close(true));
})(window);
