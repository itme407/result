(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VTU = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const GRADE_POINTS = { O: 10, 'A+': 9, A: 8, 'B+': 7, B: 6, C: 5, P: 4, F: 0 };

  const BRANCHES = {
    CS: 'Computer Science & Engineering',
    IS: 'Information Science & Engineering',
    EC: 'Electronics & Communication',
    EE: 'Electrical & Electronics',
    ME: 'Mechanical Engineering',
    CV: 'Civil Engineering',
    AD: 'Artificial Intelligence & Data Science',
    AI: 'Artificial Intelligence & Machine Learning',
    BT: 'Biotechnology',
    CH: 'Chemical Engineering',
    AE: 'Aeronautical Engineering',
    EI: 'Electronics & Instrumentation',
    ET: 'Electronics & Telecommunication',
    IM: 'Industrial Engineering & Management',
    IP: 'Industrial & Production',
    MD: 'Medical Electronics',
    RI: 'Robotics & AI',
    CD: 'Computer Science & Design',
    CY: 'Computer Science & Cyber Security',
    CG: 'Computer Science & Business Systems',
  };

  const CREDIT_CODE_MAP = {
    2022: {
      CS: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 1, 107: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 3, 206: 1, 207: 1, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 1, 306: 3, 307: 1, 358: 1, 401: 3, 402: 4, 403: 4, 404: 1, 405: 3, 407: 2, 408: 1, 456: 1, 501: 3, 502: 4, 503: 4, 504: 1, 508: 2, 515: 3, 557: 3, 586: 2, 601: 4, 602: 4, 606: 1, 613: 3, 654: 3, 657: 1, 685: 2, 701: 4, 702: 4, 703: 4, 714: 3, 755: 3, 786: 6, 801: 3, 802: 3, 803: 10 },
      IS: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 1, 107: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 3, 206: 1, 207: 1, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 1, 306: 3, 307: 1, 358: 1, 401: 3, 402: 4, 403: 4, 404: 1, 405: 3, 407: 2, 408: 1, 456: 1, 501: 3, 502: 4, 503: 4, 504: 1, 508: 2, 515: 3, 557: 3, 586: 2, 601: 4, 602: 4, 606: 1, 613: 3, 654: 3, 657: 1, 685: 2, 701: 4, 702: 4, 703: 4, 714: 3, 755: 3, 786: 6, 801: 3, 802: 3, 803: 10 },
      AD: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 1, 107: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 3, 206: 1, 207: 1, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 1, 306: 3, 307: 1, 358: 1, 401: 3, 402: 4, 403: 4, 404: 1, 405: 3, 407: 2, 408: 1, 456: 1, 501: 3, 502: 4, 503: 4, 504: 1, 508: 2, 515: 3, 557: 3, 586: 2, 601: 4, 602: 4, 606: 1, 613: 3, 654: 3, 657: 1, 685: 2, 701: 4, 702: 4, 703: 4, 714: 3, 755: 3, 786: 6, 811: 3, 812: 3, 883: 10 },
      AI: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 1, 107: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 3, 206: 1, 207: 1, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 1, 306: 3, 307: 1, 358: 1, 401: 3, 402: 4, 403: 4, 404: 1, 405: 3, 407: 2, 408: 1, 456: 1, 501: 3, 502: 4, 503: 4, 504: 1, 508: 2, 515: 3, 557: 3, 586: 2, 601: 4, 602: 4, 606: 1, 613: 3, 654: 3, 657: 1, 685: 2, 701: 4, 702: 4, 703: 4, 714: 3, 755: 3, 786: 6, 801: 3, 802: 3, 803: 10 },
      CV: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 1, 107: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 3, 206: 1, 207: 1, 258: 1, 301: 3, 302: 4, 303: 4, 304: 3, 305: 1, 306: 3, 307: 1, 358: 1, 401: 3, 402: 4, 403: 4, 404: 1, 405: 3, 407: 3, 408: 1, 456: 1, 501: 3, 502: 4, 503: 4, 504: 1, 508: 2, 515: 3, 557: 3, 586: 2, 601: 4, 602: 4, 606: 1, 613: 3, 654: 3, 657: 1, 685: 2, 701: 4, 702: 4, 703: 4, 714: 3, 755: 3, 786: 6, 801: 3, 802: 3, 803: 10 },
      EC: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 1, 107: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 3, 206: 1, 207: 1, 258: 1, 301: 3, 302: 4, 303: 4, 304: 3, 305: 1, 306: 3, 307: 1, 358: 1, 401: 3, 402: 4, 403: 4, 404: 1, 405: 3, 407: 3, 408: 1, 456: 1, 501: 3, 502: 4, 503: 4, 504: 1, 508: 2, 515: 3, 557: 3, 586: 2, 601: 4, 602: 4, 606: 1, 613: 3, 654: 3, 657: 1, 685: 2, 701: 4, 702: 4, 703: 4, 714: 3, 755: 3, 786: 6, 801: 3, 802: 3, 803: 10 },
      EE: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 1, 107: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 3, 206: 1, 207: 1, 258: 1, 301: 3, 302: 4, 303: 4, 304: 3, 305: 1, 306: 3, 307: 1, 358: 1, 401: 3, 402: 4, 403: 4, 404: 1, 405: 3, 407: 3, 408: 1, 456: 1, 501: 3, 502: 4, 503: 4, 504: 1, 508: 2, 515: 3, 557: 3, 586: 2, 601: 4, 602: 4, 606: 1, 613: 3, 654: 3, 657: 1, 685: 2, 701: 4, 702: 4, 703: 4, 714: 3, 755: 3, 786: 6, 801: 3, 802: 3, 803: 10 },
      ME: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 1, 107: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 3, 206: 1, 207: 1, 258: 1, 301: 3, 302: 4, 303: 4, 304: 3, 305: 1, 306: 3, 307: 1, 358: 1, 401: 3, 402: 4, 403: 4, 404: 1, 405: 3, 407: 3, 408: 1, 456: 1, 501: 3, 502: 4, 503: 4, 504: 1, 508: 2, 515: 3, 557: 3, 586: 2, 601: 4, 602: 4, 606: 1, 613: 3, 654: 3, 657: 1, 685: 2, 701: 4, 702: 4, 703: 4, 714: 3, 755: 3, 786: 6, 801: 3, 802: 3, 803: 10 },
    },
    2025: {
      CS: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 0, 107: 1, 109: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 4, 206: 1, 207: 0, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 3, 306: 1, 307: 1, 308: 1, 401: 4, 402: 4, 403: 4, 404: 4, 405: 1, 406: 1, 407: 2, 408: 1, 501: 3, 502: 4, 503: 4, 504: 3, 505: 3, 506: 2, 507: 1, 508: 2, 601: 4, 602: 3, 603: 3, 604: 3, 605: 3, 606: 1, 607: 1, 608: 3, 701: 4, 702: 3, 703: 3, 704: 3, 705: 7, 706: 0, 801: 3, 802: 3, 803: 9 },
      IS: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 0, 107: 1, 109: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 4, 206: 1, 207: 0, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 3, 306: 1, 307: 1, 308: 1, 401: 4, 402: 4, 403: 4, 404: 4, 405: 1, 406: 1, 407: 2, 408: 1, 501: 3, 502: 4, 503: 4, 504: 3, 505: 3, 506: 2, 507: 1, 508: 2, 601: 4, 602: 3, 603: 3, 604: 3, 605: 3, 606: 1, 607: 1, 608: 3, 701: 4, 702: 3, 703: 3, 704: 3, 705: 7, 706: 0, 801: 3, 802: 3, 803: 9 },
      AD: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 0, 107: 1, 109: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 4, 206: 1, 207: 0, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 3, 306: 1, 307: 1, 308: 1, 401: 4, 402: 4, 403: 4, 404: 4, 405: 1, 406: 1, 407: 2, 408: 1, 501: 3, 502: 4, 503: 4, 504: 3, 505: 3, 506: 2, 507: 1, 508: 2, 601: 4, 602: 3, 603: 3, 604: 3, 605: 3, 606: 1, 607: 1, 608: 3, 701: 4, 702: 3, 703: 3, 704: 3, 705: 7, 706: 0, 801: 3, 802: 3, 803: 9 },
      AI: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 0, 107: 1, 109: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 4, 206: 1, 207: 0, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 3, 306: 1, 307: 1, 308: 1, 401: 4, 402: 4, 403: 4, 404: 4, 405: 1, 406: 1, 407: 2, 408: 1, 501: 3, 502: 4, 503: 4, 504: 3, 505: 3, 506: 2, 507: 1, 508: 2, 601: 4, 602: 3, 603: 3, 604: 3, 605: 3, 606: 1, 607: 1, 608: 3, 701: 4, 702: 3, 703: 3, 704: 3, 705: 7, 706: 0, 801: 3, 802: 3, 803: 9 },
      CV: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 0, 107: 1, 109: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 4, 206: 1, 207: 0, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 3, 306: 1, 307: 1, 308: 1, 401: 3, 402: 4, 403: 4, 404: 3, 405: 1, 406: 1, 407: 2, 408: 1, 409: 3, 501: 3, 502: 4, 503: 3, 504: 3, 505: 3, 506: 2, 507: 1, 508: 2, 601: 4, 602: 3, 603: 3, 604: 3, 605: 3, 606: 1, 607: 1, 608: 3, 701: 4, 702: 3, 703: 3, 704: 3, 705: 7, 706: 0, 801: 3, 802: 3, 803: 9 },
      EC: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 0, 107: 1, 109: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 4, 206: 1, 207: 0, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 3, 306: 1, 307: 1, 308: 1, 401: 3, 402: 4, 403: 4, 404: 3, 405: 1, 406: 1, 407: 2, 408: 1, 409: 3, 501: 3, 502: 4, 503: 3, 504: 3, 505: 3, 506: 2, 507: 1, 508: 2, 601: 4, 602: 3, 603: 3, 604: 3, 605: 3, 606: 1, 607: 1, 608: 3, 701: 4, 702: 3, 703: 3, 704: 3, 705: 7, 706: 0, 801: 3, 802: 3, 803: 9 },
      EE: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 0, 107: 1, 109: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 4, 206: 1, 207: 0, 258: 1, 301: 4, 302: 4, 303: 4, 304: 3, 305: 3, 306: 1, 307: 1, 308: 1, 401: 3, 402: 4, 403: 4, 404: 3, 405: 1, 406: 1, 407: 2, 408: 1, 409: 3, 501: 3, 502: 4, 503: 3, 504: 3, 505: 3, 506: 2, 507: 1, 508: 2, 601: 4, 602: 3, 603: 3, 604: 3, 605: 3, 606: 1, 607: 1, 608: 3, 701: 4, 702: 3, 703: 3, 704: 3, 705: 7, 706: 0, 801: 3, 802: 3, 803: 9 },
      ME: { 101: 4, 102: 4, 103: 3, 104: 3, 105: 3, 106: 0, 107: 1, 109: 1, 158: 1, 201: 4, 202: 4, 203: 3, 204: 3, 205: 4, 206: 1, 207: 0, 258: 1, 301: 4, 302: 4, 303: 3, 304: 3, 305: 3, 306: 2, 307: 1, 308: 1, 701: 4, 702: 3, 703: 3, 704: 3, 705: 7, 706: 0, 801: 3, 802: 3, 803: 9 },
    },
  };

  const CREDITS_TABLE = {
    2022: {
      CS: [
        [4, 4, 3, 3, 3, 1, 1, 1],
        [4, 4, 3, 3, 3, 1, 1, 1],
        [4, 4, 4, 3, 1, 3, 1, 1, 0],
        [3, 4, 4, 1, 3, 1, 2, 1, 0],
        [3, 4, 4, 1, 3, 2, 3, 2, 0],
        [4, 4, 3, 3, 2, 1, 1, 0, 0],
        [4, 4, 4, 3, 3, 6],
        [3, 3, 10],
      ],
      AD: [
        [4, 4, 3, 3, 3, 1, 1, 1],
        [4, 4, 3, 3, 3, 1, 1, 1],
        [4, 4, 4, 3, 1, 3, 1, 1, 0],
        [3, 4, 4, 1, 3, 1, 2, 1, 0],
        [3, 4, 4, 1, 3, 2, 3, 2, 0],
        [4, 4, 3, 3, 2, 1, 1, 0, 0],
        [4, 4, 4, 3, 3, 6],
        [3, 3, 10],
      ],
      IS: [
        [4, 4, 3, 3, 3, 1, 1, 1],
        [4, 4, 3, 3, 3, 1, 1, 1],
        [4, 4, 4, 3, 1, 3, 1, 1, 0],
        [3, 4, 4, 1, 3, 1, 2, 1, 0],
        [3, 4, 4, 1, 3, 2, 3, 2, 0],
        [4, 4, 3, 3, 2, 1, 1, 0, 0],
        [4, 4, 4, 3, 3, 6],
        [3, 3, 10],
      ],
      EC: [
        [4, 4, 3, 3, 3, 1, 1, 1],
        [4, 4, 3, 3, 3, 1, 1, 1],
        [3, 4, 4, 3, 1, 1, 0, 1, 3],
        [3, 4, 4, 1, 3, 1, 0, 3, 1],
        [3, 4, 4, 1, 2, 3, 2, 0, 3],
        [4, 4, 2, 1, 0, 0, 1, 3, 3],
        [4, 4, 4, 6, 3, 3],
        [3, 3, 10],
      ],
      CV: [
        [4, 4, 3, 3, 3, 1, 1, 1],
        [4, 4, 3, 3, 3, 1, 1, 1],
        [3, 4, 4, 3, 1, 1, 0, 1, 3],
        [3, 4, 4, 1, 3, 1, 0, 3, 1],
        [3, 4, 4, 1, 2, 3, 2, 0, 3],
        [4, 4, 2, 1, 0, 0, 1, 3, 3],
        [4, 4, 4, 6, 3, 3],
        [3, 3, 10],
      ],
    },
    2025: {
      CS: [
        [4, 4, 3, 3, 0, 1, 1, 1, 3],
        [4, 4, 3, 3, 3, 0, 1, 1],
      ],
      EC: [
        [4, 4, 3, 3, 3, 0, 1, 1, 1],
        [4, 4, 3, 3, 3, 0, 1, 1],
      ],
      CV: [
        [4, 4, 3, 3, 3, 0, 1, 1, 1],
        [4, 4, 3, 3, 3, 0, 1, 1],
      ],
      AD: [
        [4, 4, 3, 3, 3, 0, 1, 1, 1],
        [4, 4, 3, 3, 3, 0, 1, 1],
      ],
      IS: [
        [4, 4, 3, 3, 3, 0, 1, 1, 1],
        [4, 4, 3, 3, 3, 0, 1, 1],
      ],
    },
  };

  const MC_ZERO_RE = /B(NSK|PEK|YOK|MUS|IKS)/i;

  function branchFromUSN(usn) {
    if (!usn || usn.length < 7) return null;
    return usn.substring(5, 7).toUpperCase();
  }

  function schemeFromUSN(usn) {
    if (!usn || usn.length < 5) return null;
    const yr = parseInt(usn.substring(3, 5), 10);
    if (yr >= 22 && yr <= 24) return '2022';
    if (yr >= 25 && yr <= 29) return '2025';
    return null;
  }

  function metaFromUSN(usn) {
    const code = branchFromUSN(usn) || '';
    const year = usn && usn.length >= 5 ? usn.substring(3, 5) : '';
    return {
      branchCode: code,
      branch: BRANCHES[code] || (code ? code + ' Engineering' : 'Unknown branch'),
      batch: year ? '20' + year : '',
      college: usn && usn.length >= 3 ? usn.substring(1, 3).toUpperCase() : '',
      cohort: usn && usn.length >= 7 ? usn.substring(0, 7).toUpperCase() : '',
      univ: usn && usn.length >= 7 ? usn.substring(3, 7).toUpperCase() : '',
    };
  }

  function codeCore(code) {
    const m = String(code || '').toUpperCase().match(/(\d{3})/);
    return m ? m[1] : null;
  }

  function creditFor(usn, subject, sem, idx) {
    const code = subject && subject.subject_code;
    if (code && MC_ZERO_RE.test(code)) return 0;
    const scheme = schemeFromUSN(usn);
    const branch = branchFromUSN(usn);
    const core = codeCore(code);
    const map = scheme && CREDIT_CODE_MAP[scheme] && (CREDIT_CODE_MAP[scheme][branch] || CREDIT_CODE_MAP[scheme].CS);
    if (map && core && Object.prototype.hasOwnProperty.call(map, core)) return map[core];
    if (subject && subject.credits !== '' && subject.credits !== null && subject.credits !== undefined && Number.isFinite(Number(subject.credits))) {
      return Number(subject.credits);
    }
    if (scheme && branch && sem && Number.isInteger(idx)) {
      const posArr = CREDITS_TABLE[scheme] && CREDITS_TABLE[scheme][branch] && CREDITS_TABLE[scheme][branch][Number(sem) - 1];
      if (posArr && posArr[idx] !== undefined) return posArr[idx];
    }
    return 4;
  }

  function gradePoint(subject) {
    if (subject.result === 'F' || subject.result === 'WH' || subject.result === 'AB') {
      return subject.result === 'AB' ? null : 0;
    }
    if (subject.grade && GRADE_POINTS[subject.grade] !== undefined) return GRADE_POINTS[subject.grade];
    const t = Number(subject.total);
    if (!Number.isFinite(t)) return 0;
    if (t >= 90) return 10;
    if (t >= 80) return 9;
    if (t >= 70) return 8;
    if (t >= 60) return 7;
    if (t >= 55) return 6;
    if (t >= 50) return 5;
    if (t >= 40) return 4;
    return 0;
  }

  function computeSGPA(subjects, usn, sem) {
    let points = 0;
    let credits = 0;
    (subjects || []).forEach((s, idx) => {
      const cr = creditFor(usn, s, sem, idx);
      if (!cr) return;
      const gp = gradePoint(s);
      if (gp === null) return;
      points += gp * cr;
      credits += cr;
    });
    return credits > 0 ? points / credits : 0;
  }

  function letterGrade(subject) {
    if (!subject) return '--';
    if (subject.result === 'AB') return 'AB';
    if (subject.result === 'WH') return 'WH';
    if (subject.result === 'RV') return 'RV';
    if (subject.result === 'F') return 'F';
    if (subject.grade && GRADE_POINTS[subject.grade] !== undefined) return subject.grade;
    const t = Number(subject.total);
    if (!Number.isFinite(t)) return '--';
    if (t >= 90) return 'O';
    if (t >= 80) return 'A+';
    if (t >= 70) return 'A';
    if (t >= 60) return 'B+';
    if (t >= 55) return 'B';
    if (t >= 50) return 'C';
    if (t >= 40) return 'P';
    return 'F';
  }

  function computeOverall(semesters, usn) {
    const keys = Object.keys(semesters || {}).map(Number).sort((a, b) => a - b);
    let pass = 0;
    let backlogs = 0;
    let counted = 0;
    let points = 0;
    let credits = 0;
    let earnedCredits = 0;
    keys.forEach((k) => {
      (semesters[k] || []).forEach((s, idx) => {
        if (s.result !== 'AB') counted += 1;
        if (s.result === 'P') pass += 1;
        if (s.result === 'F') backlogs += 1;
        const cr = creditFor(usn, s, k, idx);
        if (!cr) return;
        const gp = gradePoint(s);
        if (gp === null) return;
        points += gp * cr;
        credits += cr;
        if (s.result === 'P') earnedCredits += cr;
      });
    });
    const cgpa = credits > 0 ? points / credits : 0;
    return {
      cgpa,
      passPercent: counted > 0 ? Math.round((pass / counted) * 100) : 0,
      semesters: keys.length,
      backlogs,
      totalCredits: credits,
      earnedCredits,
      equivalentPercent: cgpa > 0 ? Math.max(0, Math.min(100, Number(((cgpa - 0.75) * 10).toFixed(2)))) : 0,
    };
  }

  function summarize(record) {
    const stats = computeOverall(record.semesters, record.student.usn);
    const semSgpa = {};
    Object.keys(record.semesters || {}).forEach((k) => {
      semSgpa[k] = computeSGPA(record.semesters[k], record.student.usn, Number(k));
    });
    return { ...stats, semSgpa };
  }

  return {
    GRADE_POINTS,
    BRANCHES,
    metaFromUSN,
    creditFor,
    gradePoint,
    letterGrade,
    computeSGPA,
    computeOverall,
    summarize,
  };
});
