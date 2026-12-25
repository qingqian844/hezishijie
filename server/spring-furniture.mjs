// The two collections and the link to the wearable toys are documented.
// The individual pieces, drawings and non-consuming recipes are local.
const rows=[
  ['福橘灯','lights',103,168,[0]],
  ['团花矮凳','seating',102,88,[1,3]],
  ['团圆茶桌','seating',172,119,[0,2,4]],
  ['星月塔灯','lights',98,180,[4]],
  ['王冠软椅','seating',127,143,[2,3]],
  ['云朵城堡床','bed',215,160,[1,3,4]]
];
export const SPRING_TOYS=Object.freeze(['溜溜球','跳跳蛙','七彩风车','橡皮泥','纸飞机'].map((name,i)=>
  Object.freeze({name,id:'7100004'+i})));
export const SPRING_FURNITURE=Object.freeze(rows.map(([name,category,width,height],i)=>Object.freeze({
  id:'local-spring-'+(i+1),name,category,width,height,souvenir:true,reconstructed:true,
  image:'/legacy/life/showroom/spring-'+(i+1)+'.svg'
})));
export const springFurniture=id=>SPRING_FURNITURE.find(piece=>piece.id===id);
export const SPRING_PLANS=Object.freeze(rows.map(row=>Object.freeze(row[4].map(i=>SPRING_TOYS[i].id))));
