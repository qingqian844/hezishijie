# 盒子世界

基于 **hezi-20261031-r28** 整理的网页游戏项目，包含浏览器客户端、Node.js 联机服务、游戏素材、SQLite 存储逻辑、测试和部署模板。玩家账号、存档、生产配置和密钥不在仓库中。

**从《中央车站见》来的朋友，欢迎回家！** 按[展示片时间找代码和测试](docs/showcase-guide.md)，或给记得的细节[留一条线索](https://github.com/qingqian844/hezishijie/issues/new?template=restoration.md)。[贡献指南](CONTRIBUTING.md)里有不用账号就能试的白日梦工厂和三集入门测试。项目为非官方复原，不提供公共游戏服务器。

## 第 1–3 集玩法复原

从欢乐音乐周、选站、新蛋上路五课与在线礼包，到商城试戴、公民打造、小家、剧场、农场任务和哒哒号多人海战：[体验入口、录像时间点与补完规则](docs/video-restoration.md)。

## 本地运行

使用 Node.js 24 和 npm。在项目根目录执行：

```sh
npm ci
npm start
```

访问 [http://127.0.0.1:3000/](http://127.0.0.1:3000/)。服务端直接提供 `public/` 下的游戏、HTTP API 和 WebSocket，不需要先构建。首次启动默认在 `data/world.sqlite` 创建本地数据库。健康检查为 `GET /api/health`。

**注册和登录需要极验行为验证 4.0。** 未配置时能打开登录页，但不能注册或登录。将 `.env.example` 复制为 `.env`，在本机填入自己的 `GEETEST_CAPTCHA_ID` 和 `GEETEST_CAPTCHA_KEY`，再用下列命令代替 `npm start`：

```sh
node --env-file=.env server/index.mjs
```

Windows 也可以双击 `start.cmd`，它会读取存在的 `.env`。不要把密钥写入前端或提交到 Git。小游戏 AI 与文字审核为可选服务，启用时请显式配置自己的 API 地址、模型与密钥。使用默认示例配置时不启用这些服务。

## 项目结构

| 目录 | 内容 |
| --- | --- |
| `public/legacy/` | 登录、选服、游戏场景、交互、小游戏与运行素材 |
| `public/legacy/data/` | 任务目录、盒帽方向配置等静态数据，不能与根目录的本地数据库混淆 |
| `public/map/` | 场景地图和背景 |
| `server/` | 账号、游戏规则、存档、实时联机和 API |
| `src/`、`scripts/`、`worker/` | 可选的 Vite 入口和静态站点构建脚本 |
| `tests/` | 本地测试、模拟客户端和测试夹具 |
| `deploy/` | 独立服务端镜像、反向代理模板、打包与校验工具 |

## 构建与检查

```sh
# 只读检查场景、出口、贴图、游戏表与公民任务路径；后加 -- --json 查看每张图的路线
npm run audit:scenes

# 从三集里选取的复原用例，不需要极验密钥或原始录像
npm run test:restoration

# 单独检查本地启动、登录保护和两份关键数据文件，不连接生产服务
node --test tests/checkout-smoke.test.mjs

# 盒帽、五子棋、市场钱包和盒报检查
node --test tests/hat-direction-module.test.cjs tests/preview-refresh-lifecycle.test.cjs tests/rigid-head-contact.test.cjs tests/gomoku-rules.test.mjs tests/episode2-market-wallet.test.mjs tests/news-collection.test.cjs

# 可选静态构建和对应测试
npm run build
npm run test:sites
```

静态构建不是完整联机后端；单独发布 `dist/` 不能提供账号、存档或联机服务。部分历史回归测试依赖旧版本、原始美术工程或私有验收资料，未随仓库分发，因此以上检查与历史全量回归不同。

复核历史素材时，`BOX_ART_SOURCE_DIR` 指向归档的 `art-source/`，其同级 `docs/`、`tests/` 保留冻结时的说明和测试原件。`BOX_REFERENCE_WORKSPACE` 指向包含原始帧和核对资料的工作区。以上均不替代当前检出的 `public/` 发布图。可选的 `BOX_ANTGUARD_REFERENCE`、`BOX_TEAM_RELIC_REFERENCE` 指向对应的原版规则文件；未提供时仍校验已固定的规则摘要。

## 提交约定

提交标题和正文用简体中文，明确写出改动和影响的玩法。文件路径、接口名和专有名词可以保留原文。首条由 GitHub 签名的初始化提交保留原样。

## 部署与数据

根目录的 `compose.yaml` 用于本地 Docker 运行，默认仅绑定本机，使用独立命名卷保存数据库。生产部署参见 [部署说明](deploy/README-PRODUCTION.md)。部署前请按自己的域名、存储与代理环境调整配置，并将真实环境文件保留在服务器端。

本仓库保留了 r28 的服务端代码、客户端运行逻辑和游戏资源。素材来源说明中的本地绝对路径、临时签名和部署文档中的旧主机信息已移除或通用化。第三方组件、字体、美术、音频及其他素材的权利归各自权利人所有，原有授权文件随组件保留；根目录 [LICENSE](LICENSE) 不替代第三方授权。
