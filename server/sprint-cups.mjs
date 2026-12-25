// 原始物品表 type 4 / kind 5 / only 1。价格栏不是已确认的上架记录。
// 与商店和样板房供应分开：永久、只可摆放，不出售、交易、赠送。
export const SPRINT_CUPS=Object.freeze(['冠军','亚军','季军'].map((place,i)=>Object.freeze({
  id:String(14317+i),name:'“急速前进3”'+place+'奖杯',award:true,category:'decoration',
  width:79,height:92,image:'/legacy/life/showroom/sprint-'+(i+1)+'.svg'
})));
// 盒报 244/246 confirms a furniture trophy. Neither an original ID nor
// its artwork is available. Keep it out of the three ranked prize slots.
export const SPRINT_FIVE_CUP=Object.freeze({
  id:'local-sprint-five',name:'急速前进⑤个人赛奖杯',award:true,category:'decoration',
  width:83,height:100,image:'/legacy/life/showroom/sprint-five.svg'
});
export const sprintCup=id=>id===SPRINT_FIVE_CUP.id?SPRINT_FIVE_CUP:SPRINT_CUPS.find(cup=>cup.id===id);
