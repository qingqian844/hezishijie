import {WebSocket} from 'ws';
import {createGameServer} from '../server/index.mjs';
import {unavailableCaptchaVerifier} from '../server/geetest.mjs';

export const noon=Date.parse('2026-06-01T12:00:00+08:00');
export async function serverFixture(t,{dataFile=':memory:'}={}){
  let now=noon;
  const game=await createGameServer({dataFile,now:()=>now,gameAi:false,moderation:false,captchaVerifier:unavailableCaptchaVerifier});
  const addr=await game.listen(0,'127.0.0.1'),origin='http://127.0.0.1:'+addr.port,sockets=[];
  t.after(async()=>{for(const ws of sockets)ws.terminate();await game.close();});
  function create(name){
    const p=game.store.createUser({name,passwordHash:'scrypt$fixture-not-an-authenticator'});
    let cookie;
    function signIn(){cookie='box_session='+game.store.createSession(p.account).token;}
    signIn();
    async function post(body,path='/api/quay/rent',auth=true){
      const response=await fetch(origin+path,{method:'POST',headers:{Origin:origin,...(auth?{Cookie:cookie}:{}),'Content-Type':'application/json'},body:JSON.stringify(body)});
      const data=await response.json();
      return {status:response.status,...data};
    }
    async function request(path,body){
      const response=await fetch(origin+path,{method:body?'PATCH':'GET',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},
        body:body?JSON.stringify(body):undefined});
      return {status:response.status,...await response.json()};
    }
    async function connect(){
      const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:cookie}});
      sockets.push(ws);
      const events=[];
      ws.on('message',data=>events.push(JSON.parse(data)));
      async function wait(type,test=()=>true,from=0){
        const limit=Date.now()+4000;
        do{
          const found=events.slice(from).find(e=>e.type===type&&test(e));if(found)return found;
          await new Promise(r=>setTimeout(r,15));
        }while(Date.now()<limit);
        throw Error('expected '+type+'; got '+events.map(e=>e.type+(e.code?':'+e.code:'')).join(','));
      }
      await wait('ready');
      const send=data=>ws.send(JSON.stringify(data));
      function join(scene,type='presence'){
        const from=events.length;send({type:'join',scene,server:1});
        return wait(type,e=>type!=='presence'||e.self.scene===scene,from);
      }
      return {send,join,wait,ws,events};
    }
    return {p,post,request,connect,signIn,get profile(){return game.store.getProfile(p.account);}};
  }
  return {create,origin,advance:stamp=>{now=stamp;}};
}
