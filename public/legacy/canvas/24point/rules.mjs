// 牌面可以相同，但每张牌只有一个位置。用分数做四则运算，避免 8÷(3−8÷3) 被误判。
const face=n=>Number.isInteger(n)&&n>=1&&n<=13;
const hand=cards=>Array.isArray(cards)&&cards.length===4&&cards.every(face);
const opRank={'+':1,'-':1,'*':2,'/':2};
const ops=Object.keys(opRank);
function calc([a,b],op,[c,d]){
  switch(op){
    case '+':return [a*d+c*b,b*d];
    case '-':return [a*d-c*b,b*d];
    case '*':return [a*c,b*d];
    case '/':return c===0?null:[a*d,b*c];
  }
}
export function evaluate(cards,tokens){
  if(!hand(cards)||!Array.isArray(tokens)||tokens.length<7||tokens.length>31)return null;
  let used=0,i=0;
  function expr(min){
    let value;
    const token=tokens[i++];
    if(token==='('){
      value=expr(1);
      if(tokens[i++]!==')')return null;
    }else if(Number.isInteger(token)&&token>=0&&token<4&&!(used&(1<<token))){
      used|=1<<token;
      value=[cards[token],1];
    }else return null;
    while(value&&ops.includes(tokens[i])&&opRank[tokens[i]]>=min){
      const op=tokens[i++],rhs=expr(opRank[op]+1);
      if(!rhs)return null;
      value=calc(value,op,rhs);
    }
    return value;
  }
  const value=expr(1);
  return value&&i===tokens.length&&used===15?value[0]/value[1]:null;
}

// 逐对合并，保留能得到 24 的一条算式。服务器只发牌，不下发解法。
export function solve(cards){
  function find(items){
    if(items.length===1){
      const {value:[a,b],tokens}=items[0];
      return a===24*b?tokens:null;
    }
    for(const [i,l] of items.entries())for(const [j,r] of items.entries()){
      if(i===j)continue;
      const rest=items.filter((_,k)=>k!==i&&k!==j);
      for(const op of ops){
        if(i>j&&(op==='+'||op==='*'))continue;
        const value=calc(l.value,op,r.value);
        if(!value)continue;
        const result=find([...rest,{value,tokens:['(',...l.tokens,op,...r.tokens,')']}]);
        if(result)return result;
      }
    }
    return null;
  }
  return hand(cards)?find(cards.map((n,i)=>({value:[n,1],tokens:[i]}))):null;
}
export function deal(previous){
  const key=hand=>hand.slice().sort((a,b)=>a-b).join(',');
  const skip=previous?key(previous):'';
  for(let i=0;i<16;i++){
    const cards=Array.from({length:4},()=>1+Math.floor(Math.random()*13));
    if(key(cards)!==skip&&solve(cards))return cards;
  }
  return skip==='1,2,3,4'?[3,3,8,8]:[1,2,3,4];
}
export const points=elapsed=>elapsed<50000?15:elapsed<70000?10:5;
export const limit=90000;
