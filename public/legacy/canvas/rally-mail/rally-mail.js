(function(root){
  'use strict';
  const isKey=k=>typeof k==='string'&&/^[0-9a-f]{32}$/.test(k);
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  const named=f=>typeof f?.name==='string'&&f.name.length>0;
  const team=[null,'龙队','虎队'];
  function verify({mail:s,profile:p,receipt:r,replayed},body,same){
    if(!same(s)||!isKey(s.ticket)||![0,1,2].includes(s.side)||!count(s.remaining)||s.remaining>5||!count(s.score)||
      !Array.isArray(s.friends)||s.friends.length>500||!Array.isArray(s.invites)||s.invites.length>500||
      !Array.isArray(s.leaders)||s.leaders.length>10||(s.side?s.invites.length:s.friends.length||s.remaining||s.score)||
      s.friends.some(f=>!named(f)||!isKey(f.key)||typeof f.sent!=='boolean')||
      s.invites.some(i=>!named(i)||!isKey(i.key)||![1,2].includes(i.side)||!count(i.expires))||
      s.leaders.some(f=>!named(f)||![1,2].includes(f.side)||!count(f.count)||!f.count||typeof f.mine!=='boolean')||
      [s.friends,s.invites].some(group=>new Set(group.map(x=>x.key)).size!==group.length))return false;
    if(!body)return !r;
    if(typeof replayed!=='boolean'||r.changed!==false||r.ticket!==body.ticket||r.key!==body.key||
      r.after!==s.ticket||s.side!==r.side)return false;
    if(r.action==='invite')return !!s.side&&!s.friends.some(f=>f.key===r.key&&!f.sent);
    if(r.action==='decline')return !s.side&&!s.invites.some(i=>i.key===r.key);
    return r.action==='accept'&&s.scene==='1'&&!!s.side;
  }

  let ranking=location.hash==='#rank',page=0;
  function draw(ctx,feedback=true){
    const {source,$,el,nav,list,button,note,go,check,refresh}=ctx;
    const s=source.mail,r=feedback&&source.receipt,joined=!!s.side;
    const rows=ranking?s.leaders:joined?s.friends:s.invites;
    const pages=Math.max(1,Math.ceil(rows.length/5));
    page=Math.max(0,Math.min(page,pages-1));
    $('title').textContent=ranking?'龙虎邀请排行板':joined?team[s.side]+'邀请':'收到的龙虎邀请';
    list.replaceChildren();nav.replaceChildren();list.scrollTop=0;list.className=ranking?'rank':'';
    const travel=(label,v,cls)=>button(nav,label,()=>go(v,'rallyMail'),cls);
    const request=(action,key)=>({action,key,ticket:s.ticket});
    const atStation=s.scene==='1';
    const notice=r?(r.action==='invite'?'邀请信已寄出，好友接受后才计入排行。':
      r.action==='decline'?'已经谢绝这封邀请。':'欢迎加入'+team[s.side]+'！去宝典看看如何领队帽吧。'):'';
    const tip=joined?'今日还可寄 '+s.remaining+' 封 · 已成功邀请 '+s.score+' 人。':
      '请在中央车站接受邀请，也可以从双旗处自行选队。';
    if(!rows.length){
      const text=ranking?'还没有人接受邀请。好友通过邀请册入队后，就能上榜。':
        joined?'暂无可以邀请的好友。邀请名单只列还没有加入两队的好友。':'还没收到邀请，也可以直接报名参加龙争虎斗。';
      const empty=el('article',null,'empty');
      empty.append(el('b',ranking?'龙虎邀请排行板':joined?'邀请好友来玩':'龙虎邀请册'),el('p',text));
      list.append(empty);
    }
    for(const [i,row] of rows.slice(page*5,page*5+5).entries()){
      const side=ranking?row.side:s.side||row.side;
      const card=el('article',null,side===1?'dragon':'tiger');
      const tag=ranking?String(page*5+i+1):'';
      card.append(el('span',tag,'flag'),el('strong',row.name+(ranking&&row.mine?'（我）':'')));
      if(ranking){
        card.append(el('span',team[side]),el('b','成功邀请 '+row.count+' 人'));
      }else if(joined){
        if(row.sent)card.append(el('span','已寄出 · 七天内不重寄','sent'));
        else{
          const ask=()=>check('邀请「'+row.name+'」加入'+team[s.side]+'吗？',
            request('invite',row.key),'将寄出一封固定内容的邀请信。只有好友本人可以决定是否加入。');
          button(card,'寄邀请信',ask,'accept',!s.remaining).setAttribute('aria-label','邀请'+row.name);
        }
      }else{
        const date=new Date(row.expires+8*3600000);
        card.append(el('span',team[side]+' · '+(date.getUTCMonth()+1)+'月'+date.getUTCDate()+'日 '+
          [date.getUTCHours(),date.getUTCMinutes()].map(n=>String(n).padStart(2,'0')).join(':')+' 前'));
        button(card,'谢绝',()=>check('谢绝「'+row.name+'」的邀请吗？',request('decline',row.key),
          '不会自动选队，也不影响其他邀请。'),'quiet').setAttribute('aria-label','谢绝'+row.name+'的邀请');
        if(atStation){
          button(card,'加入'+team[side],()=>check('接受「'+row.name+'」的邀请，加入'+team[side]+'吗？\n加入后不能换队，其他邀请会失效。',
            request('accept',row.key),'不消耗盒币。只为这一位好友统计 1 次成功邀请。'),'accept')
            .setAttribute('aria-label','接受'+row.name+'的邀请');
        }
      }
      list.append(card);
    }
    const turn=next=>{page=next;draw(ctx,false);};
    button(nav,'关闭',()=>go(),'quiet');
    if(pages>1){
      button(nav,'上一页',()=>turn(page-1),'quiet',page===0);
      button(nav,'下一页',()=>turn(page+1),'quiet',page===pages-1);
    }
    button(nav,'刷新',()=>refresh());
    button(nav,ranking?(joined?'邀请好友':'收到的邀请'):'邀请排行',()=>{ranking=!ranking;turn(0);});
    if(!joined&&!atStation)travel('前往中央车站','1','accept');
    else travel(joined?'查看队伍宝典':'自行选队','guide','accept');
    const hint=ranking?'成功邀请人数前十名 · 两队合榜':joined?'选择还没入队的好友，确认后从邮局寄出邀请。':'查看和读信都不会自动入队，确认后不可换队。';
    note((notice||hint)+'\n'+tip+(pages>1?'　第 '+(page+1)+' / '+pages+' 页':''));
  }
  root.BoxCounter({path:'/api/rally-mail',verify,draw,changes:()=>false,watch:()=>[]});
})(window);
