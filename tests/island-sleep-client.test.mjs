import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/legacy/local-island-sleep.js',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function machine(){
  let time=0,next=0,current=true;
  const nodes=[],calls=[],timers=new Map();
  const createElement=tag=>{
    const el={tag,children:[],setAttribute(){},focus(){},showModal(){this.open=true;},
      close(){this.open=false;},remove(){this.removed=true;},append(...children){this.children.push(...children);}};
    nodes.push(el);return el;
  };
  const document={body:createElement('body'),createElement};
  const BoxAPI={request:(path,args)=>new Promise((resolve,reject)=>calls.push({path,args,resolve,reject}))};
  const root={BoxAPI,BoxOnline:{ready:true},BoxScenes:{current:'dinosaur'}};
  vm.runInNewContext(source,{window:root,document,performance:{now:()=>time},
    setInterval:fn=>{timers.set(++next,fn);return next;},clearInterval:id=>timers.delete(id)});
  const profile={account:'1002',server:2,scene:'dinosaur',outfit:{hat:'default'},inventory:{caps:[]}};
  const sleep={ticket:'970af22c-b49f-4aa9-81aa-deaf0c1d147a',account:'1002',server:2,hat:'default',startedAt:100,readyAt:60100};
  const first={profile,serverTime:100,sleep};
  const receipt={...sleep,completedAt:60101,itemId:'zztest',alreadyOwned:false};
  const paid={receipt,replayed:false,serverTime:60101,profile:{...profile,
    outfit:{hat:'zztest'},inventory:{caps:[['zztest','阿凡达帽',0,'Infinity']]}}};
  return {first,paid,calls,timers,root,leave:()=>{current=false;},tick:n=>{time+=n;for(const fn of timers.values())fn();},
    find:tag=>nodes.find(n=>n.tag===tag),open:()=>root.BoxIslandSleep.open(first,()=>current)};
}

test('沉睡器面板 · 以服务端剩余时间倒计时，未满一分钟不结算，收据丢失只核对原单',async()=>{
  const e=machine();e.first.serverTime+=44000;
  const open=e.open(),button=e.find('button');
  assert.ok(e.find('dialog').open);assert.match(e.find('strong').textContent,/16$/);
  e.tick(15999);assert.equal(e.calls.length,0);
  e.tick(1);e.tick(5000);assert.equal(e.calls.length,1);assert.equal(button.disabled,true);
  const c=e.calls[0];
  assert.equal(c.path,'/api/claims/avatar');assert.equal(c.args.adoptProfile,false);
  assert.deepEqual({...c.args.body},{action:'finish',ticket:e.first.sleep.ticket});
  c.reject(Error('lost'));await flush();assert.equal(button.textContent,'核对变身');
  button.onclick();assert.deepEqual(c.args.body,e.calls[1].args.body);
  e.calls[1].resolve({...e.paid,replayed:true});
  assert.equal((await open).replayed,true);assert.equal(e.timers.size,0);assert.ok(e.find('dialog').removed);
});

test('沉睡器面板 · 取消、离场、掉线、错人和错装备都不宣称变身成功',async()=>{
  for(const mode of ['cancel','leave','disconnect','wrongUser','wrongHat']){
    const e=machine(),open=e.open();
    if(mode==='cancel'){
      e.find('dialog').oncancel({preventDefault(){}});
      assert.equal(e.calls[0].args.body.action,'cancel');
      e.calls[0].resolve({cancelled:true,ticket:e.first.sleep.ticket});assert.equal(await open,undefined);
    }else if(mode==='leave'||mode==='disconnect'){
      if(mode==='leave')e.leave();else e.root.BoxOnline.ready=false;
      e.tick(60000);assert.equal(await open,undefined);assert.equal(e.calls.length,0);
    }else{
      e.tick(60000);
      if(mode==='wrongUser')e.paid.profile.account='1003';else e.paid.profile.inventory.caps=[];
      e.calls[0].resolve(e.paid);
      await flush();assert.equal(e.find('button').textContent,'核对变身');
      const dismiss=e.find('section').children.at(-1);
      assert.equal(dismiss.hidden,false);dismiss.onclick();
      assert.equal(await open,undefined);
    }
    assert.equal(e.timers.size,0);
  }
  const e=machine();e.first.sleep.readyAt-=1;assert.throws(e.open,/重新查看/);
});
