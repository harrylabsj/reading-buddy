#!/bin/zsh -l
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd -- "${0:A:h}"
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(Number(process.versions.node.split(".")[0])>=20?0:1)'; then
  print '需要 Node.js 20 或更新版本。安装后重新打开。'
  read -k 1
  exit 1
fi
if [[ ! -d node_modules || ! -f dist/client/index.html ]]; then
  print '首次使用：请在此目录运行 npm ci 和 npm run build。'
  read -k 1
  exit 1
fi
print "读书搭子：http://localhost:${PORT:-3788}"
npm start || {
  print '服务未能正常启动，按任意键关闭。'
  read -k 1
  exit 1
}
