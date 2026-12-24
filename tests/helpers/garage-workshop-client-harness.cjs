const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createGaragePKHarness,settle}=require('./garage-pk-client-harness.cjs');
// Reuse only DOM, clock and request delivery adapters. Formal modules receive
// real server responses; this harness cannot create jobs, purchases or receipts.
function createGarageWorkshopHarness(options={}){
 const base=createGaragePKHarness(options),context=base.context;
 const clock=context.Date.now;
 context.Date=class WorkshopDate extends Date{
  constructor(...args){super(...(args.length?args:[clock()]));}
  static now(){return clock();}
 };
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../public/legacy/local-garage-workshop.js'),'utf8'),context,{filename:'local-garage-workshop.js'});
 const api=context.BoxGarageWorkshop;api.init({profile:base.profile,request:context.BoxAPI.request,onError:error=>base.errors.push(error)});
 return {...base,pk:base.api,api,garage:base.garage,get profile(){return base.profile;},get owner(){return base.owner;},get currentScene(){return base.currentScene;},
  setQuantity(value){const input=base.get('.garage-workshop-quantity');if(!input)throw Error('Quantity input is not mounted');input.value=String(value);for(const callback of input.events.input||[])callback({target:input,preventDefault(){},stopPropagation(){}});},
  setOwner(value){base.setOwner(value);api.setOwner(value);}};
}
module.exports={createGarageWorkshopHarness,settle};
