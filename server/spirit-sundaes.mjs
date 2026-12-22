import {ApiError} from './auth.mjs';
import {grantMedicines,medicineRows} from './spirit-medicines.mjs';

// 7k7k 500548: 7/12–10/3, BOX乐园, two free spirit treats,
// +70 / +80 to both bars. One of each per account is a local replay
// limit. These are not the mango ice (16047) in the old item list.
const choices=medicineRows({medicines:{mousse:1,kaleidoscope:1}});
const fields=['action','requestId','version','server','id','confirmed'];
const version=1,scene='2';
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const fail=(key,text,status=409)=>{throw new ApiError(status,'SUNDAE_'+key,text);};

export function createSundaes({db,one,run,transaction,requireProfile,getLiveActor,now,read,write,persist}){
 db.exec(`CREATE TABLE IF NOT EXISTS spirit_sundaes(
  account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
  id TEXT NOT NULL,request_id TEXT NOT NULL,
  receipt TEXT NOT NULL CHECK(json_valid(receipt)),
  PRIMARY KEY(account,id),UNIQUE(account,request_id)
 ) STRICT;`);
 function here(account,context,server){
  const p=requireProfile(account);
  const live=context?.sessionId&&getLiveActor(account,{sessionId:context.sessionId});
  if(!live||p.scene!==scene||live.scene!==scene||p.server!==live.server||
     (server!==undefined&&p.server!==server)||p.visitOwner||live.owner||p.visitTeamId||live.teamId)
   fail('ROOM','请回到原站台的 BOX 乐园找奶泡泡。');
  return p;
 }
 function stock(data,id){
  const n=data.medicines?.[id]??0;
  if(!Number.isSafeInteger(n)||n<0)fail('DATA','请核对背包里的雪糕。');
  return n;
 }
 function view(profile,data,extra={}){
  const {account,server}=profile;
  const items=choices.map(({id,name,hp,mp})=>{
   const row=one('SELECT receipt FROM spirit_sundaes WHERE account=? AND id=?',account,id);
   return {id,name,hp,mp,stock:stock(data,id),claimed:!!row,receipt:row?JSON.parse(row.receipt):null};
  });
  return {profile,sundaes:{version,account,server,scene,items},serverTime:now(),...extra};
 }
 function getSpiritSundaes(account,context){
  return transaction(()=>view(here(account,context),read(account)));
 }
 function spiritSundaeAction(account,b,context){
  const item=choices.find(item=>item.id===b?.id);
  if(!item||Object.keys(b).some(k=>!fields.includes(k))||b.action!=='claim'||b.confirmed!==true||
     b.version!==version||!uuid(b.requestId)||!Number.isSafeInteger(b.server)||b.server<1)
   fail('FIELDS','请确认要领的雪糕。',400);
  const {id,requestId,server}=b;
  return transaction(()=>{
   const p=here(account,context,server),data=read(account);
   const old=one('SELECT receipt FROM spirit_sundaes WHERE account=? AND request_id=?',account,requestId);
   if(old){
    const receipt=JSON.parse(old.receipt);
    if(receipt.id!==id||receipt.server!==server)fail('CONFLICT','这个编号已领过别的雪糕或用于另一站台。');
    return view(p,data,{receipt,replayed:true});
   }
   if(one('SELECT 1 FROM spirit_sundaes WHERE account=? AND id=?',account,id))
    fail('TAKEN','这一份已经领过了，请重新查看记录。');
   const before=stock(data,id);
   grantMedicines(data,[item]);
   const receipt={id,requestId,version,server,scene,quantity:1,cost:0,before,after:before+1,at:now()};
   run('INSERT INTO spirit_sundaes VALUES(?,?,?,?)',account,id,requestId,JSON.stringify(receipt));
   write(account,data);persist(p);
   return view(p,data,{receipt,replayed:false});
  });
 }
 return {getSpiritSundaes,spiritSundaeAction};
}
