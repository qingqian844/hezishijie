// 原始物品表 type 4 / kind 5 / only 1。价格栏不是已确认的上架记录。
// 与商店和样板房供应分开：永久、只可摆放，不出售、交易、赠送。
export const SPRINT_CUPS=Object.freeze(['冠军','亚军','季军'].map((place,i)=>Object.freeze({
  id:String(14317+i),name:'“急速前进3”'+place+'奖杯',award:true,category:'decoration',
  width:79,height:92,image:'/legacy/life/showroom/sprint-'+(i+1)+'.svg'
})));
export const sprintCup=id=>SPRINT_CUPS.find(cup=>cup.id===id);
