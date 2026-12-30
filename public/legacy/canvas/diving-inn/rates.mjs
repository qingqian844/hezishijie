// 2012 年 4 月 11 日 7k7k 与 10 月 17 日 5068 介绍离线住店和 A/B/C 的先后。
// 没有原价目表。房费、天数、折算比例、核价时效与提前退房均属本机规则。
export const HOUR=3600000,DAY=24*HOUR,YEAR=10*HOUR;
export const QUOTE_MS=10*60000;
export const PLANS=Object.freeze([
  Object.freeze({code:'A',daily:30,divisor:2}),
  Object.freeze({code:'B',daily:18,divisor:3}),
  Object.freeze({code:'C',daily:9,divisor:6})
]);
export const NIGHTS=Object.freeze([1,3,7]);
export function plan(code){return PLANS.find(p=>p.code===code);}
export function price(code,days){
  const p=plan(code);
  return p&&NIGHTS.includes(days)?p.daily*days:null;
}
// Round only the total at checkout, keeping all full milliseconds between logins.
export const earned=(code,ms)=>Math.floor(ms/plan(code).divisor);
export const isId=s=>typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
