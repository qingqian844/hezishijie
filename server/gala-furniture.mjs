// The August notice names the set. The Aug 15 official post adds
// one daily gift at Central Station from Aug 16 to 20. Neither lists
// individual items. Keep the original local IDs for the three old pieces.
const piece=(number,name,category,width,height)=>Object.freeze({
  id:'3002000'+number,name,category,width,height,souvenir:true,
  image:'/legacy/life/showroom/gala-'+number+'.svg'
});
export const GALA_SET=Object.freeze([
  piece(1,'五彩环圆桌','seating',132,95),
  piece(2,'五彩环软凳','seating',83,69),
  piece(3,'五彩环落地灯','lights',91,150)
]);
export const GALA_EXTRAS=Object.freeze([
  piece(4,'五彩环座钟','decoration',105,114),
  piece(5,'五彩环地毯','decoration',174,98)
]);
export const GALA_STATION=Object.freeze([...GALA_SET,...GALA_EXTRAS]);
export const galaFurniture=id=>GALA_STATION.find(item=>item.id===id);
export function galaDates(time){
  const d=new Date(time+28800000);
  return d.getUTCMonth()===7&&d.getUTCDate()>=16&&d.getUTCDate()<=20;
}
