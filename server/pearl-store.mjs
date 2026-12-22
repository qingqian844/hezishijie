import {randomInt} from 'node:crypto';
import {advanceSearch,finishSearch,requireSearchRoom,sameSearch,searching,searchRequest,searchView} from './pearl-search.mjs';
import {ApiError} from './auth.mjs';
import {ALCHEMY_RECIPES,ALCHEMY_MATERIALS} from './alchemy-catalog.mjs';
import {propUnits} from './magic-catalog.mjs';

// config.xml 582-583, 652-655. The alchemy client saves the romanised
// keys, whereas older inventory rows can contain the original item numbers.
const recipes=[['12041','xiaolibocai'],['12042','mamahayu'],['12043','mumilongguo']].map(([id,key])=>{
  const {name,materials}=ALCHEMY_RECIPES.find(item=>item.id===key);
  return {id,key,name,materials:materials.map(m=>ALCHEMY_MATERIALS.find(item=>item.id===m).name)};
});
const items=[...recipes,{id:'12040',name:'珊瑚'},{id:'16013',name:'白珍珠',percent:50},{id:'16014',name:'黑珍珠',percent:100}];
const aliases=new Map(items.flatMap(item=>[item.id,item.key].filter(Boolean).map(id=>[id,item])));
const fail=(code,message,status=409)=>{throw new ApiError(status,code,message);};
export const pearlItem=id=>aliases.get(String(id));
export const pearlIcon=id=>{
  const item=pearlItem(id);
  return item&&(item.key?'/legacy/canvas/alchemy/assets/items/'+item.key+'.png':'/legacy/UI/item/'+item.id+'.svg');
};
const matches=(row,item)=>Array.isArray(row)&&pearlItem(row[1])===item;
const stock=(p,item)=>p.inventory.items.reduce((n,row)=>n+(matches(row,item)?propUnits(row):0),0);
export function pearlIngredients(p){
  return recipes.map(item=>({id:item.id,name:item.name,quantity:stock(p,item)}));
}
export function spendPearlItem(p,id){
  const item=pearlItem(id),bag=p.inventory.items;
  const at=item?bag.findIndex(row=>matches(row,item)&&propUnits(row)>0):-1;
  if(at<0)fail('PEARL_MISSING',id==='12040'?'获取珍珠需要珊瑚哦！咖啡馆的抱抱兔知道珊瑚在哪里！':'还少一份'+(item?.name||'道具')+'，请核对背包。');
  if(propUnits(bag[at])===1)bag.splice(at,1);
  else bag[at][3]--;
}
export function givePearlItem(p,id){
  const item=pearlItem(id),bag=p.inventory.items;
  const found=bag.find(row=>matches(row,item)&&propUnits(row)>0);
  if(found){
    if(propUnits(found)>=1000000)fail('PEARL_FULL',item.name+'已满。');
    found[3]=propUnits(found)+1;
  }else{
    if(bag.length>=10000)fail('PEARL_FULL','背包满啦，先整理一下吧！');
    bag.push([item.name,id,3,1]);
  }
}

export function createPearlStore({db,one,run,now,transaction,requireProfile,persist,getLiveActor,draw=randomInt}){
  db.exec(`CREATE TABLE IF NOT EXISTS pearl_receipts(
    account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
    request_id TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    PRIMARY KEY(account,request_id)) STRICT;`);
  const rules={recipe:'all-three',coral:1,blackIn:4,source:'local-pearl-v1'};
  function current(account,ctx,scene,hunt){
    const p=requireProfile(account),live=ctx?.sessionId&&getLiveActor(account,{sessionId:ctx.sessionId});
    if(!live||p.scene!==live.scene||p.server!==live.server||scene&&scene!==live.scene)
      fail('PEARL_ROOM','请在咖啡馆找抱抱兔，或前往土鱼沟的鱼头骨贝壳。');
    if(hunt)requireSearchRoom(p,live,hunt);
    return p;
  }
  function view(p,extra={}){
    const {account,scene,server}=p;
    const bag=items.map(item=>({...item,icon:pearlIcon(item.id),quantity:stock(p,item)}));
    return {profile:p,pearls:{account,scene,server,rules,items:bag,hunt:searchView(p,bag)},...extra};
  }
  function getPearls(account,ctx){return view(current(account,ctx));}
  function pearlAction(account,body,ctx){
    const {action,requestId}=body||{};
    const hunt=searching(action);
    if(hunt)searchRequest(body);
    if(!body||typeof body!=='object'||Array.isArray(body)||
      !hunt&&(Object.keys(body).some(k=>!['action','requestId'].includes(k))||!['exchange','shell'].includes(action))||
      typeof requestId!=='string'||!/^[A-Za-z0-9_-]{12,80}$/.test(requestId))
      fail('PEARL_FIELDS','请选择抱抱兔委托或一枚贝壳。',400);
    return transaction(()=>{
      const cafe=action==='exchange',p=current(account,ctx,hunt?body.scene:cafe?'coffee':'ditch',hunt&&body);
      const prior=one('SELECT receipt FROM pearl_receipts WHERE account=? AND request_id=?',account,requestId);
      if(prior){
        const receipt=JSON.parse(prior.receipt);
        if(receipt.action!==action||hunt&&!sameSearch(receipt,body))fail('PEARL_CONFLICT','这张收据已用于另一项委托。');
        return view(p,{receipt,replayed:true});
      }
      if((action==='shell'||hunt&&['ballRoom','8','ditch'].includes(p.scene))&&(!['shark','10033'].includes(String(p.outfit?.hat))||
        !p.inventory.caps.some(row=>['shark','10033'].includes(String(row?.[0])))))
        fail('PEARL_SHARK',hunt?'先在码头租借并戴好鲨鱼帽。':'请先在码头租借并戴好鲨鱼帽，再来打开贝壳。',403);
      const receipt={action,requestId,at:now()};
      if(hunt){
        Object.assign(receipt,advanceSearch(p,body,view(p).pearls.items,givePearlItem));
      }else{
        const spent=cafe?recipes.map(r=>r.id):['12040'];
        spent.forEach(id=>spendPearlItem(p,id));
        const prize=cafe?'12040':draw(rules.blackIn)===0?'16014':'16013';
        givePearlItem(p,prize);
        if(cafe)finishSearch(p);
        Object.assign(receipt,{spent,prize});
      }
      persist(p);
      run('INSERT INTO pearl_receipts VALUES(?,?,?)',account,requestId,JSON.stringify(receipt));
      return view(p,{receipt,replayed:false});
    });
  }
  return {getPearls,pearlAction};
}
