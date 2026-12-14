'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function installSaleModal(context){
  // Reuse primitive DOM support while executing the shipped SweetAlert itself.
  const proto=Object.getPrototypeOf(context.document.body);
  Object.defineProperty(proto,'classList',{configurable:true,get(){const el=this;return {add(...names){el.className=[...new Set([...el.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove(...names){el.className=el.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');},contains(name){return el.className.split(/\s+/).includes(name);}};}});
  proto.appendChild=function(node){this.append(node);return node;};
  const fixture=fs.readFileSync(path.join(__dirname,'../episode2-dream-mining-reminder-client-20261021.test.mjs'),'utf8');
  const adapter=fixture.slice(fixture.indexOf('function modalDOM('),fixture.indexOf('\nasync function setup(')).replace('isConnected: { configurable: true, get() { return this === body || !!this.parentNode?.isConnected; } },','isConnected: { configurable: true, get() { return this === body || !!this.parentNode?.isConnected; }, set() {} },');
  context.setTimeout??=((fn,delay=0)=>{const timer=setTimeout(fn,delay);timer.unref();return timer;});context.clearTimeout??=clearTimeout;context.Object=vm.runInContext('({}).constructor',context);
  vm.runInNewContext(adapter+'\nmodalDOM;',{vm,read:name=>fs.readFileSync(path.join(__dirname,'../../public/legacy',name),'utf8')})({context,body:context.document.body});
  const fire=proto.fire;proto.fire=function(type,extra={}){return fire.call(this,type,{currentTarget:this,...extra});};proto.emit=proto.fire;proto.click=function(){if(!this.disabled)this.fire('click');};
}

module.exports={installSaleModal};
