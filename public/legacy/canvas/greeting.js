// 感恩月的四种称呼。只在本机邮局选择收件好友，卡面不记录现实身份。
(function(root){
  'use strict';
  const faces={
    family:['父母','家里的灯','晚归的那一天，谁为你留了灯？'],
    teacher:['老师','窗前的书','想想老师帮你弄懂的第一道难题。'],
    classmate:['同学','同桌的笔','课桌上有没有发生过一件暖心的小事？'],
    friend:['朋友','一起放风筝','谁陪你走过了那段不敢一个人走的路？']
  };
  const keys=Object.keys(faces);
  function illustration(k,node){
    const photo=node('div','greeting-art');
    photo.dataset.face=k;photo.setAttribute('aria-label',faces[k][1]);photo.setAttribute('role','img');
    photo.append(node('strong','greeting-salute','给'+faces[k][0]));
    return photo;
  }
  function preview(key,text,node){
    const piece=node('div','greeting-page');
    piece.append(illustration(key,node),node('div','greeting-words',text));
    return piece;
  }
  function decorate(body,letter,node){
    const text=body.querySelector('.postal-letter-text');
    text.className+=' greeting-words';
    const page=node('div','greeting-page');
    page.append(illustration(letter.greeting,node),text);
    body.append(page);
    for(const selector of ['.postal-reply','.postal-read-retry']){
      const button=body.querySelector(selector);
      if(button)body.append(button);
    }
  }
  function compose(body,kit){
    const {node,action,card,render,busy,current,friends,here,normalizeText,validText,message}=kit;
    const done=card.delivered,order=card.order;
    function refill(){
      card.preview=false;message('');render();
    }
    if(done||card.preview&&order){
      const target=done?.recipient||friends.find(f=>f.account===order.recipient);
      const check=node('div','greeting-address');
      check.append(node('b','',(done?'已寄给':'仅寄给')+'游戏好友　'+target.name+'（'+target.account+'）'));
      body.append(check,preview((done||order).greeting,(done||order).text,node));
      const tools=node('div','greeting-tools');
      if(done){
        tools.append(node('small','','这张感恩卡保存在「已寄出」。'),
          action('再写一张','greeting-another',()=>{delete card.delivered;refill();}),
          action('去已寄出查看','greeting-sent',kit.posted));
      }else{
        tools.append(node('small','',card.retry?'请先核对原单。改写后再次寄出会另算一张。':'只在游戏内投递，不会寄出实物。'),
          action('返回修改','greeting-edit',refill,busy),
          action(card.retry?'核对原单':'确认寄出','greeting-confirm',kit.sendGreeting,busy||!kit.atMail()));
      }
      body.append(tools);return;
    }
    card.name||='friend';
    const form=node('div','greeting-compose'),theme=node('div','greeting-themes');
    theme.setAttribute('aria-label','选择卡面称呼');theme.setAttribute('role','group');
    for(const key of keys){
      const button=action('给'+faces[key][0],'greeting-theme',()=>{
        if(card.name===key)return;
        card.name=key;refill();
        document.getElementById('postalLayer')?.querySelector('.greeting-theme[aria-pressed="true"]')?.focus();
      },busy);
      button.setAttribute('aria-pressed',String(card.name===key));theme.append(button);
    }
    const addr=node('label','greeting-recipient','收件好友');
    const select=node('select','greeting-select');select.setAttribute('aria-label','收件好友');select.disabled=busy;
    const placeholder=node('option','',friends.length?'请选择游戏好友':'还没有可以收信的好友');
    placeholder.value='';select.append(placeholder);
    for(const friend of friends){
      const option=node('option','',friend.name+'（'+friend.account+'）');
      option.value=friend.account;select.append(option);
    }
    select.value=card.recipient||'';addr.append(select);
    const edit=node('textarea','greeting-text');
    edit.placeholder=faces[card.name][2];edit.value=card.text||'';edit.disabled=busy;
    edit.setAttribute('aria-label','感恩祝福');edit.setAttribute('aria-describedby','greetingHint');
    const line=node('div','greeting-hint');
    const count=node('span','greeting-count');line.id='greetingHint';
    line.append(node('span','','请勿填写住址、电话等个人信息。'),count);
    const sheet=node('div','greeting-editor');
    sheet.append(theme,addr,edit,line);form.append(illustration(card.name,node),sheet);
    const tools=node('div','greeting-tools'),next=action('预览感恩卡','greeting-preview',()=>{
      if(!allowed())return;
      const text=normalizeText(card.text);
      if(!order||order.recipient!==card.recipient||order.greeting!==card.name||order.text!==text){
        card.order={...kit.stamp(),greeting:card.name,recipient:card.recipient,text};
        card.retry=false;
      }
      card.preview=true;message('');render();
    });
    function allowed(){
      const text=normalizeText(card.text);
      return current()&&here&&validText(text)&&Array.from(text).length<=120&&friends.some(v=>v.account===card.recipient);
    }
    function update(){
      const n=Array.from(normalizeText(card.text)).length;
      count.textContent=n+' / 120 字';count.dataset.overflow=String(n>120);
      next.disabled=busy||!allowed();
    }
    const change=()=>{
      if(!current())return;
      card.recipient=select.value;card.text=edit.value;update();
    };
    select.addEventListener('change',change);edit.addEventListener('input',change);
    const footer=here?'称呼只用在卡面，投递给右上选定的游戏好友。':'可以先写祝福，抵达邮局后再寄出。';
    tools.append(node('small','',footer),action('刷新好友','greeting-reload',kit.friendsAgain,busy),
      here?next:action('带感恩卡去邮局','postal-go',kit.goToMail,busy));
    body.append(form,tools);update();
  }
  root.BoxGreeting=Object.freeze({compose,decorate});
})(window);
