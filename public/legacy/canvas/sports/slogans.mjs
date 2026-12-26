import {calls,cheers,teams,caps,medal,title,slogan,nominees,period,squad} from './phrases.mjs';
import {verify} from './slogan-check.mjs';

const day=at=>{
  const d=new Date(at+8*3600000);
  return (d.getUTCMonth()+1)+'月'+d.getUTCDate()+'日';
};
const span=edition=>day(edition)+'至'+day(edition+period-1);
let panel='vote',mark,selected=new Set(),team=0,left=0,right=0,focusKey;
function draw({$,source,body,list,nav,note,button,el,go,check,refresh,redisplay}){
  const v=source.slogans,{live,past,next,claimed,gift}=v;
  if(mark!==live.edition){
    selected.clear();mark=live.edition;left=right=team=0;
  }
  if(body)panel=body.action==='vote'?'vote':body.action==='enter'?'next':'prize';
  const command=(action,edition,data)=>({action,edition,confirmed:true,owner:v.account,server:v.server,ticket:v.ticket,...data});
  const image=(id,cls)=>{
    const node=el('img',null,cls);node.src=id+'-0.svg';node.alt='';return node;
  };
  const press=(b,value)=>{b.setAttribute('aria-pressed',String(value));return b;};
  const focus=new Map();
  const keyed=(b,id)=>{focus.set(id,b);return b;};
  const redraw=id=>{focusKey=id;redisplay();};
  const notes=body?(source.replayed?'已核对原收据。':'')+
    (body.action==='vote'?'选票已收好。':body.action==='enter'?'口号已收到。':'飞侠帽已放进背包。'):'';
  const h=$('title');h.textContent='最佳队伍口号';
  h.prepend(image(medal,'prize-icon'));
  const menus=el('div',null,'menus');
  for(const [id,label]of [['vote','本轮投票'],['next','下轮投稿'],['past','上轮揭晓'],['prize',gift?'飞侠帽 · 可领':'飞侠帽']]){
    const b=button(menus,label,()=>{panel=id;redraw(id);},gift&&id==='prize'?'bonus':'');
    keyed(press(b,panel===id),id);
  }
  const range=panel==='next'?next:panel==='vote'?live:past;
  menus.append(el('strong',panel==='prize'?'每轮最多一位优胜者':span(range.edition),'dates'));
  list.append(menus);
  const submit=(label,callback,disabled)=>button(nav,label,callback,'accept',disabled);
  if(panel==='vote'||panel==='past'){
    const closed=panel==='past',round=closed?past:live;
    const writing=!closed&&!live.picks.length;
    const codes=nominees(round.codes);
    const sheet=el('div',null,'sheet');
    for(let t=0;t<4;t++){
      const block=el('section',null,'team tone'+t),name=el('h2',teams[t]);
      name.prepend(image(caps[t],'crest'));
      block.append(name);sheet.append(block);
      for(let i=t*5;i<t*5+5;i++){
        const n=codes[i],example=!round.codes.includes(n);
        const picked=writing?selected.has(n):round.picks.includes(n);
        const win=round.winner===n;
        const label=example?'本机示例':n===round.mine?'我的口号':'小盒子';
        const state=win?'优胜':picked?'已选':'';
        const desc=teams[t]+slogan(n)+' '+label+(round.counts?' '+round.counts[i]+'票':'');
        let row;
        if(writing){
          row=button(block,null,()=>{
            if(selected.has(n))selected.delete(n);
            else if(selected.size===8){note('最多投 8 票。先点一下已选的口号就能取消。',true);return;}
            else selected.add(n);
            redraw('vote'+n);
          },'strip');
          row.setAttribute('aria-label',desc);
          keyed(press(row,picked),'vote'+n);
        }else{
          row=el('div',null,'strip'+(win?' winning':picked?' picked':''));
          block.append(row);
        }
        row.append(el('b',slogan(n)));
        const foot=el('small');
        foot.append(el('span',label),el('em',state),el('strong',round.counts?round.counts[i]+' 票':picked?'✓':'○'));
        row.append(foot);
      }
    }
    list.append(sheet);
    if(writing){
      const n=selected.size;
      note('已选 '+n+' 条，任选 4 至 8 条，每条一票。'+(n<4?'还差 '+(4-n)+' 条。':'再点一次可以取消。')+'确认后本轮不能改票。');
      submit('核对选票（'+n+'）',()=>{
        const picks=[...selected].sort((a,b)=>a-b);
        const lines=picks.map(k=>teams[squad(k)]+'　'+slogan(k));
        check('这一轮投给下面 '+picks.length+' 条口号？\n'+lines.join('\n'),command('vote',live.edition,{picks}),
          '确认后本轮不能再投。投票不消耗盒币，不影响五季比分。');
      },n<4);
      button(nav,'清空选择',()=>{selected.clear();redisplay();},'quiet',!n);
    }else if(closed){
      const won=past.winner;
      note((won===null?(Math.max(...past.counts)?'本机示例单独领先，本轮没有获奖作者。':'上轮没有投票，未发奖。'):
        (won===past.mine?'你的口号赢啦！':'上轮优胜　')+teams[squad(won)]+'　'+slogan(won)+'　'+Math.max(...past.counts)+' 票')+
        (past.picks.length?'　你投了 '+past.picks.length+' 票。':'　你没有投票。'));
      submit(gift?'去领飞侠帽':'查看奖励',()=>{panel='prize';redisplay();});
    }else{
      note(notes+'本轮已投 '+live.picks.length+' 票，票数来自本机实际投票。'+day(next.edition)+'揭晓。');
      submit('给下轮写口号',()=>{panel='next';redisplay();});
    }
  }else if(panel==='next'){
    const submitted=next.mine!==null;
    if(submitted){team=squad(next.mine);left=Math.floor(next.mine%25/5);right=next.mine%5;}
    const tent=el('div',null,'tent'),squads=el('div',null,'squads');
    const size=t=>next.codes.filter(n=>squad(n)===t).length;
    for(let i=0;i<4;i++){
      const b=button(squads,teams[i]+'　'+size(i)+' / 5',()=>{team=i;redraw('team'+i);},'tone'+i,submitted&&i!==team);
      b.prepend(image(caps[i],'tiny'));keyed(press(b,team===i),'team'+i);
    }
    const builder=el('section',null,'builder tone'+team);
    for(const [side,lines] of [calls[team],cheers[team]].entries()){
      const stack=el('div',null,'stack');
      for(let i=0;i<lines.length;i++){
        const id='phrase'+side+i;
        const b=button(stack,lines[i],()=>{if(!side)left=i;else right=i;redraw(id);},'',submitted);
        keyed(press(b,(!side?left:right)===i),id);
      }
      builder.append(stack);
    }
    const code=team*25+left*5+right;
    const flag=el('article',null,'flag');
    flag.append(image(caps[team],'big'),el('p',teams[team]+' · '+(submitted?'已投稿':'口号预览')),el('h2',slogan(code)));
    builder.append(flag);tent.append(squads,builder);list.append(tent);
    const unavailable=next.codes.includes(code),full=size(team)===5;
    if(submitted){
      note(notes+span(next.edition)+'参加投票。每轮只能投一份稿，选票上会写「我的口号」。');
      submit('看本轮选票',()=>{panel='vote';redisplay();});
    }else{
      note(full?'这支队伍已经有五条口号了，换一队看看吧。':unavailable?'这句已有人选了，换一半试试吧。':
        '挑一支队伍，左右各选一句。每人可为下一轮投稿一次，每队收前五条不同的口号。');
      submit('核对投稿',()=>check('把这句口号送给'+teams[team]+'？\n'+slogan(code),
        command('enter',next.edition,{code}),span(next.edition)+'参加投票。投稿确认后不能修改，不会加入或更换队伍。'),full||unavailable);
    }
  }else{
    const card=el('section',null,'prize');
    const badge=el('div',null,'badge'),picture=image(medal,'helmet');
    picture.alt=title+' · 本机绘制';badge.append(picture,el('h2',title),el('small','绝版盒帽 · 10125'));
    const copy=el('article');
    const win=gift||claimed;
    copy.append(el('h2',gift?'你的口号获胜了！':v.owns?'飞侠帽已经在背包里':claimed?'已经领过飞侠帽':'为喜欢的队伍加油'));
    if(win)copy.append(el('strong',span(win.edition)+'　'+teams[squad(win.code)]+'\n'+slogan(win.code)+(gift?'　'+gift.votes+' 票':'')));
    else copy.append(el('strong','四支队伍，共 20 条口号\n总票数最高的口号作者可领一顶飞侠帽。'));
    copy.append(el('p','本机规则　同票时优先选玩家的口号，再按投稿先后。只有示例领先或没人投票时，没人获奖。'),
      el('p','投稿和选票只显示口号，不公开名字。每人限领一顶，可回来补领。'));
    card.append(badge,copy);list.append(card);
    if(gift)submit('领取飞侠帽',()=>check('领取「'+title+'」一顶？\n'+teams[squad(gift.code)]+'　'+slogan(gift.code),
      command('claim',gift.edition,{code:gift.code}),'领取后放入背包，不会自动换装。'));
    if(v.owns)submit('背包里查看',()=>go(medal,'sports',true));
    if(!gift&&!v.owns)submit('去看投稿',()=>{panel='next';redisplay();});
    note(notes+(gift?'确认后领取一顶飞侠帽，原来的装扮会保留。':'2012 年 7 月 31 日颁奖。这里沿用当时的奖品名称，帽子图案为本机绘制。'));
  }
  button(nav,'刷新',refresh,'quiet');
  button(nav,'回到报名处',()=>go('enroll','sports',true),'quiet');
  button(nav,'返回场景',()=>go(),'quiet');
  focus.get(focusKey)?.focus({preventScroll:true});
  focusKey=null;
}
window.BoxCounter({path:'/api/sports/slogans',draw,verify,changes:(_,body)=>body.action==='claim',
  watch:p=>p.inventory?.caps});
