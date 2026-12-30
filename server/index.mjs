import http from 'node:http';
import {readFile,stat,realpath} from 'node:fs/promises';
import {createReadStream,existsSync} from 'node:fs';
import {resolve,dirname,extname,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createStore} from './store.mjs';
import {createApi} from './api.mjs';
import {attachRealtime} from './realtime.mjs';
import {createDeploymentDrain} from './deployment.mjs';
import {createModerationWorker,createOpenAICompatibleModerationProvider} from './moderation-worker.mjs';
import {clientIp} from './client-ip.mjs';
import {ApiError} from './auth.mjs';
import {createGameAiService} from './game-ai.mjs';
import {createDrawGuessRooms} from './drawguess-rooms.mjs';
import {createGeetestVerifier} from './geetest.mjs';

const project=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.svg':'image/svg+xml','.ico':'image/x-icon','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav','.mp4':'video/mp4','.wasm':'application/wasm','.swf':'application/x-shockwave-flash','.woff':'font/woff','.woff2':'font/woff2'};
const protectedPages=new Set(['legacy/index.html','legacy/game.html','legacy/server.html']);
function privateStaticPath(path){return path.split(/[\\/]/).some(part=>part.startsWith('.'))||/\.(?:sqlite(?:3)?(?:-(?:wal|shm))?|db(?:-(?:wal|shm))?|env|pem|key)$/i.test(path);}
function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));}
function contained(root,path){const rel=relative(root,path);return rel===''||(!rel.startsWith('..'+sep)&&rel!=='..'&&!isAbsolute(rel));}

export async function createGameServer(options={}){
  const publicDir=await realpath(options.publicDir||resolve(project,'public'));
  const publicOrigin=options.publicOrigin??process.env.PUBLIC_ORIGIN??undefined;
  const secureCookies=options.secureCookies??(process.env.COOKIE_SECURE==='true'||publicOrigin?.startsWith('https:')||false);
  const sceneSource=await readFile(resolve(publicDir,'legacy/local-scenes.js'),'utf8');
  const sceneLine=sceneSource.split('\n').find(line=>/\b(?:const|var|let)\s+scenes\s*=/i.test(line));
  if(!sceneLine)throw Error('Scene registry missing');
  const scenes=JSON.parse(sceneLine.slice(sceneLine.indexOf('=')+1).trim().replace(/;$/,''));
  const sceneNames=Object.fromEntries(Object.entries(scenes).map(([id,scene])=>[id,scene.name||id]));
  let realtime;
  const dataFile=options.dataFile||process.env.DATA_FILE||resolve(project,'data/world.sqlite');
  const isDeploymentDraining=createDeploymentDrain(dataFile);
  const store=createStore({filename:dataFile,now:options.now,drawCastle:options.drawCastle,drawGarageGun:options.drawGarageGun,isDeploymentDraining,stationAudience:server=>realtime?.stationAudience(server)||[],getPresence:account=>realtime?.getPresence(account)||{online:false,authenticated:false},getLiveActor:(account,options)=>realtime?.getLiveActor(account,options)||null,onGaragePkCommitted:accounts=>realtime?.notifyGaragePk(accounts)});
  const drawGuessRooms=createDrawGuessRooms({store,now:options.now,isDeploymentDraining});
  const proxy={trustProxy:process.env.TRUST_PROXY==='true',trustedProxyCidrs:(process.env.TRUSTED_PROXY_CIDRS||'').split(',').map(value=>value.trim()).filter(Boolean),...(options.apiOptions?.trustProxy!==undefined?{trustProxy:options.apiOptions.trustProxy}:{}),...(options.apiOptions?.trustedProxyCidrs!==undefined?{trustedProxyCidrs:options.apiOptions.trustedProxyCidrs}:{})};
  const customOnProfile=options.apiOptions?.onProfile;
  const customOnSocial=options.apiOptions?.onSocial;
  const gameAiOptions=options.gameAi||{};
  const gameAi=createGameAiService({apiKey:process.env.GAME_AI_API_KEY||process.env.MODERATION_API_KEY,baseUrl:process.env.GAME_AI_API_URL||process.env.MODERATION_API_URL||'https://ai.kuocai.net/v1',model:process.env.GAME_AI_MODEL||'deepseek-v4-pro',...gameAiOptions,enabled:options.gameAi!==false&&process.env.GAME_AI_ENABLED!=='false'});
  const captchaVerifier=options.captchaVerifier??createGeetestVerifier({captchaId:process.env.GEETEST_CAPTCHA_ID,captchaKey:process.env.GEETEST_CAPTCHA_KEY,now:options.now??Date.now});
  const api=createApi({store,publicOrigin,secureCookies,now:options.now??Date.now,...proxy,...(options.apiOptions||{}),captchaVerifier,gameAi,drawGuessRooms,isDeploymentDraining,sceneNames,
    getReportEvidence:(account,sessionId,id)=>realtime.getReportEvidence(account,sessionId,id),
    getOnlinePlayers(){return realtime.getOnlinePlayers();},onProfile(profile){
    realtime.updateProfile(profile);
    return customOnProfile?.(profile);
  },onHomeNotes(accounts){
    realtime.notifyHomeNotes(accounts);return options.apiOptions?.onHomeNotes?.(accounts);
  },onSpiritRoomChanged(account){
    realtime.notifySpiritRoomChanged(account);
  },onHomeChanged(account){
    realtime.notifyHomeChanged(account);return options.apiOptions?.onHomeChanged?.(account);
  },async onPostal(event){
    await realtime.notifyPostal(event);return options.apiOptions?.onPostal?.(event);
  },async onSocial(accounts,accepted){await realtime.notifySocial(accounts,accepted);return customOnSocial?.(accounts);},onPrivateChat(event){return realtime.notifyPrivateChat(event);},async onOath(accounts){await realtime.notifyOaths(accounts);return options.apiOptions?.onOath?.(accounts);},onYinweiDuels(accounts){return realtime.notifyYinweiDuels(accounts);},onKunta(account,revision){return realtime.notifyKunta(account,revision);},onDojo(accounts){return realtime.notifyDojo(accounts);},onTheaterInvitations(accounts,transition){return realtime.notifyTheaterInvitations(accounts,transition);},onWorldBattles(accounts){const result=realtime.notifyWorldBattles(accounts);return Promise.resolve(result).then(()=>options.apiOptions?.onWorldBattles?.(accounts));},onBhcatch(accounts){const result=realtime.notifyBhcatch(accounts);return Promise.resolve(result).then(()=>options.apiOptions?.onBhcatch?.(accounts));},onTeamChat(accounts){const result=realtime.notifyTeamChat(accounts);return Promise.resolve(result).then(()=>options.apiOptions?.onTeamChat?.(accounts));},onTeamRoomRevoked(room){realtime.revokeTeamRoom(room);return options.apiOptions?.onTeamRoomRevoked?.(room);},getPresence(account){return realtime.getPresence(account);}});
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','SAMEORIGIN');
    try{
      const pathname=new URL(req.url,'http://local').pathname;
      if(pathname==='/api/health'&&req.method==='GET'){res.setHeader('X-Box-World-Deployment-Drain','1');json(res,200,{ok:true,drawguess:{protocol:1,busy:drawGuessRooms.busyCount()}});return;}
      if(pathname==='/api/stations'&&req.method==='GET'){json(res,200,realtime.getCounts());return;}
      if(await api(req,res))return;
      if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return;}
      if(pathname==='/'){res.writeHead(302,{Location:'/legacy/login.html','Cache-Control':'no-store'});res.end();return;}
      const decoded=decodeURIComponent(pathname);if(decoded.includes('\0')||decoded.includes('\\')){res.writeHead(400);res.end();return;}
      if(privateStaticPath(decoded)){res.writeHead(404);res.end();return;}
      let target=resolve(publicDir,'.'+decoded);if(!contained(publicDir,target)){res.writeHead(403);res.end();return;}
      let info=await stat(target);if(info.isDirectory()){target=resolve(target,'index.html');info=await stat(target);}
      const actual=await realpath(target);if(!contained(publicDir,actual)||!info.isFile()){res.writeHead(404);res.end();return;}
      const publicPath=relative(publicDir,actual).replaceAll('\\','/').toLowerCase();
      if(privateStaticPath(publicPath)){res.writeHead(404);res.end();return;}
      const protectedPage=protectedPages.has(publicPath);
      if(protectedPage)store.assertIpAllowed(clientIp(req,proxy));
      if(protectedPage&&!store.resolveSession(req.headers.cookie)){res.writeHead(302,{Location:'/legacy/login.html','Cache-Control':'no-store'});res.end();return;}
      const headers={'Content-Type':mime[extname(actual).toLowerCase()]||'application/octet-stream','Cache-Control':protectedPage?'private, no-store':'no-cache','Accept-Ranges':'bytes'};
      if(!protectedPage){
        const etag=`W/"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`;headers.ETag=etag;
        if((req.headers['if-none-match']||'').split(',').some(value=>value.trim()===etag||value.trim()==='*')){res.writeHead(304,headers);res.end();return;}
      }
      let start=0,end=info.size-1,status=200;
      if(req.headers.range){const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);if(!match||(!match[1]&&!match[2])){res.writeHead(416,{'Content-Range':`bytes */${info.size}`});res.end();return;}
        if(!match[1])start=Math.max(0,info.size-Number(match[2]));else start=Number(match[1]);
        if(match[1]&&match[2])end=Math.min(end,Number(match[2]));
        if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=info.size){res.writeHead(416,{'Content-Range':`bytes */${info.size}`});res.end();return;}
        status=206;headers['Content-Range']=`bytes ${start}-${end}/${info.size}`;
      }
      headers['Content-Length']=Math.max(0,end-start+1);res.writeHead(status,headers);
      if(req.method==='HEAD'||!info.size){res.end();return;}
      const stream=createReadStream(actual,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
    }catch(error){if(res.headersSent){res.destroy();return;}if(error instanceof ApiError){json(res,error.status,{code:error.code,message:error.message});return;}const status=['ENOENT','ENOTDIR'].includes(error.code)?404:error instanceof URIError?400:500;res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'});res.end(status===404?'页面不存在':'请求失败');if(status===500)console.error(error);}
  });
  server.requestTimeout=20000;server.headersTimeout=10000;
  realtime=attachRealtime({server,store,now:options.now,sceneIds:Object.keys(scenes),sceneStops:scenes,origin:publicOrigin,...proxy});
  const moderationOptions=options.moderation||{};
  const enabled=options.moderation!==false&&(!!moderationOptions.provider||process.env.MODERATION_ENABLED==='true'||!!process.env.MODERATION_API_KEY);
  const moderation=enabled?createModerationWorker({store,timeoutMs:45000,concurrency:4,...moderationOptions,pollIntervalMs:moderationOptions.pollIntervalMs??moderationOptions.pollMs??1000,provider:moderationOptions.provider||createOpenAICompatibleModerationProvider({baseUrl:process.env.MODERATION_API_URL||'https://ai.kuocai.net/v1',apiKey:process.env.MODERATION_API_KEY,model:process.env.MODERATION_MODEL||'Doubao-Seed-2.1-pro'}),onDecision(result,job){drawGuessRooms.retractModeration(result,job);realtime.notifyModeration(result,job);moderationOptions.onDecision?.(result,job);}}):null;
  moderation?.start();
  // Advance server physics and expiry even when neither client is polling.
  const duelTick=setInterval(()=>{try{store.sweepYinweiDuels();}catch(error){console.error('Duel simulation failed:',error.message);}},100);
  duelTick.unref();
  const garagePkTick=setInterval(()=>{try{store.sweepGaragePk();}catch(error){console.error('Garage PK simulation failed:',error.message);}},100);
  garagePkTick.unref();
  const worldBattleTick=setInterval(()=>{try{const result=store.sweepWorldBattles?.({worldBattleAudience:realtime.worldBattleAudience});if(result?.notifyAccounts?.length)void realtime.notifyWorldBattles(result.notifyAccounts).catch(error=>console.error('World battle notification failed:',error.message));}catch(error){console.error('World battle simulation failed:',error.message);}},500);
  worldBattleTick.unref();
  const teamCombatTick=setInterval(()=>{try{const result=store.sweepTeamCombat?.();if(result?.notifyAccounts?.length)void realtime.notifyTeamChat(result.notifyAccounts).catch(error=>console.error('Team combat notification failed:',error.message));}catch(error){console.error('Team combat simulation failed:',error.message);}},1000);
  teamCombatTick.unref();
  const teamOnlineTick=setInterval(()=>{try{const result=store.sweepTeamOnlineContribution?.();if(result?.notifyAccounts?.length)void realtime.notifyTeamChat(result.notifyAccounts).catch(error=>console.error('Team contribution notification failed:',error.message));}catch(error){console.error('Team contribution failed:',error.message);}},5000);
  teamOnlineTick.unref();
  let closing;
  return {server,store,realtime,moderation,gameAi,drawGuessRooms,listen(port=Number(process.env.PORT||3000),host=process.env.HOST||'127.0.0.1'){return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>{server.off('error',reject);resolve(server.address());});});},close(){return closing??=(async()=>{clearInterval(duelTick);clearInterval(garagePkTick);clearInterval(worldBattleTick);clearInterval(teamCombatTick);clearInterval(teamOnlineTick);captchaVerifier.close?.();drawGuessRooms.close();gameAi.close();await moderation?.stop();await realtime.close();if(server.listening)await new Promise(resolve=>server.close(resolve));store.close();})();}};
}
export async function start(){
  const game=await createGameServer();const address=await game.listen();console.log(`Box World online: http://${address.address}:${address.port}/legacy/login.html`);
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>game.close().then(()=>process.exit(0)));
  return game;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))start().catch(error=>{console.error(error);process.exitCode=1;});
