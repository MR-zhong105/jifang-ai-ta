# 🐧 机房 AI 助教（jifang-ai-ta）

**大班额 Python 课堂即时反馈系统** —— 学生机浏览器写 Python（零安装、不占外网），教师机自动判分 + AI 计算思维点评，教师端实时看板一键生成讲评稿。

一位 53 岁乡镇中学信息科技教师用 [WorkBuddy](https://www.workbuddy.cn)（AI 对话式开发）从想法到上线做出来的成品，配套 AI 技能包让其他老师照做即用。零经费：教师机一台 Windows + Node + Python，学生机只用浏览器。

## 解决什么问题

- **改不完**：50 人班的 Python 作业，服务端测试点自动判分，教师只复核 AI 初批结果；
- **顾不过来**：每个学生提交即得 AI 点评（亮点 / 错误诊断 / 调试策略），按计算思维维度生成；
- **讲评凭印象**：看板实时汇总提交明细、通过率、未交名单、全班错误聚类，一键生成讲评稿；
- **外网卡**：Pyodide 引擎本地化部署在教师机站点内，学生机走内网，全程不消耗外网带宽；
- **防作弊**：测试点期望输出只存服务端，不下发学生浏览器。

## 架构

```
学生机 ×40（浏览器，零安装）
   │  内网 HTTP :3100
   ▼
教师机（Windows 10）
   ├─ Node.js + Express（服务端 · SQLite 数据库 · JWT 双角色认证）
   ├─ 本地 Python 判分器（judge.js：5 秒超时防护，答案不下发）
   └─ Pyodide 本地引擎（public/vendor/pyodide/，学生端浏览器里跑 Python）
   ▲ 可选：OpenAI 兼容大模型接口（data/ai-config.json，不配置则规则模板兜底）
```

- 后端：Node 22 内置 `node:sqlite`，**零原生编译依赖**，`npm install` 即用
- 认证：JWT（教师/学生双角色，接口级权限隔离）
- 判分：服务端本地 Python 执行学生代码，与测试点期望输出严格比对
- 点评：规则模板（断网可用）+ 可配置大模型，双轨自动切换

## 快速开始（教师机）

```powershell
git clone https://github.com/MR-zhong105/jifang-ai-ta.git
cd jifang-ai-ta
npm install --registry=https://registry.npmmirror.com
node server.js        # → 已启动: http://localhost:3100
```

防火墙放行 3100（管理员 PowerShell，须带 `-Profile Any`）：

```powershell
New-NetFirewallRule -DisplayName "JifangAI-TA-3100" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3100 -Profile Any
```

学生机浏览器打开 `http://教师机IP:3100`。内置账号：教师 `teacher001`，学生 `s01~s40`，初始密码 `123456`（**部署完立即改**，命令见部署手册第 7 步）。内置 9 个示范任务（3 个热身 + 6 个趣味任务：火箭倒计时、星星金字塔、九九乘法表、口算出题器、恺撒密码、ASCII 小猫）。

详细文档：[使用说明.md](使用说明.md) · [部署命令手册](skill/references/deployment-commands.md) · [排障手册](skill/references/troubleshooting.md) · [AI 接入](skill/references/ai-config.md)

## AI 技能包（skill/ 目录）

`skill/SKILL.md` 是给 AI 助手（WorkBuddy 等）用的技能文件：装上后对 AI 说「帮我部署机房 AI 助教」，它会按五步工作流走完——需求确认 → 教师机部署 → 账号与任务初始化 → 学生机验证 → 排障与 AI 接入。示例输入见 `skill/examples/示例输入.md`。

## 实效留痕

减负实效要同口径对比：手工批改基线耗时 vs AI 初批后复核耗时。列已备好，见 [`实效数据采集表.csv`](实效数据采集表.csv)，每节课一行。

## 隐私与合规

- 不含任何真实学生信息、学校实名信息（种子数据为学生XX占位名）；
- `data/` 目录（数据库、JWT 密钥、AI 密钥）已 gitignore，不随仓库分发；
- 学生代码在教师机本地判分执行，5 秒超时防护，不回传任何外部服务。

## 许可

自有代码以 [MIT](LICENSE) 发布。Pyodide 引擎文件来自 [pyodide 项目](https://pyodide.org/)（MPL-2.0），随站点分发用于内网教学。

## 致谢

站点与技能包由 [WorkBuddy](https://www.workbuddy.cn) AI 对话式开发生成，人工审核、课堂实测与部署验证：钟师。
