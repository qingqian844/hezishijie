(function(root){
  'use strict';
  let answers=[],panel=location.hash==='#board'?'board':'home',last=false,section='';
  const ticket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  const ids=['10247','10248','10249','10250'];
  function pick(questions,answers){
    const [a,b,c]=answers.map((answer,i)=>questions[i].teams[answer]);
    return ids[a===b?a:c];
  }
  const kinds=['craft','race','mirror'],nat=n=>Number.isSafeInteger(n)&&n>=0;
  const validRank=n=>n===null||nat(n)&&n>0;
  function complete(s){
    if(!s||!nat(s.time)||!kinds.includes(s.current)||!nat(s.closes))return false;
    return [s.now,s.last].every((set,n)=>set&&nat(set.week)&&set.ends-set.week===604800000&&
      set.finished===!!n&&(!n?set.week<=s.time&&s.time<set.ends:set.ends===s.now.week)&&
      set.matches?.length===3&&set.matches.every((m,i)=>m.id===kinds[i]&&m.rows.length===4&&
        ids.every(id=>m.rows.some(row=>row.id===id&&nat(row.points)&&validRank(row.rank)))&&
        ['waiting','live','closed'].includes(m.state)&&nat(m.me?.points)&&nat(m.me.plays)&&validRank(m.me.rank))&&
      set.board?.length===4&&ids.every(id=>set.board.some(row=>row.id===id&&nat(row.points)&&
        row.cups.length===3&&row.cups.every(nat)&&validRank(row.rank))));
  }
  function verify({sports:v,profile:p,receipt:r,replayed},body,same){
    if(!same(v)||!complete(v.season)||!ticket(v.ticket)||v.team!==null&&!ids.includes(v.team)||
      v.teams.length!==4||!v.teams.every((row,i)=>row.id===ids[i]&&Number.isSafeInteger(row.count)&&row.count>=0&&
        typeof row.name==='string'&&typeof row.color==='string'&&typeof row.spirit==='string')||
      v.questions.length!==3||!v.questions.every(q=>typeof q.title==='string'&&q.choices.length===4&&
        q.choices.every(x=>typeof x==='string')&&q.teams.length===4&&[0,1,2,3].every(i=>q.teams.includes(i))))return false;
    if(!body)return !r;
    return typeof replayed==='boolean'&&r.ticket===body.ticket&&r.ticket!==r.after&&r.after===v.ticket&&
      r.team===v.team&&v.team===pick(v.questions,body.answers)&&JSON.stringify(r.answers)===JSON.stringify(body.answers)&&
      typeof r.changed==='boolean'&&p.inventory.caps.some(row=>String(row[0])===v.team);
  }
  function draw({$,source:{sports:v,profile:p},body,list,nav,note,button,el,go,send,redisplay,refresh}){
    const img=(src,cls)=>{const item=el('img',null,cls);item.src=src+'.svg';item.alt='';return item;};
    const season=v.season;
    const nameOf=id=>v.teams.find(t=>t.id===id).name;
    const date=ms=>{const d=new Date(ms+28800000);return (d.getUTCMonth()+1)+'月'+d.getUTCDate()+'日';};
    const place=n=>n?'第 '+n+' 名':'—';
    const board=()=>{panel='board';section=season.current;last=false;redisplay();};
    $('title').textContent=panel==='board'?'争霸赛分榜':'盒子奥运争霸赛';
    $('rules').textContent=panel==='board'?'每周四零点开赛（北京时间） · 单项结束按丝带总数颁杯，同分并列，未得分不颁杯。':
     v.team?'已加入队伍 · 可在右上角的奖杯查看分榜及本周赛程。':'本地三题问答，三题各不相同时以最后一题为准。报名免费，每个盒号限选一队。';
    const renderRoster=(id,preview=false)=>{
      const banners=el('div',null,'banners');
      for(const row of v.teams){
        const ribbon=el('article',null,'flag squad'+row.id+(id===row.id?' mine':''));
        if(id===row.id)ribbon.append(el('em',preview?'最适合你':'我的队伍'));
        ribbon.append(img(row.id,'cloth'),el('h2',row.name),el('p',row.color+'色队旗 · '+row.spirit),
          el('strong',row.count+' 人'));
        banners.append(ribbon);
      }
      list.append(banners);
    };
    const back=()=>{panel='home';answers=[];redisplay();};
    const quiz=()=>{panel='quiz';answers=[];redisplay();};
    if(panel==='board'){
      const current=last?season.last:season.now;
      const match=current.matches.find(m=>m.id===(section||season.current));
      const tabs=el('div',null,'stages'),content=el('div',null,'scorecard');
      const range=el('strong',date(current.week)+' 至 '+date(current.ends-1));
      const switcher=button(tabs,last?'看本周':'看上周',()=>{last=!last;redisplay();},'quiet');
      switcher.setAttribute('aria-label',last?'看本周':'看上周');
      tabs.append(range);
      for(const m of [...current.matches,{id:'all',name:'奖杯总榜'}]){
        const key=button(tabs,m.name,()=>{section=m.id;redisplay();},'tab');
        key.setAttribute('aria-pressed',String(match?m===match:m.id==='all'));
      }
      content.append(tabs);
      const active=match?.state==='live',ready=!!v.team;
      const labels={live:'进行中',waiting:'未开始',closed:'已结束'};
      const title=match?match.days+' · '+match.place+'　'+labels[match.state]:'依次比较金杯、银杯和铜杯';
      const personal=match?(ready?'我：'+match.me.points+' 条 · '+match.me.plays+' 次 · '+place(match.me.rank):'还没有入队'):
       current.winners.length?'冠军：'+current.winners.map(nameOf).join('、'):last?'上周没有冠军':'三场结束后揭晓冠军';
      const summary=el('div',null,'summary');
      summary.append(el('b',title),el('strong',personal));content.append(summary);
      const points=match?match.rows:current.board,max=match?.rows[0].points||1;
      for(const row of points){
        const line=el('article',null,'score-row squad'+row.id+(v.team===row.id?' own':''));
        const team=el('span',nameOf(row.id)+(v.team===row.id?' · 我':''),'team');
        line.append(el('b',place(row.rank),'place'),team);
        if(match){
          const bar=el('span',null,'meter'),fill=el('i');
          fill.style.width=Math.min(100,row.points*100/max)+'%';bar.append(fill);
          line.append(bar);
        }else{
          const cups=el('div',null,'cups');
          row.cups.forEach((num,i)=>cups.append(el('span',['金','银','铜'][i]+'杯 '+num)));
          line.append(cups);
        }
        line.append(el('strong',row.points+' 条'));content.append(line);
      }
      list.append(content);
      note(match?({
        craft:'在自己的格子屋打造成品，家具越大，活力丝带越多。每款限做一件。',
        race:'参加正式小车挑战赛，第 1 至 5 名依次得 26、22、18、14、10 条活力丝带。',
        mirror:'打败镜像精灵获得等级 + 5 条丝带。每个光点每周计一次，复战不再发首胜奖。'
      })[match.id]:'每场前三名分获金杯、银杯、铜杯，单场并列会占用相应名次。');
      if(active&&ready){
        const caption={craft:'去打造家具',race:'去小车挑战赛',mirror:'找镜像精灵'};
        button(nav,caption[match.id],()=>go(match.id,'sports',true),'accept');
        if(match.id==='mirror')button(nav,'去精灵小屋',()=>go('nursery','sports',true),'quiet');
      }else if(!ready)button(nav,'我要加入',quiz,'accept');
      else if(!active)button(nav,'查看当前比赛',board,'accept');
      button(nav,'刷新分榜',refresh,'quiet');
      button(nav,'回到报名处',back,'quiet');
    }else if(v.team){
      panel='home';answers=[];
      const {id,name}=v.teams.find(row=>row.id===v.team);
      renderRoster(id);
      const wearing=p.outfit?.hat===id;
      note(body?'欢迎加入'+name+'！队帽已在公民背包里。':name+' · '+(wearing?'你已经戴好了队帽。':'去背包戴上队帽，和队友一起出发吧！'));
      button(nav,'争霸赛分榜',board,'accept');
      const cap=button(nav,'在背包查看队帽',()=>go(id,'sports',true),'accept');
      cap.prepend(img(id+'-0','cap'));
      button(nav,'刷新人数',refresh,'quiet');
    }else if(panel==='quiz'&&answers.length<v.questions.length){
      const i=answers.length,q=v.questions[i],page=el('article',null,'quiz');
      page.append(el('strong','入队问答　'+(i+1)+' / 3'),el('h2',q.title));
      const cards=el('div',null,'choices');
      q.choices.forEach((text,j)=>{
        const b=button(cards,text,()=>{answers.push(j);redisplay();});
        b.setAttribute('aria-label',text);
      });
      page.append(cards);list.append(page);
      note('没有标准答案，选你最想做的事吧。');
      if(i)button(nav,'上一题',()=>{answers.pop();redisplay();},'quiet');
      button(nav,'回到报名处',back,'quiet');
      cards.children[0].focus();
    }else if(panel==='quiz'){
      const id=pick(v.questions,answers),team=v.teams.find(row=>row.id===id);
      renderRoster(id,true);
      note('你最适合'+team.name+'！确认后领取'+team.color+'色队帽，不会自动换装。加入后不能换队。');
      const join=button(nav,'确认加入'+team.name,()=>sendJoin(),'accept');
      join.prepend(img(id+'-0','cap'));
      button(nav,'重新答题',quiz,'quiet');
      button(nav,'暂不加入',back,'quiet');
    }else{
      renderRoster(null);
      note('四位队长在等你！回答三道小问题，看看自己最适合哪一队。');
      button(nav,'我要加入',quiz,'accept');
      button(nav,'争霸赛分榜',board,'quiet');
      button(nav,'刷新人数',refresh,'quiet');
    }
    button(nav,'返回场景',()=>go(),'quiet');
    function sendJoin(){return send({action:'join',ticket:v.ticket,answers:[...answers]});}
  }
  root.BoxCounter({path:'/api/sports',verify,draw,watch:p=>[p.outfit?.hat,p.inventory?.caps]});
})(window);
