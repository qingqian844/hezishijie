import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createDebut} from '../../public/legacy/local-football-debut.js';

// Keep each request pending so old buttons, lost replies and a room change can be tested.
export function footballDesk(f){
  let p=f.a.profile(),book=f.state(),live=true;
  const requests=[],accepted=[],online={room:{scene:p.scene,server:p.server},ready:true};
  class Item{
    constructor(tag,css='',text=''){
      Object.assign(this,{tag,className:css,textContent:text,children:[],attrs:{},style:{},dataset:{}});
    }
    append(...list){this.children.push(...list);}
    replaceChildren(...list){this.children=list;}
    contains(x){return this===x||this.children.some(k=>k.contains(x));}
    setAttribute(k,v){this.attrs[k]=String(v);}
    getAttribute(k){return this.attrs[k];}
    querySelector(s){return this.children.find(k=>k.className.split(' ').includes(s.slice(1)));}
    flat(){return [this,...this.children.flatMap(x=>x.flat())];}
  }
  const make=(...args)=>new Item(...args),panel=make('div');
  const button=(css,label,fn)=>{
    const item=make('button',css,label);item.setAttribute('aria-label',label);item.click=fn;
    return item;
  };
  const find=label=>panel.flat().find(x=>x.tag==='button'&&x.getAttribute('aria-label')===label);
  const press=label=>{const b=find(label);assert.ok(b,label);assert.equal(b.disabled,false,label);b.click();};
  const text=()=>panel.flat().map(x=>x.textContent).join(' ');
  const request=(url,options)=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject}));
  const host={root:{BoxOnline:online,BoxAPI:{request},crypto:{randomUUID}},panel,make,button,live:()=>live,
    current:()=>book,profile:()=>p,now:f.now,accept:data=>{book=data.professions;p=data.profile;accepted.push(data);},
    course:id=>({id,lessons:Array.from({length:6},()=>({title:'示范',caption:'跟着足球练一练'}))}),
    footballStage:screen=>screen.append(make('div','prof-football-stage'))};
  const desk=createDebut(host);desk.draw();
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  function leave(){live=false;}
  return {host,desk,online,press,find,text,requests,accepted,settle,leave};
}
