import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// The 2013-02-21 notice names eight films. These short interactive
// scenes and the stamp book are local. Only festival_steps gives food.
const paths=[
  [1,2,3], // 元宵节的来历
  [2,0,3,1], // 做汤圆
  [3,1,0], // 汤圆的来历
  [1,0,2,1], // 舞龙
  [1,3,0,2], // 舞狮
  [1,3,0,2], // 教你做桔子灯
  [2,0,3], // 点灯的传说
  [1,0,2]  // 放天灯的由来
];
const fail=(code,text,status=409)=>{throw new ApiError(status,'LANTERN_'+code,text);};
const invalid=()=>fail('INPUT','请按画里的提示点亮花灯。',400);
const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>v===a[i]);
const ticket=(p,session,topic)=>createHash('sha256').update(JSON.stringify([
  'lantern-book-v1',p.account,p.scene,p.server,session,topic
])).digest('hex').slice(0,32);

export function createLanternBook({db,current,transaction}){
  db.exec(`CREATE TABLE IF NOT EXISTS festival_lanterns(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    topic INTEGER NOT NULL CHECK(topic BETWEEN 0 AND 7),
    request_id TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,topic), UNIQUE(account,request_id)
  ) STRICT;`);
  const all=db.prepare('SELECT topic FROM festival_lanterns WHERE account=? ORDER BY topic');
  const previous=db.prepare('SELECT receipt FROM festival_lanterns WHERE account=? AND request_id=?');
  const add=db.prepare('INSERT INTO festival_lanterns VALUES(?,?,?,?)');
  const lanternProgress=account=>all.all(account).map(r=>r.topic);
  function view(profile,ctx){
    const {account,scene,server}=profile;
    return {profile,book:{account,scene,server,lit:lanternProgress(account),
      tickets:paths.map((_,topic)=>ticket(profile,ctx.sessionId,topic))}};
  }
  function getLanternBook(account,ctx){return view(current(account,ctx),ctx);}
  function lanternBookAction(account,body,ctx){
    if(!body||Array.isArray(body)||Object.keys(body).length!==5||
       !['action','topic','selection','ticket','requestId'].every(k=>Object.hasOwn(body,k)))invalid();
    const {action,topic,selection,ticket:token,requestId}=body;
    if(action!=='light'||!Number.isInteger(topic)||topic<0||topic>=paths.length||
       typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
       typeof token!=='string'||!/^[a-f0-9]{32}$/.test(token)||!same(selection,paths[topic]))invalid();
    return transaction(()=>{
      const p=current(account,ctx),old=previous.get(account,requestId);
      if(old){
        const receipt=JSON.parse(old.receipt);
        if(receipt.topic!==topic||receipt.server!==p.server||receipt.ticket!==token||
           !same(selection,receipt.selection))fail('CONFLICT','请用原来的收据核对花灯。');
        return {...view(p,ctx),receipt,replayed:true};
      }
      if(ticket(p,ctx.sessionId,topic)!==token)fail('STALE','这次看灯的地点变了，请重新打开手册。');
      if(lanternProgress(account).includes(topic))fail('DONE','这盏灯已经亮了，刷新后可以重看。');
      const receipt={requestId,action,topic,selection:[...selection],server:p.server,ticket:token};
      add.run(account,topic,requestId,JSON.stringify(receipt));
      return {...view(p,ctx),receipt,replayed:false};
    });
  }
  return {lanternProgress,getLanternBook,lanternBookAction};
}
