// Campaign stages come from the two 2012 quest outlines. The route, not an
// inventory write from a client, decides how many materials have been found.
export const FROG_ROUTE=[
  ['call','7'],['meet','3'],['thorn','tribe'],['bundle','3'],['identify','7','plum'],
  ['twine','blackHole'],['plait','7'],['promise','boomzone'],[null,'boomzone'],
  ['spark','boomzone'],['wish','7','effigy']
];
export const frogCollect=action=>action==='thorn'||action==='twine';
export function gatherFrogItem(book,fail){
  if(book.spent)fail('PICKED','这一趟已经捡过了，出门再回来找找吧！');
  const marks=book.marks+1;
  const spent=marks%10!==0;
  return {marks,spent,step:spent?book.step:book.step+1};
}
// Saving movement, reconnecting and changing station in the same room are
// not exits. Unlock only an actual departure saved with the player's position.
export function frogDeparture(p,from){
  const book=p.summerStories?.frog;
  if(book?.spent&&from!==p.scene&&FROG_ROUTE[book.step]?.[1]===from)delete book.spent;
}
// Called inside the existing TT transaction. Participants who are eliminated
// count too; never the lobby, readers, early leavers or last week's winners.
export function frogRound(p){
  const book=p.summerStories?.frog;
  if(p.scene!=='boomzone'||book?.step!==8||book.marks!==20)return false;
  book.step=9;
  return true;
}
