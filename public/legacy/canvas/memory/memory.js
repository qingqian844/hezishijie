(function(root){
  'use strict';
  const ids=['1','square','coffee','7','6'],names=['中央车站','盒子广场','咖啡馆','干巴巴湿地','吐哈拉沙漠'];
  const token=t=>typeof t==='string'&&/^[0-9a-f]{32}$/.test(t);
  const subset=(a,b)=>Array.isArray(a)&&a.every(x=>b.includes(x))&&new Set(a).size===a.length;
  const cardCount=items=>items.reduce((sum,r)=>{
    if(!Array.isArray(r)||String(r[1])!=='12137')return sum;
    return sum+(r[3]===undefined?1:Number.isSafeInteger(r[3])&&r[3]>0&&r[3]<=1000000?r[3]:0);
  },0);
  function verify({profile:p,sun:s,receipt:r,replayed},body,same){
    if(!same(s)||!token(s.ticket)||!Array.isArray(p.inventory.caps)||s.price!==3000||
      !subset(s.visited,ids)||!subset(s.today,s.visited)||s.cards!==cardCount(p.inventory.items)||
      !Array.isArray(s.ranks)||s.ranks.length>10||
      s.ranks.some(row=>!row||typeof row.name!=='string'||typeof row.mine!=='boolean'||
        !Number.isInteger(row.score)||row.score<1||row.score>5))return false;
    const cap=p.inventory.caps.find(x=>String(x?.[0])==='10122');
    const gear=!cap?'none':cap[0]==='10122'&&cap[4]==='memory-loan-v1'?'loan':'owned';
    if(s.gear!==gear||s.expires!==(gear==='loan'?cap[3]:null)||
      s.worn!==(!!cap&&p.outfit?.hat==='10122')||s.awarded!==(s.visited.length===ids.length))return false;
    if(s.worn&&ids.includes(s.scene)&&!s.today.includes(s.scene)){
      if(!subset(s.order,[0,1,2,3,4])||s.order.length!==3+Math.floor(ids.indexOf(s.scene)/2))return false;
    }else if(s.order!==null)return false;
    if(!body)return !r;
    if(typeof replayed!=='boolean'||r.ticket!==body.ticket||r.after!==s.ticket||
      typeof r.changed!=='boolean'||!s.worn)return false;
    if(body.action==='catch')return s.today.includes(s.scene)&&r.order?.join()===body.order.join()&&
      (!r.changed||s.cards===1&&s.awarded);
    return r.changed&&(body.action==='equip'||gear===(body.action==='borrow'?'loan':'owned'));
  }
  function draw({source,scene,list,nav,el,button,note,go,send,refresh,check,$}){
    const {sun:s,profile:p,receipt:r}=source;
    const title=$('title'),here=ids.indexOf(scene);
    const tag=(action)=>({action,ticket:s.ticket});
    const thumb=i=>{
      const image=el('img');image.src='/map/'+ids[i]+'.jpg';image.alt='';return image;
    };
    const backdrop=(text,cls)=>{title.textContent=text;list.replaceChildren();nav.replaceChildren();list.className=cls;list.scrollTop=0;};
    const back=()=>button(nav,'返回旅行册',()=>home(false),'quiet');
    const exchange=()=>{
      const held=p.inventory.medals?.some?.(m=>String(Array.isArray(m)?m[0]:m)==='50008');
      button(nav,s.cards&&!held?'兑换记忆勋章':'回荣誉墙',()=>go('wall','memory'),s.cards&&!held?'accept':'quiet');
    };
    function ranks(){
      backdrop('捕捉记忆榜','ranking');
      list.append(el('h2',String(s.server).padStart(3,'0')+' 号站台 · 今日前十'));
      if(!s.ranks.length)list.append(el('p','今天还没有人捕捉到小太阳，戴上收集器来试试吧！','blank'));
      s.ranks.forEach((row,i)=>{
        const card=el('div',null,row.mine?'my-score':'score');
        card.append(el('b',String(i+1)),el('strong',row.name+(row.mine?'（我）':'')),el('span',row.score+' 颗'));list.append(card);
      });
      note('按在本站台捕捉到的数量排列，同分先到先得。\n今天共收集 '+s.today.length+' 颗。换站台不会重置已捕捉的地点。');
      back();button(nav,'刷新榜单',()=>{ranking=true;refresh();});
    }
    function play(){
      const target=s.order,chosen=[];
      backdrop('记住这些地方','round');
      const frames=el('div',null,'frames');
      target.forEach((i,k)=>{
        const picture=el('figure');picture.append(thumb(i),el('figcaption',(k+1)+' · '+names[i]));frames.append(picture);
      });
      list.append(frames);
      note('从左到右记住 '+target.length+' 个画面，准备好再点「记住了」。\n不计时，答错也不会消耗盒币。');
      back();button(nav,'记住了',choose,'accept');
      function choose(){
        backdrop('刚才的画面是什么顺序？','round');
        const slots=el('div',null,'slots'),options=el('div',null,'options');
        for(let k=0;k<target.length;k++){
          const place=el('div',null,k<chosen.length?'filled':'empty');
          if(k<chosen.length)place.append(thumb(chosen[k]),el('span',names[chosen[k]]));
          else place.append(el('span',String(k+1)));
          slots.append(place);
        }
        names.forEach((name,i)=>{
          const b=button(options,name,()=>{chosen.push(i);choose();},'pick',chosen.includes(i)||chosen.length===target.length);
          b.setAttribute('aria-label',name);b.append(thumb(i));
        });
        list.append(slots,options);
        note('照着刚才的顺序选画面。  '+chosen.length+' / '+target.length+'\n选错可以退一步，也可以重新看一遍。');
        back();button(nav,'再看一遍',play,'quiet');
        button(nav,'退一步',()=>{chosen.pop();choose();},'',!chosen.length);
        button(nav,'交给小太阳',()=>{
          if(chosen.join()!==target.join()){note('顺序不太对哦。可以退一步，或者再看一遍。',true);return;}
          send({...tag('catch'),order:chosen.slice()});
        },'accept',chosen.length!==target.length);
      }
    }
    function home(feedback){
      backdrop('捕捉记忆 · 旅行册','album');
      const gear=el('div',null,'gear'),image=el('div',null,'hat'),intro=el('div',null,'intro');
      const status=s.gear==='loan'?'免费借戴至 '+new Date(s.expires).toLocaleTimeString('zh-CN',{hour12:false}):
        s.gear==='owned'?'已永久收藏':'可免费借戴 30 分钟';
      intro.append(el('h2','记忆收集器 · '+(s.worn?'已戴上':s.gear==='none'?'未领取':'未佩戴')),
        el('p',status+'　｜　余额 '+p.coins+' 盒币'));
      gear.append(image,intro);
      if(!s.worn){
        const free=s.gear==='none';
        button(gear,free?'免费借戴':'重新戴上',()=>check(
          free?'免费借用记忆收集器 30 分钟并戴上吗？':'要戴上背包中的记忆收集器吗？',
          tag(free?'borrow':'equip'),'替换当前装扮；不扣盒币，不会移除其他盒帽。'),'accept');
      }
      if(s.gear!=='owned')button(gear,'永久收藏',()=>check(
        '花 3000 盒币永久收藏记忆收集器并戴上？\n确认后还剩 '+(p.coins-s.price)+' 盒币。',tag('buy'),
        '确认才扣款。永久收藏不用于交易，免费借戴也可以完成活动。'),'quiet',p.coins<s.price);
      const track=el('div',null,'route');
      names.forEach((name,i)=>{
        const id=ids[i],now=i===here,today=s.today.includes(id),done=s.visited.includes(id);
        const place=el('article',null,now?'here':'stop');
        place.append(thumb(i),el('h3',name),el('span',today?'今日已收集':done?'足迹已点亮':'等待捕捉',today?'lit':''));
        if(now&&s.order)button(place,'开始捕捉',play,'accept');
        else if(now)place.append(el('b','你在这里'));
        else button(place,'前往'+name,()=>go(id,'memory'),'travel',!s.worn);
        track.append(place);
      });
      const bar=el('div',null,'bar');
      bar.append(el('strong','我的足迹　'+s.visited.length+' / 5'),
        el('b','今日小太阳　'+s.today.length+' 颗'),el('b','勋章兑换卡　'+s.cards+' 张'));
      list.append(gear,track,bar);
      const first=feedback&&r?(source.replayed?'已核对收据。':'')+
        (r.action==='catch'?'收到了'+names[here]+'的记忆小太阳！'+(r.changed?' 勋章兑换卡已放入背包。':''):
          r.action==='buy'?'已扣 3000 盒币，永久收藏并戴上了。':'已戴好记忆收集器，不扣盒币。'):'';
      note((first||'戴上记忆收集器，到图中的地方点会发光的小太阳。')+'\n'+
        (s.cards?'可以到荣誉墙用一张卡兑换记忆勋章。':s.order?'点击「开始捕捉」记住画面，再按顺序选出来。':
        !s.worn?'免费借戴也能收集，不用购买。':s.today.length===ids.length?'今天五地已集齐，明天再来吧。':'选一个今天还没有收集过的地点，继续出发。'));
      button(nav,'关闭',()=>go(),'quiet');exchange();button(nav,'捕捉记忆榜',ranks);
      button(nav,'刷新旅行册',()=>refresh(),'quiet');
    }
    if(ranking){ranking=false;ranks();}else home(true);
  }
  let ranking=false;
  root.BoxCounter({path:'/api/memory',verify,draw,changes:data=>data.receipt.changed,
    watch:p=>[p.coins,p.outfit?.hat,p.inventory?.caps?.find(r=>r[0]==='10122'),p.inventory?.medals,cardCount(p.inventory?.items||[])]});
})(window);
