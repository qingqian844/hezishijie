/* Local playable completion: the source site's Zuma endpoint is an unavailable placeholder. */
(function(root){
  const GAP=33,R=15,COLORS=['#fa614a','#40bce5','#70c855','#ffd651','#c789ec'];
  function path(){let p=[],d=0;for(let i=0;i<=700;i++){let t=i/700,a=-Math.PI*.4+t*Math.PI*3.1,rx=440-260*t,ry=260-135*t,x=512+Math.cos(a)*rx,y=320+Math.sin(a)*ry;if(p.length)d+=Math.hypot(x-p.at(-1).x,y-p.at(-1).y);p.push({x,y,d});}return p;}
  const PATH=path();
  function at(s){s=Math.max(0,Math.min(PATH.at(-1).d,s));let lo=0,hi=PATH.length-1;while(lo+1<hi){let m=(lo+hi)>>1;if(PATH[m].d<s)lo=m;else hi=m;}let a=PATH[lo],b=PATH[hi],t=(s-a.d)/(b.d-a.d||1);return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};}
  class Game{
    constructor(random=Math.random){this.random=random;this.restart(1);}
    choose(){const a=[...new Set(this.chain||[0,1,2,3])];return a[Math.floor(this.random()*a.length)]??0;}
    // 第 11 关仍留有五秒路程。再提高起点会让后续关卡出生在漩涡里。
    // 此后沿用这段初始距离和速度，球数和通关加分仍随实际关数变化。
    restart(level=1){
      this.level=level;
      const pace=Math.min(11,level);
      this.speed=13+pace*3;
      this.head=GAP*(24+pace*4);
      this.chain=[];
      this.score=0;this.combo=0;this.state='playing';this.bullets=[];this.effects=[];this.elapsed=0;this.cooldown=0;let count=30+level*6;for(let i=0;i<count;i++){let c=Math.floor(this.random()*Math.min(5,3+level));if(i>1&&this.chain[i-1]===c&&this.chain[i-2]===c)c=(c+1)%Math.min(5,3+level);this.chain.push(c);}this.current=this.choose();this.next=this.choose();}
    swap(){if(this.state!=='playing')return;[this.current,this.next]=[this.next,this.current];}
    shoot(x,y){if(this.state!=='playing'||this.cooldown>0)return false;let dx=x-512,dy=y-320,l=Math.hypot(dx,dy);if(l<10)return false;this.bullets.push({x:512,y:320,vx:dx/l*720,vy:dy/l*720,color:this.current});this.current=this.next;this.next=this.choose();this.cooldown=.2;return true;}
    removeMatches(index,multiplier=1){if(index<0||index>=this.chain.length)return 0;let a=index,b=index,c=this.chain[index];while(a>0&&this.chain[a-1]===c)a--;while(b<this.chain.length-1&&this.chain[b+1]===c)b++;if(b-a+1<3)return 0;let n=b-a+1;for(let i=a;i<=b;i++)this.effects.push({...at(this.head-i*GAP),color:c,t:.5});this.chain.splice(a,n);this.score+=n*10*multiplier;this.combo=multiplier;this.head=Math.max(0,this.head-n*GAP*.55);if(!this.chain.length){this.score+=100*this.level;this.state='won';return n;}if(a>0&&a<this.chain.length&&this.chain[a-1]===this.chain[a])return n+this.removeMatches(a,multiplier+1);return n;}
    insert(index,color){this.chain.splice(index,0,color);this.head+=GAP*.45;this.combo=0;this.removeMatches(index);}
    update(dt){if(this.state!=='playing')return;dt=Math.min(dt,.05);this.elapsed+=dt;this.cooldown=Math.max(0,this.cooldown-dt);this.head+=this.speed*dt;if(this.head>=PATH.at(-1).d){this.state='lost';this.bullets=[];return;}
      for(let n=this.bullets.length-1;n>=0;n--){const b=this.bullets[n];b.x+=b.vx*dt;b.y+=b.vy*dt;let hit=-1,best=Infinity;for(let i=0;i<this.chain.length;i++){let s=this.head-i*GAP;if(s<0)continue;let p=at(s),d=Math.hypot(p.x-b.x,p.y-b.y);if(d<R*2&&d<best){hit=i;best=d;}}if(hit>=0){let p=at(this.head-hit*GAP),prev=at(this.head-hit*GAP+4);let before=(b.x-p.x)*(prev.x-p.x)+(b.y-p.y)*(prev.y-p.y)>0;this.insert(before?hit:hit+1,b.color);this.bullets.splice(n,1);}else if(b.x<-30||b.x>1054||b.y<-30||b.y>660)this.bullets.splice(n,1);}
      this.effects.forEach(e=>e.t-=dt);this.effects=this.effects.filter(e=>e.t>0);
    }
  }
  root.BoxZuma={Game,at,path:PATH,GAP,R,COLORS};if(typeof module!=='undefined')module.exports=root.BoxZuma;
})(typeof window!=='undefined'?window:globalThis);
