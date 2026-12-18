(function(root){
  'use strict';
  const homes=['航母小家','面包机小家','蘑菇小家','树屋小家'];
  const key=t=>typeof t==='string'&&/^[0-9a-f]{32}$/.test(t);
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  const rank=x=>x&&natural(x.shared)&&natural(x.points)&&x.shared<=x.points&&natural(x.sharePlace)&&
    !!x.shared===!!x.sharePlace&&natural(x.place)&&!!x.points===!!x.place;
  const leaders=(rows,max)=>Array.isArray(rows)&&rows.length<=max&&rows.every((r,i)=>r&&natural(r.rank)&&
    r.rank>(rows[i-1]?.rank||0)&&r.rank<=max&&typeof r.name==='string'&&natural(r.score)&&r.score>0&&typeof r.mine==='boolean');
  const owns=(rows,id)=>Array.isArray(rows)&&rows.some(r=>String(Array.isArray(r)?r[0]:r)===id);
  function verify({tree:s,profile:p,receipt:r,replayed},body,same){
    if(!same(s)||!key(s.ticket)||!['1','square'].includes(s.scene)||!natural(s.week)||(s.week+3)%7||
      !natural(s.day)||s.day<s.week||s.day>=s.week+7||!rank(s.mine)||!rank(s.previous)||
      !leaders(s.contribution,10)||!leaders(s.share,100)||!natural(s.wish)||s.wish>4||
      !Array.isArray(s.votes)||s.votes.length!==homes.length||!s.votes.every(natural)||
      !Array.isArray(s.bugs)||s.bugs.length>3||new Set(s.bugs).size!==s.bugs.length||
      s.bugs.some(id=>!natural(id)||id<1||id>12)||s.medal!==owns(p.inventory.medals,'50004')||s.boots!==owns(p.inventory.caps,'10105'))return false;
    if(!body)return !r;
    if(typeof replayed!=='boolean'||r.ticket!==body.ticket||r.value!==body.value||!key(r.after)||
      !replayed&&r.after!==s.ticket||r.changed!==['boots','medal'].includes(body.action))return false;
    if(r.changed)return s[body.action]===true;
    if(replayed&&s.ticket!==r.after)return true;
    return body.action==='wish'?s.wish===body.value:body.action==='catch'&&!s.bugs.includes(body.value);
  }
  const date=day=>{const d=new Date(day*86400000);return (d.getUTCMonth()+1)+' 月 '+d.getUTCDate()+' 日';};
  let tab='';
  function draw({$,source,body,button,el,list,nav,note,go,check,send,refresh}){
    const s=source.tree,station=s.scene==='1',{mine,previous}=s;
    const board=station?'爱分享榜':'贡献排行',rank=station?'sharePlace':'place',score=station?'shared':'points';
    const reward=station?'爱分享勋章':'融融雪地靴',item=station?'medal':'boots',unit=station?' 次':' 点';
    const max=station?100:10,records=station?s.share:s.contribution;
    const visit=dest=>()=>go(dest,'homeTree'),position=n=>n?'第 '+n+' 名':'未上榜';
    const open=t=>()=>{tab=t;paint();};
    const cmd=(action,value=0)=>({action,value,ticket:s.ticket});
    tab=tab||(station?'board':'tree');
    if(body?.action==='wish')tab='tree';
    function paint(){
      list.replaceChildren();nav.replaceChildren();list.scrollTop=0;
      $('title').textContent=(station?'中央车站':'盒子广场')+' · '+(tab==='tree'?'家园树':tab==='wish'?'陪树说话':board);
      $('rules').textContent='重温规则 · 双方每交换一次礼盒，分享和贡献各加 1。每天可捉 3 只虫、许 1 次愿，每次加 1 点贡献。';
      if(tab==='tree'){
        const tree=el('div',null,'tree'),help=el('article',null,'help');
        for(const n of s.bugs){
          const leaf=button(tree,'捉第 '+n+' 片叶子上的虫',()=>send(cmd('catch',n)),'bug leaf'+n);
          leaf.title='抓住这只小虫';
        }
        help.append(el('h2',s.bugs.length?'帮我捉捉虫子吧！':'谢谢你，我舒服多了！'),
          el('p','点树上的红色小虫　·　今天已捉 '+(3-s.bugs.length)+' / 3 只'),
          el('p',s.wish?'你喜欢的家：'+homes[s.wish-1]:'还想听听，你想要什么样的新小家？'));
        button(help,s.wish?'看看大家的心愿':'陪树说话',open('wish'),'accept');
        help.append(el('p','还可以穿上分享使者套装，去好友小家交换礼盒。每周贡献前 10 名有礼物哦！','tip'));
        list.append(tree,help);
      }else if(tab==='wish'){
        const page=el('article',null,'wishes'),options=el('div',null,'choices');
        page.append(el('h2',s.wish?'我听见了！你的心愿是「'+homes[s.wish-1]+'」。':'告诉我，你最想住进哪一种小家？'),el('p','本周大家的心愿　·　只收集想法，不会更换你的小家'));
        homes.forEach((name,i)=>{
          const choice=el('div',null,'choice'+(s.wish===i+1?' picked':''));
          choice.append(el('p',s.votes[i]+' 票'));
          button(choice,name,()=>check('我想住在「'+name+'」里！',cmd('wish',i+1),'每天只能说一个心愿，明天再来陪我聊吧。'),'accept',!!s.wish);
          options.append(choice);
        });page.append(options);list.append(page);
      }else{
        const prize=tab==='prize',data=prize?previous:mine,start=s.week-(prize?7:0);
        const intro=el('article',null,'info '+item),card=el('section',null,'page');
        intro.append(el('h2',prize?'上周的成绩':'本周的成绩'),el('small',date(start)+' — '+date(start+6)),el('div',null,'icon'),
          el('strong','前 '+max+' 名 · '+reward),el('p',(station?'交换 ':'贡献 ')+data[score]+unit+'　'+position(data[rank])));
        if(!prize){
          card.append(el('h2',station?'一起交换礼物盒':'一起照顾家园树'));
          if(!records.length)card.append(el('p','还没有可显示的名次，快来参加吧！'));
          for(const row of records){
            const line=el('div',null,row.mine?'line mine':'line');
            line.append(el('b',row.rank),el('span',(row.mine?'我 · ':'')+row.name),el('strong',row.score+unit));
            card.append(line);
          }
        }else{
          const eligible=data[rank]>0&&data[rank]<=max;
          card.append(el('h2',s[item]?'你已有这份奖励':eligible?'恭喜你！':'再接再厉！'),el('p','北京时间周一零点结算，本周可领上周的奖励。同分先达到者排在前面。'),
            el('p',station?'勋章可以在荣誉墙上佩戴，不会重复领取。':'雪地靴会放进盒帽栏，不替换装扮，不可交易。'));
          button(card,'领取'+reward,()=>check('领取「'+reward+'」？',cmd(item),'这是上周的奖品，无需支付盒币。'),'accept',s[item]||!eligible);
        }
        list.append(intro,card);
      }
      if(!station&&tab!=='tree')button(nav,'回到树下',open('tree'),'quiet');
      if(tab!=='board')button(nav,board,open('board'));
      if(tab!=='prize')button(nav,'上周领奖',open('prize'));
      button(nav,'回家领礼盒',visit('home'),'quiet');
      button(nav,station?'去家园树':'去爱分享榜',visit(station?'square':'1'),'quiet');
      if(station)button(nav,'荣誉墙',visit('wall'));
      button(nav,'刷新',refresh,'quiet');button(nav,'返回',()=>go(),'quiet');
      note((source.receipt?.changed?'已收到'+reward+'！　':'')+'本周 · 交换 '+mine.shared+' 次　贡献 '+mine.points+' 点　'+board+'：'+position(mine[rank]));
    }
    paint();
  }
  root.BoxCounter({path:'/api/home-tree',verify,draw,changes:data=>data.receipt.changed,watch:p=>[p.inventory?.medals,p.inventory?.caps]});
})(window);
