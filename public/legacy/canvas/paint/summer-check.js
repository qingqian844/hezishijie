// Shared by the studio and Tuitui. Public rows carry strokes, never names or profile data.
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const id=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(x);
const keys=(o,list)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&
 Object.keys(o).length===list.length&&list.every(k=>Object.hasOwn(o,k));
const zone=28800000,day=86400000;
const year=t=>new Date(t+zone).getUTCFullYear();
const start=y=>Date.UTC(y,6,11)-zone;
function strokes(lines){
 let points=0;
 return Array.isArray(lines)&&lines.length>0&&lines.length<=360&&lines.every(a=>{
  if(!Array.isArray(a)||a.length<4||a.length%2||typeof a[0]!=='string'||!/^#[a-f0-9]{6}$/.test(a[0])||
     !nat(a[1])||a[1]<1||a[1]>36||(points+=a.length/2-1)>6000)return false;
  return a.every((n,i)=>i<2||nat(n)&&n<(i%2?540:720));
 })&&lines.some(a=>a[0]!=='#ffffff');
}
function calendar(v){
 if(!nat(v.now)||!Number.isSafeInteger(v.period)||v.period!==start(year(v.period)))return false;
 const nowYear=year(v.now),latest=v.now<start(nowYear)?nowYear-1:nowYear;
 return v.current===start(latest)&&v.next===start(latest+1)&&v.period<=v.current&&
  v.voteAt===v.period+14*day&&v.end===v.period+35*day&&
  v.phase===(v.now<v.voteAt?'submit':v.now<v.end?'vote':'result')&&
  Array.isArray(v.periods)&&v.periods.every((t,i)=>Number.isSafeInteger(t)&&t===start(year(t))&&t<(i?v.periods[i-1]:v.current))&&
  (v.period===v.current||v.periods.includes(v.period));
}
function contents(v,body){
 const own=v.mine,vote=v.vote,results=v.phase==='result';
 if(!nat(v.best)||!nat(v.winners)||!!v.best!==!!v.winners||(!results&&v.best))return false;
 const inVoting=t=>nat(t)&&t>=v.voteAt&&t<v.end&&t<=v.now;
 const submitted=t=>nat(t)&&t>=v.period&&t<v.voteAt&&t<=v.now;
 const score=row=>nat(row.votes)&&(results&&row.votes?
  row.votes<=v.best&&nat(row.rank)&&row.rank>0&&(row.rank===1)===(row.votes===v.best):row.rank===null);
 if(own!==null){
  if(!keys(own,['id','state','submitted','art','votes','rank'])||!id(own.id)||!submitted(own.submitted)||
     !['pending','approved','rejected','withdrawn'].includes(own.state)||!score(own))return false;
  if(own.votes&&(v.phase==='submit'||own.state!=='approved'&&!(results&&own.state==='withdrawn')))return false;
  if(['pending','approved'].includes(own.state)?!strokes(own.art):own.art!==null)return false;
 }
 if(vote!==null&&(!keys(vote,['id','at','counted'])||!id(vote.id)||vote.id===own?.id||
    !inVoting(vote.at)||typeof vote.counted!=='boolean'))return false;
 if(!nat(v.total)||(v.phase==='submit'&&v.total)||v.pages!==Math.max(1,Math.ceil(v.total/4))||
    v.page!==Math.min(body?.action==='read'?body.page:1,v.pages)||!Array.isArray(v.rows)||
    v.rows.length!==Math.min(4,v.total-4*(v.page-1)))return false;
 const row=r=>keys(r,['id','mine','submitted','art','votes','rank'])&&id(r.id)&&
  r.mine===(r.id===own?.id)&&(!r.mine||own.state==='approved'&&r.submitted===own.submitted&&
   r.rank===own.rank&&r.votes===own.votes&&JSON.stringify(r.art)===JSON.stringify(own.art))&&
  (vote?.id!==r.id||vote.counted&&r.votes>0)&&submitted(r.submitted)&&strokes(r.art)&&score(r);
 if(!v.rows.every(row)||new Set(v.rows.map(r=>r.id)).size!==v.rows.length)return false;
 if(body?.action!=='view')return v.entry===null;
 if(!v.total||!row(v.entry)||v.entry.id!==body.id)return false;
 const shown=v.rows.find(r=>r.id===body.id);
 return !shown?v.pages>1:shown.votes===v.entry.votes&&shown.rank===v.entry.rank&&
  shown.submitted===v.entry.submitted&&JSON.stringify(shown.art)===JSON.stringify(v.entry.art);
}
function receipt(d,v,b){
 const r=d.receipt,fields=['action','owner','scene','server','period','version','ticket','requestId'];
 if(!keys(r,[...fields,'id','at'])||fields.some(k=>r[k]!==b[k])||r.owner!==v.account||
    !id(r.id)||!nat(r.at)||r.at>v.now||b.confirmed!==true||typeof d.replayed!=='boolean'||
    v.ticket===b.ticket||v.version<=b.version||!d.replayed&&(v.version!==b.version+1||r.scene!==v.scene||r.server!==v.server))return false;
 if(r.action==='vote')return r.id===b.id&&r.id===v.vote?.id&&r.at===v.vote.at&&(d.replayed||v.vote.counted);
 if(r.id!==v.mine?.id||r.scene!=='paintingRoom')return false;
 if(r.action==='withdraw')return r.id===b.id&&v.mine.state==='withdrawn'&&r.at>=v.mine.submitted;
 return r.action==='submit'&&r.version===0&&b.forReview===true&&r.at===v.mine.submitted&&
  (d.replayed||v.mine.state==='pending')&&(v.mine.art===null||JSON.stringify(b.content)===JSON.stringify(v.mine.art));
}
export function validDesign(data,who,body){
 const v=data?.summerDesign,write=body&&!['read','view'].includes(body.action);
 if(!who||!v||v.account!==who.account||v.scene!==who.scene||v.server!==who.server||
    !keys(data,write?['summerDesign','receipt','replayed']:['summerDesign'])||
    !keys(v,['account','scene','server','now','current','period','voteAt','end','next','phase','periods',
     'version','ticket','mine','vote','total','page','pages','rows','entry','best','winners'])||
    !calendar(v)||v.period!==(body?body.period:v.current)||!nat(v.version)||
    typeof v.ticket!=='string'||!/^[a-f0-9]{32}$/.test(v.ticket)||!contents(v,body))return false;
 return !write||receipt(data,v,body);
}
