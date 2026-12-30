// 7k7k 500553. The two witnesses, chase and suspicion belong to the
// original route. Choices, clue positions and question wording are local.
// Each row is [action, public scene, answer?, target count?, order?].
export const POTION_STORIES={
  shadow:[['louis','3','boost'],['follow','3','east'],['ask','4',null,2],
    ['decide','4','pier'],['trace','matou',null,3,[2,0,1]],['watch','matou','potion']],
  // 7k7k 501597. The meeting place and two responses are local.
  // Use journal progress only, never a spirit, egg or combat action.
  tiny:[['mino','4'],['inspect','4','tiny'],['carry','4','green'],
    ['trial','oasis',['guard','strike']],['aid','oasis','potion']],
  // 7k7k 506914. The square and four poster corners are local.
  // The two antidotes stay in narrative order, outside private inventories.
  remedy:[['plan','square','poster'],['poster','matou',null,4],['sale','3','hero'],
    ['float','matou','air'],['offer','matou','hero'],['receive','matou','spirit'],
    ['rescue','matou','green']]
};
const chapters=Object.keys(POTION_STORIES);
export function potionPage(one,account,story,step,marks,books){
  const index=chapters.indexOf(story);
  if(index<0)return null;
  const previous=chapters[index-1]??null,prior=previous&&books[previous];
  // An existing journal entry alone cannot unlock the next chapter.
  // A completion is permanent even after moving, changing stations or signing in again.
  const locked=!!previous&&(!prior?.done||prior.locked||prior.marks!==0||
    prior.last?.account!==account||prior.last.story!==previous||prior.last.step!==prior.step||
    prior.last.marks!==0||prior.last.action!==POTION_STORIES[previous].at(-1)[0]);
  const row=(step||marks)&&one("SELECT receipt FROM summer_receipts WHERE account=? "+
    "AND json_extract(receipt,'$.story')=? ORDER BY rowid DESC LIMIT 1",account,story);
  return {locked,previous,next:chapters[index+1]??null,place:POTION_STORIES[story][step]?.[1]??null,
    last:row?JSON.parse(row.receipt):null};
}

export function advancePotion(book,current,{answer,facet},fail){
  const {step,marks}=book,[,,choice,count,order]=current;
  if(count){
    const bit=1<<facet;
    if(marks&bit)fail('REPEAT','这一处已经记下了，找下一处吧。');
    if(order&&order.find(n=>!(marks&(1<<n)))!==facet)
      fail('ANSWER','再看一看脚印的方向，从近处一路跟到船边。');
    const progress=marks|bit;
    if(progress!==(1<<count)-1)return {step,marks:progress};
  }
  if(Array.isArray(choice)){
    if(choice[marks]!==answer)fail('ANSWER','注意对方的动作，选对时机再出招。');
    if(marks+1<choice.length)return {step,marks:marks+1};
  }else if(choice&&choice!==answer)fail('ANSWER','再仔细看看线索吧。');
  return {step:step+1,marks:0};
}
