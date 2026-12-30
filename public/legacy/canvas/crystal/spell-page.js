// Private partner card. A month is an art choice, never a date of birth.
(function(scope){
  'use strict';
  scope.BoxSpellPage=function(root,account){
    const api=root.BoxPersonalCall;
    const ticket=api.tickets(root,'setSpiritCall',account);
    function open(ctx,reset,back,picture){
      const {source,body,list,nav,note,button,el,go,lookup,send,refresh,$}=ctx;
      const {profile:p,ball:b,spiritCall:s}=source;
      if(!s||!b.selected)return null;
      if(!api.valid(source))return {
        entry:column=>button(column,'重读伙伴',refresh,'privateBook'),resume:()=>false
      };
      const nick=s.version?s.nick.slice():[0,0],phrase=s.version?s.phrase.slice():[0,0];
      function leave(){
        nick.splice(0,2,...(s.nick||[0,0]));phrase.splice(0,2,...(s.phrase||[0,0]));
        back();
      }
      function slate(title,editing=false){
        reset(title);
        $('rules').textContent='本机词组重温 · 不填真实姓名、生日或密码。昵称和咒语仅本人可见。';
        const stand=el('div',null,'stand named'),glass=el('div',null,'orb');
        const label=el('strong',null,'callName');
        glass.append(picture(b.selected));stand.append(glass,label);
        const sheet=el('div',null,'book wordsBook'+(editing?' wordsEdit':''));
        list.append(stand,sheet);
        return {label,sheet};
      }
      const age='角色盒龄 '+s.level+' 岁',ring=b.ring?'已有魔戒':'缺少魔戒';
      function pending(r){
        const {sheet,label}=slate('个性精灵 · 核对设置');
        label.textContent='等待核对';
        sheet.append(el('h2','有一张设置回单待核对'),el('p','原来在第 '+r.station+' 站提交，当前在第 '+p.server+' 站。'));
        note('只查询原单，不会再次更改昵称或咒语。');
        button(nav,'核对设置原单',()=>lookup(r),'accept');
        button(nav,'离开',()=>go(),'quiet');
      }
      function show(confirming=false,message=''){
        const {sheet,label}=slate(confirming?'个性精灵 · 确认设置':'个性精灵 · 我的约定');
        label.textContent=api.title(nick);
        const status=el('div',null,'callStatus');
        status.append(el('strong',age,s.level>=16?'ok':'later'),el('strong',ring,b.ring?'ok':'later'));
        sheet.append(status,el('h2',confirming?'请核对昵称和召唤短句':'在下方对话栏输入'),
          el('p',api.call(phrase),'invocation'),
          el('p',confirming?'确认后，只对这只个性精灵生效。':'“精灵”后面加冒号，再写你选的短句。','wordsHelp'));
        if(confirming){
          button(nav,'确定保存',()=>send({action:'setSpiritCall',account,station:p.server,scene:p.scene,companion:b.selected,
            expectedRevision:p.revision,nick:nick.slice(),phrase:phrase.slice()}),'accept');
          button(nav,'再选词',edit,'quiet');
          note(s.version&&!api.same(phrase,s.phrase)?'保存后旧咒语就不再生效。':'确认前不会改动原来的设置。');
        }else{
          if(b.following)button(nav,'收回伙伴',()=>send({action:'recall',expectedRevision:p.revision}));
          else button(nav,'去对话栏',()=>go('spiritCall','crystal',true),'accept');
          button(nav,'修改约定',edit);
          note(message||(b.following?'伙伴已在身边。先收回伙伴，再用下方对话栏召唤。':
            s.level<16||!b.ring?'对话栏召唤需要角色满 16 盒龄且有魔戒。原有召唤按钮照常可用。':
            p.spirit?'召唤会换下当前跟随伙伴，不会放生它。':'只在对话栏里写这句。不进聊天记录，也不会发给附近的伙伴。'));
        }
        button(nav,'返回水晶球',leave,'quiet');
      }
      function edit(){
        const {sheet,label}=slate('个性精灵 · '+(s.version?'修改约定':'取名设咒'),true);
        const cells=[],rows=[];
        const rowsFor=(label,a,b)=>{
          const line=el('div',null,'pickLine');
          line.append(el('strong',label));
          for(const i of [a,b]){
            const box=el('div',null,'wordChoice'),text=el('span');
            const title=label+(i%2?'后半':'前半');
            function change(offset){
              const pair=i<2?nick:phrase;
              pair[i%2]=(pair[i%2]+offset+api.groups[i].length)%api.groups[i].length;
              repaint();
            }
            const prev=button(box,'‹',()=>change(-1));prev.setAttribute('aria-label',title+'上一个');
            box.append(text);cells.push(text);
            const next=button(box,'›',()=>change(1));next.setAttribute('aria-label',title+'下一个');
            for(const control of [prev,next])control.onkeydown=e=>{
              if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
              e.preventDefault();change(e.key==='ArrowLeft'?-1:1);
            };
            line.append(box);
          }
          rows.push(line);
        };
        rowsFor('昵称',0,1);rowsFor('咒语',2,3);
        const preview=el('p',null,'invocation');preview.setAttribute('aria-live','polite');
        sheet.append(el('h2','左右选词，给伙伴一个约定'),...rows,preview);
        const done=button(nav,'预览设置',()=>show(true),'accept');
        button(nav,'取消',leave,'quiet');
        function repaint(){
          label.textContent=api.title(nick);
          cells.forEach((cell,i)=>cell.textContent=api.groups[i][(i<2?nick:phrase)[i%2]]);
          preview.textContent=api.call(phrase);
          done.disabled=api.same(nick,s.nick)&&api.same(phrase,s.phrase);
          note(done.disabled?'换一组词再保存，或点取消保留原来的约定。':'昵称和咒语可以分别换词。稍后在对话栏亲手输入短句。');
        }
        repaint();
      }
      function entry(column,label){
        const link=button(column,s.version?'昵称和咒语':'取名设咒',()=>s.version?show():edit(),'privateBook');
        function sync(pick){
          link.disabled=pick!==b.selected;
          if(s.version&&!link.disabled)label.textContent=api.title(nick);
        }
        sync(b.selected);return sync;
      }
      function resume(){
        if(body?.action==='setSpiritCall'){
          ticket.clear(body);
          if(body.check&&s.companion!==body.companion)back();
          else show(false,body.check?'已核对第 '+body.station+' 站的设置，当前第 '+p.server+' 站。显示现在的约定。':
            '设置已保存。'+(b.following?'先收回伙伴，才能再召唤它。':'可以到下方对话栏试一试。'));
          return true;
        }
        const r=!body&&ticket.saved();
        if(!r)return false;
        pending(r);return true;
      }
      return {entry,resume};
    }
    return {...ticket,open};
  };
})(window);
