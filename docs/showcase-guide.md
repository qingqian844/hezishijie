# 从《中央车站见》找到第一处代码

五分钟里，哪一幕让你停下来，想说一句「以前好像不是这样的」？

**只记得一个细节也够了。** [写一条线索](https://github.com/qingqian844/hezishijie/issues/new?template=restoration.md)，说明是在展示片、旧录像里看到的，还是自己记得的。附上时间、入口、先后操作和差异。只分享有权公开的局部画面，遮住个人信息和聊天。

## 拖到这一幕

左列按**五分钟展示片**的进度排列，中列是**三集玩家录像**中对应片段的大致起点。展示片也用了社区版截图、动画和配乐，不是一次连续游玩。标为「另查」的是额外线索，并非该段画面的来源。仓库不附带原片，下面的代码和测试可以单独看。

| 展示片 | 旧录像 | 从一个动作开始 |
| --- | --- | --- |
| 00:17.5 选站 | 第一集 40:19 | [站台票](../public/legacy/local-world-atlas.js)能不能识别前面有零的站号？[换站测试](../tests/video-map-journeys.test.cjs) |
| 00:40 写下梦想 | 另查第一集 02:03 | [木牌上的话](../public/legacy/local-dream.js)在取消时会不会保存？[确认和取消](../tests/dream-client.test.cjs) |
| 01:00 选精灵蛋 | 第一集 07:21 | [精灵小屋](../public/legacy/local-companions.js)里计时到了，何时才把精灵放进仓库？[孵化测试](../tests/companions.test.cjs) |
| 01:20 播种 | 第一集 35:58 | [种子](../public/legacy/local-farm.js)会种在点中的那一格吗？[地块测试](../tests/farm-client.test.cjs) |
| 01:30 百盒汇 | 第二集 13:13 | [候场区](../public/legacy/local-theater.js)点「扮演」又取消，其他人还能选这棵树吗？[候场测试](../tests/theater-client.test.cjs) |
| 01:45 花生星球 | 第一集 24:52、第二集 29:06 | [开始挖矿](../public/legacy/local-mining.js)后，动画播完就能自己增加矿石吗？[挖矿测试](../tests/mining-client.test.cjs) |
| 01:55 盒子商城 | 第二集 11:40；另查 31:20 | 两个窗口先后确认同一顶帽子，[第二张单](../public/legacy/canvas/mall/mall.js)该提示什么？[成功和重复购买](../tests/episode2-mall-purchase-success.test.mjs) |
| 02:05 干巴巴湿地 | 第三集 00:05 | 点过[漂流瓶](../public/legacy/local-station-interactions.js)就离开，迟到的回应还会追过来吗？[切图测试](../tests/station-interactions-client.test.cjs) |
| 02:17.5 乐园白云 | 第三集 06:15 | 倒数是原片里的，工厂内部是本地补完。[调换两格分镜](../public/legacy/canvas/dreamFactory/story.js)，[看看台词跟着谁走](../tests/box-park.test.mjs)。 |
| 02:35 码头、02:52.5 汽笛、03:00 裂窗 | 第三集 07:44、11:02、13:32 | 如果在半路重连，[舷窗和汽笛](../public/legacy/local-voyage.js)该接着演还是从头演？[航程测试](../tests/voyage-client.test.cjs) |
| 03:30 存取款机 | 第二集 37:44 | [输入 642，身上只有 641](../public/legacy/canvas/mall/atm/atm.js)。[键盘测试](../tests/episode2-atm-deposit-ack-client-20261021.test.mjs) |
| 03:42.5 拖墙纸 | 第三集 03:16.5 | 从[仓库](../public/legacy/local-home.js)拖出一张墙纸，按 Esc、放回抽屉、松手贴墙有什么不同？[拖放测试](../tests/home-arrange.test.cjs) |
| 03:47.5 红幕升起 | 第二集 13:22.5 | 如果你晚进[剧场](../public/legacy/local-theater.js)两秒，红幕会为你重新升一次吗？[同场时钟测试](../tests/theater-observed-presentation.test.cjs) |

## 只跑一幕

按[贡献指南](../CONTRIBUTING.md)装好 Node.js 24 和项目依赖。比如从片中 03:30 开始，在仓库根目录运行：

```sh
node --test --test-name-pattern=642 tests/episode2-atm-deposit-ack-client-20261021.test.mjs
```

试着回答三个问题：按下最后一位前是几？什么时候校正到 641？如果此刻退格，还能重输吗？对照测试里的按键顺序和实际显示。**这是已经复原的例子**，不需要为了练习提交一个重复问题。想换一幕，把上表的测试文件路径放在 `node --test` 后即可，例如：

```sh
node --test tests/episode2-mall-purchase-success.test.mjs
```

在「盒花开」那一例里，两个窗口都以为自己可以买这顶帽子。第一份订单成功之后，第二份只应提示「你已经有这件物品啦！」。把**收到拒绝**与**重新读到真实背包**分成两步看，就能明白为什么不能自己加一顶帽子或再扣一次钱。

## 哪些细节还在等老朋友

- **农场**：第 6–12 个种植盆分别需要多少盒币？能看到序号和价格的确认框比回忆中的大概总价更有用。
- **白日梦工厂**：有没有打开编辑台之后的画面？想核对分镜数量、演员选择和放映按钮。只有白云倒数的片段不能说明内部规则。
- **哒哒号**：第三集拍到了败退。如果有到达恐龙岛的画面，请区分航行、战斗结束和真正靠岸，最好记下当时的时段及提示。

[复原笔记](video-restoration.md)区分了可见事实和本地补完。没有依据的价格、奖励和船期，请先留一条带出处的线索，不直接改成新规则。已经找到可复现差异的开发者，欢迎带着一个小改动、测试结果和中文说明发起合并请求。
