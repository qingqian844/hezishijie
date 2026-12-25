(function(root){
  'use strict';
  const pieces=['五彩环圆桌','五彩环软凳','五彩环落地灯'];
  const ids=pieces.map((_,i)=>'3002000'+(i+1));
  function verify({profile:p,summer:v,receipt:r,replayed},body,same){
    const book=v?.books?.gala,saved=p.summerStories?.gala,rows=p.inventory.furniture;
    if(!same(v)||v.scene!=='square'||!book||typeof book.stationOnly!=='boolean'||!Array.isArray(rows)||![0,1].includes(book.step)||
        book.done!==(book.step===1)||book.marks!==0||book.step!==(saved?.step??0)||
        (saved?.marks??0)!==0||typeof book.ticket!=='string'||!/^[a-f0-9]{32}$/.test(book.ticket)||
        book.done&&!ids.every(id=>rows.some(row=>row?.[0]===id)))return false;
    if(!body)return !r;
    const rewards=r?.reward?.furniture;
    return typeof replayed==='boolean'&&book.done&&r.story==='gala'&&r.ticket===body.ticket&&
      r.after===book.ticket&&r.after!==r.ticket&&r.changed===true&&r.step===1&&r.marks===0&&
      Array.isArray(rewards)&&new Set(rewards).size===rewards.length&&rewards.every(id=>ids.includes(id));
  }
  function draw({source:{summer:v,profile:p},list,nav,note,el,button,go,send}){
    const {ticket,done,stationOnly}=v.books.gala;
    const top=el('header'),host=el('img');
    host.src='../../map/npc/yambean.png';host.alt='地瓜';
    top.append(host,el('b',done?'地瓜：圆桌配软凳，再点亮一盏星星灯。快回小家摆好，请朋友们来坐坐吧！':
      '地瓜：五彩环又亮啦！市长托我做了这套家具，送给每位小盒子。'));
    list.append(top);
    pieces.forEach((name,i)=>{
      const tile=el('article'),img=el('img');
      img.src='../../life/showroom/gala-'+(i+1)+'.svg';img.alt='';
      tile.append(img,el('b',name));
      if(p.inventory.furniture.some(row=>row?.[0]===ids[i]))tile.append(el('span','已拥有'));
      list.append(tile);
    });
    if(done){
      note('已收入小家仓库 · 选好位置再点「放在这里」，也可以随时移动、转向或收回。');
      button(nav,'回小家摆放',()=>go('home','gala',true),'accept');
    }else if(stationOnly){
      note('这三件和座钟、地毯在中央车站每天领一件。仓库已经有的会跳过。');
    }else{
      note('广场保留本机旧版三件套。也可以去中央车站每天领一件，共五件。');
      button(nav,'免费领取一套',()=>send({story:'gala',action:'unpack',ticket}),'accept');
    }
    button(nav,'去中央车站',()=>go('station','gala',true),stationOnly?'accept':'quiet');
    button(nav,'返回广场',()=>go(),'quiet');
  }
  root.BoxCounter({path:'/api/summer',draw,verify,watch:p=>[p.summerStories?.gala,p.inventory?.furniture]});
})(window);
