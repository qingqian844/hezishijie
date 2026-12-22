import {GARAGE_RULES} from './garage-catalog.mjs';
import {GARAGE_PK_RULES} from './garage-pk-catalog.mjs';

// 5068 108927: a challenge costs two wrenches, both racers receive
// energy and reputation. Payer, settlement point and amounts are local.
export const CONTEST=Object.freeze({
 version:'local-friend-contest-v1',wrenches:2,energyId:'60017',wrenchId:'60018',reputationId:'60023',
 won:Object.freeze({energy:20,reputation:3}),
 draw:Object.freeze({energy:15,reputation:2}),
 lost:Object.freeze({energy:10,reputation:1})
});
const cap=GARAGE_RULES.maxResource;
export function canContest(garage,challenger){
 const data=garage?.read(challenger);
 return !!data&&Number.isSafeInteger(data.wrenches)&&data.wrenches>=CONTEST.wrenches;
}
export function settleContest(garage,account,challenger,outcome){
 const data=garage.read(account),gain=CONTEST[outcome];
 const wrenches=account===challenger?CONTEST.wrenches:0;
 const energy=Math.min(gain.energy,cap-data.energy);
 const reputation=Math.min(gain.reputation,cap-(data.racingReputation??0));
 if(data.wrenches<wrenches||energy<0||reputation<0)throw Error('Invalid garage contest balance');
 data.wrenches-=wrenches;
 data.energy+=energy;
 data.racingReputation=(data.racingReputation??0)+reputation;
 garage.write(account,data);
 return {fee:{...GARAGE_PK_RULES.fee,wrenches},reward:{
  energy,reputation,reputationId:CONTEST.reputationId,
  wrenchesLeft:data.wrenches,energyTotal:data.energy,reputationTotal:data.racingReputation
 }};
}

// Mission 1010 accepts either version, with its own exact economics.
// Recompute both sides from the recorded outcome, including capped gains.
export function validPkEconomy(version,detail,challenger,outcome){
 const {fee,reward,account}=detail;
 if(fee?.coins!==0||fee?.energy!==0)return false;
 if(version===GARAGE_PK_RULES.version)return reward===null&&fee.wrenches===undefined;
 if(version!==CONTEST.version||fee.wrenches!==(account===challenger?CONTEST.wrenches:0)||
    reward?.reputationId!==CONTEST.reputationId)return false;
 const balance=n=>Number.isSafeInteger(n)&&n>=0&&n<=cap;
 const valid=(total,gain,amount)=>balance(total)&&balance(gain)&&gain<=total&&gain<=amount&&
    (gain===amount||total===cap);
 return balance(reward.wrenchesLeft)&&reward.wrenchesLeft+fee.wrenches<=cap&&
  valid(reward.energyTotal,reward.energy,CONTEST[outcome].energy)&&
  valid(reward.reputationTotal,reward.reputation,CONTEST[outcome].reputation);
}
