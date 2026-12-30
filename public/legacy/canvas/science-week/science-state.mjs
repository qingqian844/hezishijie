// 只接受本人、本周或上周的回执。先从每一笔动作重算所看的赛日，未交卷不在本机猜分。
export const subjects=['生物','化学','地理','物理','历史'];
export const names=['周一','周二','周三','周四','周五','周六','周日'];
export const labels={enroll:'报名',open:'开卷',answer:'锁答',submit:'交卷',claim:'领奖'};
const between=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const stamp=t=>typeof t==='string'&&/^[0-9a-f]{32}$/.test(t);
const code=t=>typeof t==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(t);
const dayMs=86400000;
const iso=t=>new Date(t).toISOString().slice(0,10);
const monday=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&
  Number.isFinite(Date.parse(s))&&iso(Date.parse(s))===s&&new Date(s).getUTCDay()===1;
const clean=s=>typeof s==='string'&&s.length>=1&&s.length<=140;
export function calendar(now){
  const local=now+28800000,weekday=new Date(local).getUTCDay()||7;
  return {today:iso(local),weekday,currentWeek:iso(local-(weekday-1)*dayMs),previousWeek:iso(local-(weekday+6)*dayMs)};
}
export function saved(p,account){
  if(!p||p.account!==account||!between(p.server,1,120)||!code(p.requestId)||
     !Object.hasOwn(labels,p.action)||!monday(p.week))return false;
  const quiz=p.action==='answer';
  return (p.action==='enroll'||p.action==='claim'?p.day===0:between(p.day,1,7))&&
    (quiz?between(p.index,1,5)&&between(p.choice,0,2):p.index===null&&p.choice===null);
}
function receipt(p,v,now){
  if(!saved(p,v.account)||p.scene!=='1'||!nat(p.at)||p.at>now||!between(p.version,1,51))return false;
  const c=calendar(p.at);
  if(p.action==='claim')return p.itemId==='10036'&&[c.currentWeek,c.previousWeek].includes(p.week);
  return p.itemId===null&&p.week===c.currentWeek&&(p.action==='open'?p.day===c.weekday:p.day<=c.weekday);
}
function question(q,i){
  return !!q&&q.index===i+1&&q.subject===subjects[i]&&clean(q.prompt)&&Array.isArray(q.options)&&
    q.options.length===3&&q.options.every(clean)&&new Set(q.options).size===3;
}
function matches(a,b){
  return !!a&&!!b&&['requestId','day','action','server','week','index','choice','account'].every(k=>a[k]===b[k]);
}
function verifyDays(v,now){
  if(!Array.isArray(v.history)||v.history.length!==v.version||v.enrolled!==(v.version>0)||
    !Array.isArray(v.days)||v.days.length!==7)return false;
  const papers=new Map(),seen=new Set();
  let submitted=0,correct=0,awards=0;
  for(const [i,r]of v.history.entries()){
    if(!receipt(r,v,now)||r.week!==v.week||r.version!==i+1||seen.has(r.requestId)||(i===0)!==(r.action==='enroll'))return false;
    seen.add(r.requestId);
    if(r.action==='claim'){
      if([...papers.values()].filter(p=>p.done).length<3||++awards>1)return false;
      continue;
    }
    if(r.action==='enroll')continue;
    const p=papers.get(r.day);
    if(r.action==='open'){
      if(p)return false;
      papers.set(r.day,{done:false,picks:[]});
    }else{
      if(!p||p.done)return false;
      if(r.action==='answer'){
        if(r.index!==p.picks.length+1)return false;
        p.picks.push(r.choice);
      }else{
        if(r.action!=='submit'||p.picks.length!==5)return false;
        p.done=true;
      }
    }
  }
  for(const [i,d]of v.days.entries()){
    const p=papers.get(i+1),count=p?.picks.length??0;
    if(!d||d.day!==i+1||d.date!==iso(Date.parse(v.week)+i*dayMs)||!stamp(d.ticket)||d.count!==count||
       !Array.isArray(d.review)||p&&d.date>v.today)return false;
    const status=p?.done?'submitted':!p?(d.date<v.today?'missed':d.date===v.today?'available':'future'):
      v.week!==v.currentWeek?'closed':count===5?'ready':'playing';
    if(status!==d.status)return false;
    if(status==='playing'){
      if(!question(d.question,count)||['answer','correct','choice','why'].some(k=>Object.hasOwn(d.question,k)))return false;
    }else if(d.question!==null)return false;
    if(status==='submitted'){
      if(d.review.length!==5||!d.review.every((q,j)=>question(q,j)&&clean(q.why)&&between(q.answer,0,2)&&
        q.choice===p.picks[j]&&q.correct===(q.choice===q.answer)))return false;
      if(d.score!==d.review.filter(q=>q.correct).length)return false;
      submitted++;correct+=d.score;
    }else if(d.score!==null||d.review.length)return false;
  }
  return submitted===v.submitted&&correct===v.correct&&awards===Number(v.prize.awardWeek===v.week);
}
export function valid(data,actor,old,body,order,selection){
  const {science:v,serverTime:now,receipt:r,profile:p}=data||{};
  if(!v||!actor||!nat(now)||now>253402214399999||actor.account!==v.account||actor.server!==v.server||
     v.scene!=='1'||actor.scene!=='1'||v.host!=='辅导员'||v.minDays!==3||v.minCorrect!==12||!stamp(v.ticket))return false;
  const c=calendar(now);
  if(!Object.keys(c).every(k=>v[k]===c[k])||![v.currentWeek,v.previousWeek].includes(v.week))return false;
  const prize=v.prize;
  if(!prize||prize.itemId!=='10036'||prize.name!=='知道达人'||typeof prize.held!=='boolean'||typeof prize.full!=='boolean'||
     prize.claimed!==(prize.awardWeek!==null)||prize.claimed&&(!monday(prize.awardWeek)||prize.awardWeek>v.currentWeek))return false;
  if(!verifyDays(v,now)||v.qualified!==(v.submitted>=3&&v.correct>=12)||
     v.canClaim!==(v.qualified&&!prize.held&&!prize.full&&!prize.claimed)||
     prize.awardWeek===v.week&&!v.qualified)return false;
  if(old&&old.week===v.week&&(old.version>v.version||old.history.some((q,i)=>!matches(q,v.history[i])||q.at!==v.history[i].at)))return false;
  if(!body)return !r&&!p&&v.week===(selection||v.currentWeek);
  if(!saved(order,actor.account)||!receipt(r,v,now)||!matches(order,r)||body.requestId!==r.requestId)return false;
  const check=body.action==='check';
  if(data.replayed!==check)return false;
  if(v.week===r.week){
    const h=v.history[r.version-1];
    if(!matches(r,h)||h.at!==r.at)return false;
  }else if(!check||r.week>=v.previousWeek||v.week!==v.currentWeek)return false;
  if(!check){
    if(!old||body.week!==v.week||old.week!==v.week||r.server!==actor.server||body.action!==r.action||
       body.day!==r.day||!body.confirmed||v.version!==old.version+1||v.version!==r.version||
       body.ticket!==(r.day?old.days[r.day-1].ticket:old.ticket)||r.action==='answer'&&
       (body.choice!==r.choice||body.index!==r.index||old.days[r.day-1].question?.index!==r.index))return false;
  }
  if(r.action!=='claim')return !p;
  if(!p||p.account!==actor.account||p.scene!=='1'||p.server!==actor.server||!nat(p.revision)||
     !Array.isArray(p.inventory?.caps)||prize.awardWeek!==r.week||!prize.claimed)return false;
  const caps=p.inventory.caps.filter(row=>String(row?.[0])==='10036');
  return caps.length<=1&&(check||caps.length===1&&caps[0][1]==='知道达人'&&prize.held);
}
