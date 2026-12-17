import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {PROFESSION_HATS,PROFESSION_RULES} from './profession-catalog.mjs';

// functionModule.xml:17–18,25 and itemList.xml:65,67,69,74 identify the
// skills and the materials. The exercises and once-a-day rule are local.
// [question, correct choice, two alternatives, coaching tip]
const skills=new Map([
  ['10315',['脚背颠球','71000025','喇叭',[
    ['小球落到膝盖下方，用哪里轻轻把它送回空中？','脚背','鞋跟','脚底','脚背放平，轻轻托起球的下部。'],
    ['球越颠越远，怎么把球留在身前？','轻托球的下方','大力向前踢','闭眼踢球','控制触球力度，让球在身边起落。'],
    ['几个小盒子围成圈颠球，传给伙伴前先看什么？','伙伴的位置','自己的影子','场边彩旗','看好伙伴的方向，再把球轻轻送过去。']
  ]]],
  ['10316',['传球配合','71000027','海报',[
    ['队友向前跑，该把球传到哪里？','队友前方空地','队友身后','球场外','给队友留一点提前量，就能跑着接球。'],
    ['传一脚贴地短球，哪个部位更容易控制方向？','脚内侧','膝盖','鞋跟','支撑脚朝向目标，用脚内侧把球平稳送出。'],
    ['和队友做撞墙配合，传出第一脚后该怎么做？','跑到空当接应','原地等球','回到门后','传出去立刻跑向空当，接住队友的回传。']
  ]]],
  ['10317',['弧线任意球','71000029','红牌',[
    ['人墙挡在正前方，想让球绕过去，该踢哪里？','球的侧面','正中间','正上方','让球带上旋转，沿弧线绕过人墙。'],
    ['守门员站在左边，人墙封住中间，瞄准哪里？','球门右侧空当','人墙正中','左侧守门员','起脚前先看人墙和守门员，选择空当。'],
    ['队友准备把球轻拨到一旁，你该什么时候射门？','球被拨开后','球还没摆好时','裁判示意前','等队友拨出角度再起脚，避开正面的人墙。']
  ]]],
  ['10318',['小帮工备料','71000034','夸奖',[
    ['今天做吐司，要先准备哪种材料？','面团','鲫鱼','香油','面粉加水揉成面团，发好后才能烤面包。'],
    ['切好的凉菜要增加芝麻香，选哪一样？','香油','盐','面团','拌凉菜时加几滴香油，清香就出来了。'],
    ['汤里缺一点咸味，要拿哪个调料罐？','盐','糖','面粉','盐可以调出咸味，一次只放一点点。']
  ]]],
  ['10319',['小厨师出餐','71000034','夸奖',[
    ['客人点了鲜鱼汤，谁是主角？','鲫鱼','面团','小麦','选好鲫鱼，搭配适合的调料做鲜鱼汤。'],
    ['小盒子想吃一份水果拼盘，哪组最合适？','苹果和香蕉','鲫鱼和香油','面团和盐','不同颜色的水果搭配起来，拼盘更漂亮。'],
    ['今天要做一份烤面包，先用什么原料磨面粉？','小麦','番茄','苹果','小麦磨成面粉，揉成面团就能做面包。']
  ]]]
]);

const fail=(code,text,status=409)=>{throw new ApiError(status,code,text);};
const reject=()=>fail('HAT_SKILL_UNAVAILABLE','请和戴着这顶盒帽的伙伴在同一个场景练习。');
function matches(room,p){
  return room.scene===p.scene&&room.server===p.server&&(room.owner||'')===(p.visitOwner||'')&&
    (room.scene!=='tang'||room.teamId===p.visitTeamId);
}
function lesson(today,account,peer,room,hat){
  const [title,id,name,lessons]=skills.get(hat.id);
  const [prompt,correct,one,two,feedback]=lessons[today%lessons.length];
  const round=createHash('sha256').update(JSON.stringify(['hat-v1',today,account,peer.account,room.server,
    room.scene,room.owner||'',room.teamId??null,hat.id,prompt])).digest('hex').slice(0,32);
  const choices=[one,two],answer=parseInt(round.slice(-4),16)%3;
  choices.splice(answer,0,correct);
  return {answer,feedback,question:{target:peer.account,hatId:hat.id,hatName:hat.name,title,
    round,prompt,choices,material:{id,name}}};
}

export function createHatSkillStore({db,one,run,transaction,now,requireProfile,persist,getLiveActor,blocked}){
  // One row per learner and material, not per opponent, click or day. Both
  // cook hats share a single reward; the wearer is never charged or mutated.
  db.exec(`CREATE TABLE IF NOT EXISTS hat_skill_rewards(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, item TEXT NOT NULL,
    day INTEGER NOT NULL, receipt_id TEXT NOT NULL UNIQUE, PRIMARY KEY(account,item)
  ) STRICT;`);
  function hatSkillAction(account,body,ctx){
    const fields=body?.action==='show'?['action','target','hatId']:['action','target','hatId','round','choice'];
    const hat=PROFESSION_HATS.find(h=>h.id===body?.hatId);
    if(!body||typeof body!=='object'||Array.isArray(body)||!['show','answer'].includes(body.action)||
      Object.keys(body).some(k=>!fields.includes(k))||!hat||!skills.has(hat.id)||
      typeof body.target!=='string'||!(/^[1-9]\d{6}$/).test(body.target)||body.target===account||
      (body.action==='answer'&&(!Number.isInteger(body.choice)||body.choice<0||body.choice>2||
        typeof body.round!=='string'||!(/^[a-f0-9]{32}$/).test(body.round))))
      fail('HAT_SKILL_INPUT','请选择同场伙伴的盒帽技能。',400);
    return transaction(()=>{
      const {target}=body,actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
      const teacher=getLiveActor(target);
      // Cabin sleep is an account-private room even though its owner field
      // is empty. Team and house replicas must not share a skill session.
      if(!actor||!teacher||!actor.scene||actor.scene==='divingroom'||actor.scene!==teacher.scene||
        actor.server!==teacher.server||actor.owner!==teacher.owner||actor.teamId!==teacher.teamId||blocked(account,target))reject();
      const profile=requireProfile(account),peer=requireProfile(target);
      if(!matches(actor,profile)||!matches(teacher,peer)||peer.outfit?.hat!==hat.id||
        !peer.inventory.caps.some(row=>String(row[0])===hat.id))reject();
      const day=Math.floor((now()+28800000)/86400000);
      const {question,answer,feedback}=lesson(day,account,peer,actor,hat);
      const {material}=question;
      const prior=one('SELECT day,receipt_id FROM hat_skill_rewards WHERE account=? AND item=?',account,material.id);
      const claimed=!!prior&&prior.day>=day;
      if(body.action==='show')return {...question,claimed};
      if(body.round!==question.round)fail('HAT_SKILL_EXPIRED','练习题已变化，请重新请教。');
      if(body.choice!==answer)return {correct:false,feedback:'再想想：'+feedback};
      if(claimed)return {correct:true,feedback,replayed:true,receiptId:prior.receipt_id,material,profile};
      if(profile.inventory.items.length>=PROFESSION_RULES.maxMaterialItems)
        fail('HAT_SKILL_FULL','道具背包已满，整理后再来领练习材料吧。');
      const receiptId=randomUUID();
      run(`INSERT INTO hat_skill_rewards VALUES(?,?,?,?)
        ON CONFLICT(account,item) DO UPDATE SET day=excluded.day,receipt_id=excluded.receipt_id`,
        account,material.id,day,receiptId);
      profile.inventory.items.push([material.name,material.id,3]);persist(profile);
      return {correct:true,feedback,material,receiptId,profile};
    });
  }
  return {hatSkillAction};
}
