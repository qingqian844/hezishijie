import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createGameServer} from '../../server/index.mjs';

export async function liveStation(t){
  let time=Date.parse('2026-07-07T08:01:00Z');
  const game=await createGameServer({dataFile:':memory:',now:()=>time,gameAi:false,moderation:false});
  const users=[];
  t.after(async()=>{for(const u of users)u.ws.terminate();await game.close();});
  const {port}=await game.listen(0,'127.0.0.1'),origin='http://127.0.0.1:'+port;
  const {store}=game;
  async function actor(name,scene){
    const {account}=store.createUser({name,passwordHash:'scrypt$isolated-presence-test'});
    const cookie='box_session='+store.createSession(account).token;
    store.savePosition(account,{scene,server:1,visitOwner:''});
    async function request(path,body,status=200){
      const r=await fetch(origin+'/api/'+path,{method:path==='profile'?'PATCH':body?'POST':'GET',
        headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},
        ...(body?{body:JSON.stringify(body)}:{})});
      assert.equal(r.status,status);return r.json();
    }
    const ws=new WebSocket(origin.replace('http:','ws:')+'/ws',{origin,headers:{Cookie:cookie}});
    const log=[];
    ws.on('message',m=>log.push(JSON.parse(m)));
    async function wait(type,filter=()=>true,from=0){
      const until=Date.now()+6000;
      while(Date.now()<until){
        const packet=log.slice(from).find(p=>p.type===type&&filter(p));
        if(packet)return packet;
        await delay(12);
      }
      assert.fail('未收到同场消息 '+type);
    }
    const user={account,log,wait,ws,request,send:p=>ws.send(JSON.stringify(p))};
    users.push(user);
    await wait('ready');
    user.send({type:'join',server:1,scene});
    user.arrival=await wait('presence',p=>p.self.scene===scene);
    return user;
  }
  return {actor,setTime:t=>{time=t;},now:()=>time,store};
}
