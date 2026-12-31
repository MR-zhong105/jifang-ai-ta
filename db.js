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

// 趣味任务库：启动时自动补齐（老库按标题去重插入，新库随种子一起建）
const FUN_TASKS = [
  {
    title: '趣味：火箭发射倒计时',
    description: '用循环让火箭倒计时发射：从 10 打印到 1（每行一个数字），最后单独打印一行：发射！',
    starter_code: '# 倒计时提示：range(10, 0, -1) 是倒着数的\n',
    tests: JSON.stringify([{ name: '10 到 1 逐行倒计时，最后是 发射！', expect: '10\n9\n8\n7\n6\n5\n4\n3\n2\n1\n发射！' }]),
    hint: '发射！写在 for 循环外面，不要放进循环里'
  },
  {
    title: '趣味：星星金字塔',
    description: '打印 5 行星星金字塔：第 1 行 1 颗星，往下每行多 2 颗，整体居中（像金字塔）。',
    starter_code: '# 每行 = 空格 + 星星，都可以用 字符串 * 数字 快速造出来\n',
    tests: JSON.stringify([{ name: '5 行金字塔图案完全一致', expect: '    *\n   ***\n  *****\n *******\n*********' }]),
    hint: '第 i 行：空格是 5-i 个，星星是 2*i-1 个，print(" "*(5-i) + "*"*(2*i-1))'
  },
  {
    title: '趣味：九九乘法表（前三行）',
    description: '打印 1~3 的乘法口诀，共 3 行。格式要求：乘号用小写字母 x，同一行的乘式之间用一个空格分隔。',
    starter_code: '# 双重循环：外层管行，内层管列\n',
    tests: JSON.stringify([{ name: '前三行格式完全一致', expect: '1x1=1\n1x2=2 2x2=4\n1x3=3 2x3=6 3x3=9' }]),
    hint: '先把一行里每个乘式拼进列表 row，最后 print(" ".join(row)) 一次打出整行——直接用 end=" " 会在行尾多一个空格判不过'
  },
  {
    title: '趣味：口算出题器（考同桌版）',
    description: '用随机数给同桌出 3 道 100 以内加法题。要求：先写 random.seed(6)，再依次取 6 个随机数（每题两个），按 a + b = 的格式打印（数字、加号、等号之间都有空格）。',
    starter_code: 'import random\nrandom.seed(6)  # 固定种子，全班出的题一样，方便对答案\n',
    tests: JSON.stringify([{ name: 'seed(6) 的三道题完全一致', expect: '74 + 11 =\n63 + 98 =\n34 + 5 =' }]),
    hint: 'print(a, "+", b, "=") 会在每项之间自动加一个空格'
  },
  {
    title: '趣味：恺撒密码加密器（特工任务）',
    description: '你是特工，要把情报字符串 HELLO 加密：每个字母在字母表里往后移 3 位（A→D，X→A 循环回去），打印加密后的结果。',
    starter_code: 'secret = "HELLO"\n# 提示：ord() 把字母变编号，chr() 把编号变回字母\n',
    tests: JSON.stringify([{ name: 'HELLO 加密结果是 KHOOR', expect: 'KHOOR' }]),
    hint: '新编号 = (ord(c) - 65 + 3) % 26 + 65，再 chr() 拼起来'
  },
  {
    title: '趣味：ASCII 小猫',
    description: '用 print 画出下面这只 ASCII 小猫（必须一模一样，注意反斜杠要写成 \\\\）：\n/\\_/\\\n( o.o )\n > ^ <',
    starter_code: '# 三行 print 搞定，注意反斜杠转义\n',
    tests: JSON.stringify([{ name: '小猫图案完全一致', expect: '/\\_/\\\n( o.o )\n > ^ <' }]),
    hint: '字符串里的 \\ 要写成 \\\\ 才能打出来一个反斜杠'
  }
];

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
    '程序里写好两个数 17 和 18，用循环依次判断每个数是不是素数：是素数打印"是素数"，不是打印"不是素数"，各占一行。',
    'nums = (17, 18)\n# 依次判断每个数是否为素数\n',
    JSON.stringify([
      { name: '17 是素数、18 不是素数（各一行）', expect: '是素数\n不是素数' }
    ]),
    '先假设是素数，再用循环找因数：只要发现 n % i == 0 就不是素数，break 跳出'
  );
  console.log('[db] 已写入种子数据：1 个教师 + 40 个学生 + 3 个任务');
}

seed();

// 启动时补齐趣味任务（按标题去重，老库也能无痛升级）
function ensureFunTasks() {
  const exists = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE title = ?');
  const insert = db.prepare('INSERT INTO tasks (title, description, starter_code, tests, hint) VALUES (?,?,?,?,?)');
  let added = 0;
  for (const t of FUN_TASKS) {
    if (exists.get(t.title).n === 0) {
      insert.run(t.title, t.description, t.starter_code, t.tests, t.hint);
      added++;
    }
  }
  if (added) console.log(`[db] 已补齐趣味任务 ${added} 个`);
}
ensureFunTasks();

// 启动时把种子任务同步到最新定义（仅覆盖系统内置任务，不动教师自建任务）
function syncSeedTasks() {
  const update = db.prepare('UPDATE tasks SET description=?, starter_code=?, tests=?, hint=? WHERE title=?');
  const rows = [
    ['进阶：判断素数',
      '程序里写好两个数 17 和 18，用循环依次判断每个数是不是素数：是素数打印"是素数"，不是打印"不是素数"，各占一行。',
      'nums = (17, 18)\n# 依次判断每个数是否为素数\n',
      JSON.stringify([{ name: '17 是素数、18 不是素数（各一行）', expect: '是素数\n不是素数' }]),
      '先假设是素数，再用循环找因数：只要发现 n % i == 0 就不是素数，break 跳出'],
    ['趣味：九九乘法表（前三行）',
      '打印 1~3 的乘法口诀，共 3 行。格式要求：乘号用小写字母 x，同一行的乘式之间用一个空格分隔。',
      '# 双重循环：外层管行，内层管列\n',
      JSON.stringify([{ name: '前三行格式完全一致', expect: '1x1=1\n1x2=2 2x2=4\n1x3=3 2x3=6 3x3=9' }]),
      '先把一行里每个乘式拼进列表 row，最后 print(" ".join(row)) 一次打出整行——直接用 end=" " 会在行尾多一个空格判不过']
  ];
  for (const r of rows) update.run(r[1], r[2], r[3], r[4], r[0]);
}
syncSeedTasks();

module.exports = db;
