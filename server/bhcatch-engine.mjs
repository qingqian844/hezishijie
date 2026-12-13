import {BHCATCH_RULES as R,BHCATCH_MATERIALS as M} from './bhcatch-catalog.mjs';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const total=p=>Object.values(p.caught).reduce((a,b)=>a+b,0);
function rand(s){s.seed=(Math.imul(1664525,s.seed)+1013904223)>>>0;return s.seed/4294967296;}
function elem(s,t,kind,x,y){const id=++s.serial;return {id,kind:kind||M[Math.floor(rand(s)*M.length)].id,x:x??(80+rand(s)*864),y:y??(100+rand(s)*330),bornAt:t,dieAt:t+18000+Math.floor(rand(s)*6000)};}
export function bhcatchPlayer(profile,time){return {account:profile.account,name:profile.name,skin:profile.skin,x:512,hp:R.hp,down:false,active:true,heartbeatAt:time,caught:Object.fromEntries(M.map(m=>[m.id,0])),rope:{state:'idle',angle:0,direction:1,length:R.lasso.restLen,x:512,y:R.noseY-R.lasso.restLen,progress:0}};}
export function startBhcatchRound(s,time,roundId){s.phase='play';s.roundId=roundId;s.startedAt=time;s.endsAt=time+R.roundMs;s.lastTick=time;s.spawnAt=time+400;s.meteorAt=time+R.startGap;s.elements=[];s.meteors=[];s.serial=0;
 const active=s.players.filter(p=>p.active);active.forEach((p,i)=>{p.x=active.length===1?512:R.lanes2[i];p.hp=R.hp;p.down=false;p.caught=Object.fromEntries(M.map(m=>[m.id,0]));p.rope={state:'idle',angle:0,direction:1,length:R.lasso.restLen,x:p.x,y:R.noseY-R.lasso.restLen,progress:0};});
 for(let i=0;i<24;i++)s.elements.push(elem(s,time-1100,undefined,100+(i%6)*164+(rand(s)-.5)*30,120+Math.floor(i/6)*90));return s;
}
export function fireBhcatch(s,account){const p=s.players.find(p=>p.account===account&&p.active);if(s.phase!=='play'||!p||p.down||p.rope.state!=='idle')return false;p.rope.state='cast';p.rope.progress=0;return true;}
function reach(p){const a=p.rope.angle,ux=Math.sin(a),uy=-Math.cos(a);let t=R.lasso.ropeMax;if(uy<-.0001)t=Math.min(t,(64-R.noseY)/uy);if(ux>.0001)t=Math.min(t,(1010-p.x)/ux);else if(ux<-.0001)t=Math.min(t,(14-p.x)/ux);return Math.max(R.lasso.restLen,t);}
function point(p){p.rope.x=p.x+Math.sin(p.rope.angle)*p.rope.length;p.rope.y=R.noseY-Math.cos(p.rope.angle)*p.rope.length;}
function segment(px,py,ax,ay,bx,by){const dx=bx-ax,dy=by-ay,q=clamp(((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy||1),0,1);return {distance:Math.hypot(px-(ax+q*dx),py-(ay+q*dy)),q};}
function reel(p,t,duration,carry){p.rope.state='reel';p.rope.from=p.rope.length;p.rope.since=t;p.rope.duration=Math.max(120,duration);p.rope.carry=carry||null;p.rope.progress=0;}
function tick(s,t,dt){
 const elapsed=t-s.startedAt,gap=R.startGap-(R.startGap-R.minGap)*clamp(elapsed/R.rampMs,0,1);s.meteorGap=gap;
 if(t>=s.spawnAt){if(s.elements.length<32)s.elements.push(elem(s,t));s.spawnAt=t+400;}
 if(t>=s.meteorAt){const tier=R.snag[Math.floor(rand(s)*R.snag.length)];s.meteors.push({id:++s.serial,x:40+rand(s)*944,y:40,radius:tier.radius,dmg:tier.dmg,reelMs:tier.sec*1000,vx:(rand(s)-.5)*.075,vy:.10+rand(s)*.11,rotation:rand(s)*6.28});s.meteorAt=t+gap;}
 s.elements=s.elements.filter(e=>e.dieAt>t);s.meteors.forEach(m=>{m.x+=m.vx*dt;m.y+=m.vy*dt;m.rotation+=dt*.0012;});s.meteors=s.meteors.filter(m=>m.y<620&&m.x>-40&&m.x<1064);
 for(const p of s.players){if(!p.active||p.down)continue;const r=p.rope,old={x:r.x,y:r.y};
  if(r.state==='idle'){const lim=R.lasso.swingMax*Math.PI/180;r.angle+=r.direction*R.lasso.swingRate*dt;if(r.angle>lim){r.angle=2*lim-r.angle;r.direction=-1;}if(r.angle< -lim){r.angle=-2*lim-r.angle;r.direction=1;}r.length=R.lasso.restLen;point(p);}
  else if(r.state==='cast'){
   r.length=Math.min(reach(p),r.length+R.lasso.castV*dt);point(p);let hit=null;
   for(const e of s.elements){const q=segment(e.x,e.y,old.x,old.y,r.x,r.y);if(q.distance<=R.hitR&&(!hit||q.q<hit.q))hit={type:'element',object:e,q:q.q};}
   for(const m of s.meteors){const q=segment(m.x,m.y,old.x,old.y,r.x,r.y);if(q.distance<=m.radius+R.lasso.loopR*.6&&(!hit||q.q<hit.q))hit={type:'meteor',object:m,q:q.q};}
   if(hit){const h=hit.object;if(hit.type==='element'){s.elements=s.elements.filter(e=>e.id!==h.id);const duration=M.find(m=>m.id===h.kind).reel*clamp(r.length/R.lasso.ropeMax,.25,1);reel(p,t,duration,{kind:h.kind});}else{s.meteors=s.meteors.filter(m=>m.id!==h.id);reel(p,t,h.reelMs,{radius:h.radius});}}
   else if(r.length>=reach(p)-.01)reel(p,t,R.lasso.emptyReel);
  }else{
   const k=clamp((t-r.since)/r.duration,0,1);r.progress=Math.round(k*100);r.length=r.from+(R.lasso.restLen-r.from)*(r.state==='reel'?1-(1-k)**2:k);point(p);
   if(k>=1){if(r.state==='reel'&&r.carry?.kind&&total(p)<R.cap)p.caught[r.carry.kind]++;r.state='idle';r.carry=null;r.length=R.lasso.restLen;r.progress=0;point(p);}
  }
  if(r.state==='cast'||r.state==='reel')for(const m of s.meteors){const q=segment(m.x,m.y,p.x,R.noseY,r.x,r.y);if(q.q>.08&&q.q<.88&&q.distance<m.radius+3){if(r.carry?.kind)s.elements.push(elem(s,t,r.carry.kind,r.x,r.y));p.hp=Math.max(0,p.hp-m.dmg);p.down=p.hp===0;r.state='cut';r.from=r.length;r.since=t;r.duration=R.lasso.breakMs;r.carry=null;r.progress=0;s.meteors=s.meteors.filter(x=>x.id!==m.id);break;}}
 }
}
export function advanceBhcatch(s,time){if(s.phase!=='play')return s;if(time<s.lastTick)throw new RangeError('bhcatch clock moved backwards');const end=Math.min(time,s.endsAt);while(s.lastTick<end){const dt=Math.min(R.stepMs,end-s.lastTick);s.lastTick+=dt;tick(s,s.lastTick,dt);}if(time>=s.endsAt||s.players.filter(p=>p.active).every(p=>p.down)){s.phase='over';s.endedAt=Math.min(time,s.endsAt);s.reason=time>=s.endsAt?'时间到了':'飞船都损坏了';}return s;}
