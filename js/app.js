(() => {
'use strict';

const UNITS = {
  1: 'สำรวจสุขภาพการเงินและการวางแผน', 2: 'เศรษฐศาสตร์และระบบการเงิน', 3: 'รายได้และภาษี',
  4: 'การออม มูลค่าเงินตามเวลา และความเสี่ยง', 5: 'การลงทุนและสิทธิผู้ลงทุน', 6: 'การประเมินมูลค่าและกระจายความเสี่ยง',
  7: 'การประกันภัย', 8: 'หนี้และการแก้หนี้', 9: 'สิทธิผู้ใช้บริการและกฎหมายหนี้',
  10: 'การเงินดิจิทัลและภัยการเงิน', 11: 'การวางแผนการเงินตามช่วงชีวิต', 12: 'จิตวิทยาการเงิน'
};
const LETTERS = ['ก', 'ข', 'ค', 'ง'];
/* mock index = position in this list; new categories go at the end so saved progress keeps its index */
const MOCKS = window.QUIZ.concat(window.QUIZ_ADV, window.QUIZ_CH);
const CATS = {
  basic: { title: 'พื้นฐาน', from: 0, count: window.QUIZ.length, unit: 'ชุด',
    name: i => `Mock ชุดที่ ${i + 1}`,
    note: 'เน้นท่องจำและความเข้าใจพื้นฐาน ไม่ต้องใช้เครื่องคิดเลข' },
  adv: { title: 'พลิกแพลง', from: window.QUIZ.length, count: window.QUIZ_ADV.length, unit: 'ชุด',
    name: i => `Mock พลิกแพลง ชุดที่ ${i + 1}`,
    note: 'ยากขึ้น เน้นสถานการณ์ประยุกต์ การเปรียบเทียบ และจุดที่มักหลอก บางข้อมีตัวเลขง่าย ๆ ที่คิดในใจได้' },
  chapter: { title: 'ท้ายบท', from: window.QUIZ.length + window.QUIZ_ADV.length, count: window.QUIZ_CH.length, unit: 'บท',
    name: i => `คำถามท้ายบท บทที่ ${i + 1}`,
    note: 'คำถามท้ายบทจากบทเรียน แยกตามบท ตัวเลือกเรียงตามต้นฉบับ พร้อมเฉลยอธิบายทุกข้อ' }
};
const catOf = m => Object.keys(CATS).find(k => m >= CATS[k].from && m < CATS[k].from + CATS[k].count);
const mockName = m => CATS[catOf(m)].name(m - CATS[catOf(m)].from);
const GLOSSARY = window.GLOSSARY;
const app = document.getElementById('app');
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* storage: falls back to memory when localStorage is unavailable */
const memory = {};
const store = {
  get(k) { try { const v = localStorage.getItem('fpq1:' + k); return v ? JSON.parse(v) : null; } catch { return memory[k] || null; } },
  set(k, v) { memory[k] = v; try { localStorage.setItem('fpq1:' + k, JSON.stringify(v)); } catch {} },
  del(k) { delete memory[k]; try { localStorage.removeItem('fpq1:' + k); } catch {} }
};

let prefs = Object.assign({ mode: 'instant', shuffle: false, cat: 'basic' }, store.get('prefs'));
let view = null;      // current quiz view {m, s, qs}
let resultFilter = 'all';
let timer = null;

const questionsOf = (m, s) => {
  const byId = new Map(MOCKS[m].map(q => [q.id, q]));
  return s.order.map(id => byId.get(id)).filter(Boolean);
};
const loadSession = m => {
  const s = store.get('s:' + m);
  if (!s || !Array.isArray(s.order)) return null;
  return questionsOf(m, s).length === s.order.length ? s : null;   // drop sessions from older question data
};
const save = () => view && store.set('s:' + view.m, view.s);
const answered = s => s.order.filter(id => s.ans[id] !== undefined).length;
const scoreOf = (qs, s) => qs.filter(q => s.ans[q.id] === q.a).length;
const clock = sec => {
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
};

function start(m, ids) {
  let order = ids || MOCKS[m].map(q => q.id);
  if (prefs.shuffle) {
    order = order.slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  store.set('s:' + m, { mode: ids ? 'instant' : prefs.mode, order, ans: {}, flags: {}, cur: 0, done: false, elapsed: 0 });
  go('#/quiz/' + m);
}

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function ask(text) {
  const d = $('#confirm');
  $('#confirmText').textContent = text;
  return new Promise(resolve => {
    const finish = v => { d.close(); d.oncancel = null; resolve(v); };
    $('#confirmYes').onclick = () => finish(true);
    $('#confirmNo').onclick = () => finish(false);
    d.oncancel = e => { e.preventDefault(); finish(false); };
    d.showModal();
  });
}

function zoom(src) {
  $('#zoomImg').src = src;
  $('#zoom').showModal();
}
$('#zoomClose').onclick = () => $('#zoom').close();
$('#zoom').addEventListener('click', e => { if (e.target.id === 'zoom') $('#zoom').close(); });

const slideHtml = src => `<button type="button" class="slide" data-zoom="${esc(src)}" title="แตะเพื่อขยาย"><img src="${esc(src)}" alt="สไลด์ประกอบเฉลย" loading="lazy"></button>`;

function choicesHtml(q, picked, reveal) {
  return `<div class="choices">${q.c.map((c, i) => {
    let cls = '', note = '';
    if (reveal) {
      if (i === q.a) { cls = 'right'; note = picked === i ? '✓ ตอบถูก' : '✓ คำตอบที่ถูก'; }
      else if (i === picked) { cls = 'wrong'; note = '✗ ที่เลือก'; }
    } else if (i === picked) cls = 'sel';
    return `<button type="button" class="choice ${cls}" data-pick="${i}" ${reveal ? 'disabled' : ''} aria-pressed="${picked === i}"><b>${LETTERS[i]}</b><span>${esc(c)}</span>${note ? `<em>${note}</em>` : ''}</button>`;
  }).join('')}</div>`;
}

const answerHtml = q => `<div class="answer"><p><strong>เฉลย: ${LETTERS[q.a]}.</strong> ${esc(q.e)}</p>${q.img ? slideHtml(q.img) : ''}</div>`;

/* ---------- home ---------- */
function renderHome() {
  const cat = CATS[prefs.cat] || CATS.basic;
  const sets = MOCKS.slice(cat.from, cat.from + cat.count);
  const cards = sets.map((qs, i) => {
    const m = cat.from + i;
    const s = loadSession(m), best = store.get('best:' + m);
    let status = '<span class="muted small">ยังไม่ได้ทำ</span>', buttons = `<button class="btn primary" data-start="${m}">เริ่มทำ</button>`;
    if (s && !s.done) {
      status = `<div class="bar"><i style="width:${answered(s) / s.order.length * 100}%"></i></div><span class="muted small">ค้างอยู่ ${answered(s)}/${s.order.length} ข้อ · ${s.mode === 'instant' ? 'ตรวจทันที' : 'ตรวจท้ายชุด'}</span>`;
      buttons = `<a class="btn primary" href="#/quiz/${m}">ทำต่อ</a><button class="btn" data-restart="${m}">เริ่มใหม่</button>`;
    } else if (s) {
      status = `<span class="muted small">ครั้งล่าสุด ${scoreOf(questionsOf(m, s), s)}/${s.order.length}</span>`;
      buttons = `<button class="btn primary" data-start="${m}">ทำใหม่</button><a class="btn" href="#/result/${m}">ดูเฉลย</a>`;
    }
    const chapter = prefs.cat === 'chapter';
    const title = chapter ? `บทที่ ${i + 1}` : `${cat === CATS.adv ? 'พลิกแพลง ' : 'Mock '}ชุดที่ ${i + 1}`;
    return `<div class="card"><div class="row between"><h3>${title}</h3><span class="chip">${qs.length} ข้อ</span></div>${chapter ? `<span class="muted small">${esc(UNITS[i + 1])}</span>` : ''}${status}${best !== null ? `<span class="small">คะแนนสูงสุด <strong>${best}/${qs.length}</strong></span>` : ''}<div class="row">${buttons}</div></div>`;
  }).join('');

  const mode = (v, title, desc) => `<label class="mode ${prefs.mode === v ? 'on' : ''}"><input type="radio" name="mode" value="${v}" ${prefs.mode === v ? 'checked' : ''}><strong>${title}</strong><span>${desc}</span></label>`;

  app.innerHTML = `
    <h1>Mock สอบ Financial Planning</h1>
    <p class="muted">Mock ${CATS.basic.count + CATS.adv.count} ชุด ชุดละ 60 ข้อ ครบทั้ง ${Object.keys(UNITS).length} บท และคำถามท้ายบทอีก ${CATS.chapter.count} บท รวม ${MOCKS.reduce((n, q) => n + q.length, 0)} ข้อ ปรนัย 4 ตัวเลือก</p>
    <h2>เลือกหมวดข้อสอบ</h2>
    <div class="modes">
      ${Object.entries(CATS).map(([k, c]) => `<label class="mode ${cat === c ? 'on' : ''}"><input type="radio" name="cat" value="${k}" ${cat === c ? 'checked' : ''}><strong>${c.title} · ${c.count} ${c.unit}</strong><span>${c.note}</span></label>`).join('')}
    </div>
    <h2>เลือกโหมดตรวจคำตอบ</h2>
    <div class="modes">
      ${mode('instant', 'ตรวจทันที', 'เลือกคำตอบแล้วเห็นเฉลยพร้อมสไลด์ทันที เหมาะกับการทบทวน')}
      ${mode('exam', 'ทำครบชุดแล้วค่อยตรวจ', 'เหมือนสอบจริง แก้คำตอบได้จนกว่าจะกดส่ง')}
    </div>
    <p><label><input type="checkbox" id="shuffle" ${prefs.shuffle ? 'checked' : ''}> สลับลำดับข้อ (ถ้าไม่เลือก ข้อจะเรียงตามบท)</label></p>
    <p class="muted small">โหมดและการสลับข้อมีผลตอนกด "เริ่มทำ" / "ทำใหม่" ความคืบหน้าถูกบันทึกไว้ในเบราว์เซอร์ของเครื่องนี้</p>
    <h2>${prefs.cat === 'chapter' ? 'เลือกบท' : 'เลือกชุดข้อสอบ'}: ${cat.title}</h2>
    <div class="mocks">${cards}</div>`;

  app.onchange = e => {
    if (e.target.name === 'mode') prefs.mode = e.target.value;
    else if (e.target.name === 'cat') prefs.cat = e.target.value;
    else if (e.target.id === 'shuffle') prefs.shuffle = e.target.checked;
    else return;
    store.set('prefs', prefs);
    renderHome();
  };
  app.onclick = async e => {
    const t = e.target.closest('[data-start],[data-restart]');
    if (!t) return;
    if (t.dataset.restart !== undefined && !await ask('ล้างคำตอบที่ทำค้างไว้ของชุดนี้ แล้วเริ่มใหม่?')) return;
    start(Number(t.dataset.start ?? t.dataset.restart));
  };
}

/* ---------- quiz ---------- */
function renderQuiz(m) {
  const s = loadSession(m);
  if (!s) return go('#/');
  if (s.done) return go('#/result/' + m);
  view = { m, s, qs: questionsOf(m, s) };
  drawQuestion();
  timer = setInterval(() => {
    if (document.hidden) return;
    view.s.elapsed++;
    const el = $('#clock');
    if (el) el.textContent = clock(view.s.elapsed);
    save();
  }, 1000);
  app.onchange = null;
  app.onclick = e => {
    const t = e.target.closest('[data-pick],[data-jump],[data-act]');
    if (!t) return;
    if (t.dataset.pick !== undefined) pick(Number(t.dataset.pick));
    else if (t.dataset.jump !== undefined) jump(Number(t.dataset.jump));
    else act(t.dataset.act);
  };
}

function pick(i) {
  const { s, qs } = view, q = qs[s.cur];
  if (s.mode === 'instant' && s.ans[q.id] !== undefined) return;
  s.ans[q.id] = i;
  save();
  drawQuestion();
}

function jump(i) {
  if (i < 0 || i >= view.qs.length) return;
  view.s.cur = i;
  save();
  drawQuestion();
  window.scrollTo(0, 0);
}

async function act(name) {
  const { m, s, qs } = view, q = qs[s.cur];
  if (name === 'prev') jump(s.cur - 1);
  else if (name === 'next') jump(s.cur + 1);
  else if (name === 'flag') { s.flags[q.id] = !s.flags[q.id]; save(); drawQuestion(); }
  else if (name === 'submit') {
    const left = s.order.length - answered(s);
    if (left && !await ask(`ยังไม่ได้ตอบ ${left} ข้อ ต้องการส่งคำตอบเลยหรือไม่?`)) return;
    if (!left && s.mode === 'exam' && !await ask('ส่งคำตอบและตรวจคะแนน? หลังส่งจะแก้คำตอบไม่ได้')) return;
    if (view === null || view.m !== m) return;
    s.done = true;
    save();
    if (s.order.length === MOCKS[m].length) {
      const best = store.get('best:' + m), score = scoreOf(qs, s);
      if (best === null || score > best) store.set('best:' + m, score);
    }
    resultFilter = 'all';
    go('#/result/' + m);
  }
}

function drawQuestion() {
  const { m, s, qs } = view, q = qs[s.cur], picked = s.ans[q.id];
  const instant = s.mode === 'instant', reveal = instant && picked !== undefined;
  const n = answered(s), last = s.cur === qs.length - 1;
  const cells = qs.map((x, i) => {
    const a = s.ans[x.id];
    const cls = [a === undefined ? '' : instant ? (a === x.a ? 'ok' : 'bad') : 'done', s.flags[x.id] ? 'flag' : '', i === s.cur ? 'cur' : ''].join(' ');
    return `<button type="button" class="${cls}" data-jump="${i}" aria-label="ข้อ ${i + 1}">${i + 1}</button>`;
  }).join('');
  app.innerHTML = `
    <div class="row between small muted"><span>${mockName(m)}${qs.length < MOCKS[m].length ? ' (ทบทวนข้อที่ผิด)' : ''} ·${instant ? 'ตรวจทันที' : 'ตรวจท้ายชุด'}</span>
      <span>ตอบแล้ว ${n}/${qs.length}${instant ? ` · ถูก ${scoreOf(qs, s)}` : ''} · เวลา <span id="clock">${clock(s.elapsed)}</span></span></div>
    <div class="bar" style="margin:.35rem 0 .8rem"><i style="width:${n / qs.length * 100}%"></i></div>
    <section class="card">
      <div class="row between"><span><strong>ข้อ ${s.cur + 1}</strong> / ${qs.length} <span class="chip">บทที่ ${q.u} ${esc(UNITS[q.u])}</span></span>
        <button type="button" class="btn ${s.flags[q.id] ? 'flagged' : ''}" data-act="flag">⚑ ${s.flags[q.id] ? 'ติดธงแล้ว' : 'ติดธง'}</button></div>
      <div class="qtext">${esc(q.q)}</div>
      ${choicesHtml(q, picked, reveal)}
      ${reveal ? answerHtml(q) : ''}
    </section>
    <div class="row between">
      <button type="button" class="btn" data-act="prev" ${s.cur === 0 ? 'disabled' : ''}>← ก่อนหน้า</button>
      <button type="button" class="btn ${!instant && n === qs.length ? 'primary' : ''}" data-act="submit">${instant ? 'จบและดูสรุปผล' : 'ส่งคำตอบ'}</button>
      <button type="button" class="btn primary" data-act="next" ${last ? 'disabled' : ''}>ข้อถัดไป →</button>
    </div>
    <h2>ไปที่ข้อ</h2>
    <div class="grid">${cells}</div>
    <p class="muted small">คีย์ลัด: 1–4 เลือกคำตอบ · ← → เปลี่ยนข้อ · F ติดธง</p>`;
}

document.addEventListener('keydown', e => {
  if (!view || !location.hash.startsWith('#/quiz/') || document.querySelector('dialog[open]')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[1-4]$/.test(e.key)) pick(Number(e.key) - 1);
  else if (e.key === 'ArrowLeft') jump(view.s.cur - 1);
  else if (e.key === 'ArrowRight') jump(view.s.cur + 1);
  else if (e.code === 'KeyF') act('flag');
});

/* ---------- result ---------- */
function renderResult(m) {
  const s = loadSession(m);
  if (!s) return go('#/');
  if (!s.done) return go('#/quiz/' + m);
  const qs = questionsOf(m, s), score = scoreOf(qs, s);
  const wrong = qs.filter(q => s.ans[q.id] !== q.a);
  const sets = {
    all: ['ทั้งหมด', qs],
    wrong: ['ผิด', qs.filter(q => s.ans[q.id] !== undefined && s.ans[q.id] !== q.a)],
    blank: ['ไม่ได้ตอบ', qs.filter(q => s.ans[q.id] === undefined)],
    flag: ['ติดธง', qs.filter(q => s.flags[q.id])]
  };
  const units = Object.keys(UNITS).map(Number).map(u => {
    const list = qs.filter(q => q.u === u);
    if (!list.length) return '';
    const ok = scoreOf(list, s);
    return `<div class="unit"><div class="row small"><span>บทที่ ${u} ${esc(UNITS[u])}</span><strong>${ok}/${list.length}</strong></div><div class="bar"><i style="width:${ok / list.length * 100}%"></i></div></div>`;
  }).join('');

  const review = () => {
    const list = sets[resultFilter][1];
    if (!list.length) return '<p class="muted">ไม่มีข้อในหมวดนี้</p>';
    return list.map(q => {
      const a = s.ans[q.id];
      const chip = a === undefined ? '<span class="chip flag">ไม่ได้ตอบ</span>' : a === q.a ? '<span class="chip ok">ถูก</span>' : '<span class="chip bad">ผิด</span>';
      return `<section class="card"><div class="row"><strong>ข้อ ${qs.indexOf(q) + 1}</strong>${chip}<span class="chip">บทที่ ${q.u}</span>${s.flags[q.id] ? '<span class="chip flag">⚑</span>' : ''}</div><div class="qtext">${esc(q.q)}</div>${choicesHtml(q, a, true)}${answerHtml(q)}</section>`;
    }).join('');
  };
  const draw = () => {
    app.innerHTML = `
      <h1>ผลคะแนน ${mockName(m)}${qs.length < MOCKS[m].length ? ' (ทบทวนข้อที่ผิด)' : ''}</h1>
      <div class="card"><div class="score">${score}/${qs.length}</div><div>${Math.round(score / qs.length * 100)}% · ใช้เวลา ${clock(s.elapsed)}</div>
        <div class="row" style="margin-top:.7rem">
          ${wrong.length ? `<button class="btn primary" data-act="retry">ฝึกข้อที่ยังไม่ถูกอีกครั้ง (${wrong.length})</button>` : ''}
          <button class="btn" data-act="again">ทำชุดนี้ใหม่ทั้งหมด</button>
          <a class="btn" href="#/">กลับหน้าแรก</a>
        </div></div>
      <h2>คะแนนแยกตามบท</h2>
      <div class="card units">${units}</div>
      <h2>เฉลย</h2>
      <div class="tabs">${Object.entries(sets).map(([k, [label, list]]) => `<button class="btn ${resultFilter === k ? 'primary' : ''}" data-filter="${k}">${label} (${list.length})</button>`).join('')}</div>
      ${review()}`;
  };
  draw();
  app.onchange = null;
  app.onclick = e => {
    const t = e.target.closest('[data-filter],[data-act]');
    if (!t) return;
    if (t.dataset.filter) { const y = window.scrollY; resultFilter = t.dataset.filter; draw(); window.scrollTo(0, y); }
    else if (t.dataset.act === 'retry') start(m, wrong.map(q => q.id));
    else if (t.dataset.act === 'again') start(m);
  };
}

/* ---------- glossary ---------- */
function renderGlossary() {
  app.innerHTML = `
    <h1>สรุปคำศัพท์ยาก</h1>
    <div class="filters">
      <input class="search" id="find" type="search" placeholder="ค้นหาคำหรือความหมาย" aria-label="ค้นหาคำศัพท์">
      <select class="search" id="unit" aria-label="เลือกบท"><option value="">ทุกบท</option>${Object.entries(UNITS).map(([u, n]) => `<option value="${u}">บทที่ ${u} ${esc(n)}</option>`).join('')}</select>
    </div>
    <div id="terms"></div>`;
  const draw = () => {
    const f = $('#find').value.trim().toLowerCase(), u = Number($('#unit').value);
    const list = GLOSSARY.filter(g => (!u || g.u === u) && (!f || (g.t + ' ' + g.d).toLowerCase().includes(f)));
    let head = 0;
    $('#terms').innerHTML = `<p class="muted small">${list.length} คำ</p>` + (list.map(g => {
      const title = g.u !== head ? `<h2>บทที่ ${g.u} ${esc(UNITS[g.u])}</h2>` : '';
      head = g.u;
      return `${title}<div class="card term"><h3>${esc(g.t)}</h3><p>${esc(g.d)}</p><button type="button" class="btn small" data-slide="${esc(g.img)}">ดูสไลด์</button></div>`;
    }).join('') || '<p>ไม่พบคำที่ค้นหา</p>');
  };
  draw();
  app.onchange = draw;
  app.oninput = draw;
  app.onclick = e => {
    const t = e.target.closest('[data-slide]');
    if (!t) return;
    const card = t.parentElement, open = $('.slide', card);
    if (open) { open.remove(); t.textContent = 'ดูสไลด์'; }
    else { card.insertAdjacentHTML('beforeend', slideHtml(t.dataset.slide)); t.textContent = 'ซ่อนสไลด์'; }
  };
}

/* ---------- router ---------- */
function render() {
  clearInterval(timer);
  view = null;
  app.onclick = app.onchange = app.oninput = null;
  document.querySelectorAll('dialog[open]').forEach(d => d.id === 'confirm' ? $('#confirmNo').click() : d.close());
  const [, page = '', arg] = location.hash.split('/');
  const m = Number(arg);
  const valid = Number.isInteger(m) && m >= 0 && m < MOCKS.length;
  if (page === 'quiz' && valid) renderQuiz(m);
  else if (page === 'result' && valid) renderResult(m);
  else if (page === 'glossary') renderGlossary();
  else renderHome();
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === (page === 'glossary' ? 'glossary' : 'home')));
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-zoom]');
  if (t) zoom(t.dataset.zoom);
});
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
render();
})();
