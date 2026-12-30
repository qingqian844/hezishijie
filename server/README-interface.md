# 服务端接口契约

运行环境：Node.js 24。使用内置 `node:http`、`node:sqlite` 和 `node:crypto`，不依赖 Express。服务器入口与实时通信由 `index.mjs` / `realtime.mjs` 负责，本说明描述认证和经济 API。

## 导出接口

```js
import { createStore } from './store.mjs';
import { createApi } from './api.mjs';

const store = createStore({ filename: './data/world.sqlite' });
const handler = createApi({
  store,
  publicOrigin: 'https://游戏域名', // 生产环境设为浏览器看到的完整源，不能带路径
  secureCookies: true,           // HTTPS 部署开启；本地 HTTP 开发关闭
  trustProxy: false,             // 仅确实由可信代理覆盖 X-Forwarded-For 时开启
  onProfile(profile) { /* 可广播 profile 的变化；不能在这里信任客户端余额 */ }
});
// await handler(req,res) -> true 表示响应已处理，false 表示非 /api/ 路径
```

`publicOrigin` 省略时，写操作的 Origin 必须与请求协议和 Host 完全相同。非 GET/HEAD 请求要求 Origin；不提供跨源 CORS。生产 HTTPS 的 `Secure` cookie 默认也会由 `publicOrigin` 推导。

以下 store 方法均同步，返回新解析的对象，不共享可被调用方随意修改的内存 profile：

| 方法 | 返回 / 用途 |
|---|---|
| `getProfile(account)` | `profile` 或 `null` |
| `resolveSession(cookieHeader)` | `{account,sessionId,profile,expiresAt}` 或 `null`；sessionId 是令牌哈希 |
| `getSession(req)` | 从 `req.headers.cookie` 调用 resolveSession |
| `savePosition(account,{server,scene,x,y,direction})` | 持久化并返回新 profile；server 1–120，x -25–1000，y -65–620，direction 0–7 |
| `subscribeSessionRevoked(fn)` | 订阅注销/登录轮换；回调 `{account,sessionId}`，返回取消订阅函数 |
| `resetPassword(account,passwordHash)` | 管理员内部接口；更新哈希、撤销全部会话和未结算票据，返回 `{account,revokedSessions}` |
| `getSave(account,slot)` / `setSave(account,slot,data)` | 本账号游戏存档 |
| `purchase(account,itemId)` | 原子购买，返回 `{profile,item}` |
| `bank(account,action,amount)` | 原子存取，返回 profile |
| `claimGift(account,claim)` | 一次赠礼，返回 `{profile,item}` |
| `startReward(account,gameId)` / `claimReward(account,ticket,score)` | 游戏奖励票据与一次兑现 |
| `close()` | 关闭 SQLite，可重复调用 |

内部认证方法 `createUser({name,passwordHash})`、`findAuth(account)`、`createSession(account)`、`deleteSession(cookieHeader)` 只供服务器使用。`findAuth` 的哈希不得返回客户端。WS 接入应以 resolveSession 的账号为准，不接受客户端自报账号。注销事件可立即关闭连接；过期会话仍需逐消息或周期复核。

## 账号与会话

- `POST /api/register`：`{name,password,confirmPassword?}`；成功 HTTP 201，返回 `{profile}` 并设置 cookie。账号由服务器分配为 7 位数字，随机碰撞会重新分配，不允许客户端指定账号。
- `POST /api/login`：`{account,password}`；account 为 1–9 位数字字符串。成功 HTTP 200，返回 `{profile}`；当前浏览器旧会话轮换，不自动创建账号。
- `GET /api/session`：返回 `{profile}`；未登录或过期 HTTP 401。
- `POST /api/logout`：注销当前会话并清 cookie，返回 `{ok:true}`，允许重复注销。

注册昵称为 2–12 个中文或英文字母；注册密码为 8–72 个字符，保留空格和大小写。登录接受非空密码并实际验证，错误密码返回 401。缺账号/密码时返回 400、`MISSING_CREDENTIALS` 和「请先注册账号并设置密码」；账号不存在返回 404、`ACCOUNT_NOT_FOUND` 和先注册提示。昵称没有唯一性限制，数字账号具有数据库唯一约束。

密码使用随机 16 字节 salt 的 scrypt（N=32768,r=8,p=1,64 字节输出）及 timingSafeEqual 验证。会话令牌为随机 32 字节，仅其 SHA-256 存入数据库。cookie 为 `box_session`、`HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`，HTTPS 配置另含 Secure。每账号保留最近 10 个会话。

默认 profile：

```json
{
  "account":"服务器分配", "name":"注册昵称", "skin":"lightblue",
  "revision":0,
  "server":1, "scene":"coffee2", "x":512, "y":400, "direction":5,
  "coins":3000, "bankCoins":0, "sound":true, "outfit":{"hat":"default"},
  "inventory":{"caps":[],"transports":[],"items":[],"furniture":[],"photos":[],"gems":[]}
}
```

位置字段在 profile 顶层。储蓄字段为 `bankCoins`，不使用旧演示版 `savings`。

`revision` 是服务器单调递增的角色版本：新账号为 0，旧 JSON 没有该字段时读为 0；每次成功写入 profile（含位置和家具库存）在同一事务内加 1。客户端不能 PATCH revision，也不能借存档或农场/家具请求提交该字段。失败事务不推进已提交版本；赠礼分别推进双方版本。客户端可用它拒绝同一账号乱序到达的旧 profile，避免轮询快照覆盖已成功扣款或发物品的状态。时钟变化不影响版本排序。

## 档案、选服、商城与银行

| 路由 | 请求 | 响应 |
|---|---|---|
| `PATCH /api/profile` | `{sound?:boolean,skin?:白名单颜色,name?:昵称,outfit?:{hat:ID}}` | `{profile}` |
| `GET /api/backpack` | 无参数，仅本人 | `{book}`：真实团队、在线盒龄、公民本级经验、小家/农场/车库等级、当前赛车外观和仍有效的结义称号。`book.stock` 仅读本人农场种子/收获物/道具/合成剂、赛车道具/已解锁装饰、精灵蛋、精灵药品与小家材料（正整数数量，不结算计时器）。库存和未佩戴的称号不公开。 |
| `GET /api/spirits/learning`、`POST /api/spirits/learning/action` | 在自己的精灵小屋 `begin(lesson)` → `step(sessionId,index)` → `finish(sessionId)`；「好好学习」另用 `claim(requestId)` | 课程按账号和课程各一次；任务按账号一次。服务端校验顺序、场景和时长，钱包、药品、回执同事务。只读查询不发奖。 |
| `GET /api/spirits`、`POST /api/spirits/action` | `spirits.medicines` 只读库存；`useMedicine(instanceId,medicineId,expectedRevision)` 或单人 `fightTurn(fightId,expectedTurn,move:"medicine",medicineId)` | 背包按本人资料版本、战斗按回合防重。只接受药品 id，不接受客户端效果、数量或战斗结果。 |
| `POST /api/spirits/action` | `prefer(instanceId,preferred:boolean,expectedRevision)` | 仅本人未被占用的随身精灵。返回 `spirits.preferred`（实例号或 null），与跟随独立。禁止取消别只精灵的首选，寄养或放生时自动清除。 |
| `POST /api/spirits/action` | `changeSkill(instanceId,skillId,expectedRevision)`，`skillId` 为 `element` 或 `quick` | 本人随身且空闲才可切换，每次变更 500 盒币；重复装备、旧版本及余额不足不扣款。本人 `spirits.quickSpirits` 列出使用轻招的实例。单人开战时按 `catalog.soloBooks` 锁定招式，回合仍发送 `move:"element"`，不传费用、威力或结果。 |
| `PATCH /api/backpack/title` | `{groupId, equipped:boolean}`（结义）或 `{id:"athlete",equipped:boolean}`（冠军）。二者互斥 | `{profile}`。服务器核对本人有效结义成员及授予记录，或本人的冠军礼收据；只改自己的佩戴状态。同场玩家与名片仅见佩戴中的文字。 |
| `GET /api/station/interactions` | 无；登录后读取 | `{profile,station,serverTime}`。角色位于 7 时返回湿地规则与四项漂流瓶动作，其他地点沿用车站规则。按服务端档案计算距离、冷却、可用性，不发材料。 |
| `POST /api/station/interactions` | `{version,targetId,action,requestId}`，版本和目标取自上面的响应，编号为 UUID | 需在对应地点由服务器确认走到 64 像素内。湿地 `local-wetland-bottle-v1`：`wetland-pray/study/ask/bless`（每个目标均带 wetland- 前缀，action 不带）。回传物品回执、重放标记与更新后的状态；两处共用编号空间和 UTC 每日 20 次上限，湿地不调用 1018 任务钩子。 |
| `POST /api/station` | `{server:1..120}` | `{profile}` |
| `GET /api/catalog` | 无；公开 | `items`（装扮、载具等）、`magicItems`（魔法与火球，含 `currency`、`price`，整包有 `packSize`）、`mallPoints`（`awards` 为每单赠分，`exhibits` 只能翻阅，不是商品）、奖励规则及外观资料 |
| `GET /api/box-crystals` | 当前账号 | `profile,boxCrystals`。其中 `balance` 为盒晶，`mallPoints` 为商城积分，由服务器按已结算标星商品回执汇总，两者不能互换。 |
| `POST /api/box-crystals/exchange` | `{requestId,quantity,coinsPerCrystal:1000}`，数量为要换入的盒晶 | 兑换本身不赠商城积分。原单回放使用原汇率。 |
| `POST /api/shop/purchase` | 普通盒币装扮 `{itemId}`，盒晶装扮另带 `requestId,currency,price`。魔法道具须传 `{itemId,requestId,currency,price,quantity}`，新请求用 UUID；`coins` 买 1–99 件，`crystals` 买一包（quantity=1）。 | `{profile,item}`；盒币魔法附 `receipt.coinsSpent`；盒晶商品附 `boxCrystals,receipt`，标星商品有 `receipt.mallPointsAwarded`，魔法包另有 `receipt.units` 表示实际件数。原单重试返回当前资料和原回执，不重复发货。 |
| `POST /api/bank` | `{action:"deposit"或"withdraw",amount:正整数}` | `{profile}` |
| `POST /api/claims` | `{claim:"baozi"}` 等场景礼物；游戏服不再用 police 领取职业帽 | `{profile,item}` |
| `GET /api/professions` | 本人职业进度和活力，服务器时间为毫秒 | `professions.vitality` 含 value、max、perLesson、recoveryMs、nextAt（满时为 null）、resetAt。每天北京时间 0 点补至 20，未满每 180 秒加 1。当前进度 prepaid 为真时，当天重开未学完的同一小节不再扣点。 |
| `POST /api/professions/action` | `{action:"start",courseId}` 每节首次开课用 1 点活力，不扣盒币。 | 活力不足返回 409 VITALITY_LOW。继续、重放、重答和结算不额外扣，不能传入客户端活力或时间。 |
| `POST /api/professions/action` | 本人主动确认 `{action:"refill",ticket,currency:"crystals",price:1,requestId}`，ticket、price 和缺少的点数见 `professions.vitality.refill`（满时 null）。 | 本地补满价 1 盒晶；随活力变化报价失效，学习中不可买。重复请求使用同一 UUID，返回原 receipt 和最新 boxCrystals，不给商城积分。只读 `professions.citizen.daily` 为今日结课运动、智趣、关爱三项（本地展示口径，各封顶 5）。 |
| `POST /api/professions/action` | 本地实习：`{action:"start",courseId}` 后 `{action:"finish",sessionId,choice}`，仅目录中 practice=true 要求从 0 开始的整数选项 | 错答返回 practiceCorrect=false，原题可再试；答对返回 outcome.choice、why 和 receiptId。同一题同答案重试不重复发奖。当前账号学完一整步后私有课程进度才返回 review。 |
| `POST /api/professions/action` | `{action:"claimHat",hatId:"10318"}` 等职业帽，编号、前置课程见 `GET /api/professions/catalog` 的 hats | `{profile,professions,hat,receiptId}`，重试同一回执返回 replayed；已有旧物只返回 alreadyOwned，不发新物 |
| `GET /api/festival` | 当前会话已连接新春广场，存档位置与分服须一致 | `{profile,festival}`：chapters 各步选择、进度与 ticket；hats 各款解锁、拥有、托管和已领状态 |
| `POST /api/festival/action` | `{action:"finish",ticket,requestId,selection}` 选项下标数组，或 `{action:"claimHat",ticket,requestId,hatId}` 领帽；每次新操作用新 UUID，重试用原值 | 同上，另有 `receipt,replayed`。按账号保存，答错不点灯，已点亮步骤可重玩，不重复发放 |
| `POST /api/hat-skills/action` | `{action:"show",target,hatId}` 访问同服同场已佩戴对应盒帽的在线伙伴；作答改为 `action:"answer"` 并加 `round,choice`（从 0 开始的下标） | 展示给出题目、选项、材料、今日是否领过和轮次；答题返回 `correct,feedback`，正确另有 `profile,material,receiptId`；福气小棉袄另有 `more`，为真可重新 show 拜年补齐其余玩具。每人每种材料北京时间每日一份，已领返回相同收据并标记 `replayed` |

不允许 PATCH 账号、盒币、存款或背包。帽子 default 可卸下，其余须在本人 caps/transports 中拥有。声音只接受 boolean。未知字段直接拒绝，不静默采用。

catalog 商品来自原商城 `public/legacy/canvas/mall/item.js` 的 20 条价格，服务器 `catalog.mjs` 为扣款依据。`item.type` 是数字 0/2（帽子/交通工具），`category` 为 caps/transports。客户端价格、余额或库存参数都不接受。购买扣款和发物品在同一 `BEGIN IMMEDIATE` 事务中；重复购买返回 409、`ALREADY_OWNED`。银行在同一事务内维护盒币与储蓄总和，余额不足返回 409、`INSUFFICIENT_FUNDS`。

赠礼 baozi 发包子帽。仅显式启用 legacyQuayGifts 的独立兼容模式保留 police 旧应答；游戏服以原配置编号 10318 显示“小帮工”，不改旧记录。数据库 `(account,claim)` 唯一，一份礼物只领一次，重复返回 409、`ALREADY_CLAIMED`。

## 游戏结算

1. `POST /api/rewards/start {gameId}` → `{ticket,gameId,minDurationMs,expiresAt,profile}`。票据 1 小时过期；同游戏的新票据替代未结算旧票据。弹珠机此时按原规则扣 20 盒币入场费。
2. `POST /api/rewards/claim {ticket,score}` → `{profile,reward:{coins,items}}`。只接受本账号的票据、整数成绩、该游戏白名单分数范围和最低用时；票据最多兑现一次。
3. 以返回的 profile 和 reward 更新界面，不能再将旧客户端计算值叠加。

当前规则可从 GET catalog 的 rewardRules 获取。主要换算：挖宝 `floor(score/100)`；人工降雨 `floor(score/50)`；怀旧接包子 `round(score/20)`；赛特魔球 `floor(score/20)`；24 点由牌桌判定正确后内部按 score=1 得 10，不再接收客户端报分；俄罗斯方块 score=消行数，每行 2；五子棋 score 仅允许 10/3/1，分别对应胜/和/负。弹珠机接受原客户端结算值 0–60 并封顶 60。其他旧游戏桥须按对应 rule 的 divisor 换算，不能直接提交任意 coins。

资格奖励：driving_license（score=5、至少 15 秒）发驾驶证；assemble_no7（集齐零件、score=6、至少 5 秒）发银河七号。已拥有的资格物品不重复发放。采矿使用独立的 `GET /api/mining`、`POST /api/mining/action`、`POST /api/mining/recycle`，不再走 dig_mine 票据；无每日矿物份数上限，矿石背包容量 2000。物品数据结构：caps `[id,name,0,"Infinity"]`，items `[name,id]`，gems `[id,name]`。reward.items 中为 `{category,id,name}`。

每日总游戏盒币上限 5000（UTC 日界）。服务端执行票据归属、时长、分数上限、每日上限、幂等和钱包事务；**客户端仍负责小游戏模拟，不能据此宣称已完整反作弊**。原始成绩可以被改动的风险仍存在，联网竞技游戏应进一步采用服务器判定胜负。

## 咖啡馆 · 24 点（game_805 / app_309）

- 仅当前登录会话在线且存档和房间都在同服咖啡馆时，`GET /api/point24` 返回本人牌桌、服务器时间、当题时限、单局最高分、今日积分和本服前十。榜单只含昵称、分数、解决题数与本人标记，双向屏蔽；不读取浏览器本机纪录。
- `POST /api/point24/action`：`{action,requestId}`，发牌 `deal`；`swap` 换牌、`finish` 结束和 `answer` 作答还须带当前 `round`（题目标识）。作答再带 `tokens`：数值 0–3 各指对应牌序一次，字符串只允许四则符号和括号。相同重试只重放最后一张收据，旧题失效。服务器只接受 5–90 秒（不含 90）内经核对的正确算式，共用奖励、钱包和任务事务。停止用通用奖励接口给 24 点开票或报分。
- 每题 90 秒，换牌保留原截止时间；当题内关页重进可续，离开咖啡馆或换服作废。按服务器剩余时长大于 40 秒、大于 20 秒或其余计 15、10、5 分；每日榜按北京时间、当日累计积分、先达到者在前。盒币仍遵守上述共享额度和 UTC 日界。

## 歌舞城演奏（WebSocket）

同服同场发送 `music-note {key,split:true}`（仅 ballRoom 的 drums、stereo）。旁人只收到音符；本人按乐器取得 `music-drop {key,id,delay,lifetime,split:true,fall}`，时长单位毫秒。演奏结束先发 `music-collect {id,part:"fitness"}`，收到成功的 `music-result` 后可独立拾取 `part:"coins"`、`part:"honor"`。每部分仅可领取一次；每日次数与间隔仅在首步扣减。切图、掉线和超时使未领部分失效。旧客户端不传 split 和 part 时仍使用原合并奖励。中央车站的键盘等乐器只同步声音。

## 游戏存档

`GET /api/saves/:slot` → `{data,updatedAt}`；没有存档时 data 为 null。

`PUT /api/saves/:slot {data}` → `{data,updatedAt}`。slot 白名单：yinwei、sokoban、park_car、24point、jiaozi、supperzzle、tetris、zuma。每份 JSON 最大 64 KB、嵌套最多 30 层；递归拒绝 account/password/token/session/inventory/coin/coins/bankCoins/savings 等权威字段，存档不会回写 profile。

旧 moodnote 仅保留读取，写入返回 409；心情面包改用全服共享的 `GET /api/mood-bread` 和 `POST /api/mood-bread/action`。`scope=all`（默认）、`today`、`mine` 分别读取全服、北京时间当日、当前登录者发布的公开面包，分页游标不能跨范围混用。个人页不会发布聊天或改变可见范围；“带入聊天草稿”只在本机复制，仍须手动发布。

## 唛唛名单

`GET /api/friends` 返回 `{friends,incoming,outgoing,blocks,revision,limit,teamChat}`。好友上限 500，待处理申请上限仍为 200。仅好友带在线状态。已入堂时 `teamChat` 为当前堂的 `{id,name,unread}`，否则为 `null`。未读数独立于好友版本；查看名单不取消息、不更新已读位置。唛群点击后用原有堂群聊接口再次验证成员资格及堂号。

同意申请后仅向在线申请人的 `social-changed` 增加 `accepted:{peer,requestId,since}`。发送前再次核对会话和当前关系；客户端刷新名单并匹配好友和建交时间后才显示提醒，不按上线或列表差异猜测，也不补发离线通知。拒绝、取消、重复提交、移除不产生同意事件。

`GET /api/players/:account/public` 仅本人及已同意好友额外可见 `user.progress.playAge`（与公民背包的 `age` 同源：等级、距升级整小时、规则名）。兼容原 `boxAge` 字段；名片中的勋章页只消费已有的公民和职业公开字段。

## 农场与家具

历史录屏确认播种、浇水、阳光照料、收获、出售与家具仓库/赠礼的可见玩法，但不提供完整成长和经济数值。`life-catalog.mjs` 使用恢复配置中的农作物 ID/名称和家具 ID/名称/价格；成长周期、产量、等级、资源补充、摆放边界为本次本地重建规则，目录以 `rules.reconstructed:true` 明示。它们不属于通用客户端存档，全部由 `life-store.mjs` 在 SQLite 事务内维护。

| 路由 | 请求 | 响应 |
|---|---|---|
| GET /api/farm/flip | 无参数 | 仅本人农场九宫格，上海日、免费/付费下一轮、最新翻牌回执、额外机会与独立盒晶钱包。 |
| POST /api/farm/flip/reveal | `cardIndex` 0–8、`requestId`；仅付费轮还要带当前 `chanceId` | 服务端发两颗种子。只传免费轮参数不能消耗已付费的机会。 |
| POST /api/farm/flip/chance | `requestId`（新 UUID）、`afterId`（当前已用尽的翻牌回执 ID）、`currency: "boxCrystals"`、`price: 8` | 同一轮最多购买一次。使用盒晶商城账本；不扣盒币或魔法水晶，不直接发种子。已买未用的机会跨天保留，新一天先用免费轮。相同请求重试返回原购买记录和当前九宫格。 |
| `GET /api/life/catalog` | 无；公开 | `{crops,furniture,rules}` |
| `GET /api/farm` | 可选 `?owner=真实账号` | `{farm,serverTime,profile,readOnly}` |
| `POST /api/farm/action` | `{action,cropId?,plot?,quantity?}` | `{farm,serverTime,profile,message,...操作结果}` |
| `GET /api/home` | 可选 `?owner=真实账号` | `{home,serverTime,profile,readOnly}` |
| `POST /api/home/action` | `{action,itemId?,quantity?,placementId?,x?,y?,rotation?,room?}` | `{home,serverTime,profile,message,placement?}` |
| `GET /api/life/users` | `?account=真实账号` | `{user:{account,name}}`，只公开身份 |
| `POST /api/home/gift` | `{recipient,itemId,quantity?,message?}` | `{home,profile,gift,serverTime,message}` |
| `GET /api/home/inbox` | 无 | `{gifts,serverTime}`，只返回本账号收到的礼物 |
| `POST /api/home/inbox/read` | `{id}` | `{gift,serverTime}`，重复标记保持原 readAt |

所有私人数据接口要求会话；写接口沿用 Origin、字段白名单和限流。`owner` 只存在于 GET 查询；操作永远作用于鉴权账号，客户端不能写另一个人的农场、家具、余额或库存。拜访只读，不恢复未经证实的偷菜/帮助权限。

农场初始 1 级、4 个种植盆，上限 12 盆。`nextPlot` 给出下个盆的编号、所需等级和费用，`openPlot {plot,bed}` 在 20 个草地位置中选一个空位，达到等级且支付成功后追加；旧农场保留之前已解锁的盆与在种作物。判成熟使用服务端时间，已存的完整生长规则、照料标志和成熟时间不因目录更新而改写。资源、播种限制与价格见目录和本人农场。买种、单品出售数量 1–99，单种库存上限 9999。

`sell {cropId,quantity,quoteHash,requestId}` 使用自家 `farm.saleAllQuote.quoteHash` 核对库存及单价。成功返回 `receiptId,quoteHash,requestId,replayed,sale:{cropId,quantity,coins}` 和当前农场、档案。超时复用同一笔编号、明细和报价，服务端先查回执、后核当前报价；换参数重用编号或新单报价失效均拒绝。旧版不带两个字段的 sell 调用仍兼容；不要拿旧协议重试新订单。`sellAll {quoteHash,requestId}` 仍单独核对整仓交易。

新增真实收购`GET/POST /api/farm/deliveries`，POST为`{orderId,batches,requestId}`：小妞棉花50×2币，食神奶奶草莓40×4币，服务端校验本人农场和库存、原子转账并加商户好感，持久编号防重复成交。`farm`带九项顺序`tasks`、`sunDrops`和植物`needsWater/needsSun`，`farm/action`支持`claimTask {taskId}`、`collectSun {dropId}`、`buyWater {quantity,requestId}`。第七项`local-farm-sun-missing`按真实`sun {plot}`照料回执完成，ad18确认奖励EXP12/50币；第八项`local-farm-collect-crystals`为`action:collectCrystal/target:5/progressMode:careReceipts`，只当前阶段本人真实water/sun晶体+1回执累计，消费不减、旧余额不回填，没有新的collectCrystal客户端动作。二者达标后`ready/canClaim:true`，真实claimTask一次付EXP20/70币（第八项）或12/50币（第七项），第一集 56:17–56:18 拍到第七项实际加款，第八项仅有预览。「阳光灿烂」完成拾取后可领 4 经验、20 盒币，保留旧号直接进入下一任务的能力。第九项「新品上架」仅计第八项交付后本人在自家农场的多产土豆种子购买回执（seed-e2-potato-multi，2 瓶），领 30 经验、100 盒币。缺阳光计时与阶段开始时点仍有重建标记，客户端不能提交缺阳光状态、计数、奖励或另一所有者。

自家农场另有 `farm.challengeTasks`，未开启时为 []，访客不返回此字段。目录为 `farmChallenges`。沿用上面的 `claimTask`；两个任务板的进度及领取顺序互不阻塞。第一集 LV 8 同时出现两个图标，解锁等级未拍到，本地按水稻最低购买等级 LV 6 开启。每份服务器确认的落地阳光同时检查两边的任务，重放不重复计数。十份后领「阳光普照（一）」20 经验、50 盒币，之后才分别计算「大丰收（一）」的水稻和草莓（`goals[].cropId/current/target`，每种收四棵，每次成熟收获计一棵，不读库存和产量），两项都达标才可领 30 经验、100 盒币。老库升级保留原领取记录，进阶任务不追溯已有余额。

第一集 37:12 可见 40 阳光、38 水。客户端按服务端下发的具体落点移动并等待位置确认。轮换落点、45 秒最短间隔、120 秒有效期、UTC 每天至多拾取 20 次、资源存储上限 99 为本地参数。免费恢复仍每 180 秒最多各加 1，到 `resourceRegenMax`（12）停止，不能冲掉购买或拾取的超额部分。见[录像路线](../docs/video-restoration.md)。

`farm` 带 `owner:{account,name}`、level/xp/levelStartXp/nextLevelXp、水/阳光、seeds/produce，以及 0–11 编号 plots。每块田返回 unlocked/unlockLevel、cropId、plantedAt/readyAt、watered/sunned、ready、progress 和 stage（0 幼苗、1 生长、2 成熟）。`serverTime` 供客户端校准倒计时，不能作为提交成熟的依据。长期离线不会丢失已种作物。

家具初始真实库存为空。购买以恢复目录的服务器价格扣款，并按旧背包 `[id,name,0,"Infinity"]` 结构每件保存一行。`home.inventory` 汇总 `{itemId,owned,available}`；已摆放的量从 available 扣除。placement 为 `{id,itemId,x,y,rotation,room}`，x/y 是家具底部中央的舞台锚点，范围 x=80–930、y=260–540；朝向仅 0/180。支持 mushroom1/garden1/bear1/strawberry1 四个房间，默认 mushroom1；仓库总计最多 200 件、每房最多 32 件。buy/place/move/store 分别为购买/摆放/移动或转向/收回，保存与每次操作同时完成。

跳蚤市场分区图内，`GET /api/flea/grid?shop=gear` 按当前账号所在服只读查询在售货物。shop 取 gear（caps、transports）、props（items、gems）、room（furniture）。可选 category（对应分类或 all）、sort（price 单价升序 / new 新上架）、page（从 1 开始，每页 8 项）及 q（最多 24 字的商品名或编号片段）。不传摊主资料、背包、交易凭据；不记任务进度，不接受跨服参数。选中商品需要真实到厅，按原流程打开摊位、核对当前库存与价格、二次确认购买。

房主在自家房间内读取的 `home.market` 提供租金、时段、单价上限与个人 `stall`（未租为 null，不向访客返回）。`POST /api/home/action` 的 `sellFurniture` 分支接收 `{action,room,itemId,placementId?,stallId,zone,unitPrice,expectedVersion,requestId}`，其中 `expectedVersion` 取自 `market.stall.version`。不带摆放编号只上架空闲家具一件，带编号只收回该房间的指定件。校验同服本人摊位，使用跳蚤市场原有的货架、托管、价格限制和交易结算，不写入进厅回执。成功返回 `homeListing`、最新房间与角色；重复同票同单只读取回执。若号厅版本已变化，按 `FLEA_STALE` 刷新房间再确认。

赠礼在一个 `BEGIN IMMEDIATE` 内检查真实收件人、双方容量与可用量，扣发送方库存并立即入接收方库存，同时保存寄语和礼物记录；不是点收件后再发物品。不能赠送摆放中占用的量，寄语最多 120 字，不接受控制字符。收件箱只更改阅读状态，不能反复领取。变更同时通过 onProfile 通知双方；接收方完整 profile 只用于服务器通知，不返回给发送方。

`tests/life-api.test.mjs` 覆盖 HTTP 身份/Origin/伪造字段、服务端时间成长、资源耗尽/恢复、成熟前与重复收获、经验解锁、真实拜访、房间和摆放归属、并发原子赠礼、满仓/余额边界回滚、收件阅读幂等，以及 SQLite 关闭重开保留作物/摆放/礼物。

## 运行和验证边界

数据库启用 WAL、foreign_keys 与 5 秒 busy timeout；将 DB 存在静态网站目录外，并由宿主保留该文件与 WAL。API 错误统一 `{code,message}`；未知路由 404，不支持的方法 405。认证按 IP 与 IP+账号限速，桶按时间过期、Map 最多 10000 项；不默认信任代理头。密码哈希并发工作有队列上限。

`node --test tests/server-api.test.mjs` 覆盖真实 HTTP 与 SQLite：盐哈希/凭证、会话轮换注销、Origin 与字段越权、关闭重开存档、账号碰撞、并发购买/银行守恒、奖励票据归属/时间/重放、一次赠礼和限速。结果记录在 `evidence/server-api-test.txt`。

`tests/server-online.test.mjs` 启动真实 `createGameServer`，验证认证页的编码/目录路径、静态文件边界/MIME/Range、HTTP 会话与 WebSocket 互通、注销断线、完整服务关闭再启动后的持久化，以及独立管理员 CLI 撤销在线会话。`npm run test:online` 使用显式测试路径，统一结果记录在 `evidence/online-integration-test.txt`。

管理员使用 `npm run admin:reset-password -- --account 数字账号`；密码在终端隐藏输入并二次确认。无 TTY 时仅从 stdin 读取一行，拒绝命令行密码参数。可用 `DATA_FILE` 或 `--data-file` 指定已存在的数据库，不会创建空库。重置保留角色与余额；同进程监听立即失效，独立 CLI 的数据库变更由 WebSocket 最长约 2 秒的复核检测并断线。详细容器命令见 `DEPLOY.md`。

接口与协议测试不等同部署或浏览器验收。Docker 构建、真实 HTTPS 反向代理与公网访问仍需在目标服务器验收。

## 赛车场 · 中级路考（game_803）

- `GET /api/driving` 返回登录玩家的 `profile` 和 `driving: {basic, passed, licensed}`。只允许同一会话在同服赛车场、存档位置一致时读取或提交。
- `POST /api/driving/action` 只接受 `{stage, path}`。例：第一关提交 `{"stage":1,"path":"FFFFRFFFFF"}`。F/B 前进或倒车一格，L/R 原地转向 90°。服务端回放整条轨迹，核对初级证、已过关数、路线、步数、必经点、挡位和终点朝向。按账号和关卡幂等，返回 `replayed` 与 `receipt: {stage, changed}`；只有首次通过最后一关会改变背包并通知玩家。无盒币收支。

## 赛车场 · 小车贴士

- `GET /api/driving/cars` 在中级路考相同的会话、同服、位置条件下返回 `profile`、`driving` 和 `cars: [{id,name,price,speed,owned}]`。查价、预览方向不扣费。
- `POST /api/driving/buy` 只接受 `{id,price,account,server}`；账号和服号核对报价归属，不能替代登录身份。仅 40030–40033，初级证与中级证都要有。由服务端核对价格、余额和容量，再同时扣盒币、写交通工具栏。返回最新展台及 `replayed`、`receipt: {id,cost,changed}`。唯一车重复购买花费 0；未收到回执先查车库。购买不自动换装。

## 铁腕骑士

- 仅登录会话的实时房间和存档都在同服 `raceTrack` 时，`GET /api/knights` 给本人返回 `{profile,suits,lease,minutes,version}`。无租约时 `lease=null`，否则为 `{id,expiresAt}`（毫秒）。`POST /api/knights/action` 只收 `{account,server,id,previous,version}`，编号为字符串，空串表示无装备或归还；返回同样内容及 `changed`。切换保留截止时间，背包卸下不等于归还；旧请求不会重租，重复提交同一变更不重做。历史永久装甲不纳入回收。
- 同场双方通过现有在线连接发 `type:knight`。发起为 `op:invite,target,targetHat`；答应或退出为 `op:accept|cancel,id`；选招为 `op:play,id,turn,move`（slash/charge/guard）。限同服同房、正常会话、已穿戴、未互相屏蔽且不在其他骑士或精灵配对中。对方婉拒后，同一连接对同一人冷却一分钟。船舱、潜水客栈和剧场演出中不可发起。
- 仅双方收到 `phase:invite|play|finished|cancelled|error`；`self` 是己方下标。当前轮只发自己的 `mine` 和对方的 `peerReady`，双方选定后由服务端同时揭晓上一轮 `last`。20 秒邀约、每轮 30 秒，先两分或最多五轮，可平；离场、换装、租期结束或超时均取消，不结算资产。详见场景复原说明，本地规则并非原服计费或胜负协议。

### 旅行照相机

- `GET /api/camera` 返回自己的相册、剩余照相机、当前布景和外观。每页 12 张；原样携带返回的非空 `before` 读更早的一页，不能指定账号。未加入房间可回看，不能拍摄。
- `POST /api/camera/action`：`action=shoot`，`requestId` 重试不变；`account,server,scene,skin,hat` 与本人正在取景的快照一致；`direction` 0–7，`zoom` 1–3，`x` 36–988，`y` 110–604，`frame` 为 `honey/sea/mint`。事务内扣除 1 个 16010 并留存构图，拒绝房间魔法代扣。不存二进制图像、他人外观、聊天或个人小家内容。

### 心情面包可选旅行照

- 发面包 `action=bake` 允许额外传一个 `photoId`，取自本人相册的 `photos[].id`。不接受代传构图、图片或地址，不传仍是普通面包。配图和正文共用一份日额度及审核，同一请求编号不能更换配图；选图、取消和分享不扣照相机。
- 也可用 `drawingId` 配一张画室本人已审核展示的涂鸦，与 `photoId` 二选一。配图列表 `GET /api/mood-bread/drawings` 仅返回本人已展示的 `drawings[{id,lines}]`。有可见涂鸦的面包仅标注 `drawing:true`；点开时 `GET /api/mood-bread/drawing?postId=正整数` 返回 `account`（当前查看者）、`postId` 和 `lines`。不受理作品号直读；屏蔽任一方、撤文、撤画或退回后不再提供笔迹。不另计画室任务。
- 仅可见的旅行照面包有 `photo`：`scene,skin,hat,x,y,direction,zoom,frame,date`（拍摄日，北京时间），没有相册编号、访问凭据、精确拍摄时间或其他相片。图片由客户端使用游戏资源还原。

### 新春广场 · 跑跑小红包

- `GET /api/red-run`：当前本人、房间、分服和北京时间对应的 `race`，含当日是否得奖、库存和可用票据。跑道仅在新春广场；拆红包在各地背包。此处红包是游戏道具 16012，与小家拜访压岁钱分开。
- `POST /api/red-run/action`：`action=finish,requestId,ticket,lanes`，每步选道 0–2；服务端按当日跑道从中道复跑。或 `action=open,requestId,ticket`（使用 `race.seal`），每次只拆一份。操作回传最新资料与收据；成功变更后相同请求重试不会重复发奖、扣包或入账。

### 密道 · 密语行动

- `GET /api/whisper`：黑色密码箱或背包的行动地图进入。返回本人最新资料与 `camp`（同场票据、地图/魔法球持有状态、按关卡顺序的三位密语和开箱状态）。未领取地图只在密道开放，船上和潜水舱内均不开放。
- `POST /api/whisper/action`：携带 `ticket,requestId`。取图 `action=map`，过关 `action=solve,id,moves`，开箱 `action=unlock,code`。三个关卡号分别是字符串 206、303、704，方向字符 udlr，最多 64 步，逐步回放确认通关；三位口令始终是字符串。各步骤按账号保存首个成功收据，复练不重复发奖，未通关或背包满不记录成功。魔法球由七大大的旧货铺另行确认回收。

#### 行动装备

- `camp.gear` 含已持有的非临时盒帽、特别装备资格、领用记录版本与当前临时队帽到期时间。行动地图中点「行动装备」，`action=gear,hatId,version,previous`（同样带票据和请求编号）：10193 红卫队帽，10194 蓝卫队帽，空字符串归还，10066 为开箱后可领的永久特别装备。`previous` 是当前借用的队帽编号或空字符串。领取确认后会穿戴；本地重温免费领用半小时、换队不续时、开箱特装仅一次；普通背包卸下不等于归还。

### 捕捉记忆
- `GET /api/memory`：当前会话的记忆收集器、足迹、今日记录及本站前十，仅返回昵称、数量与是否本人。双向屏蔽生效。已戴收集器且位于今日未收集的地点时，才返回本轮画面顺序。
- `POST /api/memory/action`：`action=borrow|equip|buy|catch` 与 `ticket,requestId`，仅 catch 带 `order`（整数数组）。不接收自选目的地、价格或奖励。每人最多五个地点记录和一张最新收据。首次集齐五地发卡；重试同一请求不重复发放。兑换沿用荣誉墙 claim/50008，校验、扣卡与写入勋章同一事务。

### 小家留言板
- 房主在自家访客簿的 `GET /api/home/visitors?page=1&activityPage=1&messagePage=1` 读取右页，留言每页四条，独立于头像与动态。省略 messagePage 保持旧客户端空页协议。
- 好友到达对方院子后可访问 `GET /api/home/notes?owner=房主盒号&page=1`，只读取本人写给该房主的留言与该部分条数。不能读取来访名单或其他人的内容。
- `POST /api/home/notes/action` 传 owner、scene、server 及 action。post 另传 requestId、text，remove 另传 id（作者撤回或房主移除）。当前会话、房间、好友关系由服务端核对；新留言随审核队列一起写入，解除关系时清空正文，重新加好友不恢复。1～48 字、同日同房主不重贴现存留言、按上海日历每天最多发 20 条为本地规则。无奖励。
- `home-notes-changed` 仅通知接收端本人重新读取，不广播作者、正文或房主。

### 中央车站小交警
- `GET /api/medals` 返回荣誉墙和个人背包。在中央车站 `POST /api/medals/action`，用本次 ticket、requestId 和 id=10035，signup 交三道文明岗答案、领专属小红旗，uniform 单独佩戴。报名无需填写个人资料。小红旗不可摆摊出售，佩戴时不接受他人的定向魔法。
- 车站 `/ws` 用 type=traffic，消息和时间规则同下，独立于四地轮值。只允许使用本场的向导、双旗、分享榜和求救信路牌。任意在场玩家均可问路，接班和达标必须戴旗，摘旗交班。领取 50015 后才允许在装扮中保存 56004。不授予管理权限，不监看聊天。

### 四地轮值板
- 同服同场 `/ws`：`type=duty`，携带当前 server、scene 和本次开板 channel，op 为 watch、serve、finish、ask、cancel、point、practice、choose、leave。只接收 BOX 乐园、妞妞小庄、马里亚纳、咖啡馆的四套预设路牌，不接受自由文本、指定玩家、奖励等参数。接班、换班、题目、截止时间由服务端维护；一个场景一班，每班 120 秒，问路最多 30 秒、在排最多六人。过期/离场/关板取消。
- 只有问路人、当班人能看到本次问题，双向屏蔽后取消。收到指引仅标出入口，由玩家决定是否点进去。问路优先，答完回到原认路练习。答对一封真人问路或一班内认对三张不同路牌，服务端写入本人一次性达标记录。领取与佩戴沿用荣誉墙 50003，不增发盒币、不授予管理或装备权限。

### 牛盒榜

- `GET /api/knowledge/board`：只读，不收查询参数。要求本人登录会话与本服当前场景一致；看榜不启动题次、领题或发奖。返回本人的 account / server / scene，及 correct（答对榜）、first（抢答榜）。各项 rows 仅有 place、name、score、mine；best 为本人的 place 和 score，未上榜时为空。
- 以可还原到本服的真实共享答题记录为准，每题每人最多一次，抢答只算该轮最先提交正确答案的人。先过滤双向屏蔽，再取各项前十；同分先达到者在前，时间相同按盒号稳定排序。答题限奖不影响成绩，旧个人题不臆造服号。知识黑板的上一题答对者同样尊重双向屏蔽。

### 万题寻兔

- `GET /api/knowledge/moon`：与牛盒榜共用登录、在线场景校验和读取频率限制，无参数。返回本人的 account / server / scene，以及 goal（10000）、total（本服累计答对）、mine（本人在本服答对）。只读，不发题、发奖或登记领取。
- 按本服共享题次计算，已用尽奖励次数的正确提交仍贡献一题。不返回玩家列表，社交屏蔽不影响合力总数。统计来自现存的有效答题记录，不写第二份活动账本；进度可超过目标，若删号清除了答题记录，统计也会随之变化。

### 金字塔拍卖行（本地纪念图卡）

- `GET /api/auction`：只认当前会话、本人存档与联机房间均在同一服务器金字塔的玩家，无参数。返回本人的 account / server / scene、服务器毫秒 time、场次 slot、截止 ends、本场 budget / free、报价单 ticket、三件 lots、上场 previous 和本人本服 album。拍品含 item / price / mine / name，不返回他人账号；被屏蔽的双方只见价格，不见昵称。
- `POST /api/auction/bid`：只传 slot、item、step（加 1 / 3 / 5）、ticket 和 requestId（12–80 位英数、下划线或横杠）。事务内核对本场最新报价和可用筹码；同一会话读到的价格改变后要重新确认。成功返回最新页面及 receipt、replayed；近期同一账号同一笔可重取原回执，回执价格不代表此刻仍领先。过期、跨服、本人领先和超预算不接受新牌。
- 时间由服务端划分，每 120 秒一场，每服独立，每人每场 30 枚。仅领先时占用筹码，结束时由最终领先记录归集图卡。没有虚拟货币转账、物品发放、商城库存变更或后台定时结算。

### 不死光年 · 绘本探险（本地补写）

- `GET /api/lightyear` 只给已登录、已进入同服公共场景 `lightyear` 的当前玩家，返回个人题面、星印顺序 `journal` 和本次会话/站台的 `ticket`。
- `POST /api/lightyear/solve` 仅接收 `{ticket,chapter,answer}`。寻星镜 `lens` 选三颗双环星，鸟语铃 `chimes` 重现五声，送信 `letter` 从起点之后逐格提交（不得穿山、重走、漏信或跨行跳跃）。星门 `gate` 按个人获得的顺序提交前三枚星印的编号。索引均从 0 起。
- 顺序和首次完成由服务器判断；答错返回 `correct:false`，已通过的同一页答对只重读。每盒号最多四条进度，跨站保留，不更改存档余额、任务、装备或邮包。

### 画室 · 感恩大合影（第 28、29 期本地新编）

- `GET /api/gratitude?page=1` 要求登录并在同服公共画室。每页八张、最新在前。返回本人的 `look`、`mine`、`ticket`，本服可见合影 `cards` 和三类贴纸首位 `best`（平票先参加优先）。不返回他人盒号、昵称、房间或相册。
- `POST /api/gratitude/action` 需要同会话、站台、当前装扮和操作版本对应的 `ticket`。参加 `{action:"join",confirm:true,direction:2..4,word:0..5}` 只存服务端当前游戏装扮、朝向和固定感谢语编号，不上传图片，不读相册。每个盒号一张；在任一服的画室可用 `{action:"remove",id}` 撤下本人合影，连同收到的贴纸一起删除。
- `{action:"heart",id,kind:0..3,page}`：为本服他人的一张合影选一枚暖心、俏皮或惊喜贴纸（1–3），0 为收回。双向屏蔽对合影和计票都生效。无奖品，不改变玩家存档。

### 巴拉布银行 · 魅影电子卡

- `GET /api/phantom` 要求本人同会话已连线到银行。读取本人的星页数、开门标志、卡状态、当前坐骑和兑换票据，不扣费，不启动计时。状态 `locked / ready / active / expired / used / owned` 分别表示未完成、待兑换、本地生效、已到期、已兑但背包无对应行、旧存档已有坐骑。
- `POST /api/phantom/redeem` 只收 `{ticket,confirm:true}`。门已点亮且没有魅影时，在单个事务内保存唯一凭据与 `10181`。重试返回最新结果、不会延长有效期。既不收旧刮刮码也不自动换装；不收币、不上架。到期为兑换时刻的北京时间下个月同日同刻（不存在则取月末）。
- 召唤、收起仍走 `PATCH /api/profile`。已召唤且实际持有时按步行基础速度加 160。进岛时服务端复核；已在岛上的玩家、海滩和岛内步行入口仍按原路进出。过期按共用限时装备规则清理，永久同名物品不受影响。

### 格子屋装扮大赛（手册线索，本地周展）

- 仅允许已登录并在自己四间格子屋内的同一在线会话。GET /api/home/fair 可传 page（默认 1）和 order（stars 或 latest）。返回当前房间的匿名预览、本人展品、本服每页四件作品、北京时间下周一零点 endsAt、ticket。展示图是报名时的服务器家具与墙纸快照，不会带入装饰以外的信息。
- POST /api/home/fair/action 只收 ticket、page、order、action 及一个操作字段。enter 必须 confirm:true，有已摆放的家具并且房门开启；withdraw 传本人展品 id；vote 或 unvote 传同服其他展品 id。每人每周只能展示一间，每服一颗可改投的星。可从其他服撤下自己的原作，重新报名不继承星数。锁门直接撤展，开门不恢复。双向屏蔽排除展品与相关星数。周界后旧展品不可见，下一次成功操作清理旧展品及投票。无补发奖励，不允许上载图片、提交房间或自定义标题。

### 画室 · 涂鸦展示与春日画展

- `GET /api/paint` 读第一屏。以下动作走 `POST /api/paint/action`，都要求保存地点和本人实时连接同在本服的画室。投稿 `{action:"submit",requestId,forReview:true,content,topic?}`：可选专题只有 `"spring"`，由作者在确认弹窗勾选。作品仍是纯笔迹数组，详情的专题字段位于 `work.topic`，不是笔迹或故事正文的一部分。换栏目不能一稿多投；重复回执须连同栏目一起吻合。普通投稿和旧画稿都不自动参展。
- `{action:"list",page,mine,topic?}` 每页 6 件。省略专题查全部；春日展只查实际参展投稿。访客仅见审阅通过且彼此未屏蔽的作品。本人可看待审核和退回。列表不记阅读，`{action:"view",id}` 才打开。作者 `{action:"withdraw",id}` 清除笔迹和专题登记，同步退出展出并使推推配图失效。
- 本地 `node scripts/review-studio.mjs 数据库路径 list` 标出春日投稿，按已有 `preview 作品编号 站外新文件.svg`、`approve 作品编号` 或 `reject 作品编号` 审阅。预览放在网站目录之外，不上传到第三方。没有在线审稿或自动过审入口。

- 仅本人已展示的参展作品有 `work.springHat`（`available` 或 `owned`）。投稿获准并非自动发奖；在画作详情确认后 `{action:"claimSpringHat",id}` 按本人、画室实时位置、作品归属、专题和当前审核状态重新校验。每个盒号一顶永久活动盒帽 `springArtist`，重复请求只回读，不自动换装。撤回未领奖作品后无法凭它领帽，已领的保留。这里是本地参展纪念规则，不是旧比赛抽取或排名。

### 赛车英雄会（本地计时赛）

- `GET /api/garage/heroes` 仅限已连入自己车库的角色，无查询参数。返回本服本周和上周的前十及本人最佳成绩（毫秒），按北京时间每周一 00:00 切换。没有其他盒号，双向屏蔽的名次保留空位。
- `POST /api/garage/action` 的 `startRally` 自愿附带榜单的 `heroWeek`（current.week）和 `heroServer` 才报名；普通拉力赛不进榜。沿用原报名消耗；同一比赛的 `finishRace` 据服务器的实际时长和已命中的加速点记最佳成绩。跨服或赛周结束后才结算的比赛照常结算普通结果，不记入周榜。

- 英雄会 `prizes` 为上一赛周两顶纪念帽的本人状态。本人在本服上周前 100 名可领蓝色赛车帽 `10260`，前 10 名另可领金牌赛车帽 `10261`。每件的 `top` 为包含边界的名次上限。旧版已领取记录和期限保留。`POST /api/garage/action` 仅接受 `{action:"claimHeroHat",heroServer,heroWeek,hat}`，其中 `heroWeek` 必须是 `previous.week`。同盒号、同赛周、同款跨服只领一次。服务器重算上周本服名次；领取日起三个自然月（北京时间同日同刻、月末截断），再得同款只刷新有效期，不累计时长。不会自动佩戴、扣钱或更改普通比赛进度。

### 夏日剧情手册

- GET `/api/summer`：本人当前场景、各章进度与本次操作凭据。翻书不会接任务或修改已有公民任务。
- POST `/api/summer/action`：`story`、`action`、`requestId`、`ticket`。五彩环 `rings` 从咖啡馆 meet、议事厅 ask、太空站 find、白蚁窝借工具 borrow、创意工厂 pail，到太空站 wipe。只有 wipe 需要 `facet`（0～4），已完成的颜色不重擦。太空站须持有并穿戴太空头盔。最后一色和 1 个魔法汤圆一起写入；最新回执可重试。

- 夏日手册 `plank`：中央车站 bite → 盒子书屋 consult → 中央车站 inspect → 魔法树屋 reveal → 中央车站 rescue。后三步另外携带 `answer` 选项标记。按玩家进度显示车站的木板，不发道具、盒币，不消耗背包物品。

- 夏日手册 `buzz`：BOX 乐园 snack → 花生星球 device → 牧场 deliver。后两步带 `answer`；在花生星球要持有并戴着太空头盔。仅记剧情，不发放装备，不改变巨蚊兽活动。

### 擂台日榜与腰带帽

- GET `/api/leitai` 的 `ring.daily.current/previous` 返回本服今天、昨天前三名和本人胜场，按北京时间零点换日，屏蔽的席位返回 null，不能递补领奖。统计三擂本人挑战胜利和快照守擂成功，同分先达到者优先，完全同刻按盒号字符串排序。仅从启用日榜后记胜，不从周榜连胜推算。
- 昨日上榜者的 `daily.award` 标记 available/claimed/owned/reserved/closed。POST `/api/leitai/action` 的 `action=belt` 传 `key`（10257/10256/10255）、该奖的 `ticket` 和 `requestId`。当天可领昨天的一款，跨服共一次；永久保留，已有同款不重发，不自动佩戴，不上架，和周榜勋章互不占用。

### 盒子广场 · 地瓜的纪念家具

- 使用 `/api/summer` 列出的 `books.gala`；`POST /api/summer/action` 只收 `story:gala`、`action:unpack`、`ticket`、`requestId`。仅本人在广场时领取一次，既有留存按件去重；容量不足整笔退回，可腾好位置再领。
- 回执 `reward.furniture` 为本次实际补入的编号数组；不扣款、不上架、不自动摆放。家具目录 `souvenirs` 取本地 30020001–3，与竞速奖杯、样板间、商城分开。摆放、转向、收回、访客及参赛快照沿用小家规则。

### 青蛙公主 · 两章共用一个故事进度

- `GET /api/summer` 的 `books.frog` 增加 `spent`（本次进图已采），`marks` 表示累计采得的件数，0–10 为荆棘草，11–20 为麻绳。物料只记在任务册，不上架、不影响背包容量。采完从原场景走出去再进来才有下一份，同图移动、重连和刷新不重置。
- `POST /api/summer/action` 走既有回执，`story:frog`。依次为湿地 call、城西 meet、部落 thorn ×10、城西 bundle、湿地 identify（答题）、黑洞 twine ×10（已装备持有的太空头盔）、湿地 plait、雷区 promise、实际传雷后 spark、湿地 wish（答题）。第 8 步不接受客户端战果，由同场扫雷结算推进，正常爆炸出局或留下获胜都算，断线、提前脱服、超时不算。先参加后问老虎不能补记。
- 第一章将约定写在任务册。终章本地纪念礼：使用现有道具 `princessWand`，满包时不推进。原物奖品尚未确认。

### 盒子奥运争霸赛 · 四队报名与分榜

- `GET /api/sports`：只读本账号的报名结果、四队人数、队帽编号、三道题和当前房间回执，不列出成员名单。活动队伍不改变好友、昆塔堂或战斗组队。
- `POST /api/sports/action`，`{action:'join',answers:[0,1,2],ticket,requestId}`。取三项选择的多数，三项都不同时以第三项为准。问卷内容、同票规则和一人一队为本地设置，题目与选项顺序由读取接口给出。不会替玩家改变穿戴或扣货币。会话、站台、地图、访问房主和堂须仍匹配；同收据重试不重复发放。队帽编号 10247–10250，不可挂售。
- 响应中的 `sports.season` 包含服务器毫秒时间、当前项目、结束时间、本周和上周的三场分榜及总榜；只显示当前玩家的成绩、次数和排名，其他账号仅合计到队伍。本地按北京时间周四零点重演第一季：家具两天、小车两天、镜像精灵三天。单项结束才颁杯；同分并列并占用名次，零分无名次，三项结束按金、银、铜杯数依次决胜。
- 不接收客户端上报成绩。入队后在自己格子屋完成配方、参加车库正式挑战并完赛、击败镜像精灵，才在原操作的同一事务中记分。比赛或战斗跨段不计。小车第 1–5 名得 26/22/18/14/10 条，家具按面积分档、精灵按等级加五为本地补值。已击败的镜像精灵可在新一轮精灵赛再战，每处每周只计一次，不重复发放首胜奖励。

#### 第二季 · 快乐之心

- `GET /api/sports` 另返回 `sports.happy`，含 `season:2`、`itemId:"60012"`、服务器时间、当前项目和本周及上周的分榜、奖杯榜。两季同时按北京时间周四零点切周，队籍共用。第二季不参与第一季 `sports.prizes`，没有客户端报分或兑换接口。
- 周四、周五的 `harvest` 使用原 `POST /api/farm/action`。已报名者在自家农场收获，按服务器实际入库数量每份计 10 分。以收获时刻判定，赛前播种也可参加。收获、经验、任务、积分和原收据同事务。计分时返回 `sports`，其 `source` 为本次 `receiptId`，`amount/total/plays` 为本次分数、本项目周累计分数与次数。两处收获按钮都带 `plot/cropId/plantedAt`，同一株已记分的请求重试只返回原收据和当前农场，标记 `replayed:true`。不带作物身份的旧客户端仍按地块操作，不能核对旧收据。

- 周六、周日的 `endurance` 由隐卫道场正式好友挑战结算。`GET /api/yinwei/duels` 和原动作响应中的本人战报可带 `sports`，仅在本人胜利并计分时返回，`source` 为对战编号。使用 `combatMode:"kunta"`，接受邀请、判定胜负、最终结算须在同一周末。双方均有实际操作，纯空输入不计。以开局等级计算，胜同级或更高者得 10 × 新连胜数，胜低级者得 max(1, 10 − 等级差)，不改连胜。负或平连胜归零。分榜 `me.streak` 为个人该周连胜，`plays` 为计分胜场。对局、任务、积分、连胜与运气榜同事务。

- 周一到周三的 `research` 只为已报名的访客在 `GET /api/garage?owner=好友号` 的只读车库里附带本人的 `garage.friendResearch` 报价，需好友有苹果车。原车库市场和普通研发仍限本人房间。`POST /api/garage/workshop/action` 的独立动作 `startFriendResearch` 需要 `requestId/expectedVersion/recipeId/week/server/owner/hostCarId/instanceId`，末两项分别为好友参照车与自己的参赛车实例。服务端核对同会话的场景、站台、房主、好友关系、双方实车、时间及本人材料，开工只写自己。响应以 `friendResearch.activeResearch` 回传自己的进度。
- 在自己的实时车库沿用 `finishResearch` 收车。好友研发须在同一赛周收取并仍是好友，完成回执 `researchCompletion.sports` 按 `jobId` 唯一记入快乐之心。苹果车每辆 10 分为本地值。到期或失去好友关系分别返回 `noScore` 为 `closed` 或 `friendship`，保留新车。开工和收车各自支持原请求号重试，研发历史可重读。

#### 第三季 · 团结圈圈

- `GET /api/sports` 返回 `sports.unity`，含 `season:3`、`itemId:"60013"` 和本周、上周赛事与队伍排名。按北京时间周四切周，队籍沿用原报名结果。每次有效结算在 `sports_rings` 按项目与来源单号唯一记账，不改变其他赛季或钱包。
- 周四和周五的项目为 `friendship`。主人在自己精灵小屋读取 `spirits.practice`，通过 `POST /api/spirits/action` 的 `shareTraining` 提交 `instanceId,startedAt,week,door,enabled,previous`。仅允许分享当前展台上正在培养的精灵，首次分享的 previous 为 null，停止时传当前邀请标识。关闭拜访后旧邀请失效。
- 已入队的好友到访后，可在获授权的展台读到随机 `challenge`。以 `startFight`、`mode:friendship`、`owner,challenge,instanceId` 开战。主人精灵的内部编号、个体属性与培养记录不外发。沿用单人 `fightTurn` 与 `abandonFight`，每次出招复核会话、站台、房间、好友、授权与赛段。胜利时 `spirits.fight.reward.sports` 返回以 fightId 为来源的 10 个圈圈，和终局一次写入。
- 周六和周日为 `delivery`。沿用 `POST /api/farm/deliveries` 的 `orderId,batches,requestId`。报名后在赛段内送货需通过本人农场同步检查。成交时 `sale.sports` 的 source 等于 receiptId，amount 等于该单 sale.coins，排除任务奖金。原收据和积分在同一事务落盘。重试、GET 的 delivery.history 都返回成交时的积分，不会按当前时间重算。
- 周一至周三的 `tower` 复用 `/api/kunta/action` 的正式塔战。开始时保存所属周，出招及跳过核对同一站台公共塔层和当前会话，沿用冻结的隐卫与目标等级。在同段内有效获胜时，以 battleId 为来源将积分、战报、日奖和原有任务写入同一事务。`kunta.tower.receipt.sports` 与 `kunta.tower.growth.sports` 记录相同的结果，首次与复战按相同公式计分。旧开局和未报名战斗不补记。

#### 第四季友谊环

- `GET /api/sports` 返回 `sports.diamonds`，含 `season:4`、`itemId:"60014"` 和本周、上周的个人及队伍成绩。沿用报名队籍和北京时间周四切周，独立写 `sports_diamonds`，按项目、来源去重。
- 周四、周五的 `training` 沿用 `POST /api/garage/action` 的 `finishTraining` 与 `quickFinish`。以实际领取经验的服务器时间判定，复核本人车库与当前会话。`training.sports` 的 source 为 trainingId，amount 为小车经验的 10 倍。`garage_training_results` 与扣蛋晶、经验、分榜在同一事务落盘。同方式重试返回原单，改变方式则冲突。本人在赛段内可从 `garage.trainingResult` 读取本周最近一次计分训练。
- 周六和周日的 `treasure` 沿用 `GET /api/spirits/treasure` 与 `POST /api/spirits/treasure/action`。本人实时小屋、会话和随身精灵有效时可挖。`sportsTreasure` 提示已报名且赛段有效，实际发放每日青草露时才在 `round.sports` 保存 20 颗钻的结果，source 为地图 ID。任务完成、地图、药品与计分同一事务提交，重试最后一次操作只返回原单。
- 精灵小屋和试炼场的 `GET /api/spirits` 包含 `spirits.course`。`POST /api/spirits/action` 以 `startFight`、`mode:course`、`instanceId,day,stage,entries` 开战，逐回合复核原场景与会话。`fight.reward.compass` 用 fightId 关联一次实得，`course.compass` 为库存。特殊关通过 `openCourseChest` 传 `fightId,choice` 选一件，已发放的最近一单可原样重读。
- 同一藏宝图接口的 `wetland` 返回指南针、本次宝物、队伍、服务器剩余时间和上次收据。写入均带 `revision,requestId`。`depart(instanceIds)` 验证 1 至 4 个不同的随身个体，扣 2 个指南针后标记 `location:expedition`。`collect(tripId)` 要求同一站台、满 20 分钟，精灵回仓，按宝物类型入账。`wetland.receipt.sports` 按 tripId 唯一记分。`feedFruit(instanceId)` 只消耗自有经验果，满级、非随身或忙碌不扣。普通地图继续使用 `start,dig`。
- 周一至周三的 `bubbles` 沿用 `GET /api/dream?owner=…` 与 `POST /api/dream/action`。报名者在本人或好友的实时院子可读取 `dream.viewer.bubbles` 的今日次数、下次分值、额外泡泡及上次收据。以 `pop` 提交 `owner,bubbleId`，由服务端确认场景与身份，`sports.source` 关联 `receiptId`。`dream_event_bubbles` 管理成长次数用尽后的共享泡泡，`dream_event_results` 按泡泡及个人日期序号去重，与藤、梦想值、分榜同时落盘。原人原院重读该泡泡返回原单与当前院子状态。

#### 第一季领奖台与奥运大转盘

- `GET /api/sports` 的 `sports.prizes` 只列本人的本周和上周资格、转盘格和单场领奖状态，附权重（总和 100）。本周、上周以 `week` 起点毫秒值区分，不能只按“上周”字样领。
- `POST /api/sports/action`：`{action:'claim',ticket,week,kind,requestId}`。本地规则：有比赛成绩的周在中央车站免费转一次（wheel，1 至 100 盒晶）；三场各自结算后，个人名次 1–10 / 11–100 / 101–500 分别领 3 / 2 / 1 盒晶（craft、race、mirror）。转盘不收费，不要求兑换、消费或购买次数，单场名次奖可以在其他场景领。
- `kind:"champion"`：上周总榜冠军（含并列）在结算前已入队的所有成员可领一次，个人没有成绩亦可。以 `prizes.last.champion` 的 eligible、claimed、needsStarter 提示领取；新手先选初始蛋。与其他奖项分开，冠军礼不动盒晶。奥运健将称号、冰冰凉世界墙面（沿用本地 30 天期限）、冰胡子蛋与 10000 盒币同事务入账。赠品不算商城消费；再次获奖不改变称号佩戴状态。仓满或余额越界不会消耗资格。
- 金额、名次和转盘格只由服务端计算。同一事务写入钱包版本与唯一收据，旧请求只返回当时的收据和当前钱包，不产生兑换单、消费积分或盒币变化。页面刷新只读，不自动领奖。收据中的 `changed` 仅指公民资料是否变化，盒晶以 `boxCrystals.revision` 为准。

### 巴拉布城东 · 梦境寻宝

- 在城东实时公共房间调用 `GET /api/dream-map`，返回本人的 `dreamMap`。字段 `pieces,attempts,crafted,beanStep,keys,map,lastOpen,lastDrop` 对应剩余碎片、累计场次、合图次数、剧情进度、金钥匙、当前地图、上次开箱和上次掉落。票据绑定本人会话、站台、场景和记录版本。
- `POST /api/dream-map/action` 传 `ticket,requestId,action`。剧情用 `bean(step,choice)`，答对最后一步送一把金钥匙。合图 `sew(replace)` 要求明确传入旧图编号或 null，扣 5 张碎片。寻路 `seek(mapId)` 后可用 `open(mapId,method)` 开箱，铜银用 free，金用 key。所有写入都在事务中保存当前状态和原始收据。重试给原收据和当前进度，改动同一请求的参数或误用旧图拒绝执行。
- 碎片来源只接受服务端的实际完赛记录。小车挑战赛的 `finishRace` 核对本人车库、赛道和完赛时间，用 raceId 关联 `race.mapDrop`。普通比赛、教学、拉力赛没有碎片。访客看不到房主掉落。独立于原有经验、能量、每日赛车奖励和活力丝带。
- 好友昆塔实战在 `yinwei_duel_completions` 两人都满足条件时，按每人及 duelId 结算，`duel.mapDrop` 只投影当前玩家的结果。它与赛车共用 `dream_map_drops` 的个人次序。账号、场次、服务器结束时间与战斗收据对应，同一来源只记一次，未命中也保留记录。
- 已完成迷糊豆、用掉金钥匙且已找到下一只金箱时，读取羊皮卷还返回本人的 `boxCrystals`。只有单独确认的 `unlock(mapId,price,currency,walletRevision,expectedBalance,confirmed)` 消耗盒晶。价格须等于 `dreamMap.goldPrice`（79），币种为 `crystals`，确认须为 true。服务端比对当前余额和版本，开箱、扣款、发币与收据同事务保存。回复含 `receipt.payment` 及当前钱包，重试返回原收据。普通 `open` 不会改用盒晶。

### 小车挑战赛

- 车主的 `GET /api/garage` 返回 `catalog.challenge.drivers` 和按对手保存的 `garage.challenge`（解锁、最好名次）；后者不出现在访客视图。原小车攻略演示仍不写入挑战赛成绩。
- 在本人车库连接就绪后 `POST /api/garage/action` 提交 `{action:"startChallenge",instanceId,previousRaceId,opponent}`。上场比赛不存在时 previousRaceId 为 null；opponent 为已解锁的司机 ID。报名扣一次普通比赛能量。沿用 rallyBoost 和 finishRace，服务端计时排名。挑战赛不报名英雄会、不完成拉力赛任务。前三名解锁下一位，不重复发放普通比赛奖励；共用每日奖励次数，超过次数仍可刷新纪录。后六位、解锁门槛和速度是本地规则。

### 院子 · 家具打造师

- `GET /api/dream/catalog` 的 `flight` 描述 60020 梦想之翼，与奥运活动分数分开。本人查看自己院子时，`dream.viewer.flight` 返回北京时间当天起止毫秒 `day / nextDay`、当前成功率 `chance` 和最近一张 `last`。不要将上次结算时的余额当成当前余额。
- `POST /api/dream/action` 使用 `{action:"fly",id:"craftsman",cost:300,chance,day,confirmed:true,requestId}`。从当前院子的报价回传 chance，普通为 90，密使有效期间为 100。需持有足够梦想值，且本会话正在本人院子。账号和当日、账号和请求号分别唯一。仅在本机复原规则中，每天一次，成功才扣 300，未成功也记当天的结果。返回 `receiptId / replayed / flight` 与当前院子资料；`flight` 含原请求号、结算日、是否成功、扣除额、余额前后与三项材料的原始变动，未成功材料为空。旧单重查不再次随机、不重放发奖，切换日期用新确认。材料与图样打造同在 `home.workshop.quantities`，与梦想值和两份记录在同一个事务中更新。

### 好友研发 · 伙伴的合作能量

- 好友研发收车时，服务端从开工收据的实际能量费给仍为好友的屋主保留一份合作能量。普通研发、重复收车和解除好友不生成新份额。不改屋主的车辆、背包或分数。
- 回到自己车库，`GET /api/garage/workshop` 可见自己的 `workshop.partnerEnergy`。有记录时返回待领数 `pending`、首份报价 `next` 和最近领取结果 `last`，均不含访客的盒号、车号和研发编号。报价用独立的 `shareId`，分母固定为 3，`amount` 为 `(fee + carry) / 3` 的整数部分，`remainder` 为余数。
- `POST /api/garage/workshop/action` 提交 `{action:"claimPartnerEnergy",server,shareId,requestId,expectedVersion}`。校验本人车库的实时会话、站台、版本、首份报价及上限。领取后返回 `partnerReceipt` 和更新后的车库与研发记录。同单重试只返回原单，领取下一份需使用新的报价。额度不足时整笔待领。

### 好友赛车饰

- `GET /api/garage` 返回 `catalog.charms`。自己车库的 `garage.charmCase` 返回已获得编号 `owned`、下一次是否保底 `guaranteed`。依据服务端双人完赛表计算。新完赛私人回执 `receipt.charm` 为 `{id,name}` 或 `null`，历史上没有此字段的场次只读折算。车饰不产生钱包、资源、积分奖励。
- `POST /api/garage/action` 提交 `{action:"fitCharm",instanceId,charmId,version}`。编号用字符串，空串取下。版本取该车的 `charmVersion`，缺省视为 0。服务端核对本人实时房间、车辆归属、空闲、版本和收藏，成功返回 `fitted` 及对应车辆的新版本。旧版本重试不会覆盖后续换装。丢失回执后重新读车库。
- 访客和比赛快照仅附所佩戴的 `charmId`，不附收藏或装饰版本。背包里的 `book.vehicle` 代表当前车辆，`book.stock.paint` 分别列出已获得的涂装和车饰。

### 车车商城 · 梦想翅膀

- `GET /api/garage/workshop` 增加本人的 `boxCrystals` 和独立报价 `catalog.showcase`。`catalog.offers` 仍为三种盒币补给。`GET /api/garage` 的 `catalog.shopCharm` 与 `catalog.charms` 分开，购买后 `garage.charmCase.owned` 包含 42000032，好友赛抽取不受影响。
- `POST /api/garage/workshop/action` 的 `buyShowcase` 需要 `offerId`、`currency`、`price`、`walletRevision`、`server`、`marketReceiptId`、`expectedVersion` 与 UUID 格式的 `requestId`。本人同站实时车库、最新开窗回执、报价与钱包版本一致才可购买，限一件。沿用盒晶商城账本，核对双份同号回执后推进市场任务，失败整体回滚。相同请求返回原订单，重新读取获取当前余额。换装使用 `fitCharm`。

### 车库 · 七组赛程

- `GET /api/garage` 返回 `catalog.course` 和本人 `garage.course`。`best` 按顺序存 42 个最好名次，零表示未完赛。`cleared` 为连续夺冠数，`next` 为下一关的 1 起算编号，全部通过后为空。
- `POST /api/garage/action` 提交 `{action:"startCourse",instanceId,previousRaceId,round}`。服务端按关号 1–42 选择对手和赛程，核对本人实时房间、车辆、空闲、上一场编号、晋级、等级与扳手。`race.mode` 仍为 `challenge`，附 `course` 和扣费。沿用 `rallyBoost`、`finishRace`。完赛一次写回赛程成绩，`race.reward.energy` 为实际入库能量。与 `startChallenge` 的自由赛成绩分开。

### 扳手自然恢复

- 自己车库的 `garage.wrenchClock` 给出 `{cap,intervalMs,nextAt}`，`nextAt` 为下一把的服务端时间戳，未领车库礼包或当前达到上限时为空。访客不返回此计时资料。`wrenches` 和背包库存包含当前可用的恢复量。
- 无新增领取接口。每次读存档在内存中计算，下一次正常成功写入时才一并保存数量与下次时间，失败或重试不会多加。

### 七组赛程的途中补给

- 新的 `startCourse` 在 `garage.race.road.slots` 返回 `slot`、相对于开局的毫秒区间 `[opens,closes)`、`kind`、`amount` 和 `caught`。访客不返回 `road`。`collectTrackItem` 只收 `raceId, slot`，须在本人车库且在服务器时间窗内。重复拾取返回原状态，取回中的奖励不提前入库。
- `skipTrack` 只收 `raceId`，当前可跳过的比赛在终点前根据已保存的用时立即结算。`road.skipped` 标明跳过，重试当前已跳过的场次不再发奖。`reward.energy` 为名次奖，另列 `pickupEnergy, pickupWrenches` 的实际入库数，跳过、超限均为零。旧存档无 `road` 的比赛仍按原方式完赛。

### 拉力赛分站

`catalog.stations` 提供 20 个本地场景、双等级要求和冠军奖预览，`garage.stations` 为本人的 `best` 数组和 `cups`。`startStation` 只收 `instanceId,previousRaceId,stop`，`stop` 为 1–20 的整数。本人、同站台、己方车库、空闲、等级与扳手都通过才收 5 把。`race.station` 保存本站报名快照，完赛返回 `first,best,cups`。沿用 `rallyBoost,collectTrackItem,skipTrack,finishRace`。分站不能带英雄会报名信息，不写周榜，不扣普通赛的 200 能量。访客不返回分站成绩、赛道机会及补给明细。

### 车车商城设备

- `GET /api/garage/workshop` 的 `catalog.machines` 为十类设备的档位和报价，`garage.machines` 为本人已装设备。原工具箱、轮胎仍保存在各自的旧位，第一档沿用 `installToolbox / unlockTire`。其他档位用 `buyMachine`，除市场请求编号及版本外，提交 `server, marketReceiptId, offerId, previousId, expectedEnergy`。无前一档填 `null`。交易核对等级、实物、余额和时间，订单 `currency=energy`，`resourceBefore/After` 为前后档数，`energyBefore/After` 为实扣前后余额。
- `collectMachine` 传 `deviceId, readyAt`。从市场操作还需 `server, requestId, expectedVersion`，从基础设备或地面收取升级后的两种设备走普通车库动作。按当次产出到期时间结算，旧时刻不能领到下一份。收取回执包含 `energy, garageXp, wrenches, previousReadyAt, readyAt`。

### 商城赛车

`catalog.showcase` 增加飞天小猪车 41000005。复用带市场开窗编号和钱包版本的 `buyShowcase`。服务端核对等级、容量、实物和空闲状态。购车成功的 `purchase.instanceId` 必须在本人的 `garage.cars` 中指向同一车型，商城记录与盒晶订单共用一张收据。车库完整目录由 `GET /api/garage` 的 `catalog.classicCars` 提供。

### 双车研发

参观已同意的好友车库时，`garage.pairResearch` 提供自己的可用实车及费用。`POST /api/garage/workshop/action` 新增 `startPair`，在 `requestId、expectedVersion` 外传 `recipeId=garage-pair-v1、owner、server、hostCarId、instanceId`。校验当前房间、好友、两辆车、空闲、容量和能量。开工只回传自己的报价和未揭晓进度。与 `startResearch` 和 `startFriendResearch` 共用同一活动槽。回自己车库通过原 `finishResearch` 收取。`researchCompletion` 对应唯一入库实例，任务 1010 根据开工前后快照、源车、车型、等级、时间与入库收据校验。`sports` 仅随符合条件的真实结算产生。

### 双车快速完成

`POST /api/garage/workshop/action` 新增 `rushPair`，带 `jobId、requestId（UUID）、expectedVersion、server、currency=crystals、price、walletRevision`。仅本人实时车库生效。以服务器剩余时长向上取整至分钟，校验余额版本与价格，成功同单收车。`researchCompletion.rush` 记录原到期时间、扣款单号、金额、前后余额和钱包版本。`finishResearch` 仍为到期后免费的收车路径，过期报价不得转为扣款。

### 多车训练

沿用 `POST /api/garage/action` 的 `train、finishTraining、quickFinish`。同一辆车同时仅一项任务，按 `trainingId` 领取。`garage.training` 总是最早未领取的一项，无任务为 null。本人同时有两项以上时附加 `garage.trainingList`，包含第一项与后续各车。训练队列始终保留 PK、比赛、研发和换车的原有互斥。访客不获取对方的训练队列和计分回执。

### 等级进度

`catalog.rules` 中 `maxLevel=50` 为车库上限，`maxCarLevel=100` 为赛车上限。车库和实车保留 `xp、level、experienceToNextLevel`，赛车另有本级累计 `experienceInLevel` 和级差 `levelSpan`，满级时级差及升级需补值均为 0。

### 梦想之藤结果（第 344 批）

- 仍读 `GET /api/dream?owner=…`。目录的 `rules.fruit.tiers` 以分米计。开花后 `dream.harvest` 提供相应的 `slots[{index,readyAt,id?}]`、下颗时间 `next`、本人当日累计 `total`、北京时间零点 `resetAt` 和 `blocked`（room / daily / friend 或 null）。仅在已连接的对应院子且可采时返回该颗编号，`dream.bubble` 指向首颗可采泡泡。幼藤保留原流程，个人日限到达时 `viewer.popLimit` 说明原因及重置时间。
- `POST /api/dream/action` 仍只传 `{action:"pop",owner,bubbleId}`。开花后每颗独立记录结果 `fruit{receipt,bubbleId,index,readyAt,ordinal,resetAt,currency,earned}`。个人次数按整天自家和好友家的全部扎泡收据计算，`sports.ordinal` 只计参赛次数。重复提交只给实际采摘者返回同一张单，新泡泡有新编号。果泡、余额、友谊之钻与存档在同一事务中更新。

### 城东免费密使体验（第 345 批）

- 本人进入城东公共房间后，`GET /api/dream-trial` 返回三天日历、北京时间当日零点毫秒数 `day`、领取档 `slot`（0、1、2，结束为 3）、本人的记录和当日票据。仅在确认后调用 `POST /api/dream-trial/action`，传 `{action:"claim",confirmed:true,day,slot,ticket,requestId}`。服务端按账号、站台、房间、会话和服务器时间检查，领取记录按账号和档位唯一。同一单重试返回原收据和当前日历。
- 体验有效期为 `[claimedAt,expiresAt)`，叠加时从前一个到期时刻延长。访问梦想之藤时只在访问者本人的 `dream.viewer.trial` 显示有效期和 5、10 两个端点，果泡收据附 `fruit.trialUntil`。不给客户端任何自行设置资格的字段。

### 幸运格子 · 密使免费轮（第 346 批）

- `GET /api/farm/flip` 的 `farmFlip.limit` 为 1 或 2。体验有效时有 `trialUntil`。已用普通轮且可翻第二张时，`trialAfterId` 指向当日普通免费收据。这张牌的 `POST /api/farm/flip/reveal` 需另传该字段，与盒晶机会 `chanceId` 互斥，未传、过期、跨人或牌面变化均不代为消耗其他次数。
- `farm_flip_trial_reveals` 独立记录第二张。普通、密使、已购轮均核对请求号和农场收据。`lastGrant` 保留刚发的奖，下一轮待翻时 `lastResult` 为空，格子全部盖好。保留原版单次免费账本和盒晶购买记录。

### 每日闯关双宝箱（第 347 批）

- `GET /api/spirits` 的 `spirits.course.trialUntil` 仅在本地体验有效时提供。特殊关胜利时在 `fight.reward.chestCount` 记录 1 或 2，待领的 `course.chest` 包含 `limit`、`remaining` 和剩余 `choices`。旧档无上限字段时按 1 处理。
- `POST /api/spirits/action` 的 `openCourseChest` 只提交 `fightId` 和 `choice`。从当前账号自己的房间领，每箱按账号、战斗、选择及次序去重。`opened` 返回本次物品、次序和当时剩余数，重送原操作可查到原收据，最新待领状态取 `spirits.course`。发药、登记和写档同一事务。

### 试炼场增加进入次数（第 348 批）

- `spirits.course.limit` 是每日免费次数，`entries` 是当天实际进入总次数，免费剩余最低为 0。`offer` 有报价时同时返回独立钱包 `boxCrystals`。未用的机会由 `chanceId` 表示，不抵消次日免费次数。
- `POST /api/spirits/action` 的 `buyCourseEntry` 提交 `day,entries,stage,requestId,confirmed:true,currency:"crystals",price:79,walletRevision`。按账号和请求编号保存原 `purchase`，同日同进入进度只能购买一次。房间、资格、价格、钱包和收据由服务器检查。读档不购买。
- 免费次数用完后，原 `startFight` 的 `course` 模式须多传当前 `chanceId`。只有本次开战成功才核销，交战和通关仍沿用原流程。

### 密使最新礼包（第 349 批）

- `GET /api/envoy` 核对登录账号、站台、场景和主客房间。`envoy` 含当前有效期、周起点与换周时刻、固定金额、可领状态、本周记录和确认票。读取不发放。时间为毫秒。
- `POST /api/envoy/action` 仅接受 `action:"wage",week,ticket,requestId,confirmed:true`。本周未领且体验有效时，发 5000 盒币到本人余额。保存按账号和周次唯一的收据，原请求可跨周查单，返回旧收据及当前周状态，不重复增加角色版本。

### 塔战密使经验（第 350 批）

- 私人 `kunta.towerEnvoyUntil` 仅用于当前资格预览。实际战斗在开始时另存 `tower.envoyUntil`，按同一场的固定情况结算，公开名片无此字段。资格生效且取得胜利经验时，`growth.envoyXp` 与 `receipt.envoyXp` 同为 2，`xpAdded` 为含加成且已套用等级上限的实得值。实际改用三倍卡时沿用 `cardUsed`。
- `envoy.enrolled` 标明当前账号是否登记隐卫，仅决定入口，塔层和实战仍按原条件验证。

### 隐卫精力（第 351 批）

- 私人 `kunta.dojo` 提供 `energy / maxEnergy / energyPerTick / nextEnergyAt` 和有效期内的 `envoyUntil`。上限只限制恢复，允许已取得的精力暂时超过当前恢复上限。每次操作在同一事务中按当时的上限重新结算。
- 读取历史体验区间时合并连续生效的记录。未保存计时的旧档从首段体验和隐卫加入两者中较晚者开始，读操作不落库。历史区间不进入公开卡片、存档或接口回包。

### 使命之塔入场消耗（第 352 批）

- 塔怪目录 `tower.targets[].fee` 和新开战的目标快照含 `energy` 实扣、`minimum` 起战所需精力、`orders` 密令消耗。旧战斗仍按原快照完成。发起方只提交原有目标、版本与请求编号，消耗由服务端计算。
- `KUNTA_ENERGY` 与 `KUNTA_TOWER_ORDERS` 均不消耗资源。精力、密令、开战记录与请求去重在同一事务内，胜负奖励另计。

### 使命之塔升层（第 353 批）

- 私人 `kunta.towerProgress` 的 `floor` 为已开放的最高楼层，`keeper` 给出该层首领和消耗，`complete` 表示已战胜第九层首领。只读取本人已有塔战结算，按 `outcome=won` 及 `qualified=1` 判断，不写入虚拟通关记录。
- 进房时检查未开放楼层，保留原房间并通过 `tower` 错误提示回大厅。开战独立校验，未开放返回 `KUNTA_TOWER_LOCKED`，不消耗密令或精力。使命书中可接却暂不可达的塔层任务附带 `via`，只用于导航。

### 守层珍藏（第 354 批）

- 塔怪目录和开战目标 `treasure` 给出本层珍藏。沿用既有战斗入口，无额外领奖指令。个人 `towerMisses` 按物品存未获得次数，`treasure` 结算状态为 `miss`、`won` 或 `owned`。有效奖励以结算记录、个人回执及背包内同一实例为准。
- 战斗结算、物品写入、次数更新和跳过的盒晶收据使用同一事务。未包含珍藏条款的旧快照不补抽。只有本人可以读取实例号及未获得次数，公开卡片仅显示已装备的模板和加成。

### 首领面具（第 355 批）

- 一二层守护者的 `towerMask` 提供装备模板。仅对开战时带此项的有效胜利结算，状态与 `treasure` 分开。结算清单按武器、面具依次放入实得物品，回执、事件与私有背包逐项核对。两个物品共用一次结算，任一写入失败会回滚整轮。
- 沿用 `equip` 与 `unequip` 及独立 `mask` 槽位。等级不足返回 `KUNTA_ITEM_LEVEL`，不覆盖原面具。个人与公开卡片的 `attribute` 取自实戴面具，未指定为普通。

### 黄巾守卫与密使面具（第 356 批）

- 守卫目标 `envoyMask` 指向独立装备 `mask:zhangfei`。本人在场且开战时有体验，才固化 `expedition.envoyUntil`。有效胜利的 `receipt.envoyPrize` 记录 `maskResult` 和实得 `mask`，普通池仍用原字段。旧战斗、未获资格、退出、超时和离场不补抽。
- 每个守卫的 `explored[key].envoy.misses` 独立计数，随战斗及入袋一起提交。重试沿用同一回执，第二件入袋失败回滚整轮。背包的 `memberOnly` 标识装备获得途径，公开卡片不含持有人的体验期限或实例号。

### 华雄战密使加成（第 357 批）

- `startHunt` 仅从本人开战时的体验确定额外一颗心，私有战况固化 `envoyUntil` 和实际 `hearts`，终局回执 `envoyHeart` 为 1。普通及旧战况不带此项。续战保留余心，退出、重复请求和过期不补心。
- 命中、受伤、剩余箭数、时限和面具发放仍由原战斗统一裁定。读取时核对心数与已射箭数的关系、开战资格期限及加成回执。

### 隐卫战绩（第 358 批）

- 在密道登记后，回自己的隐卫道场可读 `GET /api/kunta/records?tab=history&page=1&direction=all`。方向另可传 `sent`、`received`。榜单用 `tab=levels` 或 `wins`，不得传方向。默认 history 第一页，每页 5 场，榜单每页 8 人。页数缩减自动回末页。
- 仅按当前身份关联旧战报、双方已结算的装备战及本人的好运气记录，不修改账本。单人挑战看本人经验、密令、盒币和实际好运气、扭蛋币。装备战另按个人结算返回快乐之心和碎片。榜外 rank 为 null，屏蔽占位仅有 rank 和 hidden。禁止代查账号、重复参数和站台或场景过期后进入。

### 道场战斗拾取（第 359 批）

- 新挑战的 `sparring.drops` 按实际攻击、反击依次列出 coin 或 order。向 `/api/kunta/action` 提交 `sparCollect`、requestId、battleId、server、hits。序号从 1 开始，严格升序，空数组表示不拾取。一次提交封账，按同一请求编号复查可返回原 pickup 和当前状态。
- 本人当前站台自己的道场、最近一场挑战、双方未屏蔽、五分钟内、已到允许拾取的最早时刻才可收取。掉落计划随原对局保存，额外收益、战绩和请求收据在同一事务生效。按每次接触最少 200 毫秒检查进度下限，无法从服务端证明实际鼠标动作。旧档、收徒、实时对战和守方不能补领。

### 隐卫扭蛋币加赠（第 360 批）

- 每条有效的 kunta_fortune_marks 保留原一枚。在本人体验时段内结束的新计分战追加一条 kunta_fortune_envoy，按 account、kind、source 外键关联，战斗、加赠和计分一起提交。跨期或重试只认原记录。
- 加赠时个人战报的 fortune.capsules 为 2。无加赠的原有正积分战报沿用一枚，零积分无币。运气榜 capsules.earnedToday 为今日累计获得数，包含 envoyToday 枚加赠。余额为计分场次加上加赠场次，再扣每次扭蛋三枚。

### 面具升星（第 361 批）

- `GET /api/kunta/trainer` 的 gear 增加 mask，与 weapon 分栏。type、stamina、strength、increase、rank 和 next 由服务端给出，next.level 取穿戴与本星所需等级中的较高值。武器每星力量 +1，面具每星体力 +2。
- 沿用本人塔层的 temper 和原装备实例星级表。战斗中不能升星，重复请求按原凭证查询，重新读取时以最新星级为准。不公开实例编号，背包、公开属性与开战使用同一份属性计算。

### 使命之塔装备耐久与修复（第 362 批）

- 本人武器和面具增加 `maxDurability`、`durability`，不公开。缺失损耗行视为满耐久。塔战开局冻结数值，结算时 `growth.wear` 与 `receipt.wear` 逐件记下 `slot, instanceId, itemId, before, after, removed`。旧开局和无消耗结果不带此字段。耐久耗尽的装备禁止穿戴。
- `GET /api/kunta/trainer` 返回 `coins` 和逐件 `repair` 报价，满耐久返回 `null`。`POST /api/kunta/action` 使用 `action=repair` 及 `instanceId, requestId, expectedRevision, scene, server, confirmed=true, expectedDurability, expectedCoins, expectedOrders`。仅本人在线塔层、空闲状态、装备归属及服务端现价一致时结算。状态冲突或体验到期需重新报价。成功返回 `repair, profile, trainer`，相同请求重放返回原收据与最新存档。

### 农场密使档（第 363 批）

- `GET /api/farm/gifts` 在 `sceneGifts` 下增加 `envoy`，含 `expiresAt, claimed, claimId, canClaim, today, tomorrow`。普通档的字段与请求保持不变。
- `POST /api/farm/gifts/claim` 的密使档传 `day, requestId, tier="envoy", server`。必须有本人当前站台、自家农场房间与当日进入记录，结算时检验体验。两档分开限领，请求号跨档冲突，重发返回原收据。种子入库与收据同一事务。

### 精灵小屋每日礼包（第 364 批）

- `GET /api/spirits/gifts` 返回 `sceneGifts.scene=spiritRoom`。按本人小屋进入记录独立计算 `streakDays`，普通和密使分别显示可领状态、今日和明日的药品及数量。
- `POST /api/spirits/gifts/claim` 两档均传 `requestId, day, server`，密使档加 `tier="envoy"`。仅本人当前站台和小屋，战斗、药品、收据与存档共用事务，发药不推进战斗。重复领取旧单可查询收据，不能补回已经消耗的药。

### 精灵配方与制药（第 365 批）

- GET `/api/spirits/brewing` 只供在线本人农场或精灵小屋，返回 profile、serverTime、brewing（版本 1、场景、站台、盒币、融合剂、四行配方与现存作物、药品、最近一笔记录）。POST `/api/spirits/brewing/action` 仅接收 action（农场 mix 或小屋 brew）、recipeId（berry、leaf、spring、vitality）、requestId（UUID）、server、version、expectedCount（现存配方张数）、expectedFee（合成时为 0）、confirmed:true。
- 服务端按当前库存、配方与持有盒币重新核算。作物与融合剂从实际农场仓库扣除，药品共用 spirit_state。用一个事务记录配方库存、角色版本、收据及实际变动。同账号相同编号和意图重试返回原 receipt、replayed:true 和实时库存。换目标、改价、跨场景、余额不足均不结算。

### 普通精灵试炼轮换（第 366 批）

- POST `/api/spirits/action` 的 startFight 仅 mode=trial 可选 team。数组第一项必须是 instanceId，其余为本人背包其余可出战实例，按背包顺序，合计 2～5 只。省略 team 保持单只。服务端核对在线房间、站台、队员状态。fight.instanceId 始终指开局首发，fight.party.activeId 指当前出战者，members 保存开局能力、技能、实时血蓝和实际伤害。
- fightTurn 的 move=switch 必填 nextId，沿用 fightId、expectedTurn 防止重放。体力为零且仍有队友时只接受换将或 abandonFight。每回合核对队伍状态，获胜按 reward.shares 各自加经验。首发、成员前后快照、实际扣血、奖励、任务凭据与存档在同一事务内核对并保存。旧试炼不补队伍。

### 精灵商城（第 367 批）

- GET `/api/spirits/shop` 在线本人精灵小屋返回 profile、serverTime、shop（场景、站台、余额、单笔上限、三项药品报价及现存份数、最近订单）。POST `/api/spirits/shop/action` 仅接受 action=buy、medicineId、quantity、unitPrice、currency=coins、expectedCoins、expectedStock、version=1、server、confirmed=true、requestId（UUID）。
- 按服务端单价和数量结算，余额或持有量变更时要求重新确认。共用精灵药品库存，扣费、发货与订单同事务保存。相同请求重试时返回该笔 receipt、replayed=true 及实时库存，即使用过药也不补发。

### 精灵教室（第 368 批）

- GET `/api/spirits/classroom` 返回本人在线小屋的 profile、serverTime 和 classroom（本时段或下次开放区间、课表、随身精灵、当前课程、学分、结课计数与最近记录）。POST `/api/spirits/classroom/action` 共用 requestId（UUID）、confirmed=true、version=1、server。action=enter 另传 subject（primary、middle、college）、instanceId、expectedXp、opensAt。finish 和 leave 仅另传 lessonId。
- 按服务端时间核对开课与可容纳课时，每次仅锁定本人一只精灵。提前退课无奖励，到点只可结课，过时仍能领取。课时、精灵经验、学分、当前课程和请求回执在同一事务中更新。重复请求返回原 receipt 和当前状态，原单不能作用于下一课。`/api/spirits` 有进行中的课程时返回 spirits.classmate 实例号。

### 精灵教室学分抽奖（第 369 批）

- `GET /api/spirits/classroom` 追加 `classroom.raffle`，包含 cost、prizes、draws、hasSpace、last、available。保留原 last 听课记录。available 表示上次同类药品当前数量或该枚蛋是否仍在等待孵化，不能用于再次领取。
- 原 `POST /api/spirits/classroom/action` 传 draw、version 1、requestId、server、confirmed true、cost 100、expectedCredits、expectedDraws。只接受本人在线小屋且未在课中，先核对余额、累计次数和含预留的总容量。服务端等概率选一项，扣学分、加订单、发奖在同一事务完成。精灵蛋回执含 eggId，道具含操作前后数量。
- 相同请求回原回执及实时余额，同编号改参数冲突。余额以后再次累到 100 也不能重复提交旧报价。拒绝自填奖品、溢出库存及满仓，兼容只有课程记录的存档。

### 使命之塔面具三至五层（第 370 批）

- 三层 1014、四层 1019、五层 1024 在开战目标中分别增加 `mask:tower-flame`、`mask:tower-bear`、`mask:tower-eagle`。均为本地键，originalItemId 为空。塔战的 towerMask、itemsGranted、towerMisses 与第 355 批同义。
- 结算只用本场目标实际携带的奖项。兼容只有武器的旧目标，保底进度、同日结算和领取记录保持不变。

### BOX 乐园精灵雪糕（第 371 批）

- `GET /api/spirits/sundaes` 返回本人两件道具的恢复量、实时数量、领取状态与原收据。`POST /api/spirits/sundaes/action` 只收 claim、version 1、server、id（mousse 或 kaleidoscope）、confirmed true 和 requestId。
- 限本人在原站台公开场景 2。每人每种唯一，背包增量和收据同事务提交。相同编号同参数只读原单和实时库存。消耗走 useMedicine 或单人战斗现有 medicine 回合。

### 镜像经验（第 372 批）

- 精灵状态 mirror 的 entries 按点返回首次挑战的 firstXp、本次可得 xp 和已经入账的 earnedXp，地图汇总 earnedXp、remainingXp。去掉此前统一的地图 xp。
- 开战只需原有的精灵实例和光点。服务端将经验记录在 fight.mirror.xp，首次获胜按光点写入 mirrorRewards，战报 reward.xp 为实际所得。旧胜场和旧战斗缺少数值时保留 12，重赛为 0。

### 镜像首胜收获（第 373 批）

- 开战时服务端将对手、概率和奖池写入 fight.mirror.bonus，仅新首胜有此字段。实际获胜才抽一次。reward.drop 和 mirror.entries[].drop 为本次与按点保存的结果，null 为未掉落，缺省表示没有本轮抽取。上限前可放入仓库的蛋记录 eggId，手动开始孵化后按服务端的 hatchMs 计算到期时刻。
- POST /api/spirits/action 的 collectMirrorEgg 只接受 point。本人的光点收据 pending 为真且在原地图、站台与实时房间匹配、仓库有空位才入托盘。重复领取返回原 eggId 和 replayed，不增发，孵化取回后仍可核对。

### 镜像寻蛋战（第 374 批）

- 本图目标的 canHunt 为真时可向 startFight 的 mirror 模式额外传 hunt=true。普通首次挑战和奥运复战不传。开战与结算复核旧胜场、未得蛋及场景，断线后沿用 fight.mirror.hunt 与开战概率。
- 每个光点在原 mirrorRewards 的 xp、drop 旁存一条 hunt，记录实际胜次 wins、上次对手等级 level、寻蛋结果 drop。未得蛋为 null，待领和已入库均不可再战寻蛋。补领沿用 collectMirrorEgg。

### 精灵恢复费用（第 375 批）

- spirits.restOffer 返回 price 和 trialUntil。非密使 trialUntil 为 null。向 POST /api/spirits/action 的 rest 提交 instanceId、confirmed=true、expectedRevision 和完整报价字段。服务端复算，资格变化报 REST_PRICE，版本失效报 SPIRIT_CHANGED，报价不完整报 REST_CONFIRM。
- restored 返回精灵实例、实际费用、资格截止时间、扣费前后余额和恢复前后 HP、MP。旧版只传实例的请求继续按服务端现价，仍检查精灵状态。

### 精灵成长礼（第 376 批）

- 本人精灵小屋的 spirits.levelGift 返回 threshold、highest、eligible、space 和 claimed。eligible 表示等级足够且尚未领取，空间另看 space。claimed 初始为 null，成功后保留 id、eggId、领取时最高等级 level 和时间 claimedAt。
- POST /api/spirits/action 的 claimLevelEgg 提交 id、server、confirmed=true 和 expectedRevision。服务端校验本人小屋、在场站台、存档版本、等级和总容量。同种重复请求返回原收据和 replayed=true，另选报 LEVEL_EGG_TAKEN。入箱后按已有流程手动孵化。

### 隐卫密使经验卡（第 377 批）

- GET /api/kunta 私有 kunta.envoyCard 含 itemId、available、claimed。claimed 初始为 null，领取后保留 itemId、claimedAt、当时总次数 left。当前剩余次数仍在 supplies.stock，个人名片不返回领取信息。
- POST /api/kunta/action 的 claimEnvoyCard 需要 itemId=60000001、confirmed=true、expectedRevision、scene、server、requestId。核对在场、战斗、密使资格和 100 次上限，写入与兑换共用的持卡数和 supply 收据，spent=0。同一请求重试返回原单，新单已领报 KUNTA_SUPPLY_TAKEN。启用仍用 switchCard。

### 九月探险（第 379 批）

- 隐卫目录 expeditions.raids 和个人存档 kunta.raids 分离，按副本编号保存入场时间、实付密令和精力、逐战胜利记录及一次宝箱。3 号毒蝎巢穴需要先过蘑菇沼泽。
- 在 /api/kunta/action 提交 startRaid 或 openRaidChest 均需 areaId、scene、server、requestId、expectedRevision 和 confirmed=true。开战另传 gate、depth、orders、energy，首次按目录确认消耗，续战两项均传 0，费用、对手和解锁进度以服务器核验结果为准。复用 expeditionTurn 和 leaveExpedition。维护期间禁止新开战。
- 通关后单独确认开箱。宝箱按副本存一份奖励凭据，材料持有量由已开箱奖励和其他来源汇总后扣除已用量。独立路线不改常规探险关卡进度。

### 突袭火焰山（第 380 批）

- 4 号热刺迷城在 gravelDesert。startRaid 首场核对 orders=50、energy=30、depth=1，后续消耗均为 0。五场进度与 3 号毒蝎巢穴分别核对，openRaidChest 只发当前副本的材料。

### 诺亚遗迹供氧（第 381 批）

- deepSea 的 6 号九月探险沿用 startRaid，每战另传目录中的 airMs=36000，orders 和 energy 均为 0。其他副本不传 airMs。水下每战各有 oxygen（时长、周期、开放区间、补给上限、已取 count、上次取包 lastWindow）。所有时钟从 startedAt 算起，以服务器更新的 expiresAt 为截止时间。
- takeOxygen 传 requestId、expeditionId、scene、server、window。window 从 1 开始，开放区间为每周期的 [5000,12000) 毫秒。原单重放返回 air 收据和当前状态，不推进战斗回合。过期按 expired 结算，原因 reason=oxygen。
- openRaidChest 额外返回 maskResult（won、miss 或 complete）及中奖时的 mask，材料、面具、进度、收据同时提交。已有面具不会再领。

### 第五季分榜与隐卫冲冲冲（第 382 批）

- 原争霸赛读取增加 sports.wings，season=5、itemId=60015，now 和 last 沿用原分榜形状。current 为 rush 或 null，closes 后需刷新场次。沿用报名接口。每个单项按本人、四队和周统计，SQL 内用整数十分位累计和排名，接口中的 amount、points、total 已换算成勇气之翼。
- 不新增领分接口。报名后，在同站公共场景完成有实得经验的道场 spar（challenge）或使命之塔战斗，growth.sports 给出 itemId、kind、week、source、amount、total、plays。来源分别是 spar:场次号 和 tower:战斗号。塔战亦可复查 kunta.tower.receipt.sports。存档的开战周不能由客户端传入。记分随角色经验和战斗收据共同提交，原单返回原收据。

### 勇闯试炼场（第 383 批）

- sports.wings.current 增加 course。本人报名、处于周日或周一时，精灵小屋和试炼场的 spirits.course.wingWeek 表示参赛周。对照 entries 与 limit，只有普通入场生效。startFight 沿用 mode=course 及已有字段，不接受客户端上送赛周和分数。
- 服务端将开战周存入 fight.course.wingWeek。通过该关时连同指南针、经验和宝箱资格写入原事务。fight.reward.sports.kind 为 course，source 为 course:战斗号，amount 为关卡 × 20，total 和 plays 是本周此单项个人累计。重复出招、买入场券、开宝箱、普通试炼和友谊赛均不发本项积分。

### 镜像双倍经验（第 384 批）

- spirits.mirror.double 表示未开战的新首胜是否处于双倍时段，refreshAt 为下一次时段变化的服务器时间。entries 的 firstXp 是基础值，xp 按当前或该场锁定的 xpRate 计算，已胜为 0。earnedXp 反映历史实际记录。remainingXp 合计各未胜光点的 xp。
- 新首胜开战时由服务端在 fight.mirror 保存 xpRate 和 xp，过关前重新核对时间、对手与数值。fight.reward 及镜像记录保存原倍率。不收客户端倍率。仅有经验预告的旧战局按原值，更早的无预告存档仍为 12。寻蛋、复战零经验。

### 夏日战斗经验（第 385 批）

- kunta.battleHours 由服务端给出当日 start、end、active，时段含开始不含结束。tower.summer 和 sparring.summer 仅在加成局记录 at、start、end。结算校验开战时刻，保留旧局原价。实际获得活动经验时 growth.summerXp 为 2，塔战收据同时记录 summerXp。经验卡单独记倍率、消耗和剩余次数。
- 新精灵普通试炼及镜像首胜在 trialOrigin 或 mirror 留存 xpEndsAt，与历史使用的 xpRate 一同核验。只有倍率的旧局沿用 17 点截止，未记录倍率的旧局按旧规则。客户端不能指定时段或倍率。

### 跟随精灵切磋（第 386 批）

- WebSocket spirit-pair 的 duel 仍只接收邀请、接受、取消及带回合号的出招。胜方的 finished 报文附 reward（xp 固定为 50，fromLevel、level 为结算前后等级），其后由 account-profile 下发本人新档。对手只见公开战报和胜方序号，场景其他人不收对局报文。
- 服务端在有效击倒时把 spirit_duel_results 的 pair_id 与个体、经验、前后等级一并写入，重复场次不能再次增加经验。没有另设可领奖的 HTTP 接口。

### 免费农具与播种次数（第 387 批）

- farmSupplies 中 free-speed 为 grow，minutes 为 3。free-food 为 thaw，使用时提交 applySupply、原有 requestId 与 supplyId，外加 plot、day（farm.sowing.day）及 sownToday。服务端在原事务核验种植盆、日期、已播数、库存与冻结状态。成功回执含 plot、day、sownToday、sowRemaining 为 1 和道具余额 remaining。
- farm_sow_thaws 按账号、日期和种植盆记录核发与已使用次数，最多保有一次。sownToday 包括实际消耗的解冻次数，可能大于 10。使用 sowRemaining 判断能否继续种。重试按原回执号核对，当前库存、作物和剩余次数以返回的新快照为准。

### 农场友谊礼包（第 388 批）

- 好友农场的 friendGift 增加 xp 和 items，限额 10，full 表示任一免费药剂没有库存空间。读取不领奖。已进入好友农场时，客户端自动提交一次 friendGift，参数只有 owner 与 day。服务端核对当前会话登记的站台、房间、房主和好友关系。
- 成功后 friendGift 带 before、after（农场经验）、xp、items 与 stock（本次两种药剂各自的最新库存）。farm 是访客自己的最新状态，targetFarm 仍是房主的访客视图，不给出房主农具库存。原友谊礼包回执和唯一索引沿用，新增礼包不改变魔法水晶余额。

### 蝴蝶采粉与房主经验（第 389 批）

- 农场 summonButterfly 的 kind 新增 blue、pieris、apollo、swallowtail，分别对应灰蝶、粉蝶、绢蝶、凤蝶，缺省仍是 pearl。农场 pollen.stock 和目录增加 white，旧库存读作 0。花粉颜色和产量由服务端结算。
- slowButterfly 按抵达记录核对房主、在途时间与减速状态。减速和房主农场经验同时入账，回执含本次经验与前后值。不可重复减速或重复领经验。

### 满天星培育（第 390 批）

- 自家农场响应的 starStudy 提供 rules、phase（idle、research 或 ready）、exchanged，开始后另有 id、startedAt、readyAt。普通种子培育和满天星研发互不占用。
- POST /api/farm/action 使用 startStarStudy 或 exchangeStarSeeds，均传 requestId 和 studyVersion，兑换另传 studyId 与当前 round（已兑换次数）。同账号同一请求复用原回执，旧轮次不能重复发种。请求需匹配当前会话、站台和本人农场。材料、时长、兑换产量由服务端核对，统一返回 starReceipt、receiptId、replayed 和最新库存。

### 送货顾客介绍（第 391 批）

- farm/deliveries 的 merchants 在需要指定介绍人的顾客上带 introducedBy、introducerName、introducerFavor、requiredFavor、remaining 和 legacyAccess。unlocked、canSell 和消息只按服务端进度计算。其他本地收购线路沿用总好感。订单编号继续唯一决定货物、批量和单价。
- 迁移保留旧账本和旧回执，只对升级前已有的农场记录原有奶奶与克拉妈妈的准入资格，不补好感、积分或奖励。新单和旧单都校验成交条件并使用原有请求号去重。

### 城郊收购新增满天星（第 392 批）

- 送货目录的 suburb 新增 panda，订单 guide-panda-26 对应 22000026，只扣持有的满天星收获物。仍使用 farm/deliveries 的 orderId、requestId 与 batches。账表由约束版本 4 升到 5 时不发放旧版资格。

### 四个蝶位与召唤回执（第 393 批）

- 自家 farm.pollen.house 给出已开数量 capacity、四格等级 levels 及旧库存超额数量 overflow。已放飞或待取粉的蝴蝶不占在家位置。
- 新版 summonButterfly 传 kind 与 UUID requestId，返回 requestId、cost、butterfly、receiptId 和 replayed。核对本人农场和在线会话，同号不同种类拒绝。同一笔再次送达返回最初的蝶和最新库存。旧客户端无请求号时仍按主人、库存和魔法水晶校验。

### 用盒晶提前开启蝶位（第 394 批）

- farm.pollen.house 的 fastSlot 是已提前开到的位置，未买时为 1。price 为每次所需盒晶。农场 openButterflySlot 传 slot、unitPrice、currency（crystals）和 UUID requestId。仅能买 capacity 的下一格。
- 回传 slotUnlock、receiptId、requestId、boxCrystals、replayed 及当前农场，slotUnlock.walletReceipt 为同笔游戏钱包回执。原请求重发返回原成交记录与最新余额。若已达到免费等级，拒绝新的购买。

### 端午种子（第 395 批）

- 农场主人可见 prince，包含北京时间日号 day、weekend、items、数量、已领日数 count、limit、claimed、canClaim 及 nextAt。提交 princeSeeds 和当前 day，必须身处自己的农场。服务端按账号和日号去重，返回 seedGift、receiptId 与最新农场。过期的领取请求不能消耗新一天的名额。

### 王子的精灵蛋（第 396 批）

- 仅主人农场返回 prince.egg。材料清单 materials、可选种类 choices、needsStarter、space、claimed 和 inTray 由服务端读取。用 princeEgg、speciesId、offerVersion 1 与 confirmed true 确认，需本人当前农场连接。服务器事务内检查收获品和预留仓位，扣料、放蛋、记回执。成功返回 princeEgg、receiptId、replayed 和最新状态，同一选择可查回执，不同选择不重复发奖。

### 快乐过端午（第 397 批）

- 复用 /api/summer 及 /api/summer/action，故事名 duanwu。books.duanwu 含 step、marks、dates、done、ticket，采集时用 marks 的低两位区分艾草和菖蒲。提交 basket、pick、hang、tale、cone、rice、knot，采集与问答还需对应的 answer。采集要在本人当前站台和场景，两个采集点互相独立。完成时竹篮得 1 颗本地蜜枣 duanwuDate，独立于红枣和大旺红枣。使用相同请求号核对上次回执，步骤已变、答案不同或票据失效时重新读取。

### 王子的酷炫大礼包（第 398 批）

- 本人农场 prince.gift 显示 sofa、materials、dates、requiredDates、space、owned、claimed 和 version。用 princeGift、offerVersion 1、confirmed true 向农场提交，服务端在同一事务中核验并消耗仓库收成和快乐过端午竹篮中的蜜枣，添加永久家具并记账。成功返回 princeGift、receiptId、replayed 和当前状态。无仓位或材料不齐不会扣物，已领取可查同一回执。

### 农场动态（第 399 批）

- GET /api/farm/activity 不带参数，限已同步至本人农场的当前连接。返回 serverTime 和 events，每条含 kind、direction、value、at、name。level、openPlot 的 direction 为 growth，value 为新级别或盆号，本人用 name 空值表示。friendGift、closeWater、butterfly 标明 incoming 或 outgoing，name 是另一方昵称。每次读取核验现存好友及建立时间，返回最近 20 条，不附盒号、原始回执或钱物。升级使用 farm_level_events，其他行为读取 farm_receipts。

### 农场邻居（第 400 批）

- GET /api/farm/neighbors 返回 serverTime、own 和 neighbors。own.sign 是本次操作的木牌编号，own.until 为 0 时尚未挂牌。POST 同路径提交 action 和 sign。post 主动挂牌 5 分钟，重复提交不延长。remove 撤牌并更换编号。card 另带 peer，可在双方仍有效时取公开名片地址。两种请求都不收查询参数。
- 仅限自己的农场与本次登录。列表只含临时牌号、昵称、农场等级与到期时间，排除现有好友、双方任一屏蔽、不同站台、访客房间和离线者。操作不创建好友申请、不改农场数据或社交权限。

### 夏日惊喜首击（第 401 批）

- 新开的塔战和探险沿用 ownedLoadout.talisman 中的 relic:61020023，summerCaseVersion 为 1。第一次武器攻击时服务端保存 skill，其中 key 为 summer-case，turn 是从 1 开始的触发回合，damage 为 15 到 300 的额外点数。防守和凝神不触发。跳过动画使用同一回合算法，重发保留原值。

### 使命之塔的夏日惊喜进度（第 402 批）

- 已登记角色读取 `kunta.summerCase`，含 `wins`、`goal` 和 `owned`。服务器用角色进度及实有的 `relic:61020023` 计算。尚未获得且开战符合时段时冻结 `tower.summer.caseStart`，先前已开的战局不补记。
- 塔战的有效首胜按原时段与领奖记录核算，`receipt` 与 `growth` 同存 `summerCase.{before,after}`。达到 3 时在 `itemsGranted` 附同一个实例，沿用法宝装备流程。与当前胜利、首胜奖励、榜单积分同事务，不接收客户端次数或物品编号。

### 黑洞十月探险和跳踢（第 404 批）

- `blackHole` 的 `startRaid` 用 `areaId=9`、`depth=1`、`orders=0`、`energy=0`，不传 `airMs`。`boss` 的星数与旧等级建议仅用于展示。`openRaidChest` 核验佩戴和胜利进度，账本与六关分开。
- 服务端冻结 `target.counterSkill` 的名称、周期与加伤。`expeditionTurn` 沿用武器攻击、格挡、凝神，触发时保留最近一次 `counterSkill.{name,turn,guarded}`。先手卡打断时附 `preempted=true`，本回合不反击。客户端按确认过的体力与回合播放，刷新不多算一招。

### 海底神殿首领战（第 405 批）

- 深蓝海底的 `areaId=10` 使用 `startRaid`，`depth=1`，入场密令和精力均为 0。无需携带 `airMs`，无取氧动作。确认入场与开箱都需有效的鲨鱼帽。`openRaidChest` 记录发放的蝴蝶贝和大嘴章鱼面具结果，与 6 号诺亚遗迹、常规六关分别结算。
- 宝箱按钮按 `mask` 对应六关的 `bossMask`，查看和定位只读。已在其他途径获得同一面具时，保留原实例。后来补打获得面具不更改旧宝箱的 `maskResult`。

### 远古地洞（第 406 批）

- `raid` 的区域 8 要求 `jurassicForest` 和 `explored['sentry:1277']`。六关同名首领的记录不作守卫凭据。未满足时返回 `RAID_LOCKED`，不收费，原有守卫胜利有效。新路线沿用分段进度与单次开箱机制，展示 `cave.range` 和 `cave.maskName`。

### 守卫教学楼（第 407 批）

- 校园的 `startRaid` 区域 1 由服务端逐个查验 `campus.guards` 对应的场地胜利，缺任意一人返回 `EXPEDITION_RAID_LOCKED`。首次确认 25 密令、15 精力，已有入场记录的后续战为 0、0。
- 各战按目标的 `prizeMask` 独立结算，`receipt.drop` 与对应的 `raids[1].wins[i].drop` 保存同一结果。仅 `won` 附带面具，`miss` 未得，`complete` 已有。面具和经验随胜利写入，材料仍需 `openRaidChest`。

### 夺回实验楼（第 408 批）

- `startRaid` 区域 5 与区域 1 共用 `campus.guards`，各自收取 25 密令、15 精力。`campus.round` 为校园攻略中的顺序，不作额外付费或开箱前置条件。区域 5 的面具只在通关礼包结算，记录在 `raids[5].chest`，不占教学楼三次掉落。

### 夏日塔战密令（第 409 批）

- 私有 `battleHours.ordersEnd` 只在对应日期返回，预览区间左闭右开。开始塔战时若命中，保存 `tower.summer.ordersEnd`，结算按开战时刻复核。已领奖、未完成和无掉落不显示翻倍，实际翻倍时 `tower.growth.summerOrders` 和 `receipt.summerOrders` 为 2，`ordersAdded` 已包含加成。无标记的旧战斗不追补，跳过和重试沿用同一战局。

### 道场掉落数量（第 410 批）

- 有资格的 `sparring` 回执和事件存 `ordersEnd`。客户端仍只回交原有拾取序号列表。`sparCollect` 按原对战和受理时间核对，活动中返回 `pickup.orderFactor=2`，`ordersAdded` 为实收，与 `growth.ordersAdded` 分列。无标记时每枚仍为一份，收徒不生成掉落计划。

### 六月副本双倍经验（第 411 批）

- 仅活动日返回 kunta.dungeonHours 的两组北京时间起止毫秒。开战时服务端为有效首胜目标记录 expedition.dungeonSession，结束按 startedAt 复核。适用且确有经验时，战报及副本胜绩返回 dungeonXp 2，xpAdded 仍为封顶后的实际值。旧战斗没有标记时不追补。
- 经验卡只在实际经验高于免费加倍部分时消耗。活动不改变材料、面具、入场费及勇气之翼。

### 勇闯龙骨沙丘（第 412 批）

- 砂砾荒漠的 startRaid 使用 areaId 7，依序 1–3 战，首次确认 orders 和 energy 均为 0。与同场 areaId 4 及普通六关分开保存。副本说明的 dune 含原建议等级和面具名。
- openRaidChest 只认三条连续胜绩。一次给 3 份钻石砂，面具共用 mask:boss-7-1。未抽中可以回普通第一关挑战，打开记录不再抽取。

### 车站密使体验（第 413 批）

- GET /api/station-trial 只认本人在中央车站的当前会话，返回 station。mode 分 original、replay、ready、closed 和 claimed，前两者含 windowStart、windowEnd，closed 有 retryAt。仅领取后含有效收据。时刻以服务端毫秒计。
- POST /api/station-trial/action 只收 action、requestId、ticket、windowStart 和 confirmed。start 须传空时段并单独确认，claim 核对时段和到期时间。开始与领取均写独立流水，重放只读原单。七月领取不会消费 dream_trials 的三个格子。
- 有车站体验的玩家到城东查看日历时，trial.station 仅带 claimedAt、from、expiresAt。两份日历按时间顺延，精力按连续区间计算，过期的空档不补时间。

### 隐卫七月赠礼（第 414 批）

- 个人 kunta.pillow 记录三处入口 7、6、4，领取地点 scene、claimedAt 和剩余 left。claimPillow 需 itemId 为本地标识 july-pillow，confirmed 为真，带当前 scene、server、expectedRevision 和 requestId。服务端检查在线本人、公共场景和战斗状态。supply 收据记领取时 5 个，重放后以当前 left 为准。
- 有余量时同时列入 dojo.tonics，回本人道场使用 useTonic。只扣专用余量，trainingReceipt 中 energyAdded 为实收，left 为操作后数量。满值不扣，不进入普通背包、兑换目录或玩家公开资料。

### 农场密使赠送主题乐园（第 415 批）

- 自己的 `farm.supplies.parkGift` 返回有效体验到期时间 `trialUntil` 和历史领取记录 `claim`，没有时各为 `null`。访客不返回赠礼或背景仓库。
- `POST /api/farm/action`，`action=claimPark`，提交 `supplyId=park`、`confirmed=true`、`requestId`、`trialUntil` 和原有效期 `leaseUntil`（没有生效期限时传 `null`）。只接受本人同站在场操作。体验或续期起点改变须重新确认。与购买共用 360 天上限和过期选中项清理。
- 收据包含 `cost=0`、`claimedAt`、`from` 和 `expiresAt`。赠送单、背景与领取标记同事务提交，每人最多一次。重试原编号查原单，旧单不恢复已过期背景。

### 六关版面具推荐等级（第 416 批）

- `GET /api/kunta/catalog` 的 `expeditions.areas[]` 在有同期资料的十个六关副本上提供 `recommendedLevel`。缺资料的四地和野怪省略该字段。关卡 `level` 与装备 `levelReq` 沿用本地数值，独立副本 `raids` 不取此推荐值。排序查缺不写存档，仍按实际通关记录开关。

### 样板房整套打造（第 417 批）

- `GET /api/home/model-set` 无参数，只返回本人 `profile`、`home`、`serverTime` 和蘑菇洗手间 `plan`。九行 `costs` 含数量、现有库存和来源。`known` 是已做过或已有的设计，`space` 是空余容量，`where` 是允许确认的自家房间，`week` 和 `ribbons` 是当前第一季资格，`order` 为原整套收据。
- `POST /api/home/action` 传 `action=craftSet`、`modelId=32000011`、`version=mushroom-bath-20130424-v1`、`requestId`、`confirmed=true`、`room`、`server` 和 `week`（无第一季计分资格时为 `null`）。以当前账号同站、同屋、同会话重新校验。农场收成、家具材料、五件家具、第一季分数与整套记录同事务保存。第一季使用已有单件算法累计五件。没有其他赛季分。
- `home_pattern_receipts` 的 `piece_id=set:32000011` 保留整套记录，和单件共享请求编号及限额。原请求重放回原单，不重扣。单件已打造或持有时整套不再可用，整套完成后也不再发放其中任意单件。

### 样板房图纸（第 418 批）

- `POST /api/home/action`，`action: "useModel"`，传 room、server、modelId、planVersion 和 UUID requestId。校验当前会话、本人格子屋、站台和设计目录。首次版本 0，换图或停用（modelId 传 null）后各增 1。重复同一笔回最新状态，旧版本、相同设计重复使用、同号异参均 409 MODEL_PLAN_CHANGED，客户端重读。
- 自己的 home.modelPlans 按房间返回 modelId、version、requestId。停用保留最后的版本。旧档没有此字段，访客不返回。使用图纸与个人修订号一起写入，不触发商品、材料、积分或家具摆放结算。

### 已用图纸布置空房（第 419 批）

- `POST /api/home/action` 使用 `action: "applyModel"`。带当前图纸的 modelId、room、server、planVersion、新的 UUID requestId 和升序 slots（从 0 开始）。仅当前会话在本人房间时有效。只接收现有可用家具完整清单，实际坐标、朝向、可用份数和空房由服务端核对。不会改动墙面、活动分和库存总量。
- 写入后返回 modelId、placed、room、home 与个人资料。图纸版本加 1，layout 记录槽位 slot 和摆放 id。原单重试逐项检查实际摆放，已收回、移动、换套、库存变化时重读，不自动修改已布置的房间。成功后只通知同屋访客重新读摆放。预览、换图、停用、重放不通知。

### 朋友的精灵联谊（第 420 批）

- 现有 WebSocket 的 `spirit-pair`、`mode: "meet"`。好友邀请时有 meetXp，10 表示本对今天尚未领奖，0 表示已领。非好友不下发该项。客户端只选动作，不传经验。房间核对两人到最后一招，跨北京时间零点须重新邀请。
- finished 包同时揭晓 choices。首次完成时每端各收自己的 reward（xp、fromLevel、level），不下发对方存档。服务端将双方跟随个体经验、个人资料版本与 spirit_meet_results 一起写入。互动编号唯一，按自然日和排好序的一对账户去重。重新登录、调换邀请顺序和更换跟随精灵不能再领。

### 友谊 PK 陪练次数（第 421 批）

- 展台和访客自己的 spirits.practiceRivals 返回 challenge 和 remaining。只投影开启陪练的有限公开属性，不返回主人个体编号、背包或计时。主人自己的 practice.remaining 按个体记录余量。发起 `startFight` 时照传刚读的 challenge，开局后通过原房间的 spirit-display 更新在场访客。挑战资格过期或余量已变请重读，余量耗尽返回 PRACTICE_LIMIT。
- spirit_practice_days 按主人、精灵个体、北京自然日记入场次数。写入战局与扣次同事务。存档中的 friendship 保存当日第几场（attempt）与原陪练授权，后续回合不再占名额。已满两次仍可打完已开的战局。胜利时 reward 的 xp 和 levels 跟出战者、sports 跟第三季同步写入，已结束回合不重复发放。

### 普通好友陪练（第 422 批）

- 主人 practice.contest 表示当前是否为友谊赛时段。`shareTraining` 开启时可以明确传 `audience: "friends"`，对已通过好友关系核验的访客开放至本周结束。不传则沿用原有的赛期授权。停用不传 audience。旧邀请和已过期的授权都不会默认扩展。
- 非参赛场次的展示记录含 `ordinary: true`。服务端按报名、时段和主人授权返回对应 challenge，重新报名后需重读展台。个人奖励单独记在 reward.xp 和 levels。普通挑战没有 sports 字段，赛后不会因新报名或换日追加积分。

### 八一小篮筐（第 423 批）

- GET `/api/station-basket` 只读，返回当前站台与个人的 `station`，包含场次、窗口、下次重温时间与原收据。POST `/api/station-basket/action` 仅接收 `action`（start 或 claim）、确认值 true、请求号、当前 ticket 和 windowStart，开始重温时 windowStart 为 null。必须在中央车站本人在线，变更站台或会话要重新读取。
- 时间区间含起点不含终点，同一天至多开一场个人重温。独立表 `station_baskets` 按人、场次保存，发帽和收据同事务，同一请求号重放返回原单。已持有 10044 保留原件，新发写入永久盒帽且限制摆摊。七月密使体验的接口、时段、原表与到期计算不变。

### 精灵商城夏日赠礼（第 424 批）

- GET `/api/spirits/shop` 在 `shop.summer` 返回本人的体验截止、四项库存与领取记录。POST `/api/spirits/shop/action` 新增 `summerKit`，传 version 1、server、until、confirmed true、requestId。仅当前在线会话、原站台的本人精灵小屋可领，按提交时服务器体验截止核对。
- `spirit_summer_kits` 每人一份，药品、角色版本与收据同事务，商城上次购买单独保留。重查返回当时的清单和当前库存。用完不补发，和商城购买不能共用单号。

### 八一登录日历（第 425 批）

- GET `/api/online-gifts` 返回 `onlineGifts.august`，含活动时间、日历序号、活动内的连续天数、七档内容和个人领取记录。只读取已有登录记录，打开不启动个人重温。POST `/api/online-gifts/august` 提交 action（start 或 claim）、requestId、confirmed true、day、server、start 和 streak，开场时 start 为 null、streak 为 0。
- 只接受当前在线的本人会话。实际日期和奖励由服务端确定，首次写入固定本场时间。独立表 `august_login_events` 绑定已记录的登录日，按人和日限制一次领取。个人背包、农具仓库或精灵背包的写入与收据同事务，跨日重试同一笔不重发，不改变三档在线礼包或普通登录奖励。

### 密使八月活动（第 426 批）

- `GET /api/envoy` 的 `envoy.cap` 返回赠帽资格、已有/寄售情况和本人的收据。`POST /api/envoy/action` 以 `action=warrior`、`week`、赠帽专用 `ticket`、`confirmed=true` 和 `requestId` 确认。周薪使用独立票据。
- 服务端在事务内复核体验期、背包容量、同款和寄售情况，按同一服务端时刻写入 10254 和领取记录。重试原请求可重读收据，不重复发帽。

### 师徒关系与收徒确认（第 427 批）

- `GET /api/kunta/sparring` 的 `visit.venue.school` 给出本人已用名额、上限 4、不可收徒原因或当前关系标记 `seat`。师父和徒弟名片中的 `apprenticeship=true` 表示跨日保留。旧版道场留名沿用原过期时间。
- `POST /api/kunta/action` 的 `action=spar, mode=recruit` 增带该标记，服务器在同一事务核准目标、师父、公开战力版本、名额及师门关系。战斗成功时将徒弟归入胜者名下，回执 `sparring.school` 记录原标记、师徒双方、已收人数和上限。失败仅原样返回标记。旧请求不带标记时只兼容当日留名，不能动已成立的关系。

### 师门管理和考验（第 428 批）

- 本人道场 `GET /api/kunta/sparring` 返回自己的师父与徒弟名片及关系标记。管理时 `POST /api/kunta/action` 提交 `action=dismissPupil`、`target`、`seat`、`confirmed=true`、`day`、`server`、`expectedRevision`、`requestId`。只有当前师父可操作，返回 `dismissal` 核对双方与原关系。
- 出师用 `action=spar, mode=graduate`，带本人所见师父的标记，目标与对手都为原师父。`sparring.school.graduated` 以实际胜负为准。成功逐出或出师时双方收到原有的道场变更通知，仅重新读取各自资料。

### 师父驾到（第 429 批）

- 当前徒弟查自己的道场，`visit.venue.holder.aid` 表示可领、可用、用过或师门已变。`POST /api/kunta/action` 用 `action=claimMentor`、`target`、`seat`、`masterRevision`、`confirmed=true`、`day`、`server`、`expectedRevision`、`requestId` 确认。领取人按日唯一，回执为 `aidClaim`。只有本人私有 `kunta.mentorAid` 返回有效可用的助战。
- `startTower` 可选带 `mentorAidId`。开战时核对当日未用状态及当前师徒关系，在同一事务绑定塔战。威力只读服务器领取快照，`tower.mentorAid` 标出触发与回合。未选择时使用原有请求和结果。

### 师父奖励（第 430 批）

- 仅在 `GET /api/kunta/sparring` 本人道场的 `visit.venue` 中提供 `rewards` 与当前徒弟的 `growthXp`。其中 `xp` 含离开时封存的 `past`，`paid` 和 `available` 分别为累计实领和当前可领盒币。旧师门只保留合计数。
- `POST /api/kunta/action` 提交 `action=claimMasterReward`、`day`、`server`、`expectedXp`、`expectedPaid`、`confirmed=true`、`expectedRevision` 和 `requestId`。经验或已领数变化时刷新明细，服务端按实际增量定价，同时保存账本、钱包及 `mentorReward`。重试返回原收据和当前资料。

### 道场与擂台（第 431 批）

- WebSocket 加入 `leitai` 的前置场景可为同站台的 `meditationRoom`、`midao` 或重连时的 `leitai`。拒绝无前置场景和跨站直入。道场门 `dojoRing` 与擂台回程 `ringDojo` 不涉及挑战结算。

### 九层首领面具（第 432 批）

- 目标 1029、1034、1039、1044 的 `towerMask` 新增本地藏品 `mask:tower-clown`、`mask:tower-general`、`mask:tower-knight`、`mask:tower-fox`。首胜与武器独立判定，沿用同一回合事务和各自的未获计数。已开战但快照未含面具的旧记录仍按当时的藏品结算，不回填旧首胜、不吞未获计数。
- `guide-179530-mask-local-stats` 标注名称有记录而数值为本地配置。本人背包的 `instanceId` 由服务端签发，公开卡片只带装备外观与属性。

### 昆塔山洞训练营（第 433 批）

- 已登记隐卫在本人所在的公共山洞 `9` 调用 `GET /api/kunta`，返回附带 `camp`。含北京时间日期号、开放起止时间、开放标志、当日已得面具、三项陪练和最近一场记录。公开名片不带训练、收据和装备实例号。
- `POST /api/kunta/action` 沿用 `requestId`、`expectedRevision` 和当前 `server`。开局传 `action=startCamp`、`day`、`drill=stamina|strength|agility`、`mode=challenge|practice`、`confirmed=true`。服务端按当天开放时间、领取记录和持有装备重算模式，已变化时要求重新确认。
- 回合传 `action=campTurn`、`campId`、`turn` 和 `move=attack|defend|focus`。收招用 `action=leaveCamp`、`campId`、`turn` 与 `confirmed=true`。本人同会话同站台，战斗中锁装备，离场或超时解锁。实际战果、最后一击、面具实例、每日记录、请求收据共同提交。重试不再入袋。

### 训练场突发事件（第 435 批）

- 本人车库的 `POST /api/garage/action` 可选 `{action:"train",instanceId,mode,incident:true}`，与 `lesson` 互斥。模式与五种倍率见 `catalog.modes` 和 `catalog.incidents`。未结算时只显示基础 `xp` 和 `incident:true`，依旧通过 `finishTraining` 或 `quickFinish` 领取。
- 结算后的 `training.incident` 提供 `id、name、tenths、baseXp`。`training.xp` 为实际小车经验，`tenths` 以十分之一倍为单位。本人 `garage.lastIncident` 保留最近一份事件收据。使用原方式和同一训练号重试返回 `replayed:true`，非积分时段的事件单在 `garage_training_results` 使用周标记 -1，仅用于恢复，不进入第四季分榜。

### 好友赛车声望赛（第 437 批）

- `GET /api/garage/pk` 中的 `garagePk.contest` 提供赛事版本、费用、物品编号和三档本地奖励。`POST /api/garage/pk/action` 的 `invite` 和 `accept` 均显式增加 `contest:true` 才表示声望赛，仍要提交原有选车、邀请号、操作号和版本。旧按钮不可代为同意新赛制。拒绝和取消沿用原接口。
- 只在服务端确认双方完赛后扣发起方 2 扳手，自动结算。各自 `pk.receipt.fee.wrenches` 和 `pk.receipt.reward` 给出实扣、实增、结算后余额与声望编号 60023。不同赛制共用单场双人完成记录、车饰抽取和任务证据。本人车库 `garage.racingReputation` 从 0 开始累积，访客不返回该字段。

### 小车神排行榜（第 438 批）

- 本人车库读取 `GET /api/garage/ranks`，返回 `server`、`visible`、`version`、`personal` 和 `rows`。从同一站台的已完成声望赛及双方个人收据统计，普通场、未完成和重复读取不计入。未公开时个人名次为 `null`。他人不返回账号，屏蔽位仅保留名次和隐藏标志。
- `POST /api/garage/action` 使用 `{action:"rankVisibility",rankServer,visible,version}`，服务端按本人和当前站台读取，公开至少需要一次有效声望赛。成功后版本加一，原请求立即重送只回显当前设置，拒绝过期设置，不改赛车和余额。

### 训练场盒晶快速完成（第 439 批）

- 本人新开非教学训练标记 `crystalSpeed`，有适用任务才附 `trainingWallet`。`POST /api/garage/action` 使用 `{action:"crystalFinish",trainingId,requestId,confirmed:true,currency:"crystals",price,walletRevision}`。校验本人实时车库、未到时的训练项目、服务端剩余分钟数向上取整和钱包版本。
- 钱包消费 `garage-training:<训练编号>`、小车经验、事件、周榜和训练收据共享事务。`training.payment` 含消费单号、盒晶金额、结算前后余额、版本、项目、原结束时刻和支付时刻。`crystalsUsed` 只统计蛋晶。本人 `lastPaidTraining` 跨周保留，按训练编号重送同一确认回原单，金额、版本、操作号或结算方式改变时拒绝。

### 悬赏求助（第 440 批）

- 在隐卫道场 `GET /api/bounty`，`bounty.help` 返回个人求助、接下的求助、当前可见的好友求助和当天最近一次助战目标。公开字段仅有昵称、目标号和求助引用，不显示账号。屏蔽或站台不符时不再显示对方昵称，可撤回或退出。
- `POST /api/bounty/action` 使用原 `id,ticket,requestId`，`action` 为 `announce` 发布，`withdraw` 撤回，`assist` 接手，`release` 退出，后三种须附 `signal`。一次只能协助一人，退出后旧引用失效。重试核对原单，未完成的求助北京时间次日零点过期。
- `kunta_bounty_help` 关联当天的令、接受记录和胜利收据。只有接下后才开始、同一协助关系且现场胜利的普通副本可结算 `receipt.assist`。同时写入委托人的完成标志和协助者的战果。本人仍需 `collect`，成功未交的令跨天可领。

### 车库车位（第 441 批）

- 有藏车时 `garage.parking.spaces` 按六个位置返回 `id,level,open,instanceId` 和适用的 `card`。空位使用空字符串。只有自己有 `parking.version`。旧档读取不写入，当前赛车在 1 号位，其余停放位置按实例编号保存在 `garage_state` 内。
- `POST /api/garage/action` 使用 `{action:"parkCar",space,instanceId,previousId,version,requestId}`。只允许本人实时车库、空闲、已开放的 2 至 6 号位。空字符串为收回。服务端按原位置判断交换，核对版本和原车，紧接着重送同一确认返回原收据。选车或开始训练换入已停的车时，原来的 1 号车补到它空出的位置。

### 车位卡（第 442 批）

- `GET /api/garage/workshop` 的 `catalog.parkingCards` 提供两档卡片。价格来源为 `local-parking-v1`，未指定原价。仅本人在自己车库开市场后可 `POST /api/garage/workshop/action`，传 `action: buyParkingCard`、`requestId`、`expectedVersion`、`server`、`marketReceiptId`、`offerId`、`price`、`currency: energy`、`confirmed: true`、`parkingVersion`、`expectedEnergy`。
- 同事务校验装备、车库等级、空闲状态、车位、市场凭据和余额，扣能量并记下开位凭据，增加车位及工坊版本，写市场购买记录后复核任务。返回 `purchase` 含 `space/card/energyBefore/energyAfter/parkingVersion` 等。请求重送不重复扣款，重读市场核对当前状态。访客没有代购入口。

### 研发进度与停车（第 444 批）

- 本人车库视图在有活动中的研发时附加 `garage.newCar`，只含 `startedAt` 与 `readyAt`。按服务器时间展示，访客视图无此字段，计时结束不自动入库。开工、完成及快速完成仍用现有工坊接口。
- 收车时比对工坊回执的 `receiptId/jobId/outputInstanceId` 与新车的 `researchJobId`。点放入车位先重读车库，核对版本、实例、研发批号和空位，确认后单独提交 `parkCar`。车位变化时不替玩家换车。

### 金字塔八月拍卖会（第 445 批）

- `GET /api/auction/august` 要求 1 至 20 号站台的本人金字塔在线会话。返回服务端场次和截止时间、两款拍品、上一场、免费筹码、票据和自己的 `prizes`。其他站台曾经拍得时提示原站台，页面不能更换领奖站台。只有标题区分周年开场与本地重温。
- `POST /api/auction/august/bid` 使用 `{slot,item,step,ticket,requestId}`。仅接受 10037 或 10038 及步长 1、3、5，按本服当前领先价、余额和是否已有同款核定。共用竞价表时以 `august/` 区分图卡，互不记入图册或占用筹码。
- `POST /api/auction/august/claim` 使用 `{server,slot,item,price,confirmed:true,requestId}`。服务器检查落槌后最早一笔本人胜出记录、同款背包和寄售状态。`auction_hat_claims` 的账号与物品、账号与请求、站台与场次及物品分别唯一，写入与背包同一事务。只有对应领取回执和当前背包一致才能显示已收入背包，丢包可重发原单或只查结果。

### 密使成长与登录积分（第 446 批）

- `GET /api/envoy` 与原动作响应的 `envoy.growth` 只读本人，包含首次开始 `startedAt`、已满天数 `days`、下次成长 `nextAt`、两种登录天数 `activeLogins`、`expiredLogins`、总分 `total` 与北京时间最近七天 `recent[{day,base,login}]`。时间为毫秒，未开通过或当前无下次成长时相应字段为 null。
- 从合并后的 `trialPeriods` 和 `online_gift_days` 按请求时刻计算。登录取当天首次记录，已在当日生效的体验开始日也算有效。当日到期后又开通时由 1 分改记 2 分，不累加。不回写档案，不传给他人，不提供补签或直接写分的动作。

### 同场密使红名（第 447 批）

- 车站、城东体验领取成功时，沿用 `receipt.changed` 通知外观变化。开重温窗口和重放不广播。既有领取凭据照常使用，重连按服务器实际体验时段核定。
- 同房间 `presence.self`、`presence.players`、`joined.player` 和 `profile.player` 在有效时仅添加 `redName:true`，完整外观中省略时清掉旧颜色。走动包不改状态。连线内部保留到期时间，已有会话检查会核对续领或到期，重进重新计算。没有向他人公开到期时间、领奖凭据或积分。

### 商城密使专属盒帽（第 448 批）

- 登录后读 `GET /api/envoy` 的 `envoy.shop`。公开商品表仍供预览。购买走 `POST /api/envoy/action`，提交 `action: "buyHat"` 及 itemId、price、ticket、week、confirmed、requestId，保留当前会话和站台校验。
- 有效体验、当前周和领取凭据、六款标价、余额、背包容量、旧编号及托管状态由服务端检查。泡泡豚用目录编号 paopaotun，与 10197 视为同一顶。扣盒币、加永久帽、商城任务和 envoy_hat_sales 凭据一起落库。同一账号的同单可在过期后查回，换凭据或改商品不复用。客户端核对原单、金额和背包后才显示完成。

### 家居店密使红标（第 449 批）

- 商品来自 `/api/life/catalog` 的 showroomPreviews 和 envoyDecorations。旧客户端保留预览。本人 `GET /api/home` 在体验有效时返回 home.envoyUntil，参观他人时不返回其体验期限。
- 本人的 `POST /api/home/action` 沿用 checkout，七款红标另带 room 和 envoyUntil。新单核对自己的小家、当前连接及站台、体验到期值、数量、货币、标价、余额和容量。旧 buy、checkoutGift、仓库赠送和跳蚤市场不能转让。购买意图含房间和体验期限，与普通订单共用 home_furniture_orders，同一单到期后也能查询。
- 客户端同时核对回执的订单、购买人、商品、价格、数量、房间、时间、个人库存和仓库总数。红标家具和装扮赛奖品沿用摆放目录，参加装扮赛只分享确认时的布置。

### 密使灵哨（第 451 批）

- `GET /api/envoy` 新增本人可见的 `envoy.whistle`，含 10190、持有终点、是否可领用与背包冲突状态。原确认接口新增 `action=whistle`，沿用周次、场景与体验票据、请求号、明确确认。账号与本次体验截止时间唯一。重试先核对原收据，再判断新请求的体验、背包、托管和容量。
- 领用写入限期盒帽记录和 `envoy_whistle_loans`。延长只改带专属来源的同一件。未佩戴不改变外观或移动速度，过期走现有清理与同场同步。其他玩家只见穿戴和红名，不发放领用收据或体验期限。10181 等原骑乘来源独立保留。

### 灵哨领取地点（第 452 批）

- `envoy.whistle.available` 首次只在 `mouth` 且满足原条件时为真。异地新领返回 `ENVOY_MOUTH`，换图或换站沿用票据变更提示。已领订单可以异地重查，当前仍持有有效灵哨时可异地延长至新体验终点。
- 龙嘴实景的魅影对话通过原有授权加载器打开灵哨说明。页面锚点只改变初始展示。确认只接受本人最新票据，浏览器传来的场景名不能指定领取位置。

### 沉睡器与丛林通行（第 453 批）

- 在线玩家在恐龙岛原地向 `/api/claims` 提交 `claim: "avatar"`。返回服务器时间、同次等候凭据和结束时间，重复点按不重计。等待期间移动、切场景、换站或断线要重来。
- 向 `POST /api/claims/avatar` 发送 `action` 为 `cancel` 或 `finish` 和原 `ticket`。完成要满 60 秒，预留五分钟交回。复核现场、装扮与托管状态后，在同一事务中变身并写入 `island_sleep_receipts`。同一账号重发完成只取原回执和当前资料，不再次装备或广播。
- 从恐龙岛进入丛林要拥有且穿着对应变身帽。旧编号 `zztest` 和 `10110` 均可识别。已在丛林或沿龙嘴返回保留原通行逻辑。

### 复活材料确认（第 454 批）

- `POST /api/island/action` 的 `revive` 请求带 `piece` 及展示过的 `needs` 顺序列表。服务端以自己的配方扣料。新复活 12088 要 12106、12107，12089 要 12105、12107。只确认过旧配方的页面要重新查看再确认。
- 旧版已完成请求仍能按原字段核对。相同请求号增减材料或换碎片会冲突。重发只取原回执与当前库存，客户端还要验证碎片编号和已唤醒记录。

### 巨石阵复活任务（第 455 批）

- `GET /api/island` 的 `journal.fossils` 为个人返回所属阵营 `camp`、当前任务 `ticket`、接取和上次完成时间以及完成次数 `times`。它们和永久唤醒历史 `awakened`、可转让的碎片分开保存。
- `POST /api/island/action` 的 `fossil-accept` 与 `fossil-cancel` 需要请求号、本人阵营、站台和碎片号。接取成功以请求号作为任务凭据，放下时须带同一 `ticket`。服务器核实当前场景、阵营及任务归属，换阵营后旧任务暂存。两种操作只修改任务和收据。
- 已接取的 `revive` 随确认配方传 `task`，值是本轮任务凭据。扣料、完成计数、唤醒、发碎片与收据一并提交。放下或重接后原先的确认无法完成新任务。没有接任务的旧存档仍可按配方复活，不自动增加任务计数。

### 巨蚊兽战利品（第 456 批）

- 胜场在原结算事务内按人记入 `island_spoils`，保留原 `world_battle_awards`。只向本人提供本场未领取的 `boss.myLoot`。不公开参战者的任务或掉落清单。旧胜场无分类记录，保留原双石。
- `POST /api/world-battles/action` 的 `boss-loot` 需要原场次 `bossId`、站台、场景、物品和请求号。洞内仍需原洞与站台，堂内加本堂标识。本人在原房间且击败未满 60 秒才可领取。
- 巨石阵从 `journal.spoils` 读取待领场次和物品。向 `POST /api/island/action` 发送 `spoils`、`eventId`、`item`、`server` 和请求号。旧双石沿用 `trade` 的 `stones`。现场与补领都按本人和胜场查 `island_stones`，与入包和回执同事务，失败后仍可领取。

### 巨蚊兽选弹（第 457 批）

- 仅在选弹后点身体发起的 `boss-hit` 附带 `aimPhase`，取画面显示的 `norm`、`ice` 或 `fire`。服务端按实际场次和时钟核对，变色时返回 `WORLD_BATTLE_PHASE`，不扣弹。未带该字段的旧请求保留属性不符时拒扣的处理。
- 手选弹的收据附 `requestId`、`aimPhase` 和 `healed`。同属性命中时伤害为零，恢复量上限为 15 和缺失生命两者中较小值。满血时也消耗一发，沿用相同射击间隔，不计贡献。弹药、生命和收据在同一事务内写入。重复请求仅返回原回执与当前快照。

### 火焰山地面火球（第 458 批）

- `volcano` 的世界战斗快照同时提供 `pickups.loose` 和战斗状态。沿用 `ammo-pick`，核实会话所在站台、场景、弹种、刷新时段和拾取点。按当前点位发一枚火球，无需阵营帽，进入战斗仍须戴帽。
- 兼容旧 `world_ammo_claims` 表中的场景约束。增量表 `world_volcano_fireballs` 只保存山上的散落领取记录，按盒号、北京时间日期、刷新时段和位置去重。火球当日剩余数合并两表单枚记录，不含每日篮子。

### 巨蚊兽巢穴两条来路（第 459 批）

- 同站台从 `volcano`、`ditch` 或本组编号洞都可加入 `mosNest`。重新连接可回原场景。由 `mosNest` 再选 `mos01` 到 `mos12`，不能从山上直跳编号洞。两侧共用同一站台目录和战斗，未新增战斗房间或掉落。

### 编号洞大小与时限（第 460 批）

- 世界玩法规则 `boss.den.groups` 给出各档洞号、类型、建议人数与本地初始生命。`den.liveMs` 为 600000 毫秒。只在创建编号洞的新场次时按服务端当前场景选择档位。请求不能指定档位、时长或生命。
- 原场次仍按存档的 `liveAt`、`endsAt`、`maxHp` 和当前生命显示、判定到期。未击败时进入休息，不结算胜场、盒币或残骸。

### 巨蚊兽自动选弹（第 461 批）

- 直接点身体的 `boss-hit` 明示 `auto:true`，与手选的 `aimPhase` 互斥。按服务端命中时的属性决定火球或冰弹，普通状态沿用请求中的弹种。收据带 `auto`、`requestId`、`phase` 和实际消耗的 `weapon`。重复请求仍回原射击收据，附当前库存和战况。
- 客户端核对场次、请求编号、站台与房间、弹种和伤害后显示命中。回执不符时以同一笔核对。没有上述两个选弹字段的旧请求仍按原弹种处理。

### 编号巨蚊洞毒气（第 462 批）

- 编号洞战况仅带本人的 `boss.myGas`，无预警或已过期为 `null`。状态 `warning`、`dodged`、`caught` 附服务端截止时间、圆心和半径。判定只用当前站台、本洞实时连接的脚底。完整标记表留在服务端，战斗结束或停火期满后移除。
- 停火期间新发的 `boss-hit` 拒绝且不扣弹。重放既有收据仍回原结果。野外和堂巨蚊洞维持原有战斗。

### 蚂蚁商城弹药（第 463 批）

- 仅在白蚁窝返回 `island.ammo`。确认后向 `/api/island/action` 提交 `ant-ammo`，带原编号字符串 `item`、`unitPrice:5`、`quantity` 1 或 10、`scene:termitarium`、站台 `server` 与唯一 `requestId`。校验真实场景、站台、商品和总量上限，扣款、合堆、写收据同事务。
- 收据给出实际武器和盒币差额。重发相同确认回原单并附当前库存。核对收据时仍须回原站白蚁窝。

### 城西商城的冰弹（第 464 批）

- 沿用商城 `/api/shop/purchase`，购买键 `icebomb`。来源编号 12113 只用于说明和旧存档识别。按 5 盒币一发确认，写入与战斗栏相同的一组库存。跳蚤市场接收与购买都核算数字编号、字符串编号和现用名称的总量。

### 编号洞本场战报（第 465 批）

- 休息期内有资格的玩家从 `boss.myStanding` 读取自己的 `place`、结算人数 `players` 和 `leaders`。各档只列 `rank`、有效伤害 `damage` 和同档人数 `count`。只读已完成结算，同一分数共享名次，其后按高于本人者总数加一。
- 沿用本场伤害和实收记录，不改历史奖励、每日上限、残骸归属或战斗状态。离场、旁观和已休息完毕返回空值。

### 恐龙岛的蜃景（第 466 批）

- 沿用 `GET /api/summer` 和 `POST /api/summer/action`。读取 `books.mirage` 的 `step`、`ticket`、`rainbowStones`、`equipped` 与 `done`。按本人实时站台和场景依次执行 `listen@9`、`prepare@mall`、`exchange@mall`、`observe@mouth`、`explain@book`、`report@9`。
- 交换需传 `answer: "crystal"`，按现有矿石目录归一化，只扣一颗。收据含 `cost: {id:"12027",count:1}` 和 `equipment:true`。回答需传 `answer:"mirage"`。进度、库存和收据同一事务写入，原单重试读原收据，过步、缺货、错答或断线不能结算。不改公民主线进度。

### 盒子商城一盒币秒杀（第 467 批）

- `GET /api/summer-sale` 只读本人已连接的商城，返回服务器时间、站台、轮次、到点时间、五场商品、持有与寄售状态及本人购买记录。其他买家的信息不随场次下发。
- `POST /api/summer-sale/buy` 接收 `{server,item,slot,confirmed:true,requestId}`。场次按服务端时间匹配，数量、价格均固定为一。扣盒币、写入盒帽、记录购买单同事务提交。账号与款号、站台与场次、账号与请求号三组唯一约束。旧号 10159 对应 ice，寄售中也视为保留。跨场原单重查带回原收据和最新状态。跳到背包前再查本人当前场景、窗口与实物。

### 营救米诺（第 468 批）

- 在营救洞与四宫，`GET /api/spirits` 的 `spirits.mino` 给出当日次数、下次重置时间、进度、四宫下一名对手和宝箱回执。沿用精灵存档，不要求旧档已有营救记录。
- `POST /api/spirits/action` 的 `startMino` 核对 `{day,used,previous,server,confirmed:true}`、当前洞口会话和可用精灵。previous 取上一条 id，首次用 null。北京时间每天三次，跨日恢复次数，进行中的营救保留。相同出发请求重试不会二次扣减。
- 进对应宫室后以 `startFight`、`mode:'trial'`、出战精灵和 `mino:gates[i].next.ticket` 发起当前战斗。由服务端按实战结果在 active、paused 和 chest 之间转换。只有头领可留本宫印记，沿用四宫奖励上限，与墙上试炼、勇气之翼分开。
- 回洞分别用 `openMinoChest` 和 `escortMino`，都传 `{id,server,confirmed:true}`。开箱后为 escort，送回后为 home。只发一次精灵活力瓶，旧版营救前已经集齐四印的存档可另领原有回执。

### 米诺队长的手记（第 469 批）

- `GET /api/summer` 在 `summer.books.captain` 返回当前进度、票据、剧情牛奶 milk、珍珠粉 pearl。等候换牛奶时另给食材柜三种草的编号、名称和数量，此时票据还绑定柜子的版本。
- `POST /api/summer/action` 传 `story: "captain"`、ticket、requestId 和 action，顺序为 visit、ask、request、trade、collect、return。每步要求本人在对应公共场景，歌舞城和潜水客栈要求已持有并戴好鲨鱼帽。导航不代替现场交互。
- 只有 trade 需另传 `answer: "herbs"`。在同一事务中各扣 3 棵、更新柜子版本、保存手记和 exchange 回执。三行含 id、count、left。数量不够、旧票、写入失败均不扣，重复确认只取回原单。交还物品后两个剧情标记清零。

### 放飞梦想的密使加成和旧单（第 470 批）

- 目录中的 `flight.chance` 是本地基础值。本人院子的 `dream.viewer.flight.chance` 由服务端根据当前密使体验计算，两倍后上限为 100。确认时如状态变化造成报价不符，返回 `DREAM_FLIGHT_QUOTE`，不抽取、不扣除且不占次数。
- 新收据保存当次 chance，密使另存 usedAt、trialUntil。旧单无 chance 时按 90 核对。查原单时先按原日和原概率核对，再返回当前院子情况，当前有效期可以与原收据不同。

### 抱抱兔的找珍珠委托（第 471 批）

- `GET /api/pearls` 的 `pearls.hunt` 返回阶段 idle、select、search 或 done，进度凭据 turn 及上限 cap。搜索中另有 id、picked、full、found，分别表示食材、本轮累计拾取、当前背包是否已满、当前场景是否可捡。背包按编号和炼金旧键合并计数。
- `POST /api/pearls/action` 的 accept、choose、gather 带 requestId、turn、server、scene、confirmed=true。首次 turn 为 null，choose 加字符串 id（12041、12042、12043）。要求本人在线同站同场且非来访，水下核对鲨鱼帽。抱抱兔处接单、咪咪美人鱼处定菜、随机地点拾一份，每一步都换进度凭据，旧单按原收据回读，异参冲突。背包与任务同事务保存。原 exchange 成功后将活动委托记为 done，shell 沿用原结算。

### 邮局寄食材（第 472 批）

- `GET /api/postal/catalog` 同时提供本人三种食材的 ingredients 列表，按编号及旧炼金键合并。普通信件仍不接受任意附件。寄食材使用 `POST /api/postal/ingredients/send`，提交 recipient、requestId、version、id、stock、server 和 confirmed=true。id 限字符串 12041、12042、12043，stock 是选择时的合计数量。
- 服务端核对当前会话在同站公共邮局、已互加好友且无双向屏蔽、库存未变。与普通信件共用每分钟 5 封、北京时间每日 100 封和请求编号。生成固定便笺，双方库存、信件、未读数、寄件收据与 postal_ingredients 一次提交。包裹不推进写信任务。普通信件即使文字相同也没有实物。重复投递按同一收据返回，不重复通知或扣发。
- 收发箱、详情和已读结果的 letter.ingredient 表示已交付的编号，只有寄出响应的 postalSend.parcel 返回 id 与寄前 stock。收件档案单独通知本人，发送请求不会拿到对方档案。阅读不再发放食材。

### 银河七号寻宝路线（第 473 批）

- `GET /api/galaxy/catalog` 和 `GET /api/galaxy` 新增 trail，列出 2010 年攻略中的房间、零件、线索和本地位置。原目录的 parts 保留录像里的梦乡位置，领取状态和已组装标志仍以 galaxy 为准。
- `POST /api/galaxy/pick` 仍只接受 partId、requestId。新增的六处由服务端按当前位置和部件编号匹配，要求本人同一会话在线且在公共场景。核对实时与存档脚底位置，太空站核对太空头盔，潜水客栈和可乐飞船核对鲨鱼帽。背包满时不记领取。梦乡仍用原判定，跨路线复用同一条 galaxy_part_claims，消耗后回读不返还零件。

### 古怪的米诺（第 474 批）

`GET /api/summer` 返回 `books.strange` 的 step、marks、done 和 ticket。沿用 `POST /api/summer/action`，story 为 `strange`，依次在 tribe 执行 wish、coffee 执行 consult、10 执行 greet、peanutplanet 执行 call、1 执行 compare。首尾两步要带 answer，中间三步不收附加参数。梦乡和花生星球核实头盔库存及佩戴，位置、站台和会话须与现场一致。

进度写入 `profile.summerStories.strange`，每步和唯一收据同事务写入。错答、跨地点或使用已失效的单据均不推进。相同请求在当前状态重发只核对原单。调查簿只读回看，不改变公民任务、钱包、领奖标记或已有故事。

### 米诺的古怪魔镜（第 475 批）

沿用 `/api/summer`，第二章 `pocket` 只有在 `strange` 完成后才接受动作。依次为 townHall 的 brief、coffee 的 shadow、peanutplanet 的 inspect、10 的 match、1 的 crowd、treeHouse 的 decode。inspect、crowd、decode 收对应的 answer，其他步骤不收。检查当前房间、太空头盔、步骤及请求回执。两章进度分开保留。书签和回看按钮只翻页，不写档。

### 魔镜的背后（第 476 批）

`/api/summer` 的 `secret` 在第二章完成后按 trace、plan、invite、supply、learn、track、recover 推进。两次客栈操作均检查鲨鱼帽库存及佩戴。只有第 3 步的手册给出 rations 的 id、name、n，把食材柜版本纳入当步 ticket。快餐对对碰仍走原开局、交换及收柜接口。

交付须在潜水客栈用 supply 和 answer=food 确认。数量固定为五份 12060，客户端不能传入数量。食材柜、柜子版本、个人进度和收据同事务提交，返回 exchange 中的 id、count、left。食材不足、先用掉原料、换站或落账失败可重读再试，同单不会扣两次。不动尚未收取的棋盘、其他食物、套餐或可售次数。

### 消失的魔镜（第 477 批）

`/api/summer` 第四章 `awaken` 从第三章取回魔镜后开放。魔法树屋 diagnose，土鱼沟 gather（核对鲨鱼帽与 answer），再回树屋 restore，只有待交草时返回 herbId=12839。草不入买卖或食材库存。

中央车站的 reflect 必须带整数 facet（0 米诺、1 奶泡、2 乘客）。marks 仅由服务端逐位记录，未集齐时仍在第 3 步，三位齐全才为第 4 步完成。重发原单可核对，过期票据和重复选择均无效，收据和进度写入失败同时回滚。五彩环的 wipe 仍保留五块独立擦拭。结尾阅读、回翻和退出均不提交动作。

### 迷音喇叭（第 478 批）

`/api/summer` 的 horn 只在本人实际位于 square 时推进，依次为 advert（answer 为 horn）、practice、quiet（answer 为按棋盘行序排列的四个弯管方向）。服务端比对唯一接通的布局。三步各用本人的当前票据，旧请求重试可找回原收据。进度只记录已完成的步骤，不记录未接好的弯管。最终练习在客户端进行，不调用结算接口。

### 密使斗篷（第 479 批）

`GET /api/envoy` 的 cloak 返回 10080、heldUntil、blocked、available。本人在实时场景中用现有 week、ticket、requestId、confirmed 确认 `action=cloak`。开通与续期以本地有效体验终点为准，客户端不能填写编号、价格或期限。服务端将新收据和本人背包写入同一事务，跨动作重用请求号会被拒绝。

`envoy_cloak_loans` 按本人和到期时间去重。原灵哨表及龙嘴首次领用条件保留。只清理来源 envoy-cloak-v1 且编号匹配的借用品。不可转卖，续用不占第二格，过期重查不恢复物品。其他人只看到公开穿戴和红名，不会收到个人收据或时长。

### 五季奖杯总榜（第 480 批）

`GET /api/sports` 与原操作响应带回 `sports.cups.now` 和 `last`。依据同一服务端时刻的五张分榜汇总，week、ends、finished 为对应周，closed 统计已结束比赛，total 为比赛数。board 只含队号、金银铜三种杯数和名次，winners 仅在周结后列有杯的第一名。各赛季的五种分值不相加，空榜没有冠军。

汇总复用现有成绩，不新增写入和领奖种类。客户端按每场四队实际成绩和结算状态复核杯数、名次与获胜队伍。明细只使用本次响应里的本周或上周记录，无需访问其他玩家的资料。

### 两处 MOOK 书架（第 481 批）

`GET /api/reader/mook` 需要同会话、站台与当前公共场景 book 或 coffee2。返回原 entries、dates，另带 issues，每期含 id、number、date、label、seen。目录不写入阅读记录，也不推进任务。

`POST /api/reader/read` 打开导读时携带 publication=mook、id=mook-35 至 mook-49、scene、server。必须与正在阅读的场景和站台相符。返回 article 与 seen，mook_reads 按账号和期号保留首次阅读时间，重复打开不覆盖。原特刊在书屋仍支持两字段调用。只有书屋实读可能推进 1030，咖啡馆不推进。书架跳分榜需由当前阅读框发出并复核账号、场景、站台。

### 妞妞小庄保护青草（第 482 批）

已登记隐卫在场景 5 的私有昆塔信息中可见 rabbit.target 与 rabbit.first。首次胜利记录含战报编号、时间、开战档位 envoy 和实际经验 xpAdded。其他玩家的公开资料不带该记录。

`POST /api/kunta/action` 使用 startRabbit、scene、server、envoy、confirmed、expectedRevision、requestId。envoy 是玩家确认的预览档位，服务端按体验有效期复核。战斗使用独立键 event:rabbit，复用 expeditionTurn 与 leaveExpedition。开战和每回合都核对本人同一站台、房间及会话。首胜、经验和战报同事务，断线后同一请求可查原结果。

### 寻找爱心宝宝（第 483 批）

- GET /api/cupid 读取本人所在场景、站台、报名、三次来源、是否持有或在售和当前确认票据。POST /api/cupid/action 只接收 action（join 或 claim）、ticket、confirmed 为 true 和 requestId。要求本人在线且房间一致，在其他人家、战队房间不可办理。
- cupid_actions 每人每种操作一份回执，同一请求和票据重试复用回执。cupid_finds 按本人和收获或胜利来源去重，与原结算同事务，至多三条。领奖前核对背包容量、现有盒帽和寄售，新增 10272 不自动换装。

### 隐卫试炼勋章（第 484 批）

- GET /api/medals 的 wall.rows 增加 trial-tower-1 至 9 和 trial-area-1 至 14。source 为 trial，副本项的 count 是不同首胜数。服务端查本人新旧两张塔战结算表，只认同层守关目标的有效胜利。副本查 kunta_events 的 expedition 首胜回执，区域、关卡、图鉴键和物品要全部吻合。
- 复用 POST /api/medals/action 的 claim、wear、remove、场景票据和重复请求回执。名片沿用 id、name、worn，不公开试炼进度。

### 武器勋章与装备合成（第 485 批）

- GET /api/kunta/catalog 的 relics.weaponRecipes 为八种装备的配方，GET /api/kunta 仅本人可读 forgedWeapons。已有 craftRelic 或 craftWeapon 成功事件须与本人装备及实例相符。荣誉墙的 weapon 项用同一判定。领取、佩戴和摘下沿用荣誉墙协议。
- POST /api/kunta/action 的 craftWeapon 只收 itemId、instanceId（首次为 null，重铸为原件 ID）、confirmed 为 true、requestId、expectedRevision、scene、server。核对当前在线房间、材料、等级和空闲状态，合成与扣料同事务。crafted 回执含消耗、是否重铸、原件或新装备和场景。领取第一节任务时如已有女巫扫把，reward.retainedItem 指明保留原件，itemsGranted 为空。

### 冬季黄巾挑战（第 486 批）

- 隐卫动作 `startTurban` 传 `requestId, expectedRevision, scene, server, areaId, confirmed:true, envoy`，仅 2301、2303、2302 的对应房间可开。前两处 `envoy` 必须为 false，张角处传预览时的密使状态，变化则重新确认。服务端锁定冬季、开战时的资格、首胜记录和消耗。维护期间禁止新开。
- 续战沿用既有出招。冬季战斗携带 `december:true`，按对手记录 `decemberMisses`，结算按实际持有排除重复，`maskResult` 区分 won、miss、complete 和 envoy。旧版无标识的黄巾战继续使用夏季奖励。

### 面具勋章（第 487 批）

- 荣誉墙增加 `source:mask` 的 24 行。服务端按本角色 `kunta_items.item_id` 与固定表匹配，隐卫等级、首胜、图鉴数量和客户端报称的掉落不作依据。各品级共用该类勋章，按旧接口申请、佩戴和摘下，重复操作和过期票据仍由服务端核验。
- 名片只返回已得勋章的编号、名称与佩戴标志。同场仍只同步佩戴中的一枚，不传背包、等级要求、掉落记录、实例编号或未领奖资格。

### 巨坑之谜（第 489 批）

`GET /api/summer` 的 `summer.books.crater` 返回 step、ticket 和完成态。沿用 `POST /api/summer/action`，带 story=crater、action、ticket、requestId、answer。服务端按议事厅 rumble、城西 inquire、码头 witness 的顺序核对真实位置、在线站台和答案。速写点击仅供阅读，错误答案不推进。票据已前进时旧回执失效，相同请求可重读最近一步。与其他章节分别记录，读档通过 summerStories.crater.step 控制码头角色。

### 浮石小怪与砂砾石（第 490 批）

沿用 `/api/kunta/action` 的 startExpedition（areaId 2401 或 2402，depth、gate 均为 0）和 expeditionTurn。开战和出招均核对在线身份、公共场景与站台。两地首胜分别记入 explored，每次真实击败按目录 stages[0].stones 写入个人 kunta.craterStones，旧档按零读取。战报 receipt.stones 返回 before、quantity、after。存档、经验、发放、战报及请求号同事务，公开名片无材料余额。

### 地瓜的填坑行动（第 491 批）

`GET /api/crater-rescue` 返回个人 profile、rescue，含实时身份、ticket、stones、donated、draws、chances、last、gifts。 `POST /api/crater-rescue/action` 仅收 action（donate 或 draw）、ticket 和 requestId，校验本人在线房间、版本、资格及背包余量。donate 减 25 颗，chances 等于 donated / 25 减 draws。draw 随机送一份行囊补给。沿用 kunta_state、kunta_events 和 kunta_actions，同一事务内写余额、道具、进度和回执。重复请求返回原收据和当前进度。既有野外战报的 after 按当时结算保存，累计交石数协助核对旧余额，旧档缺省为零。

### 十一月密使礼包（第 492 批）

`GET /api/envoy` 新增 envoy.witch，含 owned、listed、claim、ticket、available。经 `POST /api/envoy/action` 发送 action=witch、当周 week、该礼包 ticket、requestId 与 confirmed=true。仅允许在本人当前在线的中央车站领新礼。新增表 envoy_witch_gifts 按盒号保存永久回执，和物品栏写入同一事务。相同请求可在原站台核对旧单，跨项复用请求号拒绝。赠品来源 envoy-witch-v1 保留原装扮，不触发商城购买或消费任务。

### 城东密使商城（第 493 批）

- `GET /api/envoy-sale` 取本人城东在线场次、体验到期时间、是否已成为隐卫、四件商品、余额与最近一笔。每个商品给出商城专用 id、实际 itemId、listPrice、price、stock。床按未摆放库存数，卡按可用次数。
- `POST /api/envoy-sale/action` 接收 action=buy、confirmed=true、itemId（本页专用 id）、currency=crystals、price、ticket、requestId。票据绑定账号、会话、房间、站台、体验、库存、报价与钱包版本。复用盒晶账本，扣款和发货同事务，容量、体验资格或停服检查不通过则回滚。重复请求返回原收据、最新商品和余额，不补发。前端复核付款差额、库存变化和最近交易，进入实际使用场景。

### 蚂蚁商城星座盒帽（第 494 批）

- 白蚁窝的 `GET /api/island` 另带 gemini 和 boxCrystals。gemini 列出编号、标价、实价、商城积分、体验截止、持有和寄售状态、报价票据。其他场景不附此报价。
- `POST /api/island/action` 使用 action=ant-hat、item=10243（字符串）、scene=termitarium、server、price、currency=crystals、confirmed=true、ticket 和 requestId。核对当前会话、站台、体验、库存及钱包版本，按有效报价扣盒晶。receipt.payment 为盒晶商城付款凭据。角色、积分、扣款与岛屿收据同事务，任一步失败一起回滚。盒子商城和蚂蚁商城不可互用同一笔操作编号。

### 五季总冠军礼（第 495 批）

- 体育面板的 sports.finale 只指上周总榜，返回 week、eligible、claimed、via、needsStarter。via 在对应胜队已领时标明 champion 或 finale，其他情况为空。第一季保留 prizes.last.champion。
- POST /api/sports/action 沿用 claim、week、ticket、requestId，kind 为 finale。由服务端重算入队时间、总榜胜队和领奖期限。与第一季共用 sports_claims 的 champion 行，收据保留请求时的 kind，同号跨入口不能复用。称号、背景、精灵蛋、盒币与收据同一事务写入，无需迁移旧档。

### 奥运盒帽画展（第 497 批）

- POST /api/paint/action 的 submit 可选 topic 为 olympic，此时须同时提交 hatName。名称按 NFC 归一并去除首尾空白，1 至 12 字，含字母或汉字，可用数字、空格、间隔号和短横线。笔迹、forReview 和 requestId 沿用画室协议。相同收据不能改名换栏，换名不绕过同稿查重。
- list 支持 topic 为 olympic，稿件仍返回纯笔迹 content，另附 topic、hatName。专题只列投稿，个人区保留待审及退稿，公开区仅展示未屏蔽的已通过作品。本机审阅工具 list 标明奥运盒帽，preview 在图下同时显示名称。撤回同时移除 studio_olympic_hats 中的命名记录。

### 奥运盒帽评奖与签收（第 498 批）

- 在本机的隔离存档中使用 node scripts/review-studio.mjs 数据库路径 hat-list 看可评作品，沿用 preview 查图与名称。由人工选择 hat-grand 作品编号或 hat-merit 作品编号。只接受已上墙且未占用获奖资格的参赛稿。审核与评奖均无在线操作入口。
- POST /api/paint/action 以 claimOlympic 和获奖作品 id 领取，不接收奖品类型、价格或账号。olympicPrize 的 kind 对应 grand 或 merit，只有作者可见 claimed。获奖人、作品、站台和实时场景同库核对。返回 work、profile、receipt、replayed，按作品重查原收据，不覆盖后来的余额。studio_olympic_prizes 按作品和作者分别唯一，奖品和收据同一事务提交。

### 蚂蚁商城清凉系列（第 499 批）

白蚁窝的 `GET /api/island` 与操作结果在 `gemini` 旁增加 `summerHats`，依次为 10162、ice、10160、10161。每款独立报价，同一盒晶钱包。沿用 `POST /api/island/action` 的 `ant-hat`，须携原款、价格、报价、站台和请求号。订单绑定当前钱包版本、持有及寄售状态。冰冰凉的 10159 是旧存档编号，购买时使用 ice。回单核对原商品和付款前后的金额及积分，重试原单不再扣款或加分。

### 蚂蚁商城的王子帽（第 500 批）

白蚁窝的 `GET /api/island` 和同场操作结果附 `prince`，编号 10245。活动期实价九折，`expiresAt` 是北京时间当年 6 月 28 日零点的毫秒时间戳，常价时为空。沿用 `ant-hat`，不接收客户端指定的折扣。活动开始或结束跨价的旧确认退回重新报价。原单重试按旧收据核对，仍返回最新钱包和货架。农场跳转只在原站台、本人、当前白蚁窝面板生效。到本人农场且同步成功后只打开种子页，领种另由本人点击。

### 车库退役（第 501 批）

- 本人车库的 `garage.retirement` 提供与 `cars` 顺序对应的逐车 `tickets`、用掉的限购资格 `spent` 和可选最近一笔 `last`。访客无此字段。车位调整、换车、改装、训练等导致的报价变化须重新确认。
- 在本人同步在线的自家车库向 `POST /api/garage/action` 发 `retireCar`，带原车 `instanceId`、退役后座驾 `nextId`、车位 `version`、原 `server`、逐车 `ticket`、`confirmed: true` 和 `requestId`。服务端核对空闲状态和替补规则，最后一辆始终拒绝。退役、清位、换车与写入 `garage_retirements` 共用一个事务。
- 成功带 `retired`、`replayed` 和当前车库，同一请求重放只回原单。网络异常时页面只读 `GET /api/garage`，不自动重发。原研发完成收据保持不变，已退役的产物另在对应 `researchHistory` 行附 `retired`，不再显示放入车位。

### 新车丢弃（第 502 批）

- 自家车库的 `garage.retirement.discardable` 可包含刚收取的 `{jobId,instanceId}`。使用第 501 批的 `retireCar`，同时传 `sourceJobId`。服务端另查最新研发及原收车单，逐项比对车辆、未使用标记和空闲状态。停放或换成当前座驾会消除标记，之后收回也不重新标成新车。
- 丢弃回单含 `sourceJobId`，对应 `researchHistory[].retired.discarded` 为真。同一个请求号不能在丢弃与普通退役之间互换。断线后只重读记录。原收车单、赛分和合作能量按当时的结算保留。

### 星星雨（第 503 批）

- 在本人当前公共房间 `4`、`5` 或 `square` 读 `GET /api/star-rain`。返回 `rain` 含账号、场景、站台、版本、服务器时间、下次场次、活动季标识、余额、两款兑换条件和最近一笔记录。场内在开场时返回波次、有效期和五个位置，各格是票据或已拾取回单。
- `POST /api/star-rain/action` 传 `{action,server,scene,requestId,ticket}`。拾取 `pick` 另传 `wave,spot`，兑换 `exchange` 另传 `item,balance,confirmed:true`。核对实时会话、所属地点、库存、寄售和时段。写入 `star_rain_receipts` 与背包同一事务，按账号、动作和波次位置或帽号去重。同一请求号同参数重读原单，返回 `rain,receipt,profile,replayed`。
- 新道具编号 `yellowStar`。不设置客户端增减入口。兑换帽的来源为 `star-rain-v1`，未开放寄售。回包丢失时按原格或该款回单核对，不自动再扣。

### 柠檬娃娃的礼物（第 504 批）

- 仅本人当前公共房间 `book` 或 `coffee2` 支持 `GET /api/lemon-hats`。返回 `profile` 和 `lemon`。三期 `offers` 各自提供本人题目、参加记录、领取和清除回单，以及当前允许的动作与票据。
- `POST /api/lemon-hats/action` 申请 `{action,server,scene,item,ticket,requestId,confirmed:true}`。`answer` 另传 `text`，规范为 1 至 40 个字符。`claim` 发放绑定盒帽，来源 `lemon-gift-v1`。`forget` 用 `forgetTicket` 作为票据，仅清除本人该期推推正文。只将文字写在 `lemon_hat_cards.message`，不写公开推推、资料或交易回执。
- 按账号、动作和帽号去重，写帽和回单共用事务。已拥有或正在寄售不发第二顶。同号同参数返回原单和当前状态。清除后旧正文提交失效，断线只读核验。

### 第 505 批 · 成就达人

- `GET /api/achievements` 要求本人当前会话在公共场景。返回 `profile` 和 `achievements`，含当前站台、场景、隐卫状态、密令和五项 `groups`。每组带条件、各章首胜数及持有情况、奖励、已有收据与可领状态，满足条件时提供本轮 `ticket`。
- `POST /api/achievements/action` 仅收 `{action:"collect",id,server,scene,ticket,requestId,confirmed:true}`。组名为 `school / swamp / desert / sea / hero`。事务内按本人首胜与持章重新核对，复查站台、场景、版本、空闲状态、同款盒帽持有与寄售。法宝逐件入库，更新密令、精力道具或盒帽，与 `kunta_achievements` 按人按组唯一的收据一起提交。相同请求重放原据，不同请求不得再领同组。回包不明时先读原接口核对。

### 第 506 批 · 勋章排行榜

`GET /api/medals/rank` 在当前荣誉墙会话内只读，拒绝额外查询参数。返回 `ranking`，内含本人账号、站台、场景、可见上榜人数 `total`、本人 `mine:{count,rank}`、榜单 `rows`。本人零枚时名次为 `null`。每项只含 `name,count,rank,mine`，最多十项。不会返回其他公民的账号、背包或勋章明细，不更改荣誉墙版次。

### 第 507 批 · 收取花粉与第五季分榜

- `GET /api/sports` 的 `sports.wings` 增加第三项 `pollen`，本地周二、周三开放，周四零点结算。分榜、奖杯总榜及上周明细沿用同一结果。参赛者在赛段内读取自己的 `GET /api/farm`，`farm.pollen.wings` 返回本周起点、个人总分与次数（`week`、`total`、`plays`），访客无此数据。
- `POST /api/farm/action` 继续用原有放飞与 `collectPollen` 参数，不接受客户端传入分值。计分放飞须在线处于自己或目标好友的农场，收取须回本人农场。服务端核对入队时间、放飞时间与收取时间，用实际入库量汇总。符合条件时 `pollenHarvest.sports` 记录 `itemId` 60015、`kind` pollen、`source`（`pollen:<放飞编号>`）、`week`、`amount`、`total`、`plays`。分数仍按十分之一存放，展示单位为个。
- 入库、农场收据与赛分在同一事务落账。重试只读原收据，当前农场快照随周次变化，旧收据不追补。未入队、赛外或跨赛段的蝴蝶仍可照常收粉。

### 第 508 批 · 暑期活跃星

- `GET /api/summer-stars` 仅限已同步的本人会话与当前站台，拒绝访问他人房间与队伍空间。响应含 `profile` 和 `summerStars`。其中 `today` 与 `history` 是以北京时间零点划分的自然日序号，保留最早 30 个日期并倒序展示。`stars` 为已点亮的不同天数，`goggles` 是累积防风镜。仅在满星、未持有或寄售同款、尚未领过时给出领取票据。
- `POST /api/summer-stars/action` 只收 `{action:"collect",server,scene,requestId,ticket,confirmed:true}`。在事务中重读活动记录和背包，再保存 10371 及唯一领取收据。相同请求重试返回原收据和当前背包，变更请求不能重复领。保留原服装，不支持寄售。
- 夏日活动没有客户端写分入口。小车挑战赛完成时的 `race.summer` 和好友对赛的私人 `receipt.summer` 附带 `{kind:"goggles",day,amount,lit,stars}`。对赛计双方实际完成时间，挑战以确认完赛时刻为准。`summer_marks` 按本人、项目和服务端生成的比赛来源唯一，`summer_rewards` 每人一笔。读档时不追发过去的比赛。

### 第 509 批 · 农场收获与活跃星

- `GET /api/summer-stars` 新增 `summerStars.ties`。已同步的本人农场完成成熟作物的 `POST /api/farm/action` 收获时，在原收获事务写入 `summer_marks`，随收据返回 `summer:{kind:"ties",source,day,amount:2,lit,stars,plot,plantedAt}`。`source` 为本次服务端收获编号。客户端不能传入达人项目、数量或日期。不回填过往收获。
- 同一角色、地块和播种时间的收获记录建条件唯一索引。带相同地块、播种时间和作物编号的重试先检查本人房间和旧收据，返回原来的 `receiptId`、`summer` 及当前农场，标注 `replayed:true`。两项活动同时命中时仍是同一笔收获。客户端核对人物、站台、作物、来源、数量和日期，只在新收获时飘字。

### 第 510 批 · 暑期免费精灵蛋

- 仅本人精灵小屋的 `GET /api/spirits` 带 `spirits.summerEgg`，含固定精灵编号 `id`、是否须先选初始蛋 `starter`、仓库余位标记 `space` 和原始收据 `claimed`。其他玩家访问时看不到这项私人领取记录。
- `POST /api/spirits/action` 新增 `{action:"claimSummerEgg",server,requestId,expectedRevision,confirmed:true}`。服务器核对会话、房主、站台、人物版本、初始蛋与空间，发一枚未开始的手动蛋。品种、数量和价格不从客户端读取。返回 `claimed:{id,eggId,server,requestId,expectedRevision,claimedAt}` 和 `replayed`，与精灵状态、人物版本同一事务写入。
- 重发同一笔原单，即使已孵出或放生，也只查回收据和当前状态。另一笔不得重新领取。孵化、取回、携带和参加试炼均走原接口。

### 第 511 批 · 吉祥仙境

- `GET /api/spirits/paradise` 在本人院子返回 `profile`、`serverTime` 和 `paradise`。后者含账号、站台、场景、版本、档案修订号、分钟时长、两档产量、有效密使体验截止时间、可选精灵、暑期蛋状态、当前修炼与最近一次收据。多个入口共用精灵占用状态，`spirits.meditating` 表示修炼中的实例。
- `POST /api/spirits/paradise/action` 提交 `{action,version:1,server,confirmed:true,requestId}`。开始 `start` 另带 `instanceId,mode,expectedRevision`，模式为 `ordinary` 或 `envoy`。收取 `collect` 和取消 `cancel` 只另带 `runId`。服务端检查本人在线会话、站台、院子、精灵归属、占用、体力及密使期限。维护中禁止新开，已有轮次可收尾。
- 事务内保存修炼状态、`spirit_paradise_orders` 和档案。同人同单同内容返回原 `receipt` 与 `replayed:true` 及最新状态，异单不能重复收取。只有收取成功才以 `paradise:<runId>` 为来源写入 `summer_marks`。收据含 `summer.kind=bottles`、实际产量、北京日和点星结果，`GET /api/summer-stars` 的 `summerStars.bottles` 为累计奶瓶数。

### 第 513 批 · 奶瓶榜与次日精灵蛋

- `GET /api/spirits/paradise` 的 `paradise.pets` 接受 `frostDrop` 和 `fireflyTorch`。新增 `paradise.board`，含 `id,today,yesterday,last,eggId,space,ready`。两个日榜分别有 `day,rows,mine`，前十名的行只含 `place,amount,mine,name`，屏蔽关系返回空昵称。未上榜的本人也能查自己的名次和数量。日榜只读成功收取的服务端收据，按北京日、总量降序、末次收取时刻和盒号排序。
- 在本人院子的 `POST /api/spirits/paradise/action` 增加 `{action:"prize",version:1,server,confirmed:true,day,expectedRevision,requestId}`。只认昨日的北京日编号，不接受客户端指定名次、分数、品种或蛋号。领取时复核站台、会话、本人院子、名次、档案版本和仓库余量。成功发一枚未开始的手动蛋。收据含原单、获奖日、名次、数量、精灵编号、蛋号和领取时间。
- `spirit_paradise_orders` 增加收取日索引和按账号、获奖日唯一的领奖索引。旧收取记录可以直接查榜。领取、保存精灵和写入收据在同一事务中，原单重放仅返回原收据及当前状态。领奖记录在 `board.last`，不替换 `paradise.last`。`board.eggId` 优先定位最新奖蛋，若已取回则定位仍在孵化箱的同种蛋。

### 第 514 批 · 隐卫扭蛋机的付款与回执

- `GET /api/fortune` 和操作返回顶层本人钱包 `boxCrystals`，`fortune.crystals` 为报价和版本。无钱包时不开放盒晶入口。`fortune.capsules.price` 按有效密使体验返回 2 或 3，`discounts`、`crystalDraws` 是历史优惠次数和盒晶次数，老档缺省为 0。`spent` 只计实际花费的扭蛋币。报价票据绑定场景、会话、日期、余额、身份与档案。
- `POST /api/fortune/action` 仍用 `{action:"spin",id:"capsule",ticket,requestId}` 支付扭蛋币。用盒晶时换成 `id:"capsule:crystals"`，另需 `currency:"crystals",price:6,confirmed:true,expectedBalance,walletRevision`。两套字段不能混用，报价变化后须重新确认。盒晶收据的 `spent` 是 0，`balance` 仍为扭蛋币，`payment` 给出账单号、扣前扣后盒晶、金额和钱包版本。
- 盒晶通过已有钱包的专用商品 `kunta:capsule` 和 `kuntaCapsule` 渠道入账，不加商城积分。扣款、三选一结果、法宝可选次数、事件与请求回执同事务。相同原单返回原结果和当前余额，换参数重用单号拒绝。

### 第 515 批 · 战斗达人

- `GET /api/fortune` 的 `fortune.duoduo` 给出已扭、已用、可用次数及是否在战。本人 `GET /api/kunta` 在有记录时返回 `kunta.duoduo`，附目标及当前位置是否可挑战。机会来自 `capsules.draws` 减去 `duoduoUsed`，旧存档已用次数为零。公开角色信息不含挑战记录。
- `POST /api/kunta/action` 增加 `{action:"startDuoduo",scene,server,expectedRevision,confirmed:true,requestId}`。复核本人、在线房间、副本入口、装备要求、昆塔版本、空闲和机会。进入 `event:duoduo` 后沿用 `expeditionTurn` 和 `leaveExpedition`，开战时扣一次机会，原请求不重复扣。角色实际攻击并打空多多体力的末回合写入 `expedition.receipt.summer` 和 `summer_marks`，来源为 `duoduo:` 加战斗编号，种类为 `canes`，数量固定为 16。收据和战斗同一事务。
- `GET /api/summer-stars` 在 `summerStars.canes` 返回本人已得手杖总数。仍以所有达人活动合并的前 30 个结算日点星，不改变领取活跃星套装的条件。

### 第 516 批 · 达人的宝藏

- 本人 `GET /api/summer-treasure` 返回 `profile`、`summerTreasure`。其中 `scores` 的 `goggles/bottles/ties/canes` 各含 `today/yesterday`（北京时间日号、前十与本人名次）、`receipt/ready`。总账含 `earned/spent/balance`，另有 `space/needsStarter/ready/last/waiting` 指示仓位、初始精灵、能否开箱、上次开箱和仍在孵化箱的最近一枚奖蛋。奶瓶沿用实际修炼收据与结算时间，其余三项用 `summer_marks` 的入账顺序。
- `POST /api/summer-treasure/action` 共用 `{scene,server,requestId,confirmed:true,day}`。领钥匙传 `action:"claimKey"`、`kind` 与昨日的日号。当日开箱传 `action:"openGold"`、今日的日号及 `expectedBalance/expectedSpent`。服务端复核站台、本人、排名或余额，再从两种蛋中选一枚，和扣钥匙在同一事务入账。客户端不能指定排名和奖品。
- `summer_gold_orders` 以本人和请求号保留原收据，领取另按本人、项目与奖励日期去重。相同请求仍需在原场景和站台，返回原 `receipt` 与当前快照并标记 `replayed`。库存不足、过期确认、换参重放不写账。独立于奶瓶榜发蛋、免费领蛋、活跃星套装。

### 第 517 批 · 湿地寻宝可选暑期蛋

- `GET /api/spirits/treasure` 的 `wetland` 增加 `summer`（本趟是否可以选择暑期蛋）与 `waitingEgg`（上一张收据对应的蛋是否仍在孵化箱）。原 `route` 和 `next` 仍是默认轮换。仅在轮到精灵蛋且无派遣时显示第二个选项。
- `POST /api/spirits/treasure/action` 仅 `depart` 接受可选的 `eggPool:"summer"`。不传时保持旧请求签名、种子娃娃和其他轮次。传入则并入签名并核对轮次、队员、指南针和仓位，按本地等概率选定 `frostDrop` 或 `fireflyTorch`，写入 `wetland.active.reward`，标记 `pool:"summer"`。不接受自定蛋种、耗时或分数。
- `collect` 沿用出发时保存的宝物与原行程号。收据的 `eggId` 精确定位手动孵化的蛋。仍在第四季对应赛段且满足报名条件时得 200 颗友谊之钻。无新数据表，不回填旧行程或变更原有收据。

### 第 519 批 · 冰雪系列购车与研发

- `GET /api/garage/workshop` 新增 `catalog.snowEntry`。在自己车库打开市场后，`POST /api/garage/workshop/action` 可传 `action:"buySnow"`、`offerId:"41000041"`、`currency:"energy"`、`price`、`expectedEnergy`、`marketReceiptId`、`server`、`confirmed:true`、`expectedVersion` 和 `requestId`。限已领装备、空闲、有库容且当前没有冰雪系列的玩家。核实市场开窗、支付前后能量和新车编号后写入购买收据，任务 1010 的市场环节可据此推进。
- `GET /api/garage` 新增 `catalog.snowSeries`，本人按 `garage.tuning` 查看当前品质的材料，`garage.snowHistory` 仅在现车有研发记录时提供。本人在自己的车库用 `POST /api/garage/action` 提交 `action:"researchSnow"`、`instanceId`、`fromId`、`toId`、`previousTier`、`server`、`requestId` 和 `confirmed:true`。只允许升到相邻下一款，服务端按完赛记录、训练图纸及教学记录复核，原有 `tuneCar` 不接受这五款。
- 研发与存档在同一事务内完成。保留实例号，替换车型、名称和品质，清掉本档图纸。返回 `snowReceipt` 含原车、新车、使用的五件材料编号和时间。相同单号与相同操作可查回原收据，车库保持当前进度。换参数、跨站、做客、忙碌或材料不足均不能换车。退役后材料和研发进度随实例退出，重购有新编号。

### 第 520 批 · 密使商城两周年货架

- `GET /api/envoy-sale` 保留原来的 `sale.goods` 和 `sale.last`，增加 `sale.winter.goods` 和 `sale.winter.last`。条目依次是 `local-ice`、`14379`、`10356`、`10358`。库存分别计有效背景（含冠军赠品）、仓库吊灯和持有的帽子。帽子另有 `listed` 表示市场托管状态。两页价格、库存、体验、余额版本、会话和站台共用一张确认凭据。
- 仍在公共城东用 `POST /api/envoy-sale/action` 购买，每次一件。只接受 `action:"buy"`、`currency:"crystals"`、`itemId`、`price`、`ticket`、`confirmed:true` 和 `requestId`。七折单以 `envoy-january` 区分于常规渠道，原单重查保留原始扣款与 `held`，返回最新两页和余额。购买有效期从同笔钱包收据时间起算，背景返回 `themeExpiresAt`，盒帽返回 `mallPointsAwarded`。先复核资格、托管状态和仓库余量，其后商品、家装记录、积分、任务与钱包同一事务提交。

### 第 522 批 · 五一农场收获经验

- 本人 `GET /api/farm` 与农场操作结果的 `farm.mayDay` 在活动周给出 `day`（北京时间当日零点）、`windows`（两段 `start` 和 `end` 毫秒时间戳）和 `active`。非活动周为 `null`，做客查看他人田地省略。界面用回包的服务器时钟显示时段。时段切换本身不写经验。
- `POST /api/farm/action` 沿用 `harvest`，客户端不指定活动时间、倍率或经验。双倍时段核对本人农场和对应站台的场景连接，以这次采收的服务器时间和该株 `growthRules.xp` 决定总经验 `harvest.xp`。双倍收据另有 `harvest.mayDay` 记录 `source`、`plot`、`plantedAt`、`at`、`baseXp`、`bonus`、`before` 和 `after`。重发原地块、作物编号与播种时间，沿用原有收获流水中的种植标识查回当时的收据，另附当前农场，不按重试时间重新算分。

### 第 523 批 · 星座盒帽六折

- `GET /api/catalog` 的 `zodiac` 提供十二个商品编号 `ids`、服务器时钟 `serverTime`、是否在展期 `active` 和下次切换时间 `changeAt`。展期各款的 `price`、`originalPrice`、`discountLabel`、`zodiacUntil` 与结算共用报价规则。常设目录不写入活动价，社区页和推荐页共用同一份报价。
- 继续向 `POST /api/shop/purchase` 提交 `itemId`、`requestId`、`currency` 和 `price`。首次结算在一个事务内用同一时刻核对价格、扣盒晶、放进背包、生成回执和赠分，错价返回 `BOX_CRYSTAL_SHOP_PRICE_CHANGED`。相同请求重放原商品快照和收据，随附当前背包和钱包。活动结束后也能查回旧单。

### 第 524 批 · 师门每日次数

- `GET /api/kunta/sparring` 的 `visit.mentorDaily` 是查看者的剩余次数。四个字段 `recruit`、`takeover`、`graduate`、`dismiss` 分别对应收徒、抢徒、反抗和逐出，各为 0 或 1。用既有 `resetAt` 作为下一次北京时间零点。重温 2013 年 1 月 6 日更新以前的道场时该字段为 `null`。
- `POST /api/kunta/action` 不增加客户端参数。服务端在结算前复核对手和席位，从本人当日切磋流水按实际对手区分收徒与抢徒。反抗查考验记录，逐出查原操作收据的 `dismissal.day`。同类次数用尽返回 `KUNTA_VISIT_DAILY`，同一对手的重复挑战仍按原规则处理。旧存档重开时建立查询索引，保留原收据及师徒关系。

### 第 525 批 · 小屋吉祥仙境

- `GET /api/spirits/retreat` 在本人精灵小屋读取 `profile`、`serverTime` 与 `retreat`。后者包含版本、站台、可选背包精灵、当前十分钟修炼、院子占位、体验到期、灵气、最近领取与抽奖、可定位的未取奖蛋。只在院子读取的 `/api/spirits/paradise` 增加布尔值 `retreat`。两种修炼互斥。
- `POST /api/spirits/retreat/action` 共用 `action, server, requestId, version:1, confirmed:true`。进入 `enter` 另交 `instanceId, mode, expectedRevision`，模式为 `ordinary` 或 `envoy`。中止 `cancel`、接回 `take` 仅另交 `runId`。抽奖 `draw` 另交 `expectedRevision, expectedAura, expectedDraws, cost:100`。没有指定奖励、概率、奶瓶、时间或替人代领的参数。
- 小屋归属、当前会话、站台、修炼时长、体力、背包占位、累计灵气和蛋位均在事务内核对。收据与院子共用 `spirit_paradise_orders`，请求意图分开。同单返回原 `receipt` 和最新资料，`replayed` 为真。十分钟奶瓶调用原榜单来源，只在接回时记一次。维护期间可接回、取消或核对旧单。

### 第 526 批 · 精灵成长季

- 本人小屋 `GET /api/spirits/growth-season` 无参数。返回 `profile`、`serverTime` 及 `growthSeason`，包括本届时间、阶段、四类胜场与星数、本人上次战斗、成绩、前百名匿名化显示信息、蛋位与领奖记录。对榜上其他人只显示昵称、星数与名次，任一方屏蔽则昵称为空。
- 开战时记录 `growthStart`，有效胜场的 `fight.reward.growth` 绑定战斗编号、届次、方式、双方原等级与实得星数。以战斗编号唯一写入 `spirit_growth_matches`，低等级落空也是一笔胜场。结算后再固化试炼任务的战斗快照。保留原有任务核验、指南针、掉落与奥运分数。
- `POST /api/spirits/growth-season/action` 仅收 `action:prize, version:1, confirmed:true, server, year, requestId, expectedPlace, expectedStars, expectedRevision`。在本人小屋重新核对赛期、榜单、资格、角色版本和蛋位。每届一笔 `spirit_growth_prizes`，重试原单返回 `replayed:true`、原 `receipt` 与本届状态，不会替玩家孵化。

### 第 527 批 · 精灵战斗与奶瓶榜

- `POST /api/spirits/action` 不增加请求字段。有效战斗由服务端记 `fight.bottleStart`，胜利同事务写入 `spirit_bottle_fights`、`summer_marks` 并固化 `fight.bottles`。内含类型、开场双方等级、胜利时间、北京时间日号、数量、当日是否首次点亮及星数。来源为 `spirit:` 加战斗编号，切磋只记挑战者。旧档没有开场记录的战斗保留原结算。
- `GET /api/spirits/paradise` 新增 `paradise.battles`，以 `day` 限定当日，`tally` 按 `course, mirror, mino, friendship` 只返回有胜场的 `wins, amount`，`last` 返回本人当日最近记录或空。奶瓶榜和达人的宝藏共用战斗实收及仙境收据，按个人分日相加，同分取先达到者。活跃星、昨日领蛋、金钥匙各按自己的记录防重。

### 第 528 批 · 达人种子与特殊农产品

- `GET /api/life/catalog` 的 `talentSeeds` 单列三款仅限兑换的种子。普通种子目录与农场市场的货架顺序不变。`GET /api/farm` 本人视图中的 `farm.talentGarden` 返回当前 `version, round, last, collected`。背包按本地目录展示种子和特殊收获物。
- `POST /api/farm/action` 增加 `action:talentSeed`。只接受 `server, requestId, offerVersion, round, confirmed:true, currency:magic, cropId, unitPrice`。校验本人农场、站台、报价、仓库容量和水晶余额。`farm_receipts` 按本人订单号和轮次分别唯一，原单重试返回原 `exchange` 及当前库存。订单、扣水晶和入仓同事务，不改盒币或盒晶。
- `sow` 沿用 `cropId`。达人作物的照料和手动采收携带 `plot, cropId, plantedAt`。按服务端植株身份和实际成熟状态结算，每株只发一次头绳。回执中 `talentProduce` 含本次产量及独立仓库的前后数量，`summer` 对应同一笔农场收据。任务校验只在播种和收获时接受这三个新增编号。批量和单项普通出售都不交易活动收获物。

### 第 529 批 · 车车商城车展报价
- `GET /api/garage/workshop/catalog` 和工坊快照在活动期间附 `expo`，包括版本、年份、起止毫秒及折后百分比 80。开放日为北京时间 5 月 9 日零点至 23 日零点前。赛车和道具保留 `listPrice`，`price` 是单买一份的实际扣款。多件订单以原价总额统一八折向上取整，不能简单将单件现价相乘。
- 沿用 `POST /api/garage/workshop/action`。先经 `openMarket`，开窗单记录本届车展年份。车展期间的 `buyMarket` 多传 `server, expoYear, totalPrice, confirmed:true` 并检查本人实时车库。购车、盒晶商品和车位卡继续传原有字段，按实际报价校验。服务端确定商品、数量、费用和增量。跨开幕、闭幕和跨届报价均须重新开窗，返回 409 `GARAGE_EXPO_QUOTE`。原单重发仍给首次结果。
- 折扣收据含 `requestId` 和 `expo.{version,year,percent,listPrice,original,saved}`，随订单记录，任务 1010 按开窗、实付和入库量重新核对。客户端保留确认时的余额和库存，并按下单时的规则读取历史收据。原有非活动订单、设备收据及旧存档无须改表。

### 第 530 批 · 好友赛车完赛收花和分期小红花榜
- 结算时间取好友 PK 的 `readyAt`。在 2013 年起的 5 月 9 日至 22 日和 7 月 4 日至 8 月 14 日，完成收据附 `flowers.{itemId,amount,season,year,start,end}`。起始日零点含，结束日次日零点不含。双方抽取、原有车饰、防风镜和任务同事务落库。旧完赛单不补抽。
- 本人当前车库快照可见 `flowerEvent`。原 `GET /api/garage/ranks` 在活动内附本期 `flowers`，活动外返回本服本人最后一次收花的那期。按当期实际完赛单汇总。本人字段 `personal` 包含累计朵数、胜平负和可空的名次。公开行只给名次、昵称、花数、胜场和本人标记，互相屏蔽的行只占位。原声望榜数据单独保留。
- `POST /api/garage/action` 的 `flowerVisibility` 只接受 `rankServer,start,version,visible`，要求实时本人车库。设置表 `garage_flower_visibility` 按活动开始时间、站台和本人独立存版，相同提交可重查。成绩为零、已截止不能新上榜，截止后仍可撤下。客户端不能上传完赛结果、花数或名次。

### 第 531 批 · 财气到福袋、摇钱树与独立收获物

- `GET /api/life/catalog` 的 `fortuneSeeds` 提供三款种子，不列入市场。本人 `GET /api/farm` 的 `farm.fortuneGarden` 返回 `version, round, bags, collected, last`。每袋 `chances` 按种子目录顺序列出整数百分比。普通买卖拒绝活动作物。
- `POST /api/farm/action` 的 `fortuneBag` 只收 `server, requestId, offerVersion, round, confirmed:true, currency:magic, bagId, unitPrice`。需同站本人农场。检查三个候选仓位后才抽，避免满仓改变概率。订单和轮次按本人分别唯一。原订单重试返回原 `fortune` 和当前农场状态。扣魔法水晶、加一颗种子和写入收据同事务，维护时仍可核对旧单。
- `sow` 沿用 `cropId`。照料、移除和收获绑定 `plot, cropId, plantedAt`。采收时服务端在含增产的基础量上加 0 至 2 份，将 `id, fruit, base, bonus, quantity, before, after` 记入 `fortuneProduce`。重试原收获不会重抽或重记分。背包已收获栏读取独立库存，普通出售清单排除这三种货品。

### 第 532 批 · 平安果日历与礼物

- 本人的 `GET /api/yard` 在活动期才返回 `yard.apple`，含 `season, first, last, need, days, gift, presents`。日期按北京时间小家日号，季次按开始年份。好友院子不返回该字段。
- `POST /api/yard/action` 的 `appleWish` 和 `appleGift` 都要求 `owner, day, season, server, confirmed:true`。前者再提交一个 `wish` 枚举值，允许 `peace, friends, family, dream`。只允许本人在当前站台的自己院子确认。过期、跨日、代领、改变已许的祝福和未满五天提前领礼均拒绝。
- `yard_apples` 以账号、季次和日期唯一。大礼包另用槽位 −1，不消耗果实。奖励、收据、小家升级和存档同一事务。返回 `appleReceipt, replayed` 和当前院子，只有首次发放带 `homeReward`。中断后重读日历，错误回执不播放奖励。

### 第 533 批 · 神奇圣诞树
- `GET /api/station-tree` 读取车站本人的 `profile, tree, serverTime`。要求在线会话、当前站台和存档都在中央车站。活动外 `window` 为空。按 `owned, wearing, listed, claim` 分别判断持有、佩戴、市场托管和历史领取，不用旧圣诞帽代替。
- `POST /api/station-tree/action` 仅接受 `action:claim, item:10357` 两项字符串，以及 `season, server, confirmed:true, requestId`。季次用本季的 12 月年份。所有发放和 `station_tree_hats` 的账号唯一收据同一事务，保留原装扮。
- 重发原单返回当前资料、原 `receipt` 与 `replayed:true`，可在暂停、活动外及重启后核对。拒绝改站、换季、重复领、已托管或已经持有。活动来源标记为 `station-tree-v1`。

### 第 534 批 · 圣诞快乐
- 在现有 WebSocket 的 `gift-pair` 中，以 `op:christmas` 和 `target` 发起。只有服务端能产生邀请编号。两端收到含 `holiday:true` 的邀请，原有 `invite` 继续用于分享使者。双方可取消，仅受邀人能用当前 `id` 接受或拒绝。房间其他人看不到邀请或数量。
- 每次确认都复查连接、场景、站台、访客权限、屏蔽、双方状态、发起人的 10357 和时限。沿用换礼的超时、拒绝后等待与同一人一份在途邀请。超时、断线、跨日、换场、换帽、暂停或一方已收满均不发材料。
- `stocking_greetings` 按每人每季每日 1 至 3 号槽位登记，同一邀请对同一人唯一。一次事务写双方记录，任一出错全部撤回。活动期间可在车站查询 `tree.supplies`，包含 `today, limit, earned, counts`。不会公开对方姓名和互动记录。游戏内不扣费，不动幸福种子、背包或其它活动。

### 第 535 批 · 圣诞袜
- `GET /api/station-tree` 返回 `tree.loom`，含等待毫秒数 delay、密使体验期限 expiresAt 和 socks。每种给出配方、场景材料现存与出处、预计礼物、本季已织件数 used、待拆 job、最近一次拆出的 last。supplies.counts 为本季互动所得扣除已用数，活动外 supplies 为空。
- `POST /api/station-tree/action` 继续核对本人、车站、站台 server、confirmed 与 requestId。编织时发 action=knit、season、sock（rainbow / fluffy / gold）、slot（该季该款下一件，从 1 起）。拆礼物发 action=unwrap、原 season、sock、slot 和 job（编织收据 id）。到时须主动确认，客户端不能指定耗材或奖品。
- 事务内按实际库存扣料或发礼物，christmas_stockings 以本人、年、袜子和件次保存编织与拆封两张收据。每人每款至多一件未拆。手机断线后按原请求核对，跨季、体验已结束或暂停写入时仍能取回已成功的原收据。换请求参数、提前拆或用旧单拆新袜均被拒绝。

### 第 536 批 · 农场麋鹿的心愿
- 农场目录增加 cabinSeed 和只兑换的背景 christmas，均不在市场出售。本人农场的 deer 按服务器时间给出 day、window、claimed、种子 stock、收获 collected、背景 leaseUntil、还可增加的整天数 available、下一笔 round 与最近一次兑换 last。访客看得到正在展示的背景，拿不到 deer 或小屋种子库存。
- `POST /api/farm/action` 使用 action=deerSeed 加 day（北京日序）领种，或 action=deerDays 加 quantity、round、leaseUntil（无有效期时为 null）兑换。两者都要本人在场、站台 server、confirmed=true 与 requestId。结果的 deer 为本次收据，farm.deer 为最新进度。相同请求重试可核对原单。按同人同日、同人同次序和操作编号分别约束，续期前复核期限。
- 播种用 christmas-cabin，照料、移除和收获核对田块、作物和本次播种时间。收获额外返回 cabins 的 before、quantity 和 after，经验、头绳和已报名的当期成绩随原收据一起写入。背景入仓与扣小屋同一事务，setLandscape 单独启用或取消。

### 第 537 批 · 双诞福蛋记录
- `GET /api/winter-eggs` 只在本人已连接的 1、4、5、7、9、midao、square 返回 profile、serverTime 与 festival。活动季按北京时间 12 月 20 日到次年 1 月 9 日，window 给出 season、first、last。场景进度 eggs 按 1、5、7 排列，visit 是当天本处收据或 null。stars 从本季记录统计，活动外不载入旧季。
- `POST /api/winter-eggs/action` 仅收 action 为 pray 或 bless、scene、server、day、confirmed 为 true 及 requestId。服务端核对当前会话、公共场景和站台。winter_eggs 以角色、北京日、场景唯一，另约束角色和请求号。相同操作可跨日核原单，改动作或地点拒绝，换站台不能多领。掉落和第三次补偿在同一事务决定。客户端不提交中奖数，福蛋不动普通背包、货币或职业活力。

### 第 538 批 · 幸运锤与金蛋记录
- 福蛋接口的 festival.stars 为当前季可用星数，forge 给出 earned、used、inputs、vitality、enrolled、hammer、last。制作次数从 winter_hammers 统计，未用的锤和最后一次砸蛋收据可跨季查看。材料来源由 craftCatalog 读入，只取实际背包数量。接口不下发三枚蛋的抽取值。
- 同一 `POST /api/winter-eggs/action`，原有 server、scene、day、confirmed 和 requestId 不变。forge 另带 round 等于本季 used + 1，扣两种材料、1 颗幸运星和 1 点职业活力并生成三枚金蛋的随机结果，私有表约束同人只有一把待用锤。smash 另带 hammer 为原锤编号及 egg 为 1 至 3，同一手锤只结算一次。重试需与原单匹配，核对原单跨日有效。满仓、写入失败或隐卫战斗中不消耗本次锤子。奖励以农场库存或隐卫实例、事件和修订号落库，和锤子使用收据同一事务。三处内部发放函数不对外开放。

### 第 539 批 · 雪人呆呆
- 本人的昆塔附带 snowman 数据，包含 day、season、target、stars（本季从呆呆得到的累计数）和 win（当日胜利或 null）。公开隐卫资料不带该字段。福蛋页 festival.snow 记录来源，forge.earned 含战胜呆呆和福蛋互动累计所得，festival.stars 再扣除制锤消耗。
- `POST /api/kunta/action` 使用 startSnowman，提交 scene=midao、server、day、confirmed=true、expectedRevision 和 requestId，按登录角色、当前地点和活动日校验。成功后复用 expeditionTurn 和退出、续战机制。event:snowman 的 winterDay 在开战时确定，期限不超过下一个北京时间零点。
- 仅战胜且仍在场时按人、日期写入 winter_snowmen，战斗编号唯一。零掉落也保留当日记录。战报 receipt.winter 带 battle、at、day、item=60032、amount（0 或 1）。重试同一请求查回原结果，战斗记录、掉落与胜负一同提交。

### 第 540 批 · 寻找福蛋与知识大富翁
- `GET /api/panda-eggs` 核对本人当前会话和房间，返回 profile、serverTime 和 panda。step 为 0 待领取、1 找蛋、2 已拾取、3 已交还。correct 与 nextAt 记录有效答对数和下一次可计入时间，held、delivered 与 last 代表任务道具和最近一步收据。个人资料的 pandaStory 给入口和答题板显示进度。
- `POST /api/panda-eggs/action` 仅接受 action、step、server、scene、confirmed=true 和 requestId。按顺序在 treeHouse 领取 acceptWisdom、volcano 拾取 takeWisdom、treeHouse 交还 giveWisdom。按人和步骤、按人和请求编号分别唯一，相同操作返回原收据和当前状态。智慧蛋只记在任务书，不能通过普通背包、出售或元旦活动取得。
- 沿用 `POST /api/knowledge/answer`。有效新答卷在原事务内按登录会话、任务阶段和服务端时间写入 panda_quiz。每道个人答卷最多记一次，任务间隔为 180000 毫秒。不会根据客户端成绩或历史累计答题数补计。答题奖励与任务进度同时保存，领取、拾取和交还另记在 panda_eggs。

### 第 541 批 · 寻找幸运蛋
- `POST /api/panda-eggs/action` 续接 step 3 的 acceptLuck（treeHouse）、4 的 takeLuck（mouth）和 5 的 giveLuck（treeHouse）。step 6 已交还两颗。物品 12803 只在 step 5 由任务书保管。原请求、本人、原站台、原房间才能重看收据。
- 只有当前会话随哒哒号实际从 dada 抵达 beach 才写 panda_passages。记录 server、departure、landed、climbed、score，局编号仅存服务端。未通关前可在新站重新乘船。开局和结算复用原 gotomouth 的一次性记录，须在同站恐龙丛林开始，超过 20000 分并从原场景结算才计入登顶。登顶本身不发放物品。
- `GET /api/panda-eggs` 的 panda.passage 和 profile.pandaStory.passage 提供本人任务进度。攀登响应丢失时查本趟已确认的成绩，旧窗口、错场与失效会话不触发转场。

### 第 542 批 · 健康蛋、战斗命中和任务家具
- `POST /api/panda-eggs/action` 在 step 6 领取 acceptHealth（treeHouse），7 拾取 takeHealth（5），8 交还 giveHealth（treeHouse）。step 9 交齐 12801、12803、12802。roomForGift 为家具仓库余量提示。交还时再次核对，写入最后一条收据、发放 14316 和更新进度在同一事务内。收据的 gift 给出 id、name 和 quantity，重复提交原单只回看。
- `POST /api/world-battles/action` 沿用原召集、射击和分配。按人记录 panda_hunts，服务端认定有效伤害时写入本局的火球或冰弹标志。同局在场者实际分配战利品时核实两种标志。计分、道具、战斗奖励与任务胜场一起提交或撤回。错误属性、过往击杀、另一场命中和旁观不计。客户端不能填报胜利。
- `GET /api/panda-eggs` 的 panda.hunt 返回本人最近一局的站台、场景、命中和获胜时刻，未打过时为 null。战场的 boss.panda 只展示本人当前一局的两种命中和胜利标记，不提供他人任务或伤害记录。
- `GET /api/life/catalog` 中的 pandaFurniture 是奖励家具。摆放与移动沿用原家装接口。`POST /api/home/action` 的 frame 仅接收 placementId、room 和 frame（0 醒或 1 睡），校验自家房间和该件家具，指定状态，重复设置不反转。移动保留当前表情，收回后重新摆放默认醒着。

### 第 544 批 · 密使星级积分与紫色魅影

- `GET /api/envoy` 增加 `envoy.purple`。在同一份已确认的体验和登录记录上计算 `growth.total`，达到 500 且有有效体验、没有重复领用或同号托管时允许领取。与首次领蓝色灵哨的龙嘴位置要求独立。
- `POST /api/envoy/action` 增加 `action=purple`，使用现有的 week、ticket、requestId、confirmed。服务端核对登录、房间、期限和积分，忽略客户端的推测值，含自填积分、等级、物品或价格的请求整笔拒绝。按账号和体验终点唯一，收据带当时的 points。续用更新原行，重试只读旧收据。紫色灵哨以 10273 与 envoy-purple-v1 配对，按租用物处理，不能寄售。到期清理和直飞核对沿用房间规则。

### 第 545 批 · 从院子放飞领取密使体验

- `GET /api/dream/catalog` 增加 envoyFlight。自己的院子用 `POST /api/dream/action` 提交 fly、id=envoy、cost=300、当天 day、chance、previousEnd、confirmed 和 requestId。无有效体验时 previousEnd 是 null。沿用本人同步房间、梦想值、当日名额和抽取逻辑。家具打造师的旧格式不变。放飞的两种选择共享名额，重复原单不重抽，改梦想或改报价拒绝。
- 获得体验时在原 dream_flights 收据内记 trialAward（claimedAt、from、expiresAt），不发材料。扣点、个人回执和保存同一事务。按本人有效记录与车站、城东的体验区间取并集，作为密使成长和所有现行权益的依据。城东 trial.flightPasses 只列本人的获奖时段，车站 station.flightEnd 只给最后一期截止时间。好友访问不显示主人的放飞收据。

### 第 546 批 · 十二月车站赠帽

- `GET /api/envoy` 的 envoy.cherub 与原 cap、witch 分列，包含票据、持有、寄售、可领和原收据。原八月与十一月的表名、来源标记和收据结构不变。月礼包共用服务端定义，客户端按物品编号、帽名、来源标记、有效期和库存行数复核。
- `POST /api/envoy/action` 使用 action=cherub、week、ticket、confirmed 和 requestId。在本人的中央车站公共场景核实密使体验，按账号写入 envoy_cherub_gifts，同一事务将 10355 写入 caps，来源 envoy-cherub-v1。到账不切装、不扣款、不送积分。重复确认需要回到原站台，跨周和到期后仍可核对同一张收据。
- 覆盖寄售同款、商城先买和先领、两个账号、两个站台、失效票据、确认取消、并发、赠帽或存档写入失败回滚、切换月份、不同动作重用单号及原收据复核。密使入口只能定位本人已持有的帽子。

### 第 547 批 · 感恩月购物

- `GET /api/envoy-sale` 新增 sale.gratitude.goods 与 last。与原十一月及两周年货架分开查最近一单。三个货架共用当前钱包版本、隐卫资格、体验和库存生成的票据，双倍经验卡在两个货架都从同一份 cardStock 读取。
- `POST /api/envoy-sale/action` 沿用 buy、confirmed、currency=crystals、price、itemId、ticket 与 requestId。活动商品标识为 envoy-dec-card、envoy-dec-drop、envoy-dec-honey、envoy-dec-leaf。战斗卡只接受本机目录中的两个十次款，发放时同步隐卫版本与事件。金银花和人参叶写入本人的道具栏，不进入盒帽或家具仓库。确认支付与存档共用事务。
- 覆盖跨月同款共用库存和单号冲突，满卡、未入队、到期、写入失败、重复点击、断线复核、金额和收据记录不一致。切换货架后旧按钮失效，按实付最近一件进入隐卫背包或道场行囊。

### 第 548 批 · 城西红包箱

- `GET /api/gratitude-packets` 只在本人当前站台的巴拉布城西公共场景读取。packets 返回服务时间、北京日、当天抓取数、轮次、本轮已取位置、箱中数量、上次拆封和当前票据。已入箱未拆的内容不交给客户端。
- `POST /api/gratitude-packets/action` 使用 action、scene、server、day、ticket、requestId。catch 另带 slot、fromX、fromY、toX、toY，按 864 × 296 棋盘核对起点、箱内终点和该轮空位。服务器只校验端点和实际存档，不判定完整移动轨迹。open 另带 confirmed 和 quantity，限单个或最早的至多 10 个。活动进度归角色，按站台复核原收据。
- 奖品在抓入箱时由服务端选定。拆封时同一事务标记已拆、发放盒币及魔法栈、保存人物和收据。余额或道具栏满、写入失败保留未拆原奖。测试验证每天满 100、跨零点、半途重开、双窗口、换号、错服、旧页面、取消、失败回滚和收据重查。

### 第 549 批 · 急速前进⑤个人赛

- `GET /api/sprint-five` 返回本人 profile 和 five。验证当前会话的站台、场景与访问对象。step 为 0 到 153，stage 依次为 new、bubble、honeycomb、brush、ready、awarded。entry 和 award 为本人的报名与领奖收据，last 给最近一次有效进度。中央车站可办理时才给 can 与 ticket。
- `POST /api/sprint-five/action` 只接收 action（enter 或 claim）、ticket、confirmed 为 true 和 requestId。核对原请求可读回原收据。领奖在同一事务写入记录与独立家具 local-sprint-five，仓库已满时保留可领状态。
- sprint_five_cards 每个角色一张。sprint_five_steps 只接受原玩法事务内主动扎泡泡、收获 22000042、样板房互动实得 31000006 三种来源，按角色和关卡分别去重泡泡编号、收获收据、互动日及家具编号。客户端没有补发进度或上报数量的接口。

### 第 550 批 · 新春广场的腊八课

- `GET /api/laba` 要求本人当前会话的房间、站台及存档位置均为对应的新春广场。返回 profile 与 laba。seq 从 0 到 11，奇数进度表示刚学完一课，偶数进度准备上课。11 时完成全册。stamps 分开标记学习进度与旧年货铺曾领过的红枣。basket 为课内篮子，have 和 need 为现有与本次用量。无背包物品编号的材料只在此处出现。
- `POST /api/laba/action` 接收 action 为 learn 或 unlock、ticket、requestId 和 selection。只提交题目的选项或清单材料键。服务端按当前进度判定顺序与用量，不接受进度和奖励值。festival_laba 按角色和有效步骤记录收据，错答或材料不符不前进。重发相同请求可回查原单，错服或内容不同不处理。
- `GET /api/festival` 增加 festival.labaSeq。前三步对应旧年货铺的三盏灯，双向核对已领取标记。完成课堂不伪造旧题答案，旧灯笼不跳过新课。进度、首次红枣与收据同事务保存，原年货和新春衣架接口继续可用。

### 第 551 批 · 准备过大年

- `GET /api/year-prep` 检查角色和会话所在的新春广场及站台，返回 profile 和 prep。step 从 0 到 8，task 依次为 paper、pair 两次、buns 两次、rice、fish、cake、done。pattern 存剪纸花样，plate 存摆盘，completed 记完成次数。限时阶段返回当前站台有效的 run，含起始、开放、截止、下次可点时间和本轮落点。到期后读作空，为当前进度重新发票。原 `GET /api/festival` 的 festival.prep 提供 step 和 completed。
- `POST /api/year-prep/action` 只接收 action、selection、ticket、requestId。paper 选 0 到 7 中至少两种不同花样，pair 选一条下联，rice 传五组 [序号, 横坐标, 纵坐标]，坐标按盘面百分比取整。start 和 again 传空数组，tap 传一个目标编号。计时、正确性、六个不同馒头、上钩窗口、敲打次序和间隔由服务端判定。再玩限通关后。
- festival_prep 与 festival_prep_receipts 在同一事务中写入。同单同内容可以查回原收据和最新进度。错误站台、内容不符、过期票或越步不写入。页面核对前次进度、时序、花样、坐标及回执，保留操作中的画面，未核对时不连发。手册不修改背包、货币或原年货铺。

### 第 552 批 · 新年特辑打造

- `GET /api/festival` 在 festival 增加 envoyUntil，非密使为 null。hats 每项保留旧 status、ticket，增加 craft.status 与 craft.ticket。棉袄使用当前密使期限，其余取本章年货灯笼记录。owned、claimed 和 reserved 继续核对库存、领取记录和寄售托管。
- `POST /api/festival/action` 新增 craftHat。只接收 action、requestId、hatId、ticket、selection。普通帽传同一章三张已点亮的年货步骤票，顺序不限，棉袄传空数组。服务端重新检查会话所在广场、站台、资格和容量。打造与 claimHat 共用 festival_hats 表和写入事务，重放同一请求校验原选择顺序。到期后能查回已经生效的收据，不会凭旧页面新造棉袄。
- 角色主动选择「在背包查看」后仅定位已拥有的对应款，实际穿戴仍走背包。去城东只打开密使体验日历。

### 第 553 批 · 新年同场互动

- 沿用私有的 gift-pair 消息。spring 只接受 target、hat、game。五项 game 是 10360–10364 之一，hat 为当前穿戴的对应款或 10359。收到 invite 可以 accept、decline，发起人可 cancel。邀请 20 秒，双方同意后 play 共 30 秒。服务端给出 slots、turn 和统一截止时间，按发起人、受邀人交替四次。springStep 只传 id、turn、slot。双方都可中途 cancel。
- 仅最后一步在 liveGift 事务内复核双方会话、场景、站台、空闲与拉黑状态、起始装扮、北京时间日期、容量和余额。spring_pair_stamps 按角色、日、项目唯一，火柴按记录数累计。玩具共用 hat_skill_rewards，避免与拜年重复发放。双方写入一并提交或回滚。done 的 reward.fresh、reward.toy 和新资料分别单发，不把礼物放入场景广播。
- GET /api/festival 的 festival.pair 含 matches、today、toys。累计火柴数、今日已玩项目号和今日已领玩具材料号彼此独立。旧邀请、圣诞快乐与拜年问答仍可分别进入。

### 第 554 批 · 家具喜来乐

- `GET /api/spring-room` 仅在本人的新春广场会话返回 profile 和 room。room 有本人、站台、场景、背包中的 toys、仓库余量标记 space 与六份 pieces。每款含标识、名称、玩具编号列表 plan、ticket，以及 missing、full、ready、owned、claimed 之一。
- `POST /api/spring-room/action` 只收 action=make、piece、ticket、samples 和 requestId。样品顺序可选，重试须使用同一顺序。事务内重新看站台、在场、背包、库存、领取记录与容量。spring_room_crafts 按角色和款式唯一，另以角色和请求号唯一。写入失败同时撤回仓库修改，维护时只读原单。
- `GET /api/life/catalog` 的 springFurniture 单列本地六件样品。登记可摆放目录，不进商城、转赠和寄售。仓库主动核对名称、分类、尺寸与本地路径。样板房的回家消息限本人当前广场和已拥有的指定款，打开仓库不代为摆放。

### 第 557 批 · 喜闹元宵

- `GET /api/lantern-book` 只读，使用当前本人新春广场现场。book 含 account、server、scene、lit 和 tickets。lit 是按预告从 0 编号、升序去重的八段完成序号，也是原 `GET /api/festival` 返回的 festival.lanterns。没有记录时为空。票据按角色、场景、站台、会话和段落签发。
- `POST /api/lantern-book/action` 仅接受 action=light、topic、selection、ticket、requestId。校验所选段落对应的完整动作顺序，写入 festival_lanterns，返回 book、profile、receipt 和 replayed。每人每段永久一个印记，同请求可核对原收据。另一个请求重复点亮、跨段复用请求号或套用别人的票据均被拒绝。不改背包、币和旧五章领取记录。

### 第 558 批 · 新年魔法打造

- `GET /api/spring-magic` 从新春广场本人现场返回 profile、workshop。workshop 含 account、scene、server、cards。每张卡有 id、name、count、made、tiles 和 ticket。tiles 按初始格号给出六片图案对应的正确位置，随当前角色、站台、场景、登录会话与道具生成。
- `POST /api/spring-magic/action` 只收 action 为 make、itemId 为 16050 到 16054 的字符串、ticket、requestId、order。order 是按最终格号填写的六个初始格号，必须为 0 到 5 的排列且逐格满足 tiles[order[i]] 等于 i。不能上传金额、数量和奖励。
- 在同一事务内用 addMagicStack 入包并记 spring_magic_crafts，按角色和款式、角色和请求号分别去重。返回 profile、workshop、receipt、replayed。收据含 action、requestId、ticket、itemId、order、server、before、after 和 revision。原请求核对站台、票据、款式及排列后返回原收据和实时库存，即使用掉也不重新发放。跨场、旁观、错图、库存满或换号抢领均不发。

### 第 559 批 · 访客帮忙浇水和播撒阳光

- `GET /api/farm?owner=好友盒号` 沿用只读的主人视图。viewerResources 增加访客本人的 water、sun，和已有 magicCrystals、butterflies 一起返回。主人的 farm.water、farm.sun 与 farm.magicCrystals 保持原义。
- `POST /api/farm/action` 的 friendWater、friendSun 只接受 action、owner、server、plot、cropId、plantedAt、requestId。仅已同意且未屏蔽的好友在对应农场的本人连接可以操作。角色位置、站台、房主与在线现场必须匹配。只受理已开启盆中的未成熟普通作物，按盆号、品种、播种时刻认定原株。
- 沿用原来 water、sun 的缺水与缺光判断。访客承担消耗，水晶记给访客，作物变化保存在主人家。两家农场和 farm_receipts 在同一事务写入。返回本人的 farm、viewerResources、主人的 targetFarm 和 receiptId、requestId、replayed、friendCare。friendCare 含原株标识、owner、server、kind、before、after、crystalsBefore、crystalsAfter、readyBefore 和 readyAt。不会触发自家任务或改变另一方货币。
- 同一访客的两种操作共用请求号去重。重试先重新核对关系和现场，同请求返回原收据和最新两家状态，动作、原株或站台不符则拒绝。前端网络中断时原样重试一次，核对不符时只读回查。

### 第 560 批 · 农场动态中的访客照料

- `GET /api/farm/activity` 沿用自家农场现场限制和最近 20 条。新增 friendWater、friendSun，来自农场成功收据。direction 为 incoming 或 outgoing，value 为从 1 起的盆号，cropId 是作物编号。仅 incoming 返回本人的 plantedAt 供重新比对。不返回对方盒号、费用、余量、请求号或整张收据。双方之外的好友看不到互动。
- 新加好友时通过 start_farm_activity 保存双方建立好友关系前的农场收据与升级记录序号，写入 farm_activity_starts。只对同一毫秒的旧记录使用这一界线，关系删除时一并清理。旧好友继续按原建立时间读。读动态不补记、不发奖。新动作的两项局部索引分别按主人和操作者筛选。
- 看这盆等前一轮轮询结束后再次读自家农场。盆号、作物、种植时间、照料状态都符合才打开详情。回读失败可以重试，关闭窗口或切换角色、站台后旧读取不能重开面板。另测同毫秒删加好友、第三方隔离、旧库、换种、超时、乱序刷新。

### 第 561 批 · 种子培育中心

- 本人农场快照增加 farm.seedCenter，含 version、level、cards 与 reconstructed 标记。中心等级由已到期的满天星和 farm.seedResearch 连续研发记录计算，1 至 7 级。五张后续卡片依次为 study-pudding、study-moon、study-cat、study-lotus、study-rabbit。状态有 locked、idle、research、ready。满天星继续走原操作，访客不能读研发记录。
- POST /api/farm/action 在本人当前站台的自家农场内接受 startSeedStudy 和 exchangeStudiedSeeds。共同字段为 action、server、requestId（UUID）、recipeId、studyVersion（1）、quoteHash 和 confirmed（true）。兑换还要给 studyId 和 round（该款此前的兑换次数）。按中心的配置取用收获物、魔法水晶、盒币、耗时及花粉，客户端不传金额、种子数、等级与时间。
- 研发只扣收获物、水晶和盒币，兑换只扣花粉并加种子。余额、农场和 farm_receipts 一起提交。成功返回 requestId、receiptId、centerReceipt、replayed 及刷新后的农场。两动作共用账号与请求号唯一约束。相同请求可核对原收据，换配方或参数会拒绝。另一个请求若还带着上次的轮次也无法再换一颗。

### 第 562 批 · 小书虫精灵蛋

- GET /api/spirits/shop 的 shop.bookworm 提供 id（bookworm）、currency（crystals）、listPrice（5）、price（4）、localPrice、boxCrystals、starter（是否还要先选初始蛋）、space、eggs（本种在箱蛋的编号）和 last。shop.last 仍是最近一笔药品购买。
- POST /api/spirits/shop/action 新增 bookwormEgg，字段为 action、server、requestId（UUID）、version（1）、confirmed（true）、currency、price、expectedBalance、walletRevision。在原站台本人精灵小屋校验当前会话、初始蛋、仓位、盒晶余额和钱包版本。品种、数量 1、折后价和手动孵化方式由服务端决定。
- 一笔事务写入盒晶商城流水、精灵状态、角色版本与小屋商城收据。receipt 含 paymentId、eggId、before、after、walletRevision、at 及订单字段，同一购买重试返回原收据、replayed 和当前状态。换请求号使用过期报价、混用药物或礼物原单都不能买蛋。成功后通过共享钱包同步余额。盒币买蛋、初始四选一、首领轮替与暑期奖池不添加这只精灵。

### 第 563 批 · 新春广场四项日榜、吉祥宝地和转盘

- GET /api/spring-fortune 返回 profile 和 fortune（account、scene、server、version=1、time、day、round、boards、seats、occupied、tickets、next、collection、last）。day 为北京时间日序，round 为整分钟序。boards 按 luck / blessing / place / harvest 返回 today、yesterday 的 top、rank、points，昨日另有 claimed、coins。seats 按花位给出 visited 和 holder。next 是最早未使用的券号，last 为最近一次抽取回执。
- POST /api/spring-fortune/action 只接受 action、version=1、当前 server、confirmed=true、requestId（12–80 位字母数字及下划线、短横线）和本次对应字段。occupy 传 round、spot（plum / orchid / bamboo / chrysanthemum）。claimRank 传昨日 day、track、rank、points 核对本人名次。spin 传 ticketId=next。成功另回 receipt、replayed。读写均在本人当前站台的新春广场。
- 日榜从 kunta_fortune_marks、kunta_events 年兽胜利、garage_pk_completions、本人播种的 farm_receipts、spring_garden_seats 分日计算。某日某榜第一笔领奖成功才将该榜全部名次固定在 spring_day_places，场次迟到不会推翻已领名次。spring_draw_tickets 一券一奖，扣券和抽取结果一起落库。spring_fortune_orders 保存账号内的原请求意图和回执。事务内核验站台、花位、名次、余额上限和券序，再写变动。相同请求重放只返回原收据及新快照，不重掷。停发期间可查原单，不能开新单。

### 第 564 批 · 公共派对的精灵联谊主题

- GET /api/parties?kind=public 的 topics 和 POST /api/parties/action 的 host.topic 增加「精灵联谊」，其他发布、报名、签到和计时规则不变。公共列表仍只显示主办信息和统计，不返回报名者或签到者名单。私人主题不接受此值。
- 客户端只取唛唛好友与当前已同步场景中可见跟随精灵的交集，翻页时每页三位。看名片前复核所在站台、场景、时间和跟随者，再走场景原有 box:spiritinspect。双方仍使用实时 spirit-pair 的 meet 模式，经验、重复邀请与当日上限沿用 spirit_meet_results。派对不创建第二份奖励。

### 第 565 批 · 每日礼包的三处领取状态

- GET /api/online-gifts 及原领取结果中的 onlineGifts.sceneGifts 按 farm、spiritRoom、garage 给出当天本人的 streakDays 和 claimed。未进入为 0，claimed 仅表示普通档。沿用 onlineGifts.day 的北京时间日期，在同一事务内读 scene_gift_days 和 spirit_gift_days，不记在线、不增加到访、不返回他人状态。旧服务未附摘要时仍能打开各自面板。
- 选择精灵后导航至自己的 spiritRoom，确认是同一登录者、站台及自家房间再打开 spirit-gifts，沿用 GET /api/spirits/gifts 和 POST /api/spirits/gifts/claim。回到在线页重新按日读取，过期的跳转不能打开另一位玩家或另一站台的面板。原三档时长、登录礼内容和奖励接口未变。

### 车库每日礼包两档（第 566 批）

- GET /api/garage/gifts 的 sceneGifts.envoy 与农场、精灵小屋一致，提供 expiresAt、canClaim、claimed、claimId、today 和 tomorrow。连续天数仍按本人北京时间每天实际进入计算。已领取奖励按收据原样显示，旧档当天不追发差额。
- POST /api/garage/gifts/claim 普通档仍用 {day,requestId}，密使另传 tier 为 envoy、server 为当前站台，需本人的现场连接与生效体验。跨场景、跨档和跨日不能挪用同一请求号。相同请求可查回原收据。沿用 scene_gift_days、scene_envoy_gifts 和 garage_state，发放能量、扳手和写入收据在同一事务完成。

### 合家欢乐团圆饭（第 567 批）

- GET /api/family-feast 在当前角色与连接同处新春广场时返回 profile 和 family。后者包含 task、step、wraps、sweets、places、lights、stamps、completed、rev、ticket。GET /api/festival 新增 festival.family 的 step 与 completed，第三章 done 合并两条路线。不写旧题目的假收据。
- POST /api/family-feast/action 只收 action、requestId、ticket、selection。wrap 提交馅与五处相邻捏合顺序，sweet 提交馅与闭合四方向的轨迹。serve 为上右下左四道菜，hang 为从左至右对称配对的四盏灯，again 只在完成后接受空数组。命令不接受自填材料或奖励。换站、换人、旧题进度变化时需重读。相同请求可查回原回执。
- festival_family 和 festival_family_receipts 按人保存当前桌和操作记录。完成每一步时与 festival_steps 第三章合并判断，首领白菜与写桌面、收据同事务提交，背包满或写入失败保留前一只。重玩不清除既有灯笼或奖品。

### 公共精灵切磋的签到卡（第 568 批）

- 客户端 BoxOnline.spiritRivals() 从已显示在本场景的跟随精灵中取可切磋者，仍只提供 account、name、id、evolutionStage、appearance。BoxOnline.spiritFriends() 仍查好友。两者共用同站、同房、可见、战斗精灵和 BoxSocial.isBlocked(account) 筛选。点击时复查名片，沿用 box:spiritinspect 事件。
- 未增加网络接口、玩家字段或存档表。卡片本身不发邀请、不代签到、不代设跟随。关闭背包后可用 45 秒内的回场提示。切磋继续由服务端核实同场与双向屏蔽，邀请限 20 秒，出招限 30 秒，30 回合平手。未开战或退出不奖经验。

### 迷糊豆郊游日记（第 569 批）

- GET /api/bean-story 读取当前角色的 profile 与 bean。bean 包含 account、server、scene、step、marks、claw、revision、ticket、claimed、keys。step 从 0 到 5，依次是绿洲找豆、妞妞小庄、BOX 乐园画妆、游戏大棚下爪、安慰、尾声。claimed 和 keys 取自 dream_maps，分别表示是否领过和剩余把数。读取手册不发奖。
- POST /api/bean-story/action 只收 requestId、ticket、action 及本步字段。field(plots) 选两株，picnic(bag) 找袋子，paint(spot,tool) 每个位置记一笔，comfort(gift) 收尾。服务端核对会话、实时位置、本人站台、进度和当步条件。bean_story 按账号与步骤唯一，重复请求只返回本人原收据，不改资料。没有单独的下爪、跳关或发钥匙指令。
- POST /api/arcade/action 在所有妆点完成后第一次受理新下爪时，将 caught 和进度写入同一个事务。已领当日水果的练习与空爪也算，旧收据重放不算。停留在安慰一步时 arcade.followRabbit 为 true。领钥匙、更新羊皮卷和写入尾声收据同成同败。旧谜题做了一半可直接接新故事，领过或已用过钥匙都不会补发。

### 好友赛车日光石（第 570 批）

- 沿用 /api/garage/pk。只在日光石当期的好友完赛收据内给本人返回 receipt.sunStone，含 year、start、end、itemId、amount、full、after。用 readyAt 判断日期，时间为毫秒。amount 为 0 或 1，after 是当场结算后的普通日光石数量，非实时背包总数。没有单独抽取或支付指令。既有完赛收据不追授。
- 服务器以本场编号和各自账号固定本机抽取结果。PK 完赛、两张私人收据、背包和任务在同一事务中落库。奖励用单件普通道具 12151，七大大只处理普通未堆叠记录。背包满且本场命中时 full 为 true 且 amount 为 0，允许两车正常结算。

### 迷路的地瓜（第 571 批）

- GET /api/farm?owner=好友账号 在相应时间向实际访客返回 viewerResources.yam，含 actor、owner、server、round、until、end、present、reconstructed。round、until 为本轮起止毫秒，end 为当日结束时间。相遇时另有个人 stock、stones、limit 和 quoteHash。主人农场快照不含访客的花粉。
- POST /api/farm/action 增加 yamStone。传 owner、server、round、kind、quantity、quoteHash、confirmed 为 true 和 UUID requestId。按当前会话、站点、好友关系、保存位置及实时房间校验，报价对应当轮的库存、空位和历史兑换笔数。花粉、普通物品 12151 和 farm_receipts 一次提交，返回 yamExchange 的 before、after、stonesBefore、stonesAfter 以及最新双端快照。断线后同一访客在原好友农场可用原单核对，跨轮不重复扣款或发奖。

### 菠菜的日光值兑换（第 572 批）

- GET /api/sun-ritual 和 POST /api/sun-ritual/action 需要本人已存位置和实时会话同在中央车站或巴拉布城东。返回 sunRitual 的本年点数、次数、普通日光石数、可领年度、帽子状态、最近收据、报价 ticket，以及个人背包和本机盒晶账。场景、站点、会话、库存、年度和进度绑定。年度按北京时间划分，兑换时段同日光石出现周。
- 写入须带 ticket、requestId、confirmed 为 true。action 为 gift 时 gift 取 spirit 或 guard。bundle 另传 currency 为 crystals、price 为 79、expectedBalance、walletRevision。claim 无额外参数。仅消费普通 12151 单件，跳过堆叠、月光石和其他类型。超值礼包使用现有盒晶支付接口与精灵手孵蛋仓位。支付、物品、蛋、药、背包和 sun_ritual_receipts 单次事务提交。
- 原单恢复返回相同 receipt 与当前进度，replayed 为 true。达到 1,000 点后手动领帽，跨季保留资格。已领取、已持有数字编号或 sunbottle、摊位暂存或盒帽栏满时不会多发。

### 好友赛车英雄会（第 573 批）

- 本人 garage.meetEvent 在活动期提供赛历。好友赛完赛收据 heroFlowers 记录 itemId 60024、amount、day 和 start。原事务内按声望赛的 60023 实得计入。GET /api/garage/ranks 在 8 月 23 日至 9 月 12 日附加 heroMeet。daily 和 overall 各含本服匿名前十与 personal，只汇总双方身份、冲线、模式、奖量都能核对的历史单据。无凭据的旧赛不补记。
- 北京时间 [6,18) 点比赛，[18,24) 点领当天福利。比赛最后一天之后一周只看总榜。还有当天待处理的有效比赛时，status 为 settling。ready 后 POST /api/garage/action 提交 claimEvening、day、rankServer、rank、points 和 confirmed 为 true。必须在本人车库，核对当日名次后同步写车库、升级结果和 garage_evening_gifts。资源装不下不发奖。
- 首次领取返回 evening、更新后的 heroMeet 和 replayed 为 false。当日跨站只领一次，原服原单重复确认只返回旧收据和最新状态，过期不新发。

### 好友赛总榜领奖（第 574 批）

- 9 月 6 日零点至 13 日零点前，GET /api/garage/ranks 的 heroMeet.finale 表示本人本服最终名次对应的奖帽。没有成绩、百名后、仍在结算、已在别服领过，分别返回 empty、locked、settling、elsewhere。可领、可更新、永久同款、暂存摊位和已领分别为 ready、renew、owned、reserved、claimed。
- 本人回自己车库向 POST /api/garage/action 提交 action 为 claimMeetHat、start、rankServer、hat、rank、points、confirmed 为 true。订单先查 garage_meet_hats 的 account 与 start，同参重放只返回原 meetHat，另服和换款不能重领。仅在窗口内且没有影响总榜的待结算比赛时发新帽。按本服全部有效收据重算，榜单前十与第十一至一百名分别对应 10261 和 10260。
- 与独立周榜共用限时装备校验和入包规则，均保留 garage-hero-v1 标记。衣着不自动切换，不覆盖永久同款，不缩短已有期限，不叠加。原单、背包和本人档案在同一事务提交。

### 精灵同班上课（第 575 批）

- GET /api/spirits/classroom 的 classroom.group 提供 courses、rooms、desks、protection、同服 rows、本人的 mine 与 last。其他玩家的座位使用公开票号，省略账号、精灵实例与私人课单。下课时公共座位到期，个人课单留到处理为止。
- POST /api/spirits/classroom/action 沿用版本 1、requestId 与 confirmed。takeSeat 传 subject、room、desk、instanceId、expectedXp、opensAt 及 stance（attack 或 heal）。challengeSeat 还要传 occupant 匹配对手当次座位票号。保护届满且本节能在闭馆前结束才可挑战。按速度先后行动，同速守方先，回血优先者在半血以下或正好半血时优先治疗。最多 30 步，只有挑战方击倒对手才能接座。比试不消耗实际体力和魔力，不计入运动会。
- leaveSeat 与 finishSeat 传本人的 lessonId，切服后可处理原课单。spirit_class_seats、双方 spirit_state 中的课堂状态和 spirit_class_orders 收据随事务一起提交。保护期、原课单、精灵占用或票号不符均不换座。重放同一订单不再次结算。

### 精灵小屋离线锻炼（第 576 批）

- GET /api/spirits/gym 要求会话在线且在本人精灵小屋，返回 profile、serverTime 和 gym。plans 是可选时长及经验，limit 是同时锻炼的上限，active 为独立的坐垫及到期时刻。精灵小屋读回自己的进度，访客仍通过原有展台查看公开形象。
- POST /api/spirits/gym/action 共用 version 1、server、requestId 和 confirmed。start 传 slot、minutes、instanceId、expectedXp、location、following、preferred。按实例核对位置、经验、首选、跟随与忙碌状态。进入 storage，在 spirit_state.training 中新增 kind 为 gym 的任务。共享精灵占用和自愿陪练，旧版 finishTraining 不能结算锻炼单。
- recall 与 finish 均传 workoutId。前者只允许到期前使用且经验为零，到点后只可用后者。切站后在本人小屋可以按原单操作。密使资格结束仍保留已开的任务，领取前继续占位。锻炼状态、精灵档案和 spirit_gym_orders 回执在同一事务写入，重试同单只回原回执和当前状态。

### 精灵锻炼道具（第 577 批）

- 试炼之塔胜利的 fight.reward.gymDrop 与精灵寻宝 round.gymDrop 在原结算事务发放。source 为 tower 或 treasure，id 分别对应 fightId 或 round.id，记录时间和发放前后数量。寻宝复用每日首次命中资格，重看旧收据不补发。药品与分榜独立。
- GET /api/spirits/gym 增加 gym.items.quantity 和 lastDrop，已有的锻炼单缺少 uses 按零处理。POST /api/spirits/gym/action 的 boost 沿用本人小屋、同站台和原单校验，另传 workoutId、quantity、uses、readyAt。核对单号、当前库存、使用次数和时间，扣一个道具并更新该精灵的 readyAt、uses、lastBoostAt。其他坐垫不变。
- 回执 item 含 before、after、previous 和实际缩短的毫秒 saved。到点、零库存、过期报价、超过五次或写入失败不扣道具。同一 requestId 重试查回原单。加速至到点也要调用 finish 才发经验。

### 暑假作业手册（第 578 批）

- GET /api/homework 按当前登录角色返回 profile、serverTime 和 story。story 带 book、account、server、scene、revision、journal、done、readyAt、ticket。ticket 关联角色、会话、所在站台、地图和页次。记录只保留动作、选择和时间供回看。
- POST /api/homework/action 只收 action、choice、ticket、requestId。妞妞小庄 invite，农舍三次 sort，小庄 track、wand、decoy，农舍三次 supper。三份兔印作业和三道餐点各组内可换顺序，分别去重。decoy 的确认时间加 3500 毫秒前不能记 supper。每步检查当前在线房间、场景和进度，在事务内写入 school_story_steps。每人每册的页次与请求号各自唯一。同站同图核对原单会返回原 receipt、replayed 和最新进度，不再记一笔。
- 页面核对顺序、动作、时间、当前角色与回执，出错时重读或核对原单，不采纳无关背包状态。手册跳转只接受当前内页发给父页的同源请求，并核对人物、站台、地图与目的地。

### 奇怪的教师节礼物（第 579 批）

- GET /api/teachers-day 和 POST /api/teachers-day/action 使用开学手册的读写格式。book 固定为 teachers-day，和 homework 分册保存。ticket 按册和当前登录位置签发，两册可使用同名请求号，票据和回执不能串用。
- 在 2 两次 train，volcano 依次 open、identify，5 的 dance 依次为 left、hop、right。到 raceTrack 用 signal 选松鼠，fetch 选画像。等到 readyAt 后回 2 做三次 present。两件训练物和三件礼物各自可换顺序。fetch 写入时间加 4200 毫秒为最早摆礼时间。丢回复、重开和再次取同一回执不重新计时。
- 返回十二步时仅开放线索回看、取画回放和重读。回放不写流水。未携带当前角色、站台和位置的换图请求不受理。

### 蚂蚁商城运动八折（第 580 批）

- 白蚁窝的 GET /api/island 增加 sportsHats，报价含 id、name、currency、listPrice、price、points、owned、listed、ticket 和 expiresAt。现有双子、王子和清凉柜的币种为 crystals，运动柜为 coins。运动帽没有结束倒计时。
- POST /api/island/action 沿用 ant-hat，服务器按款式校验币种。运动柜票据关联本人、站台、编号、折后价、持有或寄售状态及当前盒币。事务中检查在线房间、背包与余额，扣盒币、写入帽子、通知购物任务并存下收据，任一步出错全部回滚。payment.kind 为 antHatCoins，保留原始请求号、实付和前后余额。盒晶柜仍走原有盒晶流水。
- 同号原单只返回既有结果，换款或换价不能复用。客户端交叉核对报价、币种、流水和背包，再允许定位本人已持有的盒帽。交易中的同款不能重购。

### 蚂蚁商城开学季（第 581 批）

- 白蚁窝 GET /api/island 增加 schoolHats 和本次报价的毫秒时间 antQuotedAt。每年按 UTC+8 在 8 月 23 日零点起、30 日零点前给这五款八折，expiresAt 为该年 30 日零点，其余时间按平日价且为 null。运动八折、王子、星座与清凉系列仍独立报价。
- POST /api/island/action 的 ant-hat 仍由服务端核算。跨过起止时间再拿旧票首购会得到 ISLAND_QUOTE，重新读取确认后才能扣款。完成过的原请求仍可核对旧收据，同时返回新报价。开学季与社区商城共用 10168 的背包、试戴和寄售身份，不覆盖社区商城价。
- 客户端同时核对五行的顺序、标价、实付、币种和截止时间。票价失效和查到已付款的旧单分别处理，重开柜台只给持有的商品显示试戴。

### 蚂蚁商城女孩系列（第 582 批）

- 白蚁窝 GET /api/island 返回 girlsHats。以 antQuotedAt 为准，北京时间 8 月 16 日零点至 23 日零点前共五款八折，紧接开学季。10016 的 currency 为 crystals，另四款为 coins。每款的 ticket 绑定对应钱包，含优惠截止时间，非活动期 expiresAt 为 null。
- POST /api/island/action 的 ant-hat 沿用钱包各自的扣款与去重。社区商城和蚂蚁商城对黑妞妞共用持有、寄售与装备信息，普通商城仍报 199 盒晶。10016 没有积分奖励，客户端核对该笔 shopPurchase 时要求没有 mallPointsAwarded，其他带星商品仍须匹配奖励数。重查按原票和原钱包版本核账，回包同时显示新报价。

### 小交警四地岗位和工资（第 583 批）

- 同站同图的 WebSocket 消息 type 为 traffic，沿用 watch、serve、ask、point、practice、choose 等操作。指路台与普通 duty 分开。支持 1、5、7 和 dinosaur，各取本地四张预设牌。恐龙岛把自己的岗位资格放在 duty.island，班次到两分钟或密使资格截止中较早的一刻结束。交班、摘旗、换房或断线会清空当班的问路条和练习。写资格前再次核对所在场景、站台、小红旗和密使资格。
- GET /api/medals 对持旗角色返回 wall.trafficPay。day 是北京时间日期，level 是盒龄，status 为 waiting、ready 或 paid。post 记录首次达标地点。在允许领薪的四处岗位，待领状态才有当日 ticket。traffic_credit 保留勋章资格。traffic_pay 按角色和日期唯一，满 16 岁后实际完成的值班才写入，换岗、换站和再答均不累加。
- POST /api/medals/action 传 action 为 wage、id 为 10035、day、ticket、requestId。报价绑定本人、当天、达标记录、当前站台、场景和随身余额。收据与增加 300 盒币同一事务。换日后旧报价不可首次入账。已付款的原请求可在原领薪地和站台核对，重放返回原收据以及最新荣誉墙与余额。

### 蚂蚁商城五色彩灯（第 584 批）

- GET /api/island 仅在白蚁窝增加 lightHats。顺序为 10091 至 10087，原价各 400 盒币。按 antQuotedAt，北京时间每年 7 月 5 日零点起至 12 日零点前八折，expiresAt 为当年 12 日零点对应的毫秒时间戳。活动外回到原价，expiresAt 为 null。七日档期使用各柜台自己的月、日，酷酷王子、运动、女孩和开学柜仍各自核价。
- POST /api/island/action 使用 ant-hat、currency 为 coins 和当前票据。跨档期不能首次确认旧报价。已提交的请求按原单核对，同时返回新档期报价。寄售保留原持有名额，卖出后重查原单不会再发货。

### 精灵商城的小绿芽赠蛋（第 585 批）

- GET /api/spirits/shop 的 shop.sprout 包含 id、until、starter、space、claim、waiting。starter 为真表示需先领初始精灵，waiting 表示原单对应的蛋还在孵化箱。蛋孵出后原单仍保留，按实例跟随、进化、换造型和参战。
- POST /api/spirits/shop/action 接受 action 为 sproutEgg 的 version、server、until、confirmed 和 requestId。首次须在本人小屋确认本人的有效体验及到期时间，已领初始蛋且仓库有空位。写入手孵蛋和 spirit_shop_purchases 收据在同一事务内，按账号对该类收据设唯一索引。体验到期后同站重查原单仍可返回最新状态，不扣款也不补发。药品、小书虫蛋及夏日赠礼各保留独立记录。

### 森林教室的搭配家具（第 586 批）

- GET /api/life/catalog 在 furniture 末尾增加 local-forest-hippo、local-forest-dragonfly 和 local-forest-desk。均按盒币核价，previewDurationLabel 标明本机价。墙面 local-forest 仍放在 themes，限时和盒晶结算规则不变。
- POST /api/home/action 沿用 checkout、place、move、store。POST /api/home/gift 沿用 checkoutGift。红蜻蜓的最低锚点纵坐标为 98，其他两件为 260。三件使用独立的本机编号，既不替代样板房图纸，也不占寄售商品编号。

### 帮助中心故事练习（第 587 批）

- GET /api/help-desk 返回 help-desk 册的 story、serverTime 和 profile。POST /api/help-desk/action 共用 school_story_steps，使用 action、choice、ticket、requestId。按角色、册名和进度记账，核对会话、所在站点及场景。原票重试可取回原回执。只收练习选项，没有文本及图片上传接口。
- 在场景 6 分别选 teacher 和 miss，再在 square 找 doudou。townHall 依次选择 lost、hat、square，以 attach 或 plain 提交。readyAt 为提交时刻加 5200 毫秒，到时可选 open。回 square 选 match，场景 1 选 question，场景 4 各选一次 number、picture。回复和物品均为情节，不修改背包与余额。

### 绿色小能手（第 588 批）

- GET /api/farm 的本人视图增加 farm.green。active 标记当前能否收集，leaves 最多 3 片，redeemed 为兑换时刻或 null。hatId 为按旧说明推定的 10368，inferred 为 true。GET /api/farm?owner=好友 不返回对方集叶卡。
- 活动中收获 22000043 时，未集齐的角色须在本人的实时农场并带上 plot、cropId 和 plantedAt。greenLeaf 与 harvest 共同写入 farm_receipts，按主人、田号、播种时刻取回原单。不追记历史收成。季末已领的叶子继续保留。
- POST /api/farm/action 新动作 greenHat 只收 server、cropId、quantity、confirmed 和 requestId，作物编号 22000043，数量 3，须明确确认。兑换收据、叶子状态与背包入帽同时提交。原站点按原请求号可重读，其他请求不能重复兑换。

### 抱抱熊休闲样板房（第 589 批）

- GET /api/home/model-set 省略 modelId 或传 32000011 仍读蘑菇洗手间。传 32000018 读玩具总动员，版本 bear-playroom-20130531-v1。拒绝重复参数和其他查询字段。模型目录里 30010198 的 rewardId 为 31000009，30010196 为 31000010，已有每日记录优先。
- POST /api/home/action 的 craftSet 共用原有字段。新配方依次扣汽车嘟嘟 25、点子草 35、抱抱熊 25、棉花 50、七彩小丑 48、竹材 48、转转扇 28、七彩油漆桶 10、蜗牛卷尺 4。服务器校验房间、站台、配方版本、四个仓位、已有家具和当前周次，整笔提交为一张订单。重复确认号只能取回同一套、同一版本、原站原房间原周的记录。
- 绒绒抱抱熊 30010196、小丑泡泡池 30010198、熊熊躺椅沙发 30010202、汽车嘟嘟 30010194 各一件。参赛且在第一季打造时段按四件分计，总计 54 条活力丝带。核对记录与摆放不再加分。

### 推推勋章与私人梦境（第 590 批）

- GET /api/tuitui 读取当前会话本人的勋章册。tuitui 内有 account、server、badges。dream 的 version 从 0 开始，首次记录 earnedAt，查收后有 readAt。只有当前仍保留梦境时读到 text。接口不接受查询参数。
- POST /api/tuitui/action 需要 action、badge、owner、server、version、requestId、confirmed。post 另需 text，清理首尾空白、规范化后限 1–40 个字，read 将通知标为已读，forget 清除原文。必须与当前实时会话、站台及版本一致。写入失败整笔回退，原请求重放只查原收据，已清除的旧文不能以同号重新发布。
- tuitui_badges 按本人和勋章分开保存，tuitui_actions 的收据仅记动作和结果，原文不写入收据或用户资料。独立于面包、公开话题、勋章排行及其他玩家的会话。

### 推推头像（第 591 批）

- GET /api/tuitui 增加 face 条目，使用自己的 version、earnedAt 和 readAt。头像存在时返回 pixels，只有本人登录后的勋章册读取。GET /api/camera 可取当前装扮，取景和预览不发送拍摄请求。
- POST /api/tuitui/action 的 photo 只允许 badge 为 face，除原公共字段外只收 pixels。按行存储 60 × 60 的 RGB 像素，10,800 字节编码为 14,400 个 Base64 字符。无文件、地址或媒体头。客户端按像素绘制，原图在本机浏览器选取。只有预览后的确认操作可以保存。
- 首次保存发勋章，替换需核对当前版本，read、forget 只作用于指定勋章。旧图被替换或清除后，原请求号不可再写回旧图。收据不留图片。

### 三国面具与隐卫加成（第 592 批）

- 白蚁窝的 GET /api/island 增加 maskHats，顺序为 diaochan、zhenji。各自报价使用 antQuotedAt 所在的北京日期，5 月 17 日零点起至次日零点前九折，其余时段原价。POST /api/island/action 继续使用 ant-hat 与 coins。原收据可跨日核对，新的确认需要当前有效报价，扣盒币不发商城积分。
- 昆塔资料和战斗快照在穿戴生效时返回 capMask 名称，stats.bonus 已含一次加成。开战时以本人存档的 outfit.hat、inventory.caps 与 loadout.mask 核算，背包内的面具不会创建 kunta_items 实例。独立面具的耐久、升星、五行仍走原有规则。

### 昆塔战报的盒帽显示（第 593 批）

- 训练营把可选 capMask 放入 battle.combat。道场切磋的 sparring.me 和 sparring.enemy，擂台的 fight.me 和 fight.enemy 在实际生效时各带 capMask。塔战、副本和联机战读取已有开战快照。只在有对应名称时渲染本地正面图，图像路径由客户端固定映射。
- 旧战报缺字段时走原形象或独立面具。名片不增加独立面具实例。战斗输入、收据校验、发奖和分数规则不变。

### 蚂蚁商城群英柜（第 594 批）

- 白蚁窝的 island 响应新增 heroHats，顺序为 liubei、zhugeliang、simayi、xiahouyuan、zhoutai。它和 maskHats 每项均返回 bonuses.stamina、strength、agility，按背包实际穿戴和隐卫独立装备校验。
- 两柜共用原 ant-hat 购买流程。有效密使体验下，七款均为 8000 盒币，expiresAt 对齐双子座。体验结束再按当前日期报价，只有貂蝉与甄姬在 5 月 17 日为 9000。柜台不接收客户端属性、期限或折后倍率。到期前未确认的旧价重新询价，已结算的请求号按原收据核对。

### 推推奥运话题（第 595 批）

- GET /api/tuitui/sports 从当前会话的争霸赛看板读取 scoreTopics。本周、上周各五题，按 41452、41454、41446、41904、41906 排列。draft 为当事人的最新赛绩，card 为本人最后确认的公开版本，others 最多九张，仅含 team、marks。41452 使用第一季三项分数、三项个人排名、三项已领单场盒晶。41454 使用已领三项单场盒晶、转盘数量和冠军礼领取标记。其余依次为三项快乐之心、三项团结圈圈和第三季三个单项名次。0 名表示未上榜。
- POST /api/tuitui/sports/action 仅接收 action、owner、server、topic、week、version、quote、confirmed、requestId。share 重新核对当前成绩和预览，remove 的 quote 为空字符串。确认后替换或撤回当事人同周同题唯一的卡，版本递增，事务内保存收据。原单重放仅回查收据和最新看板，不会重新发布。跨周允许上周，超出范围的卡不展示。推推勋章、梦境、头像和面包墙仍走各自的接口。

### 中央车站五彩环纪念家具（第 596 批）

- GET /api/sports 的 sports.closing 返回北京时间零点毫秒值 day、8 月 16 至 20 日标记 original、是否已在车站领取过 started、当日物品 today 和第一件缺少的物品 next。后两项没有对应家具时为 null。生活目录保留 souvenirs 的三个旧编号，stationSouvenirs 增加 30020004、30020005，均使用永久纪念家具规则。
- POST /api/sports/action 的 souvenir 接收 ticket、day、item、confirmed 为 true、requestId。以本人会话所在车站和仓库为准。gala_station_receipts 各自按账号与日期、物品、请求号去重。入仓和收据同事务，重放原单可跨日核对收据并返回当前状态。其他站台共享当日名额。报名、冠军礼和单场奖不能借用该单。
- GET /api/summer 的 summer.books.gala.stationOnly 在原活动日期或已有车站记录时为 true。此时广场不可新领整套，旧单原样返回。无额外盒币、盒晶或积分变动。

### 中央车站欢乐游戏帽（第 597 批）

- GET /api/station-game-hat 和 POST /api/station-game-hat/action 沿用五角星帽的 start、claim、confirmed、requestId、ticket、windowStart。station.event 区分 station-game-hat 和 station-basket，票据绑定活动、本人、登录、站台和场次。只在中央车站本人在线时办理。每年北京时间 6 月 2 日 16 时整起，16 时 10 分关闭。个人重温每天最多开启一次，每人总共只能领取一次。
- station_game_hats 单独保存六月的场次和原单。新领写入 10213，标记 game-hat-v1，禁止摆摊。旧 10213 或 happy_game 只记录原编号和 changed 为 false，不复制、不强制换装。原请求可跨过截止时间核对。八一五角星帽与七月密使体验仍读写各自的表。

### 蚂蚁商城五月专场（第 598 批）

- GET /api/island 在白蚁窝追加 mayHats。按顺序为 10163、huangzhong、10083、taishici、10105。5 月 28 日的刘备从 heroHats 复用 liubei。两场各三款均按北京时间 19 时至 20 时限时，antQuotedAt 为报价时间，expiresAt 为有效优惠截止时间。长鼻子大象保留 listPrice 199，先取当时应付的折扣，再对原价取整。
- POST /api/island/action 仍使用 ant-hat。已有帽子、市场寄售、余额、当前站台、优惠任一改变都需核对当前报价。六折时持有体验的角色也按原价乘 0.6，其他未参加专场的三国面具仍按原规则。已有岛屿收据和盒晶流水照常使用，同一请求号可在活动后查原单。
- huangzhong 和 taishici 是本地背包编号。隐卫已有装备面具时以装备为准，不给道具栏增加一件装备，历史战报不追溯修改。

### 蚂蚁商城公主装备（第 599 批）

- GET /api/island 在白蚁窝返回 princess 和 wand。前者与其他盒帽一样由 ant-hat 结算，item 为 10244。后者包含 id、name、price、currency、count、ticket，绑定账号、站台、盒币和现有数量。两者分别使用盒晶和盒币。
- POST /api/island/action 追加 ant-wand。只接受 item 为 princessWand，currency 为 coins，price 为当前单价，携带 scene、server、ticket、confirmed 和 requestId，每次一支。复用 buyMagic 的扣款、任务和叠放，原始 payment、前后余额与前后支数随岛屿收据在同一事务保存，外层不重复写回旧角色。
- 核对原单会返回原有扣款记录和当前背包。其他请求拿社区购买的订单号不能再结算。柜台只能从白蚁窝跳到当前角色已持有的公主魔法棒，使用仍由原场景魔法流程检查目标和消耗。

### 六一礼物城堡（第 600 批）

- GET /api/gift-castle 仅限当前会话的中央车站。返回 profile、serverTime、boxCrystals 和 castle。mode 为 annual、replay 或 ready，start 表示本轮第一天。days 含本轮七个北京时间自然日的免费和加领次数，未开启时为空。trialEnd、limit、free、left、paid 分别表示密使体验到期、免费上限、今日已免费领取、剩余免费机会、今日加领数。stock 标明本地可选道具、原商城盒币价和背包数量。
- POST /api/gift-castle/action 必须携带当前 dayStart、ticket、confirmed 为 true、独立 requestId、action、item、price。start 为开启重温，item 为 null，price 为 0。claim 是免费领取一件，price 为 0。extra 仅在免费用完时可用，price 必须是 8，确认后即扣 8 盒晶并领取所选道具。钱包按 giftCastle 渠道单独记账，不加商城积分。只有实际新领到礼物才把收据的 changed 设为 true 并通知角色更新，重发不重复通知。
- gift_castle_receipts 按账号、日期、类型和序号分开保存。请求编号兼容 32 位和带连字符的格式，规范化后唯一。新操作重查当前站台、会话、日期、密使、免费次数、钱包和道具数量。同号原单只返回历史收据和当前状态，不重放库存或余额。背包、钱包、收据共用一个事务，房间不符、超出容量、调整时钟使收据落在未来或写入失败都不会结算新礼物。

### 六一话题（第 601 批）

- GET /api/tuitui/family 需当前会话已进入站台，返回 family。本期为 current，当前查看的轮次为 period（北京时间起始零点的毫秒数）。end 为第八天零点，finished 为实际公布时间。dates 含本期、最近三期已公布的榜单和自己参与的历期。entries 仅本人可见。feed 只含本轮编号、审核后的两段正文和投稿时间。winners 只含名次、编号和有效条数。result 为本人公布后的结果。
- POST /api/tuitui/family/action 的 read 仅收 period、page 和 action。写操作须带 owner、server、period、confirmed 为 true 和本次 requestId。post 另需 publish 为 true 及 tactic、reason。withdraw 另需本人的稿件 id。claim 将两种奖励一次结算。只有成功领取才改变角色。请求重发只查原收据，写入事务覆盖排名领奖标记、角色和收据。收据不含投稿文字。撤回删去两格正文及判重键，已公布结果独立保留。
- 评审只在本机命令行运行。用 `node scripts/review-family-topic.mjs 存档路径 list` 查看未公布轮次、匿名编号、状态和稿件 id。把 list 换成 `preview 稿件id 新文件.txt` 在站点目录外单独查阅，文件仅当前用户可读写，请在审完后清理本机预览。通过用 `approve 稿件id`，优秀用 `excellent 稿件id`，违规用 `reject 稿件id`。退回会清除该稿文字并取消作者本轮资格。全部评审完且已截稿后，用 `publish 轮次毫秒数` 公布。没有网页评审入口。

### 春日背景（第 602 批）

- GET /api/life/catalog 的墙面增加 30010093 活力森林和 30010012 欢乐草莓园。三款的 source.itemId 对应原目录，春意浓浓继续用 local-spring 下单。两款新商品 source.priceRecovered 和 source.durationRecovered 为 false，source.artReconstructed 为 true。每份本机暂按 1000 盒币、从购买起 30 天计，不提供续期。
- 试搭只读样板房和商品目录。实际购买继续 POST /api/home/action，buyTheme 用 itemId、quantity 和 requestId，丢回包沿用原单。equipTheme 按自己的 instanceId 与 room 分配。原有持有上限、一个副本只放一格、访客只读、首次使用和到期处理继续生效。

### 萌小家装扮大赛（第 603 批）

- GET /api/home/fair/cute 在自己已连线的格子屋内读展册，可带 period（北京时间开赛零点的毫秒数）和从 1 起的 page。cute.current 为本期，period 为所选期，dates 列出可查看的期次，due 为仍可领奖的期次。entries 每页四件，双向屏蔽先于计数及分页。未公布时只给出待评状态，退回会清除图稿。
- POST /api/home/fair/cute/action 接受 action、period、ticket、requestId，另带 submit 用的 confirm=true 或 withdraw、claim 用的 number。票据关联会话、站台、锁门、家具、期次和参赛记录。重查沿用原单。旧单不重挂已撤作品。领奖事务同时写入盒币、盒帽或隐卫装备、参赛记录和收据。客户端核对原操作、期次、作品号与本人资料再接收奖励。未登记的铅笔入账不代替隐卫登记。
- 本机评审先在游戏「格子屋 → 装扮赛 → 萌小家大赛」选择期次，点编号放大看布置。以下命令只用于选定的本机存档，在仓库根目录执行。DB 指向实际使用的本地 SQLite 文件，NUMBER 为展册作品号，PERIOD 为 list 第一列的整数。评审不提供网页写入口。
  1. `node scripts/review-cute-home.mjs "$DB" list` 列出尚未公布的轮次、编号和当前评定。
  2. 截稿后逐件评选。`node scripts/review-cute-home.mjs "$DB" first "$NUMBER"` 评为一等。二等、三等和合规参与分别用 second、third、participant。公布前可以重新评定。仅对不合规作品用 reject，立即清图并取消本轮资格，不能恢复。
  3. 全部评完复查 list，再用 `node scripts/review-cute-home.mjs "$DB" publish "$PERIOD"` 公布该轮。公布后评定固定。玩家点刷新，选相应期次领取。锁门或撤下图稿不再影响已公布的领奖记录。

### 中央车站恐龙宝宝（第 604 批）

- GET /api/station-dino 和 POST /api/station-dino/action 采用限时盒帽篮的 station、receipt、replayed 结构。在线角色需在中央车站，票据绑定角色、登录、站台、活动、状态和开始时间。station.event 为 station-dino。每年北京时间 10 月 13 日零点起连续 48 小时共用同一场，14 日不重置。周年时间优先于重温。
- POST 只接受 action、confirmed=true、requestId、ticket、windowStart。start 在场外使用空开始时间，确认后获得 48 小时个人重温。claim 提交当前场次开始的毫秒数，结束时刻起旧场次失效。跨场核对原单仍须匹配原动作、票据和开始时间。station_dinos 与八一、六月和七月活动分别记账。
- 首次领取写入 10266（恐龙宝宝、0、Infinity、dino-baby-v1），保留穿戴，不扣款。已有该编号沿用原记录，changed 为 false。konglong 可同时保有。寄售占用、背包已满和更新暂停时不消耗未领资格。

### 城东萌萌种子（第 605 批）

- GET /api/east-seeds 只允许已登录并在线的城东本人调用。返回 profile、serverTime 和 seeds。day、onlineMs 来自现有 online_gift_days，goal 为 600000 毫秒，查询不增加在线时长。annual 表示 10 月 11 日到 17 日，localContents 标明奖品组合为本机规则。items 列明种子、等级、数量和现有小图。
- POST /api/east-seeds/action 只接受 action=claim、confirmed=true、day、ticket 和 requestId。先校验角色、场景和站台，再检查当前日期、登录和在线时长。east_seed_packs 以角色为主键保存收据。五种种子在同一事务内检查容量，一次保存到 farms，不占用在线礼包的领取记录，不修改角色的穿戴、余额或花粉。
- 同一请求跨日或换站回城东后可核对原单，返回 receipt 和 replayed。其他角色不能借用凭据，已领后不能使用新请求再领。改写暂停时只允许查原单。

### 蚂蚁商城十月星座帽（第 606 批）

- 白蚁窝 GET /api/island 继续返回 gemini，另有 otherStars 七项，按 10236、10238、10240、10246、10252、10259、10264 排列。首三项之后插入 10243 双子座，共用同一商品、背包和购买记录。antTrialUntil 表示真实密使体验截止时间，未生效为 null。不能靠双子座 expiresAt 推断三国面具的密使优惠。
- POST /api/island/action 沿用 ant-hat，带 item、currency、price、ticket、scene、server、confirmed 和 requestId。服务端校验本次报价及持有和寄售状态。活动期按北京时间 10 月 18 日零时失效，切换时旧报价即便同价也不能新购。由原有商城账本和岛上收据记录支付及积分。断线后原请求可查回当时的支付结果，另附当前柜台状态。

### 车站每日送家具（第 607 批）

- GET /api/station-sweet 返回在线角色的 profile、serverTime 和 sweet。仅在中央车站本人当前会话使用。items 含普通家具编号、名称、图片、持有数和领取日。today 和 ticket 指向本日可领款，是否可领取看 canClaim。trialUntil、box 和 boxTicket 单列密使礼盒。annual 区分十月活动周与重温，localContents 明示本机搭配。
- POST /api/station-sweet/action 只收 action（daily 或 box）、day、item、ticket、confirmed=true 和 requestId。日期、物品和资格由服务器按北京时间复核。station_sweet_gifts 按角色分别约束每日同类领取、每款和请求编号。奖品写入和收据同一事务提交，失败不占名额。断线后在车站可用原请求找回 receipt 和当前状态，replayed 为 true，不重复发。改写暂停时仍可回查。
- GET /api/life/catalog 通过 sweetVanity 返回甜心梳妆台。主人可以摆放、挪动或收回，不能从商店购买、转赠、出售或寄售。普通七款沿用原家具规则。活动奖励不计购买任务。

### 画室十月涂鸦赛（第 608 批）

- 复用画室的 POST /api/paint/action。princessRules 返回 serverTime 以及 contest 的 start、end（不含）、awardsAt、next、annual、marker、station、coins、prop、quantity 和 localAmounts。使用 submit 送原有内容、requestId、forReview=true，另带 topic=princess、period=start 和 marker=【参赛】。提交成功才写入 studio_princess。普通投稿不自动参赛。原请求可重试，同一画稿不跨专题重复投稿。
- list 可按 topic=princess 筛选。view 和清单里的参赛画附有 contest。颁奖时间前不会公开评选结果，公布后可见 won，只有作者本人能看到获奖作品的 claimed。沿用私稿、退稿、拉黑与撤回限制。撤回或退回时取消未领资格，已领记录继续保留。
- 本机用 node scripts/review-studio.mjs 隔离库路径 后接 list、preview 编号 新文件路径、approve 编号或 reject 编号。截稿后用 princess-list 看可评的画，再用 princess-award 编号指定获奖作品。不通过网页提供评奖或审核操作。
- 作者在 33 号站台画室发 claimPrincess，带 id、period 和 confirmed=true。核验作品、场次、颁奖时间、作者、站台、空间与余额后，studio_princess_awards 的收据和角色物品在同一事务内保存。按角色和期次核对重复领取。返回 work、profile、receipt 和 replayed。重试只回查原收据，不把已经用过的魔法棒补回来。

### 蚂蚁商城十月上新（第 609 批）

- 白蚁窝本人的 GET /api/island 和同场结算增加 octoberHats。顺序为 10268 天蝎座、10270 大灰狼帽、10269 猎人帽。晶价和积分沿用现有两款，猎人帽使用 coins。三款与 otherStars 分开，不套用十月星座帽八折或密使折扣。猎人帽和剧场角色 10221 不通用。
- POST /api/island/action 继续用 ant-hat，每款各自报价并核对 ticket、price、currency、server、scene、item、confirmed 和 requestId。天蝎座和大灰狼帽在普通商城购买后，白蚁窝直接显示试戴，反向也拦截重复购买。猎人帽走原盒币扣款和库存事务，收据与商城积分分开。已寄售时不允许重买，原请求可查回。

### 幽灵派对与每日玉米（第 610 批）

- GET /api/ghost-party 的 party.recipes 在三种旧收成后增加 22000010 玉米，本机一份 2 根。party.corn 的 id、quantity 是赠送的普通种子和份量，day、first 为北京时间当天和本期 10 月 18 日的日序，days 为已领取天数，today、annual、canClaim 分别表示当天已领、正逢十月专场、可领取。
- POST /api/ghost-party/action 的 corn 要求 id 为字符串 22000010、confirmed 为 true，另带 ticket 和 requestId。每天两地共用一次。复用原收据表，kind 为 corn，slot 为当日日序。入仓和收据在同一事务，receipt.quantity 为 10，另记 day、first 和领取后的 days。领种不改变角色资料或兑换券。满仓、未确认、场景或资格变化不记账，完成的原单可跨日重查。
- 交玉米用既有 give，传同一作物编号，服务端决定份数并从收成仓库扣除。去农场及定位已领的 10267 限当前角色、站台、地点和派对面板，不自动播种或换装。

### 推推「幸福是什么」（第 611 批）

- GET /api/tuitui/autumn 取当前秋季话题。返回 autumn，含角色、站台、话题、轮次及日期选项、本人编号与尚保留的投稿、退回次数、话题墙、公布结果及本人奖项和领取记录。时间为毫秒，北京时间计算。正文只在本人尚保留的投稿和通过审核的公开墙返回。公开墙每页 4 条，仅编号、提交时间和文字。
- POST /api/tuitui/autumn/action 必须传 topic 为 happy、period 为轮次起点。read 另传正整数 page。post、withdraw、claim 另传 owner、server、requestId、confirmed 为 true。post 传 text 和 publish 为 true，withdraw 传本人投稿 id。检查站台及当前角色，原请求凭同一收据号重查。领奖时只读已公布的结果，在同一事务里记领奖、背包及收据，返回 profile。10034 已有或寄售时 kept 为 true。16040 仅发放与使用，收据含 before、after。
- 本机执行 node scripts/review-autumn-topic.mjs <本机存档> list 列出轮次、编号、状态和投稿号。preview <投稿号> <网站外新文件.txt> 用于本机审阅。approve 或 reject 后接投稿号。截稿且审完后 publish happy/<轮次起点毫秒> <最佳作者编号> 公布一次。没有网页评选接口。

### 推推「如果我是发明家」（第 612 批）

- POST /api/tuitui/autumn/action 增加 current 动作，仅传 action 和 topic 即可选择 inventor 或 happy 的当前一期。原 GET 保持返回 happy。发明家话题复用 read、post、withdraw、claim，topic 为 inventor，period 为北京时间本期首日零点的毫秒数。保留待审与通过者每天最多三篇，在本期内按统一字符形式、大小写、空白、标点及符号去重。
- 本机 node scripts/review-autumn-topic.mjs <本机存档> list、preview、approve、reject 沿用原格式。截稿并审完后 publish inventor/<轮次起点毫秒> 一次性结榜，不接收指定人选。按天打乱候选作者，允许把已占名额的作者移至另一个符合条件的日期，尽量填满 14 名。篇数相同时按最后一篇的提交时间、入库顺序决定。原 happy 的评选与结果格式仍可读取。
- autumn.winners 记篇数最多者的编号。draws 按日期列出 day（1 至 14）、number，未抽出的日子不占位置。result.total 是结榜时的篇数，prize.kind 为 invention，id 为 10109 或 null，day 是中奖日或 null，coins 是应加盒币。领取同时核对名单、背包、寄售和余额，盒币、盒帽、claim 及收据在同一事务写入。before、after 是原领取前后的盒币，kept 表示同帽已有。领取不会直接换装。

### 感恩盒帽的收稿与投票（第 613 批）

- POST /api/paint/action 新增 thanksRules，返回 serverTime、round。start、end、resultsAt、hatAt、next 分别是投稿起点、截稿、公布、原定发帽和下期起点的毫秒时间戳，annual 表示每年 10 月专场。submit 在原字段上增加 topic 为 thanks、period 为 start、hatName 为帽名。按原笔迹跨栏目查重，同一 requestId 与期次、帽名和笔迹绑定。
- list 可指定 topic 为 thanks，沿用 page 和 mine。view、withdraw 沿用原作品编号。参赛作品附 hatName 与 thanks，后者含日程、serverTime、votes 和本人选票状态 ballot。open、here、used 分别为本期尚未投、投给当前稿、已投本期其他稿。能否投票还要核对时间、审核、作者和双向屏蔽。
- voteThanks 只收 id、period、confirmed 为 true。按作者以外的投票人和期次限制一票。成功返回 work、receipt（id、period、votedAt）及 replayed。重复投同一稿查原票，投其他稿不允许。仅本机审阅脚本的 list、preview、approve、reject 处理投稿，预览包括校验过的帽名。奥运和十月的评奖指令不能用于感恩盒帽。

### 感恩盒帽获奖与领取（第 614 批）

- POST /api/paint/action 的 list 仅在 topic 为 thanks 且 mine 为 false 时可附 honors 为 true，按期次倒序、名次升序返回可见的已公示画稿。每页至多 6 件。普通列表和 view 共用作品上的 thanks 字段。
- 公布前不返回奖级。公布后已展出的作品含 announced 为 true。未上榜的 place 为 null，获奖作品另有 place、grade、votes、coins、quantity。只有本人前三名的作品含 claimed。未领作品撤回或退回后不再可领，其他人的名次不受影响。
- claimThanks 要求 id、period 和 confirmed 为 true。在画室验证本人和原期后，将盒币、权杖和收据一同保存。返回 work、profile、replayed 及 receipt。收据含 id、period、place、grade、votes、coins、prop 为 scepter、quantity、claimedAt、station、coinsBefore、coinsAfter、owned。重试返回初次收据和当前档案，不补回已花的余额或已用的道具。

### 自创盒帽（第 615 批）

- 本人已公示且仍在展出的特等奖作品在 thanks 里另有 hatId。待领是 null，领取后是 thx_ 加 24 位小写十六进制字符。其他人看不到该作品的领取字段。原有 claimed 只指盒币与权杖。
- POST /api/paint/action 新增 claimThanksHat。填写 id、period、confirmed 为 true。本人在画室确认，服务端按原期 hatAt 判断，按作品保存一张收据，原子写入小图和背包。响应有 work、profile、replayed 和 receipt，收据含 id、period、place、hatId、station、claimedAt。新帽的背包标记为 thanks-v1，不可寄售。已领者撤回时同时返回当前 profile，仍佩戴原帽时会先摘下。撤回或退回会在原背包位置换成新的图样编号，原收据中的 hatId 只用于历史核对。重复撤回不再换号或摘帽。
- 登录后 GET /api/paint/hats/{hatId}.png 可取 248 × 192 透明 PNG。禁止附加参数，不允许缓存。不存在、撤稿、退回、双向屏蔽或全擦除时使用同一张纪念图。图片不附加画稿编号、账户、笔迹或领取信息。

### 爱心烛焰（第 616 批）

- 白蚁窝的岛屿状态增加 candle 报价，包含 10353「爱心烛焰」、币种 coins、价格及原价 100、积分 0、无到期时间、持有和寄售状态及 ticket。离开白蚁窝后不再提供此报价。
- POST /api/island/action 沿用 ant-hat。需要当前场景、站台、商品编号、币种、价格、报价票据、明确确认和新的 requestId。购买后以 receipt.payment 核对盒币扣款，重试原请求可查回原收据。与社区商城第三页共用同一顶，已有或寄售中的帽子不能再购。自创帽仍按独立的 thx_ 编号领取和佩戴。

### 我的 2012（第 617 批）

- POST /api/tuitui/autumn/action 的 topic 支持 year。用 current 打开本期，用 read 查看 period、page，post 需同时提交 text、publish=true 和原有明确确认字段。本人可用 withdraw 撤回。话题墙只有通过审核的内容和本期编号，未完赛、过期请求、切换站台、余额或物品达到上限时不发奖。重试相同请求可核对原单。
- 在本机用 scripts/review-autumn-topic.mjs 对隔离存档 list、preview、approve 或 reject，截稿且没有待审稿后用 publish year/轮次 编号,编号 公布结果。用半角逗号分隔，必须选出本期不同的合格编号，人数为 10 与合格人数中的较小值。按编号显示入选名单，结果不随之后的撤回变化。
- claim 沿用原有写操作确认。prize.kind 为 year，coins 为 2012。入选者 id 为 16010、quantity 为 30，其他作者为 null、0。before / after 和 cameras / camerasAfter 分别记录领取瞬间的盒币和照相机数量。重试可查回原收据，不改写后来拍照或消费后的实际库存。

### 我的 2012 涂鸦投稿（第 618 批）

- POST /api/tuitui/autumn/action 的 year 话题在 post 时二选一提交 text 或 drawingId。同一轮文字和涂鸦合计一篇。沿用 owner、server、period、requestId、confirmed=true、publish=true。选画沿用 /api/mood-bread/drawings，提交时重查本人画室原作、栏目、审核状态和笔迹。不得直接传入笔迹、示范画、待审画或他人的作品。
- 本人 entries 的涂鸦含 drawingId 和 drawing，text 为空串。话题墙 feed 只发 number、submitted、空串 text 和 drawing，收据不含原作编号、文字和笔迹。沿用文字稿和领奖请求原有的核对方式。投稿时仅把两条记录的关联存入 autumn_drawings。
- scripts/review-autumn-topic.mjs 的 preview 对涂鸦使用站点目录以外的新 .svg 文件。与画室共用笔迹预览，评审需单独确认。只撤回或退回推推稿时解除关联，原作不变。原作撤下、退回、移除或内容变更会一并撤下相关推推稿。未公布的稿件随之失去资格，已公布的结果和领取记录保留。

### 年终语音原帖和转发（第 619 批）

- POST /api/tuitui/voice/action 仅用于 year 话题。带上 period、owner、server，写入另需 requestId 和 confirmed=true。voiceSend 还需 privateOnly=true 及 clip。浏览器明确确认后才发出单声道 12 kHz、16 位小端有符号 PCM 的标准 Base64。允许 6000 至 120000 个采样。客户端限制原文件 3 MB、单声道或双声道，取两个声道的平均值。服务端拒绝过短、过长、近乎静音或格式有误的采样。原始文件、文件名和录音附带信息不入库。
- 原帖保存在 year_voices。本人查看年终话题时，ownVoice 只返回本期语音的 id、sent 和 samples。用 listen 加 id 取本人语音，听公开转发则用 listen 加 number、submitted，当场检查该期、本人原帖关联及审核状态。墙上只有 voiceSamples、number、submitted 和空串 text，播放结果无原作者账号和私有编号。已载入设备的声音无法追溯收回。
- POST /api/tuitui/autumn/action 的 post 现在可带 voiceId、tag 和 publish=true 发起转发，tag 必须为「#我的2012#」，与 text 和 drawingId 互斥。转发复用原有话题编号、评审及结算。scripts/review-autumn-topic.mjs 的 preview 为语音生成站点外的新 .wav 文件。退稿或 withdraw 仅解除 year_forwards 关联。用 voiceRemove 加原帖 id 移除采样并撤下相关转发。重放同一请求只查原收据，不能恢复已撤下的声音。

### 魔镜愿望墙（第 620 批）

- POST /api/tuitui/autumn/action 的 topic 新增 mirror。current、read、post 和 withdraw 使用已有字段，投稿为 1 至 80 字的单行文字。确认送审需要 confirmed 和 publish 均为 true。沿用站台、在线房间、本人编号和请求收据的校验。不接受图片、语音、勋章资料或 claim，不参加 publish 结榜。
- 仅 mirror 回复包含 lastState，表示本人最近一稿的状态，未投时为 null。公开 feed 只含 number、submitted、text。同一期没有任何已通过文字时，从其他未投稿者的日期选项中移除。当前期、本人投过的各期、最近三个仍有公开愿望的往期可读，选择往期时再次核对。
- scripts/review-autumn-topic.mjs 的 list 可查本机编号。用 preview 导出站点外的新文本文件，approve 或 reject 作出审核。拒绝后清除文字，撤稿或重放收据都不改个人资料。不会产生 autumn_finals、autumn_results 或 tuitui_badges 记录。

### 推推伦敦奥运话题（第 621 批）

- GET /api/tuitui/london 读取当前房间和北京时间周四开始的本周、上周两组话题。london 内为本人 account、server、week 和 pages。每周先 41894 金牌，再 41896 喜欢的项目。每页含 topic、week、version、choice 和 totals。未选或已撤回时 choice 为 null。只有上周金牌页有 answer。totals 按人数降序、并列按选项升序，每项只有 choice、count。
- POST /api/tuitui/london/action 须有 owner、server、topic、week、version、action、confirmed 为 true 和 requestId。share 另带 choice，金牌为 0 至 302 的整数，项目为 1 至 36 的稳定编号。remove 不带 choice。只能在本周分享，上周仍能撤回。与成绩卡共用会话、房间与站台校验，两项都无需先报名。
- london_choices 每人每题每周一行。撤回保留递增版本并将选项置空，过期页面不能覆盖新选择。london_receipts 按本人和请求号留存操作，两表同一事务写入。重复请求保留原 receipt，replayed 为 true，页面始终读取最新状态。相同请求号更换内容会拒绝。不会更新角色资料、成绩或发奖。

### 地瓜的南瓜摊（第 622 批）

- GET /api/ghost-party/carve 需要会话里的本人和实时角色都在盒子广场同一站台。返回 profile 和 pumpkin。后者含 account、server、revision、face、done 和 shelf。空手时 face 为 null，done 为 0。shelf 按表情升序返回本人已点亮的 face、lamp 和 finished。
- POST /api/ghost-party/carve/action 共用 owner、server、action、confirmed 为 true、revision、requestId 和 face（1 笑笑、2 邪恶、3 苦脸）。start 在空手时选一个表情。cut 另传 part（从 0 到 2 依次为左眼、右眼、嘴巴）和 points。按 outline.mjs 的顺序逐个核对整数坐标，每点容差半径 26。三刀完成后才能 light，须传 lamp（1 蜜糖金、2 薄荷青、3 莓果粉）。discard 只清空未点亮的作品。
- pumpkin_boards 每人最多一件在刻的作品。pumpkin_lamps 按人和表情更新。每次操作与 pumpkin_receipts 同一事务，成功后版本加一。同人同请求号和原参数返回原 receipt、replayed 为 true 和最新状态。抢先提交、过期版本、换人换站、改参数重用请求号均不会写入。

### 奥运队伍口号（第 623 批）

- GET /api/sports/slogans 核对登录会话及角色所在房间，拜访中须先离开。返回 profile 和 slogans，含 account、server、scene、ticket、live、past、next、owns、claimed 和 gift。edition 是这一轮开始时的毫秒时间。轮次包含投稿顺序 codes 与本人投稿 mine。live、past 另有本人 picks、按席位排列的 counts 和 winner。投前本轮 counts 为 null，揭晓前 winner 为 null。不返回其他人的账号、姓名和选票。
- 口号编号为队伍序号乘 25 加上前半句序号乘 5，再加后半句序号，全部从 0 开始。按菠菜、长老、米诺、奶泡的顺序，每队在投稿后以不重复的本机示例补至五条。编号 0 有效。并列按投稿顺序判定，只有真实投稿达到非零最高票才能获奖。
- POST /api/sports/slogans/action 接收 action、owner、server、ticket、requestId、edition、confirmed 为 true。enter 另带下一轮的 code。vote 另带本轮选票 picks，4 至 8 个严格递增的候选编号。claim 带本人最早待领胜出轮次和 code，确认后将 10125 放进 caps，标为 sports-v1。领取与比赛报名互不替代。
- slogan_posts、slogan_picks、slogan_hats 分别记录候选、逐条选票和发帽结果。每次变更与 slogan_receipts 一起提交，写入中途失败全部回滚。重试核对当前身份、房间、原请求号及全部参数，返回原 receipt、replayed 为 true 和最新状态。

### 伦敦奥运大猜想（第 624 批）

- GET /api/forum/london 只读。按当前登录角色与房间返回 forum，含 topic 396676、account、server、ticket、version、mine、post、page、pages、diamonds、space。mine 为本人的楼号 number、四题 answers、公开状态 visible 与已领标记 claimed。公开页由新到旧，post 只含 number 和 answers。无帖时 page 与 pages 为零，post 为 null。拜访期间不能读写。
- POST /api/forum/london/action 需要 owner、server、ticket、topic 和 action。browse 另传 page，按从 1 开始的页码翻楼，超出范围返回最后一页。reply、hide、show 和 claim 都要本人确认 confirmed 为 true、当前 version 和唯一 requestId。只有 reply 可附 answers，含 known 和 favourites 两个非空升序数组，编号 1 至 36 不重复，leader 为代表团编号 1 至 84，gold 为 0 至 302 的整数。不接收文本、时间、奖励或他人身份。
- 每人只登记一份 forum_london_replies。改动和 forum_london_receipts 同事务提交。claim 核对两个空位后一次发放两颗 12028，receipt.reward 记录数量、发放前后持有量与背包版本。角色资料仅随领取返回。原单重试核对全部参数，返回原 receipt、replayed 和最新 forum，拒绝用旧编号改动请求。客户端核对房间、楼号、原输入、版本和背包后才同步。

### 隐卫任务卷轴（第 625 批）

- `GET /api/kunta/tasks` 从自己的隐卫道场读取 account、server、scene、enrolled、revision、orders 和三张 steps。逐项返回 id、orders、status 和 started、finished、claimed 三个时间戳。未发生的时间为 null。未登记可看锁定的三关，登记后依次为 locked、available、active、ready、claimed。打开或刷新不会自动接取。
- `POST /api/kunta/action` 的 startDojoTask、claimDojoTask 只接收 action、owner、server、scene、stage、confirmed、expectedRevision、requestId。scene 必须为 meditationRoom，stage 为整数 1 至 3，confirmed 必须为 true。核对当前登录者、实时房主和站台、存档位置、隐卫版本和前一关领奖记录。新操作遵循原忙碌与暂停写入限制。
- 在 kunta_events 内按人、阶段和关卡记录 dojo-task-start、dojo-task-goal、dojo-task-claim。中间记录引用原 practice、tower 或 dojo 训练的结算，不接受客户端报告完成。领奖在同一事务更新密令余额、关卡和 kunta_actions。taskReceipt 含 action、stage、server、requestId、at、revision、before、added、after，接取时 added 为 0。响应附上 tasks 和 replayed，原请求重试保留原收据并重读当前进度。客户端核实本人、站台、版本、关卡时间和密令差额后才显示结果。

### 跑跑车库星级任务（第 626 批）

- `GET /api/garage` 的本人视图保留 tasks.active、completed 和 claimed。completed 沿用前三项任务的含义。新增 tasks.stars，分别给出两张任务的 star、id、name、objective、target、reward、progress 与 status。状态有 locked、active、ready、claimed。访客不返回 tasks。
- `POST /api/garage/action` 继续用 claimTask 和任务编号 garage-collect-five 领一星。二星使用 claimStarTask，只接受 action、taskId（garage-collect-ten）、server、firstReceipt 和 confirmed（必须为 true）。firstReceipt 取一星的 receiptId。要求站台和本人车库一致，前三张收据齐全且顺序正确。此后在本人车库实际收取的工具箱、轮胎和市场设备产出写入 tasks.starProgress。存档没有该字段时按零读取。
- 二星结算在车库事务中一次性发放，记录领取前的 energy、xp、wrenches 和领取时的站台与一星收据。返回 taskReceipt 和 replayed。再次确认同一张一星收据时返回原奖励记录和最新车库。刷新进度只重读本人状态，不会重发领取请求。

### 推推面具话题（第 627 批）

- `GET /api/tuitui/masks` 读当前一期的 maskTopic，含 40500、可选面具和短语、period、end、day、version、eligible、blocked、days、streak、ready、claim、往期 periods、本人 entries 及匿名 feed。按北京时间分日。公开页只含其他人已通过的时间、提问方式、面具和理由，不给账号、盒名、投稿号或收据。
- `POST /api/tuitui/masks/action` 的 read 只用 action、period、page。除本期外限本人参与过的期次。写入要有 action、owner、server、period、version、requestId、confirmed=true。post 还需 day、publish=true、mode、mask、rival、reason。favorite 的 rival 为 null，duel 选不同组。withdraw 附自己的 id。claim 不收奖励数值。服务端核对当前账号、站台、场景、投稿时间及本人的审核进度。
- 每期最多成功发布 28 条。预设短语直接通过，其他文字每条至多 40 字。用本机 `node scripts/review-mask-topic.mjs <本机存档> list` 查待审编号。末尾的 list 可换成 `preview <投稿号> <新文件.txt>` 在站点目录外预览，或用 `approve <投稿号>` 和 `reject <投稿号>` 评定。没有网页审核入口。退稿清除正文并取消该期资格，其他账号看不到该人该期的记录。撤回清掉正文，保留重复判定和已有奖单。
- mask_topic_posts、mask_topic_awards 和 mask_topic_actions 均绑定本人。发奖在同一事务写盒币、道具与收据。返回 receipt 和 replayed，领奖还附上最新 profile。重发同一操作保留原收据并附当前状态。重复领取、换日后照搬旧稿、版本冲突、注册过晚、未通过审核、资源上限或写入失败均不会先发一部分。

### 暑期小交警招募（第 628 批）

- `GET /api/tuitui/recruit` 返回本人 recruit，含 topic 40122、当前活动起止、报名截止、公布及上岗时刻、角色盒龄、注册时间资格、密使状态、本人报名及上一次记录。服务器根据同一站台、场景与本人会话读取。未公布前只显示是否交卷，不给答案、分数或入选情况。
- `POST /api/tuitui/recruit/action` 传 action、owner、server、start、ticket、requestId、confirmed。apply 另传 post、reason 下标及 pledge，exam 传三个本岗位路牌编号 answers，collect 确认上岗后借帽或沿用永久帽。每名角色每期三步各一次。按收据核对重复请求，回传最新报名状态，报名礼和借帽连同收据在同一事务写入。
- 借帽写 10035 与专用来源 traffic-term-v1，按绝对截止时刻到期。若同时有同号永久帽，只清掉到期借帽。指路台截到帽子和密使资格中较早的截止时间，过期后不能接班或取得值班记录。沿用 /api/medals/action 的 uniform、wage 和原来按天去重的工资收据。

### 我来给老师布置作业（第 629 批）

- `GET /api/tuitui/homework` 读取本人当前期次、两题、本人投稿、作业簿编号、公开作品分页、榜单、往期索引及体验收据。按当前会话核对账号、场景和站台。公开作品排除本人、未通过和已失去资格的作业簿。编号每期重排，无公开账号和角色名。
- `POST /api/tuitui/homework/action` 的 read 仅传 action、period、page。post、withdraw 和 claim 还需本人 owner、server、period、ticket、requestId 与 confirmed。post 另传 prompt（task 或 late）、text 和 publish，withdraw 传本人投稿 id。按本人和原请求核对，内容不同不能重用。待审可撤回，已结束的公开稿只隐藏正文。
- 本机手写审核用 `node scripts/review-homework-topic.mjs 本机存档 list`，只返回期次和待审编号。用 `preview 编号 新文本.txt` 在站点目录外预览，确认后用 `approve 编号` 或 `reject 编号`。退稿清除该篇文字并取消本期资格，未经审核不得对外转发。与面具话题共用审核步骤，分别读写各自的表。
- 每位获奖者每期只有一份三天收据。在同一事务中读取各项体验，按领取时刻与上次结束时间的较晚者起算，连续延长 72 小时。城东日历的 homework、车站的 homeworkEnd 与密使体验使用同一份时段，不改其他活动的领取次数。

### 麻辣课堂（第 630 批）

- `GET /api/kunta` 在城东、校园或已有课堂进度时返回本人 `kunta.campus`。earned 是累计得券，available 为减去 6 × rolls 后的余额，steps 为累计步数，position 为当前格。last 保留最近一次点数和落点，target 用于显示遇到的对手。保底次数只在本机存档中记录。
- `POST /api/kunta/action` 新增 rollCampus 和 startCampus，两者均要求 requestId、scene 为 4 的字符串、server、confirmed 为真、expectedRevision 与 rolls。掷骰还传 cost 为 6 和 steps，不传点数或奖励。校验在场、上一格和券数后随机前进，记录 campusRoll 和实际经验。遇怪开战传 art，核对当前格后返回 campusBattle，含分配的对局编号和对应掷骰次数。
- 校园守卫开战时在场才记 earnsTickets。末回合获胜把本场 tickets 与战报一起存入 expedition 流水。城东遇怪战沿用 expeditionTurn、leaveExpedition，在战报 campus 下记录结局和面具。不另收精力，不使用战斗卡，不推进普通副本和悬赏。当前格开战后不可再开。相同请求只查原单和最新进度，重试和重开不能补领。

### 教师节竞猜推推（第 631 批）

- `GET /api/tuitui/teacher` 返回当前期次、选项、本人编号、猜测、匿名墙、历史期次与当前可领奖品。每页最多四条，其他人的角色名、账号和抽签号不公开。全期结束前不公布答案与得奖编号。
- `POST /api/tuitui/teacher/action` 的 read 传 action、period 和 page。guess、hide、show 与 claim 还需 owner、server、ticket、requestId 和 confirmed。guess 传 day、choice 和 publish，hide 与 show 只另传 day。每天限一次，先确认原期次和日期。服务端保存独立随机签，每天取正确答案中签号最小的一条，展示状态不参与计算。
- 本人每期只有一张奖励收据。获奖后领取入包的草莓帽，核对 10108、旧编号 caomei 和寄售状态。其他参与者核对余额后加 300 盒币。背包或余额不足时保留资格。收据与角色修改同事务提交，重试返回原收据和最新状态。客户端核对期次、编号、奖品和角色后，才采用新档案。

### 推推开学季（第 632 批）

- 复用 `POST /api/tuitui/autumn/action`。三个 topic 为 term、firstnet、fun。current 只需 action、topic，read 加 period 和 page。写入要有 owner、server、period、confirmed 和 requestId。post 另带 text 和 publish，withdraw 另带本人稿件 id。reveal 只允许已参加的有效作者在截稿后确认公布，不接收自选编号或奖品。claim 核对最终名单后一次领完。旧话题不支持 reveal。
- 自写推推沿用本机命令 `node scripts/review-autumn-topic.mjs 存档路径 list` 查看轮次、编号和日期。把 list 换为 `preview 投稿号 新文件.txt` 可在网站目录外写出预览。用 `approve 投稿号` 通过，或 `reject 投稿号` 退回并清除原文。开学寄语的违规退稿将取消当期资格。没有对外评审接口。
- 截稿并审完后，`publish term/轮次 1,2,3,4,5` 从连续投稿达五天者中选出五人，`publish fun/轮次 1` 从有效作者中选一人。编号仅作示例，人数不超名额可省略编号。`publish firstnet/轮次` 只统计已通过的不同推推，先按数量、再按最后一条时间与入库顺序决定。结果保存到原有话题表，公布后撤回文字不会改奖单。
- 参与寄语叠加 10 个 princessWand，入选再叠加 10 个 partyBomb。两件一起检查容量，一次入包。另两题优胜者分别得 10241、10107，未入选的参与者分别得 500、300 盒币。保留同款帽、旧名与寄售占用，不折换。余额、道具栏或帽位不足时保留资格。结算与名单同事务，领奖与存档及收据同事务。原单重试返回原收据和最新状态。

### 第八届小记者选拔（第 633 批）

- `GET /api/junior-press` 读取当前报名号、进度、已回答的问题、本人投稿和领奖记录。未提问的采访回答不下发。通过 `POST /api/junior-press/action` 查看专题墙，传 action=wall、kind=comment 或 story、正整数 page。每页三篇，只返回通过的稿件、报名号与投稿时间。
- 写请求传 action、owner、server、scene、version、requestId 和 confirmed=true。enrol 报名，answer 带从 0 起的 question 和 choice。comment 传 text 和 publish=true。ask 传 guest（mayor 或 bird）和 question，reset 放弃当前笔记。file 带 title、text 和 publish=true。withdraw 传本人的稿件 id。claim 只在入选后开放。评论与撤回可在推推操作，其他写入限本人在盒子书屋时进行。
- 在网站目录外保存本机存档。用 `node scripts/review-junior-press.mjs 存档路径 list` 查看待审稿件编号，改用 `preview 投稿号 新文件.txt` 在网站目录外预览。确认内容适合展示后用 `approve 投稿号` 通过，或用 `reject 投稿号` 退回并清除文字。只在本机审核，不提供网络评审接口。
- junior_desks 记进度和提问顺序，junior_works 记投稿，junior_actions 存操作摘要和收据。通过后撤回只清除稿件，保留已通过的阶段和奖励。领取与发帽、写入收据在同一事务内完成。原单重试返回原收据与最新进度，换号、场景不一致或过期进度不得提交新操作。

### 记者节见面会（第 634 批）

- `POST /api/junior-meeting/action` 的 board 操作传 tab 和 page。all 展示已通过的提问，open 只看没有公开答复的问题，mine 只看本人的发布记录，thread 另传问题编号 thread。列表每页三项，答复每页两项。只有符合条件的小记者会看到与示范问题配套的示范回答。
- 写操作传 owner、server、scene、version、requestId 和 confirmed=true。ask、answer 均需 text 和 publish=true。每条一行，1 至 100 字。answer 另带 thread，按 junior_desks 的入选状态判断资格。withdraw 传自己的问答 id。claim 在首条问题通过后领取一次，糖果独立保存。操作收据不含问答原文，原单重试返回原收据和最新进度。
- `node scripts/review-junior-meeting.mjs 存档路径 list` 列出待审稿件号。用 `preview 稿件号 新文件.txt` 导出预览，`approve 稿件号` 通过，`reject 稿件号` 清除原文并退回。仅限本机审核。预览和回答文件请放在网站目录外。
- 若要人工回复已展示的问题，在本机审阅好一行纯文本后使用 `answer 问题号 回答文件.txt`。此命令直接展示并返回回答号。用 `recall 回答号` 撤回本机辅导员的回答。每个问题最多保留一条本机辅导员回复，不产生玩家奖励。
- junior_meet_people 记会场编号、版本、资格与奖励，junior_meet_posts 记问题、回答和审核状态，junior_meet_actions 记操作摘要与收据。撤回一题时清除关联的已展示和待审回答，并更新相关角色的版本。

### 创意杯私人剧本（第 635 批）

- `GET /api/creative-cup` 返回本人的 cup，含角色 roles、布景 sets、剧本 script、版本 version、状态 phase、已说出的句数 cursor 和谢幕时间 finished。无剧本时 script 为 null。沿用百盒汇所在的 home、homeEarly 或 story1act1，核对当前连接的站台、场景和院子。访问他人的院子时仍读取当前账号自己的剧本。
- `POST /api/creative-cup/action` 传 action、owner（本人）、yard（院子主人）、server、scene、version、requestId 和 confirmed=true。save、start 带 script，包含 title、五个不同角色 ID 构成的站位表 cast 及 1 至 15 条 lines。每句传 roleId、sceneId 和 text。save 允许空白，start 需有剧名、所有台词完整、五角齐全。排练中不允许换稿。
- speak 传从 0 起的下一句 index、roleId 和 sceneId。finish 需全部说完，stop 回到草稿。每次写入同时保存收据，原单重试返回原收据和当前剧本，收据不另存台词。工作本和场上表演各自独立，已有原剧场角色时请先结束演出或离队。

### 创意杯剧照本（第 636 批）

- `GET /api/creative-cup/stills` 只返回当前玩家的 stills。current 是已谢幕的工作本版本号，排练中或草稿时为 null。revision 单独记录剧照本版本。reels 每版含 take、script、finished、shots 与 cover。shots 是按剧本顺序排列的台词下标，cover 为其中之一。
- `POST /api/creative-cup/stills/action` 传 action、owner、server、scene、yard、revision、take、index、requestId 和 confirmed=true。snap 拍摄已谢幕的一版，或为已收藏版本补拍。cover 切换已收下的封面，remove 移除已收下的画面。index 从 0 起，禁止提交外来剧本或图像。首次拍摄从当前工作本取材，此后只用当时的存本。
- 每次选片和存单一并写入，重发同一单返回原收据和最新剧照本，不会恢复已移除的旧照。存单不另外保留台词，拍照和导出均不推进排练或剧场任务。

### 创意杯好友合演（第 637 批）

- `GET /api/creative-cup/troupe` 返回 company。包含当前房间、一个 active 剧组或 null、待处理邀请 inbox 及导演分工时可邀请的好友 peers。邀请以 id 和 version 分辨。剧组的 phase 依次为 review、casting、playing、done。退回或撤回为 returned 并清除分享副本。成员看完整剧本和自己的分工，不展示其他演员的姓名或账号。
- `POST /api/creative-cup/troupe/action` 传 action、owner、scene、server、yard、requestId 和 confirmed=true。create 附带 take、share=true，服务端核对最后一次谢幕。其余操作带剧组 id、version。invite 传 roleId 和 peer，accept、decline、cancel 传 roleId。start 开演，speak 传 index 和 roleId 逐句接词，reset 重新分工，finish 谢幕，leave 退组，dismiss 解散。同一存单只执行一次，重试会返回原收据和最新有效分工。
- 本机以 `node scripts/review-creative-troupe.mjs 存档路径 list` 列待审编号。改用 `preview 编号 站点外的新文件.txt` 在本机核对。用 `approve 编号` 通过，`reject 编号` 退回，`recall 编号` 撤回已通过的分享。收回时清除剧组文字、成员与邀请，工作本和剧照本不变。

### 创意杯投稿与展映（第 638 批）

- `GET /api/creative-cup/showcase` 可带一个正整数 page，默认 1，每页四项，作品撤下后页码自动回落。showcase.items 仅有已展映作品的 id、script、shots、cover。mine 仅供当前已谢幕的剧组查看，包含参赛状态、导演身份或本人的角色、演员人数、同意数及自己是否已确认。用原谢幕存单核对剧组版本，原班人马才可以送审。
- `POST /api/creative-cup/showcase/action` 传 action、owner、server、scene、yard、troupe、version、entry、revision、requestId 和 confirmed=true。首稿 entry 与 revision 用 0。submit 由导演传 release=true、shots 和 cover。shots 为一至五个升序的台词下标，从 0 起，cover 在其中。agree 由演员本人传 release=true。withdraw 表示婉拒或撤回。存单不含剧本，同一存单重试返回原收据和最新展映页。
- 流程为 signing、review、published，另有 returned 和 withdrawn。退回、撤回均清除选片和同意记录。解散、退组或失去好友关系时删除对应稿件，不会重挂。重新送出的稿件与旧编号分离。
- 本机用 `node scripts/review-creative-showcase.mjs 存档路径 list` 列出全组同意的待审作品。用 `preview 编号 站点外的新文件.txt` 同时核对完整剧本、封面和其余剧照。用 `approve 编号` 展映，`reject 编号` 退回，`recall 编号` 收回已展映的作品。

### 创意杯领奖台（第 639 批）

- 本机运行 `node scripts/award-creative-cup.mjs 存档路径 list` 查看三项评选进度和可评作品编号。用 `idea 编号`、`story 编号`、`friendship 编号` 替换 list，分别评最佳创意、最佳故事、最友爱故事。评奖前核对展映作品和原组员，确定后不可换人或改奖。该命令只记获奖剧组，不直接发奖。
- `GET /api/creative-cup/honors` 返回 honors 中的场景和三项 awards。未展出时隐藏剧名，观众只见仍在展映的作品编号。仅原成员可看本组角色名单、本人角色、领奖人角色和领取状态。仅在本人已领取时附个人存单和当前 profile。
- `POST /api/creative-cup/honors/action` 传 action、owner、server、scene、yard、id（获奖记录号）、entry（展映作品号）、requestId、confirmed=true。指定人选时由原导演传 designate 和 role（director 或谢幕时的演员角色号）。本人领取传 claim，不传 role。
- 一次事务内核对余额和背包、发奖和记录收据。相同原单可核对，另传新单不能重复领取。收据中的 balance 是领取后当时的余额，换站重开仍按最新 profile 显示当前背包。

### 书屋的感恩征文（第 640 批）

- 沿用 `GET /api/story` 和 `POST /api/story/action`。投稿时传 `action: "submit"`、`requestId`、`forReview: true` 和 `content: {title,text,topic:"gratitude"}`。自由创作仍可省略 topic。征文不占用画室 `thanks` 的参赛或奖励记录。
- `list` 将 topic 放在顶层，可传 mine 和 page。每页最多六篇，示范稿只在公开栏。用 `view` 和 `withdraw` 加稿号 id 阅读或撤回。沿用书屋人工审核命令 `node scripts/review-studio.mjs 存档路径 list`，仅在本机预览和审核。
- 客户端核对当前角色、栏目、稿件和回执，再替换原稿或列表。首次送审后若回信中断，可原样重试。撤稿后重试只确认原结果。

### 邮局感恩卡（第 641 批）

- 复用 `POST /api/postal/send` 的 recipient、text、requestId 和 version。寄卡额外传 `greeting`（family、teacher、classmate、friend）、当前 server 和 `confirmed: true`。这些值只标记卡面，不登记现实身份。确认投递须位于当前站的邮局，收件人须为双方未屏蔽的好友。正文最多 120 个 Unicode 码点。
- 信件、回执、称呼和未读版本在同一事务内保存。`postal_greetings` 仅以信件编号关联称呼。普通信、卡片、食材包裹共用寄信次数和投递编号，旧库不改写信件。用同一编号换称呼、内容、收件人、站台或信件种类会拒绝。卡片与食材均不替代 1027 的普通信。
- 卡片的列表、正文、已读回执均在信件上带 greeting，投递回信的 postalSend 也带相同值。沿用邮局文字审核、收件和撤回通知，未读提示不附卡面或正文。

### 周末活动答题本（第 643 批）

- `GET /api/weekends` 不接收查询参数。当前会话须在本人档案所示站台和公共场景。场地为妞妞小庄 `5`、火焰山 `volcano` 或巴拉布城东 `4`。返回 `weekend`，内含 account、server、scene、本人的三场进度 program 及当前场次 current。读取不写记录，不启动计时。
- `POST /api/weekends/answer` 只接受 owner、server、scene、turn、question、choice 和 requestId。owner 必须是本人，turn 为这一场已交次数，question 必须等于 current.next，choice 为 0 到 2 的整数。三者都从零开始。服务端从本人的答题顺序重建待答队列，拒绝已试的选项、跳题、重用旧进度或在其他地点提交。
- `weekend_answers` 按账号、场地、次数保存选择、站台与时间。每人每题最多三个不同选择。请求号使用小写 UUID 或 32 位小写十六进制。同号同内容重试返回原 receipt、replayed 和最新进度，修改字段或仅改写连字符会冲突。跨站可以续答，不能在新站重放旧站的提交。
- current.note 按题号排列，未轮到的题为 null。未答对时最多返回提示和已试选项，答对之后才给答案及讲解。first 只统计首轮，solved 包含订正。current.done 按顺序列出本人的选择。三地答题与知识抢答榜分开保存，不写入货币和背包。自由练习只用本场已答对的笔记，不调用写接口。

### 中央车站机智抢答（第 644 批）

- `GET /api/station-buzz` 不接收查询参数。会话和档案都须在同一站的中央车站 `1`。按服务端时钟每 30000 毫秒切换一轮，前 24000 毫秒收卷。buzz 含 account、server、scene、time、slot、closes、ends、text、options、open、elsewhere、mine、revealed、score、recent。
- `POST /api/station-buzz/answer` 只收 owner、server、scene、slot、choice、requestId。owner 是本人，slot 是当前轮，choice 只能是整数 0、1、2，requestId 为 32 位小写十六进制或标准分段的小写 UUID。返回 buzz、receipt 及 replayed。同号同内容可在原站跨轮核对，改选、改轮或改写连字符均拒绝。核对旧单只返回原收据和此刻的题板，不替新题提交。
- `station_buzz_answers` 以账号和轮次为主键，一人每轮最多一份。按站台和轮次对答对者依次编号，错误记为零。开放时 revealed 为 null，收据只含本站本人的选择、请求号、时间、轮次和站台。换站后若已在别处答过则 elsewhere 为真。截止后才显示答案、讲解、本站人数和本人的名次。
- score 只统计本人已经揭晓的场次 played、答对 right 和首位答对 first。recent 按新到旧返回本人最近六份已揭晓的答卷。车站记录与三地答题本、知识抢答榜、背包和余额分开。

### 攻略团报名与成员资格（第 645 批）

- `GET /api/guide-desk` 不收查询参数，当前会话与本人档案均在同站的盒子书屋 `book`。返回 guides，含 account、server、scene、本人编号 number、version、state、updated、admitted、claim、form、sample 与选项 choices、试写题 topics。仅本人可读取报名表，读取不产生编号。
- `POST /api/guide-desk/action` 传 action、owner、scene、server、version、confirmed 和 requestId。confirmed 必须为 true。save 与 apply 另传 form。since、time、skill 是三组选项的下标 0 到 2，topic 是 rush、course 或 pollen。kind 为 cards 时传 order，四选三，保存时可以留空或只写一两段。kind 为 own 时传 title 和 text，按故事投稿长度检查，拒绝链接和常见联系方式。
- save 只存草稿。apply 由服务端判定段落顺序或送审自写稿。clear 清掉草稿或撤回待审稿，已入选者清稿保留资格。claim 只在入选后给本人处理一次 10262，返回 profile，已持有或寄售同款时保留原帽。发帽、进度、收据同一事务写入。请求号为小写 UUID 或 32 位小写十六进制。同号同操作返回原 receipt、replayed 和最新状态。guide_desks 存本人进度，guide_desk_actions 只存摘要和收据。
- 仅供本机人工审阅。运行 `node scripts/review-guide-desk.mjs <本机存档> list` 查看待审号。把 list 换为 `preview <待审号> <新文件.txt>` 可在站点外预览，换为 `approve <待审号>` 或 `reject <待审号>` 处理一次。退回清除报名表，撤回再提交生成新的待审号。批准只更新成员资格，不公开试稿，不自动发帽。

### 攻略团署名专栏（第 646 批）

- `POST /api/guide-columns/action` 使用当前会话、本人 owner、盒子书屋 scene=book 和同站 server。action=read 加 shelf（all、best、mine）和 page（1 到 1000000 的整数）。每页三篇，超过末页回到末页。columns 返回本人资格、署名、版本、待审标记、待领数量和目录。公开目录只展示已采用文章，先过滤双向屏蔽再分页，作者盒名变更后不再返回旧署名。稿号、审稿状态和稿酬回单仅本人稿箱可见。
- 写入需入团并传 version、confirmed=true、requestId（小写 UUID 或 32 位小写十六进制）。submit 另传 topic（rush、course、pollen 或 free）、title（1 至 24 字）、text（10 至 800 字）、byline（当前盒名）、publish=true。不能直接提交练习的标准段落。withdraw 和 claim 用 work 指定本人稿号。撤下优秀稿仍能领一次稿酬，保留正文摘要防止换标题或标点重复领奖。
- guide_authors 记录版本，guide_articles 保存稿件和领取记录，guide_article_actions 仅存请求摘要和回单。发放 3,000 盒币和两个 partyBomb、本人资料、稿件、版本和回单在同一事务写入。余额或背包空间不足时都不发。同单重试返回原 receipt、replayed 和最新稿箱，领取另返回最新 profile。
- 在本机运行 `node scripts/review-guide-columns.mjs <本机存档> list` 查看待审号。将 list 改成 `preview <稿号> <新文件.txt>` 在站点外预览署名和正文。核查原创性、内容和个人信息后，换为 `approve <稿号>`、`excellent <稿号>` 或 `reject <稿号>`。同一稿号只处理一次，署名已变的稿件须退回重投。仅评定不会直接发奖。

### 推推访谈室画家推荐与选角（第 647 批）

- `POST /api/tuitui/artists/action` 的 owner、server、scene 须与当前会话和在线角色一致。action=read 返回 artists，含本人版本、嘉宾、当前好友可推荐项、双方尚未处理的推荐信和最近一次报名。drawings 另传正整数 page（至多 10000），只列本人已通过画室审核的涂鸦，三幅一页。读取不写报名。公开嘉宾用当次报名号 id 和座号 seat 区分，同一座号换人后原 id 失效。
- 写操作传本人 version、confirmed=true 与 requestId（小写 UUID 或 32 位小写十六进制）。recommend 传当前好友关系 link、核对的盒名 friend、skill（0 至 3）、via（teacher 或 push）。同一好友关系各方向只能发一次。decline 由收件人婉拒，cancel 由发件人收回，均传 id。删除好友会关闭未用邀请，重新加回不能重用旧信。
- apply 传本人画室 work、via、skill、intro（0 至 3）、publish=true 和 invite（自荐为 null，接受推荐时填推荐信 id）。withdraw 仅可撤回本人候选或退出席位，传报名 id。artist_readers、artist_invitations、artist_visits、artist_actions 保存本人版本、邀请、报名和回单。笔迹只在 studio_works 保存。撤画或变更原始内容后关闭关联报名并释放席位。写操作和回单同一事务，同单重试返回原 receipt、replayed 和记有最新版本的 artists。
- 主持人在本机运行 `node scripts/review-artist-talk.mjs <本机存档> list`。把 list 换成 `preview <报名号> <新文件.svg>` 可以在站点外预览画稿，终端显示选定的特长和介绍。改成 `select <报名号>` 或 `decline <报名号>` 作一次评定。按空缺顺序安排 1 到 3 号席。满员时保留待选报名，不替换当前嘉宾。

### 推推访谈室点名提问（第 648 批）

- `POST /api/tuitui/artist-posts/action` 传当前 owner、server、scene 和 action。read 另传 tab（all、open、mine、guest）和正整数 page，guest 分页再传当次入选的 guest 报名号。每页三条。thread 传问题 id 读公开问答和本人的回答权限，note 传留言 id 查看本人进度。账号、画室编号、审核中内容不向其他读者公布。公开页先过滤读者、提问人、嘉宾三者间的双向屏蔽。
- 写操作传本人留言的 version、confirmed=true、requestId（小写 UUID 或 32 位小写十六进制）。ask 传 guest，answer 传问题号 thread，均须 text 和 publish=true。每条一行、至多 200 个字符，点名另存。只能采访其他人，同一画家当前只能收到本人同一原文一次。同一问题最多一份待审或公开回答。withdraw 传本人留言 id。响应含 talk、receipt 和 replayed。同单重试返回原回单和最新状态，不重新发布。
- artist_writers 保存听众编号和版本，artist_posts 记录当次报名、座号、发言时的小记者身份、所属问题、正文和审核状态。artist_post_actions 记录请求摘要与回单。撤回问题同时清掉未结束的回答。退出访谈、撤画同步关闭对应问答，不转交新嘉宾。
- 本机审阅运行 `node scripts/review-artist-posts.mjs <本机存档> list`。改为 `preview <待审号> <新文件.txt>` 可在站点外检查内容，回复预览同时带原问题。改为 `approve <待审号>` 或 `reject <待审号>` 处理一次。关联提问或嘉宾已经失效时不能再批准。

### 推推访谈提问奖（第 649 批）

- `POST /api/tuitui/artist-awards/action` 带当前 owner、server、scene。read 读两组可见问题，entries 使用听众编号、嘉宾座号和问题号。原问答仍从 artist-posts/action 的 thread 操作读取。mine 只含本人获奖资格及回单。名单不返回嘉宾或提问人的账号。
- claim 另带本人中奖问题号 id、requestId、confirmed 为 true。一次评选只产生一条不可替换的资格，问题号同时用于确认。服务端按提问时的 reporter 发 30 或 50 个 16010，已有同款合并。回单里的 before、after 是领取时数量，prizes.cameras 取当前存档。原单重试不二次发放。领取事务同时写背包和 artist_question_prizes，满包或写入错误可重试。
- 本机主持人用 `node scripts/review-artist-awards.mjs <本机存档> list` 看尚有名额的候选。用 `preview <问题号> <站点外新文件.txt>` 核对问题，再用 `select <问题号>` 公布一位，不能改选或代领。入选不要求嘉宾已答。评选与公开读取都检查原访谈、画作、提问状态和屏蔽关系。数据库每人一行，两组各上限五位，表中不另存提问原文。

### 主题推推报名墙（第 650 批）

- `POST /api/tuitui/themes/action` 使用 owner、scene、server 和 action。read 传 tab 为 all 或 following，page 从 1 起，每页四条。visit 按主题 id 看报名留言、当前盒粉数和本人关注状态。desk.mine 只返回本人最近一次申请。公开视图按读者双向屏蔽过滤后再分页。
- 写入加 requestId、version、confirmed 为 true。register 传 category、title、review 为 true。2 到 12 个汉字或英文字母。原样使用对应类别的示例名可直接开通。announce 传 id 和 publish 为 true，须本人已开通。follow、unfollow、retire 只再传 id。原单返回最初回单与当前状态。停办清除名字、报名与盒粉关系，旧回单不重建关系。
- theme_people 保存操作版本，theme_channels 管主题身份和报名，theme_fans 管关注，theme_operations 保存摘要与回单。屏蔽和停办会更新受影响关注者的版本。不在回单中保存自取名。
- 主持人用 `node scripts/review-tuitui-themes.mjs <本机存档> list` 查看待核对的申请。用 `preview <申请号> <站点外新文件.txt>` 预览主题和自取名。用 `approve <申请号>` 或 `reject <申请号>` 处理，已撤回的名字不能通过。

### 主题推推稿件（第 651 批）

- `POST /api/tuitui/theme-posts/action` 传 owner、scene、server 和 action。read 传 tab（latest、following、mine、channel）与从 1 开始的 page，单个主题号另传 channel。每页三条，公开列表先过滤停办和任一方屏蔽的主题号。article 传 post 再核对一次可见性。stream.editor 只含当前角色已报名的主题号、稿件版本、今日计数和五条本机示例。未报名时为 null。
- 写入传 channel、revision、requestId、confirmed 为 true。send 另传服务端读到的 day、text 和 publish 为 true。作者与当天主题号相符、文本符合要求后才可写入。同一主题号同日不能重复递交仍在审阅或已发布的同一段文字。withdraw 只加本人 post，撤回后清除原文。原单重放会返回原回单和最新稿箱。
- theme_notebooks 记录每个主题号的版本。theme_entries 存投稿日、正文和审核状态。按投稿日统计已发布推推，按通过时间排列公开推推。theme_stream_actions 只存操作摘要和回单，不另存正文。键入的文字只在本人确认后送出。
- 在本机测试存档使用 `node scripts/review-theme-stream.mjs <本机存档> list` 查待审稿号。用 `preview <稿号> <站点外新文件.txt>` 审阅主题、笔名和内容。用 `approve <稿号>` 发布，或 `reject <稿号>` 退回。撤回或停办后不再允许审阅通过。

### 主题推推转发（第 652 批）

- 使用 `POST /api/tuitui/theme-posts/action`。action 为 read 且 tab 为 featured 时，只返回当前角色能看的已转发推推，分页前过滤屏蔽关系。原文的 forward 只返回 target 和 state。featured 对可读者公开，requested 和 declined 只向作者展示。没有申请或撤回后省略该字段。
- action 为 forward 时沿用 channel、revision、confirmed 和 requestId，另传 post 与 target（official 或 guide）。只接受已发布的本人稿件，一稿最多一份申请。回单状态 requested 表示已经申请。重复请求按原单查验，页面读取当前稿件状态。
- theme_forwards 以原稿号为主键，保存对象、状态、申请与处理时间。只引用原稿，无正文副本。撤回或停办后变为 closed，不进入推荐列表。新申请和主持人处理均推进稿箱版本。
- 本机主持人用 `node scripts/review-theme-forward.mjs <本机存档> list` 查申请。用 `preview <稿号> <站点外新文件.txt>` 核对申请对象、主题号和原文。用 `feature <稿号>` 确认推荐，或用 `decline <稿号>` 结束本次申请。

### 主题周薪（第 653 批）

- `POST /api/tuitui/theme-pay/action` 使用 owner、scene、server 和 action。read 的 week 为 null 时读本周，或传要查看的北京时间周四日序。每个日序按服务端时间加八小时后向下取整。pay 返回本周、所选周、最早可查周、最近可领周、最近已领周、主题号、七日明细、目标和主盒号当前余额。
- status 为 current、short、ready 或 claimed。计入当周投稿且已公开的本人稿件。每周目标 35 条，金额 3,000 盒币。claim 传明确的 week、channel、revision、requestId 和 confirmed 为 true。服务端复核角色、站台、周次、版本、余额上限及稿件。写入时返回 pay.receipt、profile 和 replayed。回单含结算时的数量、前后余额、存档版本和当时的站台。
- theme_payments 按主盒号和周唯一，申请号按主盒号唯一。停办时只为已达标周保留计数与主题号依据，待领取记录的 request_id 为空。再次开通与切站不改变已结算记录。入账与写回单同一事务，核对原单使用最新角色余额。

### 每周推荐（第 654 批）

- `POST /api/tuitui/theme-boards/action` 只读。传 owner、scene、server、board（star 或 popular）、week 和 action。read 传 page，从 1 起每页四个主题号。week 为 null 时看本周。visit 传主题号 channel 和明确的周四日序，再核对当前可见性和当周原稿状态。
- chart 返回所看周、当前周、最早可见周和本人上榜情况。公开记录包含主题号、笔名、当周公开稿数、转发数和当前盒粉数。详情只读当周仍公开的最近一篇，登明星榜次数截至所查周。先过滤屏蔽、停办和没有当周公开稿的主题号，再计数、排序和分页。
- theme_boards 按 week、board、channel 唯一，记录入选时间，不复制原稿。本机用 `node scripts/review-theme-boards.mjs <本机存档> list` 查看本周可选主题编号。用 `preview <主题编号> <站点外新文件.txt>` 查看主题和最近十条当周公开作品，用 `star <主题编号>` 或 `popular <主题编号>` 确认选中。

### 十佳主题推推（第 655 批）

- `POST /api/tuitui/theme-honors/action` 只读。传 owner、scene、server 和 issue。read 另传 page，issue 为 null 时读当前期。每页至多四个主题，展示前过滤、按主题编号升序。visit 传主题号 channel 和明确的期初日序，重查主题状态、双向屏蔽和公开稿。
- honors 返回当前期、所选期、最早可见期及主盒号信息。mine 为仍在办的本人主题和当前统计，honor 为主盒号入选时的主题编号、日期和统计，recent 为最近一次入选的期初。详情仅含公开主题资料、入选时统计及一条仍可阅读的推推。theme_honors 按期次与主号、期次与主题号分别唯一。
- 在本机用 `node scripts/review-theme-honors.mjs <本机存档> list [期初日期]` 核对候选编号和各项统计。日期用 YYYY-MM-DD。以 `preview <期初日期> <主题编号> <站点外新文件.txt>` 审阅该期公开稿。征稿结束后用 `select <期初日期> <主题编号>` 登记入选，不自动评分或发物品。

### 分榜换场、试炼换日与好友农场放飞次数（第 656 批）

- 拜访好友时，农场读取和涉及对方农场的操作回执在 viewerResources.releasesLeft 提供访客本人可用的当日放飞次数。自家仍从 farm.pollen.releasesLeft 读取。旧数据没有该字段时保持原有交互，由服务端裁定是否能放飞。
- 每天北京时间早上八点刷新，仍以实际成功放飞为准。触及 BUTTERFLY_DAILY_LIMIT 时先禁用本页放飞，再重读农场。收花粉、减速、重读回单不消耗放飞次数。
- 分榜、五季攻略和总榜使用各赛季 closes 与同份快照的 time 判断何时重读，上周数据以下次换周为界。试炼场空闲时按 course.resetAt 重读。倒计时不发行动请求，未开始的赛程和旧周次不补分。

### 推推涂鸦板（第 657 批）

- `POST /api/tuitui/doodles/action` 传 owner、server、scene、feed 和 action。推荐页用 featured。read 另传 page，从 1 起每页四幅。view 另传画室公开画作 id。gallery 只显示当前可看的记录，提供作品编号、笔迹、昵称、是否本人投稿及投稿和推荐时间。读图不会创建画室访问回单。
- doodle_features 关联 studio_works 中的公开画作，按推荐时间降序，同刻按作品编号排序。以 `node scripts/review-doodle-gallery.mjs <本机存档> list` 列出可推荐和已推荐画号。`preview <画号> <站点外新文件.svg>` 预览纯画稿，用 `feature <画号>` 或 `remove <画号>` 推荐和撤下。操作只在本机执行，不能通过玩家请求设置推荐。

### 好友涂鸦（第 658 批）

- `POST /api/tuitui/doodles/action` 使用 following 读取好友涂鸦。read 和 view 延续推荐页的参数，未推荐的画作 featuredAt 为 null。按原投稿时间降序，同刻按画号排序。friends 带 page 读取本人好友及关注状态，返回当前关系编号 link、昵称、是否关注和名单版本。
- 确认关注或取消使用 follow 或 unfollow，传 page、link、friend、version、requestId 和 confirmed。只认当前好友关系和当次选择。名单变更、版本递增和回单同一事务写入，按原单重读返回当前名单与当时回单。旧回单不能重新关注已取消的画家。读图不改画室、推推主题、积分和奖励。

### 趣味实验课（第 659 批）

- `GET /api/magic-bottle` 限本人在线城东，读取已收花粉、石头余量、实验次数和最近记录。战斗战报仅在两处新胜利时含 demonStone。可用恶魔石按有该标记的不同战报数扣除已做的实验数。
- `POST /api/magic-bottle/action` 只接收 action=mix、colour、ticket、requestId 和 confirmed=true。站台、会话、背包材料或已做次数变动要重新读数。扣除所选花粉和写实验记录共用一个事务。原单重放返回当时回单和当前图鉴，不会恢复旧库存。
- 任务 1007 的指路沿用任务书、好友拜访和农场接口。只有本人当前步骤已看完对话且房间、玩家和主人一致，才能使用访客快捷按钮。放飞、收粉、培育与领奖仍各按原收据结算，不允许从指路按钮直接提交任务进度。

### 黑白的盒子世界（第 660 批）

- `GET /api/colour-story` 读取当前角色的九幕手记。story 含 step、ticket、held、history、done 和 cost。旧存档没有 colourStory 时从第零步开始，只有实际翻页才保存进度。
- `POST /api/colour-story/action` 每次确认一幕。传 action、step、ticket、confirmed 和 requestId，按 rune、borrow、fade、panda、mayor、crystal、teacher、book、brew 顺序。核对会话、原场景、站台和进度。第一章可在公共场景阅读，第二章按树屋、议事厅、树屋、沙漠、沙漠、龙嘴核实。访客只能看自己的手记。
- 最后一步另传 itemId 为字符串 12033 和 quantity 为 1。确认时按最新版本和矿石栏核对，兼容旧矿石号 6。寄售、已卖出或未领取的矿石不可用。背包扣减、进度和 colour_story_steps 同一事务写入。重发原单按原场景、站台、会话和票据核对，读取当时的用量，回顾书签不发动作。

### 爱牙日盒帽（第 661 批）

- 白蚁窝的蚂蚁商城沿用岛屿接口。dentalHat 为 10263，currency 为 coins，listPrice 为 920，points 为 0。按 antQuotedAt 核对北京时间。仅 9 月 20 日 price 为 100，expiresAt 为次日零点，其他时间 price 为 920 且 expiresAt 为空。
- `POST /api/island/action` 沿用 ant-hat。传 item 为字符串 10263、price、currency、ticket、server、scene、confirmed 和 requestId。新单检查在场、当前报价、余额、持有及寄售状态。未成交的旧报价过期要再确认。已成交的同单重试读取原收据，payment.coinsSpent 以实际付款为准，不能按重查时的新价再扣款。
- 沿用公民背包 caps 和原换装接口。跳转时只定位到帽子。装备与否由玩家另选，星座和其他盒帽仍各查各的持有状态。

### 魔力豆（第 662 批）

- `GET /api/magic-beans` 在巴拉布城东读取本人当天的 magicBeans。在线时长 onlineMs 来自 online_gift_days。boxes 中每格有 box、requiredMs、ready、canOpen 和 claimed。latest 跨日保留最近一次成功开盒的回单。日期、时长和能否开盒均以服务端为准。
- `POST /api/magic-beans/action` 传 action 为 open，另传 box（1 到 5）、day、ticket、requestId 和 confirmed 为 true。新请求核对本人会话、场景、站台、当前日期、活动和累计连线时长。每个账号每天每格至多一笔。种子、材料或糖果和 magic_beans_receipts 收据一起提交，失败则整笔撤销。
- 核对原单需使用同一请求号、日期、格号及原票据。跨日重查保留当时的 receipt，magicBeans 显示今天的进度。查单和看信均不代领在线礼包。

### 推推精灵技能设计（第 663 批）

- `GET /api/tuitui/skills` 读本人 skillTopic。period 为当期北京时间 6 月 7 日零点毫秒数，periods 提供本人参与过的往期。entries 为本人稿件，feed 只给出经评阅、屏蔽过滤后的其他作者合格稿，board 为匿名排行。ready 表示已封榜且可领红包。
- `POST /api/tuitui/skills/action` 读页传 action 为 read、period 和 page。写入时传 action、owner、scene、server、version、period、ticket、requestId 和 confirmed 为 true。post 另传 element、name、detail 和 publish 为 true，withdraw 另传稿号 id，claim 无需传金额。写入与收据同一事务。丢失回信时沿用原请求，按最新状态核对结果。
- 本机离线工具 `node scripts/review-skill-topic.mjs <本机存档路径> <命令> [参数]`。periods 查看期号，list 列待评稿。preview 稿号 新文件.txt 写入站点以外的新文件，逐篇核对系别、内容和重复情况，再用 approve 稿号 或 reject 稿号。未审稿勿分享。
- 截稿且评完后，board 期号 列匿名稿号和作者编号。封榜用 `seal 期号 digest single或stack [并列作者编号...]`。照本次 board 中的 digest，按 needed 从 candidates 指定人选，single 表示前三只领 5000，stack 表示两项共 5300。榜单变化需重新复核，封榜后不可改选。

### 农场南瓜篮（第 664 批）

- `GET /api/farm` 在本人自己的农场下发 farm.pumpkinBasket，日期 day 为北京自然日序号，nextAt 为下一次换日毫秒时间。startDay、lastDay 为空表示未领取。count 表示成功领取天数，quantity 为当日赠送数量，能否领取看 canClaim。
- `POST /api/farm/action` 传 action 为 pumpkinSeeds、owner、server、day、seedId、quantity、offerVersion、confirmed 为 true 和新 requestId。确认时重新核对房间、日期、种子和数量。种子入仓与 farm_receipts 回执一起提交，仓库满或存档失败不占资格。
- 原角色在原站的自家农场，重发同一请求可跨日、跨期核对。pumpkinGift 保存当时的数量、入仓前后库存和记录日期，farm 以当前仓库为准。重登可从当前领取状态查看今天是否已领。

### 端午话题与两次计分（第 665 批）

- `GET /api/tuitui/dragon` 读取本期。向 `POST /api/tuitui/dragon/action` 传 read、period、page 翻页或查看往期。post 和 withdraw 都要核对 owner、server、scene、period、version、ticket、confirmed、requestId。发布还要传六款之一的 game 和 publish=true，撤回传本人的帖子 id。固定短句匿名展示，同一账号首次授勋。原单重试不再次发布、撤回或授勋。
- dragon_topic_starts 只标记取得资格后新开的六项对局。catchbaozi、digTreasure、mailhelper、zuma、supperzzle 沿用原票，antguard 按现有引擎终局。榜单不接受浏览器单独填分。有效正分按结算时间写入 dragon_topic_bests，同一账号各项每榜只取跨站最高分。单项并列先到者在前，第一至第十分别得 10 至 1 分，十名外只留成绩。总积分并列先报名者在前。
- 按北京时间从 6 月 6 日起，prize 在 6 月 13 日零点停止，league 在 6 月 20 日零点停止。两榜结果分别保存到 dragon_topic_finals。勋章窗口在 7 月 4 日零点结束。榜单显示名次及本人明细，不列他人身份。龙舟竞渡使用推推勋章和通知记录，无背包装扮编号。

### 领奖台与往期收据（第 666 批）

- 沿用 `GET /api/sports` 与 `POST /api/sports/action`。待领项数为第一季各周的有效个人奖和转盘机会，再加上一份有资格且未领取的上周冠军礼。prizes.last.champion 与 finale 共用一份周收据，保留原 kind。
- 对已结算且移出本周和上周的原单，只接受同角色、同队、同会话、同站台及同场景的重放。先按原请求和原画面核对周次、资格、金额、名次或格子，再分别展示旧收据与当前钱包。成交当时的奖项不能从新周的名次推算，未成功的过期单不能替换赛期提交。
- 从冠军礼去选初始精灵，通过本次访问的回调重开上周领奖台。换账号、换站、切场、关窗、打开其他活动或正在写入时，旧按钮不能自动恢复或提交。只读上周资格，不自动孵化、领取、佩戴称号或更换背景。

### 舞龙大赛（第 667 批）

- `GET /api/dragon-contest` 读取本人当日赛况。可加一个 `day=YYYY-MM-DD` 查询本人最近三十个参赛日之一。只读队伍总数、本人战报和匿名参赛目标，其他玩家的账号、昵称和装备实例不展示。历史战报不会退回当时的余券。
- `POST /api/dragon-contest/action` 接受 action、target、requestId、day、server、scene、version、ticket。join 用空目标，challenge 用当前匿名对手编号，dragon 用 head 或 tail。只在中央车站和巴拉布城东当前角色在场时确认。服务端核对时段、版本、对手和属性，决定结果，报名、战报、士气和舞龙券一起入账。
- 断线可核对同一原单。重放返回原收据与当前赛况，已跨日的结果单独标出归属，不补赛、不重复计士气或发券。昆塔的常规经验、精力、道场战绩与第五季勇气之翼独立。

### 龙之召唤与野外得券（第 668 批）

- `GET /api/dragon-summon` 读取当前身份、当日士气与券价、道具空间、已有药水、可花余额、今日三项收支和最近十笔召唤。舞龙大赛的当日获券只累计当日头尾收入，不减召唤已用券数。总余量按各天全部收支合计。
- 沿用昆塔探险的开始和回合操作。识别八个原场景守卫（1072、1073、1512、1513、1106、1107、1176、1177），在场开局且每回合仍符合条件，胜利时把一张券、探险事件、战报及其他原有奖励一并保存。旧局不会中途取得资格，重放结算或回放旧战报不补券。离场、过期和跨日时原探险按原规则结算。
- `POST /api/dragon-summon/action` 提交 action=summon、day、scene、server、version、ticket、requestId、confirmed=true、cost、tickets。确认前重读券价。服务端核对同一人、同一场景和站台、券账、士气、昆塔占用和背包，抽取龙种，原子保存支出、药水和回单。原单重放分开返回当时的消耗与当前余额，不自动使用药水或替换新报价。

### 龙王卡（第 669 批）

- `GET /api/dragon-card` 读取同一份当前报价与本机盒晶余额，含已持卡、券数、道具空间、库存和最近十笔卡片记录。购卡与用卡分别预览，页面显示金额与报价时效。切场、余额变化或过期后需重新确认。
- `POST /api/dragon-card/action` 用 buy 或 use，带 day、scene、server、version、ticket、requestId、confirmed=true、quotedAt、cardId、currency=crystals、price、balance、walletRevision。只在当前登录的中央车站或巴拉布城东确认。购卡核对钱包和 79 盒晶，发一张待用卡。用卡核对原购买回单，价格为零，消耗该卡并发药水。两步均不消费舞龙券。
- 卡片回单与普通券回单的请求号不能串用。丢失回信可查同一原单，回放返回原来的收支、目前的包裹和余额。用卡不产生第二笔购卡，不增加商城积分。

### 蓝色花儿（第 670 批）

- 院子视图仅在花开且房主的密使体验有效时带上 `yard.garden.blue`，旧回包或字段缺失时照常展示。房主离线也按本次读取时间判断，访客不接收房主的体验记录。
- `POST /api/yard/action` 的 pollinate 操作沿用房主与北京日期。写入时重新核对房主资格，决定结一颗还是两颗。访客只得一罐蜂蜜，授粉记录和次数各加一次。harvest 沿用已摘数量，按剩余空位最多取一百颗。断线后重读，避免重复操作。

### 家具礼物箱（第 671 批）

- `GET /api/home/inbox?summary=1` 统计本人全箱来礼和未读。去掉 summary 后返回最近一百封，传 before 继续翻页。未读不受页码影响。每封来件带有可否回赠和已回赠时间。
- `POST /api/home/inbox/read` 只提交来件 id，重复确认保留原时间。家具送达就已入仓，确认不会再加一次。
- `POST /api/home/gift` 新增 returnGift。带来件 replyTo、收件人 recipient、itemId、quantity、message、confirmed、requestId、scene、server。需在自己的院子或格子屋确认，核对双方好友关系、原送礼人、来件已读、库存与容量。同一封来礼只关联一单，按原单重试不重发。普通送礼仍独立。

### 阿瓜借绳（第 672 批）

- `GET /api/jump-rope` 在湿地读取本人背包、已有跳绳、借据和本次确认票。打开、刷新和取消均不借绳。
- `POST /api/jump-rope/action` 按 borrow 或 return 提交 action、scene、server、ticket、loanId、requestId 和 confirmed。借绳出具借据，归还时须与借据对应。核对当前站点、背包容量和物品，回单与背包同一事务。用同一单核对旧回信时附当前状态。
- 借绳标记只对借出的物品生效，自有跳绳保留。没有计时扣费、胜负回调或开窗奖励。

### 第五季花粉赛的放飞顺序（第 678 批）

- 沿用 `POST /api/farm/action`。放飞时由服务端核实参赛资格并与行程一起写入，不增加客户端参数。收粉同时核对原赛段、当前赛段及本人农场。未参加的照常收粉。
- farm_pollen_trips 表增加可空的 wing_eligible。新行程分别记 1 或 0。旧行程保留空值，只在报名早于放飞且放飞与领取同属本场时计分。旧回单优先返回，不重算分榜。

### 清凉夏天交通工具设计赛（第 679 批）

- `GET /api/summer-design` 读当前期和自己的参赛进度。`POST /api/summer-design/action` 用 read 和 period、page 翻页或查往期，用 view 和 period、id 看公开画稿。每页四幅，作品仅给出本人标记。待审核画稿只供作者和主持人查看。
- 写入需 action、owner、period、scene、server、version、ticket、requestId、confirmed。画室 submit 附 content 和 forReview，withdraw 附 id。投票期 vote 附其他作者的作品 id。按原请求核单，读写均核对身份、场景和可见范围。换期后不在新一期重发旧单。
- 主持人在本机用 `node scripts/review-summer-design.mjs <存档路径> list` 列出待审稿，同一命令把 list 改为 `preview <稿号> <新文件.svg>` 可看画。人工查看后用 `approve <稿号>` 通过或 `reject <稿号>` 退回。退稿和撤回清除笔迹。此流程独立于普通展示墙。

### 八月论坛竞猜（第 680 批）

- `GET /api/forum/august` 读本期，`POST /api/forum/august/action` 用 read 和 week 读本周、上周或本人更早的已提交期次。封榜前 answer 为空，历史比较取当年闭幕成绩。返回的 mine 与 history 仅限本人。
- preview 发送 topic 397840、owner、scene、server、week、gold。输入整数 0 至 302。guess 另需预览票 ticket、requestId 和 confirmed。按本人、期次锁定，核对原始提交时不覆盖其他周。页面丢回执后只读原期查看是否已提交。
- 独立保存于 forum_august_guesses。不会写入七月论坛、伦敦推推选择或奥运比赛。不增加领奖接口。

### 爱美的毛毛虫（第 681 批）

- `GET /api/caterpillar` 读本人两章进度、当前场景和书签。`POST /api/caterpillar/action` 按 action、step、ticket、requestId、confirmed 核对所在场景及进度。采叶另认本次进入牧场的记录，刷新或换站不会多给。
- buy 另传 currency 为 coins、price 为 50、balance 为本人确认的余额。余额变化需重新确认。扣款和 caterpillar_steps 在同一事务写入，原请求核对可取回买镜前后余额。回顾只读。

### 封印恶魔蛋（第 682 批）

- `GET /api/demon-seal` 查询本人两章进度、所持任务物、书签和已确认的编号洞命中。`POST /api/demon-seal/action` 只收 action、step、ticket、requestId、confirmed。地点、进场、数量和命中由服务端核定。
- demon_seal_steps 逐步写收据。羊皮卷、龙嘴、冰淇淋各认本次入场，换站或刷新不增加次数。demon_seal_hits 只记本人已答应作作后在编号洞打出的有效伤害。无需打倒巨蚊兽。书签可回顾，结局不产生新奖励。

### 蜂蜜的诱惑（第 683 批）

- `GET /api/honey-story` 读本人当前任务、院子授粉日限、背包蜂蜜和已经确认的三步记录。`POST /api/honey-story/action` 接受 action、step、ticket、requestId、confirmed。enroll 需本人在公共场景，agree 和 finish 还须在盒子广场。
- honey_story_steps 记录每一步发生时的累计授粉数。按院子成功授粉的累计数减去答应时的累计数计算任务进度。可跨日、换站和换帽。用库存或交易次数不能补任务。核对原单不再写进度。

### 六月精灵战斗经验（第 684 批）

- 沿用 `GET /api/spirits` 和 `POST /api/spirits/action`。临近及处在六月活动时，event.june 给出本机开始和结束时刻。普通试炼开战记录 trialOrigin，镜像首胜开战记录 mirror，活动期内单列 xpEvent 为 june 及对应截止时间。
- 保留旧局开战时的倍率。客户端只选参战精灵和行动，不提供倍率。普通试炼盒币、每日上限和镜像首胜资格分别核算。

### 跑跑车库的好友（第 685 批）

- `GET /api/garage/neighbors` 仅读取本人的标识、木牌状态和有效邻居。`POST /api/garage/neighbors` 提交 action 和 sign，post 挂牌，remove 收牌，card 另带刚看到的 peer。点名片时复核双方站台、房间、木牌、好友和屏蔽状态。
- 木牌只存本机进程内存，不读取地理位置。名单与农场分开。不会自动添加好友、改变访问或挑战权限。

### 派对道具（第 686 批）

- `POST /api/parties/action` 增加 tryProp。提交本场 id 和字符串 itemId，范围为鸡蛋 12133、烟火 12134、彩带 12136 和番茄 12135。核对有效时段、本人签到、站台、保存位置与当前房间，私人派对还要确认主办人和院子访问权。
- 成功只返回本次试用 prop，不修改派对、库存或角色信息。不向同场其他玩家发消息。取消、离场、断线或散场后不再播放迟到的效果。

### 赛车换色（第 687 批）

- `GET /api/garage/catalog` 的 sprayPaints 给出九色与场次，原收藏的 paints 仍是三色。本人车辆按实例独立记录 paintVersion，旧车缺省为零。访客及比赛快照仅显示颜色。
- `POST /api/garage/action` 增加 sprayCar。带 owner、server、instanceId、paintId、previousPaintId、version、requestId 和 confirmed。空串恢复原画。确认时检查本人车库、车辆状态、版本和解锁场次。车库更新和原单写入同一事务。

### 旧版打坐（第 688 批）

- `GET /api/kunta/meditation` 核对本人道场的打坐进度与时间。`POST /api/kunta/action` 使用 meditate，mode 可选 start、pause、resume 或 finish。确认本场次、当前版本、站台和本人在场状态后执行。check 仅核对原操作号和当前进度。
- 只记录当前角色在本人道场的有效时间。停止、断线或换场保存已核实的进度，收功只结算一次。返回实得隐卫经验、余秒和最近一次收功记录。

### 咖啡馆人物猜猜猜（第 689 批）

- `GET /api/coffee-quiz` 在咖啡馆一楼读取本人答卷和当前题目。未作答的后续题目、未猜中的答案和解说不返回。
- `POST /api/coffee-quiz/answer` 核对玩家、场景、站台、轮次、题号、选择、作答票、请求编号和确认。只能回答当前题，已试的答案不能重选。已有记录可跨站读回，重新登录后须用新票答下一轮。

### 太极鼓督促训练（第 690 批）

- `GET /api/kunta/sparring` 拜访时随场景返回督促资格。可督促时给出当前训练编号、截止时间和临时票。房主的训练卡只显示总次数和时间变化。
- `POST /api/kunta/action` 的 urgeTraining 按确认时的剩余毫秒计算，按来访者和目标场次去重。mode 为 check 且带原请求编号时只查本人旧单，不补交。

### 寻找侏罗纪校际夏令营（第 691 批）

- `GET /api/jurassic` 读取本人本届手册、校队合计和个人贡献。map=1 只取当前场景的恐龙蛋可见性。
- `POST /api/jurassic/action` 处理 join、pick 和 deliver，确认前复核本人、站台、现场、赛程、学校和预览。校分改变须重新预览。同校同地一枚，已交蛋不能再翻倍。check 按本人请求编号查单，read 仅回顾本人参加过的年份。
- 积分随原胜场或复活事务记入。新入校不补以前的成绩，重复查收和拾取战利品不增加分数。

### 蝴蝶之家密使蝶位与核对召唤（第 692 批）

- 在本人的农场使用 `POST /api/farm/action` 的 checkSummonButterfly，提供原 requestId 和 kind。查询本人该笔召唤，核对请求不补单、不写流水、不扣费。found 为 false 也不能排除原请求仍在途中。仅同一角色、同一蝶种、同一编号的重试按原单处理。
- 召唤时按服务端时刻判定常规位和密使临时位。到期时保留在家和在外的蝴蝶，不追扣已用的临时位。付费提前开启只针对第 2 至 4 个常规位。

### 院子委托（第 693 批）

- `GET /api/yard-stories` 读取本人两项手记、三种草的柜存与提交凭证。进度归亲手打扫、除草的盒号，和院子收获在同一事务内记录。开始打扫、点花和重复点已经拔过的草均不计。
- `POST /api/yard-stories/action` 处理 sweep 和 cow 的 enroll、agree、finish。后两步须本人到场，分别在盒子广场、牧场办理。check 仅核对本人原请求，不创建回报。没有单独增加进度的接口。

### 梦乡惊现怪兽（第 695 批）

- `GET /api/dream-monster` 读取本人手记、当前点位、佩戴情况、沿途记录和本次操作凭证。任务进度与本章确认记录保持一致。
- `POST /api/dream-monster/action` 支持 enroll、report、ask、pickup、return 和 scare。拾取时核对五个地点之一、当前束数和轮换点。最后放响须在梦乡佩戴太空头盔。check 只查原单，找不到时不补交。

### 寂寞的水獭（第 696 批）

- `GET /api/otter-story` 读取两章手记、戴帽情况、冰西瓜持有量、套餐和游戏、演出进度。只有在对应步骤新做的套餐、新开且同站胜出的果实大丰收、本人院子里完整演出的《丑小龙的梦想》才计入，各自由原玩法结算时记下。
- `POST /api/otter-story/action` 依次处理 enroll、horse、child、hut、continue、report、ask、melon、mother、invite、finish。核对当前站台、地点、步骤、凭证和所需条件。核对五块冰西瓜不消耗物品。check 只查看已确认的原收据。

### 一月密使礼包与可乐飞船（第 697 批）

- `GET /api/envoy` 的 envoy.snow 给出档期、当前资格、持有状态和领取记录。`POST /api/envoy/action` 使用 snow，传周次、跨年档期、确认票、明确确认及请求号。核对本人、中央车站、当前密使状态和车辆归属后写入赠车及领取凭据。check 只查原单。原商城购买、盒帽礼包和周薪结算保持独立。
- 可乐飞船的小车美容器沿用 `POST /api/transport/action` 的 paint，确认所处站台、场景、乘坐车辆及改色前状态。取消试色不会写入。

### 周四换榜与冠军礼收据（第 698 批）

- `GET /api/sports` 沿用服务器当前赛期，页面计时从请求发出时起算。重新读榜、领取和核对原单期间停用旧计时任务，延迟回复不会延长领取期。
- `POST /api/sports/action` 的 claim 首次到账时以确认奖励的同一时刻回读榜单。核对旧单仍回传原奖励与当前状态。改期后单独查看收据，再由玩家选择赛期。未改动计分与奖品。

### 逗渡渡鸟与祝福南瓜灯（第 699 批）

- `GET /api/station/interactions` 的 finds 在巨石阵和农舍各增加一处物件。`POST /api/station/interactions` 沿用原物件互动，请求目标分别为 island-dodo-tease 和 cottage-lamp-bless。核对本人到场、距离、材料栏、每日共用次数和各自冷却。收到相同编号的已成交操作时读取原单。

### 金字塔圣诞拍卖会（第 700 批）

- 圣诞专场的出价与领帽分别用 `POST /api/auction/christmas/bid` 和 `POST /api/auction/christmas/claim`。按站台、场次和专场分开记账。领奖核对原站台、成交记录、是否已领、已有或寄售及背包容量。另存圣诞领取记录，八月旧记录与普通拍卖图卡仍保留。

### 食神奶奶宝典（第 701 批）

- `GET /api/professions` 返回本人的 chefBook.completed。`POST /api/professions/action` 的 chefPractice 按 skill 核对完整 steps。洗碗按顺序，另外三项核对目标集合。每人每项一条，重练可查进度。沿用 `/api/medals` 和 `/api/medals/action`，按已记本领核实领章资格，旧职业课独立保留。

### 隐卫冲冲冲的战绩回访（第 702 批）

- 道场挑战记录里，发起人的 rewards.wingTenths 可选，单位为十分之一翼。仅在原挑战回执的记分来源、项目、物品和本场经验相符时读取。守方和旧记录保持原格式，不补账。

### 足球小将双人合练（第 703 批）

- 沿用在线互动的 `gift-pair`，选择 `football` 邀请并附双方帽号。收到接受后按轮次执行 `footballStep`，两侧共用本场进度。每步都核对角色、现场和装扮。第六步成功才按 `hat_skill_rewards` 的材料领取记录结算，处理中断不凭客户端画面补发。

### 五处物件的六种取材关系（第 704 批）

- `GET /api/station/interactions` 在对应场景列出新物件动作。沿用 `POST /api/station/interactions`，分别检查站台、场景、距离、冷却、共用次数和容量。湿地树冠修剪、采摘分开计时。同一材料的多处来源由 `GET /api/craft/catalog` 提供，选定后按材料与物件名定位。

### 我的英雄梦征文（第 705 批）

- 书屋的 `POST /api/story/action` 增加 `heroRules` 和 `claimHero`，征文投稿使用 hero 主题，复用投稿、列表、阅读、撤回操作。普通故事与征文分开显示。领取复核本人、作品、奖项、背包、寄售和原单。
- 本机管理脚本 `scripts/review-studio.mjs` 提供 `hero-list` 查看已审未评的征文。`approve` 只通过审阅，`hero-merit` 和 `hero-grand` 分别选为优秀奖和一等奖，`reject` 退回。评奖只在本机脚本办理。

### 训练徒弟（第 706 批）

- `GET /api/kunta/sparring` 在本人道场同步时给出本场与最近一次带徒记录，正式徒弟才有对应的名额和本场回执。
- `POST /api/kunta/action` 的 `coachPupil` 核对站点、训练场次、师徒关系及确认信息，一次写入师父所得、徒弟人气和回执。回信丢失后按原请求只读核对，换站后可重读当前场次。

### 咖啡馆美人计（第 707 批）

- `GET /api/coffee-rally` 读取本站队伍人数、赛况和本人的选择。练习题、上局与纪念卡单独查看。其他队员的盒号及未揭晓的选择不公开。
- `POST /api/coffee-rally/action` 可选边、离队、开局、抢答、按原请求核单。站队跟随当前会话，开局锁定成员，换站只可旁观，回原站可接续。胜方卡由结局和成员名单确定，不另外写入背包。

### 绿洲拾旧货（第 708 批）

- `GET /api/oasis/finds` 读取本人当前时段的七个地点、可卖数量和拾取回单。`POST /api/oasis/finds/action` 支持确认拾取和只查原单。
- 拾取要求本人在本站绿洲，核对本次入场及日期，同时检查实时脚步和存档位置。回执与背包一起保存。回收仍由火焰山七大大的旧货铺办理。

### 绿洲猜绝版盒帽（第 709 批）

- `GET /api/oasis/hat-quiz` 读取本人当前图谜、错题订正与已答记录。`POST /api/oasis/hat-quiz/answer` 核对所在的绿洲、当前站、轮次、题号和选项。每题最多尝试三个不同选项，答对后只读回顾。
- 回信中断时读回本人答卷核对，重进后可继续。与站台题库、咖啡馆猜人物、绿洲拾旧货分别记录。

### 试炼通关加赠（第 710 批）

- `GET /api/spirits/course-gifts` 读取当前未开齐原箱的场次、待领份数、最早一份和最近一份。可附本人战斗编号 fightId 查原领取记录。
- `POST /api/spirits/course-gifts/action` 以 claim 确认所选的 egg 或 coins。先核对本人、当前试炼地点、战斗、原箱和库存。保留最近领取入口，原单按战斗查询。领蛋复用手动孵化，不占用免费新手名额。

### 冰淇淋球的独立研发（第 711 批）

- 自家农场 GET /api/farm 的 farm.seedCenter.scoop 是独立条目。缺少条目的旧响应仍可用原有五张卡和满天星。research 到时转为 ready，exchanged 记录已换次数。
- POST /api/farm/action 沿用 startSeedStudy 与 exchangeStudiedSeeds，recipeId 为 study-scoop，版本 1。使用回包报价和当前站台，换种时提交本轮研发编号与已换次数。异站只读回进度，原单核对仍需在原站。雪花沿用 buy，赛车沿用车库的 exchangeCar。

### 推推小游戏勋章（第 712 批）

- `GET /api/medals` 的 `wall.rows` 在原有行后追加六条 `source=minigame`，返回 `game`、`owned`、`eligible` 和本人最高分 `best`，无成绩时为 `null`。按 `score_bests` 的分数降序、上榜时间和站号升序选取。无六项进度时保留旧墙的签单内容。
- `POST /api/medals/action` 沿用 `claim`、`wear`、`remove`，按本人有效成绩查资格。提交编号、票据和请求号，分数与站台均不由客户端指定。换站或墙面有更新时重读，原领取记录和佩戴位分别沿用 `inventory.medals` 与 `profile.medal`。

### 梦想之藤与扭蛋币（第 713 批）

- `GET /api/dream/catalog` 增加 `capsuleFlight`，旧目录缺此项时保留原选项。本人在自家院子用 `POST /api/dream/action` 提交 `fly` 和 `id=capsule`，随单确认成本、概率和日期。服务端校验当日资格，按放飞记录结算。失联可重读 `dream.viewer.flight.last`。
- `GET /api/fortune` 及动作响应的 `fortune.capsules.balance` 包含可用放飞所得。`dreamEarned` 为累计所得，无此字段时按零计，不改变当天战斗计数。消费仍走原 `spin` 及 `id=capsule`，须已登记隐卫。

### 翻格子与蘑菇洗手池（第 714 批）

- `GET /api/farm/flip` 在第 4 版规则下返回 `paperStock`。奖品保留原 `cropId` 种子分支，增加 `materialId=31000001` 的 3 张纸板分支。发放进入本人格子屋 `workshop.quantities`，不叠到种子栏。
- `POST /api/farm/flip/reveal` 和 `POST /api/farm/flip/chance` 沿用原请求。翻牌和购次都先检查余量，材料不足以容纳 3 张时返回 `MATERIAL_CAPACITY`。重读奖品不重新抽取或入账。

### 隐卫合成补购橡皮筋（第 715 批）

- `GET /api/kunta` 在本人已登记且本机钱包可用时返回 `bandShop`。`POST /api/kunta/action` 的 `buyBands` 提交角色、场景、站号、当前配方、装备实例、库存和报价。校验隐卫进度与钱包版本后同步扣款入库，返回 `bandPurchase`。
- `checkBands` 以本人和原请求号只读核对，找不到时 `bandPurchase` 为 `null`。跨站及再次登录可核单，不能补扣或借此推进合成。

### 幼龙帽双人猜拳（第 716 批）

- 沿用同场 `gift-pair`，以 `op: 'dragon'` 邀请，受邀者手动接受或谢绝。`dragonPick` 仅提交局号与本人手势。房间、站台、帽子和双方状态由服务端核验。
- 首位提交者收到自己的 `locked`，改手势无效。双手齐备才各自收到 `done`。平局重邀另开局号。退出只通知结束，不留下战果或扣款。

### 堂战贡献与昆塔手册换药（第 717 批）

- 堂战的 `combat.war.myContribution` 返回本人当局结算记录。`GET /api/kunta-club` 的 `club.contribution` 包含本次入堂累计、已用、可用、当日已记及上限、最近堂战和换药回单，换药凭据与入会凭据分开。
- `POST /api/kunta-club/action` 的 `exchangeTonic` 核对本人、堂、道具、价格、确认、凭据及请求号。原单带 `check:true` 只核对，不补扣。回执和现存道具分开显示。

### 昆塔手册与七色头巾（第 718 批）

- `GET /api/kunta-club` 增加 `club.scarves`，以当次入堂、累计贡献、背包余位、已有头饰、寄售及历史发放记录计算各色状态。白头巾原有入会流程保留。
- `POST /api/kunta-club/action` 的 `claimScarf` 用堂、物品、本人凭据及请求号确认。原单带 `check:true` 只查历史回执，不能借查询领取。换站重读时以当前背包和佩戴状态为准。

### 食神奶奶的厨师帽工坊（第 719 批）

- `POST /api/professions/action` 增加 `craftChefHat`，按本人和帽号核验课程、现存头饰、材料、拼装顺序和明确确认。沿用原职业帽的唯一领取记录。
- `checkChefHat` 只按本人和帽号核对历史领取或已有物品。不存在时不发帽，已领、满包和寄售状态均保留。

### 隐卫好友切磋与沙葫芦组合（第 720 批）

- `GET /api/medals` 的 `wall.rows` 增加 `challenge-friend-1` 至 `challenge-friend-4`，按本人有效主动好友切磋结算计算 `count`。领取沿用原勋章操作。
- `GET /api/achievements` 保留原有 `groups`，另在 `challenge` 展示 `friends` 组。`POST /api/achievements/action` 用 `collect` 核对本人、站台、所在场景、四章和确认凭据，同一组合只兑现一次。

### 摩根银行的存款与取息（第 721 批）

- 在本人所在站的银行里用 `GET /api/bank/interest` 查看 `earning`、`legacy`、`whole`、`remainder`、`claimable` 和 `nextAt`。查看不会开通计息。余额变化时按时间分段结转。
- `POST /api/bank/interest/action` 接受 `start` 与 `claim`，校验本人、会话、站台、场景、报价、版本和确认金额。确认时多攒出的整币留到下次领取。`check` 按本人和原 `requestId` 只读核对，查无回单不会重新交易。

### 点亮德智体与双倍取材（第 722 批）

- `/api/professions` 的 `professions.citizen.activity` 和 `/api/station/interactions` 的 `station.activity` 给出三球点数、剩余次数、可否开启、起止时刻与背包空位状态。`POST /api/professions/action` 的 `boost` 核对本人、当天、确认和原请求号。
- 取材回单的 `material.quantity` 仍为基础一份。`activity` 说明本次球种、增加点数与 `doubled` 是否另有一份同款材料。按结算时间判定，重查旧单不再授予点数或材料。

### 在场景物件旁拾取盒币（第 723 批）

- `/api/station/interactions` 在 `station.pickups` 里按物件返回未领数、最早一笔 `next` 与最近一次拾取 `latest`。`next.id` 沿用原取材回单号。
- `POST /api/station/interactions/coin` 的 `pickup` 核对本人、站台、场景、原取材号与确认。`check` 只查原单。重查返回原交易的 `before`、`after` 与当前钱包，已领的币不再入账。

### 魔晶射线、召蝶与花粉分榜（第 724 批）

- `GET /api/farm` 的 `boostRules.allowedOnMature` 为 `false`，`requiresPlantIdentity` 为 `true`。服务端按原株种植时间、实际成熟时间、次数、增产和水晶余额给出 `plot.canBoost`。
- `POST /api/farm/action` 的 `boost` 同时提交 `plot`、`cropId`、`plantedAt` 和 `requestId`。同一份参数加 `check:true` 只查旧回单。原株已收也能核对，查不到不会补扣水晶。

### 好友挑战第二组和狼头喇叭（第 725 批）

- `GET /api/medals` 在 `wall.rows` 返回 `challenge-friend-5` 至 `challenge-friend-8`。`GET /api/achievements` 在 `achievements.challengeMore` 增加 `friends2`，第一组和旧分组保留。
- `POST /api/achievements/action` 使用 `collect`、`friends2` 和本人确认的原凭单核对四枚收藏。十个装备实例、密令、枸杞与组合回单同时入账，重复查单不重复发奖。

### 好友挑战第三组和大手巴掌（第 726 批）

- `GET /api/medals` 续接 `challenge-friend-9` 到 `challenge-friend-12`。`GET /api/achievements` 的 `challengeMore[1]` 为 `friends3`。旧组计数仍按各组上限显示。
- `POST /api/achievements/action` 用 `collect` 和 `friends3`。核对收藏、背包容量和密令余额后，同一笔事务写入十个 `local:big-palm`、150 枚密令、五份 `60040010` 和组合回单。

### 好友挑战第四组和隐卫战甲（第 727 批）

- `GET /api/medals` 续接 `challenge-friend-13` 至 `challenge-friend-16`。`GET /api/achievements` 的 `challengeMore[2]` 为 `friends4`，只发 `hat:10373` 一顶。
- `POST /api/achievements/action` 以 `collect` 和 `friends4` 核对身份、收藏、寄售、当前帽栏及确认单。首次写入随背包同事务提交，重复请求只读原单，保留旧数字帽号。

### 看配方选蝶和回程换种（第 728 批）

- `GET /api/farm` 和 `POST /api/farm/action` 沿用现有契约。`ui.goal()` 区分培育中心、单张配方和独立满天星，只有本人在自家才返回库存与缺口。
- `ui.returnGoal(panel)` 只读自家农场后再打开原入口，核对当前角色、站台和配方。`sessionStorage` 不可用时仅在当前页面保留目标。核对不代为放飞、研发或兑换，也不改第五季计分。

### 中央车站拾荣誉（第 729 批）

- 中央车站的 `station.honorPickups` 按角色和物件提供 `count`、`next`、`latest`。`POST /api/station/interactions/honor` 的 `pickup` 要求本人停稳在物件附近，核对站台、队首和确认标记。
- `check` 只读该角色的原单。待捡荣誉使用独立编号，不与盒币单通用。荣誉或经验已满就保留该枚，写入失败回滚。

### 画给妈妈的母亲节涂鸦（第 730 批）

- `POST /api/paint/action` 的 `submit` 使用 `topic: mother`、`forReview: true` 和 `confirmed: true`，沿用笔迹、原单号、每日次数及作品总额。专题 `list` 区分本人和匿名墙，`view`、`withdraw` 按画稿编号处理。
- 本机审稿沿用 `scripts/review-studio.mjs`。公开响应只展示匿名作品，不返回昵称或盒号。待审、退回与撤回均不进匿名展。

### 摩羯座盒帽跳舞看星图（第 731 批）

- 沿用现有同场动作和穿戴资料。`local-avatar-actions.js` 仅在新一段舞蹈开始时按帽号 10358 决定是否显示星图，不额外广播状态。
- `UI/native-action/capricorn-chart-v1.svg` 在普通游戏阶段载入，装饰不接收指针操作。服务端、物品归属与存档不变。

### 普通副本岔路和途中箱（第 732 批）

- `GET /api/kunta` 在 `kunta.forks` 按区域 8、14、9 返回本人的左右探路记录和箱子原单。旧客户端可继续原有路线。
- `POST /api/kunta/action` 增加 `exploreFork` 和 `openForkChest`，核对站台、场景、首胜、路线、版本和确认单。箱子记录余额变化，重读保留原单与当前钱包。

### 珊珊的六月小记者考核（第 733 批）

- `GET /api/junior-june` 返回本人的三份稿及进度。`POST /api/junior-june/action` 的 `story` 只限公共书屋，`news`、`memo` 与 `withdraw` 核对现场、作者、版本和原单。
- `scripts/review-junior-june.mjs` 单独审核考核稿，建议通过只作签收。普通作品、原选拔稿与见面会记录独立。

### 城郊顾客接力收购（第 734 批）

- `GET /api/farm/deliveries` 和 `POST /api/farm/deliveries` 继续返回订单与本人近 40 笔收据。`panda-guest` 追加在原清单之后，按 Panda 神已有好感判定。
- 介绍和查看报价只读。新单要核对本人自家农场、会话、站台、作物和余额，消耗、结算、好感与回单同事务处理。

### 精灵镜像轮换出战（第 735 批）

- `GET /api/spirits` 的 `spirits.mirror.partyVersion` 为 1 时支持轮换。`POST /api/spirits/action` 的 `startFight` 可带 `team`，`fightTurn` 选择 `switch` 和 `nextId`。不接受客户端指定经验。
- `fight.reward.base` 为本场基数，`shares` 列出各自实伤、等级折算、经验和升级。原有 `earnedXp` 统计全队实得值，掉蛋、材料和赛季沿原规则结算。

### 隐卫补给站的2B铅笔（第 736 批）

- `GET /api/kunta` 对已登记的隐卫返回 `pencilShop`。`POST /api/kunta/action` 的 `buyPencil` 要求本人在线、原站原场、空闲、版本及报价有效。核对 `relic:61020013`、`secretOrders`、价格和余额后，返回 `pencilPurchase`。
- `checkPencil` 只收动作、`owner` 和原 `requestId`，允许换站查本人订单。`pencilPurchase.after` 是成交时余款，当前密令读最新背包。未找到原单时不补买。

### 访友节水带回一滴水（第 737 批）

- 好友农场的 `viewerResources.waterSaving` 提供当前访客的累计数、上限及该主人是否领过。水量来自访客自己的仓库。
- `POST /api/farm/action` 的 `closeWater` 携带 `owner`、`server`、`round`、`requestId`。`savedDrop` 标明本次增量、原因、领水前后数量和累计数。旧版不带访友单号的请求不追发。

### 访友抵达和每分钟落阳光（第 738 批）

- 到访时 `viewerResources.visitSun` 带 `owner`、`server` 和专属 `drops`。自家原有掉落保留，额外的 `farm_visit_sunlight` 表关联本次访问。
- `POST /api/farm/action` 自家沿用 `collectSun`，到好友家用 `collectVisitSun` 携带 `owner`、`server` 和 `dropId`。核对本人的位置、访问关系、有效期和容量，重查原球不重复发放。

### 好友车库同时研发六辆（第 739 批）

- `GET /api/garage/workshop` 返回 `workshop.researchQueue`、`researchLimit`，旧字段 `activeResearch` 保留。未收的订单预留车库容量。
- `POST /api/garage/workshop/action` 的 `startPair` 和 `startFriendResearch` 追加时校验 `expectedActive`。`finishResearch` 指定 `jobId`。在研数变化、装满六辆或提前领取时不扣新料，不重复入库。

### 老精灵还是新精灵（第 740 批）

- `GET /api/tuitui/spirits` 返回本期和个人往期。`POST /api/tuitui/spirits/action` 支持 `read`、`post`、`withdraw`、`claim` 和 `check`。写入按账号、站台、场景、期次、版本和单号核对。
- `server/review-spirit-topic.mjs` 供本机主持人预览、通过、退回、取消资格与 `finalize` 封榜。待审稿未清时不能封榜。已领不再结算。

### 玲珑蛇与灵蛇之珠车（第 741 批）

- `GET /api/garage/workshop` 的 `catalog.showcase` 增加 `41000055`。`workshop.transport` 列出驾照、背包余量、忙碌状态和配方。
- `POST /api/garage/workshop/action` 沿用 `buyShowcase` 购车。`makeTransport` 复核指定赛车实例、闲置车饰、驾照、物料和本人车库。`checkTransport` 可在当前站台取回购车或制造的原回单。

### 搞怪系列赛车与驶坨坨（第 742 批）

- `catalog.showcase` 增加 `41000056` 至 `41000060`。`buyShowcase` 核对本人市场、报价、币种和余额，按所选车辆单独入库。
- `makeTransport` 仅认 `41000056` 的本人实例、`charmId` 为 `42000031`、`vehicleId` 为 `40031` 的组合。`checkTransport` 同时兼容玲珑蛇和搞怪系列两条路线。

### 营救米诺的四宫挑战（第 743 批）

- `GET /api/spirits` 的营救视图按本局 `revision` 给出各宫 `count`、`total` 和 `next`。无版本的旧进度保持三战，新建局每宫五战。
- `POST /api/spirits/action` 使用 `startMino`、`startFight` 的 `trial` 和 `mino` 凭据、`openMinoChest`、`escortMino`。头领等级、胜局推进、四宫完成和奖励均核对本局记录。

### 暑期剧情「黑衣人的阴谋」（第 744 批）

- `GET /api/summer` 的 `summer.books.shadow` 给出当前章节的步骤、场景、票据和手记。`POST /api/summer/action` 校验本人当前站台、现场与 `ticket`，重复请求按原 `requestId` 核对。
- `ask` 以 `facet` 区分菠菜和米诺，顺序不限。`trace` 依次接受 2、0、1，按已完成的 `marks` 续查。在第 6 步结束，章节记录与旧任务共存。

### 暑期剧情「迷你小绿仙」（第 745 批）

- `GET /api/summer` 返回 `summer.books.tiny`，在 `shadow` 完成前保持锁定。`POST /api/summer/action` 按 `mino`、`inspect`、`carry`、`trial` 和末步判断依次推进。
- `trial` 在绿洲按 `guard`、`strike` 记两次。中途写入 `marks`，已确认的旧票据不能再发招。不改真实精灵战斗、属性、掉落和货币。

### 暑期剧情「特别的交易」（第 746 批）

- `GET /api/summer` 的 `summer.books.remedy` 仅在 `shadow` 和 `tiny` 完成后解锁。`POST /api/summer/action` 按 `plan`、`poster`、`sale`、`float`、`offer`、`receive`、`rescue` 处理。
- `poster` 的 `facet` 可按任意顺序点满四角，重复不推进。交换只在码头按指定顺序接受两种解药，回单分开保留。

### 公民盒帽系列的太空头盔勋章（第 747 批）

- `GET /api/medals` 的 `cap-space` 单列 `hasHat`、`wearing` 和 `owned`。商城 `POST /api/claims` 领取后，`PATCH /api/profile` 确认实戴本人永久 `10007`，兼容 `space` 旧值。
- `POST /api/medals/action` 通过 `wear`、`remove` 配合原 `ticket` 与 `requestId` 改变展示，不能直接请求授予本枚勋章。

### 书屋四个开头的故事接龙（第 748 批）

- 沿用 `GET /api/story` 和 `POST /api/story/action`。`submit` 的 `content.topic` 增加 `relayBell`、`relayLetter`、`relayBubble`、`relaySeed`，分题展示已通过的作品。
- `content.text` 仅存续文，题目为 1～24 字，续文为 10～800 字。开头由阅读页另排，重复附上开头会提示 `STORY_OPENING`。

### 足球小将首发训练册与带球三招（第 749 批）

- `GET /api/professions` 返回 `debut`，列出进度、材料、当前示范与上次收据。`POST /api/professions/action` 用 `action=debut`，按 `op` 区分 `begin`、`finish`、`cancel`、`unlock`。
- 核对 `owner`、`ticket`、`requestId` 与当前站台。材料按 `71000017`、`71000023`、`71000024` 逐项核对，复练样本只写训练册，解锁不动背包。

### 免费拼装探戈 12 和停球三招（第 750 批）

- `GET /api/professions` 的 `debut` 升为第 2 版，增加 `assembled`、`stops` 与职业帽状态。原有带球记录可继续。
- `POST /api/professions/action` 使用 `action=debut`、`op=assemble`，核对 `hatId=10315`、四片 `parts` 和 `confirmed`。沿用原帽架回执，`awarded` 区分新领和已有。停球课仍按 `begin`、`finish`、`cancel` 操作。

### 勇闯幽灵古堡（第 751 批）

- `GET /api/kunta` 的本人 `kunta.castle` 记录钥匙、累计步数、当前格、待战机会和最近回执。`POST /api/kunta/action` 的 `startCastleBook` 校验实际场景与 `sourceId`。发条星球要先通过 `enterCastleClock` 确认内页。
- `rollCastle` 核验站台、进度、钥匙和确认。`startCastleKing` 按当前面具格开战。断线离场或超时可以回车站重进本格，主动撤退或战败则消耗机会。成绩在 `kunta.expedition.receipt.castle`，装备编号为 `mask:ghost-king`。

### 古堡随心卡自选步数（第 752 批）

- `POST /api/kunta/action` 增加 `useCastleCard`。校验本人、现站、确认、`rolls`、`steps`、`distance`、`price`、`balance`、`walletRevision` 和隐卫版本。`castleRoll.payment` 记录付款，旧进度缺少 `cards` 时按零张处理。
- `checkCastleCard` 只用本人和 `requestId` 核对原卡单，返回现有 `kunta` 和 `boxCrystals`。查不到时 `castleRoll` 为空，查询不产生新扣款。

### 勇气之翼采粉赶赛（第 753 批）

- 本人 `farm.pollen.wingWindow` 和 `viewerResources.wingWindow` 共用 `pollenWindow`，包含 `week`、`opensAt`、`closesAt`、`sendBefore` 与 `joined`。访友只得到自己的赛程和参赛状态。
- 采粉行程的 `wingUntil` 为本次可赶上的截止时刻或 `null`。沿用 `pollenSlot` 和实际收粉判定，未改变计分和掉落。旧环境无赛季模块时不新增窗口。
- 三场联测保持同一账号。领取 `finale` 后同站同单返回原收据，换站后旧票不能使用，新票再领仍被拒绝。核对余额、精灵蛋和小家背景均仅增加一份。

### 阿瓜的蛤蟆跳绳（第 754 批）

- `GET /api/agua-jump` 返回本人的在场信息、票据、开局时间、节拍和最好成绩。`POST /api/agua-jump/action` 接受 `start`、`cancel`、`finish` 和 `check`。
- `finish` 核对开局站台、时长与 `roundId`，用 `beats.mjs` 重新判定 `offsets`。查询原单只返回已成功的操作。

### 乐翻翻的盒子吉尼斯（第 755 批）

- `GET /api/box-record` 给出 `record.step`、`goals`、`progress`、`series`、`openThrough` 和操作记录。`POST /api/box-record/action` 接受 `enroll` 和 `check`。
- 湿地成绩在跳绳结算时更新。魔球用 `zumaRun.runId` 关联每关的有效分数，逐关核对同站同局和原始游戏票据。

### 打扫好友小家一百次（第 756 批）

- `GET /api/box-record` 将 `openThrough` 扩到 3，由 `record.progress.sweep` 保存合格次数。
- 沿用 `POST /api/yard/action` 的 `start` 和 `sweep`。持票的本人完成清扫后，在同一事务中写入院子和任务。核对进度只读挑战簿。

### 游戏大棚双人对战（第 757 批）

- `GET /api/duel-blocks` 返回本人的可用桌、当前桌和最近战绩。`POST /api/duel-blocks/action` 处理 `create`、`join`、`sync`、`key`、`leave` 和 `check`。
- 服务端按时间推进双方棋盘，按本人 `seq` 依次处理操作，原单重放不重复落块。等待名单按同站和屏蔽关系过滤。

### 游戏大棚对战三胜（第 758 批）

- `GET /api/box-record` 返回 `openThrough=4` 和 `record.progress.duel`，上限为 3，达标后待进入第五关。
- 沿用 `POST /api/duel-blocks/action` 的终局结算，核对任务阶段及双方开局时间。胜负与任务同一事务保存，界面只读刷新。

### 小蜜蜂授粉与吉尼斯奖杯（第 759 批）

- `POST /api/yard/action` 的 `pollinate` 成功后更新 `record.progress.pollen`。`GET /api/box-record` 返回奖杯持有及仓库状态，第六步待领，第七步已领。
- `POST /api/box-record/action` 的 `claim` 要求本人在 BOX 乐园确认，写入一次领奖记录与 `local-box-record` 家具。`check` 按原单核对。

### 邮局感恩接力（第 760 批）

- `GET /api/postal/relay` 按本人已成功寄出的贺卡计算当年进度，最多三位不同收件人。接力面板不返回收件人或信件正文。
- `POST /api/postal/relay/action` 以 `claim` 确认年份、站台、票据、库存和时段。`check` 只查本人原单，领帽记录按账号去重。

### 科普周科学明星赛（第 761 批）

- `GET /api/science-week` 默认查本周，`week` 可指定本周或上一周周一。`POST /api/science-week/action` 接受 `enroll`、`open`、`answer`、`submit`、`claim` 及原单核对。
- 按本人在场状态、北京日期和试卷进度校验操作。奖品沿用 `inventory.caps` 的 `10036`，兼容旧数字编号。核对原单不重复发帽，不代替玩家换戴。

### 父亲节礼物与第五页剧情任务书（第 762 批）

- `GET /api/father-gift` 返回 `story` 与 `serverTime`，`step` 记录已确认的页数，`via` 提示登船路径。`POST /api/father-gift/action` 按步骤、选项、当前票据和请求号确认。
- `father_gift_steps` 对同一角色分别按单号和页码去重。`12832` 仅记为手记线索，交还时不取走背包物品，不授予道具或称号。

### 昆塔转盘与铁砂掌（第 763 批）

- `GET /api/iron-palm` 读取练习与首次记录。`POST /api/iron-palm/action` 提交 `record`，用本轮票据复核 `turns`、`hits` 和站台。
- `check: true` 配合原 `requestId` 只查本人练习单，不补发奖励，不能替其他角色登记。

### 推推点歌台的文字祝福卡（第 764 批）

- `GET /api/tuitui/dedications` 返回本人好友、当日已寄数、收寄件箱首页与票据。`POST /api/tuitui/dedications/action` 支持翻页、拆卡、寄出、撤回及原单核对。
- 歌名限 1 至 18 字，寄语限 1 至 24 字。当前站与会话、双向好友关系和发言限制均重查。每分钟最多寄 5 张，每个北京日 100 张，撤回不退次数。原单核对不恢复已失效的卡。

### 盗梦危机的红蓝卫队与沙漠首战（第 765 批）

- `GET /api/dream-war` 读本人房间、队伍、到场与当前战报。双方出齐前只公开是否出招。
- `POST /api/dream-war/action` 以同站同场的连接核对准备、回合和选择。`cancel` 撤本场，`leave` 结束约战，`check` 只按原请求号核对结果。

### 盗梦危机的六地争旗与反抢（第 766 批）

- `GET /api/dream-war` 增加 `route`、`quota`、六地旗色与 `room.offer`。计次按北京时间日切，战中跨日不阻止出招。
- `POST /api/dream-war/action` 支持 `offer`、`accept` 和 `decline`，按同一地点核对双方意愿。反抢后旗数相等进入 `decider`，只有本届胜方取得 `qualified`。

### 盗梦危机的冠军年兽战（第 767 批）

- `GET /api/dream-war` 通过 `room.beast` 返回本届挑战，`status` 区分进行、落败和胜利。按原房间资格和站台校验操作。
- `POST /api/dream-war/action` 支持 `beastStart` 与 `beastMove`。后者校验回合和出招，胜利后不能再开同一场或重复结算。

### 龙族之帽的五种变身（第 768 批）

- `GET /api/dragon-hats` 返回本人借戴状态、原帽、当前形态和确认凭据。`POST /api/dragon-hats/action` 接受 `borrow`、`wear`、`remove`、`return`，原单通过 `check` 核对。
- 物品号 `10225` 至 `10229` 只用于本机借戴，不替代 `10074` 的猜拳资格。

### 画室普通涂鸦的展出奖励（第 769 批）

- 画室 `paint` 的普通作品登记展出资格，作者可读 `exhibit`，以 `claimExhibit` 确认、`checkExhibit` 查单。
- 按作者和画稿内容核对已领记录。回单保存当时站台、金额和前后余额。

### 录像版蝴蝶之家与八张价签（第 770 批）

- `GET /api/farm` 的 `farm.pollen.videoHouse` 含 `kinds`、`levels`、`maxLevel`、`fastSlot`、`envoySlots`、`capacity`、`overflow` 与 `ticket`，旧 `house` 保留。
- `POST /api/farm/action` 的 `summonVideoButterfly` 复核本人、站台、蝶种、单价、快照、确认和请求号。`checkVideoButterfly` 按蝶种和原请求号查单。常规版和录像版共用库存与收据，原单辨明成交站和当时余额。

### 两盆糯米与本级经验条（第 771 批）

- `farm.ricePrice` 列出 `cropId`、`unitPrice`、`legacyPrice`、`legacyQuantity`。旧株另带 `riceLegacy`，旧株和新株共用产品编号 `22000025`。不拆分为两种任务物品。
- `saleAllQuote.items`、`saleAll.items` 的糯米行和单卖 `sale` 保留总数量与实收 `coins`，另列两档单价和旧价成交份数。单卖糯米与批卖均核对原请求号和报价，旧回单按原样查回。
- `sell` 和 `sellAll` 的核单沿用原请求参数并增加 `checkOnly: true`。仅在本人自家农场读取原单，匹配后返回 `checkOnly: true`、`replayed: true` 以及当前库存。无单返回 `409 FARM_SALE_NOT_FOUND`，无需出售、扣库、增币或计入任务。

### 分享你的秘密趣事簿（第 772 批）

- `GET /api/tuitui/tales` 读取本期和本人的往期索引，`POST /api/tuitui/tales/action` 只提交选项键。过期后首次查看固定结果。
- 权杖 `16049` 与聚光灯 `16003` 直接按件入包。本人本期只保留一笔领取回单，查单不重复发放。

### 推推模板设计赛（第 773 批）

- `POST /api/tuitui/templates/action` 区分 `read`、`submit`、`wear`、`reset` 与 `withdraw`。底色和边框取自预设，拼花十六格至少有一个图案。
- 读展架时按本人和作品当前状态核对可用范围。使用和投稿分别记录，重查不新增作品。

### 蛇舞新春涂鸦与新年征文（第 774 批）

- 画室 `snake` 与书屋 `newYear` 私稿分开存放。`yearRead`、`yearSave`、`yearErase` 处理私稿，`yearCheck` 按请求号核对结果。
- 私稿版本用于拒绝陈旧写入。正式送审仍走画室和书屋各自的投稿记录。

### 十二月周末的两场辅导员问答（第 775 批）

- `GET /api/weekend-desk` 读取两场安排与本人的进度。`POST /api/weekend-desk/action` 的 `answer` 核对期次、场次、站台和题序，`stamp` 要求在雪山。
- 旧期答卷和新期分开。回站重新读取答卷，不重复累计同一题。

### 推推的两道夏日明信片话题（第 776 批）

- `/api/tuitui/hot/action` 区分预览、保存、清空、贴出与撤下。只接收预设角色与短句组合。
- 地点足迹只记在私稿里。读者看到本站同题已展示的内容，不能从另一题或他人的私稿读取。

### 观影团投稿和优秀影评书架（第 777 批）

- 沿用书屋投稿渠道。`filmOpen`、`filmJoin` 确认参与，`filmList`、`filmView` 区分自己的稿件和选登作品。
- `filmCheck` 根据本人原请求号核对结果。`filmWithdraw` 只撤作品，独立私稿不随之删除。

### 广场日历的跨年六场（第 778 批）

- `GET /api/weekend-party` 读取当期活动与分场进度。`POST /api/weekend-party/answer` 按期次、场次、题序和在场情况核对本次选择。
- 不同场次分别保存。旧期答卷、此前的两场十二月问答与跨年六场互不覆盖。

### 包一笼的接包子怀旧版（第 779 批）

- `dumplings` 厨房按 24 帧节拍重放 `bunMoves`，核对种子、成绩、结束原因与局票。分数由服务端复算，同票只结算一次。
- `POST /api/rewards/bun-receipt` 核对本人本局。已入账显示原回单，查询失败不补扣或重发。确认尚未结算后可用原票和相同轨迹重交。

### 在金字塔的蛇冠人像处找魔戒（第 780 批）

- 沿用 `/api/crystal-ball/action` 的 `ring` 操作，金字塔传 `temple=pyramid` 和 `station`。服务端按当前局复算九颗星，赛特魔球分数与取戒分开。
- 按 `12044` 核对持有，原单加 `check` 只查回单。塔内不增加选伴权限。

### 金字塔木匣里的三幅拼图（第 781 批）

- 沿用水晶球接口。`pictures` 记录本人的三幅进度，服务端按 `plate` 和 `swaps` 逐步回放，再确认是否完成。
- 每幅保存一次原单，末幅和九星盘共用 `12044` 持有检查。重复请求和回单查询不再发取戒奖励。

### 议事厅的盒子身份证考试（第 782 批）

- 成长接口增加 `exam` 与 `examPrint`。服务端按本人盒龄、站台、试次和答案判分，先通过后取证。
- 两种签发路径都核对 `12052` 的持有状态。重复请求读取原回单，不增发证件。

### 恐龙岛四人木筏与同轮齐发（第 783 批）

- `GET /api/raft-duel` 读本站可加入房间或本人场况。席位、船位与就位状态公开，对方锁定的角度和物品只在齐发后显示。
- `POST /api/raft-duel/action` 使用 `create`、`join`、`ready`、`row`、`aim` 和 `leave`。准备核对 `lineup`，操作核对 `round`，离席核对 `stage`。同一 `requestId` 原样重发返回原单和当前场况。

### 喷枪工坊、十色试喷与百变喷枪（第 784 批）

- `POST /api/garage/action` 新增 `gunOpen`、`gunBuy`、`gunUse`。购买核对单价与余额，使用核对枪号、车辆实例、空闲状态、原色与涂装版本。
- `gunCheck` 可在新站查看旧单。没有到账的请求可用 `gunClose` 关闭，迟来的原请求不会再扣款或用枪。已经办结时仍返回原单。

### 个性精灵取名、设咒和对话栏召唤（第 785 批）

- `GET /api/crystal-ball` 的 `spiritCall` 只给本人返回当前伙伴约定。`POST /api/crystal-ball/action` 以 `setSpiritCall` 保存昵称和短句各两个词表序号。
- `callSpirit` 校验当前伙伴、盒龄、12044 魔戒和短句。用 `check: true` 核对原单时不携带词表序号，也不重复召唤。

### 妞妞小庄的中秋猜玉兔（第 786 批）

- `GET /api/moon-race` 取 `moon` 个人赛程、场次和猜中次数。重看结果不用再次提交。
- `POST /api/moon-race/action` 的 `start` 要求 `confirmed`、`choice`、`owner`、`server`、`previous` 和 `requestId`。赛程在发令时保存，原请求重放不会另开一场。

### 潜水客栈住宿与离线盒龄（第 787 批）

- `GET /api/diving-inn` 返回本人当前报价、待退住宿和上一单。`POST /api/diving-inn/action` 的 `offer` 在柜台读完须知后生成十分钟报价。`cancel` 只撤销未付款报价。
- `pay` 在客房核对本人、站台、帽子、套餐、天数和余额。`checkout` 核实住宿单并一次结算。同一 `requestId` 重发只回原单和当前资料。

### 昆塔轻功登顶与每日堂贡献（第 788 批）

- 沿用 `POST /api/iron-palm/action`。`summitView` 查看当前轮，`summitStart` 核对转盘，`summitStep` 逐段提交 `runId`、`zone`、`phase`、`frames` 和 `moves`，按同一套落点规则复核。
- `summitQuit` 需明确确认。`summitCheck` 只按本人 `requestId` 读原单与当前进度，不再增加贡献。每日贡献按账号汇总。落回同一只黄兔时，高跳与自救可同时计数。验单分别比对两项与总跳数，连续回弹也能继续、查单和重开。

### 四人木筏轮流进攻与两种特殊投掷（第 789 批）

- 沿用 `GET /api/raft-duel` 及 `POST /api/raft-duel/action`。新场各动作带 `mode: 'turns'`，没有该字段的旧房和原单继续按同时投掷处理。
- 守方不能操作攻方，也看不到出手前的角度和物品。服务端复核双方阵营、海滩席位与投手背包，结算后公开本次投掷。

### 白蚁窝早期灭蚁小勇士（第 790 批）

- `canvas/antguard/stumps.html` 是白蚁窝光桥入口旁的本机练习页。键盘和触屏共用 `stump-engine.mjs` 的移动、台阶、体力和过关判定。
- 本局保存在当前页面。返回光桥会结束本次练习，不写成绩、不领道具，原有光桥接口照旧。

### 木筏胜方战利品与当日复活任务（第 791 批）

- 原木筏场况新增本人 `spoils`。开战和判胜均核对任务、本人和当日记录，已在进行的旧局不会补发。
- `POST /api/raft-duel/action` 的 `claimSpoils` 确认入包。待领取的记录独立于战报保留，按本人、房间和当天类别防止重复领取。

### 海滩换物牌与两族互换材料（第 792 批）

- 沿用 `POST /api/raft-duel/action`，`postSwap` 挂牌，`askSwap` 同意，`sealSwap` 由挂牌人确认，`cancelSwap` 撤销。上筏前须先撤牌或成交。
- 同一事务内核对两边现场与背包，再交换和记单。`checkSwap` 按原单只查不办，`readSwap` 读取本人一侧成交记录。

### 硬功碎石和棉花拳堂贡献（第 793 批）

- 沿用 `POST /api/iron-palm/action`。`brickView` 看进度，`brickStart` 核转盘，`brickStep` 只收本次实际落点。每块石头单独保存，最后一块破碎才核算贡献。
- `brickCheck` 按原请求号核对。硬功单列按人、按北京时间自然日汇总，重新入堂不会清空。

### 昆塔堂的二十分钟连战（第 794 批）

- `GET /api/teams/combat` 的 `combat.march` 显示号角、发战次数、保护与堂级，只有堂主可读本人的免战钱包。`POST /api/teams/combat/action` 用 `launchMarch` 登记双方，`join`、`out` 改变名单后撤销旧确认，`readyMarch` 确认本方阵容。
- `shieldMarch` 核对驻地、堂主权限、钱包和报价，一次写入扣款、收据与全堂免战。原战书与 `march-2013` 分别结算，不开真实支付。

### 小灰猪的灰姑娘梦（第 795 批）

- `GET /api/wish-box` 显示本人的存量、报价、待领开采和可选家具。`POST /api/wish-box/action` 接受 `enroll`、`collect`、`open`、`super` 和 `check`。
- `seed` 取普通南瓜种子 22000023，`ore` 用背包道具 12149。开盒核对报价与礼物，已领取的开采、余额、心愿值、家具和单据一起保存。

### 魔法树屋的同系成长剂（第 796 批）

- `GET /api/growth` 在树屋提供 `growth.affinity`，分系列出材料、药瓶和本次能用的加时。`POST /api/growth/action` 以 `sameBrew` 按顺序核对搅拌的五个点，`sameDrink` 消耗一瓶当前系药剂。
- 药架按账号与系别保存。喝药前重查当前伙伴与已结算时长，只补足到 160 小时，尚未退房的时长由客栈另结。

### 猪比特的十颗放飞（第 797 批）

- `GET /api/cupid` 在 `cupid.lights` 返回本人的宝宝、放飞次数、三色记录及礼物。`POST /api/cupid/action` 增加 `lightStart`、`lightPause`、`lightFly`、`lightGift`，本人在城东确认。
- 战斗在 `POST /api/kunta/action` 以 `startLight` 开始，收获沿用农场原入口。来源与收货单或战局一一对应，新旧进度分开保存。

### 团队放飞与爱之翼（第 798 批）

- `GET /api/cupid` 在城东为本人提供 `cupid.team`。从已有个人放飞记录合计次数，按有贡献的账号算人数。
- `POST /api/cupid/action` 在团队票据下提供 `teamBud`、`teamBloom`、`teamWing` 和 `teamCall`、`teamAccept`、`teamDecline`、`teamRecall`。再次提交前检查原单、好友关系与每档收据。

### 蘑菇迷宫的两场试炼（第 799 批）

- `GET /api/kunta` 在迷幻沼泽给本人返回 `kunta.mushroom`。`POST /api/kunta/action` 用 `startMushroom` 挑战守卫，`walkMushroom` 到相邻房间，`lightMushroom` 点灯，`openMushroom` 取首箱。
- `trial-area-2` 保留原来六关的 `count`，另看 `mushroom` 标记，两种资格共用同一枚勋章。毒蝎巢穴只查原六关实际胜单。

### 实验楼的同体力勇者首领（第 800 批）

- `POST /api/kunta/action` 沿用 `startRaid`。勇者第四战另带 `braveHp` 核对预览，服务器按真实装备重新计算。未选勇者时保留原先的固定体力分支。
- 战斗的 `expedition.lab` 保存入场条件。获胜后保存 `labBrave` 与 `raids[5].lab`。旧档补战另核实补战胜单，荣誉墙和成就达人共用证明。
