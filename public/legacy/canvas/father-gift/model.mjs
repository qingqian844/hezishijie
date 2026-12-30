// 原攻略只给出故事脉络，地点沿用常驻角色。对白、追脚印和线索选择由本机补写。
export const pages=[
  ['listen',null,'不见了的礼物','小幽灵','我一直舍不得穿的那双袜子，想在父亲节送给最爱的人。可我打开礼物盒，里面空空的……','我来帮你找'],
  ['guests',['pandaGod','cheeseMouse'],'谁来过飞船？','小幽灵','Panda 神送糖果来过。对啦，跟着他的那个小家伙，胡须上还沾着奶酪屑呢！','记下来客'],
  ['cheese','12832','带上哪样线索？','小幽灵','谁最喜欢吃奶酪？你带一点儿去问问 Panda 神，说不定他能找到那个小家伙。','拿一块奶酪'],
  ['ask','12832','请 Panda 神帮忙','Panda 神','奶酪鼠那天确实跟着我。你带了它喜欢的东西吗？让我来找它！','出示奶酪'],
  ['tracks',[1,2,3],'沿着脚印找一找','Panda 神','瞧，地板上有一串小脚印！跟着我，从第一对脚印开始，看看它躲在哪里。','请 Panda 神去找它'],
  ['mistake','sock','这顶“帽子”不对劲','奶酪鼠','Panda 神找到我啦！那顶长长的软帽子是我拿的。我还奇怪，怎么有两顶一模一样的？','说清这场误会'],
  ['return','pair','送还一双袜子','奶酪鼠','原来那是小幽灵珍藏的礼物。对不起，没有先问过你。现在把它们还给你。','把袜子交给小幽灵'],
  ['forgive',null,'听听小幽灵的回答','小幽灵','袜子都回来了，一只也没少。奶酪鼠，来，坐到我身边吧！','听他说完']
];
export const actors={
  lonelyGhost:{person:'小幽灵',location:'可乐飞船',scene:'colaShip'},
  pandaGod:{person:'Panda 神',location:'魔法树屋',scene:'treeHouse'}
};
export const whereabouts=i=>i>=3&&i<=5?'pandaGod':'lonelyGhost';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const goodId=id=>typeof id==='string'&&/^[-a-zA-Z0-9_]{12,80}$/.test(id);
const matches=(row,i,account)=>row&&row.step===i&&row.action===pages[i][0]&&eq(row.pick,pages[i][1])&&
  row.account===account&&row.scene===actors[whereabouts(i)].scene&&Number.isSafeInteger(row.server)&&row.server>0&&
  Number.isSafeInteger(row.at)&&row.at>0&&goodId(row.requestId);
export function validPending(p,account){
  return !!p&&p.account===account&&goodId(p.requestId)&&Number.isInteger(p.step)&&p.step>=0&&p.step<pages.length&&
    Number.isInteger(p.server)&&p.server>0&&p.scene===actors[whereabouts(p.step)].scene;
}
export function verify(packet,actor,pending){
  const s=packet?.story,i=s?.step,history=s?.history;
  if(!actor||!s||s.account!==actor.account||s.scene!==actor.scene||s.server!==actor.server||
    !Number.isInteger(i)||i<0||i>pages.length||s.done!==(i===pages.length)||
    ![null,'8','blackHole','here'].includes(s.via)||(s.via==='here')!==(s.scene==='colaShip')||
    s.cheese!==(i>=3?'12832':null)||s.socks!==(i>=7?'returned':i>=6?'mouse':null)||
    typeof s.ticket!=='string'||!/^[0-9a-f]{32}$/.test(s.ticket)||
    !Array.isArray(history)||history.length!==i||!history.every((row,n)=>matches(row,n,s.account))||
    new Set(history.map(row=>row.requestId)).size!==i)return false;
  if(!pending)return !packet.receipt;
  if(!validPending(pending,s.account)||pending.step>=i||typeof packet.replayed!=='boolean')return false;
  const row=history[pending.step],r=packet.receipt;
  return matches(r,pending.step,s.account)&&r.requestId===pending.requestId&&r.requestId===row.requestId&&
    r.at===row.at&&r.server===row.server&&r.server===pending.server&&r.scene===pending.scene;
}
export function select(step,selection,key){
  const nope=hint=>({selection:[],hint});
  if(step===1){
    if(!pages[1][1].includes(key))return nope('那是来客带的礼物。选出一起来的两位朋友吧。');
    const next=pages[1][1].filter(k=>k===key?!selection.includes(k):selection.includes(k));
    return {selection:next,hint:next.length===2?'来客都找齐了！':'请点选两位来客。'};
  }
  if(step===4)return key!==selection.length+1?nope('脚印连不上了，试试从头按 1、2、3 找。'):
    {selection:[...selection,key],hint:key===3?'一对圆耳朵从后面探了出来！':'还有脚印，接着找。'};
  if(![2,5].includes(step)||key!==pages[step][1])
    return nope(step===2?'奶酪鼠最喜欢吃什么？':'想想看，什么东西一穿就是一双？');
  return {selection:[key],hint:step===2?'只收进这本手记，背包物品照旧。':'是袜子呀！请奶酪鼠一起去归还。'};
}
export function ready(step,selection){
  return [1,2,4,5].includes(step)?eq(selection,[].concat(pages[step][1])):!!pages[step];
}
