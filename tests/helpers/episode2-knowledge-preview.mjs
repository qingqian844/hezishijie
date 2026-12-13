// Real browser QA against a private temporary SQLite file and loopback host.
// The fixture seeds its own profile only. Questions and rewards use createApi.
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,readFileSync,createReadStream,existsSync} from 'node:fs';
import {resolve,join,extname,sep} from 'node:path';
import {createStore} from '../../server/store.mjs';
import {createApi} from '../../server/api.mjs';

const project=resolve(import.meta.dirname,'../..'),publicDir=join(project,'public');
const scratch=join(project,'work/test-databases');mkdirSync(scratch,{recursive:true});
const directory=mkdtempSync(join(scratch,'knowledge-browser-')),filename=join(directory,'world.sqlite');
const store=createStore({filename,accountNumber:()=> '7951001'});
const actor=store.createUser({name:'答题验收盒子',passwordHash:'scrypt$fixture-not-login'});
// Fixtures are not copied video identities, inventories or wallet values.
const seed=new DatabaseSync(filename),initial={...store.getProfile(actor.account),coins:200,scene:'4',x:512,y:400};
seed.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(initial),actor.account);seed.close();
const fixtureCookie=store.createSession(actor.account),api=createApi({store,rateLimits:false});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.gif':'image/gif','.ttf':'font/ttf','.json':'application/json'};
const qaFiles={
 '/qa-source.png':join(project,'evidence/episode2/knowledge-source-0124.png'),
 '/qa-result.jpg':join(project,'evidence/episode2/knowledge-reward-browser.jpg'),
 '/comparison':join(project,'evidence/episode2/knowledge-comparison.html')
};
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://local').pathname;
  if(path==='/'){
   res.writeHead(200,{'Content-Type':mime['.html'],'Set-Cookie':'box_session='+fixtureCookie.token+'; HttpOnly; SameSite=Lax; Path=/'});
   res.end('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/legacy/game.html"><title>知识答题隔离验收</title>');return;
  }
  if(await api(req,res))return;
  const qa=Object.hasOwn(qaFiles,path),file=qa?qaFiles[path]:resolve(publicDir,'.'+path);
  if(!qa&&!file.startsWith(publicDir+sep)){res.writeHead(403);res.end();return;}
  if(!existsSync(file)){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
  const stream=createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);
 }catch(error){res.writeHead(500);res.end(error.message);}
});
server.listen(18786,'127.0.0.3',()=>console.log(JSON.stringify({url:'http://127.0.0.3:18786/',database:filename,initialCoins:200,scene:'4'})));
const shutdown=()=>server.close(()=>{store.close();process.exit(0);});
process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
