// 服务端 Python 判分：教师机本地执行学生代码（限时 5 秒/测试点）
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const TMP_DIR = path.join(__dirname, 'data', 'tmp');
if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });

let pyCmd = null;
function findPython() {
  if (pyCmd) return pyCmd;
  for (const cmd of ['python', 'py']) {
    try {
      const r = spawnSync(cmd, ['--version'], { encoding: 'utf8', timeout: 5000 });
      if (r.status === 0) { pyCmd = cmd; return cmd; }
    } catch {}
  }
  return null;
}

function norm(s) {
  return String(s || '').replace(/\r\n/g, '\n').trim();
}

// 返回 [{name, ok, stdout, error}]
function judge(task, code) {
  const tests = JSON.parse(task.tests);
  const cmd = findPython();
  if (!cmd) {
    return tests.map(t => ({ name: t.name, ok: false, stdout: '', error: '教师机未找到 Python，无法判分' }));
  }
  const file = path.join(TMP_DIR, 'sub_' + Date.now() + '_' + Math.random().toString(36).slice(2) + '.py');
  fs.writeFileSync(file, String(code || ''), 'utf8');
  const results = [];
  try {
    for (const t of tests) {
      let stdout = '', error = null, ok = false;
      try {
        const r = spawnSync(cmd, [file], {
          encoding: 'utf8', timeout: 5000, cwd: TMP_DIR,
          env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
        });
        stdout = (r.stdout || '');
        if (r.error && r.error.code === 'ETIMEDOUT') error = '程序运行超时（可能死循环）';
        else if (r.stderr && r.stderr.trim()) {
          const lines = r.stderr.trim().split('\n');
          error = lines[lines.length - 1].slice(0, 200);
        } else if (r.status !== 0) error = '程序异常退出（退出码 ' + r.status + '）';
        ok = !error && norm(stdout) === norm(t.expect);
        if (!ok && !error && norm(stdout).includes(norm(t.expect))) ok = false; // 严格相等，防止蒙混
      } catch (e) {
        error = '判分异常：' + e.message;
      }
      results.push({ name: t.name, ok, stdout: stdout.slice(0, 500), error });
    }
  } finally {
    try { fs.unlinkSync(file); } catch {}
  }
  return results;
}

module.exports = { judge, findPython };
