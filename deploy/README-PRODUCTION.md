# 盒子世界生产部署与持续更新

本目录供现有 Linux Docker 主机使用，运行单个 Node 24 游戏实例。宿主机需要 Python 3.9+、Docker Engine 和 Compose 插件。已有 nginx 负责 HTTPS；本工具不安装、启动或替换代理，也不改其他站点。

本文中的域名和端口仅为示例。请先将 config.json、反向代理和对应模板中的域名替换为自己的 HTTPS 域名。主机、SSH 和 TLS 凭据由部署者独立配置，不随项目提供。

静态资源使用 `no-cache` 与 ETag：资源没有变化时返回 304，已替换时重新获取，以免普通刷新后仍显示旧素材。已打开页面中的脚本不会被强制替换，玩家刷新后采用新的界面版本。

固定 Compose 项目名为 `box-world`，默认外部卷为 `box-world-data`，数据库始终是卷内 `/app/data/world.sqlite`。静态目录以只读方式挂载 `/opt/box-world/live/public` → `/app/public`。发布目录变化不会换库；禁止 `docker compose down -v`、`docker volume rm box-world-data` 和运行多个 game 副本。镜像只装服务端与依赖，public 不进入镜像。

AI 审核秘密配置只放在宿主机 `/opt/box-world/moderation.env`（权限600），Compose用env_file读取；不在发布包、public、日志或config.json里保存密钥。需配置 `MODERATION_ENABLED=true`、`MODERATION_API_URL=https://ai.kuocai.net/v1`、`MODERATION_MODEL=Doubao-Seed-2.1-pro`、`MODERATION_API_KEY`。`TRUSTED_PROXY_CIDRS`只列真实Nginx到容器的代理地址，网络重建后应核对网关。HTTP与WS共用该解析，未受信的连接不能用XFF伪造来源。

用户文字先提交，再由最多4个后台任务调用模型（单次45秒超时）。违规必须两次复核一致、有实际原文证据并达置信门槛；模型出错或不确定不处罚，有限重试后仍失败会保留待审任务。违规计数、禁言截止与/24、/64网段封禁由SQLite持久化；第一次5分钟、第二次1小时、第三次及以后24小时，按本次认定时间计时，不将同时到达的处罚盲目叠加。私聊/邮局保留同一记录与真实回执、仅替换违规正文；违规昵称回退到“小盒子”，晚回包不覆盖后续合法昵称。注册、旧账号登录恢复和修改昵称都审核，固定NPC文案及未发布的私有存档不送模型。

目录布局：

```text
/opt/box-world/
  config.json                 # 端口、域名、固定数据卷；不放账号密码
  compose.yaml                # 当前已验证版本的生产模板
  live/public/                # 稳定 bind mount；逐文件原子替换
  releases/发布ID/
    manifest.json             # 完整期望清单与每文件 SHA256
    SHA256SUMS                # payload 每文件 SHA256
    payload/                  # 首发全量；增量仅含全部变化文件
    snapshot/                 # 应用时从前版与 payload 组成的完整可回滚文件
    backend-build/            # 仅服务端的镜像构建上下文
    applied.json
  state/current.json          # 最后一次健康与哈希验证成功的版本
  state/pending.json          # 延后更新及 drain token
  state/failure.json          # 失败边界、对应一致性备份
```

登录和注册需要极验 4.0。请在服务端专用的 `moderation.env` 中另外提供自己的 `GEETEST_CAPTCHA_ID` 和 `GEETEST_CAPTCHA_KEY`。不要将密钥写入前端、版本库或镜像。

## 首次发布

在本地项目外选择一个新的输出目录。先冻结代码和素材，避免打包过程中继续改源文件。下述命令只读源码并创建包，不接触运行库：

```sh
python3 deploy/release.py package --source . --out /tmp/box-world-stage/r20261008-01 --id r20261008-01
python3 deploy/release.py verify --release /tmp/box-world-stage/r20261008-01
```

Windows 可用本机 Python 的完整路径调用相同脚本。`--out` 必须不存在。清单拒绝路径越界、符号链接、隐藏文件、数据库、密钥及未允许的目录；账号数据、环境文件和 node_modules 不打包。任务目录 `public/legacy/data/mission-catalog.json` 会完整保留。

把整个发布目录安全传到 `/opt/box-world/releases/r20261008-01`。文件名、层级和 manifest 必须保持原样。工具并不负责 SSH 凭据、上传和压缩包解压；传输后先执行 verify。SHA256 用于完整性校验，不替代传输通道认证。

首次 apply 会写默认 `/opt/box-world/config.json`：

```json
{"port":31973,"publicOrigin":"https://hezi.kuocai.cn","dataVolume":"box-world-data"}
```

如需改变默认配置，应在首次启动前明确创建该文件。后续修改数据卷、根路径和已运行的端口会被身份检查拦截，不能借更新悄悄创建另一份空库。首次创建外部卷由 Docker 用镜像的 node 用户目录初始化权限；导入旧卷必须另行确认数据、备份与 UID/GID，工具不会自动覆盖旧库。

```sh
python3 /opt/box-world/releases/r20261008-01/payload/deploy/release.py apply --root /opt/box-world --release /opt/box-world/releases/r20261008-01
python3 /opt/box-world/releases/r20261008-01/snapshot/deploy/release.py status --root /opt/box-world
```

应用会先验证清单和文件哈希、准备完整 snapshot、构建后端镜像，再发布完整 public 并启动一个 game。只向 `127.0.0.1:31973` 发布端口，环境为 `PUBLIC_ORIGIN=https://hezi.kuocai.cn`、`COOKIE_SECURE=true`、`TRUST_PROXY=true`。

## 接入已有 nginx

仅在 `hezi.kuocai.cn` 的 HTTPS server 内加入 `nginx.locations.conf`。保留已有 listen、证书及 ACME 配置，避免重复 location。端口如有修改，同步修改两个 proxy_pass。HTTP server 已有 HTTPS 跳转则保留；否则参考 `nginx.http.conf`，保留 ACME location。

`X-Forwarded-For` 必须覆盖为 `$remote_addr`，不能用 `$proxy_add_x_forwarded_for`，因为应用读取转发链第一项做限流。若 nginx 前面另有 CDN，要先核对仅信任该 CDN 的 real_ip 设置。未知 CDN 地址时不能声称已获得真实用户 IP。

所有页面和静态请求都经 Node 转发，包括 `/legacy/index.html`、`game.html`、`server.html`，以保留登录鉴权。不要用 nginx root、alias 或 try_files 直接提供这些 HTML。核对此域名更长/精确 location 和继承的缓存配置，避免抢走 `/api`、`/ws` 和保护页。

先用实际现有 nginx 二进制及配置路径执行 `nginx -t`，通过后只 reload 现有 nginx。不要启动第二个 nginx/Caddy，不要重启其他站点。TLS、DNS、登录 Cookie 和双客户端 WebSocket 需另行实际验收。

## 增量更新

以上一份**成功部署版本**的完整 manifest 为基准。保留该 manifest；`--base` 不接受随意的文件列表。

```sh
python3 deploy/release.py package --source . --out /tmp/box-world-stage/r20261008-02 --id r20261008-02 --base /已保留/r20261008-01/manifest.json
python3 deploy/release.py verify --release /tmp/box-world-stage/r20261008-02 --base /已保留/r20261008-01/manifest.json
```

上传到相同主机的 `/opt/box-world/releases/r20261008-02` 后，使用当前 snapshot 内的工具；增量不一定包含 release.py，不能假设 payload 内有工具：

```sh
python3 /opt/box-world/releases/r20261008-01/snapshot/deploy/release.py apply --root /opt/box-world --release /opt/box-world/releases/r20261008-02 --wait-idle 120
```

每个 delta 必须含全部新增/变化文件，清单还记录所有删除路径。接收端对当前基准重新计算差集后校验，没有“只传几个 JS 就当全量”的路径。完整发布包也可用于后续更新。成功后下一次以新成功 manifest 为基准。

普通 HTML、JS、CSS、图片、音频等只替换变化文件，不执行 compose up/restart；稳定 public 的根 inode 保持不变，单个文件通过同目录临时文件+rename替换。旧清单中删除的文件仍在 public 保留，避免旧页面引用立即变404。多文件更新不是整个目录同时切换；相互依赖变化尽量用版本化资源名。已打开页面继续运行已载入代码，玩家刷新后才采用新代码；同名图片可受现有一小时缓存影响。保留旧路径不能保证同名替换后的旧客户端行为完全一致。

`server/`、依赖及后端构建/Compose变化需要更新容器；启动时读取的 `public/legacy/local-scenes.js` 与 `public/legacy/data/mission-catalog.json` 同样需要更新容器。其他客户端 JSON 若以后被后端启动读取，必须加入脚本 STARTUP_FILES 再发布。

## 等待对局与一致性备份

后端更新先在旧容器继续服务时完成构建。旧进程必须通过健康响应头 `X-Box-World-Deployment-Drain: 1` 宣告支持 admission drain；未支持时工具拒绝自动切换。

工具在固定数据库旁写入 `/app/data/deploy-drain.json`，让服务端暂拒新隐卫挑战/接受、赛车PK邀请/接受及新增活动的开局/入场。已有活动继续接受允许的输入、离开、拒绝和取消；已持久化回执可恢复。marker token 由本次发布持有，15分钟自动过期；等待期间续期。不能静默留永久锁。

随后在同一个只读 SQLite 快照中检查以下真实状态。存在忙碌项便等待或以退出码75延后，不替换静态文件、不重建容器：

- 隐卫 `yinwei_duels`、赛车 `garage_pk_sessions` 的 `pending/active` 对局。
- 灭蚁 `antguard_runs` 中未到失效时间的 `running/over/win` 记录。真正失效后服务端同时禁止输入和领奖，因此不再阻断。
- 捕捉 `bhcatch_rooms` 的 `play` 房间。仅到结束时间或心跳超时不算结算完成，须等待服务器提交捕获/材料回执。
- 世界活动 `world_battle_rooms` 中巨蚊兽的 `warning/live` 和扫雷的 `active` 泡泡。须等待服务器自然推进、提交爆炸/传送/奖励或结束结果，不能仅凭截止时间清空。
- 堂战 `team_combat_locks` 中真实报名者的 `war` 锁：报名截止后仍等待旧服务端权威 sweep 在同一事务内结算并清锁。四小时待应战宣战和无人持锁的报名状态不会阻塞更新。堂 Boss 只检查尚未到期的短输入冷却锁，不因持久 HP 或历史参与者阻塞。

炼金锅及待领取结果可持久恢复，没有实时战斗锁，不阻断更新。旧数据库尚无整套新活动表时保持兼容；模块表不完整、损坏 JSON、未知状态或孤立/矛盾锁会使检查失败并阻止切换。工具本身不会导入业务 store、迁移库、调用 sweep 或伪造结算，必须让仍在运行的旧服务端完成结算。

延后时可以重复同一个 apply 命令，或明确取消等待：

```sh
python3 /opt/box-world/releases/当前成功ID/snapshot/deploy/release.py status --root /opt/box-world
python3 /opt/box-world/releases/当前成功ID/snapshot/deploy/release.py cancel --root /opt/box-world
```

取消只清理本工具持有的 drain marker 和 pending记录，当前发布继续运行。不要用编辑数据库状态的办法强行变为无对局。

空闲后，运行容器使用 `node:sqlite` 对现有 DATA_FILE 执行 `VACUUM INTO '/app/data/backups/唯一名称.sqlite'`，并执行备份 `integrity_check` 与 SHA256。该备份包含 WAL 中已提交数据；不复制运行中的裸主文件或WAL。备份路径和哈希记入发布状态。备份之后再次检查空闲和 marker有效才切换容器。该一致性快照仍可能早于正常玩家随后提交的数据；其时间点决定回滚损失范围。

单实例后端切换会短暂断开 WebSocket，客户端会重连。上述状态检查保护已实现的活动边界，不承诺所有实时活动无影响，也不提供零停机后端升级。schema启动迁移也可能改变库；不能把重连或健康接口等同完整业务验收。

## 验证和失败边界

apply 验证 loopback `/api/health`、HTTP `/_deploy/version.json` 发布哈希、运行容器镜像的后端哈希标签、固定卷/挂载/端口身份。只有这些都通过才写 current.json。健康接口只是进程响应，未验证账号写入、所有业务、真实HTTPS或多人游戏。

切换容器之前失败会把已替换的前端恢复到前版，并清除本次 drain。切换后失败保留备份、pending和failure记录，避免自动启动旧代码撞上迁移后的数据库。此时日志和容器实际状态优先；current.json仍表示最后一次成功版本。修复或完成回滚后再 cancel；marker到期也会解除新比赛限制。

静态回滚不重启、不恢复数据库：

```sh
python3 /opt/box-world/releases/当前成功ID/snapshot/deploy/release.py rollback --root /opt/box-world --to 已保留的旧ID
```

脚本只允许后端及启动目录哈希相同的旧版本，恢复其静态字节，保留其他旧路径。服务端回滚需先审查迁移兼容性和要放弃的数据时间点；脚本会拒绝自动后端/启动数据回滚。

人工后端恢复必须先阻止新活动并等待上述忙碌项由当前服务端结束，保留当前库的一致性备份，停止单个 game，然后恢复**选定的一致性备份**及对应旧镜像/snapshot/Compose。待应战宣战和炼金锅等持久状态随备份恢复；不能手工删除报名锁、修改截止时间来绕过未结算活动。恢复时移走旧的主库/WAL/SHM整组到新的保留目录，再复制已通过 integrity_check 的 VACUUM备份为 world.sqlite，确保 node 用户可写；绝不能在运行中覆盖库或将旧 WAL 与恢复主库混用。恢复会回退账号、钱包、库存、会话和其他业务到备份时刻，应明确这一损失后再执行。完成后核对数据卷身份、health、版本、真实登录/重连及业务，再调整状态记录。工具不提供隐式回退数据库命令。

保留所有发布 snapshot、镜像和数据库备份直到明确允许清理；本目录没有自动 prune。发布、部署和健康验证完成也不代表历史录像全部玩法已复刻完成。

## 脚本自身验证

```sh
python3 deploy/test-release.py
python3 deploy/test-updated-activities.py
node --test tests/deploy-updated-activities.test.mjs
node --check deploy/db-maintenance.mjs
```

测试只创建临时目录和临时SQLite；不会访问主业务库、调用游戏API或重启容器。实际 Docker 镜像、外部卷权限、nginx reload、公网 TLS、登录和双客户端仍需要目标主机验收。
