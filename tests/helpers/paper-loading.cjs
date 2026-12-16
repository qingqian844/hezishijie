const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../../public/legacy/local-loading.js'),'utf8');

// Complete individual image decodes independently of the time-based paint
// threshold. No sleeps and no replacement for the actual loader.
function installPaper(context,dimensions={}){
  const images=[],tasks=new Map();
  let next=1;
  context.AbortController=AbortController;
  context.Image=class{
    constructor(){Object.assign(this,dimensions);}
    decode(){return new Promise((resolve,reject)=>images.push({src:this.src,resolve,reject}));}
  };
  context.setTimeout=(fn,delay)=>{const key=next++;tasks.set(key,{fn,delay});return key;};
  context.clearTimeout=key=>tasks.delete(key);
  vm.runInNewContext(source,context,{filename:'local-loading.js'});
  function fire(delay){
    for(const [key,task] of [...tasks]){
      if(task.delay===delay&&tasks.delete(key))task.fn();
    }
  }
  return {
    images,tasks,paint:()=>fire(120),timeout:()=>fire(8000),
    loaded(){for(const picture of images)picture.resolve();}
  };
}
module.exports=installPaper;
