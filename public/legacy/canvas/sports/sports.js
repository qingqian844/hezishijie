(function(root){
  'use strict';
  let answers=[],panel='home';
  const ticket=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
  const ids=['10247','10248','10249','10250'];
  function pick(questions,answers){
    const [a,b,c]=answers.map((answer,i)=>questions[i].teams[answer]);
    return ids[a===b?a:c];
  }
  function verify({sports:v,profile:p,receipt:r,replayed},body,same){
    if(!same(v)||!ticket(v.ticket)||v.team!==null&&!ids.includes(v.team)||
      v.teams.length!==4||!v.teams.every((row,i)=>row.id===ids[i]&&Number.isSafeInteger(row.count)&&row.count>=0&&
        typeof row.name==='string'&&typeof row.color==='string'&&typeof row.spirit==='string')||
      v.questions.length!==3||!v.questions.every(q=>typeof q.title==='string'&&q.choices.length===4&&
        q.choices.every(x=>typeof x==='string')&&q.teams.length===4&&[0,1,2,3].every(i=>q.teams.includes(i))))return false;
    if(!body)return !r;
    return typeof replayed==='boolean'&&r.ticket===body.ticket&&r.ticket!==r.after&&r.after===v.ticket&&
      r.team===v.team&&v.team===pick(v.questions,body.answers)&&JSON.stringify(r.answers)===JSON.stringify(body.answers)&&
      typeof r.changed==='boolean'&&p.inventory.caps.some(row=>String(row[0])===v.team);
  }
  function draw({source:{sports:v,profile:p},body,list,nav,note,button,el,go,send,redisplay,refresh}){
    const img=(src,cls)=>{const item=el('img',null,cls);item.src=src+'.svg';item.alt='';return item;};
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
    if(v.team){
      panel='home';answers=[];
      const {id,name}=v.teams.find(row=>row.id===v.team);
      renderRoster(id);
      const wearing=p.outfit?.hat===id;
      note(body?'欢迎加入'+name+'！队帽已在公民背包里。':name+' · '+(wearing?'你已经戴好了队帽。':'去背包戴上队帽，和队友一起出发吧！'));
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
      button(nav,'刷新人数',refresh,'quiet');
    }
    button(nav,'返回场景',()=>go(),'quiet');
    function sendJoin(){return send({action:'join',ticket:v.ticket,answers:[...answers]});}
  }
  root.BoxCounter({path:'/api/sports',verify,draw,watch:p=>[p.outfit?.hat,p.inventory?.caps]});
})(window);
