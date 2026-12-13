// MI Real — окно: список тем, лист, редактор такта и ритма.
(function () {
  'use strict';
  var R = window.MIReal;
  var $ = function (s) { return document.querySelector(s); };
  var STORE_KEY = 'mireal.v1';

  // ---------- хранилище ----------
  var store = (function () {
    try { var s = JSON.parse(localStorage.getItem(STORE_KEY)); if (s && s.edits) { s.imports = s.imports || []; return s; } } catch (e) {}
    return { edits: {}, imports: [], last: null, showRh: true };
  })();
  var saveT;
  function saveNow() {
    clearTimeout(saveT);
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); return true; }
    catch (e) { status('Не удалось сохранить: ' + e.message, true); return false; }
  }
  function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 200); }
  window.addEventListener('beforeunload', saveNow);

  var statusT;
  function status(t, err) {
    var el = $('#status'); el.textContent = t; el.className = err ? 'err' : '';
    clearTimeout(statusT); statusT = setTimeout(function () { el.textContent = ''; }, err ? 4000 : 1800);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  // ---------- библиотека ----------
  var LIB = [], byKey = {};
  function addLib(name, url) {
    var l = R.splitLibrary(url); if (!l) return 0;
    l.songs.forEach(function (s) {
      var k = s.title + '|' + s.composer, k0 = k, n = 1;
      while (byKey[k]) k = k0 + '#' + (++n);
      var it = { key: k, title: s.title, composer: s.composer, style: s.style, keySig: s.key, music: s.music, bpm: s.bpm, repeats: s.repeats };
      byKey[k] = it; LIB.push(it);
    });
    return l.songs.length;
  }
  (window.MIREAL_LIBS || []).forEach(function (l) { addLib(l.name, l.url); });
  store.imports.forEach(function (l) { addLib(l.name, l.url); });
  Object.keys(store.edits).forEach(function (k) {
    if (k.indexOf('c:') === 0) { var it = { key: k, custom: true }; byKey[k] = it; LIB.push(it); }
  });
  function info(it) {
    var e = store.edits[it.key];
    return e ? { title: e.title, composer: e.composer, style: e.style, key: e.key } : { title: it.title, composer: it.composer, style: it.style, key: it.keySig };
  }
  function autoPerRow(ms) {
    var a = ms.map(function (m) { return m.cells.length; }).sort(function (x, y) { return x - y; });
    return a.length && a[a.length >> 1] <= 2 ? 8 : 4;
  }
  function fromLib(it) {
    var ms = R.parseMusic(R.decodeMusic(it.music));
    return { title: it.title, composer: it.composer, style: it.style, key: it.keySig, bpm: it.bpm, repeats: it.repeats, perRow: autoPerRow(ms), measures: ms };
  }

  // ---------- состояние ----------
  var cur = null, sel = -1, undo = [], clip = null, tripMode = false, panelTab = 'rh';

  function renderList() {
    var q = $('#q').value.trim().toLowerCase(), mine = $('#onlyMine').checked, h = [], n = 0;
    LIB.forEach(function (it) {
      var ed = !!store.edits[it.key];
      if (mine && !ed) return;
      var f = info(it);
      if (q && (f.title + ' ' + f.composer + ' ' + f.style).toLowerCase().indexOf(q) < 0) return;
      n++;
      h.push('<div class="it' + (ed ? ' ed' : '') + (cur && cur.key === it.key ? ' cur' : '') + '" data-key="' + esc(it.key) + '"><b>' + esc(f.title) +
        '</b><small>' + esc([f.composer, f.style, f.key].filter(Boolean).join(' · ')) + '</small></div>');
    });
    $('#list').innerHTML = h.join('');
    $('#count').textContent = 'Тем: ' + n + ' из ' + LIB.length + ' · с правками: ' + Object.keys(store.edits).length;
  }

  function openSong(key) {
    var it = byKey[key]; if (!it) return;
    saveNow();
    var e = store.edits[key];
    cur = { key: key, song: e ? clone(e) : fromLib(it) };
    if (!cur.song.perRow) cur.song.perRow = 4;
    sel = -1; undo = [];
    store.last = key; save();
    document.body.classList.remove('sideOpen');
    renderList(); renderBar(); renderSheet(); renderPanel();
    $('#scroll').scrollTop = 0;
    var c = $('#list .cur'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest' });
  }

  function commit() {
    store.edits[cur.key] = cur.song; save();
    renderBar(); renderSheet(); renderPanel();
    var el = $('#list .cur');
    if (el && !el.classList.contains('ed')) renderList();
    status('Сохранено');
  }
  function mutate(fn) {
    undo.push(JSON.stringify(cur.song)); if (undo.length > 200) undo.shift();
    fn(cur.song); commit();
  }
  function undoOnce() {
    if (!cur || !undo.length) { status('Отменять нечего'); return; }
    cur.song = JSON.parse(undo.pop());
    if (sel >= cur.song.measures.length) sel = cur.song.measures.length - 1;
    commit(); status('Отменено');
  }

  // ---------- верхняя полоса ----------
  function renderBar() {
    var on = !!cur;
    ['#iTitle', '#iComposer', '#iStyle', '#sKey', '#sPer', '#bUndo', '#bPrint', '#bIreal', '#bIrealFile', '#bRevert'].forEach(function (s) { $(s).disabled = !on && s !== '#bIrealFile'; });
    $('#cRh').checked = store.showRh !== false;
    if (!on) return;
    var s = cur.song;
    $('#iTitle').value = s.title; $('#iComposer').value = s.composer; $('#iStyle').value = s.style;
    var keys = R.keyList(s.key).slice(); if (keys.indexOf(s.key) < 0) keys.unshift(s.key);
    $('#sKey').innerHTML = keys.map(function (k) { return '<option value="' + k + '"' + (k === s.key ? ' selected' : '') + '>' + k.replace('-', 'm').replace('b', '♭').replace('#', '♯') + '</option>'; }).join('');
    $('#sPer').value = String(s.perRow);
    var custom = byKey[cur.key].custom;
    $('#bRevert').textContent = custom ? 'Удалить цифровку' : 'Вернуть оригинал';
    $('#bRevert').disabled = !custom && !store.edits[cur.key];
    document.title = s.title ? s.title + ' — MI Real' : 'MI Real';
  }

  // ---------- рисование ритма ----------
  var YN = 38, YS = 17, RH_H = 56;
  function restSVG(e, x) {
    var o = '';
    if (e.v === 1) o = '<rect x="' + (x - 6) + '" y="27" width="12" height="4.5"/><line x1="' + (x - 10) + '" x2="' + (x + 10) + '" y1="27" y2="27" stroke="#000" stroke-width="1.2"/>';
    else if (e.v === 2) o = '<rect x="' + (x - 6) + '" y="26.5" width="12" height="4.5"/><line x1="' + (x - 10) + '" x2="' + (x + 10) + '" y1="31" y2="31" stroke="#000" stroke-width="1.2"/>';
    else if (e.v === 4) o = '<path d="M' + (x - 2) + ',21 l5,6.5 l-5,5 l5,6.5 c-4,-1.5 -7,0.5 -3.5,5" fill="none" stroke="#000" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>';
    else {
      o = '<circle cx="' + (x - 2.5) + '" cy="26" r="2.4"/><path d="M' + (x - 2.5) + ',28 q4.5,0 7,-4.5 l-' + (e.v === 16 ? 5.2 : 4.2) + ',' + (e.v === 16 ? 21 : 17) + '" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round"/>';
      if (e.v === 16) o += '<circle cx="' + (x - 4.3) + '" cy="33.5" r="2.4"/><path d="M' + (x - 4.3) + ',35.5 q4.5,0 6.6,-4.4" fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round"/>';
    }
    if (e.d) o += '<circle cx="' + (x + 9.5) + '" cy="28" r="1.8"/>';
    return o;
  }
  // P: [{e, x, t, beat}], W — правая граница (для лиги из последней ноты)
  function drawEvents(P, W) {
    var o = '', groups = [], g = null;
    function sx(p) { return p.x + (p.e.v >= 4 ? 4.3 : 5.2); }
    P.forEach(function (p, k) {
      var e = p.e, bm = !e.r && e.v >= 8, bi = Math.floor((p.t + 0.001) / p.beat);
      if (bm && g && g.bi === bi) g.items.push(p);
      else if (bm) { g = { bi: bi, items: [p] }; groups.push(g); }
      else g = null;
      p.g = bm ? g : null;
    });
    P.forEach(function (p, k) {
      var e = p.e, x = p.x;
      if (e.r) { o += restSVG(e, x); return; }
      if (e.v >= 4) o += '<polygon points="' + [x - 5, YN + 5, x - 1.5, YN + 5, x + 5, YN - 5, x + 1.5, YN - 5].join(' ') + '"/>';
      else o += '<polygon points="' + [x - 6, YN + 5, x - 0.5, YN + 5, x + 6, YN - 5, x + 0.5, YN - 5].join(' ') + '" fill="#fff" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/>';
      if (e.v >= 2) o += '<line x1="' + sx(p) + '" x2="' + sx(p) + '" y1="' + (YN - 4.2) + '" y2="' + YS + '" stroke="#000" stroke-width="1.4"/>';
      if (e.d) o += '<circle cx="' + (x + 10.5) + '" cy="' + (YN - 2) + '" r="1.8"/>';
      if (e.a) o += '<path d="M' + (sx(p) - 6) + ',4 l9,2.6 l-9,2.6" fill="none" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/>';
      if (e.l) {
        var x1 = x + 3, nx = P[k + 1] ? P[k + 1].x - 3 : (W || x + 20) - 3;
        o += '<path d="M' + x1 + ',' + (YN + 8) + ' Q' + (x1 + nx) / 2 + ',' + (YN + 16) + ' ' + nx + ',' + (YN + 8) + '" fill="none" stroke="#000" stroke-width="1.4"/>';
      }
    });
    groups.forEach(function (gr) {
      var it = gr.items;
      if (it.length === 1) {
        var s = sx(it[0]);
        o += '<path d="M' + s + ',' + YS + ' q1,6 6,9 q2,3 0,8" fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round"/>';
        if (it[0].e.v >= 16) o += '<path d="M' + s + ',' + (YS + 6.5) + ' q1,6 6,9 q2,3 0,8" fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round"/>';
        return;
      }
      var a = sx(it[0]) - 0.7, b = sx(it[it.length - 1]) + 0.7;
      o += '<rect x="' + a + '" y="' + YS + '" width="' + (b - a) + '" height="4"/>';
      it.forEach(function (p, j) {
        if (p.e.v < 16) return;
        var nx = it[j + 1], pv = it[j - 1], s1 = sx(p);
        if (nx && nx.e.v >= 16) o += '<rect x="' + (s1 - 0.7) + '" y="' + (YS + 6.5) + '" width="' + (sx(nx) - s1 + 1.4) + '" height="4"/>';
        else if (!(pv && pv.e.v >= 16)) o += '<rect x="' + (j > 0 ? s1 - 7 : s1 - 0.7) + '" y="' + (YS + 6.5) + '" width="7.7" height="4"/>';
      });
    });
    // триоли
    var run = null;
    P.forEach(function (p, k) {
      if (!p.e.t) { run = null; return; }
      if (!run) run = { a: k, sum: 0 };
      run.sum += R.evTicks(p.e);
      if (run.sum % 6 < 0.01 || 6 - run.sum % 6 < 0.01) {
        var A = P[run.a], B = p, x1 = A.x - 2, x2 = B.x + 6, mid = (x1 + x2) / 2, br = false;
        for (var j = run.a; j <= k; j++) if (P[j].e.r || P[j].e.v < 8 || P[j].g !== A.g) br = true;
        o += '<text x="' + mid + '" y="13" text-anchor="middle" font-size="10" font-style="italic" font-weight="700" font-family="Georgia,serif">3</text>';
        if (br) o += '<path d="M' + x1 + ',14 v-4 H' + (mid - 5) + ' M' + (mid + 5) + ',10 H' + x2 + ' v4" fill="none" stroke="#000" stroke-width="1"/>';
        run = null;
      }
    });
    return o;
  }
  function rhSVG(m, ti, padL, W) {
    var U = W - padL - 8, t = 0, P = (m.rh || []).map(function (e) {
      var p = { e: e, t: t, x: padL + t / ti.cap * U + 5, beat: ti.beat }; t += R.evTicks(e); return p;
    });
    return '<svg viewBox="0 0 ' + W + ' ' + RH_H + '" xmlns="http://www.w3.org/2000/svg">' + drawEvents(P, W) + '</svg>';
  }
  function icon(e) {
    return '<svg viewBox="0 2 26 54">' + drawEvents([{ e: e, t: 0, x: 11, beat: 12 }], 40) + '</svg>';
  }

  // ---------- рисование листа ----------
  var SEC = { i: 'IN', v: 'V' };
  function chordHTML(c) {
    if (c === 'x') return '<svg viewBox="0 0 20 20"><path d="M4 17L16 3" stroke="#000" stroke-width="3"/><circle cx="5" cy="6" r="2"/><circle cx="15" cy="14" r="2"/></svg>';
    if (c === 'r') return '<svg viewBox="0 0 28 20" style="width:1.26em"><path d="M4 17L16 3M12 17L24 3" stroke="#000" stroke-width="3"/><circle cx="5" cy="6" r="2"/><circle cx="23" cy="14" r="2"/></svg>';
    if (c === 'n') return '<span class="nc">N.C.</span>';
    if (c === 'p') return '<span class="nc">/</span>';
    var p = R.chordParts(c); if (!p) return esc(c);
    return esc(p.root) + (p.acc ? '<span class="ac">' + p.acc + '</span>' : '') + (p.qual ? '<span class="q">' + esc(p.qual) + '</span>' : '') + (p.bass ? '<span class="bs">/' + esc(p.bass) + '</span>' : '');
  }
  function renderSheet() {
    var sh = $('#sheet');
    if (!cur) { sh.innerHTML = '<div class="empty">Выберите тему в списке слева.<br>Щелчок по такту открывает редактор: аккорды и ритм над тактом.</div>'; return; }
    var s = cur.song, ms = s.measures, per = s.perRow || 4, LW = Math.round(880 / per);
    var rows = [], r = [];
    ms.forEach(function (m, i) {
      if (r.length && (r.length >= per || m.section || m.brk)) { rows.push(r); r = []; }
      r.push(i);
    });
    if (r.length) rows.push(r);
    var fs = per <= 4 ? 24 : per <= 5 ? 20 : per <= 6 ? 18 : 16;
    var h = '<div class="hd"><div class="st">' + esc(s.style) + (s.key ? ' · ' + esc(s.key.replace('-', 'm').replace('b', '♭').replace('#', '♯')) : '') + '</div><h1>' + esc(s.title) + '</h1><div class="cp">' + esc(s.composer) + '</div></div>';
    rows.forEach(function (row) {
      var hasTop = row.some(function (i) { var m = ms[i]; return m.section || m.ending || m.text || m.coda || m.segno || m.end; });
      var hasRh = row.some(function (i) { return ms[i].rh && ms[i].rh.length; });
      var showRh = hasRh || store.showRh !== false || row.indexOf(sel) >= 0;
      h += '<div class="row' + (hasTop ? '' : ' notop') + (hasRh ? '' : ' norh') + (showRh ? '' : ' hideRh') + '" style="grid-template-columns:repeat(' + per + ',1fr);--fs:' + fs + 'px">';
      row.forEach(function (i, pos) {
        var m = ms[i], ti = R.tsInfo(R.tsAt(ms, i)), padL = (m.ts ? 34 : 14) + (m.open === '{' ? 8 : 0);
        var U = LW - padL - 8, cls = ['m'];
        if (i === sel) cls.push('sel');
        if (pos === 0) cls.push('first');
        if (m.open === '[') cls.push('oD'); if (m.open === '{') cls.push('oR');
        if (m.close === ']') cls.push('cD'); if (m.close === '}') cls.push('cR'); if (m.close === 'Z') cls.push('cZ');
        if (m.ending) cls.push('hasEnd');
        h += '<div class="' + cls.join(' ') + '" data-i="' + i + '"><div class="top">';
        if (m.section) h += '<span class="sec">' + esc(SEC[m.section] || m.section) + '</span>';
        if (m.ending) h += '<span class="endn">' + (m.ending === '0' ? '' : esc(m.ending) + '.') + '</span>';
        if (m.segno) h += '<span class="sym">§</span>';
        if (m.coda) h += '<span class="sym">' + (m.coda === 'end' ? '→' : '') + '⊕</span>';
        if (m.text) h += '<span class="tx">' + esc(m.text) + '</span>';
        if (m.end) h += '<span class="tx"><b>END</b></span>';
        h += '</div><div class="rh">' + rhSVG(m, ti, padL, LW);
        var used = R.rhTicks(m.rh);
        if (used > 0 && Math.abs(used - ti.cap) > 0.01) h += '<span class="over" title="Ритм не заполняет такт">' + (used < ti.cap ? '…' : '!') + '</span>';
        h += '</div><div class="ch">';
        if (m.open === '{') h += '<i class="dec l" style="left:3px"></i><span class="dots l">:</span>';
        if (m.close === '}') h += '<span class="dots r">:</span><i class="dec r"></i>';
        if (m.close === 'Z') h += '<i class="dec r"></i>';
        if (m.ts) h += '<span class="ts"><span>' + ti.num + '</span><span>' + ti.den + '</span></span>';
        var filled = m.cells.filter(Boolean), maxLen = filled.reduce(function (a, c) { return Math.max(a, c.length); }, 0);
        var small = filled.length >= 3 || (filled.length === 2 && maxLen >= 6) || maxLen >= 9;
        m.cells.forEach(function (c, k) {
          if (!c && !(m.alts && m.alts[k])) return;
          h += '<span class="cw' + (small ? ' sm' : '') + '" style="left:' + ((padL + k / m.cells.length * U) / LW * 100).toFixed(2) + '%">';
          if (m.alts && m.alts[k]) h += '<span class="alt">' + m.alts[k].split(/[ ,]+/).filter(Boolean).map(chordHTML).join(' ') + '</span>';
          if (m.fermata && c && c === filled[0]) h += '<svg class="ferm" viewBox="0 0 16 10"><path d="M1 9 A7 7 0 0 1 15 9" fill="none" stroke="#000" stroke-width="1.6"/><circle cx="8" cy="7.5" r="1.4"/></svg>';
          h += chordHTML(c) + '</span>';
        });
        h += '</div></div>';
      });
      h += '</div>';
    });
    sh.innerHTML = h;
  }

  // ---------- редактор такта ----------
  var TS_LIST = ['44', '34', '24', '54', '64', '74', '22', '32', '58', '68', '78', '98', '12'];
  function buildPanel() {
    var notes = [1, 2, 4, 8, 16].map(function (v) { return '<button class="rb" data-act="n' + v + '" title="Нота 1/' + v + '">' + icon({ v: v }) + '</button>'; }).join('');
    var rests = [1, 2, 4, 8, 16].map(function (v) { return '<button class="rb" data-act="r' + v + '" title="Пауза 1/' + v + '">' + icon({ v: v, r: 1 }) + '</button>'; }).join('');
    var tabs = function (a) { return '<span class="tabs"><button data-tabbtn="rh"' + (a === 'rh' ? ' class="on"' : '') + '>Ритм</button><button data-tabbtn="m" class="tabM' + (a === 'm' ? ' on' : '') + '">Такт</button></span>'; };
    $('#panel').innerHTML =
      '<div class="prow" data-tab="rh">' + tabs('rh') +
      '<span class="grp"><span>ноты</span>' + notes + '</span>' +
      '<span class="grp"><span>паузы</span>' + rests + '</span>' +
      '<span class="grp"><button class="rb txt" data-act="dot" title="Точка у последней ноты ( . )">точка</button>' +
      '<button class="rb txt" data-act="tie" title="Лига от последней ноты к следующей ( L )">лига</button>' +
      '<button class="rb txt" data-act="acc" title="Акцент на последней ноте ( A )">акцент &gt;</button>' +
      '<button class="rb txt" id="bTrip" data-act="trip" title="Режим триолей: следующие ноты — триольные ( T )">триоль 3</button></span>' +
      '<span class="grp"><button class="rb txt" data-act="back" title="Стереть последнюю ноту ( ⌫ )">⌫</button>' +
      '<button class="rb txt" data-act="clear">очистить</button>' +
      '<button class="rb txt" data-act="copy" title="⌘C">копировать</button>' +
      '<button class="rb txt" data-act="paste" title="Вставить ритм и перейти к следующему такту ( ⌘V )">вставить →</button></span>' +
      '<span id="fill"></span><span class="hint">Клавиши: 1 2 4 8 6 — ноты, с Shift — паузы; точка, L, A, T; ⌫; ← → — соседний такт.</span></div>' +
      '<div class="prow" data-tab="m">' + tabs('m') +
      '<span class="grp"><span>аккорды</span><input id="pChords" placeholder="C-7 F7" autocomplete="off" autocapitalize="off" spellcheck="false"></span>' +
      '<span class="grp"><span>раздел</span><select id="pSec"><option value="">—</option><option>A</option><option>B</option><option>C</option><option>D</option><option value="i">Intro</option><option value="v">Verse</option></select></span>' +
      '<span class="grp"><span>размер</span><select id="pTs"><option value="">—</option>' + TS_LIST.map(function (t) { return '<option value="' + t + '">' + R.tsInfo(t).label + '</option>'; }).join('') + '</select></span>' +
      '<span class="grp"><span>слева</span><select id="pOpen"><option value="">обычная</option><option value="[">двойная</option><option value="{">реприза ‖:</option></select>' +
      '<span>справа</span><select id="pClose"><option value="|">обычная</option><option value="]">двойная</option><option value="}">реприза :‖</option><option value="Z">конец</option></select></span>' +
      '<span class="grp"><span>вольта</span><select id="pEnd"><option value="">—</option><option>1</option><option>2</option><option>3</option></select></span>' +
      '<span class="grp"><span>текст</span><input id="pText" placeholder="Fill, Stop, D.S. al Coda…"></span></div>' +
      '<div class="prow" data-tab="m">' +
      '<span class="grp"><button class="rb txt" data-act="coda">кода ⊕</button><button class="rb txt" data-act="segno">сеньо §</button>' +
      '<button class="rb txt" data-act="ferm">фермата</button><button class="rb txt" data-act="brk">с новой строки</button></span>' +
      '<span class="grp"><button class="rb txt" data-act="insL">＋ такт слева</button><button class="rb txt" data-act="insR">＋ такт справа</button>' +
      '<button class="rb txt" data-act="dup">дублировать</button><button class="rb txt" data-act="del">убрать такт</button></span>' +
      '<span class="hint">Аккорды: «.» — пустая доля, «%» — повтор такта, Enter — к следующему такту.</span></div>';
  }
  function chordsToInput(m) {
    var f = m.cells.filter(Boolean);
    if (JSON.stringify(spread(f, m.cells.length)) === JSON.stringify(m.cells)) return f.join(' ');
    return m.cells.map(function (c) { return c || '.'; }).join(' ');
  }
  function spread(tokens, n) {
    if (tokens.length >= n) return tokens.slice();
    var cells = []; for (var k = 0; k < n; k++) cells.push('');
    tokens.forEach(function (t, k) { cells[Math.floor(k * n / tokens.length)] = t; });
    return cells;
  }
  function renderPanel() {
    var p = $('#panel');
    if (!cur || sel < 0 || !cur.song.measures[sel]) { p.hidden = true; return; }
    p.hidden = false;
    var ms = cur.song.measures, m = ms[sel], ti = R.tsInfo(R.tsAt(ms, sel));
    p.className = panelTab === 'm' ? 'tM' : 'tRh';
    Array.prototype.forEach.call(p.querySelectorAll('.tabM'), function (b) { b.textContent = 'Такт ' + (sel + 1); });
    if (document.activeElement !== $('#pChords')) $('#pChords').value = chordsToInput(m);
    $('#pSec').value = m.section || ''; if ($('#pSec').value !== (m.section || '')) { $('#pSec').insertAdjacentHTML('beforeend', '<option>' + esc(m.section) + '</option>'); $('#pSec').value = m.section; }
    $('#pTs').value = m.ts || ''; $('#pOpen').value = m.open || ''; $('#pClose').value = m.close || '|'; $('#pEnd').value = m.ending || '';
    if (document.activeElement !== $('#pText')) $('#pText').value = m.text || '';
    var used = R.rhTicks(m.rh), unit = 48 / ti.den, f = $('#fill');
    function num(x) { return String(Math.round(x * 100) / 100).replace('.', ','); }
    f.textContent = 'Размер ' + ti.label + ' · занято ' + num(used / unit) + ' из ' + num(ti.cap / unit);
    f.className = Math.abs(used - ti.cap) < 0.01 ? 'full' : '';
    $('#bTrip').classList.toggle('on', tripMode);
    p.querySelector('[data-act=coda]').classList.toggle('on', !!m.coda);
    p.querySelector('[data-act=segno]').classList.toggle('on', !!m.segno);
    p.querySelector('[data-act=ferm]').classList.toggle('on', !!m.fermata);
    p.querySelector('[data-act=brk]').classList.toggle('on', !!m.brk);
  }
  function select(i) {
    if (!cur) return;
    sel = Math.max(-1, Math.min(cur.song.measures.length - 1, i));
    renderSheet(); renderPanel();
    var el = $('#sheet .m.sel'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }

  function M() { return cur.song.measures[sel]; }
  function TI() { return R.tsInfo(R.tsAt(cur.song.measures, sel)); }
  function blank(like) { var c = []; for (var k = 0; k < Math.max(1, like.cells.length); k++) c.push(''); return { open: '', close: '|', cells: c }; }
  function setProp(name, val) { mutate(function () { var m = M(); if (val) m[name] = val; else delete m[name]; }); }

  function act(a) {
    if (!cur || sel < 0) return;
    var m = M(), ti = TI(), last = m.rh && m.rh[m.rh.length - 1], k;
    var nr = /^([nr])(\d+)$/.exec(a);
    if (nr) {
      var e = { v: +nr[2] }; if (nr[1] === 'r') e.r = 1; if (tripMode) e.t = 1;
      if (R.rhTicks(m.rh) + R.evTicks(e) > ti.cap + 0.01) { status('Не помещается: такт ' + ti.label + ' заполнен', true); return; }
      mutate(function () { var x = M(); (x.rh = x.rh || []).push(e); });
    }
    else if (a === 'dot') {
      if (!last) return;
      if (!last.d && R.rhTicks(m.rh) + R.evTicks(last) / 2 > ti.cap + 0.01) { status('Точка не помещается в такт', true); return; }
      mutate(function () { var x = M().rh; x = x[x.length - 1]; if (x.d) delete x.d; else x.d = 1; });
    }
    else if (a === 'tie' || a === 'acc') {
      if (!last || last.r) { status('Сначала поставьте ноту'); return; }
      k = a === 'tie' ? 'l' : 'a';
      mutate(function () { var x = M().rh; x = x[x.length - 1]; if (x[k]) delete x[k]; else x[k] = 1; });
    }
    else if (a === 'trip') { tripMode = !tripMode; renderPanel(); }
    else if (a === 'back') { if (last) mutate(function () { M().rh.pop(); }); }
    else if (a === 'clear') { if (last) mutate(function () { delete M().rh; }); }
    else if (a === 'copy') { clip = clone(m.rh || []); status('Ритм скопирован'); }
    else if (a === 'paste') {
      if (!clip) { status('Сначала скопируйте ритм'); return; }
      if (R.rhTicks(clip) > ti.cap + 0.01) { status('Скопированный ритм длиннее такта ' + ti.label, true); return; }
      mutate(function () { if (clip.length) M().rh = clone(clip); else delete M().rh; });
      if (sel < cur.song.measures.length - 1) select(sel + 1);
    }
    else if (a === 'coda') setProp('coda', m.coda ? '' : (m.cells.some(Boolean) && sel > 0 && !m.section ? 'end' : 'start'));
    else if (a === 'segno') setProp('segno', !m.segno);
    else if (a === 'ferm') setProp('fermata', !m.fermata);
    else if (a === 'brk') setProp('brk', !m.brk);
    else if (a === 'insR' || a === 'dup') {
      mutate(function (s) {
        var x = M(), nm = blank(x);
        if (a === 'dup') { nm.cells = x.cells.slice(); if (x.rh) nm.rh = clone(x.rh); if (x.alts) nm.alts = clone(x.alts); }
        nm.close = x.close; x.close = '|';
        s.measures.splice(sel + 1, 0, nm);
      });
      select(sel + 1);
    }
    else if (a === 'insL') {
      mutate(function (s) {
        var x = M(), nm = blank(x);
        ['open', 'section', 'ts', 'vs', 'brk'].forEach(function (p) { if (x[p]) { nm[p] = x[p]; delete x[p]; } });
        x.open = '';
        s.measures.splice(sel, 0, nm);
      });
      renderPanel();
    }
    else if (a === 'del') {
      if (cur.song.measures.length < 2) { status('Последний такт убрать нельзя', true); return; }
      mutate(function (s) {
        var x = M(), nx = s.measures[sel + 1], pv = s.measures[sel - 1];
        if (nx) ['ts', 'section', 'open'].forEach(function (p) { if (x[p] && !nx[p]) nx[p] = x[p]; });
        if (pv && x.close !== '|') pv.close = x.close;
        s.measures.splice(sel, 1);
        if (sel >= s.measures.length) sel = s.measures.length - 1;
      });
    }
  }

  function applyChords(v) {
    var m = M(), tokens = v.trim().split(/\s+/).filter(Boolean).map(R.normChord);
    var n = m.cells.length, cells;
    if (/^[xr]$/.test(m.cells[0] || '') && !(tokens.length === 1 && /^[xr]$/.test(tokens[0]))) n = TI().den === 8 ? 4 : Math.min(TI().num, 4) || 4;
    if (n < 2) n = 4;
    cells = spread(tokens, n);
    if (JSON.stringify(cells) === JSON.stringify(m.cells)) return;
    mutate(function () { var x = M(); x.cells = cells; delete x.alts; });
  }

  // ---------- вывод ----------
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function clean(s) { return String(s || '').replace(/=/g, '-'); }
  function toIreal(s) {
    var ms = clone(s.measures).map(function (m) { if (m.text) m.text = m.text.replace(/[<>]/g, ''); return m; });
    return { title: clean(s.title), composer: clean(s.composer), style: clean(s.style) || 'Medium Swing', key: s.key, music: R.encodeMusic(R.serializeMusic(ms)), bpm: s.bpm || '0', repeats: s.repeats || '0' };
  }
  function safeName(s) { return String(s).replace(/[\/\\:*?"<>|]/g, '_').slice(0, 80) || 'MI Real'; }

  // ---------- события ----------
  $('#list').addEventListener('click', function (e) { var it = e.target.closest('.it'); if (it) openSong(it.getAttribute('data-key')); });
  $('#q').addEventListener('input', renderList);
  $('#onlyMine').addEventListener('change', renderList);
  $('#bSide').addEventListener('click', function () { document.body.classList.toggle('sideOpen'); });
  $('#sheet').addEventListener('click', function (e) {
    var m = e.target.closest('.m');
    if (m) select(+m.getAttribute('data-i')); else if (sel >= 0) select(-1);
  });
  $('#panel').addEventListener('click', function (e) {
    var tb = e.target.closest('[data-tabbtn]'); if (tb) { panelTab = tb.getAttribute('data-tabbtn'); renderPanel(); return; }
    var b = e.target.closest('[data-act]'); if (b) { act(b.getAttribute('data-act')); b.blur(); } });
  function bindMeta(id, prop) {
    $(id).addEventListener('change', function () { var v = this.value.trim(); if (cur && v !== cur.song[prop]) mutate(function (s) { s[prop] = v; }); renderList(); });
  }
  bindMeta('#iTitle', 'title'); bindMeta('#iComposer', 'composer'); bindMeta('#iStyle', 'style');
  $('#sKey').addEventListener('change', function () { var k = this.value; if (cur && k !== cur.song.key) { mutate(function (s) { R.transposeSong(s, k); }); renderList(); } });
  $('#sPer').addEventListener('change', function () { var n = +this.value; if (cur) mutate(function (s) { s.perRow = n; }); });
  $('#cRh').addEventListener('change', function () { store.showRh = this.checked; save(); renderSheet(); });
  $('#bUndo').addEventListener('click', undoOnce);
  $('#bPrint').addEventListener('click', function () { window.print(); });
  $('#bIreal').addEventListener('click', function () { if (cur) location.href = R.buildUrl([toIreal(cur.song)]); });
  $('#bIrealFile').addEventListener('click', function () {
    var keys = Object.keys(store.edits), songs = keys.map(function (k) { return toIreal(store.edits[k]); });
    if (cur && keys.indexOf(cur.key) < 0) songs.push(toIreal(cur.song));
    if (!songs.length) { status('Нет изменённых тем'); return; }
    var url = R.buildUrl(songs, songs.length > 1 ? 'MI Real' : '');
    download(songs.length > 1 ? 'MI Real для iReal Pro.html' : safeName(songs[0].title) + '.html',
      '<!DOCTYPE html><html><head><meta charset="utf-8"><title>iReal Pro</title></head><body><h3><a href="' + url + '">' + (songs.length > 1 ? 'MI Real — ' + songs.length + ' тем' : esc(songs[0].title)) + '</a></h3><p>Mac: перетащите файл на значок iReal Pro. iPad / iPhone: «Поделиться» → iReal Pro. Ритм в iReal Pro не передаётся.</p></body></html>', 'text/html');
  });
  $('#bRevert').addEventListener('click', function () {
    if (!cur) return;
    var it = byKey[cur.key];
    if (it.custom) {
      if (!confirm('Удалить цифровку «' + cur.song.title + '»? Вернуть будет нельзя.')) return;
      delete store.edits[cur.key]; delete byKey[cur.key]; LIB.splice(LIB.indexOf(it), 1);
      cur = null; sel = -1; store.last = null; saveNow(); renderList(); renderBar(); renderSheet(); renderPanel();
    } else {
      if (!confirm('Вернуть «' + cur.song.title + '» к оригиналу из архива? Ваши правки и ритм этой темы пропадут.')) return;
      delete store.edits[cur.key]; saveNow(); openSong(cur.key);
    }
  });
  $('#bNew').addEventListener('click', function () {
    var key = 'c:' + Date.now(), ms = [];
    for (var k = 0; k < 8; k++) ms.push({ open: '', close: '|', cells: ['', '', '', ''] });
    ms[0].open = '['; ms[0].ts = '44'; ms[0].section = 'A'; ms[7].close = 'Z';
    store.edits[key] = { title: 'Новая цифровка', composer: '', style: 'Medium Swing', key: 'C', bpm: '0', repeats: '0', perRow: 4, measures: ms };
    var it = { key: key, custom: true }; byKey[key] = it; LIB.unshift(it);
    openSong(key); select(0);
  });
  $('#bImport').addEventListener('click', function () { $('#fImport').click(); });
  $('#fImport').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return; this.value = '';
    f.text().then(function (t) {
      var m = /irealb:\/\/[^"<\s]+/.exec(t);
      if (!m) { status('В файле нет ссылки irealb:// — это не архив iReal Pro', true); return; }
      var n = addLib(f.name, m[0]);
      store.imports.push({ name: f.name, url: m[0] });
      if (!saveNow()) store.imports.pop();
      renderList(); status('Добавлено тем: ' + n);
    });
  });
  $('#bBackup').addEventListener('click', function () {
    var d = new Date(), p = function (x) { return (x < 10 ? '0' : '') + x; };
    download('MI Real правки ' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.json', JSON.stringify({ app: 'MI Real', version: 1, edits: store.edits }), 'application/json');
  });
  $('#bRestore').addEventListener('click', function () { $('#fRestore').click(); });
  $('#fRestore').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return; this.value = '';
    f.text().then(function (t) {
      var d; try { d = JSON.parse(t); } catch (e) {}
      if (!d || d.app !== 'MI Real' || !d.edits) { status('Это не файл правок MI Real', true); return; }
      var keys = Object.keys(d.edits), same = keys.filter(function (k) { return store.edits[k]; }).length;
      if (!confirm('Загрузить правки: тем ' + keys.length + (same ? ' (из них ' + same + ' заменят ваши нынешние правки)' : '') + '?')) return;
      keys.forEach(function (k) {
        store.edits[k] = d.edits[k];
        if (!byKey[k]) { var it = { key: k, custom: true }; byKey[k] = it; LIB.unshift(it); }
      });
      saveNow(); renderList(); if (cur) openSong(cur.key); status('Правки загружены');
    });
  });

  // поля редактора такта
  document.addEventListener('change', function (e) {
    if (!cur || sel < 0) return;
    var id = e.target.id, v = e.target.value;
    if (id === 'pChords') applyChords(v);
    else if (id === 'pSec') setProp('section', v);
    else if (id === 'pTs') setProp('ts', v);
    else if (id === 'pOpen') mutate(function () { M().open = v; });
    else if (id === 'pClose') mutate(function () { M().close = v; });
    else if (id === 'pEnd') setProp('ending', v);
    else if (id === 'pText') setProp('text', v.replace(/[<>]/g, '').trim());
  });
  document.addEventListener('keydown', function (e) {
    var t = e.target, inField = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName), mod = e.metaKey || e.ctrlKey;
    if (mod && e.code === 'KeyZ' && !(inField && t.type !== 'checkbox' && t.id !== 'pChords')) { e.preventDefault(); undoOnce(); return; }
    if (inField) {
      if (e.key === 'Escape') t.blur();
      if (e.key === 'Enter' && t.id === 'pChords') {
        e.preventDefault(); applyChords(t.value);
        if (sel < cur.song.measures.length - 1) { t.blur(); select(sel + 1); t = $('#pChords'); t.focus(); t.select(); }
      } else if (e.key === 'Enter') t.blur();
      return;
    }
    if (!cur) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); select(Math.min(cur.song.measures.length - 1, sel + 1)); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); select(Math.max(0, sel - 1)); return; }
    if (sel < 0) return;
    if (e.key === 'Escape') { select(-1); return; }
    if (mod) {
      if (e.code === 'KeyC' && !String(window.getSelection()).length) { e.preventDefault(); act('copy'); }
      if (e.code === 'KeyV') { e.preventDefault(); act('paste'); }
      return;
    }
    var map = { Digit1: 1, Digit2: 2, Digit4: 4, Digit8: 8, Digit6: 16, Numpad1: 1, Numpad2: 2, Numpad4: 4, Numpad8: 8, Numpad6: 16 };
    if (map[e.code]) { e.preventDefault(); act((e.shiftKey ? 'r' : 'n') + map[e.code]); }
    else if (e.code === 'Period' || e.code === 'NumpadDecimal' || e.code === 'Slash' && e.key === '.') { e.preventDefault(); act('dot'); }
    else if (e.code === 'KeyL') act('tie');
    else if (e.code === 'KeyA') act('acc');
    else if (e.code === 'KeyT') act('trip');
    else if (e.key === 'Backspace') { e.preventDefault(); act('back'); }
    else if (e.key === 'Enter') { e.preventDefault(); panelTab = 'm'; renderPanel(); $('#pChords').focus(); $('#pChords').select(); }
  });

  // ---------- старт ----------
  buildPanel(); renderList(); renderBar(); renderSheet(); renderPanel();
  if (store.last && byKey[store.last]) openSong(store.last);
  window.MIRealApp = { store: store, open: openSong, select: select, act: act, state: function () { return { cur: cur, sel: sel }; } };
})();
