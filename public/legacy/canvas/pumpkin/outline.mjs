// Local patterns inspired by the names of the three pumpkin stickers.
// Coordinates are in the same 548 × 410 viewBox on both client and server.
export const faces=['笑笑','邪恶','苦脸'];
export const lamps=['蜜糖金','薄荷青','莓果粉'];
export const parts=['左眼','右眼','嘴巴'];
const eye=[
  [[133,211],[186,151],[239,211]],
  [[126,145],[239,195],[169,218]],
  [[135,183],[230,148],[194,215]]
];
const mouth=[
  [[141,254],[274,290],[407,254],[357,322],[274,344],[191,322]],
  [[126,256],[200,281],[239,245],[274,286],[321,245],[411,252],[353,320],[274,342],[191,317]],
  [[150,327],[195,269],[274,244],[353,269],[398,327],[274,302]]
];
export const validId=x=>Number.isSafeInteger(x)&&x>=1&&x<=3;
export const validPart=x=>Number.isSafeInteger(x)&&x>=0&&x<=2;
export function outline(face,part){
  if(!validId(face)||!validPart(part))return [];
  const left=eye[face-1];
  if(part===1)return left.map(([x,y])=>[548-x,y]);
  return (part===0?left:mouth[face-1]).map(p=>p.slice());
}
export const near=(p,q)=>Array.isArray(p)&&p.length===2&&p.every(Number.isSafeInteger)&&
  (p[0]-q[0])**2+(p[1]-q[1])**2<=26**2;
export function traced(face,part,points){
  const path=outline(face,part);
  return path.length>0&&Array.isArray(points)&&points.length===path.length&&path.every((p,i)=>near(points[i],p));
}
