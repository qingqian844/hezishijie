// The 2011 guide mentions swapping the two sea finds. The public
// notice, both consents and these timeouts are local mechanics.
export const exchange=Object.freeze({notice:120000,consent:45000,maximum:24});
export const swapActions=['postSwap','askSwap','sealSwap','cancelSwap'];
export const trade=b=>swapActions.includes(b?.action)||b?.action==='checkSwap'||b?.action==='readSwap';
export const slotFields=['give','want','before','owned'];
export const requests={
  postSwap:[...slotFields],
  askSwap:['swapId',...slotFields],
  sealSwap:['swapId','pair',...slotFields],
  cancelSwap:['swapId','pair'],
  readSwap:['swapId']
};
export const operation=b=>b.action==='checkSwap'?b.original:b.action;
export const shellNames=['12094','12096'];
export const stalled=['camp','left','blocked','time','quest','stock','cancel'];
