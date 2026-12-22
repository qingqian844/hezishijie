import {ApiError} from './auth.mjs';
import {GARAGE_MODES} from './garage-catalog.mjs';

// The June training guide gives the minute rate. Partial minutes, the
// additional payment choice and expiry of a changed quote are local.
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const fail=(code,message)=>{throw new ApiError(409,code,message);};
export function checkTrainingOrder(body){
 if(body.confirmed!==true||body.currency!=='crystals'||!Number.isSafeInteger(body.walletRevision)||body.walletRevision<0||
    !Number.isSafeInteger(body.price)||body.price<=0||typeof body.requestId!=='string'||!idPattern.test(body.requestId)||
    typeof body.trainingId!=='string'||!body.trainingId)
  throw new ApiError(400,'GARAGE_TRAINING_ORDER','请核对训练和盒晶费用后再确认。');
}
export function sameTrainingOrder(payment,body){
 return payment?.requestId===body.requestId&&payment.price===body.price&&payment.walletRevision===body.walletRevision+1;
}
export function payForTraining({account,body,task,time,readWallet,pay,isDeploymentDraining}){
 const mode=GARAGE_MODES.find(row=>row.id===task?.mode);
 if(!mode||task.crystalSpeed!==true||!pay||!readWallet||time<task.startedAt||task.readyAt!==task.startedAt+mode.durationMs)
  fail('GARAGE_TRAINING_INELIGIBLE','请选择正在进行的非教学训练。');
 if(time>=task.readyAt)fail('GARAGE_TRAINING_READY','训练已经完成，请直接领取经验。');
 if(isDeploymentDraining?.())fail('GARAGE_TRAINING_PAUSED','正在更新，暂时不能加速。');
 const price=Math.ceil((task.readyAt-time)/60000);
 if(price!==body.price)fail('GARAGE_TRAINING_PRICE','剩余分钟数有变化，请重新核对费用。');
 if(readWallet(account).revision!==body.walletRevision)
  fail('GARAGE_TRAINING_WALLET','盒晶余额已更新，请重新核对。');
 const id='garage-training:'+task.trainingId,item={id,name:'快速完成'+mode.name,purchasable:true,currency:'crystals',price};
 let granted=false;
 const paid=pay(account,{requestId:body.requestId,itemId:id,price,currency:item.currency},{
  resolveItem:key=>key===id?item:null,
  grantItem(){granted=true;}
 });
 if(!granted||paid.replayed)fail('GARAGE_TRAINING_PAID','请重新查看这次训练。');
 const {id:receiptId,requestId,balanceBefore,balanceAfter,walletRevision}=paid.receipt;
 return {receiptId,requestId,price,balanceBefore,balanceAfter,walletRevision,mode:mode.id,readyAt:task.readyAt,paidAt:time};
}
