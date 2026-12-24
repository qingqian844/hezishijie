import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import fixture from './tower-client-fixture.cjs';

export function roomFrame(s,name,endpoint,{owner=true}={}){
 const load=ext=>readFileSync(new URL('../../public/legacy/canvas/summer-pets/'+name+'.'+ext,import.meta.url),'utf8');
 const markup=load('html'),source=load('js');
 const {document,Element,Events}=fixture.dom(),win=new Events(),host=new Events();
 Object.defineProperty(Element.prototype,'parentElement',{get(){return this.parentNode;}});
 for(const [,tag,id] of markup.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"/g)){
  const node=document.createElement(tag);node.id=id;document.body.append(node);
 }
 const calls=[],adopted=[],messages=[];
 let timer,current=s.a.profile();
 if(!owner)current.visitOwner='somebody-else';
 Object.assign(host,{BoxScenes:{current:'spiritRoom'},postMessage:m=>messages.push(m),
  BoxAPI:{getProfile:()=>current,adopt(p){adopted.push(p);current=p;host.emit('box:profile');}}});
 Object.assign(win,{window:win,document,parent:host,location:{origin:'https://local.test'},crypto:{randomUUID},
  performance:{now:s.now},AbortController,setInterval:fn=>timer=fn,clearInterval:()=>{timer=null;},
  BoxAPI:{request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source,win);
 const el=id=>document.getElementById(id),find=text=>document.body.querySelectorAll('button').find(b=>b.textContent===text);
 const press=text=>{const node=find(text);assert.ok(node&&!node.disabled,text);node.click();return node;};
 const tick=n=>{s.tick(n);timer?.();};
 function result(){
  const {options,url}=calls.at(-1);
  assert.equal(options.adoptProfile,false);
  assert.equal(url,'/api/spirits/'+endpoint+(options.body?'/action':''));
  return options.body?s.post(options.body):s.readPage();
 }
 async function reply(data=result()){
  const call=calls.at(-1);
  if(data)call.resolve(structuredClone(data));else call.reject(Error('offline'));
  await new Promise(resolve=>setImmediate(resolve));
 }
 return {calls,adopted,messages,el,find,press,host,win,reply,result,tick};
}
