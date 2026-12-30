import {WINDOW,COUNT} from './beats.mjs?v=video-754';

// 绳底经过脚边，比最佳起跳时刻晚半个滞空期。
const full=Math.PI*2;
function swing(beats,ms){
  const foot=ms-WINDOW,index=beats.findIndex(t=>t>=foot);
  if(index===0)return -Math.min(1,(beats[0]-foot)/1140)*full;
  const k=index<0?COUNT-1:index;
  return (foot-beats[k])/(beats[k]-beats[k-1])*full;
}
function arc(c,x,y,rx,ry,color){
  c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,full);c.fill();
}
function cord(c,x,y,angle,rise){
  const a=Math.cos(angle),z=Math.sin(angle),w=155-z*16,reach=y+a*(a>0?102+rise:163)+z*29;
  c.lineCap='round';c.lineJoin='round';
  c.beginPath();c.moveTo(x-88,y);c.bezierCurveTo(x-w-62,y+a*16,x-w,reach,x,reach);
  c.bezierCurveTo(x+w,reach,x+w+62,y+a*16,x+88,y);
  c.lineWidth=11;c.strokeStyle='#6e321a';c.stroke();
  c.lineWidth=6;c.strokeStyle='#fa7135';c.stroke();
  c.setLineDash([13,13]);c.strokeStyle='#fff3a3';c.stroke();c.setLineDash([]);
}
function sticks(c,x,y,a){
  c.lineCap='round';
  for(const sign of [-1,1]){
    c.beginPath();c.moveTo(x+sign*83,y+4);c.lineTo(x+sign*100,y+8*Math.sin(a));
    c.lineWidth=14;c.strokeStyle='#532d18';c.stroke();
    c.lineWidth=8;c.strokeStyle='#f7bc32';c.stroke();
  }
}
export function stage(doc){
  const q=id=>doc.getElementById(id);
  const pond=q('pond').getContext('2d'),lane=q('lane').getContext('2d'),frog=q('actor');
  const note=q('cue'),score=q('score'),line=q('progress'),guide=q('guide'),jump=q('jump');
  const marks=Array.from({length:COUNT},()=>q('markers').appendChild(doc.createElement('i')));
  const reduced=doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function paint(angle,rise){
    const c=pond,x=512,y=399-rise,hand=y-88;
    c.clearRect(0,0,1024,450);arc(c,x,395,96-rise*.3,16,'#527c27a1');
    const front=Math.sin(angle)>=0;
    if(!front)cord(c,x,hand,angle,rise);
    if(frog.complete&&frog.naturalWidth)c.drawImage(frog,x-101,y-191,202,191);
    if(front)cord(c,x,hand,angle,rise);
    sticks(c,x,hand,angle);
  }
  function board(list,current){
    for(let i=0;i<COUNT;i++){
      const cls=list?.[i]>=0?'hit':i<current?'miss':i===current?'now':'';
      if(marks[i].className!==cls)marks[i].className=cls;
    }
  }
  function track(ms,beats,lit){
    const c=lane;
    c.clearRect(0,0,470,64);c.lineCap='round';c.beginPath();c.moveTo(16,32);c.lineTo(454,32);
    c.strokeStyle='#0c312f';c.lineWidth=21;c.stroke();
    c.strokeStyle='#519888';c.lineWidth=14;c.stroke();
    const center=132,speed=.246,r=WINDOW*speed;
    c.strokeStyle=lit?'#fff9aa':'#ffc330';c.lineWidth=6;
    c.beginPath();c.roundRect(center-r,7,r*2,50,20);c.stroke();
    c.fillStyle=lit?'#ffe36581':'#ffbd2036';c.fill();
    for(const beat of beats){
      const x=center+(beat-ms)*speed;
      if(x<-16||x>486)continue;
      arc(c,x,32,18,18,'#663719');
      arc(c,x,32,14,14,Math.abs(ms-beat)<=WINDOW?'#fffa89':'#ff944f');
      arc(c,x-4,27,5,5,'#fffcd1');
    }
    c.fillStyle='#ffdb65';c.beginPath();c.moveTo(center-10,0);c.lineTo(center+10,0);c.lineTo(center,10);c.fill();
  }
  function idle(result){
    paint(-2.66,0);note.hidden=true;score.textContent=result?.score??0;
    line.textContent=result?'跳对 '+result.hits+' 次 · 共 24 拍':'24 拍里跳对 20 次';
    board(result?.marks,result?COUNT:-1);
  }
  function tick(ms,beats,progress,pressed){
    const elapsed=ms-(pressed?.at??-9999),p=Math.min(1,Math.max(0,elapsed/(2*WINDOW)));
    const height=4*p*(1-p)*(reduced?46:107);
    const at=beats.findIndex(t=>t+WINDOW>=ms),up=at<0?COUNT:at;
    const open=at>=0&&ms>=beats[at]-WINDOW&&progress.marks[at]<0;
    paint(ms<1720?-2.66:swing(beats,ms),height);
    track(ms,beats,open);board(progress.marks,up);
    score.textContent=progress.score;
    line.textContent='第 '+Math.min(up+1,COUNT)+' / 24 拍　跳对 '+progress.hits+' 次';
    note.hidden=false;note.dataset.on=jump.dataset.on=open?'yes':'no';
    note.textContent=open?'跳！':elapsed<440?(pressed.hit?'+50':'错拍了'):ms<2755?Math.ceil((3000-ms)/1000):'';
    guide.textContent=up===COUNT?'本局结束':open?'现在跳！':up>=16?'最后八拍，稳住！':up>=8?'加快啦，看好黄圈':'光球进黄圈，按空格或点跳';
  }
  return {idle,tick};
}
