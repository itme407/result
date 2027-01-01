'use strict';

const http = require('http');
const https = require('https');
const tls = require('tls');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { randomUUID } = require('crypto');
const grades = require('./lib/grades');
const { parseResultHtml } = require('./lib/parse');

const RAPIDSSL_PEM_PATH = path.join(__dirname, 'lib', 'certs', 'rapidssl-g1.pem');
const VTU_CA_BUNDLE = fs.existsSync(RAPIDSSL_PEM_PATH)
  ? [...tls.rootCertificates, fs.readFileSync(RAPIDSSL_PEM_PATH, 'utf8')]
  : undefined;
// results.vtu.ac.in serves a single leaf cert without its DigiCert/RapidSSL G1 intermediate.
// Bundling the public intermediate keeps full strict TLS verification enabled.
const vtuHttpsAgent = new https.Agent({
  ca: VTU_CA_BUNDLE,
  rejectUnauthorized: true,
  keepAlive: false,
});

const PORT = process.env.PORT || 4173;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const SEED_DATA = path.join(ROOT, 'data', 'students.json');
const IS_SERVERLESS = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT);
// Vercel's /var/task bundle is read-only; persist runtime cache under /tmp instead.
const DATA = IS_SERVERLESS ? path.join(os.tmpdir(), 'vtuwise-students.json') : SEED_DATA;
const VTU = 'https://results.vtu.ac.in';

const EXAMS = [
  { id: 'dj27', name: 'Dec 2026 / Jan 2027', path: 'DJ27cbcs', type: 'Regular' },
  { id: 'sme26rv', name: 'Summer & Makeup 2026', path: 'SME26rvcbcs', type: 'Revaluation' },
  { id: 'sme26', name: 'Summer & Makeup 2026', path: 'SME26cbcs', type: 'Summer' },
  { id: 'mj26', name: 'May / June 2026', path: 'MJ26cbcs', type: 'Regular' },
  { id: 'mj26rv', name: 'May / June 2026', path: 'MJ26rvcbcs', type: 'Revaluation' },
  { id: 'ode26', name: 'November 2026 · ODE', path: 'ODEN26cbcs', type: 'ODE' },
  { id: 'd25', name: 'December 2025 / January 2026', path: 'D25J26Ecbcs', type: 'Regular' },
  { id: 'd25rv', name: 'December 2025 / January 2026', path: 'D25J26RVcbcs', type: 'Revaluation' },
  { id: 'jj25', name: 'June / July 2025', path: 'JJEcbcs25', type: 'Regular' },
  { id: 'jj25rv', name: 'June / July 2025', path: 'JJRVcbcs25', type: 'Revaluation' },
  { id: 'se25', name: 'Summer Semester 2025', path: 'SEcbcs25', type: 'Summer' },
  { id: 'serv25', name: 'Summer Semester 2025', path: 'SERVcbcs25', type: 'Revaluation' },
  { id: 'mu25', name: 'Makeup 2025', path: 'MakeUpEcbcs25', type: 'Makeup' },
  { id: 'dj25', name: 'December 2024 / January 2025', path: 'DJcbcs25', type: 'Regular' },
  { id: 'dj25rv', name: 'December 2024 / January 2025', path: 'DJRVcbcs25', type: 'Revaluation' },
  { id: 'jj24', name: 'June / July 2024', path: 'JJEcbcs24', type: 'Regular' },
  { id: 'jj24rv', name: 'June / July 2024', path: 'JJRVcbcs24', type: 'Revaluation' },
  { id: 'mu24', name: 'Makeup 2024', path: 'MakeUpEcbcs24', type: 'Makeup' },
  { id: 'dj24', name: 'December 2023 / January 2024', path: 'DJcbcs24', type: 'Regular' },
  { id: 'dj24rv', name: 'December 2023 / January 2024', path: 'DJRVcbcs24', type: 'Revaluation' },
  { id: 'jj23', name: 'May / June / July 2023', path: 'JJEcbcs23', type: 'Regular' },
  { id: 'jj23rv', name: 'May / June / July 2023', path: 'JJRVEcbcs23', type: 'Revaluation' },
  { id: 'mu23', name: 'Makeup 2023', path: 'MakeUpEcbcs23', type: 'Makeup' },
  { id: 'jf23', name: 'January / February 2023', path: 'JFEcbcs23', type: 'Regular' },
  { id: 'jf23rv', name: 'January / February 2023', path: 'JFRVEcbcs23', type: 'Revaluation' },
  { id: 'jj22', name: 'June / July 2022', path: 'JJEcbcs22', type: 'Regular' },
  { id: 'jj22rv', name: 'June / July 2022', path: 'JJRVEcbcs22', type: 'Revaluation' },
];

const sessions = new Map();

function sub(code, name, internal, external, result) {
  const total = (internal ?? 0) + (external ?? 0);
  return { subject_code: code, subject_name: name, internal, external, total, grade: '', result };
}

const SAMPLE = {
  '1XX22CS001': {
    student: { usn: '1XX22CS001', name: 'Ananya Rao', branch: '', batch: '', sample: true },
    semesters: {
      3: [
        sub('BCS301', 'Mathematics for CS', 38, 52, 'P'),
        sub('BCS302', 'Digital Design & Computer Organization', 40, 48, 'P'),
        sub('BCS303', 'Operating Systems', 36, 44, 'P'),
        sub('BCS304', 'Data Structures and Applications', 42, 46, 'P'),
        sub('BCS305', 'Data Structures Lab', 46, 0, 'P'),
        sub('BCS306', 'Object Oriented Programming', 35, 41, 'P'),
        sub('BCS307', 'Social Connect', 44, 0, 'P'),
        sub('BCSL358', 'Lab / Ability Enhancement', 47, 0, 'P'),
      ],
      4: [
        sub('BCS401', 'Analysis & Design of Algorithms', 33, 40, 'P'),
        sub('BCS402', 'Microcontrollers', 37, 49, 'P'),
        sub('BCS403', 'Database Management System', 41, 55, 'P'),
        sub('BCS404', 'ADA Lab', 45, 0, 'P'),
        sub('BCS405', 'Biology for Engineers', 30, 28, 'P'),
        sub('BCS407', 'Universal Human Values', 40, 0, 'P'),
        sub('BCS408', 'Ability Enhancement', 42, 0, 'P'),
        sub('BCS456', 'Technical Writing', 38, 0, 'P'),
      ],
      5: [
        sub('BCS501', 'Software Engineering', 34, 36, 'P'),
        sub('BCS502', 'Computer Networks', 29, 22, 'F'),
        sub('BCS503', 'Theory of Computation', 31, 39, 'P'),
        sub('BCS504', 'CN Lab', 40, 0, 'P'),
        sub('BCS508', 'Environmental Studies', 36, 0, 'P'),
        sub('BCS515', 'Database Lab', 44, 0, 'P'),
        sub('BCS557', 'Professional Elective', 33, 42, 'P'),
        sub('BCS586', 'Mini Project', 46, 0, 'P'),
      ],
    },
  },
  '1XX22CS002': {
    student: { usn: '1XX22CS002', name: 'Rahul Shenoy', branch: '', batch: '', sample: true },
    semesters: {
      5: [
        sub('BCS501', 'Software Engineering', 40, 50, 'P'),
        sub('BCS502', 'Computer Networks', 38, 47, 'P'),
        sub('BCS503', 'Theory of Computation', 36, 44, 'P'),
        sub('BCS504', 'CN Lab', 48, 0, 'P'),
        sub('BCS508', 'Environmental Studies', 42, 0, 'P'),
        sub('BCS515', 'Database Lab', 45, 0, 'P'),
        sub('BCS557', 'Professional Elective', 39, 51, 'P'),
        sub('BCS586', 'Mini Project', 47, 0, 'P'),
      ],
    },
  },
  '1XX22CS003': {
    student: { usn: '1XX22CS003', name: 'Meera Patil', branch: '', batch: '', sample: true },
    semesters: {
      5: [
        sub('BCS501', 'Software Engineering', 28, 30, 'P'),
        sub('BCS502', 'Computer Networks', 25, 18, 'F'),
        sub('BCS503', 'Theory of Computation', 22, 16, 'F'),
        sub('BCS504', 'CN Lab', 35, 0, 'P'),
        sub('BCS508', 'Environmental Studies', 30, 0, 'P'),
        sub('BCS515', 'Database Lab', 33, 0, 'P'),
        sub('BCS557', 'Professional Elective', 27, 20, 'F'),
        sub('BCS586', 'Mini Project', 40, 0, 'P'),
      ],
    },
  },
};

function decorate(record) {
  const meta = grades.metaFromUSN(record.student.usn);
  record.student.branch = record.student.branch || meta.branch;
  record.student.batch = record.student.batch || meta.batch;
  record.student.college = meta.college;
  record.stats = grades.summarize(record);
  return record;
}

function loadStore() {
  for (const file of [DATA, SEED_DATA]) {
    try {
      if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      // ignore corrupt or unreadable cache files
    }
  }
  return {};
}

function saveStore(store) {
  try {
    fs.mkdirSync(path.dirname(DATA), { recursive: true });
    const clean = {};
    Object.entries(store).forEach(([usn, rec]) => {
      if (rec.student && rec.student.sample) return;
      clean[usn] = rec;
    });
    fs.writeFileSync(DATA, JSON.stringify(clean, null, 2));
  } catch (err) {
    console.warn('[store] write skipped:', err && err.message ? err.message : err);
  }
}

let store = loadStore();

function getRecord(usn) {
  const key = usn.toUpperCase();
  if (store[key]) return decorate(structuredClone(store[key]));
  if (SAMPLE[key]) return decorate(structuredClone(SAMPLE[key]));
  return null;
}

function putRecord(record) {
  const usn = record.student.usn.toUpperCase();
  record.student.usn = usn;
  record.student.sample = false;
  decorate(record);
  store[usn] = record;
  saveStore(store);
  return decorate(structuredClone(record));
}

function mergeRecord(existing, incoming) {
  const base = existing
    ? structuredClone(existing)
    : { student: { ...incoming.student }, semesters: {} };
  if (incoming.student.name && incoming.student.name !== 'Student') {
    base.student.name = incoming.student.name;
  }
  base.student.usn = incoming.student.usn || base.student.usn;
  Object.entries(incoming.semesters || {}).forEach(([sem, subjects]) => {
    const prev = base.semesters[sem] || [];
    const map = new Map(prev.map((s) => [s.subject_code, s]));
    subjects.forEach((s) => map.set(s.subject_code, s));
    base.semesters[sem] = [...map.values()];
  });
  return putRecord(base);
}

function cohortRecords(usn, type) {
  const me = grades.metaFromUSN(usn);
  const all = { ...SAMPLE, ...store };
  return Object.values(all)
    .map((rec) => decorate(structuredClone(rec)))
    .filter((rec) => {
      const meta = grades.metaFromUSN(rec.student.usn);
      if (type === 'class') return meta.cohort === me.cohort;
      return meta.univ === me.univ;
    });
}

function send(res, status, body, type) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
}

function mergeCookies(current, setCookies) {
  const jar = new Map();
  String(current || '').split(';').forEach((part) => {
    const [k, ...rest] = part.trim().split('=');
    if (k && rest.length) jar.set(k, rest.join('='));
  });
  (setCookies || []).forEach((line) => {
    const pair = String(line).split(';')[0];
    const eq = pair.indexOf('=');
    if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  });
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

const VTU_TIMEOUT_MS = Number(process.env.VTU_TIMEOUT_MS || 12000);

function vtuRequestOnce(url, { cookies = '', method = 'GET', form, referer, timeoutMs = VTU_TIMEOUT_MS } = {}) {
  const target = new URL(url);
  const isHttps = target.protocol === 'https:';
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    Connection: 'close',
    Referer: referer || url,
  };
  if (method === 'POST') headers.Origin = VTU;
  if (cookies) headers.Cookie = cookies;
  let body = null;
  if (form) {
    body = Buffer.from(new URLSearchParams(form).toString(), 'utf8');
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    headers['Content-Length'] = String(body.length);
  }

  return new Promise((resolve, reject) => {
    const transport = isHttps ? https : http;
    const req = transport.request(
      target,
      {
        method,
        headers,
        agent: isHttps ? vtuHttpsAgent : undefined,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const rawSetCookie = res.headers['set-cookie'];
          const setCookies = Array.isArray(rawSetCookie) ? rawSetCookie : rawSetCookie ? [rawSetCookie] : [];
          resolve({
            status: res.statusCode || 0,
            location: res.headers.location || null,
            contentType: res.headers['content-type'] || '',
            cookies: mergeCookies(cookies, setCookies),
            buf,
            text: () => buf.toString('utf8'),
          });
        });
        res.on('error', reject);
      }
    );

    req.on('timeout', () => {
      req.destroy(Object.assign(new Error(`results.vtu.ac.in took longer than ${Math.round(timeoutMs / 1000)}s to respond. VTU servers appear slow or offline right now.`), { code: 'ETIMEOUT_ABORT' }));
    });

    req.on('error', (err) => {
      if (err && err.code === 'ETIMEOUT_ABORT') return reject(err);
      const code = err && err.code;
      if (code === 'ECONNRESET') {
        return reject(Object.assign(new Error('Could not connect to results.vtu.ac.in (ECONNRESET).'), { code }));
      }
      if (code === 'ETIMEDOUT' || code === 'ECONNREFUSED' || code === 'EHOSTUNREACH') {
        return reject(new Error('results.vtu.ac.in is currently unreachable (VTU server appears offline). Try again when VTU is back online, or test with sample USNs (1XX22CS001–003) / Manual Entry.'));
      }
      if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
        return reject(new Error('Could not resolve results.vtu.ac.in. Check your internet/DNS connection.'));
      }
      return reject(new Error(`Could not connect to results.vtu.ac.in (${code || err.message || 'network error'}).`));
    });

    if (body) req.write(body);
    req.end();
  });
}

async function vtuRequest(url, opts = {}) {
  try {
    return await vtuRequestOnce(url, opts);
  } catch (err) {
    if (err && err.code === 'ECONNRESET') {
      return await vtuRequestOnce(url, opts);
    }
    throw err;
  }
}

function resolveExam(examId, customUrl) {
  if (customUrl) {
    const raw = String(customUrl).trim();
    const withProto = /^https?:\/\//i.test(raw) ? raw : `${VTU}/${raw.replace(/^\//, '')}`;
    const url = new URL(withProto);
    if (url.hostname !== 'results.vtu.ac.in') {
      throw new Error('Paste a link from results.vtu.ac.in only.');
    }
    let base = url.pathname;
    if (base.endsWith('.php')) base = base.slice(0, base.lastIndexOf('/'));
    base = base.replace(/\/$/, '');
    return { indexUrl: `${VTU}${base}/index.php`, resultUrl: `${VTU}${base}/resultpage.php`, name: base.replace(/^\//, '') };
  }
  const exam = EXAMS.find((e) => e.id === examId) || EXAMS[0];
  return {
    indexUrl: `${VTU}/${exam.path}/index.php`,
    resultUrl: `${VTU}/${exam.path}/resultpage.php`,
    name: exam.name,
  };
}

// Resolve VTU sitting path from USN batch year + semester (1-8) + examType (Regular / Revaluation / Summer / Makeup)
const SITTING_BY_TERM = {
  // key: `${examYear}_${even ? 'E' : 'O'}` -> { Regular, Revaluation, Summer, Makeup }
  '27_O': { Regular: 'dj27', Revaluation: 'dj27',   Summer: 'sme26', Makeup: 'sme26' },
  '26_E': { Regular: 'mj26', Revaluation: 'mj26rv', Summer: 'sme26', Makeup: 'sme26' },
  '26_O': { Regular: 'd25',  Revaluation: 'd25rv',  Summer: 'se25',  Makeup: 'mu25' },
  '25_E': { Regular: 'jj25', Revaluation: 'jj25rv', Summer: 'se25',  Makeup: 'mu25' },
  '25_O': { Regular: 'dj25', Revaluation: 'dj25rv', Summer: 'se25',  Makeup: 'mu24' },
  '24_E': { Regular: 'jj24', Revaluation: 'jj24rv', Summer: 'mu24',  Makeup: 'mu24' },
  '24_O': { Regular: 'dj24', Revaluation: 'dj24rv', Summer: 'mu23',  Makeup: 'mu23' },
  '23_E': { Regular: 'jj23', Revaluation: 'jj23rv', Summer: 'mu23',  Makeup: 'mu23' },
  '23_O': { Regular: 'jf23', Revaluation: 'jf23rv', Summer: 'mu23',  Makeup: 'mu23' },
  '22_E': { Regular: 'jj22', Revaluation: 'jj22rv', Summer: 'mu23',  Makeup: 'mu23' },
};

function resolveExamBySem(usn, semester, examType) {
  const cleanUsn = String(usn || '').toUpperCase();
  const sem = Number(semester);
  if (!/^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(cleanUsn)) {
    throw new Error('Enter a valid USN first.');
  }
  if (!sem || sem < 1 || sem > 8) {
    throw new Error('Select a semester from 1 to 8.');
  }
  const type = ['Regular', 'Revaluation', 'Summer', 'Makeup'].includes(examType) ? examType : 'Regular';
  const batchYr = parseInt(cleanUsn.slice(3, 5), 10); // e.g. 23 for 2023 batch
  const academicOffset = Math.ceil(sem / 2); // sem 1,2 -> +1 (yr 24); sem 3,4 -> +2 (yr 25); sem 5,6 -> +3 (yr 26)
  const examYr = batchYr + academicOffset;
  const isEven = sem % 2 === 0;
  const termKey = `${examYr}_${isEven ? 'E' : 'O'}`;
  const slot = SITTING_BY_TERM[termKey];
  if (slot && slot[type]) {
    return resolveExam(slot[type], null);
  }
  // Fall back to the most recent matching sitting type if term is outside the table
  if (type === 'Revaluation') return resolveExam('sme26rv', null);
  if (type === 'Summer') return resolveExam('sme26', null);
  if (type === 'Makeup') return resolveExam('sme26', null);
  return resolveExam(examYr >= 27 ? 'dj27' : examYr === 26 ? 'mj26' : 'jj22', null);
}

async function openCaptcha(target) {
  const started = Date.now();
  let cookies = '';
  let currentUrl = target.indexUrl;
  let page = await vtuRequest(currentUrl, { cookies });
  cookies = page.cookies;

  for (let i = 0; i < 3 && page.status >= 300 && page.status < 400 && page.location; i++) {
    const next = new URL(page.location, currentUrl).href;
    page = await vtuRequest(next, { cookies, referer: currentUrl });
    currentUrl = next;
    cookies = page.cookies;
  }

  if (page.status >= 400) {
    throw new Error(`VTU returned HTTP ${page.status} for this exam link. Try another exam sitting.`);
  }

  const html = page.text();
  const hasJsToken = /name=["']js_token["']/i.test(html);
  const token = (
    html.match(/name=["']Token["'][^>]*value=["']([^"']+)["']/i) ||
    html.match(/value=["']([^"']+)["'][^>]*name=["']Token["']/i) ||
    []
  )[1];
  if (!token) {
    throw new Error('VTU did not return a result form. The exam link may be down.');
  }
  const src = (
    html.match(/<img[^>]+src=["']([^"']*captcha[^"']*)["']/i) ||
    html.match(/<img[^>]+src=["']([^"']*securimage[^"']*)["']/i) ||
    []
  )[1];
  if (!src) throw new Error('Captcha image was not on the VTU form.');
  let decodedSrc = src;
  while (/&amp;/i.test(decodedSrc)) decodedSrc = decodedSrc.replace(/&amp;/gi, '&');
  const captchaUrl = new URL(decodedSrc, currentUrl).href;
  const img = await vtuRequest(captchaUrl, { cookies, referer: currentUrl });
  if (img.status >= 400 || !img.buf.length) {
    throw new Error(`VTU captcha image failed to load (HTTP ${img.status}).`);
  }
  cookies = img.cookies || cookies;
  const mime = img.contentType.includes('png') ? 'image/png' : img.contentType.includes('gif') ? 'image/gif' : 'image/jpeg';
  const id = randomUUID();
  sessions.set(id, { cookies, token, hasJsToken, ...target, created: Date.now() });
  const tookMs = Date.now() - started;
  console.log(`[captcha] ${target.indexUrl} loaded in ${tookMs}ms`);
  return { sessionId: id, captcha: `data:${mime};base64,${img.buf.toString('base64')}`, tookMs };
}

function pruneSessions() {
  const cutoff = Date.now() - 12 * 60 * 1000;
  for (const [id, session] of sessions) {
    if (session.created < cutoff) sessions.delete(id);
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' });
      return res.end();
    }

    if (url.pathname === '/api/exams') return send(res, 200, { exams: EXAMS });

    if (url.pathname === '/api/status') {
      return send(res, 200, {
        ok: true,
        runtime: 'node',
        nodeVersion: process.version,
        exams: EXAMS.length,
        savedStudents: Object.keys(store).length,
        sampleUSNs: Object.keys(SAMPLE),
      });
    }

    if (url.pathname === '/api/student' && req.method === 'GET') {
      const usn = (url.searchParams.get('usn') || '').toUpperCase();
      const record = getRecord(usn);
      if (!record) return send(res, 200, { success: false, source: 'miss' });
      return send(res, 200, { success: true, source: record.student.sample ? 'sample' : 'saved', data: record });
    }

    if (url.pathname === '/api/captcha' && req.method === 'POST') {
      pruneSessions();
      const body = await readBody(req);
      const target = body.semester && body.examType && !body.url
        ? resolveExamBySem(body.usn, body.semester, body.examType)
        : resolveExam(body.examId, body.url);
      const opened = await openCaptcha(target);
      return send(res, 200, { success: true, examName: target.name || '', ...opened });
    }

    if (url.pathname === '/api/submit' && req.method === 'POST') {
      const body = await readBody(req);
      const session = sessions.get(body.sessionId);
      const usn = String(body.usn || '').toUpperCase();
      const captcha = String(body.captcha || '').trim();
      if (!session) return send(res, 200, { success: false, error: 'Captcha expired. Load a new one.', retry: true });
      if (!/^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(usn)) {
        return send(res, 200, { success: false, error: 'USN should look like 1XX22CS001.' });
      }
      if (captcha.length < 4) return send(res, 200, { success: false, error: 'Enter the captcha letters.' });
      const year = new Date().getFullYear();
      const form = {
        lns: usn,
        captchacode: captcha,
        Token: session.token,
      };
      if (session.hasJsToken) {
        form.js_token = Buffer.from(`student_access_${year}`).toString('base64');
      }
      let posted = await vtuRequest(session.resultUrl, {
        cookies: session.cookies,
        method: 'POST',
        referer: session.indexUrl,
        form,
      });
      let postCookies = posted.cookies;
      let postUrl = session.resultUrl;
      for (let i = 0; i < 3 && posted.status >= 300 && posted.status < 400 && posted.location; i++) {
        const next = new URL(posted.location, postUrl).href;
        posted = await vtuRequest(next, { cookies: postCookies, referer: postUrl });
        postUrl = next;
        postCookies = posted.cookies || postCookies;
      }
      sessions.delete(body.sessionId);
      const parsed = parseResultHtml(posted.text(), usn);
      console.log(`[submit] ${session.resultUrl} ${usn} status=${posted.status} ok=${parsed.ok} ${parsed.ok ? 'sems=' + Object.keys(parsed.semesters).join(',') : 'err=' + parsed.error}`);
      if (!parsed.ok) return send(res, 200, { success: false, error: parsed.error, retry: !!parsed.retry });
      const saved = mergeRecord(store[usn] || null, parsed);
      return send(res, 200, { success: true, source: 'live', data: saved });
    }

    if (url.pathname === '/api/manual' && req.method === 'POST') {
      const body = await readBody(req);
      const usn = String(body.usn || '').toUpperCase();
      const sem = Number(body.semester);
      if (!/^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(usn)) {
        return send(res, 200, { success: false, error: 'Enter a valid USN first.' });
      }
      if (!sem || sem < 1 || sem > 8) return send(res, 200, { success: false, error: 'Choose a semester from 1 to 8.' });
      const subjects = (body.subjects || []).filter((s) => s && s.subject_code && s.subject_name).map((s) => ({
        subject_code: String(s.subject_code).toUpperCase().trim(),
        subject_name: String(s.subject_name).trim(),
        internal: s.internal === '' || s.internal === null || s.internal === undefined ? null : Number(s.internal),
        external: s.external === '' || s.external === null || s.external === undefined ? null : Number(s.external),
        total: s.total === '' || s.total === null || s.total === undefined ? null : Number(s.total),
        grade: '',
        result: ['P', 'F', 'AB', 'WH', 'RV'].includes(s.result) ? s.result : 'P',
        credits: s.credits === '' || s.credits === undefined ? undefined : Number(s.credits),
      }));
      if (!subjects.length) return send(res, 200, { success: false, error: 'Add at least one subject.' });
      const existing = store[usn] ? structuredClone(store[usn]) : (SAMPLE[usn] ? structuredClone(SAMPLE[usn]) : null);
      const saved = mergeRecord(existing, {
        student: { usn, name: body.name || (existing && existing.student.name) || 'Student' },
        semesters: { [sem]: subjects },
      });
      return send(res, 200, { success: true, source: 'manual', data: saved });
    }

    if (url.pathname === '/api/rank' && req.method === 'GET') {
      const usn = (url.searchParams.get('usn') || '').toUpperCase();
      const type = url.searchParams.get('type') === 'university' ? 'university' : 'class';
      const sem = url.searchParams.get('sem') || 'all';
      const mine = getRecord(usn);
      if (!mine) return send(res, 200, { success: false, error: 'Look up this USN before ranking it.' });
      const rows = cohortRecords(usn, type).map((rec) => {
        const score = sem === 'all'
          ? rec.stats.cgpa
          : (rec.stats.semSgpa[sem] || 0);
        return {
          usn: rec.student.usn,
          name: rec.student.name,
          cgpa: Number(rec.stats.cgpa.toFixed(2)),
          sgpa: Number((rec.stats.semSgpa[sem] || 0).toFixed(2)),
          score: Number(score.toFixed(2)),
          passPercent: rec.stats.passPercent,
          sample: !!rec.student.sample,
        };
      }).filter((row) => row.score > 0 || row.usn === usn);
      rows.sort((a, b) => b.score - a.score || a.usn.localeCompare(b.usn));
      let last = null;
      let lastRank = 0;
      rows.forEach((row, i) => {
        if (row.score !== last) {
          lastRank = i + 1;
          last = row.score;
        }
        row.rank = lastRank;
      });
      const me = rows.find((row) => row.usn === usn) || null;
      return send(res, 200, {
        success: true,
        type,
        sem,
        total: rows.length,
        me,
        rows,
        note: type === 'class'
          ? 'Class rank compares students from the same college, batch, and branch whose results are saved here.'
          : 'University rank compares the same batch and branch across colleges saved on this desk.',
      });
    }

    if (url.pathname === '/js/grades.js') {
      return send(res, 200, fs.readFileSync(path.join(ROOT, 'lib', 'grades.js')), 'text/javascript; charset=utf-8');
    }

    let filePath = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
    const abs = path.join(PUBLIC, filePath);
    if (!abs.startsWith(PUBLIC)) return send(res, 403, { error: 'Forbidden' });
    if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
      return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    }
    return send(res, 200, fs.readFileSync(abs), MIME[path.extname(abs)] || 'application/octet-stream');
  } catch (err) {
    return send(res, 500, { success: false, error: err.message || 'Server error' });
  }
});

server.listen(PORT, () => {
  console.log(`VTUwise result desk at http://127.0.0.1:${PORT}`);
});
