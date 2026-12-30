import {createHash} from 'node:crypto';
import {mineralFor} from './mining-catalog.mjs';
import {ApiError} from './auth.mjs';
import {POTION_STORIES,potionPage,advancePotion} from './summer-potion.mjs';
import {FROG_ROUTE,frogCollect,gatherFrogItem} from './frog-story.mjs';
import {GALA_SET,galaDates} from './gala-furniture.mjs';
import {LIFE_RULES} from './life-catalog.mjs';
import {addMagicStack,magicCount,magicItem} from './magic-catalog.mjs';

// The 2012 walk-through gives the order and the reward, not a protocol.
// Story progress is separate from the active citizen chapter. Bit i is a
// cleaned facet, not an inventory item or a second copy of the reward.
const rainbow=row=>Array.isArray(row)&&mineralFor(row[0])?.id==='12027';
const stories={
  ...POTION_STORIES,
  // 5068 117140. The west counter can relay Louis' message when he
  // travels. The questions and the three receipts are local.
  crater:[['rumble','townHall','louis'],['inquire','3','pier'],['witness','matou','empty']],
  // 2012-09-26 两份攻略。途中落点和两道问答为本地补写。
  strange:[['wish','tribe','peanut'],['consult','coffee'],['greet','10'],
    ['call','peanutplanet'],['compare','1','silent']],
  // 5068 115590。市长委托、口袋、小镜子和魔法书。
  pocket:[['brief','townHall'],['shadow','coffee'],['inspect','peanutplanet','moon'],
    ['match','10'],['crowd','1','glass'],['decode','treeHouse','different']],
  // 5068 116271、117144 的线索顺序，五份米当老沿用食材柜 12060。
  secret:[['trace','6','mushroom'],['plan','book'],['invite','inn'],['supply','inn','food'],
    ['learn','midao'],['track','raceTrack','buns'],['recover','baozipu']],
  // 5068 117143。土鱼沟采巴布草，车站三位来客可分别照镜、断线续玩。
  awaken:[['diagnose','treeHouse'],['gather','ditch','lantern'],['restore','treeHouse'],['reflect','1']],
  // 5068 109833 的三段故事。末步为本地消声管，依左上、右上、左下、右下核对四个接头。
  horn:[['advert','square','horn'],['practice','square'],['quiet','square','swesnewn']],
  // 7k7k 500545. Keep the two gifts in the task book, with no sale price.
  captain:[['visit','nongshe'],['ask','ballRoom'],['request','ranch'],
    ['trade','ranch','herbs'],['collect','inn'],['return','nongshe']],
  // 2012-08-02 的恐龙岛路线。探险装备记在手册，未找到原道具编号和通关奖励。
  mirage:[['listen','9'],['prepare','mall'],['exchange','mall','crystal'],
    ['observe','mouth'],['explain','book'],['report','9','mirage']],
  // 7k7k 178295 names the two plants and the two speakers. The locations
  // for picking, recipe puzzle and date at the end are local replay rules.
  duanwu:[['basket','nongshe'],['pick','5','mugwort'],['hang','nongshe'],
    ['tale','book','quyuan'],['cone','nongshe','leaf'],['rice','nongshe','rice'],['knot','nongshe','cord']],
  frog:FROG_ROUTE,
  gala:[['unpack','square']],
  rings:[['meet','coffee'],['ask','townHall'],['find','spaceStation'],
    ['borrow','termitarium'],['pail','factory'],['wipe','spaceStation']],
  plank:[['bite','1'],['consult','book'],['inspect','1','tuft'],['reveal','treeHouse','rabbit'],['rescue','1','carrot']],
  buzz:[['snack','2'],['device','peanutplanet','net'],['deliver','ranch','bell']]
};
const prize='16044';
const fail=(id,text,status=409)=>{throw new ApiError(status,'SUMMER_'+id,text);};
const validHat=p=>['space','10007'].includes(String(p.outfit?.hat))&&
  p.inventory.caps.some(row=>['space','10007'].includes(String(row?.[0])));

export function createSummerStore({db,now,one,run,transaction,herbs,rations,requireProfile,getLiveActor,isDeploymentDraining,persist,inBattle}){
  db.exec(`CREATE TABLE IF NOT EXISTS summer_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL, receipt TEXT NOT NULL,PRIMARY KEY(account,request_id)
  ) STRICT`);
  function getSummer(account,context){
    const profile=requireProfile(account),session=context?.sessionId;
    const live=session&&getLiveActor(account,{sessionId:session});
    const {scene,server}=profile;
    if(!live||scene!==live.scene||server!==live.server||
       (profile.visitOwner||'')!==(live.owner||'')||(profile.visitTeamId??null)!==(live.teamId??null))
      fail('ROOM','请稍等，位置同步后再看手册。');
    const books={};
    for(const [key,route] of Object.entries(stories)){
      const {step=0,marks=0}=profile.summerStories?.[key]||{};
      const spent=key==='frog'&&profile.summerStories?.frog?.spent===true;
      const dates=key==='duanwu'&&profile.summerStories?.duanwu?.dates===1?1:0;
      const stock=step===3?(key==='captain'?herbs(profile):key==='secret'?rations(profile):null):null;
      const page=potionPage(one,account,key,step,marks,books);
      const ticket=createHash('sha256').update(JSON.stringify(['summer-v1',account,session,server,
        scene,live.owner||'',live.teamId??null,key,step,marks,...(page?[page.locked]:[]),...(spent?['spent']:[]),...(dates?['date']:[]),...(stock?[stock.revision]:[])])).digest('hex').slice(0,32);
      books[key]={step,marks,ticket,done:step===route.length,...page,
        ...(key==='awaken'&&step===2?{herbId:'12839'}:{}),
        ...(key==='secret'&&stock?{rations:stock.rations}:{}),...(key==='captain'?
        {milk:step===4||step===5,pearl:step===5,...(stock?{herbs:stock.herbs}:{})}:key==='mirage'?
        {rainbowStones:profile.inventory.gems.filter(rainbow).length,equipped:step>=3}:
        key==='frog'?{spent}:key==='duanwu'?{dates}:{})};
    }
    // Once a player starts the station's daily route, don't also grant
    // the old bundle. Previous receipts remain readable in both modes.
    books.gala.stationOnly=galaDates(now())||!!one('SELECT 1 FROM gala_station_receipts WHERE account=? LIMIT 1',account);
    return {profile,summer:{account,server,scene,books,helmet:validHat(profile),
      dumplings:magicCount(profile.inventory.items,prize)}};
  }
  function summerAction(account,body,context){
    const {story,action,ticket,requestId,facet,answer}=body||{},clean=action==='wipe';
    const reflect=story==='awaken'&&action==='reflect';
    const task=typeof action==='string'&&typeof story==='string'&&Object.hasOwn(stories,story)&&stories[story].find(([name])=>name===action);
    const potion=!!task&&Object.hasOwn(POTION_STORIES,story);
    const targets=potion?task[3]:null;
    const quiz=!!task?.[2],indexed=clean||reflect||!!targets;
    if(!task||quiz&&(typeof answer!=='string'||!/^[a-z]{1,16}$/.test(answer))||
       typeof ticket!=='string'||!/^[a-f0-9]{32}$/.test(ticket)||
       typeof requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(requestId)||
       indexed&&(!Number.isInteger(facet)||facet<0||facet>=(targets??(reflect?3:5)))||
       Array.isArray(body)||Object.keys(body).length!==(indexed||quiz?5:4))
      fail('FIELDS','请按手册提示操作。',400);
    return transaction(()=>{
      const before=getSummer(account,context),{profile:p,summer:v}=before;
      const book=v.books[story],route=stories[story];
      const row=one('SELECT receipt FROM summer_receipts WHERE account=? AND request_id=?',account,requestId);
      if(row){
        const receipt=JSON.parse(row.receipt);
        if(receipt.story!==story||receipt.action!==action||receipt.facet!==facet||receipt.answer!==answer||
           receipt.ticket!==ticket||receipt.after!==book.ticket)
          fail('CONFLICT','回执已变化，请从手册重新查看。');
        return {...before,receipt,replayed:true};
      }
      if(story==='pocket'&&!v.books.strange.done||story==='secret'&&!v.books.pocket.done||
        story==='awaken'&&!v.books.secret.done)
        fail('CHAPTER','请先完成上一章魔镜调查。');
      if(potion&&book.locked)fail('CHAPTER','请先完成上一个精灵药水故事。');
      const picking=story==='duanwu'&&action==='pick';
      const current=picking&&book.step===1&&p.scene==='7'?['pick','7','calamus']:route[book.step];
      if(!current||current[0]!==action||book.ticket!==ticket)fail('ORDER','线索有变化，请重新翻开手册。');
      if(current[1]!==p.scene||p.visitOwner||p.visitTeamId)fail('PLACE','请到线索标记的地点再试。');
      if(['10','spaceStation','peanutplanet','blackHole'].includes(p.scene)&&!v.helmet)fail('HELMET','请先戴好太空头盔。');
      if(['captain','secret','awaken'].includes(story)&&['ballRoom','inn','ditch'].includes(p.scene)&&
        (!['shark','10033'].includes(String(p.outfit?.hat))||
         !p.inventory.caps.some(row=>['shark','10033'].includes(String(row?.[0])))))
        fail('SHARK','请先戴好码头的鲨鱼帽。');
      if(quiz&&!potion&&answer!==current[2])fail('ANSWER','再仔细看看手册里的提示吧。');
      if(isDeploymentDraining?.())fail('PAUSE','服务器正在更新，请稍后再试。',503);
      let {step,marks}=book,spent=false;
      let exchange;
      if(potion){
        ({step,marks}=advancePotion(book,current,body,fail));
      }else if(story==='secret'&&action==='supply'){
        const {rations:food}=rations(p,true);
        exchange=[{id:food.id,count:5,left:food.n}];
        step++;
      }else if(story==='captain'&&action==='trade'){
        const before=herbs(p,true).herbs;
        exchange=before.map(({id,n})=>({id,count:3,left:n-3}));
        step++;
      }else if(story==='mirage'&&action==='exchange'){
        // 只有明确确认交换才能扣一颗。原单重发已在上方处理。
        const index=p.inventory.gems.findIndex(rainbow);
        if(index<0)fail('CRYSTAL','还缺一颗炫彩石，到花生矿场找找吧。');
        p.inventory.gems.splice(index,1);
        step++;
      }else if(picking){
        const bit=answer==='mugwort'?1:2;
        if(marks&bit)fail('PICKED','这束已经放进竹篮了。');
        marks|=bit;
        if(marks===3)step++;
      }else if(story==='frog'&&frogCollect(action)){
        ({step,marks,spent}=gatherFrogItem(book,fail));
      }else if(reflect){
        const bit=1<<facet;
        if(marks&bit)fail('REFLECTED','这位小盒子已经清醒了，帮帮下一位吧。');
        marks|=bit;
        if(marks===7)step++;
      }else if(clean){
        if(marks&(1<<facet))fail('CLEAN','这块已经擦干净了。');
        marks|=1<<facet;
        if(marks===31)step++;
      }else{
        if(story==='frog'&&p.scene==='boomzone'&&inBattle?.(account))
          fail('BATTLE','正在传雷，等这一局结束再找雷老虎。');
        step++;
      }
      const done=step===route.length;
      let reward;
      if(done&&story==='gala'){
        if(book.stationOnly)fail('STATION','请去中央车站领取今天的五彩环家具。');
        const stock=p.inventory.furniture;
        const missing=GALA_SET.filter(item=>!stock.some(row=>row?.[0]===item.id));
        if(stock.length+missing.length>LIFE_RULES.maxFurniture)
          fail('STOCK','家具仓库位置不够，请先腾出 '+missing.length+' 个空位。');
        for(const item of missing)stock.push([item.id,item.name,0,'Infinity']);
        reward={furniture:missing.map(item=>item.id)};
      }
      if(done&&(story==='rings'||story==='frog')){
        const id=story==='rings'?prize:'princessWand';
        addMagicStack(p.inventory.items,magicItem(id),1,()=>fail('FULL','道具背包已满，整理后可以继续。'));
        reward={id,count:1};
      }
      // Kept in the story basket only. It is neither a tradable item nor
      // an old XML SKU. The farm can later spend the single date.
      const dates=done&&story==='duanwu'?1:0;
      if(dates)reward={id:'duanwuDate',count:1};
      p.summerStories??={};
      p.summerStories[story]={step,marks,...(spent?{spent}:{}),...(dates?{dates}:{})};
      persist(p);
      const next=getSummer(account,context);
      const receipt={story,action,ticket,requestId,...(potion?{account,server:p.server,scene:p.scene,createdAt:now()}:{}),...(indexed?{facet}:quiz?{answer}:{}),step,marks,
        ...(story==='mirage'&&action==='exchange'?{cost:{id:'12027',count:1},equipment:true}:{}),
        ...(exchange?{exchange}:{}),
        after:next.summer.books[story].ticket,changed:true,...(reward?{reward}:{})};
      run('INSERT INTO summer_receipts(account,request_id,receipt) VALUES(?,?,?)',account,requestId,JSON.stringify(receipt));
      if(potion){
        const page=next.summer.books[story];
        page.last=receipt;
        // The final receipt unlocks the following page in this same response.
        if(done&&page.next)return {...getSummer(account,context),receipt,replayed:false};
      }
      return {...next,receipt,replayed:false};
    });
  }
  return {getSummer,summerAction};
}
