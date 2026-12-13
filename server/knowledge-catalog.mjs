// Answers stay in the server module. The public catalog contains only rules.
export const KNOWLEDGE_RULES=Object.freeze({
 rewardCoins:10,durationMs:20000,dailyRewardLimit:20,dailyCoinLimit:200,dayTimezone:'Asia/Shanghai',maxBalance:1_000_000_000,
 sharedScope:'profile-server',rotation:'first-read-after-expiry',winnerRule:'first-committed-correct-answer',
 source:Object.freeze({reward:'episode2-0124/0319-visible-10-coins',andes:'episode1-z02-visible-question',previousWinner:'episode2-0124/0319-visible-previous-fastest-player',duration:'local-reconstruction',dailyLimit:'local-reconstruction',sharedScope:'local-profile-server-rule',rotation:'local-20-second-lazy-rotation',winnerRule:'local-serialized-transaction-rule-for-visible-fastest-player',questionBank:'seven-observed-questions-and-local-practice-questions',originalQuizProtocolRecovered:false})
});
export const KNOWLEDGE_QUESTIONS=Object.freeze([
 {id:'andes',prompt:'世界最长的山脉是：',options:[{id:'A',text:'喜马拉雅山脉'},{id:'B',text:'安第斯山脉'}],answer:'B',explanation:'安第斯山脉是世界最长的陆地山脉。',source:'video-z02'},
 {id:'moon',prompt:'下面哪一个是地球的天然卫星？',options:[{id:'A',text:'太阳'},{id:'B',text:'月球'},{id:'C',text:'火星'}],answer:'B',explanation:'月球是地球的天然卫星。',source:'local-practice'},
 {id:'rectangle',prompt:'一个长方形有几个直角？',options:[{id:'A',text:'2个'},{id:'B',text:'3个'},{id:'C',text:'4个'}],answer:'C',explanation:'长方形的四个角都是直角。',source:'local-practice'},
 {id:'hours',prompt:'通常一天有多少个小时？',options:[{id:'A',text:'12小时'},{id:'B',text:'24小时'},{id:'C',text:'48小时'}],answer:'B',explanation:'我们使用的一天分为24个小时。',source:'local-practice'},
 {id:'triangle',prompt:'三角形有几条边？',options:[{id:'A',text:'3条'},{id:'B',text:'4条'}],answer:'A',explanation:'三角形由三条线段围成。',source:'local-practice'},
 {id:'seasons',prompt:'春、夏、秋、冬合起来称作什么？',options:[{id:'A',text:'四季'},{id:'B',text:'四方'},{id:'C',text:'四周'}],answer:'A',explanation:'春、夏、秋、冬合称四季。',source:'local-practice'},
 {id:'multiply',prompt:'每排6张卡片，摆成2排，一共有多少张？',options:[{id:'A',text:'8张'},{id:'B',text:'12张'},{id:'C',text:'16张'}],answer:'B',explanation:'6×2＝12，一共有12张。',source:'local-practice'},
 {id:'directions',prompt:'与东方相对的方向是：',options:[{id:'A',text:'南方'},{id:'B',text:'北方'},{id:'C',text:'西方'}],answer:'C',explanation:'东方与西方相对，南方与北方相对。',source:'local-practice'},
 {id:'kunta-king',prompt:'《昆塔：盒子总动员》哪个主角是孩子王？',options:[{id:'A',text:'嘎嘎'},{id:'B',text:'奶泡泡'},{id:'C',text:'菠菜'}],answer:'C',explanation:'孩子王是菠菜。',source:'ep2-02:04'},
 {id:'kunta-friend',prompt:'《昆塔：盒子总动员》哪个主角是跟屁虫？',options:[{id:'A',text:'菠菜'},{id:'B',text:'奶泡泡'},{id:'C',text:'嘎嘎'}],answer:'B',explanation:'总是跟着菠菜的好朋友是奶泡泡。',source:'ep1-31:06'},
 {id:'kunta-composer',prompt:'《昆塔：盒子总动员》电影主题曲作曲是谁？',options:[{id:'A',text:'李栋'},{id:'B',text:'周华健'},{id:'C',text:'李宗盛'}],answer:'B',explanation:'这道题的作曲答案是周华健。',source:'ep2-15:34'},
 {id:'kunta-theme',prompt:'下面哪一个不是《昆塔：盒子总动员》表达的主题？',options:[{id:'A',text:'人不疯狂枉少年'},{id:'B',text:'不可能是不可能的事'},{id:'C',text:'正义不一定战胜邪恶'}],answer:'C',explanation:'应选“正义不一定战胜邪恶”。',source:'ep2-17:04'},
 {id:'kunta-lyrics',prompt:'《昆塔：盒子总动员》主题曲“不可能是不可能的事”作词？',options:[{id:'A',text:'李宗盛'},{id:'B',text:'李栋'},{id:'C',text:'周华健'}],answer:'A',explanation:'主题曲作词是李宗盛。',source:'ep3-16:50'},
 {id:'kunta-season',prompt:'《昆塔：盒子总动员》影院上映时间？',options:[{id:'A',text:'2013年暑假'},{id:'B',text:'2013年8月'},{id:'C',text:'2014年暑假'}],answer:'A',explanation:'老版知识大富翁这道题选“2013年暑假”。',source:'ep3-22:31'},
 ...[
  ['dada-port','从哪儿可以登上哒哒号？','中央车站','码头','精灵小屋','B','在码头租用救生圈，再到登船处上船。'],
  ['dada-gear','登上哒哒号前，要戴上什么？','救生圈','鲨鱼帽','兔耳朵','A','鲨鱼帽只是装扮，登船要戴救生圈。'],
  ['dada-horn','遇到海怪，船员应该一起做什么？','打开背包','去浇水','鸣响汽笛','C','点击汽笛，齐心赶跑海怪。'],
  ['dada-math','救生圈每天租金50盒币，租3天共需多少？','100盒币','150盒币','200盒币','B','50 × 3 = 150。'],
  ['farm-notes','培育七彩音符种子需要哪种种子？','音乐花','棉花','气球草','A','研究所用音乐花种子培育七彩音符种子。'],
  ['farm-music','音乐花成长15分钟，相当于多少秒？','150秒','600秒','900秒','C','15 × 60 = 900。'],
  ['farm-sale','买两颗21盒币的音乐花种子要花多少？','23盒币','42盒币','63盒币','B','21 × 2 = 42。'],
  ['farm-wish','怎样把种子变成可以收获的作物？','存在银行','在空地上播种','放进车库','B','打开农场选种子，到空地播种。'],
  ['stage-piano','欢乐音乐周的钢琴舞台在哪里？','中央车站','银行','邮局','A','点击车站舞台的小琴键来演奏。'],
  ['stage-beats','两小节各有四拍，合起来一共几拍？','两拍','四拍','八拍','C','4 + 4 = 8。'],
  ['stage-walls','哪款家装的墙面上画着钢琴键？','蓝色海洋','音乐天堂','春意浓浓','B','音乐天堂有一整排黑白琴键。'],
  ['stage-gifts','歌舞城里哪件乐器可以敲响？','架子鼓','黑板','时钟','A','点架子鼓后，别忘了拾取舞台奖励。'],
  ['home-price','蓝色海洋售价900盒币，1000盒币买一份还剩多少？','10盒币','90盒币','100盒币','C','1000 − 900 = 100。'],
  ['home-renew','还剩4天的夏日星空再续期30天，合计几天？','34天','26天','30天','A','没到期时，续期会接着剩余天数累加。'],
  ['home-inventory','在哪儿使用已购买的墙面？','好友名单','家具仓库','种子研究所','B','到自己的房间打开家具仓库，选择墙面。'],
  ['handbook-map','想去别的场景，先打开哪一个？','家具仓库','换帽子','地图','C','左下角的地图可以选择目的地。'],
  ['travel-minutes','候船2分钟再航行5分钟，共多少秒？','420秒','360秒','720秒','A','7 × 60 = 420。'],
  ['quiz-points','每次答对得10盒币，连续答对5题可得多少？','15盒币','50盒币','100盒币','B','10 × 5 = 50。']
 ].map(([id,prompt,a,b,c,answer,explanation])=>({id,prompt,options:[{id:'A',text:a},{id:'B',text:b},{id:'C',text:c}],answer,explanation,source:'local-practice'}))
].map(q=>Object.freeze({...q,options:Object.freeze(q.options.map(o=>Object.freeze(o)))})));
export function knowledgeDay(time){if(!Number.isSafeInteger(time)||time<0||!Number.isFinite(new Date(time+8*3600000).getTime()))throw new RangeError('invalid knowledge time');return new Date(time+8*3600000).toISOString().slice(0,10);}
export function knowledgeCatalog(){return {rules:KNOWLEDGE_RULES,questionCount:KNOWLEDGE_QUESTIONS.length};}
