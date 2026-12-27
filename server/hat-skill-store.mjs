import {createHash,randomUUID} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createSpringPair} from './festival-pair.mjs';
import {FESTIVAL_HATS} from './festival-catalog.mjs';
import {PROFESSION_HATS,PROFESSION_RULES} from './profession-catalog.mjs';

// functionModule.xml:17–18,25 and itemList.xml:65,67,69,74 identify the
// profession skills. itemList.xml:80–84 links each toy to one festive hat
// or the red winter coat. Questions, order and daily limits are local rules.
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
  ]]],
  ['10360',['年节爆竹声','71000040','溜溜球',[
    ['新年里，哪句祝福是盼着家人安康？','岁岁平安','一帆风顺','金榜题名','岁岁平安，愿你和家人每一年都平安。'],
    ['小小鞭炮的上联是「爆竹声声辞旧岁」，下联接哪句？','梅花朵朵迎新春','明月何时照我还','万里长征人未还','爆竹对梅花，声声对朵朵，辞旧岁对迎新春。'],
    ['小盒子说「给你拜年啦」，选一句新春祝福回应吧。','新春快乐','晚安好梦','明天见','拜年时，别忘了也给对方送上新春祝福。']
  ]]],
  ['10361',['鲤鱼送福','71000041','跳跳蛙',[
    ['红鲤鱼来拜年！和「年年有鱼」谐音的祝福是什么？','年年有余','心想事成','花开富贵','「鱼」和「余」读音相同，愿每年都有富余。'],
    ['一只小盒子正在准备考试，送它哪句鲤鱼的好彩头？','鲤鱼跳龙门','浑水摸鱼','临渊羡鱼','鲤鱼跳龙门，祝伙伴通过努力取得好成绩。'],
    ['你想剪一幅「连年有余」的窗花，莲花旁剪什么？','一条鱼','一座山','一只鸟','莲与连、鱼与余同音，莲花配鲤鱼，连年有余。']
  ]]],
  ['10362',['财神来敲门','71000042','七彩风车',[
    ['小小财神来拜年，接上下句：「招财——」','进宝','进门','进球','招财进宝，财神手里的元宝送来好彩头。'],
    ['新年送小盒子一份压岁钱，传统上用什么装？','红包','饭碗','花盆','红纸包好压岁钱，把长辈的祝愿一起送来。'],
    ['小小财神给新开张的店送祝福，哪句最合适？','生意兴隆','金榜题名','新婚快乐','祝小店生意兴隆、财源广进。']
  ]]],
  ['10363',['灵蛇贺岁','71000043','橡皮泥',[
    ['灵蛇邀你排生肖，龙和马中间排的是谁？','蛇','猴','牛','龙、蛇、马。小蛇紧跟在龙身后。'],
    ['旺福小蛇送来一张福字，怎么贴能取「福到」的谐音？','把福字倒过来','把福字剪成两半','把福字叠起来','「福倒」谐音「福到」，把福气送给你！'],
    ['猜生肖：弯弯一根绳，没脚也能走，吐着小舌头。','蛇','兔','鸡','小蛇没有脚，也能蜿蜒前行。']
  ]]],
  ['10364',['花灯映月','71000044','纸飞机',[
    ['小盒子约你元宵赏花灯，农历哪天出发？','正月十五','五月初五','八月十五','正月十五元宵节，一起赏灯猜谜。'],
    ['灯谜：有时弯弯像小船，有时圆圆像玉盘。猜天上之物。','月亮','太阳','星星','一弯新月像小船，满月像玉盘。'],
    ['花灯下垂着一张纸条，写着谜面，大家在玩什么？','猜灯谜','放风筝','划龙舟','元宵灯下猜灯谜，猜对了把祝福带回家。']
  ]]]
]);
const hats=new Map([...PROFESSION_HATS,...FESTIVAL_HATS].map(h=>[h.id,h]));
const coatId='10359';
const blessings=FESTIVAL_HATS.filter(h=>h.id!==coatId).map(h=>skills.get(h.id));

const fail=(code,text,status=409)=>{throw new ApiError(status,code,text);};
const reject=()=>fail('HAT_SKILL_UNAVAILABLE','请和戴着这顶盒帽的伙伴在同一个场景练习。');
function matches(room,p){
  return room.scene===p.scene&&room.server===p.server&&(room.owner||'')===(p.visitOwner||'')&&
    (!['tang','hmos'].includes(room.scene)||room.teamId===p.visitTeamId);
}
function lesson(today,account,peer,room,hat,[title,id,name,lessons]){
  const [prompt,correct,one,two,feedback]=lessons[today%lessons.length];
  const round=createHash('sha256').update(JSON.stringify(['hat-v1',today,account,peer.account,room.server,
    room.scene,room.owner||'',room.teamId??null,hat.id,...(hat.id===coatId?[id]:[]),prompt])).digest('hex').slice(0,32);
  const choices=[one,two],answer=parseInt(round.slice(-4),16)%3;
  choices.splice(answer,0,correct);
  return {answer,feedback,question:{target:peer.account,hatId:hat.id,hatName:hat.name,title,
    round,prompt,choices,material:{id,name}}};
}

export function createHatSkillStore({db,run,transaction,now,requireProfile,persist,getLiveActor,blocked}){
  // One row per learner and material, not per opponent, click or day. Both
  // cook hats share a single reward; the wearer is never charged or mutated.
  db.exec(`CREATE TABLE IF NOT EXISTS hat_skill_rewards(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, item TEXT NOT NULL,
    day INTEGER NOT NULL, receipt_id TEXT NOT NULL UNIQUE, PRIMARY KEY(account,item)
  ) STRICT;`);
  const receipts=db.prepare('SELECT item,receipt_id FROM hat_skill_rewards WHERE account=? AND day>=?');
  function grant(profile,item,name,day){
    const receiptId=randomUUID();
    run(`INSERT INTO hat_skill_rewards VALUES(?,?,?,?)
      ON CONFLICT(account,item) DO UPDATE SET day=excluded.day,receipt_id=excluded.receipt_id`,
      profile.account,item,day,receiptId);
    profile.inventory.items.push([name,item,3]);persist(profile);
    return receiptId;
  }

  // Box News 72 and 76: two football hats, one invitation. Each player uses
  // the other hat's existing daily lesson allowance (itemList 65, 67, 69).
  // liveGift verifies both actors and wraps the last turn in one transaction.
  function footballPair(users,day,settle,{hat,peerHat}){
    const ids=[hat,peerHat];
    if(users.some((p,i)=>!['10315','10316','10317'].includes(ids[i])||
       p.outfit?.hat!==ids[i]||!p.inventory.caps.some(r=>Array.isArray(r)&&String(r[0])===ids[i])))return null;
    const pays=users.map((p,i)=>{
      const [,item,name]=skills.get(ids[1-i]);
      const fresh=!receipts.all(p.account,day).some(row=>row.item===item);
      if(fresh&&p.inventory.items.length>=PROFESSION_RULES.maxMaterialItems)
        fail('FOOTBALL_PAIR_FULL','请双方检查道具背包，留出一格再来合练。');
      return {item,name,fresh};
    });
    const profiles=[];
    if(settle)users.forEach((p,i)=>{
      const {fresh,item,name}=pays[i];
      if(fresh){grant(p,item,name,day);profiles.push(p);}
    });
    return {names:users.map(p=>p.name),pays,profiles};
  }

  function hatSkillAction(account,body,ctx){
    const fields=body?.action==='show'?['action','target','hatId']:['action','target','hatId','round','choice'];
    const hat=hats.get(body?.hatId),coat=hat?.id===coatId;
    if(!body||typeof body!=='object'||Array.isArray(body)||!['show','answer'].includes(body.action)||
      Object.keys(body).some(k=>!fields.includes(k))||!hat||(!coat&&!skills.has(hat.id))||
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
      // The coat offers missing toys first. Retrying the previous answer
      // must resolve the exact same round, even after more toys were won.
      const earned=new Map(receipts.all(account,day).map(row=>[row.item,row.receipt_id]));
      const offers=coat?blessings:[skills.get(hat.id)];
      const make=entry=>lesson(day,account,peer,actor,hat,entry);
      if(body.action==='show'){
        const next=offers.find(([,id])=>!earned.has(id));
        return {...make(next||offers[day%offers.length]).question,claimed:!next};
      }
      const match=offers.map(make).find(row=>row.question.round===body.round);
      if(!match)fail('HAT_SKILL_EXPIRED','练习题已变化，请重新请教。');
      const {answer,feedback,question:{material}}=match;
      if(body.choice!==answer)return {correct:false,feedback:'再想想：'+feedback};
      const more=coat&&offers.some(([,id])=>id!==material.id&&!earned.has(id));
      const result={correct:true,feedback,material,profile,...(coat?{more}:{})};
      if(earned.has(material.id))return {...result,replayed:true,receiptId:earned.get(material.id)};
      if(profile.inventory.items.length>=PROFESSION_RULES.maxMaterialItems)
        fail('HAT_SKILL_FULL','道具背包已满，整理后再来领练习材料吧。');
      return {...result,receiptId:grant(profile,material.id,material.name,day)};
    });
  }
  return {hatSkillAction,footballPair,...createSpringPair({db,now,persist,skills})};
}
