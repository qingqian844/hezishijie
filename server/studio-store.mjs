/* 涂鸦展示、故事泡泡机。作者明确投稿后只有自己和审稿人可见。未开放公开写入或自动过审接口。
 * Every request is scoped to the saved AND live location of the same session.
 */
import {randomUUID,createHash} from 'node:crypto';
import {ApiError} from './auth.mjs';
import {createExhibitAwards} from './studio-exhibits.mjs';
import {checkStory,STORY_EXAMPLES,STORY_TOPICS} from './studio-stories.mjs';
import {checkDrawing,checkHatName,STUDIO_EXAMPLES} from './studio-sketches.mjs';

import {createHeroContest,heroRound} from './studio-hero.mjs';
import {createYearDesk,validateYear,yearSubmit,yearDeskAction} from './studio-new-year.mjs';
import {createPrincessContest} from './studio-princess.mjs';
import {createFilmClub,filmAction} from './studio-film-club.mjs';
import {princessRound,princessMark} from './princess-round.mjs';

import {createThanksContest,thanksRound,retireThanksPrint} from './studio-thanks.mjs';

const fail=(status,code,message)=>{throw new ApiError(status,code,message);};
const channels={
  story:{scene:'book',examples:STORY_EXAMPLES,validate:checkStory,submit:'storySubmitted',view:'storyRead'},
  paint:{scene:'paintingRoom',examples:STUDIO_EXAMPLES,validate:checkDrawing,submit:'paintingSubmitted',view:'paintingViewed'}
};
const pageSize=6,maxPage=1000;
const artistHat='springArtist';
const hasArtistHat=p=>p.inventory.caps.some(row=>row[0]===artistHat);
const allowed={
  heroRules:[],claimHero:['id','period','confirmed'],
  thanksRules:[],voteThanks:['id','period','confirmed'],claimThanks:['id','period','confirmed'],
  claimThanksHat:['id','period','confirmed'],
  princessRules:[],claimPrincess:['id','period','confirmed'],
  claimExhibit:['id','owner','server','confirmed'],checkExhibit:['id','owner'],
  claimOlympic:['id'],claimSpringHat:['id'],list:['page','mine'],submit:['requestId','content','forReview'],view:['id'],withdraw:['id']
};
function validate(body,channel){
  if(validateYear(channel,body))return true;
  const hero=channel==='story'&&body?.action==='submit'&&body.content?.topic==='hero';
  const paintTopic=channel==='paint'&&(body?.action==='list'||body?.action==='submit')&&['spring','olympic','princess','thanks','mother','snake'].includes(body.topic);
  const mother=paintTopic&&body.action==='submit'&&body.topic==='mother';
  const thanks=paintTopic&&body.action==='submit'&&body.topic==='thanks';
  const honors=paintTopic&&body.action==='list'&&body.topic==='thanks'&&body.mine===false&&body.honors===true;
  const entry=thanks||paintTopic&&body.action==='submit'&&body.topic==='olympic';
  const princess=paintTopic&&body.action==='submit'&&body.topic==='princess';
  if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.action!=='string'||
    ['heroRules','claimHero'].includes(body.action)&&channel!=='story'||
    !Object.hasOwn(allowed,body.action)||['claimExhibit','checkExhibit','claimSpringHat','claimOlympic','princessRules','claimPrincess','thanksRules','voteThanks','claimThanks','claimThanksHat'].includes(body.action)&&channel!=='paint'||Object.keys(body).some(k=>k!=='action'&&!allowed[body.action].includes(k)&&
      !(mother&&k==='confirmed')&&!(hero&&(k==='period'||k==='confirmed'))&&!(k==='topic'&&(paintTopic||channel==='story'&&body.action==='list'))&&!(k==='hatName'&&entry)&&!(princess&&(k==='marker'||k==='period'))&&!(thanks&&k==='period')&&!(honors&&k==='honors')))
    fail(400,'STUDIO_FIELDS','作品操作无效。');
  if(body.action==='heroRules'||body.action==='princessRules'||body.action==='thanksRules')return;
  if(mother&&body.confirmed!==true)fail(400,'STUDIO_MOTHER_CONFIRM','请确认投稿并同意审核后在本机匿名展出。');
  if((hero||body.action==='claimHero')&&(body.confirmed!==true||!Number.isSafeInteger(body.period)))
    fail(400,'STUDIO_HERO_CONFIRM','请确认本期征文及本机匿名展出或领帽信息。');
  if(thanks&&!Number.isSafeInteger(body.period)||['voteThanks','claimThanks','claimThanksHat'].includes(body.action)&&(body.confirmed!==true||!Number.isSafeInteger(body.period)))
    fail(400,'STUDIO_THANKS_CONFIRM','请先核对感恩盒帽赛的期次和确认信息。');
  if(princess&&(body.marker!==princessMark||!Number.isSafeInteger(body.period))||
     body.action==='claimPrincess'&&(body.confirmed!==true||!Number.isSafeInteger(body.period)))
    fail(400,'STUDIO_MARKER','请先核对参赛标记、期次和确认信息。');
  if(body.action==='submit'){
    if(typeof body.requestId!=='string'||!/^[a-zA-Z0-9_-]{12,64}$/.test(body.requestId)||body.forReview!==true)
      fail(400,'STUDIO_CONSENT','请确认将作品投稿，审核通过后会展示给其他盒子。');
  }else if(body.action==='list'){
    if(channel==='story'&&Object.hasOwn(body,'topic')&&(typeof body.topic!=='string'||!Object.hasOwn(STORY_TOPICS,body.topic)))
      fail(400,'STORY_TOPIC','请选择投稿箱里的专题。');
    if(!Number.isSafeInteger(body.page)||body.page<1||body.page>maxPage||typeof body.mine!=='boolean')
      fail(400,'STUDIO_PAGE','页码无效。');
  }else if(typeof body.id!=='string'||!/^[a-zA-Z0-9-]{1,64}$/.test(body.id))fail(400,'STUDIO_ID','请选择作品。');
}
export function createStudioStore({db,one,run,now,transaction,requireProfile,persist,getLiveActor,recordSceneStep,assertCanSpeak,isDeploymentDraining,reserved}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS studio_works(
      id TEXT PRIMARY KEY,channel TEXT NOT NULL,account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      request_id TEXT NOT NULL,sha TEXT NOT NULL,content TEXT,submitted_at INTEGER NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected','withdrawn')),reviewed_at INTEGER,
      UNIQUE(account,channel,request_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS studio_spring(
      work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS studio_olympic_hats(
      work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
      hat_name TEXT NOT NULL CHECK(length(hat_name) BETWEEN 1 AND 12)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS studio_olympic_prizes(
      work_id TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
      account TEXT NOT NULL UNIQUE REFERENCES users(account) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('grand','merit')),selected_at INTEGER NOT NULL,
      claimed_at INTEGER,coins_before INTEGER,
      CHECK((claimed_at IS NULL)=(coins_before IS NULL))
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS studio_cancel_selection AFTER UPDATE OF state ON studio_works
      WHEN NEW.state IN ('withdrawn','rejected') BEGIN
        DELETE FROM studio_olympic_prizes WHERE work_id=NEW.id AND claimed_at IS NULL;
      END;
    CREATE INDEX IF NOT EXISTS studio_wall ON studio_works(channel,state,reviewed_at DESC,id);
    CREATE INDEX IF NOT EXISTS studio_author ON studio_works(account,channel,submitted_at DESC,id);
  `);
  const exhibits=createExhibitAwards({db,persist,isDeploymentDraining});
  const hero=createHeroContest({db,one,run,persist,reserved,isDeploymentDraining});
  const newYear=createYearDesk({db,one,run,isDeploymentDraining});
  const thanks=createThanksContest({db,one,run,isDeploymentDraining,persist});
  const princess=createPrincessContest({db,run,persist,isDeploymentDraining});
  const film=createFilmClub({db,one,run,assertCanSpeak,isDeploymentDraining});
  function location(account,context,channel){
    const p=requireProfile(account);
    const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
    if(!Object.hasOwn(channels,channel)||!live||live.server!==p.server||live.scene!==p.scene||p.scene!==channels[channel].scene)
      fail(409,'STUDIO_SCENE','请回到对应场景连接成功后再试。');
    return p;
  }
  // Box News 260 names the Mother's Day drawing contest. Keep its anonymous
  // works out of public named galleries and TuiTui, sharing the artist's
  // quotas, duplicate checks and submission keys with ordinary paintings.
  const desk=channel=>channel==='paint'?"w.channel IN (?,'mother')":"w.channel=?";
  function show(row,p){
    const content=JSON.parse(row.content);
    if(row.channel==='story'&&content?.topic==='hero')return hero.work(row,p,content);
    const mine=row.account===p.account,spring=row.channel==='paint'&&row.spring;
    if(row.channel==='mother')return {id:row.id,content:checkDrawing(content),topic:'mother',mine,state:row.state,
      title:mine?'我的作品':'匿名作品',submittedAt:row.submitted_at};
    const eligible=mine&&spring&&row.state==='approved';
    const prize=row.hat_name&&row.state==='approved'&&row.award_kind?
      {kind:row.award_kind,...(mine?{claimed:row.claimed_at!==null}:{})}:null;
    return {id:row.id,content,...(spring?{topic:'spring'}:{}),mine,state:row.state,
      ...(row.hat_name?{topic:'olympic',hatName:row.hat_name}:{}),
      ...exhibits.details(row,mine),
      ...princess.details(row,mine,now()),
      ...thanks.details(row,p.account,now()),
      ...newYear.details(row,mine),
      ...(prize?{olympicPrize:prize}:{}),
      ...(eligible?{springHat:hasArtistHat(p)?'owned':'available'}:{}),
      title:row.channel==='story'?(row.account===p.account?'我':row.author||'小盒子'):
        row.account===p.account?'我的作品':(row.author||'小盒子')+'的作品',submittedAt:row.submitted_at};
  }
  function blocked(p){
    return [`NOT EXISTS (SELECT 1 FROM social_blocks b WHERE
      (b.actor=? AND b.target=w.account) OR (b.actor=w.account AND b.target=?))`,p.account,p.account];
  }
  // 画稿保持纯笔迹；单独登记专题，不改旧稿、审阅、配图与查重的原始内容。
  const springEntry='EXISTS(SELECT 1 FROM studio_spring s WHERE s.work_id=w.id)';
  const yearEntry='(SELECT y.station FROM studio_year_entries y WHERE y.work_id=w.id)';
  const hatEntry='(SELECT h.hat_name FROM studio_olympic_hats h WHERE h.work_id=w.id)';
  const source="SELECT w.*,"+springEntry+" AS spring,"+hatEntry+" AS hat_name,json_extract(u.profile,'$.name') author,"+
    yearEntry+" AS year_station,gratitude.period AS thanks_period,gratitude.hat_name AS thanks_name,"+
    " entry.period AS entry_period,award.selected_at,award.receipt AS princess_receipt,"+
    " prize.kind AS award_kind,prize.claimed_at,prize.coins_before FROM studio_works w JOIN users u ON u.account=w.account"+
    " LEFT JOIN studio_olympic_prizes prize ON prize.work_id=w.id AND prize.account=w.account"+
    " LEFT JOIN studio_thanks gratitude ON gratitude.work_id=w.id"+
    " LEFT JOIN studio_princess entry ON entry.work_id=w.id"+
    " LEFT JOIN studio_princess_awards award ON award.work_id=w.id AND award.account=w.account AND award.period=entry.period";
  function list(p,channel,page=1,mine=false,topic,honors=false){
    const extra=mine||topic==='mother'?[]:channels[channel].examples.filter(w=>!topic||(w.content.topic||'free')===topic);
    const [filter,...args]=mine?["w.account=? AND w.state<>'withdrawn'",p.account]:blocked(p);
    const wall=channel==='paint'&&topic==='mother'?'mother':channel;
    let where=" WHERE "+(mine&&!topic?desk(channel):"w.channel=?")+" AND "+(mine?'':"w.state='approved' AND ")+filter;
    if(channel==='story')where+=hero.filter(topic,mine);
    if(channel==='paint'&&topic==='spring')where+=' AND '+springEntry;
    else if(channel==='paint'&&topic==='snake')where+=' AND '+yearEntry+' IS NOT NULL';
    else if(channel==='paint'&&topic==='princess')where+=' AND EXISTS(SELECT 1 FROM studio_princess e WHERE e.work_id=w.id)';
    else if(channel==='paint'&&topic==='thanks')where+=' AND EXISTS(SELECT 1 FROM studio_thanks h WHERE h.work_id=w.id)';
    else if(channel==='paint'&&topic==='olympic')where+=' AND '+hatEntry+' IS NOT NULL';
    else if(topic&&wall!=='mother'){where+=" AND coalesce(json_extract(w.content,'$.topic'),'free')=?";args.push(topic);}
    if(honors){
      where+=' AND EXISTS(SELECT 1 FROM studio_thanks_places t WHERE t.work_id=w.id AND t.author=w.account AND t.period<=?)';
      args.push(thanks.honors(now()));
    }
    const count=one('SELECT COUNT(*) n FROM studio_works w'+where,wall,...args).n;
    const pages=Math.max(1,Math.min(maxPage,Math.ceil((count+extra.length)/pageSize)));
    page=Math.min(page,pages);
    const start=(page-1)*pageSize;
    const order=honors?'gratitude.period DESC,(SELECT t.place FROM studio_thanks_places t WHERE t.work_id=w.id)':
      mine?'w.submitted_at DESC,w.id':topic==='thanks'?'gratitude.period DESC,w.reviewed_at DESC,w.id':'w.reviewed_at DESC,w.id';
    const works=db.prepare(source+where+' ORDER BY '+order+' LIMIT ? OFFSET ?')
      .all(wall,...args,pageSize,start).map(row=>show(row,p));
    if(start+pageSize>count){
      works.push(...extra.slice(Math.max(0,start-count),start+pageSize-count));
    }
    return {account:p.account,scene:p.scene,server:p.server,channel,works,page,pages,mine,...(topic?{topic}:{}),...(honors?{honors:true}:{})};
  }
  function getStudio(account,channel,context){
    return transaction(()=>list(location(account,context,channel),channel));
  }
  function studioAction(account,channel,body,context){
    if(channel==='story'&&filmAction(body))return transaction(()=>film(location(account,context,channel),body,context,now()));
    const year=validate(body,channel);
    return transaction(()=>{
      const p=location(account,context,channel),rule=channels[channel],time=now();
      const response={account,scene:p.scene,server:p.server,channel};
      if(year){
        newYear.owner(p,body);
        if(yearDeskAction(body.action))return {...response,...newYear.act(p,channel,body,time)};
      }
      const scope=desk(channel);
      const advance=(key,id)=>{
        if(recordSceneStep(p,key,id)){
          response.profile=persist(p);response.advanced=true;
        }
      };
      if(body.action==='heroRules')return {...response,serverTime:time,round:heroRound(time)};
      if(body.action==='claimHero'){
        const row=one(source+" WHERE w.id=? AND w.channel='story' AND w.account=?",body.id,account);
        const result=hero.claim(row,p,body,time);
        return {...response,...result,profile:p,work:show(row,p)};
      }
      if(body.action==='thanksRules')return {...response,serverTime:time,round:thanksRound(time)};
      if(body.action==='claimThanks'||body.action==='claimThanksHat'){
        const row=one(source+' WHERE w.id=? AND w.account=?',body.id,account);
        const result=body.action==='claimThanksHat'?thanks.claimHat(row,p,body,time):thanks.claim(row,p,body,time);
        return {...response,...result,profile:p,work:show(row,p)};
      }
      if(body.action==='voteThanks'){
        const [filter,...args]=blocked(p);
        const row=one(source+" WHERE w.id=? AND w.channel='paint' AND w.state='approved' AND "+filter,body.id,...args);
        const result=thanks.vote(row,account,body.period,time);
        return {...response,...result,work:show(row,p)};
      }
      if(body.action==='princessRules')return {...response,serverTime:time,contest:princessRound(time)};
      if(body.action==='claimPrincess'){
        const row=one(source+' WHERE w.id=? AND w.account=?',body.id,account);
        const result=princess.claim(row,p,body,time);
        return {...response,...result,profile:p,work:show(one(source+' WHERE w.id=?',row.id),p)};
      }
      if(body.action==='list')return list(p,channel,body.page,body.mine,body.topic,body.honors);
      if(body.action==='submit'){
        const draft=rule.validate(body.content),content=JSON.stringify(draft);
        const yearly=yearSubmit(channel,body);
        const destination=channel==='paint'&&body.topic==='mother'?'mother':channel;
        const contest=channel==='story'&&draft.topic==='hero';
        const hatName=channel==='paint'&&body.topic==='olympic'?checkHatName(body.hatName):null;
        const grateful=channel==='paint'&&body.topic==='thanks',thanksName=grateful?checkHatName(body.hatName):null;
        // 作品查重保持原题文指纹，不能靠换专题重复投稿；同一回执也不能改投。
        const base=channel==='story'&&draft.topic?JSON.stringify({title:draft.title,text:draft.text}):content;
        const sha=createHash('sha256').update(base).digest('hex');
        const previous=one(source+' WHERE '+scope+' AND w.account=? AND w.request_id=?',channel,account,body.requestId);
        if(previous){
          if(!!previous.year_station!==yearly||previous.channel!==destination||contest&&hero.record(previous.id,account)?.period!==body.period||
             previous.thanks_period!==(grateful?body.period:null)||previous.thanks_name!==thanksName||
             previous.entry_period!==(body.topic==='princess'?body.period:null)||
             !!previous.spring!==(body.topic==='spring')||previous.hat_name!==hatName||previous.sha!==sha||previous.content!==content||previous.state==='withdrawn')fail(409,'STUDIO_REPLAY','该次投稿已处理，请重新打开我的作品。');
          return {...response,work:show(previous,p),replayed:true};
        }
        newYear.match(p,channel,body,content);
        assertCanSpeak(account,context.ip);
        const today=Math.floor((time+28800000)/86400000)*86400000-28800000;
        if(one('SELECT COUNT(*) n FROM studio_works w WHERE '+scope+' AND account=? AND submitted_at>=?',channel,account,today).n>=8)
          fail(409,'STUDIO_DAILY','今天已投稿 8 次，明天再来吧。');
        if(one("SELECT COUNT(*) n FROM studio_works w WHERE "+scope+" AND account=? AND state<>'withdrawn'",channel,account).n>=12)
          fail(409,'STUDIO_FULL','已保存 12 件作品。可先在我的作品中撤回旧作。');
        if(one("SELECT 1 FROM studio_works w WHERE "+scope+" AND account=? AND sha=? AND state<>'withdrawn'",channel,account,sha))
          fail(409,'STUDIO_DUPLICATE','已经投过这件作品啦，快去我的作品看看吧。');
        const id=randomUUID();
        run("INSERT INTO studio_works VALUES(?,?,?,?,?,?,?,'pending',NULL)",id,destination,account,body.requestId,sha,content,time);
        if(channel==='paint'&&!Object.hasOwn(body,'topic'))exhibits.register(id,account,sha);
        if(channel==='paint'&&body.topic==='spring')run('INSERT INTO studio_spring(work_id) VALUES(?)',id);
        if(channel==='paint'&&body.topic==='princess')princess.enter(id,body,time);
        if(yearly)newYear.enter(id,p);
        if(contest)hero.enter(id,account,body.period,time);
        if(grateful)thanks.enter(id,account,body.period,thanksName,time);
        if(hatName)run('INSERT INTO studio_olympic_hats(work_id,hat_name) VALUES(?,?)',id,hatName);
        advance(rule.submit,id);
        return {...response,work:show(one(source+' WHERE w.id=?',id),p),replayed:false};
      }
      if(body.action==='claimExhibit'||body.action==='checkExhibit'){
        const row=one(source+" WHERE w.id=? AND w.account=? AND w.channel='paint'",body.id,account);
        const award=exhibits.settle(p,row,body,time);
        return {...response,...award,profile:p,work:show(row,p)};
      }
      if(body.action==='claimOlympic'){
        // 7k7k 501618 names the prizes and the ceremony at station 8. Only
        // the local reviewer selects a winning work, never the author client.
        if(p.server!==8)fail(409,'STUDIO_STATION','请在 8 号站台的盒子书屋画室领取。');
        const row=one(source+" WHERE w.id=? AND w.channel='paint' AND w.account=? AND w.state='approved'",body.id,account);
        if(!row?.hat_name||!row.award_kind)fail(409,'STUDIO_OLYMPIC','请打开本人已获奖的奥运盒帽作品。');
        const kind=row.award_kind,grand=kind==='grand',amount=grand?0:5000;
        const replayed=row.claimed_at!==null,coinsBefore=row.coins_before??p.coins;
        const receipt={id:row.id,kind,hatId:grand?'olympicArtist':null,amount,coinsBefore,coinsAfter:coinsBefore+amount,
          claimedAt:row.claimed_at??time};
        if(!replayed){
          if(grand){
            if(p.inventory.caps.length>=10000)fail(409,'STUDIO_FULL','请先给创意小画家盒帽留出背包空位。');
            if(p.inventory.caps.some(r=>r[0]===receipt.hatId))fail(409,'STUDIO_OLYMPIC','创意小画家盒帽已在背包中。');
            p.inventory.caps.push([receipt.hatId,'创意小画家',0,'Infinity','festival-v1']);
          }else p.coins+=amount;
          const saved=run('UPDATE studio_olympic_prizes SET claimed_at=?,coins_before=? WHERE work_id=? AND account=? AND claimed_at IS NULL',
            time,coinsBefore,row.id,account);
          if(saved.changes!==1)fail(409,'STUDIO_OLYMPIC','评奖结果已更新，请重新打开。');
          persist(p);
        }
        return {...response,profile:p,work:show(one(source+' WHERE w.id=?',row.id),p),receipt,replayed};
      }
      if(body.action==='claimSpringHat'){
        const row=one(source+" WHERE w.id=? AND w.channel='paint' AND w.account=? AND w.state='approved' AND "+springEntry,body.id,account);
        if(!row)fail(409,'STUDIO_SPRING','请从本人已展示的春日参展作品领取。');
        // 盒帽是永久活动物，不可转卖或消耗。多张画、重试和换服共用一件。
        const replayed=hasArtistHat(p);
        if(!replayed){
          if(p.inventory.caps.length>=10000)fail(409,'STUDIO_FULL','请先给小画家盒帽留出背包空位。');
          p.inventory.caps.push([artistHat,'小画家盒帽',0,'Infinity','festival-v1']);
          persist(p);
        }
        return {...response,profile:p,work:show(row,p),replayed};
      }
      if(body.action==='withdraw'){
        const row=one('SELECT state,channel FROM studio_works w WHERE id=? AND account=? AND '+scope,body.id,account,channel);
        if(!row)fail(404,'STUDIO_MISSING','这件作品不在了。');
        newYear.withdraw(channel,body);
        if(row.channel==='paint'){
          if(row.state!=='withdrawn')thanks.beforeWithdrawal(body.id,time);
          if(row.state==='approved'&&retireThanksPrint(db,body.id,p))response.profile=persist(p);
          // A lost reply must refresh the backpack without changing a
          // keepsake the owner may have put back on since withdrawing.
          else if(one('SELECT 1 FROM studio_thanks_hats WHERE work_id=?',body.id))response.profile=p;
        }
        run("UPDATE studio_works SET state='withdrawn',content=NULL WHERE id=?",body.id);
        run('DELETE FROM studio_spring WHERE work_id=?',body.id);
        run('DELETE FROM studio_princess WHERE work_id=?',body.id);
        run('DELETE FROM studio_thanks WHERE work_id=?',body.id);
        run('DELETE FROM studio_olympic_hats WHERE work_id=?',body.id);
        return {...response,...(year?{topic:body.topic,id:body.id}:{}),withdrawn:true,replayed:row.state==='withdrawn'};
      }
      let work=rule.examples.find(item=>item.id===body.id);
      if(!work){
        const [filter,...args]=blocked(p);
        const row=one(source+" WHERE "+scope+" AND w.id=? AND w.state<>'withdrawn' AND (w.account=? OR (w.state='approved' AND "+filter+"))",channel,body.id,account,...args);
        if(!row)fail(404,'STUDIO_MISSING','这件作品不在了。');
        work=show(row,p);
      }
      // Opening your own submission, listing thumbnails or refreshing never counts.
      if(!work.mine)advance(rule.view,work.id);
      return {...response,work};
    });
  }
  return {getStudio,studioAction,thanksHatPicture:thanks.picture};
}
