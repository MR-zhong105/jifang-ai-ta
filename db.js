// 数据库初始化与种子数据（node:sqlite，Node >= 22.13）
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'jifang.db'));
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('teacher','student')),
  display_name TEXT NOT NULL,
  seat_no TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  starter_code TEXT DEFAULT '',
  tests TEXT NOT NULL,          -- JSON: [{name, expect}]
  hint TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  passed INTEGER NOT NULL,
  total INTEGER NOT NULL,
  results TEXT DEFAULT '[]',    -- JSON: [{name, ok, stdout, error}]
  ai_feedback TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
`);

function seed() {
  const row = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  if (row.n > 0) return;

  const insertUser = db.prepare(
    'INSERT INTO users (username, password_hash, role, display_name, seat_no) VALUES (?,?,?,?,?)'
  );
  const hash = bcrypt.hashSync('123456', 10);
  insertUser.run('teacher001', hash, 'teacher', '钟老师', 'T01');
  for (let i = 1; i <= 40; i++) {
    const num = String(i).padStart(2, '0');
    insertUser.run('s' + num, hash, 'student', '学生' + num, num + '号机');
  }

  const insertTask = db.prepare(
    'INSERT INTO tasks (title, description, starter_code, tests, hint) VALUES (?,?,?,?,?)'
  );
  insertTask.run(
    '热身：输出 Hello, Python!',
    '让程序打印一行 Hello, Python!（注意逗号后有一个空格）',
    '# 在下面写你的代码\n',
    JSON.stringify([{ name: '输出 Hello, Python!', expect: 'Hello, Python!' }]),
    '用 print() 函数'
  );
  insertTask.run(
    '基础：求 1~100 的所有偶数之和',
    '用循环或公式计算 2+4+6+...+100 的结果并打印',
    'total = 0\n# 补全循环\n',
    JSON.stringify([{ name: '结果是 2550', expect: '2550' }]),
    'range(2, 101, 2) 可以取出所有偶数'
  );
  insertTask.run(
    '进阶：判断素数',
    '输入一个正整数 n（程序里直接写在变量里），判断它是不是素数，是则打印"是素数"，否则打印"不是素数"',
    'n = 17\n# 判断 n 是否为素数\n',
    JSON.stringify([
      { name: 'n=17 判断为素数', expect: '是素数' },
      { name: 'n=18 改为 18 后判断不是素数', expect: '不是素数' }
    ]),
    '只需要检查 2 到 n-1（或 sqrt(n)）能不能整除'
  );
  console.log('[db] 已写入种子数据：1 个教师 + 40 个学生 + 3 个任务');
}

seed();

module.exports = db;
