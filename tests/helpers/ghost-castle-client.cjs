const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {setup,clone,settle}=require('./tower-client-fixture.cjs');
const base=path.join(__dirname,'../../public/legacy/canvas/yinwei');
const posts=e=>e.requests.filter(r=>r.url==='/api/kunta/action');
function press(e,...labels){
 let b;
 for(const s of labels){
  b=e.button(s);assert.ok(b,'找不到 '+s+' '+e.app.textContent.slice(-145));
  assert.equal(b.disabled,false,s);b.click();
 }
 return b;
}
async function castleGame(t,configure=()=>{}){
 const {haunted}=await import('./haunted.mjs');
 const x=haunted(t),{p,read,act}=x;
 await configure(x);
 const boot=async(search='?view=castle',data=read(),storage=new Map())=>{
  const e=setup({account:p.account,scene:p.profile().scene,server:p.profile().server,
   script:'canvas/yinwei/castle-core.js',search,reducedMotion:true,secureRandomOnly:true});
  e.context.sessionStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  for(const s of ['campus','expedition-forks','castle-card','castle','expedition']){
   vm.runInNewContext(fs.readFileSync(path.join(base,s+'.js'),'utf8'),e.context,{filename:s+'.js'});
  }
  return e.boot(data);
 };
 const answer=async(e,edit)=>{
  const r=posts(e).at(-1);
  assert.equal(r.options.adoptProfile,false);
  const real=act(clone(r.options.body)),copy=clone(real);
  edit?.(copy);e.ack(r,copy);await settle();return real;
 };
 return {...x,boot,answer};
}
module.exports={press,castleGame,posts,settle,clone};
