// Answers stay in the server module. The public catalog contains only rules.
export const KNOWLEDGE_RULES=Object.freeze({
 rewardCoins:10,durationMs:20000,dailyRewardLimit:20,dailyCoinLimit:200,dayTimezone:'Asia/Shanghai',maxBalance:1_000_000_000,
 sharedScope:'profile-server',rotation:'first-read-after-expiry',winnerRule:'first-committed-correct-answer',
 source:Object.freeze({reward:'episode2-0124/0319-visible-10-coins',andes:'episode1-z02-visible-question',previousWinner:'episode2-0124/0319-visible-previous-fastest-player',duration:'local-reconstruction',dailyLimit:'local-reconstruction',sharedScope:'local-profile-server-rule',rotation:'local-20-second-lazy-rotation',winnerRule:'local-serialized-transaction-rule-for-visible-fastest-player',questionBank:'one-observed-question-and-local-practice-questions',originalQuizProtocolRecovered:false})
});
export const KNOWLEDGE_QUESTIONS=Object.freeze([
 {id:'andes',prompt:'世界最长的山脉是：',options:[{id:'A',text:'喜马拉雅山脉'},{id:'B',text:'安第斯山脉'}],answer:'B',explanation:'安第斯山脉是世界最长的陆地山脉。',source:'video-z02'},
 {id:'moon',prompt:'下面哪一个是地球的天然卫星？',options:[{id:'A',text:'太阳'},{id:'B',text:'月球'},{id:'C',text:'火星'}],answer:'B',explanation:'月球是地球的天然卫星。',source:'local-practice'},
 {id:'rectangle',prompt:'一个长方形有几个直角？',options:[{id:'A',text:'2个'},{id:'B',text:'3个'},{id:'C',text:'4个'}],answer:'C',explanation:'长方形的四个角都是直角。',source:'local-practice'},
 {id:'hours',prompt:'通常一天有多少个小时？',options:[{id:'A',text:'12小时'},{id:'B',text:'24小时'},{id:'C',text:'48小时'}],answer:'B',explanation:'我们使用的一天分为24个小时。',source:'local-practice'},
 {id:'triangle',prompt:'三角形有几条边？',options:[{id:'A',text:'3条'},{id:'B',text:'4条'}],answer:'A',explanation:'三角形由三条线段围成。',source:'local-practice'},
 {id:'seasons',prompt:'春、夏、秋、冬合起来称作什么？',options:[{id:'A',text:'四季'},{id:'B',text:'四方'},{id:'C',text:'四周'}],answer:'A',explanation:'春、夏、秋、冬合称四季。',source:'local-practice'},
 {id:'multiply',prompt:'每排6张卡片，摆成2排，一共有多少张？',options:[{id:'A',text:'8张'},{id:'B',text:'12张'},{id:'C',text:'16张'}],answer:'B',explanation:'6×2＝12，一共有12张。',source:'local-practice'},
 {id:'directions',prompt:'与东方相对的方向是：',options:[{id:'A',text:'南方'},{id:'B',text:'北方'},{id:'C',text:'西方'}],answer:'C',explanation:'东方与西方相对，南方与北方相对。',source:'local-practice'}
].map(q=>Object.freeze({...q,options:Object.freeze(q.options.map(o=>Object.freeze(o)))})));
export function knowledgeDay(time){if(!Number.isSafeInteger(time)||time<0||!Number.isFinite(new Date(time+8*3600000).getTime()))throw new RangeError('invalid knowledge time');return new Date(time+8*3600000).toISOString().slice(0,10);}
export function knowledgeCatalog(){return {rules:KNOWLEDGE_RULES,questionCount:KNOWLEDGE_QUESTIONS.length};}
