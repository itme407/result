function decode(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function allCells(html) {
  const cells = [];
  const divRe = /class="[^"]*divTableCell[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  let m;
  while ((m = divRe.exec(html))) cells.push(decode(m[1]));
  if (cells.length >= 4) return cells;
  const tdRe = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
  while ((m = tdRe.exec(html))) cells.push(decode(m[1]));
  return cells;
}

function subjectsIn(html) {
  const cells = allCells(html);
  const subjects = [];
  for (let i = 0; i < cells.length; i++) {
    if (!looksLikeCode(cells[i])) continue;
    const name = cells[i + 1];
    if (!name || looksLikeCode(name)) continue;
    const rest = [];
    let j = i + 2;
    while (j < cells.length && rest.length < 5 && !looksLikeCode(cells[j])) {
      rest.push(cells[j]);
      j += 1;
    }
    const subject = subjectFromCells([cells[i], name, ...rest]);
    if (subject) {
      subjects.push(subject);
      i = j - 1;
    }
  }
  return subjects;
}

const CODE_RE = /^(?=.*\d)[A-Z0-9]{5,12}$/;

function looksLikeCode(value) {
  const v = String(value || '').toUpperCase().replace(/\s/g, '');
  if (!CODE_RE.test(v)) return false;
  if (/^(SUBJECT|INTERNAL|EXTERNAL|TOTAL|RESULT|GRADE|SEMESTER)$/.test(v)) return false;
  return true;
}

function normResult(value) {
  const v = String(value || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (v === 'P' || v === 'PASS') return 'P';
  if (v === 'F' || v === 'FAIL') return 'F';
  if (v === 'A' || v === 'AB' || v === 'ABS' || v === 'ABSENT') return 'AB';
  if (v === 'W' || v === 'WH' || v === 'WITHHELD') return 'WH';
  if (v === 'RV' || v === 'REVAL' || v === 'REVALUATION') return 'RV';
  if (v === 'NE' || v === 'NA' || v === 'X') return '--';
  return '';
}

function numOrNull(value) {
  const v = String(value ?? '').trim();
  if (!v || v === '-' || v === '—' || v === 'NA' || v === 'N/A') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function subjectFromCells(cells) {
  let start = looksLikeCode(cells[0]) ? 0 : looksLikeCode(cells[1]) ? 1 : -1;
  if (start < 0) return null;
  const subject_code = cells[start].toUpperCase().replace(/\s+/g, '');
  const subject_name = cells[start + 1] || '';
  if (!subject_name || looksLikeCode(subject_name)) return null;
  const rest = cells.slice(start + 2);
  if (rest.length < 2) return null;
  const resultIndex = (() => {
    for (let i = rest.length - 1; i >= 0; i--) {
      if (normResult(rest[i])) return i;
    }
    return -1;
  })();
  const result = resultIndex >= 0 ? normResult(rest[resultIndex]) : '--';
  const numeric = rest.map(numOrNull).filter((n) => n !== null);
  const internal = numeric.length ? numeric[0] : null;
  const external = numeric.length > 1 ? numeric[1] : null;
  let total = numeric.length > 2 ? numeric[2] : null;
  if (total === null && internal !== null && external !== null) total = internal + external;
  const grade = rest.find((c, idx) => idx !== resultIndex && /^(O|A\+|A|B\+|B|C|P|F)$/.test(String(c).toUpperCase())) || '';
  return {
    subject_code,
    subject_name: subject_name.replace(/\s+/g, ' ').trim(),
    internal,
    external,
    total,
    grade: grade ? String(grade).toUpperCase() : '',
    result,
  };
}

function findName(html) {
  const text = decode(html);
  const m = text.match(/Student Name\s*:?\s*([A-Za-z][A-Za-z .']{1,60}?)(?=\s+(?:Semester|University|USN|Seat|Subject|Result|College|Branch|Exam|Date|Note|Declared)\b|$)/i);
  if (!m) return '';
  return m[1].replace(/\s+/g, ' ').trim();
}

function findAlertMessage(html) {
  const m = String(html || '').match(/alert\s*\(\s*(['"])([\s\S]*?)\1\s*\)/i);
  if (!m) return '';
  return decode(m[2]);
}

function parseResultHtml(html, fallbackUsn) {
  const raw = String(html || '');
  const lower = raw.toLowerCase();
  const alertMsg = findAlertMessage(raw);
  const alertLower = alertMsg.toLowerCase();

  // Parse the mark table first so harmless boilerplate text ("not available", etc.)
  // inside a valid result page can never falsely fail a real lookup.
  const name = findName(raw);
  const semesters = {};
  const normalized = raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/(Semester\s*(?:<[^>]+>\s*)*[:\-]?(?:\s*<[^>]+>)*\s*)(\d+)/gi, 'Semester : $2');
  const parts = normalized.split(/(?=Semester\s*:\s*\d+)/i);
  const blocks = parts.length > 1 ? parts : [normalized];

  blocks.forEach((block, index) => {
    const semMatch = block.match(/Semester\s*:\s*(\d+)/i);
    const sem = semMatch ? Number(semMatch[1]) : null;
    const subjects = subjectsIn(block);
    const key = sem || (subjects.length && !Object.keys(semesters).length ? 1 : null);
    if (subjects.length && key) semesters[key] = (semesters[key] || []).concat(subjects);
    if (!sem && index === 0 && subjects.length && blocks.length === 1) semesters[1] = subjects;
  });

  const keys = Object.keys(semesters);
  if (keys.length) {
    return {
      ok: true,
      student: {
        name: name || 'Student',
        usn: String(fallbackUsn || '').toUpperCase(),
      },
      semesters,
    };
  }

  if (lower.includes('invalid captcha') || lower.includes('invalid captch') || alertLower.includes('captcha')) {
    return { ok: false, error: 'That captcha did not match. A new one is ready.', retry: true };
  }
  if (lower.includes('not available') || lower.includes('invalid usn') || lower.includes('usn is not') || alertLower.includes('invalid usn') || alertLower.includes('not available')) {
    return { ok: false, error: 'VTU has no result for this USN on the selected exam sitting. Try another exam sitting.', retry: false };
  }
  if (lower.includes('after 4 hour') || lower.includes('after 4hour')) {
    return { ok: false, error: 'VTU is rate-limiting this network right now. Wait a moment and try again.', retry: true };
  }
  if (lower.includes('session expired') || lower.includes('unauthorized') || alertLower.includes('session')) {
    return { ok: false, error: 'Session expired on VTU portal. A fresh captcha is loading.', retry: true };
  }

  const errText = alertMsg
    ? `VTU says: "${alertMsg}"`
    : 'The page came back without a mark table. Check the exam sitting and captcha.';
  return { ok: false, error: errText, retry: true };
}

module.exports = { parseResultHtml, subjectFromCells, decode };
