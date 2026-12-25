import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// 2013 盒报 122 and forum topic 403734. The final material has no verified
// inventory ID. The quantities below are for opening lessons, not payments.
const need=[
 {rice:5,stick:10},
 {rice:5,leaf:7,clover:8},
 {rice:7,mushroom:5,worm:8},
 {rice:8,date:5,white:6},
 {rice:10,date:3,other:6}
];
const names={rice:'粗糙糯米',leaf:'嫩树叶',date:'红枣',stick:'丫丫棍',worm:'幼毛虫',white:'初级白水晶',clover:'三叶草',other:'劣等材料',mushroom:'劣等香味菇'};
// Only the first three steps yield dates in itemList.xml. Split the eight
// classroom counters across those steps, separate from the old keepsake.
const earn=need.map(({date,...rest},i)=>({...rest,...(i<3?{date:[3,3,2][i]}:{})}));
const lessons=[
 ['什么是腊八节','month day','early month moon day fifteen newyear','先选农历的腊月，再选初八。'],
 ['动手做腊八粥','rice bean date stir','bean turnip stir rice date','糯米、红豆、红枣都入锅，再拿勺子搅一搅。'],
 ['为什么喝腊八粥','home friend neighbor','neighbor friend home','把热粥分给家人、邻居和朋友。'],
 ['腊八面的起源','guanzhong noodles topping','tofu huizhou topping guanzhong noodles','从陕西关中出发，先盛面，再加浇头。'],
 ['腊八豆腐','tofu sun gold','salt gold sun tofu rain','选白豆腐，放在太阳底下，等表面晒成金黄色。'],
 ['泡腊八蒜','garlic vinegar lid jade','vinegar jade garlic red lid','先放蒜瓣，再倒醋、盖盖子，等蒜瓣变成碧绿色。']
].map(([title,answer,choices,hint])=>({title,answer:answer.split(' '),choices:choices.split(' '),hint}));
const ticket=(p,seq)=>createHash('sha256').update(JSON.stringify(['laba',p.account,p.server,p.scene,seq])).digest('hex').slice(0,32);
const fail=(code,message,status=409)=>{throw new ApiError(status,'LABA_'+code,message);};
const invalid=()=>fail('FORM','请按食神奶奶的提示操作。',400);
const hasAll=(list,answer)=>list.length===answer.length&&answer.every(k=>list.includes(k));
function correct(i,list){
 const answer=lessons[i].answer;
 if(i===1)return list.at(-1)==='stir'&&hasAll(list,answer);
 if(i===2)return hasAll(list,answer);
 return list.every((k,n)=>answer[n]===k);
}
export function createLabaClass({db,current,transaction,persist}){
 db.exec('CREATE TABLE IF NOT EXISTS festival_laba('+
  'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,'+
  'seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 11),request_id TEXT NOT NULL,'+
  'receipt TEXT NOT NULL CHECK(json_valid(receipt)),PRIMARY KEY(account,seq),UNIQUE(account,request_id)) STRICT;');
 const latest=db.prepare('SELECT max(seq) n FROM festival_laba WHERE account=?');
 const count=account=>latest.get(account).n??0;
 const prior=db.prepare('SELECT receipt FROM festival_laba WHERE account=? AND request_id=?');
 const save=db.prepare('INSERT INTO festival_laba VALUES(?,?,?,?)');
 const original=db.prepare('SELECT step FROM festival_steps WHERE account=? AND chapter=0');
 const dateCount=account=>Math.min(3,Math.ceil(count(account)/2));
 function view(profile){
  const {account,scene,server}=profile,seq=count(account),done=Math.ceil(seq/2),i=Math.floor(seq/2);
  const action=seq===11?null:seq%2?'unlock':'learn';
  const old=new Set(original.all(account).map(r=>r.step));
  const stamps=lessons.map(({title},j)=>({title,lit:j<done,date:j<3&&(j<done||old.has(j))}));
  const basket=Object.entries(names).map(([id,name])=>{
   let have=0;
   for(let j=0;j<done;j++)have+=earn[j]?.[id]??0;
   for(let j=0;j<i;j++)have-=need[j][id]??0;
   return {id,name,have,need:action==='unlock'?need[i][id]??0:0};
  });
  const work=action==='learn'?lessons[i]:null;
  const picks=work?work.answer.length:action?Object.keys(need[i]).length:0;
  return {profile,laba:{account,scene,server,seq,done,action,stamps,basket,picks,
    choices:work?[...work.choices]:[],ticket:action?ticket(profile,seq):null}};
 }
 function getLaba(account,ctx){return view(current(account,ctx));}
 function labaAction(account,body,ctx){
  if(!body||Array.isArray(body)||Object.keys(body).length!==4||
    !['action','ticket','requestId','selection'].every(k=>Object.hasOwn(body,k)))invalid();
  const {action,requestId,ticket:token,selection}=body;
  if(!['learn','unlock'].includes(action)||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
    typeof token!=='string'||!/^[0-9a-f]{32}$/.test(token)||!Array.isArray(selection)||
    selection.length<1||selection.length>4||new Set(selection).size!==selection.length||
    !Array.from(selection).every(k=>typeof k==='string'&&/^[a-z]{2,12}$/.test(k)))invalid();
  return transaction(()=>{
   const p=current(account,ctx),before=view(p),{laba:l}=before;
   const found=prior.get(account,requestId);
   if(found){
    const receipt=JSON.parse(found.receipt);
    if(receipt.ticket!==token||receipt.action!==action||receipt.server!==p.server||
       JSON.stringify(receipt.selection)!==JSON.stringify(selection))
     fail('CONFLICT','上次交给奶奶的内容不同，请核对原单。');
    return {...before,receipt,replayed:true};
   }
   if(action!==l.action||token!==l.ticket)fail('STALE','手册进度变了，重新打开看看吧。');
   const i=Math.floor(l.seq/2),lesson=action==='learn',target=need[i];
   if(selection.length!==l.picks||!selection.every(k=>lesson?l.choices.includes(k):l.basket.some(r=>r.id===k&&r.have>0)))invalid();
   const pass=lesson?correct(i,selection):hasAll(selection,Object.keys(target))&&l.basket.every(r=>r.have>=r.need);
   const receipt={action,ticket:token,requestId,selection:[...selection],server:p.server,seq:l.seq+Number(pass),
    correct:pass,changed:false,feedback:''};
   if(!pass){
    receipt.feedback=lesson?lessons[i].hint:'看看清单上的材料名，别把留给后面几课的红枣用掉啦。';
    return {...before,receipt,replayed:false};
   }
   if(lesson&&i<3&&!l.stamps[i].date){
    if(p.inventory.items.length>=500)fail('FULL','道具背包已满。整理后再来，奶奶等着你。');
    p.inventory.items.push(['红枣','71000035',3]);
    persist(p);receipt.changed=true;
   }
   receipt.revision=p.revision;
   save.run(account,receipt.seq,requestId,JSON.stringify(receipt));
   return {...view(p),receipt,replayed:false};
  });
 }
 return {dateCount,labaProgress:count,getLaba,labaAction};
}
