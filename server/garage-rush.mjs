import {ApiError} from './auth.mjs';
import {PAIR} from './garage-pair.mjs';

// 2012-06-12: one crystal per remaining minute. Billing partial minutes
// upwards is local. A price change, in either direction, needs a new quote.
const fee=ms=>Math.max(0,Math.ceil(ms/60000));
const service=jobId=>'garage-pair-rush:'+jobId;
const fail=(code,message)=>{throw new ApiError(409,code,message);};

export function payRush({account,job,body,readWallet,pay,time}){
 if(job.recipe_id!==PAIR.id||job.ready_at!==job.started_at+PAIR.durationMs||time<=job.started_at)
  fail('GARAGE_RUSH_UNAVAILABLE','只有正在进行的双车研发可以快速完成');
 if(time>=job.ready_at)fail('GARAGE_RUSH_READY','研发已经完成，请直接收取赛车');
 const price=fee(job.ready_at-time);
 if(body.price!==price)fail('GARAGE_RUSH_PRICE','剩余分钟数已变化，请重新核对费用');
 if(!readWallet||!pay||readWallet(account).revision!==body.walletRevision)
  fail('GARAGE_RUSH_CHANGED','盒晶余额已更新，请重新确认');
 const id=service(job.job_id),item={id,name:'快速完成双车研发',purchasable:true,currency:'crystals',price};
 let granted=false;
 const paid=pay(account,{requestId:body.requestId,itemId:id,currency:body.currency,price},{
  resolveItem:key=>key===id?item:null,
  grantItem(){granted=true;}
 });
 if(!granted||paid.replayed)fail('GARAGE_RUSH_ORDER','请重新查看双车研发进度');
 const {id:receiptId,requestId,balanceBefore,balanceAfter,walletRevision}=paid.receipt;
 return {receiptId,requestId,price,balanceBefore,balanceAfter,walletRevision,originalReadyAt:job.ready_at};
}

export function validPairTime(one,account,job,detail,receipt,startResult){
 const expected=job.started_at+PAIR.durationMs,rush=receipt.rush;
 if(!rush)return !detail.rush&&job.ready_at===expected;
 const paid=one('SELECT * FROM box_crystal_shop_receipts WHERE id=? AND account=?',rush.receiptId,account);
 return job.ready_at===job.completed_at&&job.ready_at<expected&&job.ready_at>job.started_at&&
  startResult?.workshop?.activeResearch?.readyAt===expected&&rush.originalReadyAt===expected&&
  rush.price===fee(expected-job.ready_at)&&paid?.item_id===service(job.job_id)&&
  paid.crystals_spent===rush.price&&paid.request_id===rush.requestId&&
  paid.balance_after===rush.balanceAfter&&paid.balance_before===rush.balanceBefore&&
  paid.wallet_revision===rush.walletRevision&&JSON.stringify(rush)===JSON.stringify(detail.rush);
}
