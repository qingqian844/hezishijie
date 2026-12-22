// Chapter proofs are account achievements, not client progress. An old win,
// an acquired gear item or a recorded expedition can satisfy a later lesson.
// A repeatable objective states its *cumulative* threshold explicitly.
import {ApiError} from './auth.mjs';
import {relicStock} from './kunta-relics.mjs';
import {journey} from './yinwei-journey-catalog.mjs';
import {kuntaGrowth} from './kunta-combat.mjs';
import {ONLINE_GIFT_RULES} from './online-gift-catalog.mjs';

const fail=(code,message)=>{throw new ApiError(409,'JOURNEY_'+code,message);};
const games={pinball:'gamehall',jiaozi:'nongshe'};
export function createJourney({towerProgress,db,one,all,run,now,getLiveActor,items,addXp,event,write,persist,idle}){
  db.exec(`CREATE TABLE IF NOT EXISTS journey_game_starts(
    ticket TEXT PRIMARY KEY REFERENCES reward_tickets(token_hash) ON DELETE CASCADE,
    scene TEXT NOT NULL,server INTEGER NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS journey_game_counts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    game TEXT NOT NULL,n INTEGER NOT NULL CHECK(n BETWEEN 1 AND 2),
    PRIMARY KEY(account,game)) STRICT;
  CREATE TABLE IF NOT EXISTS journey_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    mission INTEGER NOT NULL,receipt TEXT NOT NULL CHECK(json_valid(receipt)),stamp INTEGER NOT NULL,
    PRIMARY KEY(account,mission)) STRICT;`);
  function mark(p,game,ticket){
    if(!Object.hasOwn(games,game)||games[game]!==p.scene||p.visitOwner||p.visitTeamId)return;
    run('INSERT INTO journey_game_starts VALUES(?,?,?)',ticket,p.scene,p.server);
  }
  function settled(p,row,score){
    if(!Object.hasOwn(games,row.game_id)||score<1||p.visitOwner||p.visitTeamId||games[row.game_id]!==p.scene)return;
    if(run('DELETE FROM journey_game_starts WHERE ticket=? AND scene=? AND server=?',
      row.token_hash,p.scene,p.server).changes)
      run(`INSERT INTO journey_game_counts VALUES(?,?,1)
        ON CONFLICT(account,game) DO UPDATE SET n=min(n+1,2)`,p.account,row.game_id);
  }
  function proofs(p,state){
    const a=p.account;
    const towers=new Set(all(`SELECT target_id FROM yinwei_tower_completions WHERE account=? AND outcome='won' AND qualified=1
      UNION SELECT target_id FROM yinwei_upper_tower_completions WHERE account=? AND outcome='won' AND qualified=1`,a,a).map(row=>row.target_id));
    const won=(kind,cond)=>one(`SELECT count(*) AS n FROM kunta_events WHERE account=? AND source_kind=? AND ${cond}`,a,kind).n;
    const training=won('dojo',"json_extract(payload,'$.kind')='claimTraining'");
    const rank=Math.max(0,...items(a).map(row=>row.rank));
    const gear=state.loadout.auxiliary.filter(Boolean).length;
    const points=Object.fromEntries(all('SELECT game,n FROM journey_game_counts WHERE account=?',a).map(r=>[r.game,r.n]));
    const achieved={
      training:training>0,doubleTraining:training>=2,rank:rank>0,forge:rank>1,
      gear:gear>0,pair:gear>=2,growth:kuntaGrowth(state.totalXp).level>=5,
      garden:!!one("SELECT 1 FROM yard_events WHERE actor=? AND owner!=? AND (kind='pollen' OR kind GLOB 'weed[0-8]') LIMIT 1",a,a),
      spar:won('sparring',"json_extract(payload,'$.prize')='awarded'")>0,
      title:won('leitai',"json_extract(payload,'$.titleWon')=1")>0||won('sparring',"json_extract(payload,'$.titleWon')=1")>0,
      duel:!!one("SELECT 1 FROM yinwei_duel_completions WHERE account=? AND outcome IN('won','lost','draw') LIMIT 1",a),
      relief:won('dojo',"json_extract(payload,'$.kind')='useTonic'")>0,
      tonic:won('dojo',"json_extract(payload,'$.kind')='useTonic' AND json_extract(payload,'$.itemId')='60040005'")>0,
      food:points.jiaozi>=1,foodPair:points.jiaozi>=2,ball:points.pinball>=1,marbles:points.pinball>=2
    };
    const bounty=!!one("SELECT 1 FROM kunta_events WHERE account=? AND source_kind='bounty-paid' LIMIT 1",a);
    return lesson=>lesson.id===10&&bounty?true:lesson.rule==='explore'?Object.hasOwn(state.explored||{},lesson.key):
      lesson.rule==='tower'?towers.has(lesson.target):achieved[lesson.rule]===true;
  }
  function view(p,state){
    const done=new Map(all('SELECT mission,receipt FROM journey_receipts WHERE account=?',p.account)
      .map(row=>[row.mission,JSON.parse(row.receipt)]));
    const rows=one('SELECT count(*) AS n FROM yinwei_chapter_completions WHERE account=? AND mission_id BETWEEN 1 AND 8',p.account).n;
    // Pre-ledger saves can already have all eight signed-off lessons in the
    // server's mission state. Do not issue their old rewards a second time.
    const legacy=rows<8&&one('SELECT data FROM yinwei_mission_state WHERE account=?',p.account);
    const prior=legacy&&JSON.parse(legacy.data);
    const intro=prior?.index===8&&Array.isArray(prior.completed)&&prior.completed.length===8&&
      prior.completed.every((r,i)=>r?.id===i+1&&typeof r.receiptId==='string'&&r.receiptId.length>=8&&Number.isSafeInteger(r.completedAt))?8:rows;
    const proof=state?proofs(p,state):()=>false;
    const route=state?towerProgress(p.account):null;
    let enabled=!!state&&intro===8;
    const chapters=journey.map(ch=>{
      const open=enabled;
      const lessons=ch.lessons.map(l=>{
        const receipt=done.get(l.id);
        const can=open&&(l.branch||enabled);
        const status=receipt?'completed':!can?'locked':proof(l)?'ready':'active';
        if(!receipt&&!l.branch)enabled=false;
        // Keep the original lesson and proof. Only its navigation detours
        // to the next keeper until the intended destination is playable.
        const via=status==='active'&&l.rule==='tower'&&route&&Number(l.destination[5])>route.floor?
          {floor:route.floor,target:route.keeper.targetId,destination:route.keeper.scene,name:route.keeper.name}:null;
        return {...l,status,...(receipt?{receipt}:{}),...(via?{via}:{})};
      });
      return {chapter:ch.chapter,name:ch.name,bonus:{...ch.bonus},open,paid:enabled,lessons};
    });
    return {account:p.account,server:p.server,scene:p.scene,revision:state?.revision??0,enrolled:!!state,
      intro,chapters,cleared:done.size,stock:state?relicStock(state):{},max:123};
  }
  function check(p,context,b){
    const live=context?.sessionId&&getLiveActor(p.account,{sessionId:context.sessionId});
    if(!live||p.scene!==live.scene||p.server!==live.server||b.scene!==p.scene||b.server!==p.server||
       p.visitOwner&&p.visitOwner!==p.account||p.visitTeamId||['dada','divingroom'].includes(p.scene))
      fail('LOCATION','请回自己所在的公共场景，连接后再完成使命。');
  }
  function complete(p,state,b){
    idle(p.account);
    const ch=view(p,state).chapters.find(c=>c.lessons.some(l=>l.id===b.lesson));
    const lesson=ch?.lessons.find(l=>l.id===b.lesson);
    if(!lesson||lesson.status==='locked')fail('LOCKED','前一节主线尚未完成。');
    if(lesson.status==='completed')fail('DONE','这节使命已经领过了。');
    if(lesson.status!=='ready')fail('GOAL','请先完成这节的实际目标。');
    const bonus=!lesson.branch&&ch.lessons.filter(l=>!l.branch).at(-1).id===lesson.id?ch.bonus:null;
    const receipt={lesson:lesson.id,chapter:ch.chapter,name:lesson.name,xpAdded:addXp(state,50),bonus};
    if(bonus?.id==='60040005'){
      const bag=p.inventory.items;
      if(bag.length+bonus.quantity>ONLINE_GIFT_RULES.maxItems)fail('FULL','请先给人参叶留出 '+bonus.quantity+' 个背包空位。');
      for(let n=0;n<bonus.quantity;n++)bag.push([bonus.name,bonus.id,3]);
      persist(p);
    }else if(bonus){
      const stock=state.journeyStock??={};
      stock[bonus.id]=(stock[bonus.id]??0)+bonus.quantity;
    }
    state.chapterCount++;state.revision++;
    run('INSERT INTO journey_receipts VALUES(?,?,?,?)',p.account,lesson.id,JSON.stringify(receipt),now());
    if(!event(p.account,'journey',String(lesson.id),receipt))throw Error('Duplicate journey grant');
    write(p.account,state);
    return {lessonReceipt:receipt};
  }
  return {mark,settled,view,check,complete};
}
