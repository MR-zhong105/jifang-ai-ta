# 机房 AI 助教 · 排障手册

排查顺序固定：**① 服务在不在跑 → ② IP 对不对 → ③ 端口通不通 → ④ 判分引擎 → ⑤ 页面加载**。不要跳步。

## ① 服务在不在跑

现象：学生机打开页面"无法访问此站"。

教师机执行：
```powershell
netstat -ano | findstr :3100
# 有 LISTENING 行 → 服务在跑，跳到 ②
# 无输出 → 服务没跑。到项目目录重新执行 node server.js，看窗口报什么错
```

常见启动报错：
- `Error: listen EADDRINUSE ... :3100` → 端口被占。换端口：`$env:PORT=4000` 再 `node server.js`，同时改防火墙放行 4000。
- `[db]` 报错 / `SQLITE_*` → `data/` 目录被删了一半。把 `data/jifang.db` 从备份恢复，或删掉 `data` 整个目录重新启动（会重新生成种子数据，**历史提交记录会丢**）。

## ② IP 对不对（最高频故障）

DHCP 重启会换教师机 IP，学生机书签失效先查这个，别急着怀疑防火墙。

```powershell
ipconfig | findstr IPv4
```

对不上学生机书签里的地址 → 让学生改用新 IP。一劳永逸：路由器做 IP-MAC 绑定或教师机设固定 IP。

## ③ 端口通不通

在**学生机**上执行：
```powershell
ping 教师机IP                 # 通 = 网络没问题
Test-NetConnection 教师机IP -Port 3100   # TcpTestSucceeded : True = 端口通
```

ping 通但端口不通 → 十有八九是防火墙。教师机管理员 PowerShell 重新执行放行命令，**确认带 `-Profile Any`**：
```powershell
Set-NetFirewallRule -DisplayName "JifangAI-TA-3100" -Enabled True -Profile Any
```

## ④ 判分引擎（教师机 Python）

现象：学生提交后提示"教师机未找到 Python，无法判分"，或判分超时。

```powershell
python --version        # 教师机执行。报错 = Python 不在 PATH
where.exe python        # 有输出 = PATH 正常
```

- Python 装了但 where 找不到 → 重装并勾选 "Add python.exe to PATH"，装完**重启服务窗口**。
- 提交卡住很久 → 学生代码死循环，判分器 5 秒自动超时并标记"程序运行超时（可能死循环）"，属正常防护，不是故障。

## ⑤ 页面加载（学生端 Python 引擎）

现象：学生登录了、能看任务，但点"运行"没反应，页面顶部红条"Python 引擎加载失败"。

检查教师机项目目录：`public\vendor\pyodide\` 必须有这 5 个文件：
```
pyodide.js  pyodide.asm.js  pyodide.asm.wasm  python_stdlib.zip  pyodide-lock.json
```
缺了 → 重新下载（源地址 `https://cdn.jsdelivr.net/pyodide/v0.26.4/full/`，同名 5 个文件放回原位），或重新解压仓库 zip。学生机按 F12 看 Network 面板，`pyodide.asm.wasm` 应为 200（约 9.8 MB，学生机第一次加载要 10~30 秒，属正常，之后有浏览器缓存）。

## ⑥ 登录问题

- "用户名或密码错误" → 确认用的是部署后改过的新密码；忘密码就用 deployment-commands.md 第 7 步重置。
- "登录已过期" → JWT 有效期 8 小时，重新登录即可，不是故障。
- 学生账号格式：`s01`~`s40`（两位数字）。

## ⑦ 数据安全红线

- `data/` 目录含数据库和 JWT 密钥：**不得上传公网、不得随站点拷给学生机**。
- 系统还原卡机房：把项目目录放在不还原的分区，或每次课后导出 `data\jifang.db`。
