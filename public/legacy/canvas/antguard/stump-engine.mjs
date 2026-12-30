// 2010 guide (5068, 17587): separate strike and step controls, one quota
// per room, green termite energy and red hero energy. All sizes, speeds,
// health values and layouts below are local. No score or wallet traffic.
export const HZ=60;
export const FLOORS=[506,358,210];
export const STEP_LIFE=300;
const plans=[
  {name:'树根门厅',decks:[[15,1009],[241,920],[322,786]],
    nests:[[0,456,2],[1,724,2],[2,530,3]]},
  {name:'空心木廊',decks:[[15,1009],[100,810],[242,720]],
    nests:[[0,462,2],[0,838,3],[1,397,3],[2,594,3]]},
  {name:'年轮深处',decks:[[15,1009],[175,940],[303,830]],
    nests:[[0,431,3],[0,819,3],[1,391,3],[1,788,3],[2,552,4]]}
];
export const ROOMS=plans.length;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const distance=(a,b)=>Math.abs(a.x-b.x);

export function room(index=0){
  if(!Number.isInteger(index)||index<0||index>=ROOMS)throw RangeError('没有这一层树洞');
  const {name,decks,nests}=plans[index];
  return {
    index,name,decks,frame:0,phase:'play',flashes:[],step:null,notice:null,quota:nests.length,cleared:0,
    hero:{x:124,y:FLOORS[0],floor:0,face:1,vx:0,vy:0,energy:100,walk:0,
      hurt:0,swing:0,stun:0,air:null},
    ants:nests.map(([floor,x,hp],i)=>({floor,x,nest:x,y:FLOORS[floor],hp,max:hp,
      id:i,face:-1,walk:0,stun:0,wind:0,bite:0,rest:0}))
  };
}
export function buildZone(s){
  const level=s.hero.floor;
  if(level===s.decks.length-1)return null;
  const lower=s.decks[level],upper=s.decks[level+1];
  return [Math.max(lower[0],upper[0])+36,Math.min(lower[1],upper[1])-36];
}
export function hint(s){
  if(s.phase==='won')return '三关都守住了！';
  if(s.phase==='cleared')return '本关白蚁已清空';
  if(s.phase==='lost')return '体力耗尽，休息一下';
  const p=s.hero;
  if(s.notice&&s.notice.until>s.frame)return s.notice.text;
  if(p.air?.kind==='climb')return '沿台阶往上！';
  if(s.step&&s.step.floor===p.floor){
    return distance(s.step,p)<=62?'按 ↑ 登上木台':'回到发光的台阶旁';
  }
  if(s.ants.some(a=>a.hp&&a.floor===p.floor)){
    if(s.ants.some(a=>a.floor===p.floor&&a.wind>0))return '当心红光，后退或跳起！';
    const ahead=s.ants.some(a=>a.hp&&a.floor===p.floor&&(a.x-p.x)*p.face>=-19);
    if(!ahead)return p.face>0?'白蚁在左侧，向左转身':'白蚁在右侧，向右转身';
    return '靠近白蚁，朝它挥锤';
  }
  if(!s.ants.some(a=>a.hp&&a.floor>p.floor))return '走出木台边缘，回下层找白蚁';
  const range=buildZone(s);
  if(p.x<range[0])return '向右到金色刻线内搭台阶';
  if(p.x>range[1])return '向左到金色刻线内搭台阶';
  return '按 S 搭台阶，再按 ↑ 登上去';
}
function say(s,text,frames=88){
  s.notice={text,until:s.frame+frames};
}
function flash(s,x,y,type,span=24){
  s.flashes.push({x,y,type,span,life:span});
}
function build(s){
  const p=s.hero,range=buildZone(s);
  if(!range)return say(s,'这里已经是顶层了');
  if(p.x<range[0]||p.x>range[1]){
    return say(s,(p.x<range[0]?'向右':'向左')+'走进金色刻线，再搭台阶');
  }
  s.step={x:p.x,floor:p.floor,life:STEP_LIFE};
  s.notice=null;
  flash(s,p.x,p.y-54,'build',18);
}
function takeOff(s){
  const p=s.hero,b=s.step;
  if(b&&p.floor===b.floor&&distance(p,b)<=62){
    p.air={kind:'climb',fromX:p.x,toX:b.x,from:p.floor,frame:0};
    p.vx=0;p.swing=0;s.step=null;s.notice=null;
    return;
  }
  p.air={kind:'hop'};
  p.vy=p.floor===2?-7.15:-8.4;
}
function move(s,controls){
  const p=s.hero;
  if(p.air?.kind==='climb'){
    const a=p.air,f=++a.frame;
    const n=Math.min(f/32,1);
    p.x=a.fromX+(a.toX-a.fromX)*Math.min(n*2,1);
    // Two spring-assisted arcs, one to the temporary step and one to the deck.
    const u=f<=16?f/16:(f-16)/16;
    p.y=FLOORS[a.from]-148*n-72*u*(1-u);
    if(f>=32){
      p.floor=a.from+1;p.y=FLOORS[p.floor];p.air=null;p.vy=0;
      flash(s,p.x,p.y,'land',15);
    }
    return;
  }
  if(!p.stun&&!p.air){
    if(controls.step)build(s);
    if(controls.up)takeOff(s);
    if(p.air?.kind==='climb')return;
  }
  const dir=Number(Boolean(controls.right))-Number(Boolean(controls.left));
  if(!p.stun){
    if(dir&&p.swing<19)p.face=dir;
    const speed=p.swing?2.3:4.35;
    p.vx+=clamp(dir*speed-p.vx,-.82,.82);
    if(!dir&&Math.abs(p.vx)<.5)p.vx=0;
    if(controls.hit&&!p.swing&&p.air?.kind!=='fall'){p.swing=25;s.notice=null;}
  }else{p.vx*=.84;p.stun--;}
  p.x=clamp(p.x+p.vx,40,984);
  p.walk+=Math.abs(p.vx)*.048;
  const [l,r]=s.decks[p.floor];
  if(!p.air&&p.floor&&(p.x<l||p.x>r)){
    p.air={kind:'fall'};p.vy=0;
  }
  if(p.air){
    p.vy+=.49;p.y+=p.vy;
    if(p.vy<0)return;
    for(let at=p.floor;at>=0;at--){
      const [a,b]=s.decks[at];
      if(p.x<a||p.x>b||p.y<FLOORS[at]||p.y-p.vy>FLOORS[at])continue;
      p.floor=at;p.air=null;p.y=FLOORS[at];p.vy=0;
      flash(s,p.x,p.y,'land',12);break;
    }
  }
}

function strike(s){
  const p=s.hero;
  if(p.swing!==19)return;
  let landed=false;
  for(const a of s.ants){
    const ahead=(a.x-p.x)*p.face;
    if(!a.hp||p.floor!==a.floor||ahead< -19||ahead>111||Math.abs(p.y-a.y)>45)continue;
    landed=true;
    a.hp--;
    a.stun=14;a.wind=0;a.bite=0;
    const [l,r]=s.decks[a.floor];
    a.x=clamp(a.x+p.face*12,l+26,r-26);
    flash(s,a.x,a.y-28,a.hp?'hit':'star',a.hp?15:29);
    if(a.hp===0)s.cleared++;
  }
  if(landed)s.notice=null;
  if(s.cleared===s.quota)s.phase=s.index===ROOMS-1?'won':'cleared';
}

function approach(s,a){
  if(!a.hp)return;
  if(a.stun){a.stun--;return;}
  const p=s.hero,[l,r]=s.decks[a.floor];
  const dist=distance(p,a);
  if(a.wind){
    if(--a.wind===0)a.bite=13;
    return;
  }
  if(a.bite){
    a.x=clamp(a.x+3.4*a.face,l+26,r-26);
    if(!p.hurt&&p.floor===a.floor&&Math.abs(p.y-a.y)<44&&distance(p,a)<53&&p.air?.kind!=='climb'){
      p.energy=Math.max(0,p.energy-20);
      p.stun=11;p.hurt=72;p.swing=0;
      p.vx=(p.x>=a.x?1:-1)*5;
      flash(s,p.x,p.y-43,'hurt',20);
      if(!p.energy){s.phase='lost';return;}
    }
    if(--a.bite===0)a.rest=45;
    return;
  }
  if(a.rest){a.rest--;return;}
  const near=p.floor===a.floor&&dist<220&&p.air?.kind!=='climb';
  if(near){
    a.face=p.x<a.x?-1:1;
    if(dist<74){a.wind=34-s.index*4;return;}
  }else{
    if(a.x<Math.max(l+28,a.nest-68))a.face=1;
    if(a.x>Math.min(r-28,a.nest+68))a.face=-1;
  }
  const speed=near?1.4+s.index*.26:.68;
  a.x=clamp(a.x+a.face*speed,l+26,r-26);
  a.walk+=speed*.115;
}

// left/right and hit are held. step/up are consumed on the next simulation tick.
export function tick(s,controls={}){
  if(s.phase!=='play')return;
  s.frame++;
  for(const f of s.flashes)f.life--;
  if(s.flashes.length)s.flashes=s.flashes.filter(f=>f.life>0);
  if(s.step&&--s.step.life<=0)s.step=null;
  const p=s.hero;
  if(p.hurt)p.hurt--;
  if(p.swing)p.swing--;
  move(s,controls);
  strike(s);
  if(s.phase!=='play')return;
  for(const a of s.ants){
    approach(s,a);
    if(s.phase!=='play')break;
  }
}
