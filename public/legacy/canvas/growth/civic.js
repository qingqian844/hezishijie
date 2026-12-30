(function(root){
  'use strict';
  const whole=n=>Number.isSafeInteger(n)&&n>=0;
  const text=s=>typeof s==='string'&&s.length>0&&s.length<=62;
  const triple=(rows,test)=>Array.isArray(rows)&&rows.length===3&&rows.every(test);
  function valid(g){
    const d=g.paper;
    if(d===undefined)return true; // older local saves can still open their card
    if(g.scene!=='townHall'||!d||!whole(d.attempt)||!Array.isArray(d.questions))return false;
    const r=d.last;
    if(r!==null&&(!r||!whole(r.attempt)||!r.attempt||!whole(r.at)||
      !triple(r.review,q=>q&&text(q.prompt)&&text(q.note)&&text(q.chosen)&&typeof q.right==='boolean')||
      r.review.filter(q=>q.right).length!==r.score))return false;
    const state=g.hasCard||g.age.issuedAt!==null?'issued':
      g.age.level<16?'young':r?.score===3?'passed':'ready';
    if(d.state!==state||d.attempt!==(r?.attempt||0)+Number(state==='ready'))return false;
    if(state!=='ready')return d.questions.length===0;
    return triple(d.questions,q=>q&&text(q.prompt)&&triple(q.choices,text)&&
      new Set(q.choices).size===3&&Object.keys(q).every(k=>['prompt','choices'].includes(k)));
  }
  let sent=null;
  function receipt(data,b){
    const {growth:g,receipt:r}=data,d=g.paper;
    if(!d||b.owner!==g.account||b.server!==g.server||!b.confirmed||
       b.check&&!data.replayed||Object.keys(b).some(k=>k!=='check'&&b[k]!==r[k]))return false;
    const last=d.last;
    if(last?.attempt!==b.attempt)return false;
    if(b.action==='exam')return r.score===last.score&&last.at===r.at&&
      sent?.attempt===b.attempt&&sent.picks===b.picks&&
      last.review.every((row,i)=>row.prompt===sent.questions[i].prompt&&row.chosen===sent.questions[i].choices[Number(b.picks[i])])&&
      (r.score===3?d.state==='passed':d.state==='ready');
    return d.state==='issued'&&last.score===3&&r.reward==='12052'&&g.hasCard&&g.age.issuedAt===r.at;
  }
  const isExam=body=>body?.action==='exam'||body?.action==='examPrint';
  function receiptCheck(b){
    if(isExam(b))return {body:{...b,check:true},note:'结果待核对。请查这次的原收据，不会重新交卷或打印。'};
  }
  let draft=null;
  function reset(){draft=null;sent=null;}
  function draw(ctx,summary,leave){
    const {$,source,body,list,nav,note,button,el,check,redisplay}=ctx;
    const g=source.growth,{state,last,attempt,questions}=g.paper;
    const title=$('title');
    title.textContent='议事厅 · 身份证考试';
    $('rules').textContent='2012 年玩法重温 · 本机编写的题目和通过办法 · 只用角色盒龄';
    if(draft&&(draft.attempt!==attempt||state!=='ready'))reset();
    if(body?.action==='exam')reset();
    const sheet=el('section',null,'civicSheet');
    list.append(sheet);
    const ticket=action=>({action,owner:g.account,server:g.server,attempt,confirmed:true});
    const back=()=>{reset();leave();};
    if(draft){
      const {page,choices}=draft;
      function turn(n){
        draft.page=n;redisplay();
      }
      const done=choices.filter(x=>x!==null).length;
      const tabs=el('div',null,'paperTabs');
      summary.append(el('b','第 '+attempt+' 份试卷'),tabs,el('b','已选 '+done+' / 3'));
      questions.forEach((q,i)=>{
        const tab=button(tabs,String(i+1),()=>turn(i),i===page?'accept':'quiet');
        tab.setAttribute('aria-label','第 '+(i+1)+' 题'+(choices[i]===null?'，未选':'，已选'));
        tab.setAttribute('aria-current',i===page?'step':'false');
      });
      if(page<3){
        const item=questions[page];
        sheet.append(el('h2',item.prompt));
        const row=el('div',null,'paperPicks');
        sheet.append(row);
        item.choices.forEach((answer,i)=>{
          const chosen=choices[page]===i;
          const btn=button(row,answer,()=>{
            draft.choices[page]=i;
            redisplay();
          },chosen?'accept':'quiet');
          btn.setAttribute('aria-pressed',String(chosen));
          if(chosen)btn.focus();
        });
        note('点一项作答，可返回任一道题修改。交卷前的选择只保留在这页。');
        if(page)button(nav,'上一题',()=>turn(page-1),'quiet');
        button(nav,page===2?'检查答案':'下一题',()=>turn(page+1),'accept',choices[page]===null);
      }else{
        sheet.append(el('h2','交卷前再看一眼'));
        const rows=el('div',null,'paperReview');
        questions.forEach((q,i)=>{
          const row=el('div');
          row.append(el('span',(i+1)+'．'+q.prompt));
          button(row,q.choices[choices[i]]||'未选',()=>turn(i),'quiet');
          rows.append(row);
        });
        sheet.append(rows);
        note('点右侧答案可回到该题。确定交卷以后才能看成绩。');
        button(nav,'交卷',()=>{
          sent={attempt,picks:choices.join(''),questions};
          check('这三道题都答好了吗？',{...ticket('exam'),picks:sent.picks},
            '交卷后看讲解。没通过可以再考一份。');
        },'accept',done!==3);
      }
      button(nav,'放下试卷',()=>{reset();redisplay();},'quiet');
      return;
    }
    const eligible=state==='ready',passed=state==='passed';
    const label=state==='young'?'还需长大':passed?'通过啦':last?'再试试':'报考须知';
    summary.append(el('b','盒龄 '+g.age.level+' 岁'),el('span','三题全对可领证'),el('b',label));
    if(last){
      const badge=el('div',null,'paperMark'+(passed?' passed':''));
      badge.append(el('b','第 '+last.attempt+' 份 · 答对 '+last.score+' 题'));
      sheet.append(badge);
      for(const q of last.review){
        const line=el('div',null,'paperFeedback'+(q.right?' right':''));
        line.append(el('b',(q.right?'答对':'再看')+' · '+q.chosen),el('span',q.note));
        sheet.append(line);
      }
    }else{
      sheet.className+=' paperStart';
      const img=el('img');
      img.src='../../UI/item/12052.svg';img.alt='盒子身份证';
      const lines=el('div');
      lines.append(el('h2','先答三题，再领一张证'),
        el('p','认一认城里的地方，找一找道具的用处。'),
        el('p','答错可以看讲解、换卷再试，不扣盒币。'),
        el('p','只用游戏角色，别填写真实个人资料。'));
      sheet.append(img,lines);
    }
    if(passed){
      note('考试已通过。可先离开，再从身份证复印机回来领证。');
      button(nav,'凭成绩领证',()=>check('给 '+source.profile.name+' 打印一张盒子身份证吗？',
        ticket('examPrint'),'和直接打印共用同一张证，只用游戏昵称、盒号和盒龄。'),'accept');
    }else{
      note(eligible?(last?'这份已经批完。换一份继续试吧！':'也可以回证件页，沿用现有的直接打印。'):'盒龄满 16 岁再来考试。可以从成长手册查看进度。');
      button(nav,last?'换卷再试':'开始考试',()=>{
        draft={attempt,page:0,choices:[null,null,null]};redisplay();
      },'accept',!eligible);
    }
    button(nav,'回证件页',back,'quiet');
  }
  root.BoxCivicPaper=Object.freeze({valid,receipt,receiptCheck,isExam,draw,reset});
})(window);
