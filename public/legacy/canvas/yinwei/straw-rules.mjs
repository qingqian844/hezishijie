// 码头的本地补写关卡：接取时选定箭阵，网页预演和任务结算共用同一套判定。
// 排列编号保存在旧存档中，只能在末尾追加。每阵都有解，左右镜像也成立。
export const charts=Object.freeze([
 [2,3,4,4,2,5],[2,2,5,5,4,2],[5,2,4,4,3,2],[2,3,5,3,4,3],
 [5,4,5,2,2,2],[5,3,3,2,3,4],[2,4,3,4,2,5],[5,4,2,5,2,2]
].map(row=>Object.freeze(row)));
export function sail(chart,moves){
 if(!Number.isInteger(chart))return null;
 const waves=charts[chart];
 if(!waves||typeof moves!=='string'||moves.length>waves.length||/[^LR]/.test(moves))return null;
 let left=0,right=0;
 for(let i=0;i<moves.length;i++){
  if(moves[i]==='L')left+=waves[i];
  else right+=waves[i];
  const reason=left>10||right>10?'这一舷的草垛已满，换一边试试！':
   Math.abs(left-right)>6?'两舷相差超过 6 支，小船失去平衡了！':'';
  if(reason)return {left,right,reason,win:false};
 }
 return {left,right,reason:'',win:left===10&&right===10};
}
