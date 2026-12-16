# 一起维护盒子世界

如果你还记得一个被忘掉的按钮、一次开船，或者一笔不该多领的盒币，就可以帮忙。没有旧客户端、完整录像或编程经验也可以参与。

## 留一条能复查的线索

1. 在[三集复原笔记](docs/video-restoration.md)中搜索场景或动作，再查一下[现有问题](https://github.com/qingqian844/hezishijie/issues)。
2. [写一条线索](https://github.com/qingqian844/hezishijie/issues/new?template=restoration.md)：先写**从哪儿进去、点了什么、看到什么**，再写记得的不同之处。有录像就标明集数和分秒。只有印象也欢迎，请标「记忆待核实」。
3. 给出必要的小范围截图即可。遮住盒号、昵称、聊天、浏览器通知和文件路径；不要贴密码、密钥、会话、存档或整段原片。请只分享有权公开的材料。

**例子（已修复，不用重复提交）**：第二集 00:36–00:44，先在自家院子点扫帚，再点访客。木书打开时出现了绿叶 +20 和红花 +1。重复开书没有新的奖励。验证时分别试「只翻书」和「打扫时翻书」，比较打扫前后的经验与红花。单张截图不足以判定是哪个操作发的奖励。

## 没有账号，先试一段

本地使用 **Node.js 24** 和随附的 npm。只看代码或跑测试，可直接浅克隆；准备贡献代码时，请先 [Fork 仓库](https://github.com/qingqian844/hezishijie/fork)，克隆自己的分叉。

```sh
git clone --depth 1 https://github.com/qingqian844/hezishijie.git
cd hezishijie
npm ci
npm run test:restoration
```

这组测试用仓库里已有的素材和隔离的本地数据，不需要极验密钥、外部 AI、私人录像或线上存档。它覆盖登录页、新手课、存取款、访客簿、乐园和哒哒号。看到测试结果中失败数为 0 后，可以挑一个场景继续看。历史全量回归还会用到仓库外的材料，不是第一次贡献的前提。

想先看画面？执行 `npm start`，等终端显示本地地址，打开[白日梦工厂](http://127.0.0.1:3000/legacy/canvas/dreamFactory/index.html)。在第一格把「一句台词」换成「放学后，车站见」，点第二格、再点回第一格，确认台词还在；点「放映」看完整的三格分镜。刷新前可「存剧照」，草稿不会跨刷新保存。独立预览不进入联机房间。用 Ctrl+C 停止服务。

[完整游戏入口](http://127.0.0.1:3000/)能看到登录页。**注册或登录**还需按 [README](README.md) 配置自己的极验。登录、背包、存档和多人场景由 Node 服务提供；单独运行 Vite 不能代替它。上面两个链接使用默认端口。

## 找到第一处能动手的代码

| 原录像线索 | 从哪里看 | 如何单独验证 |
| --- | --- | --- |
| 第一集 00:33，新蛋上路 | [手册](public/legacy/local-handbook.js) · [发奖](server/newcomer.mjs) | `node --test tests/newcomer.test.mjs`，重复练习不能重复领 |
| 第二集 00:38，翻访客簿 | [木书](public/legacy/local-home-visitors.js) · [名片](public/legacy/local-social.js) | `node --test tests/home-visitors-client.test.cjs tests/social-card-toast.test.mjs`，关闭名片后保留原页 |
| 第二集 37:43，存款键盘 | [存取款机](public/legacy/canvas/mall/atm/atm.js) | `node --test --test-name-pattern=642 tests/episode2-atm-deposit-ack-client-20261021.test.mjs`，现金 641、键入 642 时只显示 641 |
| 第三集 05:57，乐园倒数云朵 | [分镜](public/legacy/canvas/dreamFactory/story.js) · [绘制](public/legacy/canvas/dreamFactory/picture.js) | `node --test tests/box-park.test.mjs`，编辑和放映的镜头边界一致 |
| 第三集 07:42，租借与出海 | [船舱](public/legacy/local-voyage.js) · [船队](server/dada-fleet.mjs) | `node --test tests/voyage-client.test.cjs tests/dada-voyage.test.mjs`，两名玩家同船、重连不重置航程 |

上表是三集玩家录像各自的时间。如果你刚看完《中央车站见》，可以[按五分钟展示片的进度找到对应场景、代码和测试](docs/showcase-guide.md)。录像里看见倒数云朵，并不等于拍到了剪辑台内部：请像[复原笔记](docs/video-restoration.md)那样把画面事实和本地补完分开写。

## 提交一个小改动

1. 在自己分叉的检出目录，从最新的 `main` 新建分支，例如 `git switch -c fix/visitor-focus`。一个分支只处理一个问题。
2. 先写能重现差异的检查，再改代码。改界面要实点一次；涉及存档、奖励或联机时，再测重复操作、退出重进或另一名玩家看到的结果。服务端决定是否发奖，不为截图写入模拟余额。
3. 跑相关测试、`npm run test:restoration` 和 `git diff --check`。改静态打包时再跑 `npm run build` 和 `npm run test:sites`。只暂存本次的文件，用 `git diff --cached` 检查。不要提交本地配置、数据库、测试缓存或构建目录。
4. **用简体中文写提交标题和说明**，说明玩家能感受到的变化，例如「修复从名片返回访客簿时丢失页码」。推到自己的分叉，在本仓库向 `main` 发起 Pull Request。写下复现步骤、依据、实测结果和未验证部分；新增素材注明来源和授权，第三方素材不随代码许可证转授权。
