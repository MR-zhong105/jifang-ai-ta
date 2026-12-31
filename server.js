// 机房 AI 助教 —— 服务端入口
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const db = require('./db');

const PORT = process.env.PORT || 3100;
const app = express();
app.use(express.json({ limit: '2mb' }));

// ---------- JWT 密钥：首次运行生成并持久化 ----------
const SECRET_FILE = path.join(__dirname, 'data', 'jwt-secret.txt');
let JWT_SECRET;
if (fs.existsSync(SECRET_FILE)) {
  JWT_SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
} else {
  JWT_SECRET = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(SECRET_FILE, JWT_SECRET);
}

// ---------- 认证中间件 ----------
function auth(requiredRole) {
  return (req, res, next) => {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: '未登录' });
    try {
      req.user = jwt.verify(token, JWT_SECRET);
      if (requiredRole && req.user.role !== requiredRole) {
        return res.status(403).json({ error: '权限不足' });
      }
      next();
    } catch {
      return res.status(401).json({ error: '登录已过期，请重新登录' });
    }
  };
}

// ---------- AI 配置（可选）：data/ai-config.json ----------
// 格式：{ "baseURL": "https://.../v1", "apiKey": "sk-...", "model": "..." }
const AI_CONFIG_FILE = path.join(__dirname, 'data', 'ai-config.json');
function getAiConfig() {
  try {
    const cfg = JSON.parse(fs.readFileSync(AI_CONFIG_FILE, 'utf8'));
    if (cfg.baseURL && cfg.apiKey && cfg.model) return cfg;
  } catch {}
  return null;
}

async function callAi(prompt) {
  const cfg = getAiConfig();
  if (!cfg) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const r = await fetch(cfg.baseURL.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
      body: JSON.stringify({
        model: cfg.model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.4
      }),
      signal: controller.signal
    });
    const data = await r.json();
    return data.choices?.[0]?.message?.content || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// 规则版讲评生成（无 AI 配置时的兜底，断网可用）
function ruleFeedback(taskTitle, results, code) {
  const lines = [];
  const failed = results.filter(r => !r.ok);
  if (results.length && failed.length === 0) {
    lines.push('✅ 全部测试通过，本次任务完成得很好。');
    if (/range\(/.test(code)) lines.push('亮点：会用 range() 控制循环范围，说明对序列结构理解到位。');
    if (/def\s+\w+\s*\(/.test(code)) lines.push('亮点：主动封装函数，具备了初步的抽象能力。');
    lines.push('建议：试着把程序改造成可处理任意输入的版本，向"算法泛化"迈一步。');
  } else if (results.length) {
    lines.push('⚠️ 通过 ' + (results.length - failed.length) + '/' + results.length + ' 项，还有提升空间。');
    const hasError = failed.some(r => r.error);
    if (hasError) {
      lines.push('诊断：程序运行时报错，优先看红色错误行的行号，常见原因是冒号丢失、缩进不一致、变量名拼写错误。');
    } else {
      lines.push('诊断：程序能跑但结果不对，属于逻辑错误。建议在关键行后加 print() 把中间变量打出来，逐段核对。');
    }
    lines.push('调试策略（计算思维·调试维度）：先定位第一个失败的测试点，最小化复现，再修改，不要大段重写。');
  } else {
    lines.push('本次尚未产生有效运行结果，请先在学生端点击"运行"完成自测再提交。');
  }
  return lines.join('\n');
}

// ---------- 登录 ----------
app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username || '').trim());
  if (!u || !bcrypt.compareSync(String(password || ''), u.password_hash)) {
    return res.status(401).json({ error: '用户名或密码错误' });
  }
  const token = jwt.sign(
    { id: u.id, username: u.username, role: u.role, name: u.display_name, seat: u.seat_no },
    JWT_SECRET,
    { expiresIn: '8h' }
  );
  res.json({ token, role: u.role, name: u.display_name, seat: u.seat_no });
});

app.get('/api/me', auth(), (req, res) => res.json({ user: req.user }));

// ---------- 任务（学生） ----------
app.get('/api/tasks', auth('student'), (req, res) => {
  const tasks = db.prepare('SELECT id, title, description, starter_code, hint FROM tasks ORDER BY id').all();
  const latest = db.prepare(
    'SELECT * FROM submissions WHERE user_id = ? AND task_id = ? ORDER BY id DESC LIMIT 1'
  );
  const out = tasks.map(t => {
    const s = latest.get(req.user.id, t.id);
    return {
      ...t,
      tests: undefined,
      myStatus: s ? (s.passed === s.total ? 'passed' : 'attempted') : 'none',
      myPassed: s ? s.passed : 0,
      myTotal: s ? s.total : 0,
      myAttempts: db.prepare('SELECT COUNT(*) AS n FROM submissions WHERE user_id=? AND task_id=?').get(req.user.id, t.id).n
    };
  });
  res.json({ tasks: out });
});

// 学生提交：由教师机服务端本地 Python 判分（测试点答案不下发学生端）
const { judge } = require('./judge');
app.post('/api/submit', auth('student'), (req, res) => {
  const { taskId, code } = req.body || {};
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!task) return res.status(404).json({ error: '任务不存在' });
  if (!String(code || '').trim()) return res.status(400).json({ error: '代码为空，先写点内容再提交' });
  const results = judge(task, code);
  const passed = results.filter(r => r.ok).length;
  const info = db.prepare(
    'INSERT INTO submissions (task_id, user_id, code, passed, total, results, ai_feedback) VALUES (?,?,?,?,?,?,?)'
  ).run(taskId, req.user.id, String(code || ''), passed, results.length, JSON.stringify(results), ruleFeedback(task.title, results, code));
  const fresh = db.prepare('SELECT ai_feedback, passed, total FROM submissions WHERE id = ?').get(info.lastInsertRowid);
  res.json({ ok: true, submissionId: info.lastInsertRowid, passed: fresh.passed, total: fresh.total, results, aiFeedback: fresh.ai_feedback });
});

// 教师查看某任务全部提交
app.get('/api/teacher/submissions', auth('teacher'), (req, res) => {
  const taskId = Number(req.query.taskId);
  const rows = db.prepare(`
    SELECT s.id, s.code, s.passed, s.total, s.results, s.ai_feedback, s.created_at,
           u.display_name, u.seat_no, u.username
    FROM submissions s JOIN users u ON u.id = s.user_id
    WHERE s.task_id = ? AND s.id IN (
      SELECT MAX(id) FROM submissions WHERE task_id = ? GROUP BY user_id
    )
    ORDER BY s.passed DESC, u.seat_no
  `).all(taskId, taskId);
  res.json({ submissions: rows });
});

// 教师看板：全班汇总
app.get('/api/teacher/summary', auth('teacher'), (req, res) => {
  const tasks = db.prepare('SELECT id, title FROM tasks ORDER BY id').all();
  const students = db.prepare("SELECT id, display_name, seat_no FROM users WHERE role='student' ORDER BY seat_no").all();
  const summary = tasks.map(t => {
    const latest = db.prepare(`
      SELECT s.*, u.display_name, u.seat_no FROM submissions s JOIN users u ON u.id = s.user_id
      WHERE s.task_id = ? AND s.id IN (SELECT MAX(id) FROM submissions WHERE task_id = ? GROUP BY user_id)
    `).all(t.id, t.id);
    const submitted = latest.length;
    const fullPass = latest.filter(s => s.passed === s.total).length;
    // 常见错误聚类（规则版）
    const errorMap = {};
    for (const s of latest) {
      const results = JSON.parse(s.results || '[]');
      for (const r of results) {
        if (r.ok) continue;
        const key = r.error
          ? (r.error.includes('IndentationError') ? '缩进错误' :
             r.error.includes('SyntaxError') ? '语法错误（冒号/括号/引号）' :
             r.error.includes('NameError') ? '变量名错误或未定义' :
             r.error.includes('TypeError') ? '类型错误' : '运行时错误')
          : '结果不符（逻辑错误）';
        errorMap[key] = (errorMap[key] || 0) + 1;
      }
    }
    const commonErrors = Object.entries(errorMap).sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([k, v]) => ({ type: k, count: v }));
    return {
      taskId: t.id, title: t.title, submitted, classSize: students.length,
      fullPass, passRate: submitted ? Math.round((fullPass / submitted) * 100) : 0,
      notSubmitted: students.filter(st => !latest.some(s => s.user_id === st.id)).map(st => st.display_name + '(' + st.seat_no + ')'),
      commonErrors
    };
  });
  res.json({ tasks: summary });
});

// 教师生成讲评稿（AI 可用则调 AI，否则规则模板）
app.post('/api/teacher/lecture-notes', auth('teacher'), async (req, res) => {
  const { taskId } = req.body || {};
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!task) return res.status(404).json({ error: '任务不存在' });
  const latest = db.prepare(`
    SELECT s.*, u.display_name FROM submissions s JOIN users u ON u.id = s.user_id
    WHERE s.task_id = ? AND s.id IN (SELECT MAX(id) FROM submissions WHERE task_id = ? GROUP BY user_id)
  `).all(taskId, taskId);
  const submitted = latest.length;
  const fullPass = latest.filter(s => s.passed === s.total).length;
  const students = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='student'").get().n;
  const errorMap = {};
  for (const s of latest) {
    for (const r of JSON.parse(s.results || '[]')) {
      if (r.ok) continue;
      const key = r.error ? r.error.split('\n')[0].slice(0, 120) : '输出结果不符';
      errorMap[key] = (errorMap[key] || 0) + 1;
    }
  }
  const errText = Object.entries(errorMap).sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `- ${k}（${v} 人次）`).join('\n') || '- 暂无典型错误';
  const prompt = `你是初中信息科技课堂的助教。任务「${task.title}」全班 ${students} 人，提交 ${submitted} 人，全部通过 ${fullPass} 人。典型错误如下：\n${errText}\n请生成一份 200 字以内的课堂讲评稿：先表扬亮点，再针对最高频的 2 个错误给出纠错示范思路，最后布置一个 30 秒的当堂小练。用大白话，面向农村初中学生。`;

  let notes = await callAi(prompt);
  let source = 'AI';
  if (!notes) {
    source = '规则模板（未配置 AI 或 AI 调用失败）';
    notes = `【${task.title} 讲评稿】\n一、总体情况：全班 ${students} 人，提交 ${submitted} 人，完成率 ${submitted ? Math.round(submitted / students * 100) : 0}%，全对 ${fullPass} 人。\n二、表扬：${fullPass ? '全对的同学思路清晰，尤其表扬用循环解决问题的规范写法。' : '大部分同学都能动手尝试，态度值得肯定。'}\n三、典型错误与纠正：\n${errText}\n最常见的问题先看两点：① 冒号和缩进——for/while/if 行末必须有冒号，循环体统一缩进 4 格；② 结果不对时，先打印中间变量再逐行核对。\n四、当堂小练（30 秒）：把今天任务里的循环上限改成 200，答案会变成多少？口算验证后举手。`;
  }
  res.json({ notes, source });
});

// ---------- 教师创建任务 ----------
app.post('/api/teacher/tasks', auth('teacher'), (req, res) => {
  const { title, description, starterCode, tests, hint } = req.body || {};
  if (!title || !description || !Array.isArray(tests) || tests.length === 0) {
    return res.status(400).json({ error: '标题、描述和至少一个测试点必填' });
  }
  const info = db.prepare(
    'INSERT INTO tasks (title, description, starter_code, tests, hint) VALUES (?,?,?,?,?)'
  ).run(title, description, String(starterCode || ''), JSON.stringify(tests), String(hint || ''));
  res.json({ ok: true, taskId: info.lastInsertRowid });
});

// ---------- 静态页面 ----------
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`[机房 AI 助教] 已启动: http://localhost:${PORT}  （教师机内网学生可用 http://<教师机IP>:${PORT}）`);
});
