// The notice grants a set. No individual names, catalog IDs or prices
// survived; these local IDs are outside the sale and workshop catalogs.
export const GALA_SET=Object.freeze([
  ['五彩环圆桌','seating',132,95],
  ['五彩环软凳','seating',83,69],
  ['五彩环落地灯','lights',91,150]
].map(([name,category,width,height],i)=>Object.freeze({
  id:'3002000'+(i+1),name,category,width,height,souvenir:true,
  image:'/legacy/life/showroom/gala-'+(i+1)+'.svg'
})));
export const galaFurniture=id=>GALA_SET.find(item=>item.id===id);
