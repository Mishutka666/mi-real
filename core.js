// MI Real — ядро: формат iReal Pro (чтение / запись), транспонирование, длительности ритма.
// Работает и в браузере (window.MIReal), и в node (require) — для тестов.
(function (root) {
  'use strict';
  var PREFIX = '1r34LbKcu7';

  // --- шифр iReal: перестановка внутри блоков по 50 знаков (сама себе обратная) ---
  function swap50(s) {
    var n = s.split(''), i;
    for (i = 0; i < 5; i++) { n[49 - i] = s[i]; n[i] = s[49 - i]; }
    for (i = 10; i < 24; i++) { n[49 - i] = s[i]; n[i] = s[49 - i]; }
    return n.join('');
  }
  function scramble(s) {
    var r = '';
    while (s.length > 50) {
      var p = s.slice(0, 50); s = s.slice(50);
      r += s.length < 2 ? p : swap50(p);
    }
    return r + s;
  }
  function decodeMusic(raw) {
    if (raw.indexOf(PREFIX) === 0) raw = raw.slice(PREFIX.length);
    return scramble(raw).replace(/XyQ/g, '   ').replace(/LZ/g, ' |').replace(/Kcl/g, '| x');
  }
  function encodeMusic(s) {
    s = s.replace(/\| x/g, 'Kcl').replace(/ \|/g, 'LZ').replace(/ {3}/g, 'XyQ');
    return PREFIX + scramble(s);
  }

  // --- библиотека: текст .html или сама ссылка irealb:// -> список тем ---
  function splitLibrary(text) {
    var m = /irealb:\/\/([^"<\s]+)/.exec(text);
    if (!m) return null;
    var u;
    try { u = decodeURIComponent(m[1]); } catch (e) { u = unescape(m[1]); }
    var parts = u.split('==='), songs = [], name = '';
    parts.forEach(function (p) {
      var f = p.split('=');
      var mi = -1;
      for (var k = 0; k < f.length; k++) if (f[k].indexOf(PREFIX) === 0) { mi = k; break; }
      if (mi < 0) { if (p && f.length < 4) name = p; return; }
      songs.push({
        title: f[0] || '', composer: f[1] || '', style: f[mi - 3] || '', key: f[mi - 2] || 'C',
        music: f[mi], bpm: f[mi + 2] || '0', repeats: f[mi + 3] || '0'
      });
    });
    return { name: name, songs: songs };
  }
  function buildUrl(songs, name) {
    var e = encodeURIComponent;
    var s = songs.map(function (g) {
      return [e(g.title), e(g.composer), '', e(g.style), e(g.key), '', e(g.music), '', g.bpm || '0', g.repeats || '0'].join('=');
    }).join('===');
    if (name) s += '===' + e(name);
    return 'irealb://' + s;
  }

  // --- разбор сетки в такты ---
  var CHORD = /^(?:[A-GW][b#]?(?:sus|alt|add|[+\-^\dhob#]|\*[^*]*\*)*(?:\/[A-G][b#]?)?|\/[A-G][b#]?)/;
  var ATTRS = ['section', 'ts', 'ending', 'text', 'coda', 'segno', 'fermata', 'end'];
  function hasAttr(m) { return ATTRS.some(function (a) { return m[a]; }); }
  function hasContent(m) { return m.cells.some(function (c) { return c; }); }

  function parseMusic(s, unknown) {
    var ms = [], cur = null, pend = {}, i = 0, n = s.length;
    function start(open) {
      cur = { open: open || '', close: '|', cells: [] };
      for (var k in pend) cur[k] = pend[k];
      pend = {};
    }
    function tgt() { return cur || pend; }
    function finish(close) {
      if (!cur) return;
      if (!cur.cells.length && !hasAttr(cur)) {
        if (ms.length && close !== '|' && close !== '') ms[ms.length - 1].close = close;
        if (cur.vs) pend.vs = cur.vs;
        cur = null; return;
      }
      if (!cur.cells.length) cur.cells.push('');
      // знак повтора такта всегда стоит первым в такте
      while (cur.cells.length > 1 && !cur.cells[0] && /^[xr]$/.test(cur.cells[1]) && !(cur.alts && cur.alts[0])) cur.cells.shift();
      cur.close = close;
      ms.push(cur); cur = null;
    }
    while (i < n) {
      var ch = s[i], j, t;
      if (ch === '*') { tgt().section = s[i + 1] || 'A'; i += 2; }
      else if (ch === 'T' && /^\d\d/.test(s.substr(i + 1, 2))) { tgt().ts = s.substr(i + 1, 2); i += 3; }
      else if (ch === 'N' && /\d/.test(s[i + 1] || '')) { tgt().ending = s[i + 1]; i += 2; }
      else if (ch === '<') {
        j = s.indexOf('>', i); if (j < 0) j = n;
        t = s.slice(i + 1, j).replace(/^\*\d\d/, '').trim();
        if (t) { var g = tgt(); g.text = g.text ? g.text + ' ' + t : t; }
        i = j + 1;
      }
      else if (ch === '(') {
        j = s.indexOf(')', i); if (j < 0) j = n;
        if (!cur) start('');
        if (!cur.alts) cur.alts = {};
        cur.alts[Math.max(0, cur.cells.length - 1)] = s.slice(i + 1, j);
        if (!cur.cells.length) cur.cells.push('');
        i = j + 1;
      }
      else if (ch === '[' || ch === '{') {
        if (cur && !cur.cells.length && !cur.open) cur.open = ch;
        else { finish(''); start(ch); }
        i++;
      }
      else if (ch === '|') { finish('|'); start(''); i++; }
      else if (ch === ']' || ch === '}' || ch === 'Z') {
        if (cur) finish(ch); else if (ms.length) ms[ms.length - 1].close = ch;
        i++;
      }
      else if (ch === 'Y') { var y = (cur && !cur.cells.length) ? cur : pend; y.vs = (y.vs || 0) + 1; i++; }
      else if (ch === 'Q') { tgt().coda = (cur && hasContent(cur)) ? 'end' : 'start'; i++; }
      else if (ch === 'S') { tgt().segno = true; i++; }
      else if (ch === 'f') { tgt().fermata = true; i++; }
      else if (ch === 'U') { tgt().end = true; i++; }
      else if (ch === 's' || ch === 'l' || ch === ',' || ch === '\n' || ch === '\r' || ch === '\t') { i++; }
      else if (ch === ' ') { if (cur) cur.cells.push(''); i++; }
      else if (ch === 'x' || ch === 'r' || ch === 'n' || ch === 'p') { if (!cur) start(''); cur.cells.push(ch); i++; }
      else {
        var mm = CHORD.exec(s.slice(i, i + 24));
        if (mm) { if (!cur) start(''); cur.cells.push(mm[0]); i += mm[0].length; }
        else { if (unknown) unknown.push(ch); i++; }
      }
    }
    if (cur) finish('|');
    return ms;
  }

  function serializeMusic(ms) {
    var out = '';
    ms.forEach(function (m) {
      if (m.vs) out += new Array(m.vs + 1).join('Y');
      out += m.open || '';
      if (m.section) out += '*' + m.section;
      if (m.ts) out += 'T' + m.ts;
      if (m.ending) out += 'N' + m.ending;
      if (m.segno) out += 'S';
      if (m.coda === 'start') out += 'Q';
      if (m.text) out += '<' + m.text + '>';
      if (m.fermata) out += 'f';
      var cells = m.cells.length ? m.cells : [''];
      for (var k = 0; k < cells.length; k++) {
        var c = cells[k];
        if (c && k > 0 && cells[k - 1]) out += ',';
        out += c || ' ';
        if (m.alts && m.alts[k]) out += '(' + m.alts[k] + ')';
      }
      if (m.coda === 'end') out += 'Q';
      if (m.end) out += 'U';
      out += m.close || '';
    });
    return out;
  }

  // --- транспонирование ---
  var NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var FL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var SH = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var MAJ = FL;
  var MIN = ['C-', 'C#-', 'D-', 'Eb-', 'E-', 'F-', 'F#-', 'G-', 'G#-', 'A-', 'Bb-', 'B-'];
  var SHARPKEYS = { G: 1, D: 1, A: 1, E: 1, B: 1, 'E-': 1, 'B-': 1, 'F#-': 1, 'C#-': 1, 'G#-': 1 };
  function pitch(nt) { return (NOTE[nt[0]] + (nt[1] === 'b' ? -1 : nt[1] === '#' ? 1 : 0) + 12) % 12; }
  function trNote(nt, semi, sharp) { return (sharp ? SH : FL)[((pitch(nt) + semi) % 12 + 12) % 12]; }
  function trChord(c, semi, sharp) {
    if (!c || /^[xrnp]$/.test(c)) return c;
    return c.replace(/^[A-G][b#]?/, function (r) { return trNote(r, semi, sharp); })
            .replace(/\/([A-G][b#]?)$/, function (a, b) { return '/' + trNote(b, semi, sharp); });
  }
  function keyPitch(key) { return pitch(key.replace('-', '')); }
  function keyList(key) { return /-$/.test(key) ? MIN : MAJ; }
  function transposeSong(song, newKey) {
    var semi = keyPitch(newKey) - keyPitch(song.key), sharp = !!SHARPKEYS[newKey];
    song.measures.forEach(function (m) {
      m.cells = m.cells.map(function (c) { return trChord(c, semi, sharp); });
      if (m.alts) for (var k in m.alts) m.alts[k] = m.alts[k].split(/([ ,])/).map(function (c) { return trChord(c, semi, sharp); }).join('');
    });
    song.key = newKey;
  }

  // --- ритм: длительности в «тиках», целая = 48 ---
  // событие: {v: 1|2|4|8|16, d: точка, t: триоль, r: пауза, l: лига к следующей, a: акцент}
  function evTicks(e) { return 48 / e.v * (e.d ? 1.5 : 1) * (e.t ? 2 / 3 : 1); }
  function tsInfo(ts) {
    ts = ts || '44';
    var num = ts === '12' ? 12 : +ts[0], den = ts === '12' ? 8 : +ts[1];
    return { num: num, den: den, cap: num * 48 / den, beat: (den === 8 && num % 3 === 0) ? 18 : (den === 2 ? 24 : 12), label: num + '/' + den };
  }
  function tsAt(ms, idx) {
    for (var k = idx; k >= 0; k--) if (ms[k].ts) return ms[k].ts;
    return '44';
  }
  function rhTicks(rh) { return (rh || []).reduce(function (a, e) { return a + evTicks(e); }, 0); }

  // --- аккорд для показа: {root, acc, qual, bass} ---
  function chordParts(c) {
    var m = /^([A-GW])([b#]?)(.*?)(?:\/([A-G])([b#]?))?$/.exec(c);
    if (!m) return null;
    function pretty(q) { return q.replace(/\^/g, '△').replace(/-/g, '–').replace(/h/g, 'ø').replace(/o/g, '°').replace(/b/g, '♭').replace(/#/g, '♯'); }
    function acc(a) { return a === 'b' ? '♭' : a === '#' ? '♯' : ''; }
    // «sus», «add», «alt» не должны превращаться в значки
    var q = m[3].replace(/\*/g, '').split(/(sus|add|alt)/).map(function (p, i) { return i % 2 ? p : pretty(p); }).join('');
    return { root: m[1] === 'W' ? '' : m[1], acc: acc(m[2]), qual: q, bass: m[4] ? m[4] + acc(m[5]) : '' };
  }
  // ввод с клавиатуры: Cm7 -> C-7, Cmaj7 -> C^7, Cdim -> Co, Cm7b5 -> Ch7, % -> x, NC -> n
  function normChord(t) {
    if (t === '.' || t === '_') return '';
    if (t === '%') return 'x';
    if (/^n\.?c\.?$/i.test(t)) return 'n';
    if (/^[xrnp]$/.test(t)) return t;
    t = t.replace(/♭/g, 'b').replace(/♯/g, '#').replace(/△|Δ/g, '^').replace(/ø/g, 'h').replace(/°/g, 'o').replace(/–/g, '-');
    t = t.charAt(0).toUpperCase() + t.slice(1);
    var m = /^([A-G][b#]?)(.*)$/.exec(t);
    if (!m) return t;
    var q = m[2];
    q = q.replace(/^(maj|Maj|MAJ|ma|M)(?=\d|$)/, '^').replace(/^(min|mi|m)(?!aj)/, '-').replace(/^dim/, 'o').replace(/^aug/, '+');
    q = q.replace(/^-7b5/, 'h7');
    q = q.replace(/\/([a-g])/, function (a, b) { return '/' + b.toUpperCase(); });
    return m[1] + q;
  }

  var api = {
    PREFIX: PREFIX, scramble: scramble, decodeMusic: decodeMusic, encodeMusic: encodeMusic,
    splitLibrary: splitLibrary, buildUrl: buildUrl, parseMusic: parseMusic, serializeMusic: serializeMusic,
    trChord: trChord, transposeSong: transposeSong, keyList: keyList, MAJ: MAJ, MIN: MIN,
    evTicks: evTicks, tsInfo: tsInfo, tsAt: tsAt, rhTicks: rhTicks, chordParts: chordParts, normChord: normChord
  };
  root.MIReal = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
