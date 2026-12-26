// 从剧场图集逐格取图。布景 600 × 400，角色 320 × 320。台词框跟随角色站位。
(function(root){
 'use strict';
 const load=file=>new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>resolve(img);img.onerror=()=>reject(Error('请重新加载舞台图。'));
  img.src='../life/theater-'+file+'.png';
 });
 let images;
 function ready(){
  if(!images)images=Promise.all([load('stages'),load('roles')]).catch(e=>{images=null;throw e;});
  return images;
 }
 function wrapSpeech(ctx,value){
  // 在最少的行数里均衡行长，尽量在标点之后换行，避免句号孤零零掉到下一行。
  const chars=Array.from(value),width=[0],cost=[0],rows=[[]];
  for(const ch of chars)width.push(width.at(-1)+ctx.measureText(ch).width);
  for(let end=1;end<=chars.length;end++){
   cost[end]=Infinity;
   for(let i=end-1;i>=0;i--){
    const w=width[end]-width[i];
    if(w>342&&i<end-1)break;
    const bad=i&&(/[，。！？、：；”’）》…,.!?]/.test(chars[i])||/[“‘（《]/.test(chars[i-1]));
    const pause=/[，。！？、：；…,.!?]/.test(chars[end-1]);
    const score=cost[i]+1000000+w*w+(bad?180000:0)-(pause?9000:0);
    if(score<cost[end]){
     cost[end]=score;
     rows[end]=[...rows[i],chars.slice(i,end).join('')];
    }
   }
  }
  return rows.at(-1);
 }
 function draw(canvas,[stages,roles],cup,script,index,{show=true}={}){
  const ctx=canvas.getContext('2d'),cue=script.lines[index];
  const backdrop=cup.sets.find(row=>row.sceneId===cue.sceneId);
  const cast=script.cast.map(id=>cup.roles.find(row=>row.id===id));
  const focus=cast.findIndex(row=>row.id===cue.roleId);
  const font=(size,bold=true)=>{ctx.font=(bold?'bold ':'')+size+'px "PingFang SC","Microsoft YaHei",sans-serif';};
  const box=(x,y,w,h,r,fill,stroke,width=2)=>{
   ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();
   if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  };
  const ink=(s,x,y,color,w)=>{ctx.fillStyle=color;ctx.fillText(s,x,y,w);};
  const oval=(x,y,rx,ry,color)=>{
   ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
  };
  ctx.save();ctx.scale(canvas.width/600,canvas.height/400);
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
  const art=backdrop.artIndex;
  ctx.clearRect(0,0,600,400);
  ctx.drawImage(stages,art%4*600,Math.floor(art/4)*400,600,400,0,0,600,400);
  const title=script.title.trim()||'未命名的剧本';
  font(19);
  const w=Math.min(402,68+ctx.measureText(title).width);
  box(300-w/2,11,w,36,18,'#7c2618','#ffdc85',2.5);
  ink('《'+title+'》',300,30,'#fff2bd',w-20);
  const pos=i=>98+i*101;
  const x=pos(focus);
  const light=ctx.createLinearGradient(0,135,0,335);
  light.addColorStop(0,'rgba(255,249,176,0)');light.addColorStop(1,'rgba(255,249,176,.7)');
  ctx.beginPath();ctx.moveTo(x-29,127);ctx.lineTo(x+29,127);ctx.lineTo(x+64,334);
  ctx.lineTo(x-64,334);ctx.closePath();ctx.fillStyle=light;ctx.fill();
  cast.forEach((role,i)=>{
   const selected=focus===i,cx=pos(i),n=role.artIndex,size=selected?120:96;
   if(selected)oval(cx,332,60,11,'rgba(255,253,164,.85)');
   oval(cx,332,27,5,'rgba(58,12,5,.35)');
   ctx.drawImage(roles,n%5*320,Math.floor(n/5)*320,320,320,cx-size/2,342-size,size,size);
   box(cx-39,346,78,28,14,selected?'#ffe36e':'#67271f',selected?'#8b421c':'#f4bd67');
   font(16);ink(role.name,cx,361,selected?'#672416':'#fff3c9',69);
  });
  const speaker=cast[focus].name;
  if(show&&cue.text.trim()){
   font(21,true);
   const lines=wrapSpeech(ctx,cue.text.trim());
   const width=Math.min(394,Math.max(160,42+Math.max(...lines.map(t=>ctx.measureText(t).width))));
   const left=Math.max(58,Math.min(542-width,x-width/2)),h=33+lines.length*30,top=181-h;
   box(left,top,width,h,21,'#fffbe8','#712f16',3);
   ctx.beginPath();ctx.moveTo(x-14,180);ctx.lineTo(x,204);ctx.lineTo(x+13,180);
   ctx.fillStyle='#fffbe8';ctx.fill();ctx.stroke();ctx.fillRect(x-13,178,26,4);
   lines.forEach((s,i)=>ink(s,left+width/2,top+18+15+i*30,'#50271a',width-27));
  }
  canvas.setAttribute('aria-label',[title,backdrop.name,speaker,show?cue.text:'等待开场'].join('，'));
  ctx.restore();
 }
 root.CreativeStage={ready,draw};
})(window);
