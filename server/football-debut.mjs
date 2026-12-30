import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {PROFESSION_COURSES,PROFESSION_HATS} from './profession-catalog.mjs';

// 盒报 72 记载免费打造，73 记载停球前打造探戈12。四片位置是本机拼图，
// 与普通领取共用原职业帽及回执，不推断正式配方，也不扣足球或家装材料。
const tango=PROFESSION_HATS.find(h=>h.id==='10315');
const pattern=['top','left','right','bottom'];

// 盒报 73（2012-12-06）记载颠球六次和带球门槛。把文中棉布映射至
// itemList.xml 的足球布料是本机约定，不能动家装的 31000004。
const requirements=[
  ['71000017','丫丫棍',8],['71000023','丝线',8],['71000024','布料',7]
];
const fail=(code,message,status=409)=>{throw new ApiError(status,'DEBUT_'+code,message);};
const fields=()=>fail('FIELDS','请核对首发训练单。',400);
const seal=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32);
const course=kind=>PROFESSION_COURSES.find(c=>c.id==='football-'+kind);
const goal=course('juggle').total;
// 前三段沿用交接项目里的本机示范，选招由服务器核对。答错保留本次课。
const exercises={
  stop:[
    ['想把来球留在身前的圈里，脚内侧接球后怎么做？',['用力向前踢','向旁边一拨','轻轻往回收'],2,'让脚随球收一点，别把球弹出圆圈。'],
    ['迎面滚来的球快到脚边了，先用哪里压住它？',['脚底','脚后跟','小腿'],0,'先把鞋底放到球上方，再轻压住球。'],
    ['要把来球领到身体外侧，怎么接？',['站着不动','脚外侧顺势一领','踢向身后'],1,'先用脚外侧碰球，再顺着来球方向领开。']
  ],
  dribble:[
    ['想让球始终跟在脚边，第一步怎么做？',['用力踢到远处','轻拨一下，马上跟上','站在原地等待'],1,'球每滚一小段就要跟上，试试缩小步幅。'],
    ['要绕过排成一行的三个路标，该走哪条线？',['从两侧交替绕行','沿一侧冲到底','一直走中线'],0,'先绕第一个，再从另一边绕第二个。'],
    ['前面的队友正在横穿，怎样带球通过？',['直接冲过去','把球踢向队友','停在脚边，等他让开'],2,'先护住球，再等路线腾出来。']
  ]
};
const stageOf=(juggles,s)=>juggles<goal?'juggle':!s.unlocked?'collect':
  s.dribbles<exercises.dribble.length?'dribble':!s.assembled?'assemble':
  s.stops<exercises.stop.length?'stop':'done';
const initial=()=>({samples:[0,0,0],unlocked:false,dribbles:0,assembled:false,stops:0,active:null});
function materials(p,s){
  const counts=new Map();
  for(const item of p.inventory.items||[]){
    if(!Array.isArray(item)||!['string','number'].includes(typeof item[1]))continue;
    const id=String(item[1]);
    counts.set(id,(counts.get(id)||0)+1);
  }
  return requirements.map(([id,name,need],i)=>{
    const bag=counts.get(id)||0,samples=s.samples[i];
    return {id,name,need,bag,samples,missing:Math.max(0,need-bag-samples)};
  });
}
function lesson(active){
  if(!active)return null;
  const {kind,index}=active,[question='',answers=[]]=exercises[kind]?.[index]||[];
  return {...active,courseId:course(kind).id,question,choices:[...answers]};
}
function command(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||body.action!=='debut'||
     typeof body.owner!=='string'||typeof body.requestId!=='string'||!/^[\w-]{8,80}$/.test(body.requestId)||
     typeof body.ticket!=='string'||!/^[a-f0-9]{32}$/.test(body.ticket))fields();
  const {op,kind,materialId,sessionId,choice}=body;
  const keys=['action','op','owner','ticket','requestId'];
  if(op==='begin'){
    keys.push('kind');
    if(kind==='juggle'){
      if(!requirements.some(row=>row[0]===materialId))fields();
      keys.push('materialId');
    }else if(typeof kind!=='string'||!Object.hasOwn(exercises,kind))fields();
  }else if(op==='finish'||op==='cancel'){
    if(typeof sessionId!=='string'||!/^[a-f0-9-]{36}$/.test(sessionId))fields();
    keys.push('sessionId');
    if(op==='finish'&&Object.hasOwn(body,'choice')){
      if(!Number.isInteger(choice)||choice<0||choice>2)fields();
      keys.push('choice');
    }
  }else if(op==='assemble'){
    if(body.confirmed!==true||body.hatId!==tango.id||!Array.isArray(body.parts)||
       body.parts.length!==pattern.length||pattern.some((part,i)=>body.parts[i]!==part))fields();
    keys.push('hatId','parts','confirmed');
  }else if(op==='unlock'){
    if(body.confirmed!==true||!Array.isArray(body.materials)||body.materials.length!==requirements.length||
      !requirements.every(([id,,need],i)=>{
        const m=body.materials[i];
        return Array.isArray(m)&&m.length===2&&m[0]===id&&m[1]===need;
      }))fields();
    keys.push('confirmed','materials');
  }else fields();
  if(Object.keys(body).length!==keys.length||!keys.every(k=>Object.hasOwn(body,k)))fields();
  return seal(keys.map(k=>[k,body[k]]));
}
export function createFootballDebut({db,progressFor,activeFor,getLiveActor,claimHat,hatStatus}){
  // Each accepted operation has one receipt and the resulting training book.
  // Reads and replays never create a lesson, change a timer or move inventory.
  db.exec(`CREATE TABLE IF NOT EXISTS football_debut(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    serial INTEGER NOT NULL CHECK(serial>0),request_id TEXT NOT NULL,signature TEXT NOT NULL,
    receipt TEXT NOT NULL CHECK(json_valid(receipt)),state TEXT NOT NULL CHECK(json_valid(state)),
    message TEXT NOT NULL, PRIMARY KEY(account,serial), UNIQUE(account,request_id)) STRICT`);
  const latest=db.prepare('SELECT serial,state,receipt FROM football_debut WHERE account=? ORDER BY serial DESC LIMIT 1');
  const lookup=db.prepare('SELECT signature,receipt,message FROM football_debut WHERE account=? AND request_id=?');
  const record=db.prepare('INSERT INTO football_debut(account,serial,request_id,signature,receipt,state,message) VALUES(?,?,?,?,?,?,?)');
  function read(p){
    const {account:owner,server,scene}=p,row=latest.get(owner);
    const s=row?{...initial(),...JSON.parse(row.state)}:initial();
    const juggles=progressFor(owner,'football-juggle')?.completed||0,serial=row?.serial||0;
    const view={version:2,owner,server,scene,assembled:s.assembled,stops:s.stops,
      hatStatus:hatStatus(p,tango,juggles),public:!p.visitOwner&&p.visitTeamId==null,serial,
      juggles,stage:stageOf(juggles,s),unlocked:s.unlocked,dribbles:s.dribbles,
      materials:materials(p,s),active:lesson(s.active),last:row?JSON.parse(row.receipt):null};
    view.ticket=seal(['football-debut',owner,server,scene,view.public,serial,juggles,activeFor(owner)?.id,
      view.stage==='collect'?view.materials.map(r=>r.bag):null,
      ...(view.stage==='assemble'?[view.hatStatus]:[])]);
    return {s,view};
  }
  // Invoked by professionAction within its transaction.
  function act(p,body,ctx,time){
    const signature=command(body);
    const {owner,requestId,ticket,op,kind,materialId,choice}=body;
    if(owner!==p.account)fail('OWNER','盒号已更换，请重新打开足球小将。');
    const prior=lookup.get(owner,requestId);
    if(prior){
      if(prior.signature!==signature)fail('CONFLICT','这张训练单已有其他结果，请重读。');
      return {receipt:JSON.parse(prior.receipt),message:prior.message,replayed:true};
    }
    const {s,view}=read(p),{server,scene,stage}=view;
    const actor=ctx?.sessionId&&getLiveActor(owner,{sessionId:ctx.sessionId});
    if(!view.public||!actor||actor.server!==server||actor.scene!==scene||actor.owner||actor.teamId!=null)
      fail('SCENE','请回自己的公共场景，等站台同步后再试。');
    if(ticket!==view.ticket)fail('STALE','场景、材料或练习进度已变化，请核对训练册。');
    if(op!=='cancel'){
      if(stage==='juggle')fail('LOCKED','先在足球小将里学完六次颠球。');
      if(activeFor(owner))fail('BUSY','先学完或暂停普通职业课，再回训练册。');
    }
    const serial=view.serial+1,receipt={owner,server,scene,requestId,ticket,op,serial,at:time};
    function save(result,message){
      receipt.result=result;
      record.run(owner,serial,requestId,signature,JSON.stringify(receipt),JSON.stringify(s),message);
      return {receipt,message,replayed:false};
    }
    function identify(a){
      Object.assign(receipt,{sessionId:a.id,kind:a.kind,materialId:a.materialId,index:a.index});
    }
    if(op==='assemble'){
      if(stage!=='assemble'||s.active)fail('STEP','先完成首发路线的三段带球，再来拼装探戈12。');
      // claimHat checks previous receipts, ownership, escrow and capacity.
      // If recording this practice fails, the existing transaction rolls
      // back the inventory row and the ordinary hat receipt as well.
      const hat=claimHat(p,tango.id,time);
      const awarded=!hat.alreadyOwned&&!hat.replayed;
      Object.assign(receipt,{hatId:tango.id,hatReceiptId:hat.receiptId??null,awarded});
      s.assembled=true;
      return save('assembled',awarded?'探戈12已放入背包，可以练停球了。':'拼好了！保留原来的探戈12领取记录，可以练停球了。');
    }
    if(op==='unlock'){
      if(stage!=='collect'||s.active)fail('STEP','请先核对材料关进度。');
      const short=view.materials.find(row=>row.missing);
      if(short)fail('MATERIALS',short.name+'还少 '+short.missing+' 份。');
      s.unlocked=true;
      return save('unlocked','带球已解锁，背包材料全部保留。');
    }
    if(op==='begin'){
      if(s.active)fail('BUSY','还有一节首发练习没有完成。');
      if(kind==='juggle'){
        if(stage!=='collect')fail('STEP','材料关已经通过，不再发放训练册样本。');
        if(!view.materials.find(m=>m.id===materialId).missing)fail('FULL','这份材料已经够了。');
      }else if(kind!==stage)fail('STEP','请按照训练册上的顺序练习。');
      const c=course(kind),index=kind==='juggle'?s.samples.reduce((n,v)=>n+v,0)%c.lessons.length:
        kind==='stop'?s.stops:s.dribbles;
      const part=c.lessons[index];
      s.active={id:randomUUID(),kind,index,materialId:materialId??null,startedAt:time,readyAt:time+part.durationMs};
      identify(s.active);
      return save('began','请看「'+part.title+'」示范。');
    }
    const a=s.active;
    if(!a||body.sessionId!==a.id)fail('SESSION','这节训练已经结束或与当前进度不符。');
    identify(a);
    if(op==='cancel'){
      s.active=null;
      return save('cancelled','已收起本段练习，完成过的动作和样本都在。');
    }
    if(time<a.readyAt)fail('EARLY','这一段示范还没播完。');
    if(a.kind==='juggle'){
      if(choice!==undefined)fields();
      const i=requirements.findIndex(([id])=>id===a.materialId),m=view.materials[i];
      s.active=null;
      if(!m.missing)return save('enough',m.name+'已经够用，这次没有再记样本。');
      s.samples[i]++;
      return save('sample',m.name+'样本已记入训练册，不放入背包。');
    }
    if(choice===undefined)fields();
    const [,,answer,hint]=exercises[a.kind][a.index];
    receipt.choice=choice;
    if(choice!==answer)return save('retry',hint);
    s.active=null;
    if(a.kind==='stop'){
      s.stops++;
      return save('correct',s.stops===exercises.stop.length?'停球三招全部完成！首发路线练完啦。':'球稳稳停住啦，来试下一招。');
    }
    s.dribbles++;
    return save('correct',s.dribbles===exercises.dribble.length?'三招都练成啦，带球完成！':'动作正确，继续下一招吧！');
  }
  return {view:p=>read(p).view,act};
}
