import {createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createLanternBook} from './festival-lanterns.mjs';
import {createFamilyFeast} from './festival-family.mjs';
import {createYearPrep} from './festival-prep.mjs';
import {createSpringFortune} from './spring-fortune.mjs';
import {createSpringMagic} from './spring-magic.mjs';
import {createSpringRoom} from './spring-room.mjs';
import {createLabaClass} from './festival-laba.mjs';
import {FESTIVAL_HATS} from './festival-catalog.mjs';

// The original citizen item list records chapter titles and the steps that
// grant ingredients, not the puzzles themselves. These are local activities.
const book=[
  ['过腊八喽','71000035','红枣',[
    ['米缸里的香味','find','粥铺缺谷物和豆子，选齐这三样吧！','红豆 小米 核桃 糯米 红枣','红豆 小米 糯米','小米和糯米是谷物，红豆是豆子。'],
    ['一碗腊八粥','sort','米买回来啦，从挑米到开煮该怎么做？','小火煮 淘洗 挑米 盛粥 买碗','挑米 淘洗 小火煮','要先挑米，再淘洗，最后才开煮。'],
    ['谁躲在碗里','riddle','红袄披身，肚里一颗硬核，晒干了也能煮甜粥。','绿豆 白菜 红枣 冬笋','红枣','红红的枣子晒干后还是甜的。']
  ]],
  ['准备过大年','71000036','鲜肉',[
    ['赶集买年货','find','只带名字里有“红”的三样年货回家。','红灯笼 糖冬瓜 红包 红春联 青菜','红灯笼 红包 红春联','看看名字，哪些带个“红”字？'],
    ['扫尘辞旧岁','sort','扫屋顶、拖地、擦桌子，按从高到低的顺序来。','擦桌子 扫屋顶 拖地 倒茶 贴春联','扫屋顶 擦桌子 拖地','从屋顶到桌子，最后拖地，灰尘才不会再落下来。'],
    ['金灿灿的福气','word','恭喜发＿，吉＿如＿。','财 意 福 祥 乐','财 祥 意','恭喜发财，吉祥如意。'],
    ['包一盘饺子','sort','皮和馅都准备好啦，怎样把饺子包起来？','捏紧 放馅 摊皮 咬一口 淘米','摊皮 放馅 捏紧','摊开饺子皮，把馅放在中间，捏紧边缘。']
  ]],
  ['合家欢乐','71000037','白菜',[
    ['守岁团圆','riddle','身穿一件红衣裳，肚里藏着压岁钱。','灯笼 窗花 红包 鞭炮','红包','压岁钱常放在红色的小纸袋里。'],
    ['窗花开了','sort','剪一张对称窗花，按顺序试一试。','展开 剪花纹 洗纸 对折 揉成团','对折 剪花纹 展开','对折之后剪好花纹，展开就是成对的图案。'],
    ['年夜饭','find','奶奶要做三道素菜，找出三种蔬菜吧。','鲜肉 白菜 猪蹄 冬笋 萝卜','白菜 冬笋 萝卜','从地里长出来的三样都是蔬菜。'],
    ['门上的对联','word','上联：天增岁月人增寿。下联：春满乾坤＿满＿。','福 岁 门 寿','福 门','天增岁月人增寿，春满乾坤福满门。']
  ]],
  ['正月闹新春','71000038','冬笋',[
    ['串门拜年','word','一＿风顺，二龙腾＿，三阳开＿。','泰 船 飞 帆 祥','帆 飞 泰','一帆风顺，二龙腾飞，三阳开泰。'],
    ['十二生肖','sort','从鼠开始，接下来依次是哪三位？','虎 猪 牛 蛇 兔','牛 虎 兔','子鼠、丑牛、寅虎、卯兔。'],
    ['春天的第一口','riddle','披着层层外衣，冬天藏在土里，长大变成竹子。','白菜 红枣 竹笋 大蒜','竹笋','冬天的竹笋就是冬笋。'],
    ['舞狮采青','sort','狮子先行礼再采青，退场前还要谢幕。','采青 抹窗 谢幕 包饺子 行礼','行礼 采青 谢幕','行礼开场，采青过后别忘了谢幕。']
  ]],
  ['喜闹元宵','71000039','猪蹄',[
    ['月上柳梢头','riddle','十五的夜空里，哪个像圆圆的白玉盘？','柳树 弯月 满月 北斗星','满月','农历十五前后，天上的月亮又圆又亮。'],
    ['赏花灯','find','找出三盏动物造型的花灯。','玉兔灯 荷花灯 鲤鱼灯 宫灯 小虎灯','玉兔灯 鲤鱼灯 小虎灯','兔、鱼、虎都是动物。'],
    ['搓汤圆','sort','从糯米粉开始，给一家人做一碗汤圆。','包馅 煮熟 加水和面 晒被子 淘米','加水和面 包馅 煮熟','先和面，再包馅，最后才下锅。'],
    ['猜灯谜','riddle','左边有水，右边是羊，打一字。','洋 样 详 群','洋','三点水加上羊，合起来就是“洋”。']
  ]]
].map(([name,id,food,rows],i)=>({
  name,material:{id,name:food},steps:rows.map(([title,kind,prompt,words,solution,hint],j)=>({
    title,kind,prompt,choices:words.split(' '),answer:solution.split(' '),hint,reward:i===0||j!==1
  }))
}));
const ticket=(p,i,j)=>createHash('sha256').update(['festival-v1',p.account,p.server,i,j].join(':')).digest('hex').slice(0,32);
const fail=(code,msg,status=409)=>{throw new ApiError(status,'FESTIVAL_'+code,msg);};
const invalid=()=>fail('INPUT','请按灯笼上的题目选择。',400);
const key=(chapter,step)=>chapter+':'+step;

export function createFestivalStore({db,blocked,isDeploymentDraining,one,run,transaction,now,requireProfile,persist,getLiveActor,isItemReserved,activeTrial,springSummary}){
  // One row per completed stop. No event window, automatic renewal or per-day
  // economy. A retry can only refer to the original successful step.
  db.exec(`CREATE TABLE IF NOT EXISTS festival_steps(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    chapter INTEGER NOT NULL CHECK(chapter BETWEEN 0 AND 4),
    step INTEGER NOT NULL CHECK(step BETWEEN 0 AND 3),
    request_id TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,chapter,step), UNIQUE(account,request_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS festival_hats(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE, hat_id TEXT NOT NULL,
    request_id TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,hat_id), UNIQUE(account,request_id)
  ) STRICT;`);
  const rows=db.prepare('SELECT chapter,step FROM festival_steps WHERE account=?');
  const claims=db.prepare('SELECT hat_id FROM festival_hats WHERE account=?');
  const owned=(p,id)=>p.inventory.caps.some(row=>String(row[0])===id);
  function current(account,ctx){
    const p=requireProfile(account),actor=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!actor||actor.scene!=='newYearPlaza'||actor.scene!==p.scene||actor.server!==p.server)
      fail('ROOM','请回到新春广场，等场景同步后再来。');
    return p;
  }
  const {lanternProgress,...lanterns}=createLanternBook({db,current,transaction});
  const {familyProgress,...family}=createFamilyFeast({db,current,transaction,persist,chapter:book[2]});
  const {prepProgress,...prep}=createYearPrep({db,current,transaction,now});
  const {dateCount,labaProgress,...laba}=createLabaClass({db,current,transaction,persist});
  function view(profile){
    const {account,server,scene}=profile;
    const completed=new Set(rows.all(account).map(r=>key(r.chapter,r.step)));
    // Shared first three date stamps. Reading an older save never
    // creates lesson attempts, inventory changes or synthetic receipts.
    const dates=dateCount(account);
    for(let j=0;j<dates;j++)completed.add(key(0,j));
    const feast=familyProgress(account);
    for(let j=0;j<(feast.completed?4:feast.step);j++)completed.add(key(2,j));
    const chapters=book.map(({name,material,steps},i)=>({
      name,material:{...material},steps:steps.map(({title,kind,prompt,choices,answer,reward},j)=>({
        title,kind,prompt,choices:[...choices],reward,need:answer.length,
        ticket:ticket(profile,i,j),done:completed.has(key(i,j))
      }))
    }));
    const claimed=new Set(claims.all(account).map(r=>r.hat_id));
    const complete=ch=>ch.steps.every(s=>s.done);
    // News 125 and guide 403966 distinguish the envoy-only craft from the
    // five public patterns. Use earned ingredient stamps until the old
    // recipe images are found. Keep the earlier souvenir rack independent.
    const envoyUntil=activeTrial(account,now())?.expiresAt??null;
    const hats=FESTIVAL_HATS.map(({id,name,chapter})=>{
      const coat=chapter===null;
      const ready=coat?chapters.every(complete):complete(chapters[chapter]);
      const collected=owned(profile,id)?'owned':claimed.has(id)?'claimed':null;
      const reserved=!collected&&(ready||coat&&envoyUntil)&&isItemReserved(account,id);
      const status=ok=>collected||(!ok?'locked':reserved?'reserved':'ready');
      return {id,name,status:status(ready),chapter,ticket:ticket(profile,'hat',id),
        craft:{ticket:ticket(profile,'craft',id),status:status(coat?envoyUntil!==null:ready)}};
    });
    return {profile,festival:{account,server,scene,chapters,hats,envoyUntil,pair:springSummary(account),labaSeq:labaProgress(account),prep:prepProgress(account),family:feast,lanterns:lanternProgress(account)}};
  }
  function festivalAction(account,body,ctx){
    const {action,selection,ticket:token,requestId,hatId}=body||{};
    const craft=action==='craftHat',claim=craft||action==='claimHat';
    if(typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,80}$/.test(requestId)||Array.isArray(body)||
       typeof token!=='string'||!/^[a-f0-9]{32}$/.test(token)||Object.keys(body).length!==(craft?5:4))invalid();
    if(craft&&(!Array.isArray(selection)||selection.length!==(hatId==='10359'?0:3)||
       !Array.from(selection).every(s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s))||
       new Set(selection).size!==selection.length))invalid();
    if(claim?!FESTIVAL_HATS.some(h=>h.id===hatId):
      (action!=='finish'||!Array.isArray(selection)||selection.length>3||new Set(selection).size!==selection.length))invalid();
    return transaction(()=>{
      const p=current(account,ctx),result=view(p),chapters=result.festival.chapters;
      const hat=claim&&result.festival.hats.find(h=>h.id===hatId);
      const i=claim?-1:chapters.findIndex(ch=>ch.steps.some(step=>step.ticket===token));
      const source=craft?hat.craft:hat;
      if(claim?source.ticket!==token:i<0)fail('STALE','请重新打开新春广场的年货铺。');
      const prior=one(`SELECT receipt FROM festival_steps WHERE account=? AND request_id=?
        UNION ALL SELECT receipt FROM festival_hats WHERE account=? AND request_id=?`,account,requestId,account,requestId);
      if(prior){
        const receipt=JSON.parse(prior.receipt);
        if(receipt.ticket!==token||receipt.action!==action||receipt.hatId!==hatId||
           JSON.stringify(receipt.selection)!==JSON.stringify(selection))
          fail('CONFLICT','这张收据和本次选择不同，请刷新。');
        return {...result,receipt,replayed:true};
      }
      if(claim){
        if(source.status==='locked'){
          if(craft&&hat.chapter===null)fail('ENVOY','打造福气小棉袄需要在密使有效期内。');
          fail('LOCKED','请先点亮对应章节的灯笼。');
        }
        if(source.status==='reserved')fail('RESERVED','这顶盒帽还在跳蚤市场托管中。');
        if(craft&&hat.chapter!==null){
          const stamps=chapters[hat.chapter].steps.filter(card=>card.reward&&card.done);
          if(!selection.every(t=>stamps.some(card=>card.ticket===t)))fail('STAMPS','请核对本章的三份年货记录。');
        }
        const receipt={action,requestId,hatId,ticket:token,changed:source.status==='ready'};
        if(craft)receipt.selection=[...selection];
        if(receipt.changed){
          if(p.inventory.caps.length>=10000)fail('FULL','盒帽背包已满，请整理后再来。');
          p.inventory.caps.push([hat.id,hat.name,0,'Infinity','festival-v1']);
          persist(p);hat.status=hat.craft.status='owned';receipt.revision=p.revision;
          run('INSERT INTO festival_hats VALUES(?,?,?,?)',account,hat.id,requestId,JSON.stringify(receipt));
        }
        return {...result,receipt,replayed:false};
      }
      const chapter=chapters[i],j=chapter.steps.findIndex(step=>step.ticket===token),card=chapter.steps[j];
      if(selection.length!==card.need||!Array.from(selection).every(n=>Number.isInteger(n)&&n>=0&&n<card.choices.length))invalid();
      if(j&&!chapter.steps[j-1].done)fail('ORDER','请先点亮上一盏灯笼。');
      const {answer,hint}=book[i].steps[j];
      const correct=selection.every((n,k)=>card.kind==='find'?answer.includes(card.choices[n]):answer[k]===card.choices[n]);
      const changed=correct&&!card.done&&card.reward;
      const receipt={action,requestId,ticket:token,selection:[...selection],correct,changed,
        feedback:correct?hint:'再试试：'+hint};
      result.receipt=receipt;result.replayed=false;
      if(!correct||card.done)return result;
      if(changed){
        if(p.inventory.items.length>=500)fail('FULL','道具背包已满。整理后再来完成这一步吧。');
        p.inventory.items.push([chapter.material.name,chapter.material.id,3]);
        persist(p);
      }
      receipt.revision=p.revision;
      run('INSERT INTO festival_steps VALUES(?,?,?,?,?)',account,i,j,requestId,JSON.stringify(receipt));
      return {...view(p),receipt,replayed:false};
    });
  }
  const magic=createSpringMagic({db,transaction,current,persist,isDeploymentDraining});
  const room=createSpringRoom({db,transaction,current,persist,isDeploymentDraining});
  const fortune=createSpringFortune({db,current,transaction,now,persist,blocked,isDeploymentDraining});
  return {...fortune,...laba,...prep,...family,...room,...lanterns,...magic,getFestival:(account,ctx)=>view(current(account,ctx)),festivalAction};
}
