import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

// News 125 lists the activities. The order, recipes, gestures and seating
// puzzle are local. itemList.xml 71000037 gives stops 1, 3 and 4.
const actions=['wrap','sweet','serve','hang','again'];
const initial=()=>({rev:0,completed:0,wraps:[],sweets:[],places:[],lights:[]});
const stage=s=>s.wraps.length<3?0:s.sweets.length<3?1:!s.places.length?2:!s.lights.length?3:4;
const fail=(code,msg,status=409)=>{throw new ApiError(status,'FAMILY_'+code,msg);};
const invalid=()=>fail('INPUT','请按桌上的提示再试一次。',400);

function checkForm(body){
  if(!body||Array.isArray(body)||Object.keys(body).length!==4||
     !['action','requestId','ticket','selection'].every(k=>Object.hasOwn(body,k))||
     typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(body.requestId)||
     typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket)||
     !actions.includes(body.action))invalid();
  const {action,selection:a}=body;
  if(!Array.isArray(a)||a.length!==[6,6,4,4,0][actions.indexOf(action)]||
     !Array.from(a).every(n=>Number.isInteger(n)&&n>=0&&n<=4))invalid();
  if(action==='wrap'){
    if(a[0]>2||a[1]!==2||new Set(a.slice(1)).size!==5)invalid();
    for(let i=2;i<6;i++){
      if(!a.slice(1,i).some(k=>Math.abs(k-a[i])===1))invalid();
    }
  }
  if(action==='sweet'){
    if(a[0]>2||a.slice(1).some(n=>n>3))invalid();
    const turn=(a[2]+4-a[1])%4;
    if(turn!==1&&turn!==3||a.slice(2).some((n,i)=>(a[i+1]+turn)%4!==n))invalid();
  }
  if(action==='serve'&&(a[0]!==2||a[2]!==3||a.includes(4)||new Set(a).size!==4))invalid();
  if(action==='hang'&&(a.includes(4)||a[0]!==a[3]||a[1]!==a[2]||a[0]===a[1]))invalid();
}

export function createFamilyFeast({db,current,transaction,persist,chapter}){
  db.exec('CREATE TABLE IF NOT EXISTS festival_family('+
    'account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,data TEXT NOT NULL CHECK(json_valid(data))) STRICT;'+
    'CREATE TABLE IF NOT EXISTS festival_family_receipts('+
    'account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,request_id TEXT NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),'+
    'PRIMARY KEY(account,request_id)) STRICT;');
  const get=db.prepare('SELECT data FROM festival_family WHERE account=?');
  const save=db.prepare('INSERT INTO festival_family VALUES(?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data');
  const lookup=db.prepare('SELECT receipt FROM festival_family_receipts WHERE account=? AND request_id=?');
  const log=db.prepare('INSERT INTO festival_family_receipts VALUES(?,?,?)');
  const original=db.prepare('SELECT step FROM festival_steps WHERE account=? AND chapter=2');
  const read=account=>JSON.parse(get.get(account)?.data??'null')??initial();
  const progress=s=>({step:stage(s),completed:s.completed});
  function view(profile,s,ctx){
    const {account,server,scene}=profile,step=stage(s);
    const old=new Set(original.all(account).map(r=>r.step));
    const stamps=chapter.steps.map((_,i)=>s.completed>0||i<step||old.has(i));
    const ticket=createHash('sha256').update(JSON.stringify([
      'family',account,server,scene,ctx.sessionId,s.rev,stamps
    ])).digest('hex').slice(0,32);
    return {profile,family:{account,server,scene,...s,step,task:actions[step],stamps,ticket}};
  }
  function getFamilyFeast(account,ctx){
    return view(current(account,ctx),read(account),ctx);
  }
  function familyFeastAction(account,body,ctx){
    checkForm(body);
    return transaction(()=>{
      const {action,ticket,requestId,selection}=body;
      const p=current(account,ctx),s=read(account),before=view(p,s,ctx),f=before.family;
      const saved=lookup.get(account,requestId);
      if(saved){
        const r=JSON.parse(saved.receipt);
        if(r.server!==p.server||r.ticket!==ticket||r.action!==action||
           JSON.stringify(r.selection)!==JSON.stringify(selection))
          fail('CONFLICT','操作内容不同，请回到原站台核对。');
        return {...before,receipt:r,replayed:true};
      }
      if(ticket!==f.ticket)fail('STALE','年货或饭桌有变化，刷新后再试。');
      if(action!==f.task)invalid();
      if(action==='wrap'||action==='sweet'){
        const tray=action==='wrap'?s.wraps:s.sweets;
        if(tray.includes(selection[0]))fail('FILLING','这份馅已经包好，换一种口味吧。');
        tray.push(selection[0]);
      }else if(action==='serve'){
        s.places=selection.slice();
      }else if(action==='hang'){
        s.lights=selection.slice();s.completed++;
      }else{
        s.wraps=[];s.sweets=[];s.places=[];s.lights=[];
      }
      const from=f.step,to=stage(s);
      // The older four puzzles and this table light the same lanterns,
      // whichever route the player takes first. Never spend an ingredient.
      const changed=to>from&&!f.stamps[from]&&chapter.steps[from].reward;
      if(changed){
        if(p.inventory.items.length>=500)fail('FULL','道具背包已满。整理后再来完成这一步吧。');
        p.inventory.items.push([chapter.material.name,chapter.material.id,3]);
        persist(p);
      }
      const receipt={action,requestId,ticket,server:p.server,selection:selection.slice(),
        from,to,rev:++s.rev,changed,revision:p.revision};
      save.run(account,JSON.stringify(s));log.run(account,requestId,JSON.stringify(receipt));
      return {...view(p,s,ctx),receipt,replayed:false};
    });
  }
  return {familyProgress:account=>progress(read(account)),getFamilyFeast,familyFeastAction};
}
