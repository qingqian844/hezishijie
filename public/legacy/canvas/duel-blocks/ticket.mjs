// 第四关按任务簿本身计算，不能把总战绩代入任务。
export function challenge(data,owner){
  const v=data?.record,t=v?.progress?.duel;
  if(!v||v.account!==owner.account||v.server!==owner.server||v.scene!=='gamehall'||owner.scene!=='gamehall'||
      !Number.isInteger(v.step)||v.step<0||v.step>7||!Number.isInteger(v.openThrough)||v.openThrough<4||v.openThrough>5||v.goals?.duel!==3||
      !Number.isInteger(t)||t<0||t>3||v.step<4&&t!==0||(v.step>4)!==(t===3))return null;
  return v.step===0?'吉尼斯 · 未接任务':v.step<4?'吉尼斯 · 第 '+v.step+' 关':'第四关 '+t+' / 3 胜';
}
export function createTracker({owner,here,read,update,visit}){
  let seen=null,generation=0,visible=false;
  function sync(v,offline){
    visible=!!v&&!v.room&&!offline&&v.available;
    if(!visible){
      seen=null;generation++;update(null);return;
    }
    const last=v.last?.roomId||'first';
    if(last===seen)return;
    seen=last;
    const stamp=++generation;
    update('正在查任务…');
    read().then(data=>{
      if(stamp===generation&&here())update(challenge(data,owner)||'请回乐翻翻核对');
    }).catch(()=>{if(stamp===generation&&here())update('请回乐翻翻核对');});
  }
  return {sync,go(){if(visible&&here())visit();}};
}
