import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import { hashPassword } from "./auth-utils";

// ===== node:sqlite → 内置原生 SQLite，无需第三方包 =====
// 所有方法同步执行，数据自动写入磁盘

type DB = DatabaseSync;

/** 查询多行 */
export function queryAll(db: DB, sql: string, params: any[] = []): Record<string, any>[] {
  return db.prepare(sql).all(...params) as Record<string, any>[];
}

/** 查询单行 */
export function queryOne(db: DB, sql: string, params: any[] = []): Record<string, any> | null {
  const row = db.prepare(sql).get(...params) as Record<string, any> | undefined;
  return row ?? null;
}

/** 查询单个值 */
export function queryValue<T = number>(db: DB, sql: string, params: any[] = []): T | null {
  const row = queryOne(db, sql, params);
  if (!row) return null;
  const key = Object.keys(row)[0];
  return key ? (row[key] as T) : null;
}

/** 执行 INSERT/UPDATE/DELETE，返回影响行数 */
export function execute(db: DB, sql: string, params: any[] = []): number {
  const result = db.prepare(sql).run(...params);
  return result.changes;
}

/** 获取最后插入行 ID */
export function lastId(db: DB): number {
  const row = db.prepare("SELECT last_insert_rowid() AS id").get() as { id: number } | undefined;
  return row ? Number(row.id) : 0;
}

const DB_PATH = path.join(process.cwd(), "data", "hfut_minecraft.db");

let db: DB | null = null;

export async function getDb(): Promise<DB> {
  if (db) {
    runMigrations(db);
    return db;
  }

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const isNew = !fs.existsSync(DB_PATH);

  db = new DatabaseSync(DB_PATH);

  // WAL 模式：读不阻塞写，多人同时操作更安全
  db.exec("PRAGMA journal_mode=WAL");
  db.exec("PRAGMA foreign_keys=ON");

  if (isNew) {
    initSchema(db);
    seed(db);
  }
  // 新旧库统一执行增量迁移（补列/新表/一次性勋章种子），幂等
  runMigrations(db);

  return db;
}

/**
 * 兼容接口 —— node:sqlite 自动持久化到磁盘，不需要手动 save。
 * 保留此函数避免到处改 import。
 */
export function saveDbSync() {
  // 自动持久化，无需操作
}

// ===== 数据库迁移（已有数据库补充新表/新列） =====
function dRun(d: DB, sql: string, params?: any[]) {
  if (params && params.length > 0) {
    d.prepare(sql).run(...params);
  } else {
    d.exec(sql);
  }
}

// 进程内只跑一次：迁移幂等，每次 getDb 都重复执行几十条 DDL（含大量必然失败的 ALTER）
// 会让每个 API 请求背上固定开销（评论等接口感知明显变慢）
let migrationsDone = false;

function runMigrations(d: DB) {
  if (migrationsDone) return;
  migrationsDone = true;
  // 新增列（ALTER 不支持 IF NOT EXISTS，用 try/catch 吞掉重复错误）
  try { d.exec("ALTER TABLE profiles ADD COLUMN points INTEGER NOT NULL DEFAULT 0"); } catch {}
  try { d.exec("ALTER TABLE prize_inventory ADD COLUMN points_price INTEGER NOT NULL DEFAULT 0"); } catch {}
  try { d.exec("ALTER TABLE prize_claims ADD COLUMN points_cost INTEGER NOT NULL DEFAULT 0"); } catch {}
  try { d.exec("ALTER TABLE event_comments ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'"); } catch {}
  try { d.exec("ALTER TABLE event_comments ADD COLUMN likes INTEGER NOT NULL DEFAULT 0"); } catch {}
  // 评论回复：parent_id = 被回复的顶层评论 id（0 = 顶层评论）
  try { d.exec("ALTER TABLE event_comments ADD COLUMN parent_id INTEGER NOT NULL DEFAULT 0"); } catch {}
  try { d.exec("ALTER TABLE events ADD COLUMN image_urls TEXT DEFAULT '[]'"); } catch {}
  // 活动重构：新增投稿人 / 活动文件字段
  try { d.exec("ALTER TABLE events ADD COLUMN submitter TEXT NOT NULL DEFAULT ''"); } catch {}
  try { d.exec("ALTER TABLE events ADD COLUMN file_url TEXT NOT NULL DEFAULT ''"); } catch {}
  // 合影轮播图：支持后台固定某一张为常驻背景（不参与轮播）
  try { d.exec("ALTER TABLE gallery_photos ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0"); } catch {}
  // 勋章：成员佩戴的勋章（JSON 数组，最多 5 个 medal_key）
  try { d.exec("ALTER TABLE profiles ADD COLUMN equipped_medals TEXT NOT NULL DEFAULT '[]'"); } catch {}
  // 活动管理增强：主持者自由文本（优先于 host_id 关联）+ 报名数手动覆盖（显示 = 实际报名 + 覆盖值）
  try { d.exec("ALTER TABLE events ADD COLUMN host_name TEXT NOT NULL DEFAULT ''"); } catch {}
  try { d.exec("ALTER TABLE events ADD COLUMN registration_override INTEGER NOT NULL DEFAULT 0"); } catch {}
  // 活动勋章：medal_slug 关联 public/medals/{slug}/ 下的参与章/名次章图片（空 = 该活动不发勋章）
  try { d.exec("ALTER TABLE events ADD COLUMN medal_slug TEXT NOT NULL DEFAULT ''"); } catch {}
  // 勋章分槽位设置：{participation|gold|silver|bronze: slug}，单个槽位为空时回退到 medal_slug
  try { d.exec("ALTER TABLE events ADD COLUMN medal_slugs TEXT NOT NULL DEFAULT '{}'"); } catch {}
  // 投稿记录可携带勋章 slug（投稿人随投稿上传的勋章）
  try { d.exec("ALTER TABLE activity_submissions ADD COLUMN medal_slug TEXT NOT NULL DEFAULT ''"); } catch {}
  // 活动趣事：JSON 数组，每项 {id, text}，text 中可用 @玩家名 提及（渲染时解析为玩家资料组件）
  try { d.exec("ALTER TABLE events ADD COLUMN fun_facts TEXT NOT NULL DEFAULT '[]'"); } catch {}
  // 头条活动标记：1 = 设为分类页头条（列表排序优先 + 卡片头部显示金色「头条」标签）
  try { d.exec("ALTER TABLE events ADD COLUMN featured INTEGER NOT NULL DEFAULT 0"); } catch {}
  d.exec(`
    CREATE TABLE IF NOT EXISTS user_medals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      medal_key TEXT NOT NULL,
      label TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, medal_key),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  d.exec("CREATE INDEX IF NOT EXISTS idx_medals_user ON user_medals(user_id)");
  // 头像使用记录：记录每次切换头像的来源（自定义上传 / 恢复 LittleSkin 皮肤）与时间，支持回退
  d.exec(`
    CREATE TABLE IF NOT EXISTS avatar_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'custom',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  d.exec("CREATE INDEX IF NOT EXISTS idx_avatar_history_user ON avatar_history(user_id, id DESC)");
  // 新用户引导：每一步独立持久化并只允许结算一次奖励。
  d.exec(`
    CREATE TABLE IF NOT EXISTS onboarding_progress (
      user_id INTEGER NOT NULL,
      step_key TEXT NOT NULL,
      completed_at DATETIME,
      points_awarded INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, step_key),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  d.exec("CREATE INDEX IF NOT EXISTS idx_onboarding_user ON onboarding_progress(user_id, completed_at)");

  // 清理旧头像重复记录，再以数据库约束保证同一头像不会重复进入历史。
  d.exec(`
    DELETE FROM avatar_history
    WHERE id NOT IN (
      SELECT MAX(id) FROM avatar_history GROUP BY user_id, avatar_url, source
    )
  `);
  d.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_avatar_history_unique ON avatar_history(user_id, avatar_url, source)");

  // 高频公开页查询索引，降低成员页、活动页和积分记录在本地刷新时的等待。
  d.exec("CREATE INDEX IF NOT EXISTS idx_registrations_user_event ON registrations(user_id, event_id)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_registrations_event_signed ON registrations(event_id, signed_at DESC)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_events_type_start ON events(type, start_time DESC)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_points_log_user_created ON points_log(user_id, created_at DESC)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_prize_claims_user_created ON prize_claims(user_id, claimed_at DESC)");

  // 站内统一使用“社区”称谓；只迁移站点管理数据，不改写用户投稿正文。
  d.exec("UPDATE profiles SET bio = REPLACE(bio, '社群', '社区'), tags = REPLACE(tags, '社群', '社区') WHERE bio LIKE '%社群%' OR tags LIKE '%社群%'");
  d.exec("UPDATE events SET title = REPLACE(title, '社群', '社区'), reward_description = REPLACE(reward_description, '社群', '社区') WHERE title LIKE '%社群%' OR reward_description LIKE '%社群%'");
  d.exec("UPDATE prize_inventory SET name = REPLACE(name, '社群', '社区'), sponsor = REPLACE(sponsor, '社群', '社区') WHERE name LIKE '%社群%' OR sponsor LIKE '%社群%'");
  d.exec("UPDATE settings SET value = REPLACE(value, '社群', '社区') WHERE value LIKE '%社群%'");
  d.exec("UPDATE points_log SET reason = REPLACE(reason, '社群', '社区') WHERE reason LIKE '%社群%'");
  d.exec("UPDATE user_medals SET label = REPLACE(label, '社群', '社区') WHERE label LIKE '%社群%'");
  // 报名表重建：去掉 UNIQUE(event_id, user_id) 全约束 → 仅注册用户(user_id>0)保持每活动唯一。
  // 这样游客(user_id=0)可多名报名同一活动（后台按服务器日志批量手动添加时互不冲突）。
  // 旧表自动索引名固定为 sqlite_autoindex_registrations_1，检测到即迁移。
  const regAutoIdx = d.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='sqlite_autoindex_registrations_1'").get();
  if (regAutoIdx) {
    try {
      d.exec("PRAGMA foreign_keys=OFF");
      d.exec(`
        CREATE TABLE registrations_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          event_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL DEFAULT 0,
          littleskin_id TEXT DEFAULT '',
          school TEXT DEFAULT '',
          signed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (event_id) REFERENCES events(id),
          FOREIGN KEY (user_id) REFERENCES users(id)
        )
      `);
      d.exec(`
        INSERT INTO registrations_new (id, event_id, user_id, littleskin_id, school, signed_at, created_at)
        SELECT id, event_id, user_id, littleskin_id, school, signed_at, created_at FROM registrations
      `);
      d.exec("DROP TABLE registrations");
      d.exec("ALTER TABLE registrations_new RENAME TO registrations");
      // 部分唯一索引：仅约束注册用户，游客不受限
      d.exec("CREATE UNIQUE INDEX idx_reg_user_event ON registrations(event_id, user_id) WHERE user_id > 0");
      d.exec("PRAGMA foreign_keys=ON");
    } catch {
      d.exec("PRAGMA foreign_keys=ON");
    }
  }
  // 一次性：给现有成员随机造活动参与记录与获奖勋章（settings 标记防重复）
  seedUserMedals(d);
  // 清理旧分类（mini/medium/normal/large）模拟数据及其关联的报名、评论、评分
  // 必须先删子表（外键引用），再删主表 events，否则触发 FOREIGN KEY constraint failed
  const OLD_TYPES = "('mini','medium','normal','large')";
  d.exec(`DELETE FROM event_comments WHERE event_id IN (SELECT id FROM events WHERE type IN ${OLD_TYPES})`);
  d.exec(`DELETE FROM event_ratings WHERE event_id IN (SELECT id FROM events WHERE type IN ${OLD_TYPES})`);
  d.exec(`DELETE FROM registrations WHERE event_id IN (SELECT id FROM events WHERE type IN ${OLD_TYPES})`);
  // prize_claims 无 event_id 外键，但为避免引用已删除活动，置空即可
  d.exec(`UPDATE prize_claims SET event_id = NULL WHERE event_id IN (SELECT id FROM events WHERE type IN ${OLD_TYPES})`);
  d.exec(`DELETE FROM events WHERE type IN ${OLD_TYPES}`);

  // 站点设置表（社区 logo 等全局配置）
  d.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 新增表
  d.exec(`
    CREATE TABLE IF NOT EXISTS activity_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      user_name TEXT DEFAULT '',
      title TEXT NOT NULL,
      content TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      medal_slug TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewer_id INTEGER,
      review_remark TEXT DEFAULT '',
      reviewed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  d.exec(`
    CREATE TABLE IF NOT EXISTS event_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      user_name TEXT DEFAULT '',
      content TEXT NOT NULL,
      parent_id INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      FOREIGN KEY (event_id) REFERENCES events(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  d.exec(`
    CREATE TABLE IF NOT EXISTS event_ratings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      rating INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(event_id, user_id),
      FOREIGN KEY (event_id) REFERENCES events(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  d.exec("CREATE INDEX IF NOT EXISTS idx_submissions_user ON activity_submissions(user_id)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_submissions_status ON activity_submissions(status)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_comments_event ON event_comments(event_id)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_ratings_event ON event_ratings(event_id)");

  d.exec(`
    CREATE TABLE IF NOT EXISTS ai_context (
      id INTEGER PRIMARY KEY DEFAULT 1,
      context_text TEXT NOT NULL DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  d.exec(`
    CREATE TABLE IF NOT EXISTS site_content (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      chars INTEGER NOT NULL DEFAULT 0,
      absorbed_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  d.exec(`
    CREATE TABLE IF NOT EXISTS comment_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      comment_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(comment_id, user_id)
    )
  `);

  // 冰糖对话：会话 + 消息，登录用户跨设备保存（游客用浏览器本地存储，不落库）
  d.exec(`
    CREATE TABLE IF NOT EXISTS chat_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT '新对话',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  d.exec("CREATE INDEX IF NOT EXISTS idx_chat_conv_user ON chat_conversations(user_id, updated_at DESC)");
  d.exec(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (conversation_id) REFERENCES chat_conversations(id)
    )
  `);
  d.exec("CREATE INDEX IF NOT EXISTS idx_chat_msg_conv ON chat_messages(conversation_id, id)");

  // 活动 AI 综合评分：基于评论样本由大模型生成，保留历史记录，页面取最新一条
  d.exec(`
    CREATE TABLE IF NOT EXISTS event_ai_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      total_score REAL NOT NULL,
      dimensions TEXT NOT NULL DEFAULT '{}',
      summary TEXT NOT NULL DEFAULT '',
      evidence TEXT NOT NULL DEFAULT '[]',
      comment_count INTEGER NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      rating_avg REAL NOT NULL DEFAULT 0,
      model TEXT NOT NULL DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (event_id) REFERENCES events(id)
    )
  `);
  d.exec("CREATE INDEX IF NOT EXISTS idx_ai_score_event ON event_ai_scores(event_id, id DESC)");

  // 合影轮播图（社区活动合影 + 文字说明，管理员编辑）
  d.exec(`
    CREATE TABLE IF NOT EXISTS gallery_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      image_url TEXT NOT NULL,
      caption TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0,
      enabled INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  seedGallery(d);
}

// 首次启动时，把 public/imgs 下的合影图片灌入 gallery_photos（管理员之后补充说明文字）
function seedGallery(d: DB) {
  const base = path.join(process.cwd(), "public", "imgs");
  const dir = path.join(base, "合影轮播图");
  const imgExt = /\.(jpe?g|png|webp)$/i;

  // 已有记录时：把指向原图（png/jpeg）的记录修正为同名 .webp 压缩版（若存在）
  const existing = queryAll(d, "SELECT id, image_url FROM gallery_photos WHERE image_url LIKE '/imgs/合影轮播图/%'");
  for (const row of existing) {
    const webp = row.image_url.replace(/\.(jpe?g|png)$/i, ".webp");
    if (webp !== row.image_url && fs.existsSync(path.join(dir, webp.split("/").pop()!))) {
      execute(d, "UPDATE gallery_photos SET image_url = ? WHERE id = ?", [webp, row.id]);
    }
  }

  const count = queryValue<number>(d, "SELECT COUNT(*) FROM gallery_photos");
  if (count && count > 0) return;

  // 空表 seed：优先 webp 压缩版，无则用原图
  const imgs: string[] = [];
  if (fs.existsSync(path.join(base, "大合照-bg.jpg"))) imgs.push("/imgs/大合照-bg.jpg");
  if (fs.existsSync(dir)) {
    const files = fs.readdirSync(dir).filter((f) => imgExt.test(f)).sort();
    for (const f of files) {
      const webp = f.replace(/\.(jpe?g|png)$/i, ".webp");
      const use = fs.existsSync(path.join(dir, webp)) ? webp : f;
      imgs.push(`/imgs/合影轮播图/${use}`);
    }
  }
  imgs.forEach((url, i) => {
    dRun(d, "INSERT OR IGNORE INTO gallery_photos (image_url, caption, sort_order) VALUES (?, '', ?)", [url, i]);
  });
}

// ===== 勋章随机种子（一次性） =====
// public/medals 下为 AIGC 生成的勋章图：{slug}/{participation|bronze|silver|gold}.png
export const MEDAL_SLUGS = [
  "backstab", "backstab-v2", "bed-wars", "bingo", "bingo-12111", "biohazard-chase",
  "block-hide-seek-v2", "build-guess", "chameleon-hide-seek", "chicken-dinner",
  "dreamland-1930", "exorcism", "hide-and-seek-v2", "minigame-party", "mob-werewolf",
  "monster-archery", "pillars", "pirate-cannon", "sprinter", "would-you-rather",
];
const MEDAL_RANK_TEXT: Record<string, string> = {
  participation: "参与章",
  gold: "名次章(金)",
  silver: "名次章(银)",
  bronze: "名次章(铜)",
};

function shuffleArr<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 给已有成员随机分配活动参与记录 + 获奖勋章（settings 标记 medal_seed_v1 防重复执行）
function seedUserMedals(d: DB) {
  try {
    const done = queryOne(d, "SELECT value FROM settings WHERE key = 'medal_seed_v1'");
    if (done?.value) return;

    const users = queryAll(d, "SELECT id FROM users WHERE deleted_at IS NULL");
    const events = queryAll(d, "SELECT id, title AS name FROM events WHERE deleted_at IS NULL AND status NOT IN ('planning','canceled')");
    if (users.length === 0 || events.length === 0) {
      dRun(d, "INSERT INTO settings (key, value) VALUES ('medal_seed_v1', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value");
      return;
    }

    const insReg = d.prepare("INSERT OR IGNORE INTO registrations (event_id, user_id) VALUES (?, ?)");
    const insMedal = d.prepare("INSERT OR IGNORE INTO user_medals (user_id, medal_key, label) VALUES (?, ?, ?)");
    const updEq = d.prepare("UPDATE profiles SET equipped_medals = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?");

    for (const u of users) {
      const n = 2 + Math.floor(Math.random() * 3); // 每名成员随机参与 2-4 个活动
      const chosen = shuffleArr(events).slice(0, Math.min(n, events.length));
      const medals: { key: string; label: string }[] = [];
      for (const ev of chosen) {
        try { insReg.run(ev.id, u.id); } catch {}
        const slug = MEDAL_SLUGS[Math.floor(Math.random() * MEDAL_SLUGS.length)];
        // 参与章
        medals.push({ key: `${slug}:participation`, label: `${ev.name} 参与章` });
        // 约 45% 概率同时获得名次章（金/银/铜）
        if (Math.random() < 0.45) {
          const r = Math.random();
          const rank = r < 0.35 ? "gold" : r < 0.7 ? "silver" : "bronze";
          medals.push({ key: `${slug}:${rank}`, label: `${ev.name} ${MEDAL_RANK_TEXT[rank]}` });
        }
      }
      for (const m of medals) {
        try { insMedal.run(u.id, m.key, m.label); } catch {}
      }
      // 随机佩戴 3-5 枚
      const equipped = shuffleArr(medals.map((m) => m.key)).slice(0, Math.min(3 + Math.floor(Math.random() * 3), medals.length));
      try { updEq.run(JSON.stringify(equipped), u.id); } catch {}
    }

    dRun(d, "INSERT INTO settings (key, value) VALUES ('medal_seed_v1', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  } catch { /* 勋章种子失败不影响主流程 */ }
}

function initSchema(d: DB) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      littleskin_id TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME
    )
  `);

  d.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL,
      minecraft_username TEXT DEFAULT '',
      qq_number TEXT DEFAULT '',
      school TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      tags TEXT DEFAULT '[]',
      avatar_url TEXT DEFAULT '',
      equipped_medals TEXT DEFAULT '[]',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  // 用户积分
  try { d.exec("ALTER TABLE profiles ADD COLUMN points INTEGER NOT NULL DEFAULT 0"); } catch {}

  d.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'mini',
      status TEXT NOT NULL DEFAULT 'planning',
      host_id INTEGER NOT NULL,
      reward_description TEXT DEFAULT '',
      start_time DATETIME,
      end_time DATETIME,
      content TEXT DEFAULT '',
      winners TEXT DEFAULT '[]',
      image_urls TEXT DEFAULT '[]',
      submitter TEXT NOT NULL DEFAULT '',
      file_url TEXT NOT NULL DEFAULT '',
      medal_slug TEXT NOT NULL DEFAULT '',
      medal_slugs TEXT NOT NULL DEFAULT '{}',
      fun_facts TEXT NOT NULL DEFAULT '[]',
      featured INTEGER NOT NULL DEFAULT 0,
      likes INTEGER DEFAULT 0,
      favorites INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      FOREIGN KEY (host_id) REFERENCES users(id)
    )
  `);
  d.exec("CREATE INDEX IF NOT EXISTS idx_events_type_created ON events(type, created_at DESC) WHERE deleted_at IS NULL");

  d.exec(`
    CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL DEFAULT 0,
      littleskin_id TEXT DEFAULT '',
      school TEXT DEFAULT '',
      signed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (event_id) REFERENCES events(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  // 仅注册用户(user_id>0)每活动唯一；游客(user_id=0)可多人报名同一活动
  try { d.exec("CREATE UNIQUE INDEX idx_reg_user_event ON registrations(event_id, user_id) WHERE user_id > 0"); } catch {}

  d.exec(`
    CREATE TABLE IF NOT EXISTS servers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'online',
      address TEXT DEFAULT '',
      description TEXT DEFAULT '',
      version TEXT DEFAULT '',
      max_players INTEGER DEFAULT 20,
      online_count INTEGER DEFAULT 0,
      image_url TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME
    )
  `);

  d.exec(`
    CREATE TABLE IF NOT EXISTS prize_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'digital',
      category TEXT NOT NULL DEFAULT 'other',
      total_quantity INTEGER NOT NULL DEFAULT 1,
      remaining_quantity INTEGER NOT NULL DEFAULT 1,
      image_url TEXT DEFAULT '',
      sponsor TEXT DEFAULT '',
      cdk_codes TEXT DEFAULT '[]',
      points_price INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME
    )
  `);

  try { d.exec("ALTER TABLE prize_inventory ADD COLUMN points_price INTEGER NOT NULL DEFAULT 0"); } catch {}

  d.exec(`
    CREATE TABLE IF NOT EXISTS prize_claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      event_id INTEGER,
      prize_id INTEGER NOT NULL,
      claimed_code TEXT DEFAULT '',
      points_cost INTEGER NOT NULL DEFAULT 0,
      claimed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (prize_id) REFERENCES prize_inventory(id)
    )
  `);

  try { d.exec("ALTER TABLE prize_claims ADD COLUMN points_cost INTEGER NOT NULL DEFAULT 0"); } catch {}

  d.exec(`
    CREATE TABLE IF NOT EXISTS points_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      points INTEGER NOT NULL,
      type TEXT NOT NULL DEFAULT 'earn',
      reason TEXT DEFAULT '',
      claim_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  d.exec(`
    CREATE TABLE IF NOT EXISTS admin_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER DEFAULT 0,
      username TEXT DEFAULT '',
      method TEXT DEFAULT '',
      path TEXT DEFAULT '',
      params TEXT DEFAULT '',
      status_code INTEGER DEFAULT 200,
      duration_ms INTEGER DEFAULT 0,
      ip TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 站点设置表（社区 logo 等全局配置）
  d.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // build 时 runMigrations 也会跑，避免重复建表
  d.exec(`
    CREATE TABLE IF NOT EXISTS activity_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      user_name TEXT DEFAULT '',
      title TEXT NOT NULL,
      content TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      medal_slug TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      reviewer_id INTEGER,
      review_remark TEXT DEFAULT '',
      reviewed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  d.exec(`
    CREATE TABLE IF NOT EXISTS event_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      user_name TEXT DEFAULT '',
      content TEXT NOT NULL,
      parent_id INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME,
      FOREIGN KEY (event_id) REFERENCES events(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
  d.exec(`
    CREATE TABLE IF NOT EXISTS event_ratings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      rating INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(event_id, user_id),
      FOREIGN KEY (event_id) REFERENCES events(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  // 索引
  d.exec("CREATE INDEX IF NOT EXISTS idx_users_role ON users(role)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_events_type ON events(type)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_events_status ON events(status)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_events_host ON events(host_id)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_reg_event ON registrations(event_id)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_reg_user ON registrations(user_id)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_servers_type ON servers(type)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_claims_user ON prize_claims(user_id)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_logs_user ON admin_logs(user_id)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_logs_created ON admin_logs(created_at)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_logs_path ON admin_logs(path)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_submissions_user ON activity_submissions(user_id)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_submissions_status ON activity_submissions(status)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_comments_event ON event_comments(event_id)");
  d.exec("CREATE INDEX IF NOT EXISTS idx_ratings_event ON event_ratings(event_id)");

  d.exec(`
    CREATE TABLE IF NOT EXISTS ai_context (
      id INTEGER PRIMARY KEY DEFAULT 1,
      context_text TEXT NOT NULL DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  d.exec(`
    CREATE TABLE IF NOT EXISTS site_content (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      chars INTEGER NOT NULL DEFAULT 0,
      absorbed_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 合影轮播图
  d.exec(`
    CREATE TABLE IF NOT EXISTS gallery_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      image_url TEXT NOT NULL,
      caption TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0,
      enabled INTEGER DEFAULT 1,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  seedGallery(d);
}

// ===== 种子数据 =====
function seed(d: DB) {
  const pwHash = hashPassword("DemoAdmin-Local-24!");
  const userPw = hashPassword("DemoMember-Local-24!");

  // 超级管理员
  dRun(d, "INSERT OR IGNORE INTO users (id, littleskin_id, password_hash, role) VALUES (1, ?, ?, ?)",
    ["UiDemoAdmin", pwHash, "super_admin"]);
  dRun(d, "INSERT OR IGNORE INTO profiles (user_id, minecraft_username, school, bio) VALUES (1, 'UiDemoAdmin', '合肥工业大学', '社区超级管理员')");

  // 普通管理员
  const admins = [
    ["LS_TechMaster", "技术组负责人", '["技术组","网站管理员"]'],
    ["LS_EventAdmin", "活动运营负责人", '["运营成员","社区管理员"]'],
    ["LS_CommAdmin", "外联宣传负责人", '["宣传组","外联组"]'],
  ];
  for (let i = 0; i < admins.length; i++) {
    const [lsid, bio, tags] = admins[i];
    dRun(d, "INSERT OR IGNORE INTO users (id, littleskin_id, password_hash, role) VALUES (?, ?, ?, ?)",
      [i + 2, lsid, pwHash, "admin"]);
    dRun(d, "INSERT OR IGNORE INTO profiles (user_id, minecraft_username, school, bio, tags) VALUES (?, ?, ?, ?, ?)",
      [i + 2, lsid.slice(3), "合肥工业大学", bio, tags]);
  }

  // 模拟 50 条成员
  const allTags = [
    "运营成员", "技术组", "宣传组", "外联组",
    "社区管理员", "复原工程参与者", "整合包开发者", "小游戏主持者", "外校友人", "网站管理员",
  ];
  const namePool = [
    "Steve", "Alex", "Notch", "Herobrine", "Dani", "Kai", "Zoe", "Milo", "Ivy", "Leo",
    "汤圆", "冰糖", "土豆", "末影", "苦力怕", "小白", "僵尸", "猪人", "村民", "流浪商人",
    "红石", "命令方块", "TNT", "钻石", "绿宝石", "下界合金", "金苹果", "附魔瓶", "末影珍珠", "烈焰棒",
    "Creeper", "Enderman", "Zombie", "Skeleton", "Piglin", "Villager", "Warden", "Axolotl", "Allay", "Frog",
    "建筑党", "红石党", "生存党", "创造党", "冒险党", "养老党", "技术党", "像素党", "模组党", "原版党",
  ];
  const schoolPool = [
    "合肥工业大学", "中国科学技术大学", "安徽大学", "合肥师范学院", "安徽建筑大学",
    "安徽农业大学", "安徽医科大学", "合肥学院", "安徽理工大学", "清华大学",
  ];
  const bioPool = [
    "热爱 Minecraft，喜欢红石电路。",
    "建筑爱好者，擅长中世纪风格。",
    "生存模式老玩家，享受原版乐趣。",
    "技术宅，喜欢折腾服务器和插件。",
    "模组玩家，玩过上百个整合包。",
    "喜欢和小伙伴一起探险挖矿。",
    "擅长命令方块，做过不少地图。",
    "原版生存党，目标是击败末影龙。",
    "喜欢建造大型工程，城市规划爱好者。",
    "新手玩家，希望能交到更多朋友。",
    "红石机械设计师，自动化狂魔。",
    "像素画作者，在服务器里搞过展览。",
    "喜欢跑酷地图，自制过几张。",
    "PVP 爱好者，常驻小游戏服。",
    "养老玩家，种种菜养养动物。",
  ];

  let seed = 42;
  function srand(): number {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed;
  }

  for (let i = 0; i < 50; i++) {
    const name = namePool[i % namePool.length];
    const tagCount = 1 + (srand() % 3);
    const tagsSet = new Set<string>();
    for (let j = 0; j < tagCount; j++) tagsSet.add(allTags[srand() % allTags.length]);
    const tags = JSON.stringify([...tagsSet]);

    const uid = i + 5;
    dRun(d, "INSERT OR IGNORE INTO users (id, littleskin_id, password_hash, role) VALUES (?, ?, ?, ?)",
      [uid, "LS_" + name, userPw, "user"]);
    dRun(d, "INSERT OR IGNORE INTO profiles (user_id, minecraft_username, qq_number, school, bio, tags) VALUES (?, ?, ?, ?, ?, ?)",
      [uid, name, "1000" + String(i + 2), schoolPool[srand() % schoolPool.length], bioPool[srand() % bioPool.length], tags]);
  }

  seedEvents(d);
  seedServers(d);
  seedPrizes(d);
  seedPoints(d);
}

function seedEvents(d: DB) {
  const types = ["weekly", "festival", "inter-school", "offline", "other"];
  const events = [
    { title: "周末生存联机", type: "mini", reward: "限量披风兑换码", content: "周末生存联机活动，大家一起打怪升级，探索新世界！" },
    { title: "红石机械设计大赛", type: "mini", reward: "社区明信片", content: "用红石搭建最炫酷的机械装置，评委打分排名。" },
    { title: "速通末影龙挑战", type: "mini", reward: " Discord nitro", content: "看谁最快击败末影龙，记录排行。" },
    { title: "像素画创作大赛", type: "mini", reward: "社区明信片", content: "在创造服用方块创作像素画，评选最优秀作品。" },
    { title: "下界探险队", type: "mini", reward: " Discord nitro", content: "组队深入下界，收集资源，挑战堡垒。" },
    { title: "村民交易大厅设计", type: "mini", reward: "社区明信片", content: "设计最高效的村民交易大厅。" },
    { title: "弓箭手靶场挑战", type: "mini", reward: "MC周边钥匙扣", content: "精准射击挑战，看谁箭术最准。" },
    { title: "海底神殿寻宝", type: "mini", reward: " Discord nitro", content: "探索海底神殿，寻找海绵和金块。" },
    { title: "建筑比赛：中世纪城堡", type: "normal", reward: "正版MC CDK", content: "主题：中世纪城堡，限时3天完成。" },
    { title: "PVP淘汰赛", type: "normal", reward: "MC周边T恤", content: "单挑淘汰赛，决出社区PVP之王！" },
    { title: "跑酷地图挑战赛", type: "normal", reward: "MC周边钥匙扣", content: "自制跑酷地图，看谁最快通关。" },
    { title: "整合包体验周", type: "normal", reward: "整合包开发者头衔", content: "体验社区自研整合包，提出反馈建议。" },
    { title: "红石计算机挑战", type: "normal", reward: "正版MC CDK", content: "用红石搭建能做基本运算的计算机。" },
    { title: "摄影大赛：我的世界", type: "normal", reward: "MC周边T恤", content: "在游戏中拍摄最美风景照。" },
    { title: "社区周年庆典", type: "large", reward: "限量版社区周边+正版账号", content: "社区成立周年庆典，包含建筑展、红石展等丰富环节。" },
    { title: "新年烟花大派对", type: "large", reward: "披风+地下城2CDK", content: "新年烟花派对，全员参与，合影留念。" },
    { title: "建筑大师赛：城市天际线", type: "large", reward: "正版MC账号+披风", content: "大型建筑比赛，主题为城市天际线，历时两周。" },
    { title: "红石科技展", type: "large", reward: "正版MC CDK+周边", content: "展示社区最顶尖的红石科技作品。" },
    { title: "社区电竞联赛", type: "large", reward: "MC周边+Discord Nitro", content: "社区首届电竞联赛，包含多个项目的竞技比赛。" },
    { title: "夏日生存挑战赛", type: "large", reward: "披风+正版CDK", content: "为期一周的硬核生存挑战。" },
  ];

  const statuses = ["ended", "planning", "ongoing", "interrupted"];
  let seed = 100;
  function srand2() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed; }

  const now = new Date();
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const status = statuses[Math.floor(i / types.length) % statuses.length];

    let start: string | null = null;
    let end: string | null = null;
    if (status === "ended" || status === "interrupted") {
      start = new Date(now.getTime() - 7 * 86400000).toISOString();
      end = new Date(now.getTime() - 1 * 86400000).toISOString();
    } else {
      start = new Date(now.getTime() + 3 * 86400000).toISOString();
      end = new Date(now.getTime() + 10 * 86400000).toISOString();
    }

    dRun(d,
      "INSERT INTO events (title, type, status, host_id, reward_description, start_time, end_time, content, likes, favorites, image_urls, medal_slug, featured) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [e.title, types[i % types.length], status, e.reward, start, end, e.content, srand2() % 50, srand2() % 20, JSON.stringify(["/imgs/ui/community-bg-1280.webp"]), ["bingo", "bed-wars", "build-guess"][i % 3], Number(i < types.length)]);
  }
}

function seedServers(d: DB) {
  const servers = [
    ["天逸主服 - Survival", "main", "online", "play.hfutmc.test", "原版生存服，长期开放，邀请制。", "1.21.x", 60, 1],
    ["天逸主服 - Creative", "main", "online", "creative.hfutmc.test", "创造服，自由建筑，展示作品。", "1.21.x", 30, 2],
    ["天逸主服 - Mirror-Survival", "main", "online", "mirror.hfutmc.test", "生存服镜像，备用线路。", "1.21.x", 40, 3],
    ["Mini-Games", "main", "online", "games.hfutmc.test", "小游戏服，PVP、跑酷等。", "1.21.x", 50, 4],
    ["SlimeFun 服", "long_term", "closed", "sf.hfutmc.test", "SlimeFun 科技服，已结档。", "1.20.x", 30, 5],
    ["周末短期生存 #12", "short_term", "online", "w12.hfutmc.test", "第12期周末短期生存，主题：海岛探险。", "1.21.x", 20, 6],
    ["万圣节限定服", "short_term", "maintaining", "hw.hfutmc.test", "万圣节主题活动服，维护中。", "1.21.x", 20, 7],
  ];
  for (const s of servers) {
    dRun(d,
      "INSERT INTO servers (name, type, status, address, description, version, max_players, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      s);
  }
}

function seedPrizes(d: DB) {
  const cdkMC = JSON.stringify(["MC-AAAA-BBBB-1111", "MC-CCCC-DDDD-2222", "MC-EEEE-FFFF-3333"]);
  const cdkDungeon = JSON.stringify(["DG-X1Y2-Z3W4-001", "DG-X1Y2-Z3W4-002"]);

  const prizes: [string, string, string, number, number, string, number, string?][] = [
    ["限量版社区披风", "digital", "cape", 5, 3, "技术组自费", 500, cdkMC],
    ["Mojang 官方披风 CDK", "digital", "cape", 3, 2, "社区经费", 800, cdkMC],
    ["社区明信片套装（全套）", "physical", "postcard", 20, 15, "宣传组", 100],
    ["社区限定明信片（单张）", "physical", "postcard", 50, 38, "宣传组", 30],
    ["Minecraft 正版 CDK", "digital", "cdk_mc", 3, 1, "社区经费", 300, cdkMC],
    ["Minecraft 正版账号（已激活）", "digital", "cdk_mc", 2, 2, "校友赞助", 600, cdkDungeon],
    ["我的世界地下城2 CDK", "digital", "cdk_dungeon2", 2, 2, "社区经费", 200, cdkDungeon],
    ["地下城2 豪华版 CDK", "digital", "cdk_dungeon2", 1, 1, "外联组赞助", 350],
    ["MC 周边 T恤（M号）", "physical", "other", 5, 4, "外联组赞助", 150],
    ["MC 周边 T恤（L号）", "physical", "other", 5, 3, "外联组赞助", 150],
    ["MC 周边钥匙扣", "physical", "other", 10, 8, "宣传组", 80],
    ["社区贴纸套装", "physical", "other", 30, 25, "宣传组", 40],
  ];

  for (const p of prizes) {
    dRun(d,
      "INSERT INTO prize_inventory (name, type, category, total_quantity, remaining_quantity, sponsor, points_price, cdk_codes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7] || "[]"]);
  }
}

function seedPoints(d: DB) {
  dRun(d, "UPDATE profiles SET points = 500 WHERE user_id = 1");
  dRun(d, "UPDATE profiles SET points = 200 WHERE user_id IN (2, 3, 4)");
  const count = queryValue<number>(d, "SELECT COUNT(*) FROM profiles") || 0;
  for (let i = 5; i <= count; i++) {
    const pts = 50 + Math.floor(Math.random() * 100);
    dRun(d, "UPDATE profiles SET points = ? WHERE user_id = ?", [pts, i]);
  }
}
