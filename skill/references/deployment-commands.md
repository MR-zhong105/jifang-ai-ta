# 机房 AI 助教 · 部署命令手册

每条命令都标注了【在哪台机器】和【预期看到什么】。全部命令在教师机执行，学生机只开浏览器。

## 第 1 步：确认运行时

```powershell
node -v          # 预期：v22.13.0 或更高（低于此版本先升级 Node LTS）
python --version # 预期：Python 3.x；没有则去 python.org 装并勾选 "Add to PATH"
```

没看到版本号怎么办：Node 走 npmmirror 或官网装 LTS；Python 安装时**必须勾选 Add python.exe to PATH**，装完重开 PowerShell 再验证。

## 第 2 步：拉取代码

方式 A（有 git）：
```powershell
cd D:\
git clone https://github.com/MR-zhong105/jifang-ai-ta.git
cd jifang-ai-ta
```

方式 B（无 git）：浏览器打开 https://github.com/MR-zhong105/jifang-ai-ta/archive/refs/heads/main.zip 下载，解压后进入目录。

## 第 3 步：安装依赖（走国内镜像，约 30 秒）

```powershell
npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
# 预期最后一行：added 86 packages
```

## 第 4 步：确认端口并启动

```powershell
netstat -ano | findstr :3100
# 预期：无输出（端口空闲）；有输出说明被占用，改用 4000 并在下一步命令前执行
#   $env:PORT=4000

node server.js
# 预期：[机房 AI 助教] 已启动: http://localhost:3100 （教师机内网学生可用 http://<教师机IP>:3100）
# 同时首台启动会打印：[db] 已写入种子数据：1 个教师 + 40 个学生 + 3 个任务
```

这个窗口**不要关**（关了服务就停）。想让它常驻/开机自启见第 8 步。

## 第 5 步：防火墙放行（管理员 PowerShell）

```powershell
New-NetFirewallRule -DisplayName "JifangAI-TA-3100" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3100 -Profile Any
# 预期：显示一条新建成功的规则条目（Name: JifangAI-TA-3100）
```

踩坑：不带 `-Profile Any` 在"公用网络"配置的机房内网会失效，学生机连不上。

## 第 6 步：记下教师机 IP 并本机自测

```powershell
ipconfig | findstr IPv4
# 预期：192.168.x.x（记下来，这就是学生机要访问的地址）
```

教师机浏览器打开 `http://localhost:3100/login.html`，用 `teacher001 / 123456` 登录，能看到教师端看板。

## 第 7 步：改默认密码（部署完立即做）

```powershell
# 停掉服务窗口（Ctrl+C），执行一次性改密脚本：
node -e "const db=require('./db');const b=require('bcryptjs');const newPw='你的新密码';db.prepare('UPDATE users SET password_hash=?').run(b.hashSync(newPw,10));console.log('全部账号密码已改为:'+newPw)"
# 预期：全部账号密码已改为:你的新密码
# 然后重新 node server.js 启动，并提醒学生用新密码登录
```

## 第 8 步：开机自启（可选，用计划任务，不用服务）

```powershell
schtasks /Create /TN "JifangAI-TA" /TR "cmd /c cd /d D:\jifang-ai-ta && node server.js" /SC ONSTART /RU SYSTEM /F
# 预期：成功: 计划任务"JifangAI-TA"已成功创建。
# 验证：重启教师机后，学生机直接能打开 http://教师机IP:3100
```

## 数据备份与迁移

```powershell
Copy-Item .\data\jifang.db D:\backup\jifang-$(Get-Date -Format yyyyMMdd).db
# 预期：无报错。学生数据、任务、提交记录全在这一个文件里，拷走即备份。
```
