// “分享你的秘密”只拼虚构的小盒子故事。没有自由文字、玩家名或联系方式字段。
export const theme='secret-tales';
export const week=604800000;
const origin=Date.UTC(2012,10,1)-28800000;
export const period=at=>origin+Math.floor((at-origin)/week)*week;
export const prizes=Object.freeze({
  chosen:Object.freeze({item:'scepter',sourceId:'16049',name:'魔法权杖',quantity:40}),
  joined:Object.freeze({item:'spotlight',sourceId:'16003',name:'聚光灯',quantity:50})
});
export const places=[
  ['pier','码头的米粒','小盒子米粒在城东码头'],
  ['farm','农场的豆包','小盒子豆包在农场篱笆旁'],
  ['sand','沙漠的布丁','小盒子布丁在吐哈拉沙漠'],
  ['square','广场的团团','小盒子团团在盒子广场']
];
export const tricks=[
  ['cloud','给云开船票','给一朵云开了张船票。',[
    ['rain','忽然下起雨','云一激动，掉下了整整一船小雨点。'],
    ['fold','折成纸船','云把船票折成小船，划走了。'],
    ['seat','坐哪儿呢','云挑了个靠窗的座位，好看天上的云。'],
    ['return','还想来玩','傍晚，云又飘回来买了一张往返票。']
  ]],
  ['shadow','给影子量身高','偷偷给影子量身高。',[
    ['noon','中午再来','到了正午，影子忽然矮了一大截。'],
    ['hat','戴上高帽','影子不服，借来一顶高高的礼帽。'],
    ['run','拔腿就跑','影子怕痒，跟着小盒子跑了三圈。'],
    ['sun','太阳下班','太阳一下班，尺子旁就只剩下小盒子了。']
  ]],
  ['wind','把风装进罐子','把一阵风装进饼干罐。',[
    ['lid','掀开盖子','一掀盖子，刘海立刻站了起来。'],
    ['flute','开个小孔','罐盖上有个小孔，风吹了一晚上的口哨。'],
    ['cookie','偷吃饼干','罐底明明有块饼干，现在只剩下一声饱嗝。'],
    ['kite','带去放风筝','风筝没飞起来，罐子倒是飞走了。']
  ]],
  ['snail','陪蜗牛练短跑','陪小蜗牛练习百米短跑。',[
    ['line','终点在哪','蜗牛提议，把终点线画在起点旁边。'],
    ['home','背着家跑','蜗牛跑了一步就想回家，缩进壳里就到了。'],
    ['photo','拍张合影','刚摆好拍照的姿势，蜗牛就宣布要休息了。'],
    ['bell','听到铃声','咻的一声！原来是小蜗牛按响了自行车铃。']
  ]]
];
const find=(rows,key)=>rows?.find(x=>x[0]===key);
export const endings=key=>find(tricks,key)?.[3]??[];
export function story(parts){
  if(!Array.isArray(parts)||parts.length!==3)return null;
  const where=find(places,parts[0]),trick=find(tricks,parts[1]),end=find(trick?.[3],parts[2]);
  return where&&trick&&end?where[2]+trick[2]+end[2]:null;
}
export const sameParts=(x,y)=>!!story(x)&&!!story(y)&&x.every((v,i)=>v===y[i]);
export const date=at=>new Date(at+28800000).toISOString().slice(0,10);
export const dateLabel=at=>date(at).slice(5).replace('-','/')+' 至 '+date(at+week-1).slice(5).replace('-','/');
