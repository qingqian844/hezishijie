// 2012-08-07 迷糊豆. Store only the nine irreversible story beats.
// Each brush stroke is resumable. The claw comes from the arcade transaction.
import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';

const scenes=['oasis','5','2','gamehall','gamehall'];
const brushes={left:'rouge',right:'rouge',sun:'star',moon:'star',head:'crown'};
const looks=Object.keys(brushes);
const fail=(code,message,status=409)=>{throw new ApiError(status,'BEAN_'+code,message);};
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32);
function check(body){
  const {requestId,ticket,action,plots,bag,spot,tool,gift}=body||{};
  const form=action==='field'&&Array.isArray(plots)&&plots.length===2&&plots.every(i=>Number.isInteger(i)&&i>=0&&i<6)&&plots[0]<plots[1]?{plots}:
    action==='picnic'&&['blue','rose','green'].includes(bag)?{bag}:
    action==='paint'&&typeof spot==='string'&&Object.hasOwn(brushes,spot)&&['rouge','star','crown'].includes(tool)?{spot,tool}:
    action==='comfort'&&['cloth','horn','beans'].includes(gift)?{gift}:null;
  if(!form||Array.isArray(body)||Object.keys(body).length!==3+Object.keys(form).length||
     typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||
     typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket))fail('FORM','请用迷糊豆手册里的按钮。',400);
  return {action,ticket,requestId,...form};
}

export function createBeanStory({db,transaction,requireProfile,getLiveActor,beanKey,isDeploymentDraining}){
  db.exec(`CREATE TABLE IF NOT EXISTS bean_story(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    beat TEXT NOT NULL,request_id TEXT,detail TEXT NOT NULL CHECK(json_valid(detail)),
    PRIMARY KEY(account,beat),UNIQUE(account,request_id)
  ) STRICT;`);
  const list=db.prepare('SELECT beat,detail FROM bean_story WHERE account=?');
  const add=db.prepare('INSERT INTO bean_story(account,beat,request_id,detail) VALUES(?,?,?,?)');
  const find=db.prepare('SELECT detail FROM bean_story WHERE account=? AND request_id=?');
  function read(account){
    const rows=new Map(list.all(account).map(r=>[r.beat,r.detail]));
    const marks=looks.filter(k=>rows.has(k));
    const step=!rows.has('field')?0:!rows.has('picnic')?1:marks.length<looks.length?2:
      !rows.has('claw')?3:!rows.has('comfort')?4:5;
    const claw=step>=4?JSON.parse(rows.get('claw')):null;
    return {step,marks,claw,revision:rows.size};
  }
  const ticket=(p,ctx,s)=>hash(['bean',p.account,p.server,p.scene,ctx.sessionId,s.revision]);
  function here(account,ctx,writing=false){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!==live.scene||p.server!==live.server||
       writing&&(p.visitOwner||live.owner||p.visitTeamId!=null||live.teamId!=null))
      fail('ROOM','请在当前场景连好后再看手册。');
    return p;
  }
  function view(p,ctx,s,extra){
    const {account,server,scene}=p;
    return {profile:p,bean:{account,server,scene,...s,ticket:ticket(p,ctx,s),...beanKey.read(account)},...extra};
  }
  function getBeanStory(account,ctx){return view(here(account,ctx),ctx,read(account));}
  function beanStoryAction(account,body,ctx){
    const command=check(body),{requestId,action,spot}=command;
    return transaction(()=>{
      const p=here(account,ctx,true),s=read(account),old=find.get(account,requestId);
      if(old){
        const receipt=JSON.parse(old.detail);
        if(receipt.digest!==hash(command)||receipt.scene!==p.scene||receipt.server!==p.server)
          fail('CONFLICT','手册上这张收据对应另一次操作。');
        return view(p,ctx,s,{receipt,replayed:true});
      }
      if(command.ticket!==ticket(p,ctx,s))fail('STALE','故事有新进展，请刷新手册。');
      if(scenes[s.step]!==p.scene||['field','picnic','paint',null,'comfort'][s.step]!==action)
        fail('STEP','请按手册上的线索到下一站。');
      if(isDeploymentDraining?.())fail('PAUSE','正在更新，请稍后再试。',503);
      if(action==='field'&&command.plots.join()!=='1,5')fail('FIELD','找两株果实上有旋涡的豆苗。');
      if(action==='picnic'&&command.bag!=='rose')fail('BAG','看看哪个零食袋的袋口有迷糊豆。');
      if(action==='paint'&&(brushes[spot]!==command.tool||s.marks.includes(spot)))fail('PAINT','看看镜子，还有哪里没画好？');
      if(action==='comfort'&&command.gift!=='cloth')fail('GIFT','它在抹眼泪，找一件柔软的东西吧。');
      const key=action==='comfort'?beanKey.finish(account):0;
      const receipt={...command,digest:hash(command),scene:p.scene,server:p.server,revision:s.revision+1,key};
      add.run(account,spot||action,requestId,JSON.stringify(receipt));
      return view(p,ctx,read(account),{receipt,replayed:false});
    });
  }
  // A fresh play suffices. Receiving a daily fruit, or hitting a prize at
  // all, was not a condition in the contemporary account.
  function onClaw(p,ctx,caught){
    if(!db.isTransaction)throw Error('Missing claw settlement');
    if(read(p.account).step!==3)return;
    const actor=here(p.account,ctx,true);
    if(actor.scene!=='gamehall')fail('ROOM','请先到游戏大棚。');
    add.run(p.account,'claw',null,JSON.stringify({caught}));
  }
  return {getBeanStory,beanStoryAction,onClaw,followRabbit:account=>read(account).step===4};
}
