import {HOME_MODELS} from './home-model-catalog.mjs';
import {clientIp} from './client-ip.mjs';
import {hasPublicText,describePublicText} from './moderation-content.mjs';
import { ApiError, createRateLimiter, hashPassword, requireAccount, requireName, requirePassword, sessionCookie, verifyLoginPassword } from './auth.mjs';
import {zodiacPrice,zodiacShow} from './zodiac-sale.mjs';
import { CATALOG, REWARD_RULES, SKINS, SKIN_COLORS, STARTER_SPIRITS } from './catalog.mjs';
import {MAGIC_ITEMS,magicItem} from './magic-catalog.mjs';
import {MALL_POINTS} from './mall-points.mjs';
import {transportCatalogItem} from './transport-rules.mjs';
import {privateSpiritPost} from './spirit-call-text.mjs';
import {gomokuFallback} from './gomoku-rules.mjs';
import {publicPlayers,publicMosquitoes} from './community-public.mjs';
import {unavailableCaptchaVerifier,requireCaptchaProof,captchaInvalid,captchaUnavailable} from './geetest.mjs';

function json(res,status,body,headers={}) {
  const text=JSON.stringify(body);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Content-Length':Buffer.byteLength(text),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(text);
}
async function readJson(req,maxBytes=16384) {
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw new ApiError(415,'JSON_REQUIRED','请使用 JSON 格式提交');
  if(Number(req.headers['content-length'])>maxBytes){req.resume();throw new ApiError(413,'BODY_TOO_LARGE','提交内容过大');}
  let length=0;const chunks=[];
  for await(const chunk of req){length+=chunk.length;if(length>maxBytes){req.resume();throw new ApiError(413,'BODY_TOO_LARGE','提交内容过大');}chunks.push(chunk);}
  let result;try{result=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw new ApiError(400,'INVALID_JSON','提交内容不是有效的 JSON');}
  if(!result||typeof result!=='object'||Array.isArray(result))throw new ApiError(400,'INVALID_BODY','提交内容格式无效');return result;
}
function only(body,keys) {if(Object.keys(body).some(key=>!keys.includes(key)))throw new ApiError(400,'UNKNOWN_FIELD','请求包含不允许修改的字段');}

export function createApi({store,gameAi,drawGuessRooms,captchaVerifier=unavailableCaptchaVerifier,publicOrigin,secureCookies=publicOrigin?.startsWith('https:')||false,trustProxy=false,trustedProxyCidrs=[],onProfile,onSocial,onHomeChanged,onSpiritRoomChanged,onHomeNotes,onPrivateChat,onPostal,onOath,onYinweiDuels,onKunta,onDojo,onGaragePk,onTheaterInvitations,onTeamRoomRevoked,onWorldBattles,onBhcatch,onTeamChat,getReportEvidence,getPresence=()=>null,getOnlinePlayers=()=>[],sceneNames={},isDeploymentDraining=()=>false,now=Date.now,rateLimits=true}={}) {
  if(!store)throw new TypeError('createApi requires store');
  const canonicalOrigin=publicOrigin?new URL(publicOrigin).origin:null;
  const limit=createRateLimiter({now});let pendingHashes=0;
  const notify=profile=>{if(onProfile)Promise.resolve().then(()=>onProfile(profile)).catch(error=>console.error('Profile notification failed:',error.message));};
  const socialNotify=(accounts,accepted)=>{if(onSocial)Promise.resolve().then(()=>onSocial(accounts,accepted)).catch(error=>console.error('Social notification failed:',error.message));};
  const garagePkNotify=accounts=>{if(onGaragePk&&accounts?.length)Promise.resolve().then(()=>onGaragePk(accounts)).catch(error=>console.error('Garage PK notification failed:',error.message));};
  const activityNotify=(fn,accounts)=>{if(!fn||!accounts?.length)return;try{Promise.resolve(fn(accounts)).catch(error=>console.error('Activity notification failed:',error.message));}catch(error){console.error('Activity notification failed:',error.message);}};
  const withPresence=rows=>rows.map(row=>({...row,presence:getPresence(row.account)}));
  function throttle(key,rule){if(rateLimits)limit(key,rule);}
  function sameOrigin(req) {
    const origin=req.headers.origin,host=req.headers.host;
    const expected=canonicalOrigin||`${req.socket.encrypted?'https':'http'}://${host}`;
    if(typeof origin!=='string'||origin!==expected||req.headers['sec-fetch-site']==='cross-site')throw new ApiError(403,'ORIGIN_REJECTED','请从本站页面提交请求');
  }
  async function passwordWork(work) {if(pendingHashes>=16)throw new ApiError(503,'AUTH_BUSY','登录请求较多，请稍后再试');pendingHashes++;try{return await work()}finally{pendingHashes--;}}
  async function verifyCaptcha(input,req,res){
    const proof=requireCaptchaProof(input,now()),controller=new AbortController();
    const aborted=()=>{if(!res.writableEnded)controller.abort();};res.once('close',aborted);
    try{if(req.aborted||res.destroyed)throw captchaUnavailable();if(await captchaVerifier.verify(proof,{signal:controller.signal})!==true)throw captchaInvalid();if(controller.signal.aborted)throw captchaUnavailable();}
    catch(error){if(error instanceof ApiError&&['CAPTCHA_REQUIRED','CAPTCHA_INVALID','CAPTCHA_UNAVAILABLE'].includes(error.code))throw error;throw captchaUnavailable();}
    finally{res.off('close',aborted);}
  }
  return async function handler(req,res) {
    let path;try{path=new URL(req.url,'http://local').pathname}catch{return false}
    if(path==='/hezi/players.php')path='/api/community/players';
    else if(path==='/hezi/wb.php')path='/api/community/mosquitoes';
    if(!path.startsWith('/api/'))return false;
    try {
      const method=req.method||'GET',ip=clientIp(req,{trustProxy,trustedProxyCidrs});
      store.assertIpAllowed?.(ip);
      const duelPath=['/api/yinwei/duels','/api/yinwei/duels/action','/api/yinwei/duels/catalog'].includes(path);
      const gomokuRoomPath=['/api/gomoku/rooms','/api/gomoku/rooms/action'].includes(path);
      const drawGuessPath=['/api/drawguess/rooms','/api/drawguess/state','/api/drawguess/action'].includes(path);
      const activityPath=['/api/leitai','/api/leitai/action','/api/jurassic','/api/jurassic/action','/api/dragon-contest','/api/dragon-contest/action','/api/dragon-summon','/api/dragon-summon/action','/api/dragon-card','/api/dragon-card/action','/api/phantom','/api/phantom/redeem','/api/gratitude','/api/gratitude/action','/api/agua-jump','/api/agua-jump/action','/api/box-record','/api/box-record/action','/api/duel-blocks','/api/duel-blocks/action','/api/father-gift','/api/father-gift/action','/api/dream-war','/api/dream-war/action','/api/jump-rope','/api/jump-rope/action','/api/blessings','/api/blessings/action','/api/envoy','/api/envoy/action','/api/cupid','/api/cupid/action','/api/panda-eggs','/api/panda-eggs/action','/api/winter-eggs','/api/winter-eggs/action','/api/station-tree','/api/station-tree/action','/api/station-basket','/api/station-basket/action','/api/station-game-hat','/api/station-game-hat/action','/api/east-seeds','/api/east-seeds/action','/api/magic-beans','/api/magic-beans/action','/api/station-sweet','/api/station-sweet/action','/api/station-dino','/api/station-dino/action','/api/gift-castle','/api/gift-castle/action','/api/station-trial','/api/station-trial/action','/api/dream-trial','/api/dream-trial/action','/api/help-desk','/api/help-desk/action','/api/teachers-day','/api/teachers-day/action','/api/homework','/api/homework/action','/api/bean-story','/api/bean-story/action','/api/sun-ritual','/api/sun-ritual/action','/api/dream-map','/api/dream-map/action','/api/sports','/api/sports/action','/api/sports/slogans','/api/sports/slogans/action','/api/star-rain','/api/star-rain/action','/api/gratitude-packets','/api/gratitude-packets/action','/api/tuitui/templates/action','/api/tuitui','/api/tuitui/action','/api/tuitui/sports','/api/tuitui/sports/action','/api/tuitui/london','/api/tuitui/london/action','/api/forum/london','/api/forum/london/action','/api/forum/august','/api/forum/august/action','/api/creative-cup','/api/creative-cup/action','/api/creative-cup/honors','/api/creative-cup/honors/action','/api/creative-cup/showcase','/api/creative-cup/showcase/action','/api/creative-cup/troupe','/api/creative-cup/troupe/action','/api/creative-cup/stills','/api/creative-cup/stills/action','/api/coffee-quiz','/api/coffee-quiz/answer','/api/coffee-rally','/api/coffee-rally/action','/api/oasis/hat-quiz','/api/oasis/hat-quiz/answer','/api/weekends','/api/weekends/answer','/api/moon-race','/api/moon-race/action','/api/weekend-desk','/api/weekend-desk/action','/api/weekend-party','/api/weekend-party/answer','/api/station-buzz','/api/station-buzz/answer','/api/dragon-hats','/api/dragon-hats/action','/api/science-week','/api/science-week/action','/api/guide-desk','/api/guide-desk/action','/api/guide-columns/action','/api/tuitui/artists/action','/api/tuitui/artist-posts/action','/api/tuitui/artist-awards/action','/api/tuitui/themes/action','/api/tuitui/theme-posts/action','/api/tuitui/theme-pay/action','/api/tuitui/theme-boards/action','/api/tuitui/theme-honors/action','/api/tuitui/doodles/action','/api/junior-meeting/action','/api/junior-press','/api/junior-press/action','/api/junior-june','/api/junior-june/action','/api/tuitui/teacher','/api/tuitui/teacher/action','/api/tuitui/dragon','/api/tuitui/dragon/action','/api/tuitui/homework','/api/tuitui/homework/action','/api/tuitui/recruit','/api/tuitui/recruit/action','/api/tuitui/masks','/api/tuitui/masks/action','/api/tuitui/tales','/api/tuitui/tales/action','/api/tuitui/hot','/api/tuitui/hot/action','/api/tuitui/dedications','/api/tuitui/dedications/action','/api/tuitui/spirits','/api/tuitui/spirits/action','/api/tuitui/skills','/api/tuitui/skills/action','/api/tuitui/family','/api/tuitui/family/action','/api/tuitui/autumn','/api/tuitui/autumn/action','/api/tuitui/voice/action','/api/lemon-hats','/api/lemon-hats/action','/api/achievements','/api/achievements/action','/api/summer-stars','/api/summer-stars/action','/api/summer-treasure','/api/summer-treasure/action','/api/summer-sale','/api/summer-sale/buy','/api/summer','/api/summer/action','/api/mariana','/api/mariana/action','/api/reporters','/api/reporters/action','/api/sprint','/api/sprint/action','/api/sprint-prizes','/api/sprint-prizes/action','/api/sprint-five','/api/sprint-five/action','/api/water-mirror','/api/water-mirror/action','/api/lightyear','/api/lightyear/solve','/api/auction','/api/auction/bid','/api/auction/august','/api/auction/august/bid','/api/auction/august/claim','/api/auction/christmas','/api/auction/christmas/bid','/api/auction/christmas/claim','/api/scoreboard','/api/camera/action','/api/knights','/api/knights/action','/api/driving/cars','/api/driving/buy','/api/driving','/api/driving/action','/api/point24','/api/point24/action','/api/red-run','/api/red-run/action','/api/marbles','/api/marbles/action','/api/whisper','/api/whisper/action','/api/puzzle','/api/puzzle/action','/api/bee-king','/api/bee-king/action','/api/cherry','/api/cherry/action','/api/red-flag','/api/red-flag/action','/api/medals','/api/medals/rank','/api/medals/action','/api/memory','/api/memory/action','/api/rally','/api/rally/action','/api/energy','/api/energy/action','/api/rally-mail','/api/rally-mail/action','/api/dart','/api/dart/action','/api/home-tree','/api/home-tree/action','/api/tiger-cat','/api/tiger-cat/action','/api/kung-fu','/api/kung-fu/action','/api/iron-palm','/api/iron-palm/action','/api/kunta-club','/api/kunta-club/action','/api/festival','/api/festival/action','/api/laba','/api/laba/action','/api/spring-fortune','/api/spring-fortune/action','/api/year-prep','/api/year-prep/action','/api/family-feast','/api/family-feast/action','/api/lantern-book','/api/lantern-book/action','/api/spring-magic','/api/spring-magic/action','/api/spring-room','/api/spring-room/action','/api/hat-skills/action','/api/arcade','/api/arcade/action','/api/echoes','/api/echoes/action','/api/rafts','/api/rafts/action','/api/raft-duel','/api/raft-duel/action','/api/diving-inn','/api/diving-inn/action','/api/island','/api/island/action','/api/growth','/api/growth/action','/api/crystal-ball','/api/crystal-ball/action','/api/pearls','/api/pearls/action','/api/transport','/api/transport/action','/api/bounty','/api/bounty/action','/api/fortune','/api/fortune/action','/api/trail-gift','/api/trail-gift/action','/api/crater-rescue','/api/crater-rescue/action','/api/colour-story','/api/colour-story/action','/api/caterpillar','/api/caterpillar/action','/api/demon-seal','/api/demon-seal/action','/api/honey-story','/api/honey-story/action','/api/otter-story','/api/otter-story/action','/api/dream-monster','/api/dream-monster/action','/api/yard-stories','/api/yard-stories/action','/api/magic-bottle','/api/magic-bottle/action','/api/envoy-sale','/api/envoy-sale/action','/api/candy','/api/candy/action','/api/ghost-party','/api/ghost-party/action','/api/ghost-party/carve','/api/ghost-party/carve/action','/api/kitchen','/api/kitchen/action','/api/spirits/treasure','/api/spirits/treasure/action','/api/spirits/sundaes','/api/spirits/sundaes/action','/api/spirits/gym','/api/spirits/gym/action','/api/spirits/classroom','/api/spirits/classroom/action','/api/spirits/paradise','/api/spirits/paradise/action','/api/spirits/growth-season','/api/spirits/growth-season/action','/api/spirits/course-gifts','/api/spirits/course-gifts/action','/api/spirits/retreat','/api/spirits/retreat/action','/api/spirits/shop','/api/spirits/shop/action','/api/spirits/brewing','/api/spirits/brewing/action','/api/topic','/api/topic/action','/api/story','/api/story/action','/api/reader/mook','/api/reader/hall','/api/reader/diy','/api/reader/read','/api/paint','/api/paint/action','/api/summer-design','/api/summer-design/action','/api/oasis','/api/oasis/action','/api/oasis/finds','/api/oasis/finds/action','/api/antguard','/api/antguard/action','/api/alchemy','/api/alchemy/action','/api/bhcatch','/api/bhcatch/action','/api/world-battles','/api/world-battles/heroes','/api/world-battles/action'].includes(path);
      const teamActivityPath=['/api/teams/growth','/api/teams/growth/action','/api/teams/chat','/api/teams/chat/send','/api/teams/chat/read','/api/teams/combat','/api/teams/combat/action'].includes(path);
      throttle(drawGuessPath?`drawguess-ip:${ip}`:gomokuRoomPath?`gomoku-room-ip:${ip}`:duelPath?`duel-ip:${ip}`:(activityPath||teamActivityPath)?`activity-ip:${ip}`:`all:${ip}`,{limit:drawGuessPath?9000:gomokuRoomPath||duelPath?2400:(activityPath||teamActivityPath)?3600:300,windowMs:60000});
      if(!['GET','HEAD'].includes(method))sameOrigin(req);
      if(path==='/api/auth/captcha'){
        if(method!=='GET'){json(res,405,{code:'METHOD_NOT_ALLOWED',message:'请求方式不支持'},{Allow:'GET'});return true;}
        if(new URL(req.url,'http://local').searchParams.size)throw new ApiError(400,'UNKNOWN_FIELD','安全验证配置不支持查询参数');
        let config;try{config=captchaVerifier.getPublicConfig();}catch{throw captchaUnavailable();}
        if(config?.provider!=='geetest-v4'||config.required!==true||typeof config.captchaId!=='string'||!/^[a-f0-9]{32}$/i.test(config.captchaId))throw captchaUnavailable();
        json(res,200,{provider:'geetest-v4',captchaId:config.captchaId,required:true});return true;
      }
      if(path==='/api/community/players'||path==='/api/community/mosquitoes'){
        if(method!=='GET'){json(res,405,{code:'METHOD_NOT_ALLOWED',message:'请求方式不支持'},{Allow:'GET'});return true;}
        throttle(`community-read:${ip}`,{limit:120,windowMs:60000});
        const query=new URL(req.url,'http://local').searchParams;
        if(path==='/api/community/players'){
          let snapshot;try{snapshot=getOnlinePlayers();if(!Array.isArray(snapshot))throw Error();}catch{throw new ApiError(503,'COMMUNITY_UNAVAILABLE','在线玩家列表暂时不可用，请稍后重试');}
          json(res,200,publicPlayers({query,snapshot,serverTime:now(),updating:isDeploymentDraining()===true,sceneNames}));
        }else{
          if(query.size)throw new ApiError(400,'COMMUNITY_QUERY','蚊子怪动态不支持筛选参数');
          if(typeof store.readPublicMosquitoEvents!=='function')throw new ApiError(503,'COMMUNITY_UNAVAILABLE','蚊子怪动态暂时不可用，请稍后重试');
          json(res,200,publicMosquitoes({query,snapshot:store.readPublicMosquitoEvents(),sceneNames}));
        }
        return true;
      }
      const fleaPath=['/api/flea/directory','/api/flea','/api/flea/action','/api/flea/catalog'].includes(path),fleaQuery=new URL(req.url,'http://local').searchParams;
      if(fleaPath&&(path==='/api/flea'?fleaQuery.getAll('zone').length!==1||[...fleaQuery.keys()].some(key=>key!=='zone')||!/^[1-9]\d?$/.test(fleaQuery.get('zone'))||Number(fleaQuery.get('zone'))>50:[...fleaQuery.keys()].length))throw new ApiError(400,'FLEA_QUERY','跳蚤市场查询只允许一个1至50的zone');
      if(path==='/api/flea/catalog'&&method==='GET'){json(res,200,store.fleaCatalog());return true;}
      const garageWorkshopPath=['/api/garage/workshop','/api/garage/workshop/action','/api/garage/workshop/catalog'].includes(path);
      if(garageWorkshopPath&&[...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','研发和市场查询包含不允许的字段');
      if(path==='/api/garage/workshop/catalog'&&method==='GET'){json(res,200,store.garageWorkshopCatalog());return true;}
      const garagePkPath=['/api/garage/pk','/api/garage/pk/action','/api/garage/pk/catalog'].includes(path);
      if(garagePkPath&&[...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','赛车PK查询包含不允许的字段');
      if(path==='/api/garage/pk/catalog'&&method==='GET'){json(res,200,store.garagePkCatalog());return true;}
      if(path==='/api/catalog'&&method==='GET'){
        const zodiac=zodiacShow(now()),items=CATALOG.map(item=>transportCatalogItem(zodiacPrice(item,zodiac)));
        json(res,200,{items,zodiac,magicItems:MAGIC_ITEMS,mallPoints:MALL_POINTS,rewardRules:REWARD_RULES,
          skins:SKINS,skinColors:SKIN_COLORS,skinCosts:{standard:100,custom:2000,customGem:'12'},starterSpirits:STARTER_SPIRITS});
        return true;
      }
      if(path==='/api/life/catalog'&&method==='GET'){json(res,200,store.lifeCatalog());return true;}
      if(path==='/api/missions/catalog'&&method==='GET'){json(res,200,store.missionCatalog());return true;}
      if(path==='/api/spirits/catalog'&&method==='GET'){json(res,200,store.spiritCatalog());return true;}
      if(path==='/api/professions/catalog'&&method==='GET'){json(res,200,store.professionCatalog());return true;}
      if(path==='/api/dream/catalog'&&method==='GET'){json(res,200,store.dreamCatalog());return true;}
      if(path==='/api/garage/catalog'&&method==='GET'){json(res,200,store.garageCatalog());return true;}
      if(path==='/api/mining/catalog'&&method==='GET'){json(res,200,store.miningCatalog());return true;}
      if(path==='/api/galaxy/catalog'&&method==='GET'){json(res,200,store.galaxyCatalog());return true;}
      if(path==='/api/teams/catalog'&&method==='GET'){json(res,200,store.teamCatalog());return true;}
      if(path==='/api/theater/catalog'&&method==='GET'){json(res,200,store.theaterCatalog());return true;}
      if(path==='/api/yinwei/duels/catalog'&&method==='GET'){if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','挑战目录查询包含不允许的字段');json(res,200,store.yinweiDuelCatalog());return true;}
      if(path==='/api/craft/catalog'&&method==='GET'){if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','配方查询包含不允许的字段');json(res,200,store.craftCatalog());return true;}
      if((path==='/api/register'||path==='/api/login')&&method==='POST'){
        const registration=path==='/api/register';
        throttle(`auth:${ip}`,{limit:40,windowMs:15*60000});
        if(registration)throttle(`register:${ip}`,{limit:10,windowMs:60*60000});
        const body=await readJson(req);
        only(body,registration?['name','password','confirmPassword','captcha']:['account','password','captcha']);
        if(!body.password||!(registration?body.name:body.account))throw new ApiError(400,'MISSING_CREDENTIALS','请先注册账号并设置密码');
        if(registration)requirePassword(body.password);
        else if(typeof body.password!=='string'||!body.password.trim())throw new ApiError(400,'MISSING_CREDENTIALS','请先注册账号并设置密码');
        else if(Array.from(body.password).length>72)throw new ApiError(400,'INVALID_PASSWORD','密码最多为 72 个字符');
        let profile,name,account;
        if(registration){name=requireName(body.name);if(body.confirmPassword!==undefined&&body.confirmPassword!==body.password)throw new ApiError(400,'PASSWORD_MISMATCH','两次输入的密码不一致');}
        else{account=requireAccount(body.account);throttle(`login:${ip}:${account}`,{limit:8,windowMs:15*60000});}
        await verifyCaptcha(body.captcha,req,res);
        if(registration){
          const passwordHash=await passwordWork(()=>hashPassword(body.password));profile=store.createModeratedUser?store.createModeratedUser({name,passwordHash,ip}):store.createUser({name,passwordHash});
        } else {
          const user=store.findAuth(account);
          const valid=await passwordWork(()=>verifyLoginPassword(body.password,user?.password_hash));
          if(!user||!valid)throw new ApiError(401,'INVALID_CREDENTIALS','账号或密码错误');profile=store.getProfile(account);
        }
        store.assertIpAllowed?.(ip);
        if(!registration){store.enqueueModeration?.({account:profile.account,ip,channel:'nickname',text:profile.name,eventId:'nickname:login:'+profile.account,context:{}});profile=store.getProfile(profile.account);}
        store.deleteSession(req.headers.cookie);const session=store.createSession(profile.account);
        json(res,registration?201:200,{profile},{'Set-Cookie':sessionCookie(session.token,{secure:secureCookies})});return true;
      }
      if(path==='/api/logout'&&method==='POST'){store.deleteSession(req.headers.cookie);json(res,200,{ok:true},{'Set-Cookie':sessionCookie('',{secure:secureCookies,clear:true})});return true;}
      const routes={'/api/moderation/status':['GET'],'/api/session':['GET'],'/api/profile':['PATCH'],'/api/appearance/color':['POST'],'/api/spirits/starter':['POST'],'/api/station':['POST'],'/api/claims':['POST'],'/api/handbook/map':['POST'],'/api/handbook/practice':['POST'],'/api/quay/rent':['POST'],'/api/shop/purchase':['POST'],'/api/bank':['POST'],'/api/rewards/start':['POST'],'/api/rewards/claim':['POST'],'/api/rewards/bun-receipt':['POST'],'/api/register':['POST'],'/api/login':['POST'],'/api/logout':['POST'],'/api/catalog':['GET'],'/api/life/catalog':['GET'],'/api/life/users':['GET'],'/api/farm':['GET'],'/api/farm/activity':['GET'],'/api/farm/neighbors':['GET','POST'],'/api/farm/action':['POST'],'/api/home':['GET'],'/api/home/action':['POST'],'/api/home/gift':['POST'],'/api/home/inbox':['GET'],'/api/home/inbox/read':['POST']};
      Object.assign(routes,{'/api/yard':['GET'],'/api/yard/hive':['GET'],'/api/yard/action':['POST']});
      Object.assign(routes,{'/api/home/fair/cute':['GET'],'/api/home/fair/cute/action':['POST']});
      Object.assign(routes,{'/api/home/fair':['GET'],'/api/home/fair/action':['POST']});
      Object.assign(routes,{'/api/home/models':['GET'],'/api/home/model-set':['GET'],'/api/home/visitors':['GET'],'/api/home/notes':['GET'],'/api/home/notes/action':['POST'],'/api/home/welcome':['GET'],'/api/home/welcome/acknowledge':['POST'],'/api/friends':['GET'],'/api/friends/search':['GET'],'/api/friends/visit':['GET'],'/api/friends/request':['POST'],'/api/friends/respond':['POST'],'/api/friends/cancel':['POST'],'/api/friends/remove':['POST'],'/api/friends/block':['POST'],'/api/friends/unblock':['POST']});
      Object.assign(routes,{'/api/private-chats':['GET'],'/api/private-chats/thread':['GET'],'/api/private-chats/send':['POST'],'/api/private-chats/read':['POST']});
      Object.assign(routes,{'/api/mood-bread':['GET'],'/api/mood-bread/drawings':['GET'],'/api/mood-bread/drawing':['GET'],'/api/mood-bread/action':['POST']});
      Object.assign(routes,{'/api/backpack':['GET'],'/api/backpack/title':['PATCH']});
      Object.assign(routes,{'/api/parties':['GET'],'/api/parties/action':['POST']});
      Object.assign(routes,{'/api/galaxy':['GET'],'/api/galaxy/pick':['POST'],'/api/galaxy/catalog':['GET']});
      Object.assign(routes,{'/api/yinwei/missions':['GET'],'/api/yinwei/missions/action':['POST'],'/api/spirits/learning':['GET'],'/api/spirits/learning/action':['POST'],'/api/farm/flip':['GET'],'/api/farm/flip/reveal':['POST'],'/api/farm/flip/chance':['POST'],'/api/farm/deliveries':['GET','POST'],'/api/oaths':['GET'],'/api/oaths/action':['POST']});
      Object.assign(routes,{'/api/online-gifts':['GET'],'/api/online-gifts/claim':['POST'],'/api/online-gifts/august':['POST'],'/api/timed-events':['GET'],'/api/timed-events/claim':['POST']});
      Object.assign(routes,{'/api/farm/gifts':['GET'],'/api/farm/gifts/claim':['POST'],'/api/garage/gifts':['GET'],'/api/garage/gifts/claim':['POST'],
        '/api/spirits/gifts':['GET'],'/api/spirits/gifts/claim':['POST']});
      Object.assign(routes,{'/api/missions':['GET'],'/api/missions/action':['POST'],'/api/missions/catalog':['GET']});
      Object.assign(routes,{'/api/wish-box':['GET'],'/api/wish-box/action':['POST']});
      Object.assign(routes,{'/api/station/interactions':['GET','POST'],'/api/station/interactions/coin':['POST'],'/api/station/interactions/honor':['POST']});
      Object.assign(routes,{'/api/paint':['GET'],'/api/paint/action':['POST']});
      Object.assign(routes,{'/api/summer-design':['GET'],'/api/summer-design/action':['POST']});
      Object.assign(routes,{'/api/topic':['GET'],'/api/topic/action':['POST'],'/api/story':['GET'],'/api/story/action':['POST'],'/api/reader/mook':['GET'],'/api/reader/hall':['GET'],'/api/reader/diy':['GET'],'/api/reader/read':['POST']});
      Object.assign(routes,{'/api/arcade':['GET'],'/api/arcade/action':['POST'],'/api/echoes':['GET'],'/api/echoes/action':['POST'],'/api/rafts':['GET'],'/api/rafts/action':['POST'],'/api/raft-duel':['GET'],'/api/raft-duel/action':['POST'],'/api/diving-inn':['GET'],'/api/diving-inn/action':['POST'],'/api/island':['GET'],'/api/island/action':['POST'],'/api/growth':['GET'],'/api/growth/action':['POST'],'/api/crystal-ball':['GET'],'/api/crystal-ball/action':['POST'],'/api/pearls':['GET'],'/api/pearls/action':['POST'],'/api/transport':['GET'],'/api/transport/action':['POST'],'/api/oasis':['GET'],'/api/oasis/action':['POST'],'/api/oasis/finds':['GET'],'/api/oasis/finds/action':['POST']});
      Object.assign(routes,{'/api/bounty':['GET'],'/api/bounty/action':['POST']});
      Object.assign(routes,{'/api/fortune':['GET'],'/api/fortune/action':['POST']});
      Object.assign(routes,{'/api/envoy-sale':['GET'],'/api/envoy-sale/action':['POST']});
      Object.assign(routes,{'/api/magic-bottle':['GET'],'/api/magic-bottle/action':['POST']});
      Object.assign(routes,{'/api/yard-stories':['GET'],'/api/yard-stories/action':['POST']});
      Object.assign(routes,{'/api/dream-monster':['GET'],'/api/dream-monster/action':['POST']});
      Object.assign(routes,{'/api/otter-story':['GET'],'/api/otter-story/action':['POST']});
      Object.assign(routes,{'/api/honey-story':['GET'],'/api/honey-story/action':['POST']});
      Object.assign(routes,{'/api/demon-seal':['GET'],'/api/demon-seal/action':['POST']});
      Object.assign(routes,{'/api/caterpillar':['GET'],'/api/caterpillar/action':['POST']});
      Object.assign(routes,{'/api/colour-story':['GET'],'/api/colour-story/action':['POST']});
      Object.assign(routes,{'/api/crater-rescue':['GET'],'/api/crater-rescue/action':['POST']});
      Object.assign(routes,{'/api/trail-gift':['GET'],'/api/trail-gift/action':['POST']});
      Object.assign(routes,{'/api/candy':['GET'],'/api/candy/action':['POST']});
      Object.assign(routes,{'/api/ghost-party/carve':['GET'],'/api/ghost-party/carve/action':['POST']});
      Object.assign(routes,{'/api/ghost-party':['GET'],'/api/ghost-party/action':['POST']});
      Object.assign(routes,{'/api/kitchen':['GET'],'/api/kitchen/action':['POST']});
      Object.assign(routes,{'/api/spirits/sundaes':['GET'],'/api/spirits/sundaes/action':['POST']});
      Object.assign(routes,{'/api/spirits/growth-season':['GET'],'/api/spirits/growth-season/action':['POST']});
      Object.assign(routes,{'/api/spirits/course-gifts':['GET'],'/api/spirits/course-gifts/action':['POST']});
      Object.assign(routes,{'/api/spirits/retreat':['GET'],'/api/spirits/retreat/action':['POST']});
      Object.assign(routes,{'/api/spirits/paradise':['GET'],'/api/spirits/paradise/action':['POST']});
      Object.assign(routes,{'/api/spirits/gym':['GET'],'/api/spirits/gym/action':['POST']});
      Object.assign(routes,{'/api/spirits/classroom':['GET'],'/api/spirits/classroom/action':['POST']});
      Object.assign(routes,{'/api/spirits/shop':['GET'],'/api/spirits/shop/action':['POST']});
      Object.assign(routes,{'/api/spirits/brewing':['GET'],'/api/spirits/brewing/action':['POST']});
      Object.assign(routes,{'/api/spirits/treasure':['GET'],'/api/spirits/treasure/action':['POST']});
      Object.assign(routes,{'/api/antguard':['GET'],'/api/antguard/action':['POST'],'/api/alchemy':['GET'],'/api/alchemy/action':['POST'],'/api/bhcatch':['GET'],'/api/bhcatch/action':['POST'],'/api/world-battles':['GET'],'/api/world-battles/heroes':['GET'],'/api/world-battles/action':['POST']});
      Object.assign(routes,{'/api/library/catalog':['GET'],'/api/library/read':['POST']});
      Object.assign(routes,{'/api/postal/relay':['GET'],'/api/postal/relay/action':['POST']});
      Object.assign(routes,{'/api/postal/catalog':['GET'],'/api/postal/letters':['GET'],'/api/postal/send':['POST'],'/api/postal/ingredients/send':['POST'],'/api/postal/read':['POST']});
      Object.assign(routes,{'/api/theater':['GET'],'/api/theater/action':['POST'],'/api/theater/catalog':['GET']});
      Object.assign(routes,{'/api/theater/invitations':['GET','POST']});
      Object.assign(routes,{'/api/gomoku':['GET'],'/api/gomoku/action':['POST'],'/api/game-ai/decision':['POST'],'/api/gomoku/rooms':['GET'],'/api/gomoku/rooms/action':['POST']});
      Object.assign(routes,{'/api/drawguess/rooms':['GET'],'/api/drawguess/state':['GET'],'/api/drawguess/action':['POST']});
      Object.assign(routes,{'/api/yinwei/duels':['GET'],'/api/yinwei/duels/action':['POST'],'/api/yinwei/duels/catalog':['GET']});
      Object.assign(routes,{'/api/kunta':['GET'],'/api/kunta/merchant':['GET'],'/api/kunta/journey':['GET'],'/api/kunta/saga':['GET'],'/api/kunta/tasks':['GET'],'/api/kunta/meditation':['GET'],'/api/kunta/trainer':['GET'],'/api/kunta/sparring':['GET'],'/api/kunta/records':['GET'],'/api/kunta/catalog':['GET'],'/api/kunta/action':['POST']});
      Object.assign(routes,{'/api/box-crystals':['GET'],'/api/box-crystals/exchange':['POST']});
      Object.assign(routes,{'/api/garage/neighbors':['GET','POST'],'/api/garage/pk':['GET'],'/api/garage/pk/action':['POST'],'/api/garage/pk/catalog':['GET']});
      Object.assign(routes,{'/api/garage/workshop':['GET'],'/api/garage/workshop/action':['POST'],'/api/garage/workshop/catalog':['GET']});
      Object.assign(routes,{'/api/flea/directory':['GET'],'/api/flea/grid':['GET'],'/api/flea':['GET'],'/api/flea/action':['POST'],'/api/flea/catalog':['GET']});
      Object.assign(routes,{'/api/knowledge':['GET'],'/api/knowledge/board':['GET'],'/api/knowledge/moon':['GET'],'/api/knowledge/answer':['POST'],'/api/citizen/birth':['GET'],'/api/citizen/birth/claim':['POST'],'/api/citizen/birth/gift':['POST'],'/api/craft':['GET'],'/api/craft/make':['POST'],'/api/craft/buy':['POST'],'/api/craft/catalog':['GET']});
      Object.assign(routes,{'/api/spirits/visits':['GET'],'/api/spirits/visits/door':['POST']});
      Object.assign(routes,{'/api/spirits':['GET'],'/api/spirits/intel':['GET'],'/api/spirits/action':['POST'],'/api/spirits/egg':['POST'],'/api/spirits/catalog':['GET']});
      Object.assign(routes,{'/api/camera':['GET'],'/api/camera/action':['POST']});
      Object.assign(routes,{'/api/knights':['GET'],'/api/knights/action':['POST']});
      Object.assign(routes,{'/api/driving/cars':['GET'],'/api/driving/buy':['POST'],'/api/driving':['GET'],'/api/driving/action':['POST']});
      Object.assign(routes,{'/api/scoreboard':['GET'],'/api/point24':['GET'],'/api/point24/action':['POST']});
      Object.assign(routes,{'/api/red-run':['GET'],'/api/red-run/action':['POST']});
      Object.assign(routes,{'/api/marbles':['GET'],'/api/marbles/action':['POST']});
      Object.assign(routes,{'/api/whisper':['GET'],'/api/whisper/action':['POST']});
      Object.assign(routes,{'/api/puzzle':['GET'],'/api/puzzle/action':['POST']});
      Object.assign(routes,{'/api/bee-king':['GET'],'/api/bee-king/action':['POST']});
      Object.assign(routes,{'/api/cherry':['GET'],'/api/cherry/action':['POST']});
      Object.assign(routes,{'/api/leitai':['GET'],'/api/leitai/action':['POST']});
      Object.assign(routes,{'/api/jurassic':['GET'],'/api/jurassic/action':['POST']});
      Object.assign(routes,{'/api/dragon-contest':['GET'],'/api/dragon-contest/action':['POST']});
      Object.assign(routes,{'/api/dragon-summon':['GET'],'/api/dragon-summon/action':['POST']});
      Object.assign(routes,{'/api/dragon-card':['GET'],'/api/dragon-card/action':['POST']});
      Object.assign(routes,{'/api/red-flag':['GET'],'/api/red-flag/action':['POST']});
      Object.assign(routes,{'/api/medals':['GET'],'/api/medals/rank':['GET'],'/api/medals/action':['POST']});
      Object.assign(routes,{'/api/memory':['GET'],'/api/memory/action':['POST']});
      Object.assign(routes,{'/api/rally':['GET'],'/api/rally/action':['POST']});
      Object.assign(routes,{'/api/energy':['GET'],'/api/energy/action':['POST']});
      Object.assign(routes,{'/api/rally-mail':['GET'],'/api/rally-mail/action':['POST']});
      Object.assign(routes,{'/api/auction':['GET'],'/api/auction/bid':['POST'],
        '/api/auction/august':['GET'],'/api/auction/august/bid':['POST'],'/api/auction/august/claim':['POST'],
        '/api/auction/christmas':['GET'],'/api/auction/christmas/bid':['POST'],'/api/auction/christmas/claim':['POST']});
      Object.assign(routes,{'/api/gratitude':['GET'],'/api/gratitude/action':['POST']});
      Object.assign(routes,{'/api/phantom':['GET'],'/api/phantom/redeem':['POST']});
      Object.assign(routes,{'/api/agua-jump':['GET'],'/api/agua-jump/action':['POST']});
      Object.assign(routes,{'/api/box-record':['GET'],'/api/box-record/action':['POST']});
      Object.assign(routes,{'/api/duel-blocks':['GET'],'/api/duel-blocks/action':['POST']});
      Object.assign(routes,{'/api/father-gift':['GET'],'/api/father-gift/action':['POST']});
      Object.assign(routes,{'/api/dream-war':['GET'],'/api/dream-war/action':['POST']});
      Object.assign(routes,{'/api/jump-rope':['GET'],'/api/jump-rope/action':['POST']});
      Object.assign(routes,{'/api/blessings':['GET'],'/api/blessings/action':['POST']});
      routes['/api/claims/avatar']=['POST'];
      Object.assign(routes,{'/api/envoy':['GET'],'/api/envoy/action':['POST']});
      Object.assign(routes,{'/api/cupid':['GET'],'/api/cupid/action':['POST']});
      Object.assign(routes,{'/api/panda-eggs':['GET'],'/api/panda-eggs/action':['POST']});
      Object.assign(routes,{'/api/winter-eggs':['GET'],'/api/winter-eggs/action':['POST']});
      Object.assign(routes,{'/api/station-tree':['GET'],'/api/station-tree/action':['POST']});
      Object.assign(routes,{'/api/east-seeds':['GET'],'/api/east-seeds/action':['POST'],
        '/api/magic-beans':['GET'],'/api/magic-beans/action':['POST']});
      Object.assign(routes,{'/api/station-sweet':['GET'],'/api/station-sweet/action':['POST']});
      Object.assign(routes,{'/api/station-dino':['GET'],'/api/station-dino/action':['POST']});
      Object.assign(routes,{'/api/station-game-hat':['GET'],'/api/station-game-hat/action':['POST']});
      Object.assign(routes,{'/api/gift-castle':['GET'],'/api/gift-castle/action':['POST']});
      Object.assign(routes,{'/api/station-basket':['GET'],'/api/station-basket/action':['POST']});
      Object.assign(routes,{'/api/station-trial':['GET'],'/api/station-trial/action':['POST']});
      Object.assign(routes,{'/api/dream-trial':['GET'],'/api/dream-trial/action':['POST']});
      Object.assign(routes,{'/api/help-desk':['GET'],'/api/help-desk/action':['POST']});
      Object.assign(routes,{'/api/teachers-day':['GET'],'/api/teachers-day/action':['POST']});
      Object.assign(routes,{'/api/homework':['GET'],'/api/homework/action':['POST']});
      Object.assign(routes,{'/api/bean-story':['GET'],'/api/bean-story/action':['POST']});
      Object.assign(routes,{'/api/sun-ritual':['GET'],'/api/sun-ritual/action':['POST']});
      Object.assign(routes,{'/api/dream-map':['GET'],'/api/dream-map/action':['POST']});
      Object.assign(routes,{'/api/sports/slogans':['GET'],'/api/sports/slogans/action':['POST']});
      Object.assign(routes,{'/api/sports':['GET'],'/api/sports/action':['POST']});
      Object.assign(routes,{'/api/gratitude-packets':['GET'],'/api/gratitude-packets/action':['POST']});
      Object.assign(routes,{'/api/star-rain':['GET'],'/api/star-rain/action':['POST']});
      Object.assign(routes,{'/api/tuitui/autumn':['GET'],'/api/tuitui/autumn/action':['POST'],'/api/tuitui/voice/action':['POST']});
      Object.assign(routes,{'/api/creative-cup/stills':['GET'],'/api/creative-cup/stills/action':['POST']});
      Object.assign(routes,{'/api/creative-cup/troupe':['GET'],'/api/creative-cup/troupe/action':['POST']});
      Object.assign(routes,{'/api/creative-cup/showcase':['GET'],'/api/creative-cup/showcase/action':['POST']});
      Object.assign(routes,{'/api/creative-cup/honors':['GET'],'/api/creative-cup/honors/action':['POST']});
      Object.assign(routes,{'/api/creative-cup':['GET'],'/api/creative-cup/action':['POST']});
      Object.assign(routes,{'/api/coffee-quiz':['GET'],'/api/coffee-quiz/answer':['POST']});
      Object.assign(routes,{'/api/coffee-rally':['GET'],'/api/coffee-rally/action':['POST']});
      Object.assign(routes,{'/api/oasis/hat-quiz':['GET'],'/api/oasis/hat-quiz/answer':['POST']});
      Object.assign(routes,{'/api/weekends':['GET'],'/api/weekends/answer':['POST']});
      Object.assign(routes,{'/api/moon-race':['GET'],'/api/moon-race/action':['POST']});
      Object.assign(routes,{'/api/weekend-desk':['GET'],'/api/weekend-desk/action':['POST']});
      Object.assign(routes,{'/api/weekend-party':['GET'],'/api/weekend-party/answer':['POST']});
      Object.assign(routes,{'/api/station-buzz':['GET'],'/api/station-buzz/answer':['POST']});
      Object.assign(routes,{'/api/dragon-hats':['GET'],'/api/dragon-hats/action':['POST']});
      Object.assign(routes,{'/api/science-week':['GET'],'/api/science-week/action':['POST']});
      Object.assign(routes,{'/api/guide-desk':['GET'],'/api/guide-desk/action':['POST'],'/api/guide-columns/action':['POST']});
      Object.assign(routes,{'/api/junior-meeting/action':['POST'],'/api/tuitui/artists/action':['POST'],'/api/tuitui/artist-posts/action':['POST'],'/api/tuitui/artist-awards/action':['POST'],'/api/tuitui/themes/action':['POST'],'/api/tuitui/theme-posts/action':['POST'],'/api/tuitui/theme-pay/action':['POST'],'/api/tuitui/theme-boards/action':['POST'],'/api/tuitui/theme-honors/action':['POST'],'/api/tuitui/doodles/action':['POST']});
      Object.assign(routes,{'/api/junior-june':['GET'],'/api/junior-june/action':['POST']});
      Object.assign(routes,{'/api/junior-press':['GET'],'/api/junior-press/action':['POST']});
      Object.assign(routes,{'/api/tuitui/teacher':['GET'],'/api/tuitui/teacher/action':['POST']});
      Object.assign(routes,{'/api/tuitui/dragon':['GET'],'/api/tuitui/dragon/action':['POST']});
      Object.assign(routes,{'/api/tuitui/homework':['GET'],'/api/tuitui/homework/action':['POST']});
      Object.assign(routes,{'/api/tuitui/recruit':['GET'],'/api/tuitui/recruit/action':['POST']});
      Object.assign(routes,{'/api/tuitui/masks':['GET'],'/api/tuitui/masks/action':['POST'],
        '/api/tuitui/tales':['GET'],'/api/tuitui/tales/action':['POST'],
        '/api/tuitui/hot':['GET'],'/api/tuitui/hot/action':['POST'],
        '/api/tuitui/dedications':['GET'],'/api/tuitui/dedications/action':['POST'],
        '/api/tuitui/spirits':['GET'],'/api/tuitui/spirits/action':['POST'],
        '/api/tuitui/skills':['GET'],'/api/tuitui/skills/action':['POST']});
      Object.assign(routes,{'/api/tuitui/family':['GET'],'/api/tuitui/family/action':['POST']});
      Object.assign(routes,{'/api/forum/london':['GET'],'/api/forum/london/action':['POST']});
      Object.assign(routes,{'/api/forum/august':['GET'],'/api/forum/august/action':['POST']});
      Object.assign(routes,{'/api/tuitui/london':['GET'],'/api/tuitui/london/action':['POST']});
      Object.assign(routes,{'/api/tuitui/sports':['GET'],'/api/tuitui/sports/action':['POST']});
      Object.assign(routes,{'/api/tuitui/templates/action':['POST'],'/api/tuitui':['GET'],'/api/tuitui/action':['POST']});
      Object.assign(routes,{'/api/lemon-hats':['GET'],'/api/lemon-hats/action':['POST']});
      Object.assign(routes,{'/api/summer-treasure':['GET'],'/api/summer-treasure/action':['POST']});
      Object.assign(routes,{'/api/summer-stars':['GET'],'/api/summer-stars/action':['POST']});
      Object.assign(routes,{'/api/bank/interest':['GET'],'/api/bank/interest/action':['POST']});
      Object.assign(routes,{'/api/achievements':['GET'],'/api/achievements/action':['POST']});
      Object.assign(routes,{'/api/summer-sale':['GET'],'/api/summer-sale/buy':['POST']});
      Object.assign(routes,{'/api/summer':['GET'],'/api/summer/action':['POST']});
      Object.assign(routes,{'/api/mariana':['GET'],'/api/mariana/action':['POST']});
      Object.assign(routes,{'/api/reporters':['GET'],'/api/reporters/action':['POST']});
      Object.assign(routes,{'/api/sprint':['GET'],'/api/sprint/action':['POST']});
      Object.assign(routes,{'/api/sprint-five':['GET'],'/api/sprint-five/action':['POST']});
      Object.assign(routes,{'/api/sprint-prizes':['GET'],'/api/sprint-prizes/action':['POST']});
      Object.assign(routes,{'/api/water-mirror':['GET'],'/api/water-mirror/action':['POST']});
      Object.assign(routes,{'/api/lightyear':['GET'],'/api/lightyear/solve':['POST']});
      Object.assign(routes,{'/api/dart':['GET'],'/api/dart/action':['POST']});
      Object.assign(routes,{'/api/home-tree':['GET'],'/api/home-tree/action':['POST']});
      Object.assign(routes,{'/api/tiger-cat':['GET'],'/api/tiger-cat/action':['POST']});
      Object.assign(routes,{'/api/iron-palm':['GET'],'/api/iron-palm/action':['POST']});
      Object.assign(routes,{'/api/kung-fu':['GET'],'/api/kung-fu/action':['POST']});
      Object.assign(routes,{'/api/kunta-club':['GET'],'/api/kunta-club/action':['POST']});
      Object.assign(routes,{'/api/spring-room':['GET'],'/api/spring-room/action':['POST']});
      Object.assign(routes,{'/api/spring-magic':['GET'],'/api/spring-magic/action':['POST']});
      Object.assign(routes,{'/api/lantern-book':['GET'],'/api/lantern-book/action':['POST']});
      Object.assign(routes,{'/api/spring-fortune':['GET'],'/api/spring-fortune/action':['POST']});
      Object.assign(routes,{'/api/family-feast':['GET'],'/api/family-feast/action':['POST']});
      Object.assign(routes,{'/api/year-prep':['GET'],'/api/year-prep/action':['POST']});
      Object.assign(routes,{'/api/laba':['GET'],'/api/laba/action':['POST']});
      Object.assign(routes,{'/api/festival':['GET'],'/api/festival/action':['POST']});
      Object.assign(routes,{'/api/hat-skills/action':['POST'],'/api/professions':['GET'],'/api/professions/action':['POST'],'/api/professions/catalog':['GET'],'/api/dream':['GET'],'/api/dream/friends':['GET'],'/api/dream/action':['POST'],'/api/dream/catalog':['GET']});
      Object.assign(routes,{'/api/teams/growth':['GET'],'/api/teams/growth/action':['POST'],'/api/teams/chat':['GET'],'/api/teams/chat/send':['POST'],'/api/teams/chat/read':['POST'],'/api/teams/combat':['GET'],'/api/teams/combat/action':['POST']});
      Object.assign(routes,{'/api/garage':['GET'],'/api/garage/ranks':['GET'],'/api/garage/heroes':['GET'],'/api/garage/action':['POST'],'/api/garage/catalog':['GET'],'/api/mining':['GET'],'/api/mining/action':['POST'],'/api/mining/recycle':['POST'],'/api/mining/catalog':['GET'],'/api/teams':['GET'],'/api/teams/action':['POST'],'/api/teams/room':['GET'],'/api/teams/catalog':['GET']});
      routes['/api/players/report']=['POST'];
      routes['/api/feedback/action']=['POST'];
      const hatPicture=path.match(/^\/api\/paint\/hats\/(thx_[0-9a-f]{24})\.png$/);
      if(hatPicture)routes[path]=['GET'];
      const publicPlayerMatch=path.match(/^\/api\/players\/([1-9]\d{6})\/public$/);
      const postalLetterMatch=path.match(/^\/api\/postal\/letters\/(postal-letter(?::|%3[aA])[a-f0-9-]{36})$/);
      const teamMatch=path.match(/^\/api\/teams\/([1-9]\d*)$/),saveMatch=path.match(/^\/api\/saves\/([A-Za-z0-9_-]+)$/),allowed=postalLetterMatch?['GET']:publicPlayerMatch?['GET']:teamMatch?['GET']:saveMatch?['GET','PUT']:routes[path];
      if(!allowed)throw new ApiError(404,'NOT_FOUND','接口不存在');
      if(!allowed.includes(method)){json(res,405,{code:'METHOD_NOT_ALLOWED',message:'请求方式不支持'},{Allow:allowed.join(', ')});return true;}
      const session=store.resolveSession(req.headers.cookie);if(!session)throw new ApiError(401,'AUTH_REQUIRED','请先注册账号并登录');
      const account=session.account;
      if(hatPicture){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','请直接打开自创盒帽。');
        const png=store.thanksHatPicture(account,hatPicture[1]);
        res.writeHead(200,{'Content-Type':'image/png','Content-Length':png.byteLength,
          'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
        res.end(png);return true;
      }
      if(path==='/api/backpack'||path==='/api/backpack/title'){
        if(new URL(req.url,'http://local').searchParams.size)throw new ApiError(400,'UNKNOWN_FIELD','不能指定其他公民的背包');
        if(path==='/api/backpack'){
          throttle(`backpack:${account}`,{limit:90,windowMs:60000});
          json(res,200,store.getBackpack(account));return true;
        }
      }
      if(drawGuessPath){
        if(!drawGuessRooms)throw new ApiError(503,'DRAWGUESS_UNAVAILABLE','画猜房间暂未就绪，请稍后再试');
        const initialScope={scene:session.profile.scene,server:session.profile.server};
        if(initialScope.scene!=='coffee2')throw new ApiError(403,'GAME_SCENE_REQUIRED','请到咖啡馆2楼进入一人画大家猜');
        const query=new URL(req.url,'http://local').searchParams;
        function currentSession(){
          store.assertIpAllowed?.(ip);const current=store.resolveSession(req.headers.cookie);
          if(!current||current.account!==account||current.sessionId!==session.sessionId)throw new ApiError(401,'AUTH_REQUIRED','会话已经失效，请重新登录');
          if(current.profile.scene!==initialScope.scene||current.profile.server!==initialScope.server)throw new ApiError(409,'GAME_SCOPE_CHANGED','场景已经改变，请重新进入小游戏');
          return current;
        }
        if(path==='/api/drawguess/rooms'){
          if([...query.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','画猜大厅请求不接受查询字段');
          throttle(`drawguess-list:${account}`,{limit:120,windowMs:60000});currentSession();json(res,200,drawGuessRooms.list(account));return true;
        }
        if(path==='/api/drawguess/state'){
          if([...query.keys()].some(key=>!['room','since'].includes(key)||query.getAll(key).length!==1)||query.has('room')&&!/^[1-9]\d{3}$/.test(query.get('room'))||query.has('since')&&(!/^(0|[1-9]\d*)$/.test(query.get('since'))||!Number.isSafeInteger(Number(query.get('since')))))throw new ApiError(400,'DRAWGUESS_QUERY','画猜查询字段无效');
          throttle(`drawguess-state:${account}`,{limit:240,windowMs:60000});currentSession();json(res,200,drawGuessRooms.state(account,{...(query.has('room')?{room:query.get('room')}:{}),...(query.has('since')?{since:Number(query.get('since'))}:{})}));return true;
        }
        if([...query.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','画猜操作不接受查询字段');
        const body=await readJson(req,16384);currentSession();
        throttle(`drawguess-action:${account}`,{limit:2400,windowMs:60000});
        if(body.action==='create')throttle(`drawguess-create:${account}`,{limit:10,windowMs:60000});
        const controller=new AbortController(),abort=()=>controller.abort(),closed=()=>{if(!res.writableEnded)abort();};
        req.once('aborted',abort);res.once('close',closed);
        try{const result=await drawGuessRooms.action(account,body,{ip,sessionId:session.sessionId,assertCurrent:currentSession,signal:controller.signal});currentSession();if(!res.destroyed)json(res,200,result);return true;}
        finally{req.off('aborted',abort);res.off('close',closed);}
      }
      if(path==='/api/gomoku/rooms'||path==='/api/gomoku/rooms/action'){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','五子棋房间请求不接受查询字段');
        const initialScope={scene:session.profile.scene,server:session.profile.server};
        if(initialScope.scene!=='coffee2')throw new ApiError(403,'GAME_SCENE_REQUIRED','请到咖啡馆2楼进入五子棋密室');
        if(path==='/api/gomoku/rooms'){
          throttle(`gomoku-rooms-read:${account}`,{limit:120,windowMs:60000});json(res,200,store.getGomokuRooms(account));return true;
        }
        const body=await readJson(req,4096);
        store.assertIpAllowed?.(ip);const current=store.resolveSession(req.headers.cookie);
        if(!current||current.account!==account||current.sessionId!==session.sessionId)throw new ApiError(401,'AUTH_REQUIRED','会话已经失效，请重新登录');
        if(current.profile.scene!==initialScope.scene||current.profile.server!==initialScope.server)throw new ApiError(409,'GAME_SCOPE_CHANGED','场景已经改变，请重新进入小游戏');
        throttle(`gomoku-rooms-action:${account}`,{limit:120,windowMs:60000});
        if(body.action==='create')throttle(`gomoku-rooms-create:${account}`,{limit:10,windowMs:60000});
        json(res,200,store.actGomokuRoom(account,body,{draining:isDeploymentDraining()}));return true;
      }
      if(['/api/gomoku','/api/gomoku/action','/api/game-ai/decision'].includes(path)){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','游戏请求不接受查询字段');
        const initialScope={scene:session.profile.scene,server:session.profile.server};
        function currentSession(){
          store.assertIpAllowed?.(ip);const current=store.resolveSession(req.headers.cookie);
          if(!current||current.account!==account||current.sessionId!==session.sessionId)throw new ApiError(401,'AUTH_REQUIRED','会话已经失效，请重新登录');
          if(current.profile.scene!==initialScope.scene||current.profile.server!==initialScope.server)throw new ApiError(409,'GAME_SCOPE_CHANGED','场景已经改变，请重新进入小游戏');
          return current;
        }
        const isGomoku=path!=='/api/game-ai/decision';
        if(isGomoku&&initialScope.scene!=='coffee2')throw new ApiError(403,'GAME_SCENE_REQUIRED','请到咖啡馆2楼进入五子棋密室');
        if(path==='/api/gomoku'){
          throttle(`gomoku-read:${account}`,{limit:180,windowMs:60000});const value=store.getGomoku(account);if(value.profile)notify(value.profile);json(res,200,value);return true;
        }
        const body=await readJson(req,isGomoku?4096:131072);currentSession();
        throttle(`game-ai-actions:${account}`,{limit:180,windowMs:60000});
        if(!isGomoku){
          only(body,['kind','input']);
          if(!['soccer','draw-guess','draw-paint'].includes(body.kind))throw new ApiError(400,'GAME_AI_INPUT','请选择现有的电脑陪玩游戏');
          if(initialScope.scene!==(body.kind==='soccer'?'7':'coffee2'))throw new ApiError(403,'GAME_SCENE_REQUIRED','请从对应场景进入这个小游戏');
        }
        if(isGomoku&&body.action!=='think'){
          if(body.action==='start'){
            throttle(`gomoku-start:${account}`,{limit:30,windowMs:60000});
            if(isDeploymentDraining())throw new ApiError(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后开始对弈');
          }
          const value=store.actGomoku(account,body);if(value.profile)notify(value.profile);json(res,200,value);return true;
        }
        const controller=new AbortController(),cancel=()=>controller.abort();
        res.once('close',cancel);let reservation;
        try{
          if(isGomoku)reservation=store.reserveGomokuAi(account,body);
          let choice;
          try{
            if(!gameAi)throw new ApiError(503,'GAME_AI_UNAVAILABLE','AI 暂时无法连接');
            choice=await gameAi.decide(account,isGomoku?'gomoku':body.kind,isGomoku?{board:reservation.board,color:reservation.color,legalMoves:reservation.legalMoves}:body.input,{signal:controller.signal});
          }catch(error){
            if(!isGomoku||controller.signal.aborted||error.code==='GAME_AI_CANCELLED')throw error;
            const point=gomokuFallback(reservation.board,reservation.color);
            const reason={GAME_AI_TIMEOUT:'timeout',GAME_AI_BAD_REPLY:'invalid_response',GAME_AI_RATE:'rate_limited',GAME_AI_BUSY:'budget_exceeded'}[error.code]||'unavailable';
            choice={decision:point,source:'fallback',reason};
          }
          currentSession();if(controller.signal.aborted)throw new ApiError(409,'GAME_AI_CANCELLED','本次对弈已取消');
          const value=isGomoku?store.completeGomokuAi(account,reservation,{...choice.decision,source:choice.source,...(choice.reason?{reason:choice.reason}:{})}):choice;
          if(value.profile)notify(value.profile);json(res,200,value);return true;
        }catch(error){
          if(reservation)store.cancelGomokuAi(account,reservation);throw error;
        }finally{res.off('close',cancel);}
      }
      if(path==='/api/box-crystals'||path==='/api/box-crystals/exchange'){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','盒晶请求不接受查询字段');
        throttle(`box-crystals:${account}`,{limit:60,windowMs:60000});
        if(path==='/api/box-crystals'){json(res,200,store.getBoxCrystals(account));return true;}
      }
      if(path==='/api/kunta/records'){
        throttle('kunta-records:'+account,{limit:60,windowMs:60000});
        const options={};
        for(const [key,value] of new URL(req.url,'http://local').searchParams){
          if(!['tab','page','direction'].includes(key)||Object.hasOwn(options,key)||key==='page'&&!/^[1-9]\d{0,5}$/.test(value))
            throw new ApiError(400,'KUNTA_RECORD_FIELDS','战绩页参数无效');
          options[key]=key==='page'?Number(value):value;
        }
        json(res,200,store.getKuntaRecords(account,options));return true;
      }
      if(path==='/api/kunta/sparring'){
        throttle('kunta-visit:'+account,{limit:60,windowMs:60000});
        const options={};
        for(const [key,value] of new URL(req.url,'http://local').searchParams){
          if(!['tab','page','target'].includes(key)||Object.hasOwn(options,key)||key==='page'&&!/^[1-9]\d{0,5}$/.test(value))
            throw new ApiError(400,'KUNTA_VISIT_FIELDS','道场访问参数无效');
          options[key]=key==='page'?Number(value):value;
        }
        json(res,200,store.getSparring(account,options,{sessionId:session.sessionId}));return true;
      }
      if(path==='/api/kunta'||path.startsWith('/api/kunta/')){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','昆塔请求不接受查询字段');
        throttle(`kunta:${account}`,{limit:180,windowMs:60000});
        if(path==='/api/kunta/meditation'){json(res,200,store.getMeditation(account,{sessionId:session.sessionId}));return true;}
        if(path==='/api/kunta/trainer'){json(res,200,store.getTrainer(account,{sessionId:session.sessionId}));return true;}
        if(path==='/api/kunta/tasks'){json(res,200,store.getDojoTasks(account,{sessionId:session.sessionId}));return true;}
        if(path==='/api/kunta/saga'){json(res,200,store.getSaga(account));return true;}
        if(path==='/api/kunta/journey'){json(res,200,store.getJourney(account));return true;}
        if(path==='/api/kunta/merchant'){json(res,200,store.getMerchant(account,{sessionId:session.sessionId}));return true;}
        if(path==='/api/kunta/catalog'){json(res,200,store.kuntaCatalog());return true;}
        if(path==='/api/kunta'){json(res,200,store.getKunta(account));return true;}
      }
      if(path==='/api/parties'||path==='/api/parties/action'){
        const query=new URL(req.url,'http://local').searchParams,options=Object.create(null);
        for(const [key,value] of query){
          if(path!=='/api/parties'||!['kind','page','id'].includes(key)||Object.hasOwn(options,key)||
            (key==='page'&&!/^[1-9][0-9]{0,6}$/.test(value)))throw new ApiError(400,'PARTY_FIELDS','派对查询参数无效');
          options[key]=key==='page'?Number(value):value;
        }
        if(path==='/api/parties'){
          throttle(`party-read:${account}`,{limit:90,windowMs:60000});json(res,200,store.getParties(account,options));return true;
        }
      }
      if(path==='/api/gratitude'){
        const q=new URL(req.url,'http://local').searchParams;
        if(q.size&&(q.size!==1||!/^[1-9][0-9]{0,7}$/.test(q.get('page')||'')))
          throw new ApiError(400,'GRATITUDE_PAGE','合影只接受页数。');
        throttle('gratitude-read:'+account,{limit:60,windowMs:60000});
        json(res,200,store.getGratitude(account,{sessionId:session.sessionId},Number(q.get('page')||1)));return true;
      }
      if(path==='/api/camera'){
        const params=new URL(req.url,'http://local').searchParams;
        if([...params.keys()].some(k=>k!=='before')||params.getAll('before').length>1)
          throw new ApiError(400,'CAMERA_CURSOR','相册分页信息无效');
        throttle('photo-read:'+account,{limit:120,windowMs:60000});
        json(res,200,store.getCamera(account,{sessionId:session.sessionId},params.get('before')??undefined));return true;
      }
      if(path==='/api/mood-bread/drawings'||path==='/api/mood-bread/drawing'){
        const query=new URL(req.url,'http://local').searchParams,list=path.endsWith('/drawings');
        if(list?query.size:query.size!==1||!/^[1-9][0-9]{0,15}$/.test(query.get('postId')||''))
          throw new ApiError(400,'MOOD_BREAD_FIELDS','请选择面包墙上的涂鸦');
        throttle(`mood-bread-art:${account}`,{limit:30,windowMs:60000});
        json(res,200,list?store.getMoodDrawings(account):store.getMoodDrawing(account,Number(query.get('postId'))));return true;
      }
      if(path==='/api/mood-bread'){
        const query=new URL(req.url,'http://local').searchParams;
        if([...query.keys()].some(key=>!['cursor','scope'].includes(key)||query.getAll(key).length!==1))throw new ApiError(400,'MOOD_BREAD_CURSOR','面包墙分页信息无效');
        const options={};if(query.has('cursor'))options.cursor=query.get('cursor');if(query.has('scope'))options.scope=query.get('scope');
        throttle(`mood-bread-read:${account}`,{limit:120,windowMs:60000});json(res,200,store.getMoodBread(account,options));return true;
      }
      if(path==='/api/moderation/status'){json(res,200,store.getModerationStatus(account,ip));return true;}
      if(path.startsWith('/api/postal/')){
        const query=new URL(req.url,'http://local').searchParams,keys=[...query.keys()];
        if(keys.some(key=>path!=='/api/postal/letters'||!['folder','before','limit'].includes(key))||keys.some(key=>query.getAll(key).length!==1))throw new ApiError(400,'POSTAL_FIELDS','邮局查询包含不允许的字段');
        if(path==='/api/postal/relay'){
          throttle('postal-read:'+account,{limit:180,windowMs:60000});
          json(res,200,store.getPostalRelay(account,{sessionId:session.sessionId}));return true;
        }
        if(path==='/api/postal/catalog'){throttle(`postal-read:${account}`,{limit:180,windowMs:60000});json(res,200,store.postalCatalog(account));return true;}
        if(path==='/api/postal/letters'){
          if(query.has('limit')&&!/^[1-9]\d?$/.test(query.get('limit')))throw new ApiError(400,'POSTAL_LIMIT','每页最多20封信');
          throttle(`postal-read:${account}`,{limit:180,windowMs:60000});json(res,200,store.getPostalLetters(account,{folder:query.get('folder'),...(query.get('before')?{before:query.get('before')}:{}),...(query.has('limit')?{limit:Number(query.get('limit'))}:{})}));return true;
        }
        if(postalLetterMatch){throttle(`postal-read:${account}`,{limit:180,windowMs:60000});json(res,200,store.getPostalLetter(account,decodeURIComponent(postalLetterMatch[1])));return true;}
      }
      if(path==='/api/station/interactions'||path==='/api/station/interactions/coin'||path==='/api/station/interactions/honor'){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','物件互动不接受查询字段');
        if(method==='GET'){throttle(`station-interaction-read:${account}`,{limit:120,windowMs:60000});json(res,200,store.getStationInteractions(account));return true;}
      }
      if(activityPath){
        let showPage=1;
        const query=new URL(req.url,'http://local').searchParams;
        const dragonDay=method==='GET'&&path==='/api/dragon-contest'&&query.size===1&&query.has('day');
        const scienceWeek=method==='GET'&&path==='/api/science-week'&&query.size===1&&query.has('week');
        const jurassicMap=method==='GET'&&path==='/api/jurassic'&&query.size===1&&query.get('map')==='1';
        let rallyOptions;
        if(method==='GET'&&path==='/api/coffee-rally'){
          if(query.size===1&&query.get('practice')==='1')rallyOptions={practice:true};
          if(query.size===2&&query.get('cards')==='1'&&/^[1-9][0-9]{0,7}$/.test(query.get('page')))
            rallyOptions={cards:true,page:Number(query.get('page'))};
        }
        const courseGift=method==='GET'&&path==='/api/spirits/course-gifts'&&query.size===1&&query.has('fightId');
        if(query.size&&!scienceWeek&&!dragonDay&&!jurassicMap&&!rallyOptions&&!courseGift){
          const page=query.get('page');
          if(path!=='/api/creative-cup/showcase'||method!=='GET'||query.size!==1||!/^[1-9][0-9]{0,7}$/.test(page))
            throw new ApiError(400,'UNKNOWN_FIELD','游戏请求不接受查询字段');
          showPage=Number(page);
        }
        if(method==='GET'){
          throttle(`activity-read:${account}`,{limit:1000,windowMs:60000});
          const context={sessionId:session.sessionId};
          const value=path==='/api/echoes'?store.getEchoes(account,context):
            path==='/api/diving-inn'?store.getDivingInn(account,context):
            path==='/api/raft-duel'?store.getRaftDuel(account,context):
            path==='/api/rafts'?store.getRafts(account,context):
            path==='/api/island'?store.getIsland(account,context):
            path==='/api/knights'?store.getKnights(account,context):
            path==='/api/driving/cars'?store.getPaddock(account,context):
            path==='/api/driving'?store.getDriving(account,context):
            path==='/api/scoreboard'?store.getScoreboard(account,context):
            path==='/api/point24'?store.getPoint24(account,context):
            path==='/api/red-run'?store.getRedRun(account,context):
            path==='/api/marbles'?store.getMarbles(account,context):
            path==='/api/whisper'?store.getWhisper(account,context):
            path==='/api/puzzle'?store.getPuzzle(account,context):
            path==='/api/bee-king'?store.getBeeKing(account,context):
            path==='/api/cherry'?store.getCherry(account,context):
            path==='/api/leitai'?store.getRing(account,context):
            path==='/api/jurassic'?store.getJurassic(account,context,jurassicMap):
            path==='/api/dragon-contest'?store.getDragonContest(account,context,dragonDay?query.get('day'):undefined):
            path==='/api/dragon-summon'?store.getDragonSummon(account,context):
            path==='/api/dragon-card'?store.getDragonCard(account,context):
            path==='/api/red-flag'?store.getRedFlag(account,context):
            path==='/api/medals'?store.getMedals(account,context):
            path==='/api/medals/rank'?store.getMedalRanking(account,context):
            path==='/api/memory'?store.getMemory(account,context):
            path==='/api/rally'?store.getRally(account,context):
            path==='/api/energy'?store.getEnergy(account,context):
            path==='/api/rally-mail'?store.getRallyMail(account,context):
            path==='/api/auction/christmas'?store.getChristmasAuction(account,context):
            path==='/api/auction/august'?store.getAugustAuction(account,context):
            path==='/api/auction'?store.getAuction(account,context):
            path==='/api/phantom'?store.getPhantom(account,context):
            path==='/api/agua-jump'?store.getAguaJump(account,context):
            path==='/api/box-record'?store.getBoxRecord(account,context):
            path==='/api/duel-blocks'?store.getDuelBlocks(account,context):
            path==='/api/father-gift'?store.getFatherGift(account,context):
            path==='/api/dream-war'?store.getDreamWar(account,context):
            path==='/api/jump-rope'?store.getJumpRope(account,context):
            path==='/api/blessings'?store.getBlessings(account,context):
            path==='/api/envoy'?store.getEnvoy(account,context):
            path==='/api/cupid'?store.getCupid(account,context):
            path==='/api/panda-eggs'?store.getPandaEggs(account,context):
            path==='/api/winter-eggs'?store.getWinterEggs(account,context):
            path==='/api/station-tree'?store.getStationTree(account,context):
            path==='/api/east-seeds'?store.getEastSeeds(account,context):
            path==='/api/magic-beans'?store.getMagicBeans(account,context):
            path==='/api/station-sweet'?store.getStationSweet(account,context):
            path==='/api/station-dino'?store.getStationDino(account,context):
            path==='/api/station-game-hat'?store.getStationGameHat(account,context):
            path==='/api/gift-castle'?store.getGiftCastle(account,context):
            path==='/api/station-basket'?store.getStationBasket(account,context):
            path==='/api/station-trial'?store.getStationTrial(account,context):
            path==='/api/dream-trial'?store.getDreamTrial(account,context):
            path==='/api/help-desk'?store.getSchoolStory(account,'help-desk',context):
            path==='/api/teachers-day'?store.getSchoolStory(account,'teachers-day',context):
            path==='/api/homework'?store.getSchoolStory(account,'homework',context):
            path==='/api/bean-story'?store.getBeanStory(account,context):
            path==='/api/sun-ritual'?store.getSunRitual(account,context):
            path==='/api/dream-map'?store.getDreamMap(account,context):
            path==='/api/sports/slogans'?store.getSlogans(account,context):
            path==='/api/sports'?store.getSports(account,context):
            path==='/api/gratitude-packets'?store.getGratitudePackets(account,context):
            path==='/api/star-rain'?store.getStarRain(account,context):
            path==='/api/tuitui/autumn'?store.getAutumnTopic(account,context):
            path==='/api/creative-cup/stills'?store.getCreativeStills(account,context):
            path==='/api/creative-cup/troupe'?store.getCreativeTroupe(account,context):
            path==='/api/creative-cup/showcase'?store.getCreativeShowcase(account,context,showPage):
            path==='/api/creative-cup/honors'?store.getCreativeHonors(account,context):
            path==='/api/creative-cup'?store.getCreativeCup(account,context):
            path==='/api/coffee-quiz'?store.getCoffeeQuiz(account,context):
            path==='/api/coffee-rally'?store.getCoffeeRally(account,context,rallyOptions):
            path==='/api/oasis/hat-quiz'?store.getOasisHatQuiz(account,context):
            path==='/api/weekends'?store.getWeekends(account,context):
            path==='/api/moon-race'?store.getMoonRace(account,context):
            path==='/api/weekend-desk'?store.getWeekendDesk(account,context):
            path==='/api/weekend-party'?store.getWeekendParty(account,context):
            path==='/api/station-buzz'?store.getStationBuzz(account,context):
            path==='/api/dragon-hats'?store.getDragonHats(account,context):
            path==='/api/science-week'?store.getScienceWeek(account,context,scienceWeek?query.get('week'):undefined):
            path==='/api/guide-desk'?store.getGuideDesk(account,context):
            path==='/api/junior-june'?store.getJuniorJune(account,context):
            path==='/api/junior-press'?store.getJuniorPress(account,context):
            path==='/api/tuitui/teacher'?store.getTeacherTopic(account,context):
            path==='/api/tuitui/dragon'?store.getDragonTopic(account,context):
            path==='/api/tuitui/homework'?store.getHomeworkTopic(account,context):
            path==='/api/tuitui/recruit'?store.getTrafficRecruit(account,context):
            path==='/api/tuitui/masks'?store.getMaskTopic(account,context):
            path==='/api/tuitui/tales'?store.getTales(account,context):
            path==='/api/tuitui/hot'?store.getHotPosts(account,context):
            path==='/api/tuitui/dedications'?store.getDedications(account,context):
            path==='/api/tuitui/spirits'?store.getSpiritTopic(account,context):
            path==='/api/tuitui/skills'?store.getSkillTopic(account,context):
            path==='/api/tuitui/family'?store.getFamilyTopic(account,context):
            path==='/api/forum/london'?store.getLondonForum(account,context):
            path==='/api/forum/august'?store.getAugustForum(account,context):
            path==='/api/tuitui/london'?store.getLondonTopics(account,context):
            path==='/api/tuitui/sports'?store.getScoreTopics(account,context):
            path==='/api/tuitui'?store.getTuitui(account,context):
            path==='/api/lemon-hats'?store.getLemonHats(account,context):
            path==='/api/summer-treasure'?store.getSummerTreasure(account,context):
            path==='/api/summer-stars'?store.getSummerStars(account,context):
            path==='/api/achievements'?store.getAchievements(account,context):
            path==='/api/summer-sale'?store.getSummerSale(account,context):
            path==='/api/summer'?store.getSummer(account,context):
            path==='/api/mariana'?store.getMariana(account,context):
            path==='/api/reporters'?store.getReporters(account,context):
            path==='/api/sprint'?store.getSprint(account,context):
            path==='/api/sprint-five'?store.getSprintFive(account,context):
            path==='/api/sprint-prizes'?store.getSprintPrizes(account,context):
            path==='/api/water-mirror'?store.getWaterMirror(account,context):
            path==='/api/lightyear'?store.getLightyear(account,context):
            path==='/api/dart'?store.getDart(account,context):
            path==='/api/home-tree'?store.getHomeTree(account,context):
            path==='/api/tiger-cat'?store.getTigerCat(account,context):
            path==='/api/iron-palm'?store.getIronPalm(account,context):
            path==='/api/kung-fu'?store.getKungFu(account,context):
            path==='/api/kunta-club'?store.getKuntaClub(account,context):
            path==='/api/spring-room'?store.getSpringRoom(account,context):
            path==='/api/spring-magic'?store.getSpringMagic(account,context):
            path==='/api/lantern-book'?store.getLanternBook(account,context):
            path==='/api/spring-fortune'?store.getSpringFortune(account,context):
            path==='/api/family-feast'?store.getFamilyFeast(account,context):
            path==='/api/year-prep'?store.getPrep(account,context):
            path==='/api/laba'?store.getLaba(account,context):
            path==='/api/festival'?store.getFestival(account,context):
            path==='/api/arcade'?store.getArcade(account,context):
            path==='/api/crystal-ball'?store.getCrystalBall(account,context):
            path==='/api/growth'?store.getGrowth(account,context):
            path==='/api/pearls'?store.getPearls(account,context):
            path==='/api/transport'?store.getCharge(account,context):
            path==='/api/spirits/sundaes'?store.getSpiritSundaes(account,context):
            path==='/api/spirits/growth-season'?store.getSpiritGrowthSeason(account,context):
            path==='/api/spirits/course-gifts'?store.getCourseGifts(account,context,courseGift?query.get('fightId'):undefined):
            path==='/api/spirits/retreat'?store.getSpiritRetreat(account,context):
            path==='/api/spirits/paradise'?store.getSpiritParadise(account,context):
            path==='/api/spirits/gym'?store.getSpiritGym(account,context):
            path==='/api/spirits/classroom'?store.getSpiritClassroom(account,context):
            path==='/api/spirits/shop'?store.getSpiritShop(account,context):
            path==='/api/spirits/brewing'?store.getSpiritBrewing(account,context):
            path==='/api/spirits/treasure'?store.getSpiritTreasure(account,context):
            path==='/api/bounty'?store.getBounty(account,context):
            path==='/api/fortune'?store.getFortune(account,context):
            path==='/api/envoy-sale'?store.getEnvoySale(account,context):
            path==='/api/magic-bottle'?store.getMagicBottle(account,context):
            path==='/api/yard-stories'?store.getYardStories(account,context):
            path==='/api/dream-monster'?store.getDreamMonster(account,context):
            path==='/api/otter-story'?store.getOtterStory(account,context):
            path==='/api/honey-story'?store.getHoneyStory(account,context):
            path==='/api/demon-seal'?store.getDemonSeal(account,context):
            path==='/api/caterpillar'?store.getCaterpillar(account,context):
            path==='/api/colour-story'?store.getColourStory(account,context):
            path==='/api/crater-rescue'?store.getCraterRescue(account,context):
            path==='/api/trail-gift'?store.getTrailGift(account,context):
            path==='/api/candy'?store.getCandy(account,context):
            path==='/api/ghost-party/carve'?store.getPumpkin(account,context):
            path==='/api/ghost-party'?store.getGhostParty(account,context):
            path==='/api/kitchen'?store.getKitchen(account,context):
            path==='/api/world-battles/heroes'?store.getMineHeroes(account):
            path==='/api/topic'?store.getTopic(account,context):
            path.startsWith('/api/reader/')?store.getReader(account,path.slice('/api/reader/'.length),context):
            path==='/api/story'?store.getStudio(account,'story',context):
            path==='/api/summer-design'?store.getSummerDesign(account,context):
            path==='/api/paint'?store.getStudio(account,'paint',context):path==='/api/oasis'?store.getOasis(account,context):path==='/api/oasis/finds'?store.getOasisFinds(account,context):path==='/api/antguard'?store.getAntguard(account,context):path==='/api/alchemy'?store.getAlchemy(account,context):path==='/api/bhcatch'?store.getBhcatch(account):store.getWorldBattles(account,context);
          if(path==='/api/bhcatch')activityNotify(onBhcatch,value.notifyAccounts);
          delete value.notifyAccounts;json(res,200,value);return true;
        }
      }
      if(path.startsWith('/api/library/')&&[...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','阅读请求不接受查询字段');
      if(path==='/api/library/catalog'){json(res,200,store.libraryCatalog());return true;}
      if(['/api/citizen/birth/claim','/api/citizen/birth/gift'].includes(path)&&[...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','领取请求包含不允许的查询字段');
      if(path==='/api/flea/grid'){
        throttle(`flea-grid:${account}`,{limit:90,windowMs:60000});
        if(new Set(fleaQuery.keys()).size!==fleaQuery.size)throw new ApiError(400,'FLEA_QUERY','格子铺查询字段不能重复');
        json(res,200,store.getFleaGrid(account,Object.fromEntries(fleaQuery)));return true;
      }
      if(path==='/api/flea/directory'){throttle(`flea-read:${account}`,{limit:240,windowMs:60000});json(res,200,store.getFleaDirectory(account));return true;}
      if(path==='/api/flea'){throttle(`flea-read:${account}`,{limit:240,windowMs:60000});json(res,200,store.getFlea(account,Number(fleaQuery.get('zone'))));return true;}
      if(path==='/api/garage/workshop'){throttle(`garage-workshop-read:${account}`,{limit:240,windowMs:60000});json(res,200,store.getGarageWorkshop(account));return true;}
      if(path==='/api/garage/pk'){
        throttle(`garage-pk-read:${account}`,{limit:240,windowMs:60000});const value=store.getGaragePk(account);
        garagePkNotify(value.notifyAccounts);
        delete value.notifyAccounts;json(res,200,value);return true;
      }
      if(duelPath)throttle(`duel-account:${account}`,{limit:900,windowMs:60000});
      if(path==='/api/yinwei/duels'){
        const query=new URL(req.url,'http://local').searchParams;
        if([...query.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','挑战查询包含不允许的字段');
        const value=store.getYinweiDuels(account);
        delete value.notifyAccounts;json(res,200,value);return true;
      }
      if(publicPlayerMatch){throttle(`public-player:${account}`,{limit:90,windowMs:60000});json(res,200,store.getPublicPlayer(account,publicPlayerMatch[1]));return true;}
      if(path==='/api/yard/hive'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'YARD_QUERY','只能查看自己的蜂巢');
        throttle(`yard-book:${account}`,{limit:48,windowMs:60000});
        json(res,200,store.getYardHive(account));return true;
      }
      if(path==='/api/yard'){
        const q=new URL(req.url,'http://local').searchParams;
        if([...q.keys()].some(k=>k!=='owner')||q.getAll('owner').length>1)throw new ApiError(400,'YARD_QUERY','请选择要去的小家');
        throttle(`yard-read:${account}`,{limit:90,windowMs:60000});
        json(res,200,store.getYard(account,q.get('owner')??account));return true;
      }
      if(path==='/api/home/fair/cute'){
        const q=new URL(req.url,'http://local').searchParams;
        if([...q.keys()].some(k=>!['period','page'].includes(k)||q.getAll(k).length!==1||!/^[1-9]\d{0,15}$/.test(q.get(k))))
          throw new ApiError(400,'CUTE_HOME_PAGE','萌小家只接受期次和页码。');
        throttle('cute-home-read:'+account,{limit:60,windowMs:60000});
        json(res,200,store.getCuteHome(account,{sessionId:session.sessionId},
          q.has('period')?Number(q.get('period')):undefined,Number(q.get('page')||1)));return true;
      }
      if(path==='/api/home/fair'){
        const q=new URL(req.url,'http://local').searchParams;
        if([...q.keys()].some(k=>!['order','page'].includes(k)||q.getAll(k).length!==1)||
           q.has('page')&&!/^[1-9][0-9]{0,7}$/.test(q.get('page')))
          throw new ApiError(400,'ROOM_FAIR_PAGE','大赛只接受页数和排序。');
        throttle('room-fair-read:'+account,{limit:60,windowMs:60000});
        json(res,200,store.getRoomFair(account,{sessionId:session.sessionId},Number(q.get('page')||1),q.get('order')??'stars'));return true;
      }
      if(path==='/api/home/notes'){
        const query=new URL(req.url,'http://local').searchParams;
        if(!query.has('owner')||[...query.keys()].some(key=>!['owner','page'].includes(key)||query.getAll(key).length!==1))
          throw new ApiError(400,'UNKNOWN_FIELD','请在好友的院子里查看自己的留言。');
        throttle('home-notes:'+account,{limit:90,windowMs:60000});
        json(res,200,store.getHomeNotes(account,query.get('owner'),query.get('page')??undefined,{sessionId:session.sessionId}));return true;
      }
      if(path==='/api/home/visitors'){
        const query=new URL(req.url,'http://local').searchParams;
        if([...query.keys()].some(key=>!['page','activityPage','messagePage'].includes(key))||[...query.keys()].some(key=>query.getAll(key).length!==1))throw new ApiError(400,'UNKNOWN_FIELD','访客查询包含不允许的字段');
        throttle(`home-visitors:${account}`,{limit:120,windowMs:60000});json(res,200,store.getHomeVisitors(account,Object.fromEntries(query)));return true;
      }
      if(path==='/api/home/welcome'){json(res,200,store.getHomeWelcome(account,session.sessionId));return true;}
      if(path==='/api/session'){json(res,200,{profile:session.profile});return true;}
      if(path==='/api/missions'){json(res,200,store.getMissions(account));return true;}
      if(path==='/api/spirits/visits'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','拜访簿不接受额外字段');
        throttle('spirit-visits:'+account,{limit:60,windowMs:60000});
        json(res,200,store.getSpiritVisits(account,{sessionId:session.sessionId}));return true;
      }
      if(path==='/api/spirits/intel'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','精灵情报只显示自己的进度。');
        throttle('spirit-intel:'+account,{limit:60,windowMs:60000});
        json(res,200,store.getSpiritIntel(account));return true;
      }
      if(path==='/api/spirits'){json(res,200,store.getSpirits(account));return true;}
      if(path==='/api/bank/interest'||path==='/api/bank/interest/action'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'BANK_INTEREST_FORM','请直接进入银行查询利息。');
        if(method==='GET'){json(res,200,store.getBankInterest(account,{sessionId:session.sessionId}));return true;}
      }
      if(path==='/api/professions'){json(res,200,store.getProfessions(account));return true;}
      if(path==='/api/dream/friends'){
        const q=new URL(req.url,'http://local').searchParams;
        if([...q.keys()].some(k=>!['page','skip'].includes(k)||q.getAll(k).length!==1)||
           (q.has('page')&&!/^[1-9]\d{0,3}$/.test(q.get('page'))))
          throw new ApiError(400,'DREAM_QUERY','请选择好友梦想的页码');
        throttle(`dream-friends:${account}`,{limit:120,windowMs:60000});
        json(res,200,store.dreamFriends(account,Number(q.get('page')??1),q.get('skip')??''));return true;
      }
      if(path==='/api/dream'){json(res,200,store.getDream(account,new URL(req.url,'http://local').searchParams.get('owner')||account,{sessionId:session.sessionId}));return true;}
      if(path==='/api/garage/ranks'){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','小车神榜不接受查询参数');
        throttle(`garage-ranks:${account}`,{limit:90,windowMs:60000});
        json(res,200,store.getGarageRanks(account,{sessionId:session.sessionId}));return true;
      }
      if(path==='/api/garage/heroes'){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','英雄会榜单不接受查询参数');
        throttle(`garage-heroes:${account}`,{limit:90,windowMs:60000});
        json(res,200,store.getGarageHeroes(account,{sessionId:session.sessionId}));return true;
      }
      if(path==='/api/garage'){
        const query=new URL(req.url,'http://local').searchParams;
        if([...query.keys()].some(key=>key!=='owner')||query.getAll('owner').length>1)throw new ApiError(400,'UNKNOWN_FIELD','车库查询包含不允许的字段');
        const owner=query.has('owner')?requireAccount(query.get('owner')):account;
        json(res,200,store.getGarage(account,owner));return true;
      }
      if(path==='/api/theater'){json(res,200,store.getTheater(account));return true;}
      if(path==='/api/theater/invitations'&&method==='GET'){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','邀请查询包含不允许的字段');
        throttle(`theater-invite-read:${account}`,{limit:60,windowMs:60000});json(res,200,store.getTheaterInvitations(account));return true;
      }
      if(path==='/api/knowledge/board'||path==='/api/knowledge/moon'){
        const moon=path==='/api/knowledge/moon';
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD',(moon?'万题寻兔':'牛盒榜')+'不接受额外参数');
        throttle(`knowledge-board:${account}`,{limit:20,windowMs:60000});
        const context={sessionId:session.sessionId};
        json(res,200,moon?store.getKnowledgeMoon(account,context):store.getKnowledgeBoard(account,context));return true;
      }
      if(['/api/knowledge','/api/citizen/birth','/api/craft'].includes(path)){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','查询包含不允许的字段');
        throttle(`episode2-read:${account}`,{limit:120,windowMs:60000});json(res,200,path==='/api/knowledge'?store.getKnowledge(account):path==='/api/citizen/birth'?store.getBirth(account):store.getCraft(account));return true;
      }
      if(path==='/api/mining'){json(res,200,store.getMining(account));return true;}
      if(path==='/api/galaxy'){json(res,200,store.getGalaxyParts(account));return true;}
      const giftRoute=/^\/api\/(farm|garage|spirits)\/gifts(?:\/claim)?$/.exec(path)?.[1];
      const giftScene=giftRoute==='spirits'?'spiritRoom':giftRoute;
      if(giftScene){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','场景礼包请求包含不允许的字段');
        if(method==='GET'){
          throttle(`scene-gift-read:${account}`,{limit:120,windowMs:60000});
          json(res,200,store.getSceneGifts(account,giftScene));return true;
        }
      }
      if(path==='/api/online-gifts'||path==='/api/timed-events'){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','活动查询包含不允许的字段');
        throttle(`timed-read:${account}`,{limit:120,windowMs:60000});json(res,200,path==='/api/online-gifts'?store.getOnlineGifts(account):store.getTimedEvents(account));return true;
      }
      if(path==='/api/oaths'){throttle(`oath-read:${account}`,{limit:120,windowMs:60000});json(res,200,store.getOaths(account));return true;}
      if(path==='/api/yinwei/missions'){if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','使命查询包含不允许的字段');throttle(`yinwei-mission-read:${account}`,{limit:120,windowMs:60000});json(res,200,store.getYinweiMissions(account));return true;}
      if(path==='/api/spirits/learning'){if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','学习查询包含不允许的字段');throttle(`spirit-learning-read:${account}`,{limit:120,windowMs:60000});json(res,200,store.getSpiritLearning(account));return true;}
      if(path==='/api/garage/neighbors'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','车库邻居木牌不接受查询参数');
        throttle('garage-neighbors:'+account,{limit:60,windowMs:60000});
        if(method==='GET'){json(res,200,store.getGarageNeighbors(account,{sessionId:session.sessionId}));return true;}
      }
      if(path==='/api/wish-box'||path==='/api/wish-box/action'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','心愿卡不接受额外参数。');
        throttle(`wish-box:${account}`,{limit:100,windowMs:60000});
        if(method==='GET'){json(res,200,store.getWishBox(account,{sessionId:session.sessionId}));return true;}
      }
      if(path==='/api/farm/neighbors'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','邻居木牌不接受查询参数');
        throttle(`farm-neighbors:${account}`,{limit:60,windowMs:60000});
        if(method==='GET'){json(res,200,store.getFarmNeighbors(account,{sessionId:session.sessionId}));return true;}
      }
      if(path==='/api/farm/activity'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','请直接查看自己的农场动态');
        throttle(`farm-activity:${account}`,{limit:60,windowMs:60000});
        json(res,200,store.getFarmActivity(account,{sessionId:session.sessionId}));return true;
      }
      if(path==='/api/farm/flip'){if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','翻牌查询包含不允许的字段');throttle(`farm-flip-read:${account}`,{limit:120,windowMs:60000});json(res,200,store.getFarmFlip(account));return true;}
      if(path==='/api/farm/deliveries'&&method==='GET'){json(res,200,store.getFarmDeliveries(account));return true;}
      if((teamActivityPath&&path!=='/api/teams/chat'||path==='/api/teams/action')&&[...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','堂查询包含不允许的字段');
      if(path==='/api/teams/growth'){throttle(`team-growth-read:${account}`,{limit:120,windowMs:60000});json(res,200,store.getTeamGrowth(account));return true;}
      if(path==='/api/teams/combat'){throttle(`team-combat-read:${account}`,{limit:120,windowMs:60000});json(res,200,store.getTeamCombat(account,{sessionId:session.sessionId}));return true;}
      if(path==='/api/teams/chat'){
        const q=new URL(req.url,'http://local').searchParams;
        if([...q.keys()].some(k=>!['teamId','beforeId','limit'].includes(k))||['teamId','beforeId','limit'].some(k=>q.getAll(k).length>1)||[...q.values()].some(v=>!/^[1-9]\d*$/.test(v)))throw new ApiError(400,'TEAM_CHAT_FIELDS','堂群聊查询参数无效');
        throttle(`team-chat-read:${account}`,{limit:180,windowMs:60000});json(res,200,store.getTeamChat(account,Object.fromEntries([...q].map(([k,v])=>[k,Number(v)]))));return true;
      }
      if(path==='/api/teams'){const q=new URL(req.url,'http://local').searchParams;json(res,200,store.getTeams(account,{query:q.get('query')||'',page:q.has('page')?Number(q.get('page')):1}));return true;}
      if(path==='/api/teams/room'){const q=new URL(req.url,'http://local').searchParams;json(res,200,store.getTeamRoom(account,{...(q.has('owner')?{owner:q.get('owner')}:{}),...(q.has('teamId')?{teamId:Number(q.get('teamId'))}:{})}));return true;}
      if(teamMatch){json(res,200,store.getTeam(account,Number(teamMatch[1])));return true;}
      if(path==='/api/friends'){
        const result=store.getFriends(account);
        result.friends=withPresence(result.friends);
        result.teamChat=store.teamChatSummary?.(account)??null;
        json(res,200,result);return true;
      }
      if(path==='/api/private-chats'){throttle(`private-chat-read:${account}`,{limit:180,windowMs:60000});json(res,200,store.getPrivateChats(account));return true;}
      if(path==='/api/private-chats/thread'){
        throttle(`private-chat-read:${account}`,{limit:180,windowMs:60000});const query=new URL(req.url,'http://local').searchParams;
        if([...query.keys()].some(key=>!['peer','beforeId','limit'].includes(key)))throw new ApiError(400,'UNKNOWN_FIELD','私聊查询包含不允许的字段');
        json(res,200,store.getPrivateThread(account,query.get('peer'),{...(query.has('beforeId')?{beforeId:query.get('beforeId')}:{}),...(query.has('limit')?{limit:Number(query.get('limit'))}:{})}));return true;
      }
      if(path==='/api/friends/search'){throttle(`friend-search:${account}`,{limit:60,windowMs:60000});const result=store.searchFriends(account,new URL(req.url,'http://local').searchParams.get('q')||'');result.users=withPresence(result.users);json(res,200,result);return true;}
      if(path==='/api/friends/visit'){const query=new URL(req.url,'http://local').searchParams;const result=store.resolveVisit(account,query.get('owner')||account,query.get('scene')||'home');json(res,200,{...result,presence:getPresence(result.ownerAccount)});return true;}
      if(path==='/api/farm'||path==='/api/home'){const owner=new URL(req.url,'http://local').searchParams.get('owner')||account;if(path==='/api/farm')store.resolveVisit(account,owner,'farm');json(res,200,path==='/api/farm'?store.getFarm(account,owner,{sessionId:session.sessionId}):store.getHome(account,owner));return true;}
      if(path==='/api/life/users'){throttle(`life-lookup:${account}`,{limit:60,windowMs:60000});const user=new URL(req.url,'http://local').searchParams.get('account');json(res,200,store.lookupLifeUser(user));return true;}
      if(path==='/api/home/model-set'){
        const query=new URL(req.url,'http://local').searchParams;
        if([...query].length>1||[...query.keys()].some(k=>k!=='modelId'))
          throw new ApiError(400,'UNKNOWN_FIELD','整套配方只读取本人的材料');
        json(res,200,store.getModelSet(account,{sessionId:session.sessionId},query.get('modelId')??undefined));return true;
      }
      if(path==='/api/home/models'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','样板房目录无需参数');
        json(res,200,HOME_MODELS);return true;
      }
      if(path==='/api/home/inbox'){
        const q=new URL(req.url,'http://local').searchParams;
        if([...q].length>1||[...q.keys()].some(k=>!['before','summary'].includes(k))||q.has('summary')&&q.get('summary')!=='1')
          throw new ApiError(400,'UNKNOWN_FIELD','请从自己的礼物箱查看来件。');
        json(res,200,store.homeInbox(account,{summary:q.has('summary'),before:q.get('before')}));return true;
      }
      if(saveMatch&&method==='GET'){json(res,200,store.getSave(account,saveMatch[1]));return true;}
      const body=await readJson(req,path==='/api/tuitui/voice/action'?324096:(saveMatch||path==='/api/paint/action'||path==='/api/summer-design/action')?70000:16384);let result;
      if(privateSpiritPost(path,body))throw new ApiError(400,'SPIRIT_CALL_PRIVATE','精灵召唤只在本人的对话栏使用。');
      if(path==='/api/kunta/action'&&['startPractice','startTower','startExpedition','startTurban','startRaid','startNian','startSnowman','startDuoduo','startRabbit','startLight','startHunt','startTraining','spar'].includes(body.action)&&isDeploymentDraining()){
        const error=new ApiError(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后开始修炼');error.retryAfter=30;throw error;
      }
      if(['/api/yinwei/duels/action','/api/garage/pk/action'].includes(path)&&['invite','accept'].includes(body.action)&&isDeploymentDraining()){
        const error=new ApiError(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后发起对战');error.retryAfter=30;throw error;
      }
      if(path==='/api/box-crystals/exchange'&&isDeploymentDraining()){
        const error=new ApiError(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后兑换盒晶');error.retryAfter=30;throw error;
      }
      const crystalPurchase=path==='/api/craft/buy'||(path==='/api/shop/purchase'&&body.currency==='crystals');
      if(crystalPurchase&&isDeploymentDraining()){
        const error=new ApiError(503,'DEPLOYMENT_DRAIN','服务器正在更新，请稍后购买盒晶商品');error.retryAfter=30;throw error;
      }
      const write=()=>{
       // These gameplay writes can outlive their initial authentication while
       // readJson waits for a streamed body. Keep the exact original session;
       // a new login by the same account cannot authorize the held request.
       if(path==='/api/wish-box/action'||path==='/api/tuitui/tales/action'||path==='/api/tuitui/hot/action'||path==='/api/tuitui/dedications/action'||path==='/api/duel-blocks/action'||path==='/api/raft-duel/action'||path==='/api/diving-inn/action'||path==='/api/dragon-hats/action'||path==='/api/science-week/action'||path==='/api/moon-race/action'||path==='/api/weekend-desk/action'||path==='/api/weekend-party/answer'||path==='/api/station/interactions/honor'||path==='/api/station/interactions/coin'||path==='/api/father-gift/action'||path==='/api/dream-war/action'||path==='/api/bank/interest/action'||path==='/api/garage/neighbors'||path==='/api/farm/neighbors'||path==='/api/spirits/visits/door'||path==='/api/home/fair/action'||path==='/api/home/fair/cute/action'||path==='/api/home/notes/action'||path==='/api/feedback/action'||path==='/api/players/report'||path==='/api/backpack/title'||path==='/api/professions/action'||path==='/api/parties/action'||path==='/api/yard/action'||path==='/api/dream/action'||path==='/api/home/action'||path==='/api/home/gift'||path==='/api/home/inbox/read'||path==='/api/shop/purchase'||giftScene||path==='/api/online-gifts/claim'||path==='/api/online-gifts/august'||path==='/api/handbook/map'||path==='/api/handbook/practice'||path==='/api/garage/action'||path==='/api/quay/rent'||path==='/api/mood-bread/action'||activityPath||teamActivityPath||['/api/teams/action','/api/kunta/action','/api/yinwei/missions/action','/api/yinwei/duels/action','/api/spirits/action','/api/box-crystals/exchange'].includes(path)||crystalPurchase||path==='/api/craft/make'){
         const currentSession=store.resolveSession(req.headers.cookie);
         if(!currentSession||currentSession.account!==account||currentSession.sessionId!==session.sessionId)throw new ApiError(401,'AUTH_REQUIRED','会话已经失效，请重新登录');
       }
      if(path==='/api/mood-bread/action'){
        store.assertIpAllowed?.(ip);
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'MOOD_BREAD_FIELDS','面包操作不接受查询字段');
        if(body.action==='bake')throttle(`mood-bread-bake:${account}`,{limit:6,windowMs:60000});
        else if(body.action==='like')throttle(`mood-bread-like:${account}`,{limit:60,windowMs:60000});
        result=store.moodBreadAction(account,body);
      }
      else if(path==='/api/profile')result={profile:store.updateProfile(account,body)};
      else if(path==='/api/backpack/title'){
        throttle(`backpack-title:${account}`,{limit:30,windowMs:60000});
        result=store.setBackpackTitle(account,body);
      }
      else if(path==='/api/missions/action'){throttle(`missions:${account}`,{limit:120,windowMs:60000});result=store.missionAction(account,body);}
      else if(path==='/api/station/interactions/honor'){
        throttle(`station-honor:${account}`,{limit:90,windowMs:60000});
        result=store.stationHonorAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/station/interactions/coin'){
        throttle(`station-coin:${account}`,{limit:90,windowMs:60000});
        result=store.stationCoinAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/station/interactions'){throttle(`station-interaction:${account}`,{limit:60,windowMs:60000});result=store.stationInteractionAction(account,body);}
      else if(path==='/api/home/fair/cute/action'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','萌小家操作不接受查询参数。');
        throttle('cute-home-write:'+account,{limit:30,windowMs:60000});
        result=store.cuteHomeAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/home/fair/action'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','参赛不接受查询参数。');
        throttle('room-fair:'+account,{limit:32,windowMs:60000});
        result=store.roomFairAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/home/notes/action'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','留言不接受查询参数。');
        throttle('home-note-write:'+account,{limit:32,windowMs:60000});
        result=store.homeNoteAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/topic/action'){
        throttle(`topic:${account}`,{limit:80,windowMs:60000});
        result=store.topicAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/reader/read'){
        throttle(`reader:${account}`,{limit:100,windowMs:60000});
        result=store.readArticle(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/story/action'){
        throttle(`story:${account}`,{limit:90,windowMs:60000});
        result=store.studioAction(account,'story',body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/summer-design/action'){
        throttle('summer-design:'+account,{limit:60,windowMs:60000});
        result=store.summerDesignAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/paint/action'){
        throttle(`paint:${account}`,{limit:90,windowMs:60000});
        result=store.studioAction(account,'paint',body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/echoes/action'){
        throttle(`echo-write:${account}`,{limit:120,windowMs:60000});
        result=store.echoAction(account,body,{sessionId:session.sessionId,scene:session.profile.scene,server:session.profile.server});
      }
      else if(path==='/api/diving-inn/action'){
        throttle(`diving-inn-write:${account}`,{limit:45,windowMs:60000});
        result=store.divingInnAction(account,body,{sessionId:session.sessionId,scene:session.profile.scene,server:session.profile.server});
      }
      else if(path==='/api/raft-duel/action'){
        throttle(`raft-duel-write:${account}`,{limit:90,windowMs:60000});
        if(body?.action==='create')throttle(`raft-duel-start:${account}`,{limit:12,windowMs:60000});
        result=store.raftDuelAction(account,body,{sessionId:session.sessionId,scene:session.profile.scene,server:session.profile.server});
      }
      else if(path==='/api/rafts/action'){
        throttle(`raft-write:${account}`,{limit:100,windowMs:60000});
        if(body.action==='create')throttle(`raft-start:${account}`,{limit:12,windowMs:60000});
        result=store.raftAction(account,body,{sessionId:session.sessionId,scene:session.profile.scene,server:session.profile.server});
      }
      else if(path==='/api/island/action'){
        throttle(`island-write:${account}`,{limit:90,windowMs:60000});
        result=store.islandAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/camera/action'){
        throttle('camera-shoot:'+account,{limit:20,windowMs:60000});
        result=store.cameraAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/knights/action'){
        throttle(`knight-gear:${account}`,{limit:24,windowMs:60000});
        result=store.knightAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/driving/buy'){
        throttle(`driving-buy:${account}`,{limit:12,windowMs:60000});
        result=store.buyCar(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/driving/action'){
        throttle(`driving-write:${account}`,{limit:40,windowMs:60000});
        result=store.drivingAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/point24/action'){
        throttle(`point24-write:${account}`,{limit:60,windowMs:60000});
        result=store.point24Action(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/red-run/action'){
        throttle(`red-run-write:${account}`,{limit:45,windowMs:60000});
        result=store.redRunAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/marbles/action'){
        throttle(`marbles-write:${account}`,{limit:45,windowMs:60000});
        result=store.marbleAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/whisper/action'){
        throttle(`whisper-write:${account}`,{limit:45,windowMs:60000});
        result=store.whisperAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/puzzle/action'){
        throttle(`puzzle-write:${account}`,{limit:100,windowMs:60000});
        if(body?.action==='create')throttle(`puzzle-start:${account}`,{limit:16,windowMs:60000});
        result=store.puzzleAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/bee-king/action'){
        throttle(`bee-king-write:${account}`,{limit:45,windowMs:60000});
        result=store.beeKingAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/cherry/action'){
        throttle(`cherry-write:${account}`,{limit:45,windowMs:60000});
        result=store.cherryAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/dragon-card/action'){
        throttle('dragon-card:'+account,{limit:24,windowMs:60000});
        result=store.dragonCardAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/dragon-summon/action'){
        throttle('dragon-summon:'+account,{limit:36,windowMs:60000});
        result=store.dragonSummonAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/jurassic/action'){
        throttle('jurassic:'+account,{limit:80,windowMs:60000});
        result=store.jurassicAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/dragon-contest/action'){
        throttle('dragon-contest:'+account,{limit:36,windowMs:60000});
        result=store.dragonContestAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/leitai/action'){
        throttle(`leitai:${account}`,{limit:36,windowMs:60000});
        result=store.ringAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/red-flag/action'){
        throttle(`red-flag:${account}`,{limit:20,windowMs:60000});
        result=store.redFlagAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/medals/action'){
        throttle(`medals-write:${account}`,{limit:45,windowMs:60000});
        result=store.medalsAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/memory/action'){
        throttle(`memory-write:${account}`,{limit:45,windowMs:60000});
        result=store.memoryAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/rally/action'){
        throttle(`rally-write:${account}`,{limit:45,windowMs:60000});
        result=store.rallyAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/energy/action'){
        throttle(`energy-write:${account}`,{limit:45,windowMs:60000});
        result=store.energyAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/phantom/redeem'){
        throttle('phantom:'+account,{limit:15,windowMs:60000});
        result=store.redeemPhantom(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/gratitude/action'){
        throttle('gratitude:'+account,{limit:36,windowMs:60000});
        result=store.gratitudeAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/agua-jump/action'){
        throttle('agua-jump:'+account,{limit:36,windowMs:60000});
        result=store.aguaJumpAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/box-record/action'){
        throttle('box-record:'+account,{limit:36,windowMs:60000});
        result=store.boxRecordAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/duel-blocks/action'){
        throttle('duel-blocks:'+account,{limit:990,windowMs:60000});
        result=store.duelBlocksAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/father-gift/action'){
        throttle('father-gift:'+account,{limit:48,windowMs:60000});
        result=store.fatherGiftAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/dream-war/action'){
        throttle('dream-war:'+account,{limit:100,windowMs:60000});
        result=store.dreamWarAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/jump-rope/action'){
        throttle('jump-rope:'+account,{limit:36,windowMs:60000});
        result=store.jumpRopeAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/blessings/action'){
        throttle('blessings:'+account,{limit:36,windowMs:60000});
        result=store.blessingsAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/envoy/action'){
        throttle('envoy:'+account,{limit:20,windowMs:60000});
        result=store.envoyAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/cupid/action'){
        throttle('cupid:'+account,{limit:20,windowMs:60000});
        result=store.cupidAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/panda-eggs/action'){
        throttle('panda-eggs:'+account,{limit:30,windowMs:60000});
        result=store.pandaEggAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/winter-eggs/action'){
        throttle('winter-eggs:'+account,{limit:30,windowMs:60000});
        result=store.winterEggAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/station-tree/action'){
        throttle('station-tree:'+account,{limit:30,windowMs:60000});
        result=store.stationTreeAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/station-basket/action'){
        throttle('station-basket:'+account,{limit:20,windowMs:60000});
        result=store.stationBasketAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/magic-beans/action'){
        throttle('magic-beans:'+account,{limit:30,windowMs:60000});
        result=store.magicBeansAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/east-seeds/action'){
        throttle('east-seeds:'+account,{limit:20,windowMs:60000});
        result=store.eastSeedsAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/station-sweet/action'){
        throttle('station-sweet:'+account,{limit:20,windowMs:60000});
        result=store.stationSweetAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/station-dino/action'){
        throttle('station-dino:'+account,{limit:20,windowMs:60000});
        result=store.stationDinoAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/station-game-hat/action'){
        throttle('station-game-hat:'+account,{limit:20,windowMs:60000});
        result=store.stationGameHatAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/gift-castle/action'){
        throttle('gift-castle:'+account,{limit:20,windowMs:60000});
        result=store.giftCastleAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/station-trial/action'){
        throttle('station-trial:'+account,{limit:20,windowMs:60000});
        result=store.stationTrialAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/dream-trial/action'){
        throttle('dream-trial:'+account,{limit:20,windowMs:60000});
        result=store.dreamTrialAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/help-desk/action'){
        throttle('help-desk:'+account,{limit:60,windowMs:60000});
        result=store.schoolStoryAction(account,'help-desk',body,{sessionId:session.sessionId});
      }
      else if(path==='/api/teachers-day/action'){
        throttle('teachers-day:'+account,{limit:60,windowMs:60000});
        result=store.schoolStoryAction(account,'teachers-day',body,{sessionId:session.sessionId});
      }
      else if(path==='/api/homework/action'){
        throttle('homework:'+account,{limit:60,windowMs:60000});
        result=store.schoolStoryAction(account,'homework',body,{sessionId:session.sessionId});
      }
      else if(path==='/api/bean-story/action'){
        throttle('bean-story:'+account,{limit:40,windowMs:60000});
        result=store.beanStoryAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/sun-ritual/action'){
        throttle('sun-ritual:'+account,{limit:36,windowMs:60000});
        result=store.sunRitualAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/dream-map/action'){
        throttle('dream-map:'+account,{limit:36,windowMs:60000});
        result=store.dreamMapAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/sports/slogans/action'){
        throttle('sports-slogans:'+account,{limit:24,windowMs:60000});
        result=store.sloganAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/sports/action'){
        throttle('sports:'+account,{limit:24,windowMs:60000});
        result=store.sportsAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/gratitude-packets/action'){
        throttle('gratitude-packets:'+account,{limit:240,windowMs:60000});
        result=store.gratitudePacketAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/star-rain/action'){
        throttle('star-rain:'+account,{limit:60,windowMs:60000});
        result=store.starRainAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/voice/action'){
        throttle('tuitui-voice:'+account,{limit:24,windowMs:60000});
        result=store.yearVoiceAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/autumn/action'){
        throttle('tuitui-autumn:'+account,{limit:30,windowMs:60000});
        result=store.autumnTopicAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/creative-cup/stills/action'){
        throttle('creative-stills:'+account,{limit:60,windowMs:60000});
        result=store.creativeStillsAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/creative-cup/troupe/action'){
        throttle('creative-troupe:'+account,{limit:60,windowMs:60000});
        result=store.creativeTroupeAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/creative-cup/showcase/action'){
        throttle('creative-showcase:'+account,{limit:60,windowMs:60000});
        result=store.creativeShowcaseAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/creative-cup/honors/action'){
        throttle('creative-honors:'+account,{limit:60,windowMs:60000});
        result=store.creativeHonorsAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/creative-cup/action'){
        throttle('creative-cup:'+account,{limit:100,windowMs:60000});
        result=store.creativeCupAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/oasis/hat-quiz/answer'){
        throttle('oasis-hat-quiz:'+account,{limit:60,windowMs:60000});
        result=store.answerOasisHatQuiz(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/coffee-rally/action'){
        throttle('coffee-rally:'+account,{limit:60,windowMs:60000});
        result=store.coffeeRallyAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/coffee-quiz/answer'){
        throttle('coffee-quiz:'+account,{limit:60,windowMs:60000});
        result=store.answerCoffeeQuiz(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/weekend-party/answer'){
        throttle('weekend:'+account,{limit:60,windowMs:60000});
        result=store.weekendPartyAnswer(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/moon-race/action'){
        throttle('moon-race:'+account,{limit:30,windowMs:60000});
        result=store.moonRaceAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/weekend-desk/action'){
        throttle('weekend:'+account,{limit:60,windowMs:60000});
        result=store.weekendDeskAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/weekends/answer'){
        throttle('weekend:'+account,{limit:60,windowMs:60000});
        result=store.weekendAnswer(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/dragon-hats/action'){
        throttle('dragon-hats:'+account,{limit:50,windowMs:60000});
        result=store.dragonHatsAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/science-week/action'){
        throttle('science-week:'+account,{limit:72,windowMs:60000});
        result=store.scienceWeekAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/station-buzz/answer'){
        throttle('station-buzz:'+account,{limit:60,windowMs:60000});
        result=store.answerBuzz(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/guide-columns/action'){
        throttle('guide-columns:'+account,{limit:60,windowMs:60000});
        result=store.guideColumnAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/guide-desk/action'){
        throttle('guide-desk:'+account,{limit:60,windowMs:60000});
        result=store.guideDeskAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/doodles/action'){
        throttle('doodles:'+account,{limit:60,windowMs:60000});
        result=store.doodleGalleryAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/theme-honors/action'){
        throttle('theme-honors:'+account,{limit:60,windowMs:60000});
        result=store.themeHonorAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/theme-boards/action'){
        throttle('theme-boards:'+account,{limit:60,windowMs:60000});
        result=store.themeBoardAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/theme-pay/action'){
        throttle('theme-pay:'+account,{limit:60,windowMs:60000});
        result=store.themePayAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/theme-posts/action'){
        throttle('theme-posts:'+account,{limit:60,windowMs:60000});
        result=store.themePostAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/themes/action'){
        throttle('tuitui-themes:'+account,{limit:60,windowMs:60000});
        result=store.themeAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/artist-awards/action'){
        throttle('tuitui-artist-awards:'+account,{limit:40,windowMs:60000});
        result=store.artistAwardAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/artist-posts/action'){
        throttle('tuitui-artist-posts:'+account,{limit:60,windowMs:60000});
        result=store.artistPostAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/artists/action'){
        throttle('tuitui-artists:'+account,{limit:60,windowMs:60000});
        result=store.artistTalkAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/junior-meeting/action'){
        throttle('junior-meeting:'+account,{limit:60,windowMs:60000});
        result=store.juniorMeetingAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/junior-june/action'){
        throttle('junior-june:'+account,{limit:45,windowMs:60000});
        result=store.juniorJuneAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/junior-press/action'){
        throttle('junior-press:'+account,{limit:45,windowMs:60000});
        result=store.juniorPressAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/dragon/action'){
        throttle('tuitui-dragon:'+account,{limit:36,windowMs:60000});
        result=store.dragonTopicAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/teacher/action'){
        throttle('tuitui-teacher:'+account,{limit:24,windowMs:60000});
        result=store.teacherTopicAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/homework/action'){
        throttle('tuitui-homework:'+account,{limit:24,windowMs:60000});
        result=store.homeworkTopicAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/recruit/action'){
        throttle('tuitui-recruit:'+account,{limit:24,windowMs:60000});
        result=store.trafficRecruitAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/tales/action'){
        if(['check','read','preview'].includes(body.action))throttle('tuitui-tale-read:'+account,{limit:90,windowMs:60000});
        else throttle('tuitui:'+account,{limit:20,windowMs:60000});
        result=store.taleAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/hot/action'){
        if(['check','read','preview'].includes(body.action))throttle('tuitui-hot-read:'+account,{limit:90,windowMs:60000});
        else if(body.action==='publish')throttle('tuitui:'+account,{limit:20,windowMs:60000});
        else throttle('tuitui-hot-write:'+account,{limit:36,windowMs:60000});
        result=store.hotPostAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/dedications/action'){
        if(['open','list','check'].includes(body.action))throttle('tuitui-card-read:'+account,{limit:90,windowMs:60000});
        else throttle('tuitui:'+account,{limit:20,windowMs:60000});
        result=store.dedicationAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/spirits/action'){
        throttle('tuitui-spirits:'+account,{limit:36,windowMs:60000});
        result=store.spiritTopicAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/skills/action'){
        throttle('tuitui-skills:'+account,{limit:36,windowMs:60000});
        result=store.skillTopicAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/masks/action'){
        throttle('tuitui-masks:'+account,{limit:36,windowMs:60000});
        result=store.maskTopicAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/family/action'){
        throttle('tuitui-family:'+account,{limit:30,windowMs:60000});
        result=store.familyTopicAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/forum/august/action'){
        throttle('forum-august:'+account,{limit:45,windowMs:60000});
        result=store.augustForumAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/forum/london/action'){
        throttle('forum-london:'+account,{limit:45,windowMs:60000});
        result=store.londonForumAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/london/action'){
        throttle('tuitui-london:'+account,{limit:24,windowMs:60000});
        result=store.londonTopicAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/sports/action'){
        throttle('tuitui-sports:'+account,{limit:24,windowMs:60000});
        result=store.scoreTopicAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tuitui/templates/action'){
        throttle('tuitui-templates:'+account,{limit:48,windowMs:60000});
        result=store.templateAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/tuitui/action'){
        throttle('tuitui:'+account,{limit:20,windowMs:60000});
        result=store.tuituiAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/lemon-hats/action'){
        throttle('lemon-hats:'+account,{limit:20,windowMs:60000});
        result=store.lemonHatAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/summer-treasure/action'){
        throttle('summer-treasure:'+account,{limit:30,windowMs:60000});
        result=store.summerTreasureAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/summer-stars/action'){
        throttle('summer-stars:'+account,{limit:20,windowMs:60000});
        result=store.summerStarsAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/achievements/action'){
        throttle('achievements:'+account,{limit:20,windowMs:60000});
        result=store.achievementAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/summer-sale/buy'){
        throttle('summer-sale:'+account,{limit:24,windowMs:60000});
        result=store.buySummerSale(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/summer/action'){
        throttle('summer:'+account,{limit:48,windowMs:60000});
        result=store.summerAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/mariana/action'){
        throttle('mariana:'+account,{limit:36,windowMs:60000});
        result=store.marianaAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/reporters/action'){
        throttle('reporters:'+account,{limit:36,windowMs:60000});
        result=store.reportersAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/sprint/action'){
        throttle('sprint:'+account,{limit:36,windowMs:60000});
        result=store.sprintAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/sprint-five/action'){
        throttle('sprint-five:'+account,{limit:36,windowMs:60000});
        result=store.sprintFiveAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/sprint-prizes/action'){
        throttle('sprint-prizes:'+account,{limit:36,windowMs:60000});
        result=store.sprintPrizeAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/water-mirror/action'){
        throttle(`mirror:${account}`,{limit:36,windowMs:60000});
        result=store.waterMirrorAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/lightyear/solve'){
        throttle(`lightyear:${account}`,{limit:36,windowMs:60000});
        result=store.solveLightyear(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/auction/august/bid'||path==='/api/auction/august/claim'){
        throttle(`auction-august:${account}`,{limit:42,windowMs:60000});
        result=path.endsWith('/claim')?store.claimAuctionHat(account,body,{sessionId:session.sessionId}):
          store.bidAugustAuction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/auction/christmas/bid'||path==='/api/auction/christmas/claim'){
        throttle(`auction-christmas:${account}`,{limit:42,windowMs:60000});
        result=path.endsWith('/claim')?store.claimChristmasAuctionHat(account,body,{sessionId:session.sessionId}):
          store.bidChristmasAuction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/auction/bid'){
        throttle(`auction-bid:${account}`,{limit:42,windowMs:60000});
        result=store.bidAuction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/rally-mail/action'){
        throttle(`rally-mail-write:${account}`,{limit:45,windowMs:60000});
        result=store.rallyMailAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/dart/action'){
        throttle(`dart-write:${account}`,{limit:28,windowMs:60000});
        result=store.dartAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/home-tree/action'){
        throttle(`home-tree-write:${account}`,{limit:45,windowMs:60000});
        result=store.homeTreeAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/tiger-cat/action'){
        throttle(`tiger-cat-write:${account}`,{limit:25,windowMs:60000});
        result=store.tigerCatAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/iron-palm/action'){
        throttle('iron-palm-write:'+account,{limit:30,windowMs:60000});
        result=store.ironPalmAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/kung-fu/action'){
        throttle(`kung-fu-write:${account}`,{limit:30,windowMs:60000});
        result=store.kungFuAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/kunta-club/action'){
        throttle(`kunta-club-write:${account}`,{limit:45,windowMs:60000});
        result=store.kuntaClubAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spring-room/action'){
        throttle('spring-room:'+account,{limit:32,windowMs:60000});
        result=store.springRoomAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spring-magic/action'){
        throttle('spring-magic:'+account,{limit:40,windowMs:60000});
        result=store.springMagicAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/lantern-book/action'){
        throttle('lantern-book:'+account,{limit:40,windowMs:60000});
        result=store.lanternBookAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spring-fortune/action'){
        throttle('spring-fortune:'+account,{limit:40,windowMs:60000});
        result=store.springFortuneAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/family-feast/action'){
        throttle('family-feast:'+account,{limit:60,windowMs:60000});
        result=store.familyFeastAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/year-prep/action'){
        throttle('year-prep:'+account,{limit:120,windowMs:60000});
        result=store.prepAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/laba/action'){
        throttle('laba:'+account,{limit:65,windowMs:60000});
        result=store.labaAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/festival/action'){
        throttle(`festival-write:${account}`,{limit:90,windowMs:60000});
        result=store.festivalAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/arcade/action'){
        throttle(`arcade-write:${account}`,{limit:60,windowMs:60000});
        result=store.arcadeAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/crystal-ball/action'){
        throttle(`crystal-ball-write:${account}`,{limit:60,windowMs:60000});
        result=store.crystalBallAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/growth/action'){
        throttle(`growth-write:${account}`,{limit:60,windowMs:60000});
        result=store.growthAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/pearls/action'){
        throttle(`pearl-write:${account}`,{limit:40,windowMs:60000});
        result=store.pearlAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/transport/action'){
        throttle(`transport-write:${account}`,{limit:40,windowMs:60000});
        const {recipientProfile,...own}=store.chargeAction(account,body,{sessionId:session.sessionId});
        if(recipientProfile)notify(recipientProfile);
        result=own;
      }
      else if(path==='/api/oasis/finds/action'){
        throttle('oasis-finds:'+account,{limit:60,windowMs:60000});
        result=store.oasisFindAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/oasis/action'){throttle(`oasis:${account}`,{limit:130,windowMs:60000});result=store.oasisAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/bounty/action'){
        throttle(`bounty:${account}`,{limit:30,windowMs:60000});
        result=store.bountyAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/fortune/action'){
        throttle(`fortune:${account}`,{limit:30,windowMs:60000});
        result=store.fortuneAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/envoy-sale/action'){
        throttle(`envoy-sale:${account}`,{limit:24,windowMs:60000});
        result=store.envoySaleAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/magic-bottle/action'){
        throttle('magic-bottle:'+account,{limit:30,windowMs:60000});
        result=store.magicBottleAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/yard-stories/action'){
        throttle('yard-stories:'+account,{limit:30,windowMs:60000});
        result=store.yardStoriesAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/dream-monster/action'){
        throttle('dream-monster:'+account,{limit:30,windowMs:60000});
        result=store.dreamMonsterAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/otter-story/action'){
        throttle('otter-story:'+account,{limit:30,windowMs:60000});
        result=store.otterStoryAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/honey-story/action'){
        throttle('honey-story:'+account,{limit:30,windowMs:60000});
        result=store.honeyStoryAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/demon-seal/action'){
        throttle('demon-seal:'+account,{limit:45,windowMs:60000});
        result=store.demonSealAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/caterpillar/action'){
        throttle('caterpillar:'+account,{limit:30,windowMs:60000});
        result=store.caterpillarAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/colour-story/action'){
        throttle('colour-story:'+account,{limit:30,windowMs:60000});
        result=store.colourStoryAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/crater-rescue/action'){
        throttle(`crater-rescue:${account}`,{limit:30,windowMs:60000});
        result=store.craterRescueAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/trail-gift/action'){
        throttle(`trail-gift:${account}`,{limit:30,windowMs:60000});
        result=store.trailGiftAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/candy/action'){
        throttle(`candy:${account}`,{limit:36,windowMs:60000});
        result=store.candyAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/ghost-party/carve/action'){
        throttle('pumpkin:'+account,{limit:48,windowMs:60000});
        result=store.pumpkinAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/ghost-party/action'){
        throttle(`ghost-party:${account}`,{limit:36,windowMs:60000});
        result=store.ghostPartyAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/kitchen/action'){
        throttle(`kitchen:${account}`,{limit:300,windowMs:60000});
        result=store.kitchenAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/sundaes/action'){
        throttle(`spirit-sundaes:${account}`,{limit:12,windowMs:60000});
        result=store.spiritSundaeAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/course-gifts/action'){
        throttle('spirit-course-gift:'+account,{limit:60,windowMs:60000});
        result=store.claimCourseGift(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/growth-season/action'){
        throttle('spirit-growth-season:'+account,{limit:60,windowMs:60000});
        result=store.claimSpiritGrowthSeason(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/retreat/action'){
        throttle('spirit-retreat:'+account,{limit:60,windowMs:60000});
        result=store.spiritRetreatAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/paradise/action'){
        throttle('spirit-paradise:'+account,{limit:60,windowMs:60000});
        result=store.spiritParadiseAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/gym/action'){
        throttle(`spirit-gym:${account}`,{limit:60,windowMs:60000});
        result=store.spiritGymAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/classroom/action'){
        throttle(`spirit-class:${account}`,{limit:80,windowMs:60000});
        result=store.spiritClassroomAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/shop/action'){
        throttle(`spirit-shop:${account}`,{limit:60,windowMs:60000});
        result=store.spiritShopAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/brewing/action'){
        throttle(`spirit-brewing:${account}`,{limit:80,windowMs:60000});
        result=store.spiritBrewingAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/treasure/action'){throttle(`treasure:${account}`,{limit:110,windowMs:60000});result=store.spiritTreasureAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/antguard/action'){throttle(`antguard:${account}`,{limit:150,windowMs:60000});result=store.antguardAction(account,body,{sessionId:session.sessionId,draining:isDeploymentDraining()});}
      else if(path==='/api/alchemy/action'){throttle(`alchemy:${account}`,{limit:90,windowMs:60000});result=store.alchemyAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/bhcatch/action'){throttle(`bhcatch:${account}`,{limit:900,windowMs:60000});result=store.bhcatchAction(account,body,{draining:isDeploymentDraining()});activityNotify(onBhcatch,result.notifyAccounts);delete result.notifyAccounts;}
      else if(path==='/api/world-battles/action'){throttle(`world-battle:${account}`,{limit:180,windowMs:60000});result=store.worldBattleAction(account,body,{sessionId:session.sessionId,draining:isDeploymentDraining()});activityNotify(onWorldBattles,result.notifyAccounts);delete result.notifyAccounts;}
      else if(path==='/api/library/read'){throttle(`library-read:${account}`,{limit:120,windowMs:60000});result=store.readLibraryBook(account,body);}
      else if(path==='/api/postal/ingredients/send'){
        throttle(`postal-ingredient:${account}`,{limit:40,windowMs:60000});
        const {recipientProfile,...own}=store.sendPostalIngredient(account,body,{sessionId:session.sessionId});
        if(recipientProfile)notify(recipientProfile);
        result=own;
      }
      else if(path==='/api/postal/relay/action'){
        throttle('postal-relay:'+account,{limit:36,windowMs:60000});
        result=store.postalRelayAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/postal/send'){result=store.sendPostalLetter(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/postal/read'){throttle(`postal-read-write:${account}`,{limit:180,windowMs:60000});result=store.markPostalRead(account,body);}
      else if(path==='/api/spirits/visits/door'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','开门设置不接受额外字段');
        only(body,['enabled','revision']);throttle('spirit-door:'+account,{limit:24,windowMs:60000});
        result=store.changeSpiritDoor(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/spirits/egg'){only(body,['id','incubation']);result=store.chooseStarterEgg(account,body.id,body.incubation);}
      else if(path==='/api/spirits/action'){throttle(`spirits:${account}`,{limit:120,windowMs:60000});result=store.spiritAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/hat-skills/action'){
        throttle(`hat-skill:${account}`,{limit:90,windowMs:60000});
        result=store.hatSkillAction(account,body,{sessionId:session.sessionId});
        if(!result.replayed&&result.profile)notify(result.profile);
        json(res,200,result);return true;
      }
      else if(path==='/api/professions/action'){throttle(`professions:${account}`,{limit:120,windowMs:60000});result=store.professionAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/yard/action'){
        throttle(`yard-write:${account}`,{limit:60,windowMs:60000});
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'YARD_FIELDS','小家操作不接受查询字段');
        const {recipientProfile,...own}=store.yardAction(account,body,{sessionId:session.sessionId});
        result=own;
        if(recipientProfile)notify(recipientProfile);
      }
      else if(path==='/api/dream/action'){throttle(`dream:${account}`,{limit:120,windowMs:60000});result=store.dreamAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/garage/action'){
        if((body?.action==='sprayCar'||typeof body?.action==='string'&&body.action.startsWith('gun'))&&new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','喷枪操作不接受查询参数');
        throttle(`garage:${account}`,{limit:120,windowMs:60000});result=store.garageAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/garage/workshop/action'){throttle(`garage-workshop:${account}`,{limit:120,windowMs:60000});result=store.garageWorkshopAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/flea/action'){throttle(`flea:${account}`,{limit:120,windowMs:60000});result=store.fleaAction(account,body);socialNotify(result.notifyAccounts);delete result.notifyAccounts;}
      else if(path==='/api/garage/pk/action'){
        throttle(`garage-pk-control:${account}`,{limit:60,windowMs:60000});result=store.garagePkAction(account,body);
        garagePkNotify(result.notifyAccounts);
        delete result.notifyAccounts;
      }
      else if(path==='/api/theater/action'){throttle(`theater:${account}`,{limit:120,windowMs:60000});result=store.theaterAction(account,body);}
      else if(path==='/api/theater/invitations'){
        if([...new URL(req.url,'http://local').searchParams.keys()].length)throw new ApiError(400,'UNKNOWN_FIELD','邀请请求包含不允许的字段');
        throttle(`theater-invite-write:${account}`,{limit:30,windowMs:60000});result=store.theaterInvitationAction(account,body);
      }
      else if(path==='/api/yinwei/duels/action'){
        if(body.action!=='input')throttle(`duel-control:${account}`,{limit:60,windowMs:60000});
        result=store.yinweiDuelAction(account,body);
        const recipients=result.notifyAccounts;
        if(body.action!=='input'&&recipients&&onYinweiDuels)Promise.resolve().then(()=>onYinweiDuels(recipients)).catch(error=>console.error('Duel notification failed:',error.message));
        delete result.notifyAccounts;
      }
      else if(path==='/api/knowledge/answer'){only(body,['questionId','optionId','requestId']);throttle(`knowledge-answer:${account}`,{limit:60,windowMs:60000});result=store.answerKnowledge(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/citizen/birth/claim'){only(body,[]);throttle(`birth-claim:${account}`,{limit:60,windowMs:60000});result=store.claimBirth(account);}
      else if(path==='/api/citizen/birth/gift'){only(body,[]);throttle(`birth-gift:${account}`,{limit:30,windowMs:60000});result=store.claimBirthGift(account,{sessionId:session.sessionId});}
      else if(path==='/api/craft/buy'){
        only(body,['recipeId','requestId','currency','price']);
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','请勿附带购买参数');
        throttle(`craft:${account}`,{limit:60,windowMs:60000});
        result=store.buyCraftCap(account,body);
      }
      else if(path==='/api/craft/make'){only(body,['recipeId','requestId']);throttle(`craft:${account}`,{limit:60,windowMs:60000});result=store.craftItem(account,body);}
      else if(path==='/api/mining/action'){throttle(`mining:${account}`,{limit:120,windowMs:60000});result=store.miningAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/mining/recycle'){throttle(`mining-recycle:${account}`,{limit:60,windowMs:60000});result=store.recycleMinerals(account,body);}
      else if(path==='/api/galaxy/pick'){only(body,['partId','requestId']);throttle(`galaxy-pick:${account}`,{limit:60,windowMs:60000});result=store.pickGalaxyPart(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/online-gifts/august'){
        throttle('august-login:'+account,{limit:30,windowMs:60000});
        result=store.augustLoginAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/online-gifts/claim'){only(body,['tierId','requestId','day']);throttle(`online-gift-claim:${account}`,{limit:60,windowMs:60000});result=store.claimOnlineGift(account,body);}
      else if(giftScene){only(body,['requestId','day','tier','server']);throttle(`scene-gift-claim:${account}`,{limit:60,windowMs:60000});result=store.claimSceneGift(account,giftScene,body,{sessionId:session.sessionId});}
      else if(path==='/api/timed-events/claim'){only(body,['eventId','requestId']);throttle(`timed-event-claim:${account}`,{limit:60,windowMs:60000});result=store.claimTimedEvent(account,body);}
      else if(path==='/api/oaths/action'){throttle(`oath-action:${account}`,{limit:90,windowMs:60000});result=store.oathAction(account,body);}
      else if(path==='/api/parties/action'){
        store.assertIpAllowed?.(ip);
        throttle(`party-action:${account}`,{limit:36,windowMs:60000});
        result=store.partyAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/teams/growth/action'){throttle(`team-growth:${account}`,{limit:90,windowMs:60000});result=store.teamGrowthAction(account,body);}
      else if(path==='/api/teams/combat/action'){throttle(`team-combat:${account}`,{limit:180,windowMs:60000});result=store.teamCombatAction(account,body,{sessionId:session.sessionId,draining:isDeploymentDraining()});}
      else if(path==='/api/teams/chat/send'){throttle(`team-chat-send:${account}`,{limit:60,windowMs:60000});result=store.sendTeamChat(account,body);}
      else if(path==='/api/teams/chat/read'){throttle(`team-chat-mark:${account}`,{limit:120,windowMs:60000});result=store.markTeamChatRead(account,body);}
      else if(path==='/api/teams/action'){throttle(`teams:${account}`,{limit:60,windowMs:60000});result=store.teamAction(account,body);}
      else if(path==='/api/appearance/color'){only(body,['mode','color']);result=store.changeSkin(account,body);}
      else if(path==='/api/spirits/starter'){only(body,['id']);result=store.chooseStarterSpirit(account,body.id);}
      else if(path==='/api/station'){only(body,['server']);result={profile:store.savePosition(account,{server:body.server})};}
      else if(path==='/api/handbook/practice'){
        only(body,['lesson','action','ticket','target']);throttle('handbook-practice:'+account,{limit:30,windowMs:60000});
        result=store.handbookPractice(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/handbook/map'){
        only(body,['action','ticket','target']);
        throttle('handbook-map:'+account,{limit:30,windowMs:60000});
        result=store.handbookMap(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/quay/rent'){
        only(body,['item','days','requestId']);
        throttle('quay-rent:'+account,{limit:20,windowMs:60000});
        result=store.rentQuayGear(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/claims'){only(body,['claim']);result=store.claimGift(account,body.claim,{sessionId:session.sessionId});}
      else if(path==='/api/claims/avatar'){
        throttle('avatar:'+account,{limit:20,windowMs:60000});
        result=store.sleepAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/shop/purchase'&&magicItem(body.itemId)){
        only(body,['itemId','quantity','requestId','currency','price']);
        throttle('magic-buy:'+account,{limit:40,windowMs:60000});
        result=store.buyMagic(account,body);
      }
      else if(path==='/api/shop/purchase'){if(body.currency==='crystals'){only(body,['itemId','requestId','currency','price']);result=store.purchase(account,body.itemId,body);}else{only(body,['itemId']);result=store.purchase(account,body.itemId);}}
      else if(path==='/api/bank/interest/action'){
        throttle(`bank-interest:${account}`,{limit:120,windowMs:60000});
        result=store.bankInterestAction(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/bank'){only(body,['action','amount']);result={profile:store.bank(account,body.action,body.amount)};}
      else if(path==='/api/rewards/start'){only(body,['gameId','kitchen']);throttle(`reward-start:${account}`,{limit:60,windowMs:60000});result=store.startReward(account,body.gameId,{sessionId:session.sessionId,kitchen:body.kitchen});}
      else if(path==='/api/rewards/bun-receipt'){
        only(body,['ticket']);
        throttle(`reward-read:${account}`,{limit:60,windowMs:60000});
        result=store.readBunReward(account,body.ticket);
      }
      else if(path==='/api/rewards/claim'){only(body,['ticket','score','zumaRun','bunMoves']);throttle(`reward-claim:${account}`,{limit:60,windowMs:60000});result=store.claimReward(account,body.ticket,body.score,{sessionId:session.sessionId,zumaRun:body.zumaRun,bunMoves:body.bunMoves});}
      else if(path==='/api/garage/neighbors'){result=store.garageNeighborAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/wish-box/action'){result=store.wishBoxAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/farm/neighbors'){result=store.farmNeighborAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/farm/action'){throttle(`farm:${account}`,{limit:120,windowMs:60000});result=store.farmAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/yinwei/missions/action'){throttle(`yinwei-mission:${account}`,{limit:120,windowMs:60000});result=store.yinweiMissionAction(account,body);}
      else if(path==='/api/box-crystals/exchange'){only(body,['requestId','quantity','coinsPerCrystal']);result=store.exchangeBoxCrystals(account,body);}
      else if(path==='/api/kunta/action'){result=store.kuntaAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/spirits/learning/action'){throttle(`spirit-learning:${account}`,{limit:180,windowMs:60000});result=store.spiritLearningAction(account,body);}
      else if(path==='/api/farm/flip/reveal'){only(body,['cardIndex','requestId','chanceId','trialAfterId']);throttle(`farm-flip-reveal:${account}`,{limit:60,windowMs:60000});result=store.revealFarmFlip(account,body);}
      else if(path==='/api/farm/flip/chance'){
        only(body,['requestId','afterId','currency','price']);
        throttle(`farm-flip-chance:${account}`,{limit:20,windowMs:60000});
        result=store.buyFarmFlipChance(account,body);
      }
      else if(path==='/api/farm/deliveries'){only(body,['orderId','batches','requestId']);throttle(`farm-delivery:${account}`,{limit:60,windowMs:60000});result=store.farmDeliveryAction(account,body,{sessionId:session.sessionId});}
      else if(path==='/api/home/welcome/acknowledge'){only(body,[]);result=store.acknowledgeHomeWelcome(account,session.sessionId);}
      else if(path==='/api/home/action'){throttle(`home:${account}`,{limit:120,windowMs:60000});result=store.homeAction(account,body,{sessionId:session.sessionId});
        if(onHomeChanged&&!result.replayed&&((body.action==='sellFurniture'&&body.placementId)||['labelRoom','lockRooms','place','store','move','applyTour','applyModel','equipTheme','unequipTheme','renewTheme'].includes(body.action)))
          Promise.resolve().then(()=>onHomeChanged(account)).catch(error=>console.error('Home update failed:',error.message));
      }
      else if(path==='/api/home/gift'){
        throttle(`home-gift:${account}`,{limit:30,windowMs:60000});
        if(body.action==='returnGift'&&new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','回赠不接受查询参数。');
        result=store.giftHome(account,body,{sessionId:session.sessionId});
      }
      else if(path==='/api/home/inbox/read'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','确认来礼不接受查询参数。');
        only(body,['id']);result=store.readHomeGift(account,body.id);
      }
      else if(path==='/api/feedback/action'){
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','不能使用额外的查询字段');
        store.assertIpAllowed?.(ip);
        throttle('feedback:'+account,{limit:48,windowMs:60000});
        result=store.feedbackAction(account,body,{sessionId:session.sessionId,ip});
      }
      else if(path==='/api/players/report'){
        only(body,['target','requestId','description','messageId']);
        if(new URL(req.url,'http://local').search)throw new ApiError(400,'UNKNOWN_FIELD','不能使用额外的查询字段');
        store.assertIpAllowed?.(ip);
        throttle('player-report:'+account,{limit:12,windowMs:60000});
        result=store.reportPlayer(account,body,id=>getReportEvidence?.(account,session.sessionId,id));
      }
      else if(path==='/api/friends/request'){only(body,['target']);throttle(`friend-request:${account}`,{limit:30,windowMs:60000});result=store.requestFriend(account,body.target);}
      else if(path==='/api/friends/respond'){only(body,['requestId','decision']);result=store.respondFriend(account,body.requestId,body.decision);}
      else if(path==='/api/friends/cancel'){only(body,['requestId']);result=store.cancelFriend(account,body.requestId);}
      else if(path==='/api/friends/remove'){only(body,['target']);result=store.removeFriend(account,body.target);}
      else if(path==='/api/friends/block'){only(body,['target']);result=store.blockFriend(account,body.target);}
      else if(path==='/api/friends/unblock'){only(body,['target']);result=store.unblockFriend(account,body.target);}
      else if(path==='/api/private-chats/send'){only(body,['recipient','text','requestId']);throttle(`private-chat-send:${account}`,{limit:60,windowMs:60000});result=store.sendPrivateMessage(account,body);}
      else if(path==='/api/private-chats/read'){only(body,['peer','throughId']);throttle(`private-chat-read-write:${account}`,{limit:120,windowMs:60000});result=store.markPrivateRead(account,body);}
      else if(saveMatch){only(body,['data']);result=store.setSave(account,saveMatch[1],body.data);}
      return result;
      };
      result=hasPublicText(path,body)&&store.submitModeratedText?store.submitModeratedText({account,ip,write,describe:value=>describePublicText(path,account,body,value)}):write();
      if(path==='/api/home/gift'){
        if(result.recipientProfile)notify(result.recipientProfile);
        delete result.recipientProfile;
      }
      if(path==='/api/home/notes/action'){
        activityNotify(onHomeNotes,result.notifyAccounts);delete result.notifyAccounts;
      }
      if(teamActivityPath&&result.notifyAccounts){activityNotify(onTeamChat,result.notifyAccounts);delete result.notifyAccounts;}
      if(path==='/api/theater/invitations'){
        if(onTheaterInvitations&&result.notifyAccounts?.length)try{await onTheaterInvitations(result.notifyAccounts,{acceptedProfile:body.action==='accept'&&!result.replayed&&result.invitation?.status==='accepted'?result.profile:null});}catch(error){console.error('Theater invitation notification failed:',error.message);}
        delete result.notifyAccounts;
      }
      if((path==='/api/rally-mail/action'||path==='/api/leitai/action')&&result.delivery){
        const {letter,serverTime}=result.delivery;delete result.delivery;
        if(onPostal)try{await onPostal({accounts:[account,letter.recipient.account],type:'postal-letter',actor:account,letter,serverTime});}
        catch(error){console.error('Invitation letter notification failed:',error.message);}
      }
      if(path.startsWith('/api/postal/')&&result.notifyAccounts){
        if(onPostal&&result.notifyAccounts.length)try{await onPostal({accounts:result.notifyAccounts,type:path.endsWith('/send')?'postal-letter':'postal-read',actor:account,letter:result.letter,serverTime:result.serverTime});}catch(error){console.error('Postal notification failed:',error.message);}
        delete result.notifyAccounts;
      }
      if(path.startsWith('/api/private-chats/')&&result.notifyAccounts){
        if(onPrivateChat&&result.notifyAccounts.length)try{await onPrivateChat({accounts:result.notifyAccounts,type:path.endsWith('/send')?'private-chat-message':'private-chat-read',actor:account,...(result.message?{message:result.message}:{}),...(result.peer?{peer:result.peer}:{}),...(result.readThroughId!==undefined?{readThroughId:result.readThroughId,readAt:result.readAt}:{}),serverTime:result.serverTime});}catch(error){console.error('Private chat notification failed:',error.message);}
        delete result.notifyAccounts;
      }
      if(path==='/api/kunta/action'||path==='/api/yinwei/missions/action'){
        const members=result.notifyOathMembers||result.kuntaUpdated?.notifyOathMembers;
        delete result.notifyOathMembers;
        if(members?.length&&onOath)try{await onOath(members);}catch(error){console.error('Oath notification failed:',error.message);}
      }
      if(path==='/api/oaths/action'){
        if(onOath&&result.notifyAccounts?.length)try{await onOath(result.notifyAccounts);}catch(error){console.error('Oath notification failed:',error.message);}
        delete result.notifyAccounts;delete result.notifyProfiles;
      }
      const kuntaRevision=path==='/api/kunta/action'&&!result.replayed?(result.kunta?.revision??result.kuntaUpdated?.revision):result.kuntaUpdated?.revision;
      const kuntaOwner=path==='/api/kunta/action'&&result.urge?.action==='urgeTraining'?result.urge.target:account;
      if(Number.isSafeInteger(kuntaRevision)&&onKunta)Promise.resolve().then(()=>onKunta(kuntaOwner,kuntaRevision)).catch(error=>console.error('Kunta notification failed:',error.message));
      if(path==='/api/kunta/action'&&!result.replayed&&result.coach?.action==='coachPupil'&&onKunta){
        const revision=result.kuntaUpdated?.pupilRevision;
        if(Number.isSafeInteger(revision))Promise.resolve().then(()=>onKunta(result.coach.target,revision)).catch(error=>console.error('Kunta notification failed:',error.message));
      }
      if(path==='/api/kunta/action'&&!result.replayed&&result.sparring?.titleWon){
        // Refresh the title in the pupil's dojo and the outgoing master's
        // row of pupils. No opponent/visitor information goes on the socket.
        activityNotify(onDojo,[result.sparring.target,result.sparring.enemy.account]);
      }else if(path==='/api/kunta/action'&&!result.replayed&&(result.dismissal||result.sparring?.school?.graduated)){
        const {pupil,master}=result.dismissal||result.sparring.school;
        activityNotify(onDojo,[pupil,master]);
      }
      delete result.kuntaUpdated;
      if(result.notifyAccounts){
        socialNotify(result.notifyAccounts,result.acceptedFriend);
        delete result.notifyAccounts;delete result.acceptedFriend;
      }
      if(onSpiritRoomChanged&&path==='/api/spirits/action'&&body.action==='startFight'&&result.fight?.friendship?.attempt){
        try{onSpiritRoomChanged(result.fight.friendship.owner);}catch(error){console.error('Spirit room update failed:',error.message);}
      }
      if(onSpiritRoomChanged&&(path==='/api/spirits/visits/door'||
        path==='/api/spirits/treasure/action'&&result.wetlandUpdated==='collect'||
        path==='/api/spirits/action'&&(['hatch','instantHatch','carry','store','release','restore','finishTraining','shareTraining','evolve','changeLook'].includes(body.action)||
          body.action==='fightTurn'&&result.spirits?.fight?.status==='won'))){
        try{onSpiritRoomChanged(account);}catch(error){console.error('Spirit room update failed:',error.message);}
      }
      if(result.revokedRoom){onTeamRoomRevoked?.(result.revokedRoom);delete result.revokedRoom;}
      // Station loot changes only private inventory and task progress. Its HTTP
      // receipt carries the canonical profile; a generic WS profile sent first
      // would cancel an interaction whose API snapshot still names the old room.
      // A non-final hit advances only the short-lived minigame. Do not fan
      // out a full profile to the room for each tap or duplicate receipt.
      const oasisChanged=path==='/api/oasis/finds/action'?body.action==='pickup'&&!result.replayed:
        path!=='/api/oasis/action'||(!result.replayed&&(result.sale||body.action==='windAnswer'&&result.wind?.round?.result?.stone==='received'||body.action==='hit'&&result.round?.result?.awards));
      const point24Changed=path!=='/api/point24/action'||(!result.replayed&&result.receipt.action==='answer');
      const changedHat=(path==='/api/sports/slogans/action'||path==='/api/forum/london/action')?body.action==='claim'&&!result.replayed:path==='/api/claims/avatar'?!result.cancelled&&!result.replayed:path!=='/api/claims'||!result.sleep;
      const pictureChanged=path!=='/api/crystal-ball/action'||body.action!=='restorePicture'||result.receipt.changed;
      const editCall=path==='/api/crystal-ball/action'&&body.action==='setSpiritCall';
      if(result.profile&&!editCall&&pictureChanged&&changedHat&&!(path==='/api/postal/relay/action'&&result.replayed)&&(path!=='/api/bank/interest/action'||body.action==='claim'&&!result.replayed)&&!(path==='/api/professions/action'&&(body.action==='debut'||body.action==='boost'||body.action==='chefPractice'||body.action==='checkChefHat'||body.action==='craftChefHat'&&result.replayed))&&!(path==='/api/home/gift'&&body.action==='returnGift'&&result.replayed)&&path!=='/api/station-sweet/action'&&path!=='/api/east-seeds/action'&&(path!=='/api/tuitui/spirits/action'||!result.replayed&&body.action==='claim')&&(path!=='/api/tuitui/skills/action'||!result.replayed&&body.action==='claim')&&path!=='/api/magic-beans/action'&&(path!=='/api/online-gifts/august'||!result.replayed&&body.action==='claim')&&!(path==='/api/farm/action'&&body.action==='harvest'&&result.replayed)&&path!=='/api/bounty/action'&&path!=='/api/fortune/action'&&path!=='/api/trail-gift/action'&&path!=='/api/crater-rescue/action'&&path!=='/api/yard-stories/action'&&path!=='/api/dream-monster/action'&&path!=='/api/otter-story/action'&&path!=='/api/honey-story/action'&&path!=='/api/demon-seal/action'&&path!=='/api/caterpillar/action'&&path!=='/api/colour-story/action'&&path!=='/api/envoy-sale/action'&&path!=='/api/ghost-party/carve/action'&&(path!=='/api/ghost-party/action'||body.action==='hat'||body.action==='candy')&&path!=='/api/sprint/action'&&!(path==='/api/sprint-prizes/action'&&result.replayed)&&(!['/api/envoy/action','/api/station-tree/action','/api/station-basket/action','/api/station-game-hat/action','/api/station-dino/action','/api/gift-castle/action','/api/junior-press/action','/api/tuitui/teacher/action','/api/tuitui/homework/action','/api/tuitui/recruit/action','/api/tuitui/masks/action','/api/tuitui/family/action','/api/tuitui/autumn/action','/api/home/fair/cute/action','/api/station-trial/action','/api/dream-trial/action','/api/dream-map/action','/api/sports/action','/api/summer/action','/api/reporters/action','/api/mariana/action','/api/blessings/action'].includes(path)||!result.replayed&&result.receipt.changed)&&(path!=='/api/leitai/action'||!result.replayed&&result.receipt.changed)&&point24Changed&&!(path==='/api/phantom/redeem'&&result.replayed)&&(path!=='/api/knights/action'||result.changed)&&path!=='/api/echoes/action'&&!((path==='/api/island/action'||path==='/api/arcade/action'||path==='/api/driving/action'||path==='/api/driving/buy'||path==='/api/red-run/action'||path==='/api/marbles/action'||path==='/api/whisper/action'||path==='/api/bee-king/action'||path==='/api/cherry/action'||path==='/api/red-flag/action'||path==='/api/medals/action'||path==='/api/memory/action'||path==='/api/rally/action'||path==='/api/energy/action'||path==='/api/rally-mail/action'||path==='/api/dart/action'||path==='/api/home-tree/action'||path==='/api/tiger-cat/action'||path==='/api/kung-fu/action'||path==='/api/iron-palm/action'||path==='/api/kunta-club/action'||path==='/api/festival/action')&&(result.replayed||!result.receipt.changed))&&!(path==='/api/transport/action'&&(result.replayed||body.action==='help'))&&!(result.replayed&&(result.pearl||path==='/api/dragon-hats/action'||path==='/api/science-week/action'||path==='/api/box-record/action'||path==='/api/jump-rope/action'||path==='/api/camera/action'||path==='/api/rafts/action'||path==='/api/growth/action'||path==='/api/crystal-ball/action'||path==='/api/pearls/action'||path==='/api/kitchen/action'||path==='/api/ghost-party/action'||path==='/api/candy/action'||result.lessonReceipt||result.sagaReceipt))&&path!=='/api/station/interactions'&&path!=='/api/station/interactions/coin'&&path!=='/api/station/interactions/honor'&&!(path==='/api/garage/action'&&(body.action==='rallyBoost'||body.action==='sprayCar'&&result.replayed))&&oasisChanged&&!(result.replayed&&result.sale)&&!(path==='/api/farm/action'&&result.checkOnly===true))notify(result.profile);json(res,200,result);return true;
    } catch(error) {
      if(res.headersSent){res.end();return true;}
      if(error instanceof ApiError)json(res,error.status,{code:error.code,message:error.message},error.retryAfter?{'Retry-After':String(error.retryAfter)}:{});
      else{console.error('API request failed:',error?.stack||error);json(res,500,{code:'INTERNAL_ERROR',message:'服务器暂时无法完成请求，请稍后再试'});}
      return true;
    }
  };
}
