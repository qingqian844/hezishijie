// 湿地球场的唯一物理规则。只推进固定帧，不读时钟、账号、网络或钱包。
// 单人模式由浏览器调用；同服赛只在服务器推进，浏览器只收状态和渲染。
export function createPitch(state, {random=Math.random,onKick=()=>{},expire=Infinity}={}) {
  const fps=30, dt=1/fps, duration=state.matchSec*fps, moves=new Map();
  let ball, owner, lastTouch, until, frame=0;

  function reset(kickoffTeam) {
    moves.clear();
    for (const team of ['A', 'B']) state.players.filter(p => p.team === team).forEach((p, i) => {
      p.x = team === 'A' ? 265 + i * 55 : 635 - i * 55;
      p.y = [270, 150, 395][i]; p.theta = team === 'A' ? 0 : Math.PI; p.vx = p.vy = 0;
    });
    ball = { x: 450, y: 270, vx: 0, vy: 0 }; owner = lastTouch = null;
    if (kickoffTeam) { const kicker = state.players.find(p => p.team === kickoffTeam); kicker.x = 450; kicker.y = 270; owner = kicker.uid; lastTouch = kicker; }
    until=frame+12;
  }
  function packet() {
    const round=n=>Math.round(n*100)/100;
    return {t:Math.round(frame*1000/fps),left:Math.ceil(state.left),
      b:[ball.x,ball.y,ball.vx,ball.vy].map(round),
      p:state.players.map(p=>[p.uid,round(p.x),round(p.y),round(p.vx),round(p.vy),round(p.theta),owner===p.uid])};
  }
  function move(uid,dx,dy) {
    if(state.phase!=='play'||!Number.isFinite(dx)||!Number.isFinite(dy)||Math.abs(dx)>1||Math.abs(dy)>1)return;
    if(!state.players.some(p=>p.uid===uid&&!p.ai))return;
    moves.set(uid,{dx,dy,at:frame});
  }
  function kick(p,data) {
    if(state.phase!=='play'||!p||!data)return false;
    if(owner!==p.uid&&(owner!==null||frame<until||Math.hypot(ball.x-p.x,ball.y-p.y)>31))return false;
    const targetX=data.x??(p.x+Math.cos(p.theta)*100),targetY=data.y??(p.y+Math.sin(p.theta)*100);
    if(!Number.isFinite(targetX)||!Number.isFinite(targetY)||Math.abs(targetX)>2000||Math.abs(targetY)>2000)return false;
    const dx=targetX-p.x,dy=targetY-p.y,mag=Math.hypot(dx,dy);
    if(mag<.01||!Number.isFinite(data.power??1))return false;
    const speed=370*Math.max(.42,Math.min(1.15,data.power??1));
    owner = null; lastTouch = p; ball.x = p.x + dx / mag * 25; ball.y = p.y + dy / mag * 25;
    ball.vx = dx / mag * speed; ball.vy = dy / mag * speed; p.theta = Math.atan2(dy, dx);
    until=frame+9;onKick();return true;
  }
  function score(team) {
    state['score' + team]++;
    const by = lastTouch, own = !!by && by.team !== team;
    if (by && !own) by.goals++;
    owner=null;state.phase='goal';
    return {goal:team,by:by?{name:by.name}:null,own,scoreA:state.scoreA,scoreB:state.scoreB,ms:2500};
  }
  function step(tactic) {
    if(state.phase!=='play')return;
    frame++;state.left=Math.max(0,(duration-frame)/fps);
    if(!state.left){
      state.phase='over';
      const win=state.scoreA===state.scoreB?null:state.scoreA>state.scoreB?'A':'B';
      const rows=state.players.map(({name,team,goals})=>({name,team,goals,gain:0}));
      return {over:true,scoreA:state.scoreA,scoreB:state.scoreB,win,rows};
    }
    const possessor = state.players.find(p => p.uid === owner);
    for (const p of state.players) {
      const drive=moves.get(p.uid);
      let dx=0,dy=0;
      if(drive&&frame-drive.at<=expire){dx=drive.dx;dy=drive.dy;}
      if (p.ai) {
        let target = ball;
        const keeper = state.players.find(q => q.ai && q.team === p.team);
        if (owner === p.uid) target = { x: p.team === 'A' ? 830 : 70, y: 270 };
        else if (p === keeper) target = { x: p.team === 'A' ? 112 : 788, y: Math.max(210, Math.min(330, ball.y)) };
        else if (possessor && possessor.team === p.team) {
          const i = state.players.filter(q => q.team === p.team).indexOf(p);
          target = { x: possessor.x + (p.team === 'A' ? 85 : -85), y: 145 + i * 110 };
        } else {
          const nearest = state.players.filter(q => q.team === p.team && q.ai && q !== keeper).sort((a, b) => Math.hypot(a.x - ball.x, a.y - ball.y) - Math.hypot(b.x - ball.x, b.y - ball.y))[0];
          if (nearest !== p) target = { x: (ball.x + (p.team === 'A' ? 145 : 755)) / 2, y: p.uid.charCodeAt(p.uid.length - 1) % 2 ? 175 : 370 };
        }
        if (owner !== p.uid && p !== keeper) {
          const lane = state.players.filter(q => q.team === p.team).indexOf(p);
          if (tactic === 'defend') target = { x: p.team === 'A' ? 210 : 690, y: 120 + lane * 120 };
          else if (tactic === 'spread') target = { x: p.team === 'A' ? 470 : 430, y: lane % 2 ? 90 : 450 };
          else if (tactic === 'press') target = ball;
        }
        dx = target.x - p.x; dy = target.y - p.y;
        const mag = Math.hypot(dx, dy); if (mag < 8) dx = dy = 0; else { dx /= mag; dy /= mag; }
        if (owner === p.uid && Math.abs(p.x - (p.team === 'A' ? 827 : 73)) < 215 && (tactic === 'shoot' || random() < .045)) {
          kick(p, { x: p.team === 'A' ? 865 : 35, y: 248 + random() * 44, power: 1 });
        }
        else if (owner === p.uid && p === keeper && random() < .08) kick(p, { x: 450, y: 125 + random() * 290, power: .75 });
      }
      const mag = Math.max(1, Math.hypot(dx, dy)), speed = p.ai ? 109 : 145;
      p.vx = dx / mag * speed; p.vy = dy / mag * speed;
      p.x = Math.max(74, Math.min(826, p.x + p.vx * dt)); p.y = Math.max(22, Math.min(518, p.y + p.vy * dt));
      if (Math.hypot(p.vx, p.vy) > 1) p.theta = Math.atan2(p.vy, p.vx);
    }
    if (owner) {
      const p = state.players.find(p => p.uid === owner);
      ball.x = p.x + Math.cos(p.theta) * 20; ball.y = p.y + Math.sin(p.theta) * 20;
      ball.vx = p.vx; ball.vy = p.vy;
      if (frame > until) {
        const thief = state.players.find(q => q.team !== p.team && Math.hypot(q.x - ball.x, q.y - ball.y) < 23);
        if (thief) { owner = thief.uid; lastTouch = thief; until = frame + 27; }
      }
    } else {
      ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.vx *= .988; ball.vy *= .988;
      if (ball.y < 12 || ball.y > 528) { ball.vy *= -.78; ball.y = Math.max(12, Math.min(528, ball.y)); }
      if (ball.x < 73 || ball.x > 827) {
        if (ball.y > 220 && ball.y < 320) return score(ball.x > 827 ? 'A' : 'B');
        ball.vx *= -.8; ball.x = Math.max(73, Math.min(827, ball.x));
      }
      if (frame > until) {
        const p = state.players.filter(p => Math.hypot(p.x - ball.x, p.y - ball.y) < 25).sort((a, b) => Math.hypot(a.x - ball.x, a.y - ball.y) - Math.hypot(b.x - ball.x, b.y - ball.y))[0];
        if (p) { owner = p.uid; lastTouch = p; until = frame + 18; }
      }
    }
  }
  reset();
  return {step,packet,move,reset,
    shoot:(uid,data)=>kick(state.players.find(p=>p.uid===uid&&!p.ai),data),
    get ball(){return ball;},get owner(){return owner;}};
}

// 旧版页面按顺序加载模块及非模块脚本；Node 仅使用上面的具名导出。
if(typeof window!=='undefined')window.BoxSoccerPitch=createPitch;
