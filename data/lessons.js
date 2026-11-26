// Business incubator lessons and progress — PostgreSQL (UC-31 for makers, UC-47 for the Administrator).
const sql = require('../lib/sql');
const { isUuid } = require('./store');

const TOPICS = ['quality', 'pricing', 'marketing'];
const TYPES = ['video', 'article'];

async function lessonsForMaker(userId, { topic, type } = {}) {
  const rows = await sql.query(`select l.*, row_to_json(p) as progress from incubator_lessons l
                                left join lesson_progress p on p.lesson_id = l.id and p.user_id = $1
                                where l.status = 'published' and ($2::lesson_topic is null or l.topic = $2) and ($3::lesson_type is null or l.lesson_type = $3)
                                order by l.is_featured desc, l.published_at desc`, [userId, topic || null, type || null]);
  return rows;
}

async function makerProgressSummary(userId) {
  const r = await sql.one(`select count(*) as total,
      count(*) filter (where p.progress_pct >= 100) as completed,
      count(*) filter (where p.progress_pct > 0 and p.progress_pct < 100) as started
    from incubator_lessons l left join lesson_progress p on p.lesson_id = l.id and p.user_id = $1 where l.status = 'published'`, [userId]);
  return { total: r.total, completed: r.completed, started: r.started, percent: r.total ? Math.round((r.completed / r.total) * 100) : 0 };
}

const getPublishedLesson = (id) => (isUuid(id) ? sql.one("select * from incubator_lessons where id = $1 and status = 'published'", [id]) : null);

// Progress only goes up; reaching 100% records the completion date.
async function updateProgress(userId, lessonId, pct) {
  if (!(await getPublishedLesson(lessonId))) return null;
  const value = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  return sql.one(`insert into lesson_progress (user_id, lesson_id, progress_pct, completed_at) values ($1, $2, $3::smallint, case when $3::smallint >= 100 then now() end)
                  on conflict (user_id, lesson_id) do update set
                    progress_pct = greatest(lesson_progress.progress_pct, excluded.progress_pct),
                    completed_at = coalesce(lesson_progress.completed_at, case when greatest(lesson_progress.progress_pct, excluded.progress_pct) >= 100 then now() end),
                    updated_at = now()
                  returning *`, [userId, lessonId, value]);
}

// ---------- Administrator (UC-47) ----------
const allLessons = () => sql.query('select l.*, (select count(*) from lesson_progress p where p.lesson_id = l.id) as learners from incubator_lessons l order by l.created_at desc');
const getLesson = (id) => (isUuid(id) ? sql.one('select * from incubator_lessons where id = $1', [id]) : null);

function validateLesson(b) {
  const errors = {};
  if (String(b.title || '').trim().length < 3) errors.title = 'Enter a title.';
  if (!TOPICS.includes(b.topic)) errors.topic = 'Choose a topic.';
  if (!TYPES.includes(b.lesson_type)) errors.lesson_type = 'Choose video or article.';
  if (b.lesson_type === 'video' && !String(b.video_url || '').trim()) errors.video_url = 'A video lesson needs a video link.';
  if (b.lesson_type === 'article' && String(b.content || '').trim().length < 20) errors.content = 'Write the article (at least 20 characters).';
  const d = Number(b.duration_minutes);
  if (String(b.duration_minutes || '').trim() !== '' && !(d > 0 && d < 600)) errors.duration_minutes = 'Enter minutes between 1 and 599.';
  return errors;
}

async function saveLesson(id, b, authorId) {
  if (id && !isUuid(id)) return null;
  const vals = [
    String(b.title).trim(), String(b.summary || '').trim() || null, b.topic, b.lesson_type,
    b.lesson_type === 'video' ? String(b.video_url).trim() : null,
    b.lesson_type === 'article' ? String(b.content).trim() : (String(b.content || '').trim() || null),
    b.duration_minutes ? Number(b.duration_minutes) : null, String(b.cover_image_url || '').trim() || null, b.is_featured === '1',
  ];
  return sql.tx(async (q) => {
    const [l] = id
      ? await q(`update incubator_lessons set title = $2, summary = $3, topic = $4, lesson_type = $5, video_url = $6, content = $7, duration_minutes = $8,
                   cover_image_url = $9, is_featured = $10 where id = $1 returning *`, [id].concat(vals))
      : await q(`insert into incubator_lessons (title, summary, topic, lesson_type, video_url, content, duration_minutes, cover_image_url, is_featured, author_id)
                 values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning *`, vals.concat(authorId));
    if (l && l.is_featured) await q('update incubator_lessons set is_featured = false where id <> $1', [l.id]);   // one featured lesson
    return l || null;
  });
}

async function setLessonStatus(id, status) {
  if (!isUuid(id) || !['draft', 'published'].includes(status)) return null;
  return sql.one("update incubator_lessons set status = $2::lesson_status, published_at = coalesce(published_at, case when $2::text = 'published' then now() end) where id = $1 returning *", [id, status]);
}

module.exports = { TOPICS, TYPES, lessonsForMaker, makerProgressSummary, getPublishedLesson, updateProgress, allLessons, getLesson, validateLesson, saveLesson, setLessonStatus };
