import {createHash,randomInt} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 2013 forum guide 404006 gives steps 7, 9, 11, 12 and the final activity.
// Paper cutting appears in update 132 without a step number. Exact prompts,
// time windows, dough strokes and restart rules below are local.
const tasks=['paper','pair','pair','buns','buns','rice','fish','cake'];
const couplets=[
 ['小盒迎春添喜气',['巴城纳福贺丰年','小盒迎春满地红','喜气进门春又到'],0],
 ['瑞雪飘飘铺玉路',['门前雪花纷纷落','年年迎春新气象','红灯盏盏照归人'],2]
];
const toppings=['红枣','杏干','樱桃','葡萄干','青红丝'];
const interval=220;
const fail=(code,msg,status=409)=>{throw new ApiError(status,'PREP_'+code,msg);};
const invalid=()=>fail('INPUT','请按当前的年俗活动操作。',400);
const initial=()=>({rev:0,step:0,completed:0,pattern:[],plate:[],run:null});
const list=value=>Array.isArray(value)&&value.length<=8&&Array.from(value).every(Number.isSafeInteger);
function checkForm(b){
 if(!b||Array.isArray(b)||Object.keys(b).length!==4||
    !['action','requestId','ticket','selection'].every(k=>Object.hasOwn(b,k))||
    !['paper','pair','start','tap','rice','again'].includes(b.action)||
    typeof b.requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(b.requestId)||
    typeof b.ticket!=='string'||!/^[a-f0-9]{32}$/.test(b.ticket))invalid();
 const a=b.selection;
 if(b.action==='rice'){
  if(!Array.isArray(a)||a.length!==5||new Set(a.map(t=>t?.[0])).size!==5||
     !Array.from(a).every(t=>list(t)&&t.length===3&&t[0]>=0&&t[0]<5&&
      t[1]>=0&&t[1]<=100&&t[2]>=0&&t[2]<=100&&
      (t[1]-50)**2+(t[2]-50)**2<=44**2))invalid();
  return;
 }
 if(!list(a))invalid();
 if(b.action==='paper'){
  if(a.length<2||new Set(a).size!==a.length||!a.every(k=>k>=0&&k<8))invalid();
 }else if(b.action==='pair'||b.action==='tap'){
  if(a.length!==1||a[0]<0||a[0]>(b.action==='pair'?2:5))invalid();
 }else if(a.length)invalid();
}
export function createYearPrep({db,current,transaction,now}){
 db.exec('CREATE TABLE IF NOT EXISTS festival_prep('+
   'account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data))) STRICT;'+
   'CREATE TABLE IF NOT EXISTS festival_prep_receipts('+
   'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),'+
   'PRIMARY KEY(account,request_id)) STRICT;');
 const find=db.prepare('SELECT data FROM festival_prep WHERE account=?');
 const update=db.prepare('INSERT INTO festival_prep VALUES(?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data');
 const lookup=db.prepare('SELECT receipt FROM festival_prep_receipts WHERE account=? AND request_id=?');
 const write=db.prepare('INSERT INTO festival_prep_receipts VALUES(?,?,?)');
 const get=account=>JSON.parse(find.get(account)?.data??'null')??initial();
 const progress=account=>{const {step,completed}=get(account);return {step,completed};};
 function view(profile,s,time,ctx){
  const {account,server,scene}=profile,{step,completed,rev,pattern,plate}=s;
  const task=tasks[step]??'done';
  const run=s.run?.server===server&&s.run.until>time?s.run:null;
  const pair=task==='pair'?couplets[step-1]:null;
  const ticket=createHash('sha256').update(JSON.stringify([
   'prep',account,server,scene,ctx.sessionId,rev,step,run?.until
  ])).digest('hex').slice(0,32);
  return {profile,prep:{account,server,scene,rev,task,step,completed,pattern,plate,run,ticket,time,
   couplet:pair?{top:pair[0],choices:[...pair[1]]}:null,
   toppings:task==='rice'?[...toppings]:[]}};
 }
 function getPrep(account,ctx){return view(current(account,ctx),get(account),now(),ctx);}
 function prepAction(account,b,ctx){
  checkForm(b);
  return transaction(()=>{
   const {action,requestId,ticket,selection}=b;
   const p=current(account,ctx),s=get(account),time=now(),before=view(p,s,time,ctx);
   const saved=lookup.get(account,requestId);
   if(saved){
    const r=JSON.parse(saved.receipt);
    if(r.server!==p.server||r.action!==action||r.ticket!==ticket||
      JSON.stringify(selection)!==JSON.stringify(r.selection))
      fail('CONFLICT','请回原站台核对此次操作。');
    return {...before,receipt:r,replayed:true};
   }
   const {task,step,run}=before.prep;
   if(ticket!==before.prep.ticket)fail('STALE','这轮已结束或进度有变化，请重新打开。');
   const receipt={action,requestId,ticket,selection:structuredClone(selection),server:p.server,
     from:step,at:time,passed:false,feedback:''};
   const pass=()=>{receipt.passed=true;s.run=null;s.step++;if(s.step===tasks.length)s.completed++;};
   if(task==='done'){
    if(action!=='again')invalid();
    s.step=0;s.pattern=[];s.plate=[];s.run=null;
   }else if(task==='paper'){
    if(action!=='paper')invalid();
    s.pattern=selection.slice();pass();
   }else if(task==='pair'){
    if(action!=='pair')invalid();
    if(selection[0]===couplets[step-1][2])pass();
    else receipt.feedback=step===1?'小盒对巴城，迎春对纳福。再选一次。':'找一找能和「飘飘」相对的叠词。';
   }else if(task==='rice'){
    if(action!=='rice')invalid();
    if(selection.some(([,x,y],i)=>selection.slice(0,i).some(([,a,b])=>(a-x)**2+(b-y)**2<14**2)))
     fail('CROWDED','把配料稍微分开一点，让五种颜色都露出来。',400);
    s.plate=structuredClone(selection);pass();
   }else if(action==='start'){
    if(run)fail('BUSY','这一轮还在进行。');
    const open=task==='fish'?time+randomInt(2200,4601):time;
    const until=open+(task==='buns'?(step===3?12000:10000):task==='fish'?4000:24000);
    s.run={server:p.server,start:time,open,until,hits:[],next:open};
   }else{
    if(action!=='tap')invalid();
    if(!run)fail('START','请先开始这一轮。');
    const n=selection[0];
    if(time<run.next)fail('WAIT',task==='fish'?'鱼还没咬钩，再等一会儿！':'等木槌抬起来再打。');
    if(task==='fish'){
     if(n!==0)invalid();
     pass();
    }else{
     if(task==='buns'){
      if(run.hits.includes(n))fail('DOT','这个馒头已经点过红啦。');
     }else{
      if(n!==run.hits.length%2)fail('SIDE','轮到另一边的木槌啦。');
      run.next=time+interval;
     }
     run.hits.push(n);
     if(run.hits.length===6)pass();
    }
   }
   receipt.to=s.step;receipt.rev=++s.rev;
   update.run(account,JSON.stringify(s));write.run(account,requestId,JSON.stringify(receipt));
   return {...view(p,s,time,ctx),receipt,replayed:false};
  });
 }
 return {prepProgress:progress,getPrep,prepAction};
}
