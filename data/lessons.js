// Business incubator lessons and progress (UC-31 for makers, UC-47 for the Administrator).
const db = require('./db');

const now = () => new Date().toISOString();
const TOPICS = ['quality', 'pricing', 'marketing'];
const TYPES = ['video', 'article'];

function progressOf(userId, lessonId) {
  return db.lessonProgress.find((p) => p.user_id === userId && p.lesson_id === lessonId) || null;
}

function lessonsForMaker(userId, { topic, type } = {}) {
  return db.lessons.filter((l) => l.status === 'published')
    .filter((l) => (!topic || l.topic === topic) && (!type || l.lesson_type === type))
    .sort((a, b) => (b.is_featured ? 1 : 0) - (a.is_featured ? 1 : 0) || new Date(b.published_at) - new Date(a.published_at))
    .map((l) => Object.assign({}, l, { progress: progressOf(userId, l.id) }));
}

function makerProgressSummary(userId) {
  const published = db.lessons.filter((l) => l.status === 'published');
  const mine = published.map((l) => progressOf(userId, l.id));
  const completed = mine.filter((p) => p && p.progress_pct >= 100).length;
  const started = mine.filter((p) => p && p.progress_pct > 0 && p.progress_pct < 100).length;
  return { total: published.length, completed, started, percent: published.length ? Math.round((completed / published.length) * 100) : 0 };
}

const getPublishedLesson = (id) => db.lessons.find((l) => l.id === id && l.status === 'published') || null;

function updateProgress(userId, lessonId, pct) {
  if (!getPublishedLesson(lessonId)) return null;
  const value = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  let row = progressOf(userId, lessonId);
  if (!row) { row = { user_id: userId, lesson_id: lessonId, progress_pct: 0, completed_at: null }; db.lessonProgress.push(row); }
  row.progress_pct = Math.max(row.progress_pct, value);
  if (row.progress_pct >= 100 && !row.completed_at) row.completed_at = now();
  row.updated_at = now();
  return row;
}

// ---------- Administrator (UC-47) ----------
const allLessons = () => db.lessons.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  .map((l) => Object.assign({}, l, { learners: db.lessonProgress.filter((p) => p.lesson_id === l.id).length }));
const getLesson = (id) => db.lessons.find((l) => l.id === id) || null;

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

function saveLesson(id, b, authorId) {
  let l = id ? getLesson(id) : null;
  if (id && !l) return null;
  if (!l) { l = { id: db.newId('l'), status: 'draft', published_at: null, created_at: now(), author_id: authorId }; db.lessons.push(l); }
  Object.assign(l, {
    title: String(b.title).trim(), summary: String(b.summary || '').trim() || null, topic: b.topic, lesson_type: b.lesson_type,
    video_url: b.lesson_type === 'video' ? String(b.video_url).trim() : null,
    content: b.lesson_type === 'article' ? String(b.content).trim() : (String(b.content || '').trim() || null),
    duration_minutes: b.duration_minutes ? Number(b.duration_minutes) : null,
    cover_image_url: String(b.cover_image_url || '').trim() || null, is_featured: b.is_featured === '1',
  });
  if (l.is_featured) db.lessons.forEach((x) => { if (x.id !== l.id) x.is_featured = false; });
  return l;
}

function setLessonStatus(id, status) {
  const l = getLesson(id);
  if (!l || !['draft', 'published'].includes(status)) return null;
  l.status = status;
  if (status === 'published' && !l.published_at) l.published_at = now();
  return l;
}

module.exports = { TOPICS, TYPES, lessonsForMaker, makerProgressSummary, getPublishedLesson, updateProgress, allLessons, getLesson, validateLesson, saveLesson, setLessonStatus };
