import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import {potionGame} from './summer-potion.mjs';

const base=new URL('../../public/legacy/canvas/potion/',import.meta.url);
export function potionClient(t,story='shadow'){
 const x=potionGame(t),location={hash:'#'+story};
 let shell,view;
 const win={BoxCounter:config=>{shell=config;}};
 for(const file of ['shadow.js','tiny.js','remedy.js','potion.js']){
  const path=new URL(file,base);if(!existsSync(path))continue;
  runInNewContext(readFileSync(path,'utf8'),{window:win,location});
 }
 const valid=(data,request)=>{
  const here=x.read().profile;
  return shell.verify(data,request,s=>s?.account===here.account&&s.server===here.server&&s.scene===here.scene);
 };
 function play(action,value){
  const request=x.order(story,action,value),result=x.act(request);
  assert.ok(valid(result,request));assert.ok(valid(x.read()));
  return {request,result};
 }
 function element(tag,text='',cls=''){
  return {tag,textContent:text||'',className:cls,kids:[],attrs:{},
   append(...items){this.kids.push(...items);},replaceChildren(...items){this.kids=items;},
   setAttribute(k,v){this.attrs[k]=v;},all(){return [this,...this.kids.flatMap(k=>k.all())];}};
 }
 const calls=[],jumps=[],notes=[];
 function render(){
  const source=x.read(),elements={},list=element('section'),nav=element('footer');
  const button=(box,text,fn,cls,disabled=false)=>{
   const e=Object.assign(element('button',text,cls),{fn,disabled});box.append(e);return e;
  };
  shell.draw({source,scene:source.profile.scene,$:key=>elements[key]??=element('span'),list,nav,
   note:(text,error)=>notes.push({text,error}),button,el:element,go:(...fields)=>jumps.push(fields),
   send:request=>calls.push(request),refresh:render,redisplay:render});
  view=[...list.all(),...nav.all()];
 }
 const find=label=>view.find(el=>el.tag==='button'&&(el.attrs['aria-label']===label||el.textContent===label));
 const click=label=>{const el=find(label);assert.ok(el&&!el.disabled,label);el.fn();};
 return {...x,valid,play,render,click,find,calls,jumps,notes,shell,text:()=>view.map(e=>e.textContent).join(' ')};
}
