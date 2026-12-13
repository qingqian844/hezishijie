@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 请先安装 Node.js 24 或更新版本。
  pause
  exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0])<24)process.exit(1)"
if errorlevel 1 (
  echo 当前 Node.js 版本过低，请安装 Node.js 24 或更新版本。
  pause
  exit /b 1
)
if not exist node_modules\ws\package.json (
  call npm ci --ignore-scripts
  if errorlevel 1 exit /b 1
)
echo 正在启动盒子世界联机服务器：http://127.0.0.1:3000/
echo 注册、登录请先配置极验 4.0。请保持窗口打开，停止服务请按 Ctrl+C。
node --env-file-if-exists=.env serve.mjs --open
endlocal
