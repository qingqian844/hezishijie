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
  // 每段独立排版，优先保持组合表情完整，避开句末标点开头或左引号收尾。
  function paperLines(ctx,text,width){
    const seg=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'grapheme'}):null;
    const rows=[];
    for(const source of text.split('\n')){
      const units=seg?Array.from(seg.segment(source),part=>part.segment):Array.from(source);
      if(!units.length)rows.push('');
      for(let start=0;start<units.length;){
        let end=start+1;
        while(end<units.length&&ctx.measureText(units.slice(start,end+1).join('')).width<=width)end++;
        if(end<units.length){
          let at=end;
          while(at>start&&('。，、！？；：)]）】》」』”’…'.includes(units[at])||
              '([（【《「『“‘'.includes(units[at-1])))at--;
          if(at>start)end=at;
        }
        rows.push(units.slice(start,end).join(''));
        start=end;
      }
    }
    return rows;
  }
  function fitPaper(ctx,text){
    for(const size of [53,50,47,44,41,38,35]){
      ctx.font=size+'px "Kaiti SC",KaiTi,"Microsoft YaHei",sans-serif';
      const step=Math.round(size*1.47),width=748,rows=paperLines(ctx,text,width);
      if(step*rows.length<=740&&rows.every(line=>ctx.measureText(line).width<=width))
        return {size,step,rows};
    }
    return null;
  }
  // 印制用 3:2 横卡只接收称呼和祝福。好友、站台和投递资料不参与绘制或命名。
  function paintPaper(canvas,picture,key,text){
    canvas.width=1800;canvas.height=1200;
    const pen=canvas.getContext('2d');
    const block=(x,y,w,h,c)=>{pen.fillStyle=c;pen.fillRect(x,y,w,h);};
    const label=(s,x,y,font,c,align='left')=>{
      pen.fillStyle=c;pen.textAlign=align;pen.font=font+' "PingFang SC","Microsoft YaHei",sans-serif';pen.fillText(s,x,y);
    };
    const line=(x1,y1,x2,y2,c,w)=>{
      pen.beginPath();pen.moveTo(x1,y1);pen.lineTo(x2,y2);pen.lineWidth=w;pen.strokeStyle=c;pen.stroke();
    };
    block(0,0,1800,1200,'#fff1cd');
    pen.save();pen.translate(900,600);pen.rotate(-.65);
    for(let i=-1200;i<1220;i+=158){
      block(i,-1200,52,2400,'#d45538');block(i+79,-1200,52,2400,'#277f82');
    }
    pen.restore();
    block(24,24,1752,1152,'#fff9e8');
    pen.strokeStyle='#b87646';pen.lineWidth=3;pen.strokeRect(48,48,1704,1104);
    pen.save();pen.translate(467,546);pen.rotate(-.035);
    block(-365,-360,760,750,'#e3c18f');block(-380,-375,760,750,'#fffef7');
    pen.strokeStyle='#9b633a';pen.lineWidth=4;pen.strokeRect(-380,-375,760,750);
    const film=picture.length===3;
    if(film){
      const [planet,spinach,bubble]=picture;
      block(-360,-355,720,554,'#392625');
      for(let i=0;i<18;i++)for(const y of [-340,165])block(-350+40*i,y,20,18,'#ffefc0');
      pen.drawImage(planet,-360,-305,720,454);
      for(const x of [-102,126]){
        pen.beginPath();pen.ellipse(x,98,94,20,0,0,2*Math.PI);
        pen.fillStyle='#512d2970';pen.fill();
      }
      pen.drawImage(spinach,-225,-160,231,265);
      pen.drawImage(bubble,10,-134,242,236);
    }else pen.drawImage(picture[0],keys.indexOf(key)*260,0,260,200,-360,-355,720,554);
    label(film?'花生星球探险记':faces[key][1],0,310,'bold 56px','#8c432e','center');pen.restore();
    label('盒子世界　·　感恩月',467,1044,'bold 42px','#236966','center');
    pen.save();pen.setLineDash([10,15]);line(898,117,898,1083,'#ccad84',4);pen.restore();
    label('给'+faces[key][0],957,205,'bold 74px','#904626');
    pen.save();pen.translate(1576,181);pen.rotate(-.18);
    for(const r of [99,85]){
      pen.beginPath();pen.arc(0,0,r,0,Math.PI*2);pen.lineWidth=5;pen.strokeStyle='#b1432c';pen.stroke();
    }
    label('感恩',0,-4,'bold 46px','#b1432c','center');
    line(-65,10,65,10,'#b1432c',4);label('十一月',0,52,'bold 32px','#b1432c','center');pen.restore();
    const layout=fitPaper(pen,text);
    if(!layout)return false;
    const {step,rows}=layout;
    pen.fillStyle='#513525';pen.textAlign='left';pen.textBaseline='alphabetic';
    for(let i=0;i<Math.floor(740/step);i++){
      const y=295+(i+1)*step;
      line(954,y,1704,y,'#dbc199',2);
      if(i<rows.length)pen.fillText(rows[i],954,y-12);
    }
    return true;
  }
  function paperDesk(body,kit,key,text){
    const {node,action,current,card,message,render}=kit;
    const film=!card.seasonal;
    const desk=node('div','greeting-desk'),canvas=node('canvas','greeting-proof');
    const controls=node('div','greeting-bind'),hint=node('p','greeting-note','正在排版…');
    const summary=node('div','greeting-copy',text);
    const active=()=>current()&&card.printing&&body.isConnected;
    const announce=(msg,bad=false)=>{
      hint.textContent=msg;hint.setAttribute('role',bad?'alert':'status');
    };
    let ready=false,saving=false;
    const save=action('保存明信片','greeting-save',()=>{
      if(!active()||!ready||saving)return;
      saving=true;save.disabled=true;announce('正在制作 PNG 图片…');
      const fail=()=>{
        if(!active())return;
        saving=false;save.disabled=false;announce('生成图片失败，请重新保存。',true);
      };
      try{
        canvas.toBlob(blob=>{
          if(!active())return;
          if(!blob||blob.type!=='image/png'||!blob.size)return fail();
          try{
            const url=URL.createObjectURL(blob);
            try{
              const link=node('a');
              link.href=url;link.download='感恩月-给'+faces[key][0]+'.png';link.click();
              announce('已交给浏览器保存，可以打印后亲手送出。');
              saving=false;save.disabled=false;
            }finally{root.setTimeout(()=>URL.revokeObjectURL(url),10000);}
          }catch{fail();}
        },'image/png');
      }catch{fail();}
    },true);
    const back=action('回去写卡','greeting-resume',()=>{
      card.printing=false;message('');render();
    });
    const retry=action('重新排版','greeting-layout',()=>render());retry.hidden=true;
    const bar=node('div','greeting-press'),head=node('div','greeting-caption');
    head.append(node('b','','生活送祝福 · 给'+faces[key][0]),action(film?'换称呼插画':'换花生星球','greeting-swap',()=>{
      card.seasonal=film;render();
    }));
    bar.append(back,retry,save);
    controls.append(head,summary,
      node('small','',film?'花生星球 · 本机改绘，仅保存图片':'感恩插画 · 仅保存图片，不发送给好友'),hint,bar);
    canvas.setAttribute('aria-label','明信片预览，给'+faces[key][0]+'，'+(film?'花生星球探险记':faces[key][1]));
    desk.append(canvas,controls);body.append(desk);
    const load=path=>new Promise((resolve,reject)=>{
      const image=node('img');
      image.onload=()=>resolve(image);image.onerror=reject;image.src=path;
    });
    const failed=()=>{
      if(!active())return;
      retry.hidden=false;save.hidden=true;announce('卡面还没有准备好，请重试。',true);
    };
    const sources=film?['/map/peanutplanet.jpg','canvas/summer/spinach.svg','map/npc/restored/park-snack.svg']:
      ['canvas/greeting-days.svg?v=video-641'];
    Promise.all(sources.map(load)).then(picture=>{
      if(!active())return;
      try{
        if(!paintPaper(canvas,picture,key,text)){
          save.hidden=true;
          announce('卡上放不下所有段落，请减少换行再试。',true);return;
        }
        ready=true;save.disabled=false;announce('横版明信片　1800 × 1200 像素');
      }catch{failed();}
    },failed);
  }
  function compose(body,kit){
    const {node,action,card,render,busy,current,friends,here,normalizeText,validText,message}=kit;
    if(card.printing)return paperDesk(body,kit,card.name,normalizeText(card.text));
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
    const print=action('生活送祝福','greeting-local',()=>{
      if(!current()||busy)return;
      const text=normalizeText(card.text);
      if(!validText(text)||Array.from(text).length>120){
        edit.focus();message('先写下 1 至 120 字的祝福，再制作明信片。',true);render();return;
      }
      card.printing=true;message('');render();
    });
    function allowed(){
      const text=normalizeText(card.text);
      return current()&&here&&validText(text)&&Array.from(text).length<=120&&friends.some(v=>v.account===card.recipient);
    }
    function update(){
      const n=Array.from(normalizeText(card.text)).length;
      count.textContent=n+' / 120 字';count.dataset.overflow=String(n>120);
      next.disabled=busy||!allowed();print.disabled=busy;
    }
    const change=()=>{
      if(!current())return;
      card.recipient=select.value;card.text=edit.value;update();
    };
    select.addEventListener('change',change);edit.addEventListener('input',change);
    const footer='生活送祝福可保存图片，无需选择好友。';
    tools.append(node('small','',footer),print,action('刷新好友','greeting-reload',kit.friendsAgain,busy),
      here?next:action('带感恩卡去邮局','postal-go',kit.goToMail,busy));
    body.append(form,tools);update();
  }
  root.BoxGreeting=Object.freeze({compose,decorate});
})(window);
