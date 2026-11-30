// © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
// СТОУНХЕНДЖ — КУБ-ИИ v1.4: Энергонезависимая память Эталона, весов ИИ и Карты оптимизации
const hud = document.getElementById('hud'), term = document.getElementById('term'), inp = document.getElementById('inp');
const ringCtx = document.getElementById('ringCanvas').getContext('2d');
const cubeCtx = document.getElementById('cubeCanvas').getContext('2d');

function log(msg) {
  term.textContent += '\n' + msg;
  if (term.textContent.length > 10000) term.textContent = term.textContent.slice(-7500);
  term.scrollTop = term.scrollHeight;
}

const STORAGE_KEY = 'STONEHENGE_KUB_CHIRKIN_V14';
const ТАКТ = 18, СРЕЗ_Z = 19, ЭНЕРГИЯ = 20, ПУЛЬС = 21, ИМП = 22;
const НАРАБОТКА = 23, КАРТА_ГОТОВА = 24, ОБУЧЕНИЙ = 25, СОХРАНЕНИЙ = 26, ПОРОГ = 100;
const БАЗА_СОСТ = 4096, БАЗА_СЛЕД = 8192, БАЗА_ЭТАЛОН = 12288, БАЗА_ВЕСА = 16384, БАЗА_КУБ = 65536, БАЗА_КАРТА = 90000;

let wasmMem = null, viewMapMode = false;
try {
  wasmMem = (window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined')
    ? new WebAssembly.Memory({ initial: 512, maximum: 512, shared: true })
    : new WebAssembly.Memory({ initial: 512, maximum: 512 });
} catch (e) { wasmMem = new WebAssembly.Memory({ initial: 512, maximum: 512 }); }
const mem32 = new Int32Array(wasmMem.buffer);

function stampAuthor() { mem32[0] = 0x04270414; mem32[1] = 0x041D00A9; mem32[2] = 2026; mem32[3] = 0x53544847; }

function initFreshSeeds() {
  stampAuthor();
  for (let u = 0; u !== 100; u++) {
    const wOff = БАЗА_ВЕСА + u * 256;
    for (let k = 0; k !== 256; k++) mem32[wOff + k] = (((k % 17) === 0) ? 96 : 0) + ((((u * 7 + k * 13) % 19) - 9) * 3);
    const seed = 120 + (u * 5);
    mem32[БАЗА_СОСТ + u * 16 + (u % 16)] = seed;
    mem32[БАЗА_ЭТАЛОН + u * 16 + (u % 16)] = seed;
  }
}

function packRange(off, len) {
  const b = new Uint8Array(mem32.buffer, off * 4, len * 4);
  let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
}

function unpackRange(b64, off, len) {
  const s = atob(b64), b = new Uint8Array(mem32.buffer, off * 4, len * 4);
  for (let i = 0; i < Math.min(s.length, b.length); i++) b[i] = s.charCodeAt(i);
}

function saveState(silent) {
  try {
    const dw = new Int32Array(1600);
    for (let u = 0; u < 100; u++) for (let i = 0; i < 16; i++) dw[u * 16 + i] = mem32[БАЗА_ВЕСА + u * 256 + i * 16 + i];
    const db = new Uint8Array(dw.buffer); let ds = '';
    for (let i = 0; i < db.length; i++) ds += String.fromCharCode(db[i]);
    mem32[СОХРАНЕНИЙ] = mem32[СОХРАНЕНИЙ] + 1;
    const snap = {
      a: '© 2026 Чиркин Д.Н.', t: mem32[ТАКТ], z: mem32[СРЕЗ_Z], e: mem32[ЭНЕРГИЯ],
      n: mem32[НАРАБОТКА], m: mem32[КАРТА_ГОТОВА], tr: mem32[ОБУЧЕНИЙ], sv: mem32[СОХРАНЕНИЙ], vm: viewMapMode ? 1 : 0,
      sost: packRange(БАЗА_СОСТ, 1600), et: packRange(БАЗА_ЭТАЛОН, 1600), kr: packRange(БАЗА_КАРТА, 625), dg: btoa(ds)
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
    if (!silent) log(`[ПЗУ #${snap.sv}] Сохранено! Такт=${snap.t}, Наработка=${snap.n} т., Обучений=${snap.tr}.`);
  } catch (e) { if (!silent) log('Ошибка ПЗУ: ' + e.message); }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return false;
    const s = JSON.parse(raw); initFreshSeeds();
    mem32[ТАКТ] = s.t || 0; mem32[СРЕЗ_Z] = s.z || 0; mem32[ЭНЕРГИЯ] = s.e || 0;
    mem32[НАРАБОТКА] = s.n || 0; mem32[КАРТА_ГОТОВА] = s.m || 0; mem32[ОБУЧЕНИЙ] = s.tr || 0; mem32[СОХРАНЕНИЙ] = s.sv || 0;
    viewMapMode = s.vm === 1;
    if (s.sost) unpackRange(s.sost, БАЗА_СОСТ, 1600);
    if (s.et) unpackRange(s.et, БАЗА_ЭТАЛОН, 1600);
    if (s.kr) unpackRange(s.kr, БАЗА_КАРТА, 625);
    if (s.dg) {
      const ds = atob(s.dg), db = new Uint8Array(6400);
      for (let i = 0; i < db.length; i++) db[i] = ds.charCodeAt(i);
      const dw = new Int32Array(db.buffer);
      for (let u = 0; u < 100; u++) for (let i = 0; i < 16; i++) mem32[БАЗА_ВЕСА + u * 256 + i * 16 + i] = dw[u * 16 + i];
    }
    stampAuthor(); return true;
  } catch (e) { return false; }
}
function buildMap() {
  let pk = 0, px = 0, py = 0;
  for (let y = 0; y !== 25; y++) {
    for (let x = 0; x !== 25; x++) {
      const s = Math.floor((x * 10) / 25), m = Math.floor((y * 10) / 25);
      const u = s * 10 + m, lU = ((s + 9) % 10) * 10 + m, rU = ((s + 1) % 10) * 10 + m;
      let rp = 0, dr = 0, zc = 0;
      for (let k = 0; k !== 16; k++) {
        const r = Math.abs(mem32[БАЗА_ЭТАЛОН + u * 16 + k]);
        const av = (Math.abs(mem32[БАЗА_ЭТАЛОН + lU * 16 + k]) + Math.abs(mem32[БАЗА_ЭТАЛОН + rU * 16 + k])) >> 1;
        rp += r; dr += Math.abs(r - av);
      }
      for (let z = 0; z !== 25; z++) zc += Math.abs(mem32[БАЗА_КУБ + z * 625 + y * 25 + x]);
      const sc = Math.min(255, (((rp >> 5) * Math.max(1, 255 - (dr >> 5))) >> 7) + (zc >> 7));
      mem32[БАЗА_КАРТА + y * 25 + x] = sc;
      if (sc > pk) { pk = sc; px = x; py = y; }
    }
  }
  mem32[КАРТА_ГОТОВА] = 1; return { pk, px, py };
}

function trainEtalon() {
  let adj = 0;
  for (let u = 0; u !== 100; u++) {
    const wOff = БАЗА_ВЕСА + u * 256;
    for (let i = 0; i !== 16; i++) {
      const d = mem32[БАЗА_ЭТАЛОН + u * 16 + i] - mem32[БАЗА_СОСТ + u * 16 + i];
      if (Math.abs(d) > 12) {
        const idx = wOff + i * 16 + i;
        mem32[idx] = Math.max(48, Math.min(140, mem32[idx] + (d > 0 ? 1 : -1))); adj++;
      }
    }
  }
  mem32[ОБУЧЕНИЙ] = mem32[ОБУЧЕНИЙ] + 1; return adj;
}

function computeSteps(loops) {
  if (mem32[ИМП] !== 0) { const p = mem32[ИМП]; mem32[ИМП] = 0; for (let s = 0; s < 10; s++) mem32[БАЗА_СОСТ + s * 160] += p; }
  for (let st = 0; st !== loops; st++) {
    let totE = 0; const t = mem32[ТАКТ] + 1;
    for (let s = 0; s !== 10; s++) {
      const lS = (s + 9) % 10, rS = (s + 1) % 10;
      for (let m = 0; m !== 10; m++) {
        const u = s * 10 + m, hU = lS * 10 + ((m + 9) % 10), lU = lS * 10 + m, rU = rS * 10 + m;
        const wOff = БАЗА_ВЕСА + u * 256, outOff = БАЗА_СЛЕД + u * 16, curOff = БАЗА_СОСТ + u * 16;
        let nE = 0;
        for (let i = 0; i !== 16; i++) {
          let sum = 0; for (let j = 0; j !== 16; j++) sum += mem32[curOff + j] * mem32[wOff + i * 16 + j];
          const rV = (mem32[БАЗА_СОСТ + lU * 16 + i] + mem32[БАЗА_СОСТ + rU * 16 + i]) >> 3;
          const hV = (mem32[БАЗА_СОСТ + hU * 16 + ((i + 15) & 15)] * 3) >> 3;
          let nv = ((sum >> 7) >> 1) + rV + hV;
          nv = nv > 2048 ? 2048 : (nv < -2048 ? -2048 : (Math.abs(nv) < 8 ? 0 : nv));
          mem32[outOff + i] = nv; nE += Math.abs(nv);
        }
        totE += nE;
        const cIdx = БАЗА_КУБ + ((s * 2 + m + t) % 25) * 625 + ((m * 2 + (s % 5) + 2) % 25) * 25 + ((s * 2 + (m % 5) + 2) % 25);
        mem32[cIdx] = ((mem32[cIdx] * 3) >> 2) + (nE >> 4);
      }
    }
    for (let k = 0; k !== 1600; k++) mem32[БАЗА_СОСТ + k] = mem32[БАЗА_СЛЕД + k];
    for (let c = 0; c !== 15625; c++) mem32[БАЗА_КУБ + c] = (mem32[БАЗА_КУБ + c] * 15) >> 4;
    if (totE > 50000 && Math.abs(totE - (mem32[ЭНЕРГИЯ] || totE)) < (totE >> 4)) {
      for (let k = 0; k !== 1600; k++) mem32[БАЗА_ЭТАЛОН + k] = ((mem32[БАЗА_ЭТАЛОН + k] * 15) + mem32[БАЗА_СОСТ + k]) >> 4;
      mem32[НАРАБОТКА] = mem32[НАРАБОТКА] + 1;
      if (mem32[НАРАБОТКА] >= ПОРОГ && (mem32[НАРАБОТКА] % 25 === 0)) {
        trainEtalon(); buildMap();
        if (mem32[НАРАБОТКА] === ПОРОГ) { viewMapMode = true; saveState(true); log('[АВТО-ПЗУ] Эталон 100% сохранён!'); }
      }
    }
    mem32[ЭНЕРГИЯ] = totE; mem32[ТАКТ] = t; mem32[ПУЛЬС] = mem32[ПУЛЬС] + 1;
    if (t % 50 === 0) saveState(true);
  }
}

function renderAll() {
  const nar = mem32[НАРАБОТКА], pct = Math.min(100, Math.floor((nar * 100) / ПОРОГ));
  hud.textContent = `v1.4 ПЗУ#${mem32[СОХРАНЕНИЙ]} | ТАКТ:${mem32[ТАКТ]} | ${viewMapMode ? 'КАРТА ОПТИМ.' : 'Z:' + mem32[СРЕЗ_Z] + '/24'}\nЭТАЛОН: ${pct}% (${nar} т.) | ОБУЧ: ${mem32[ОБУЧЕНИЙ]} | ЭНЕРГИЯ: ${mem32[ЭНЕРГИЯ]}`;
  ringCtx.fillStyle = '#030507'; ringCtx.fillRect(0, 0, 220, 220);
  for (let s = 0; s < 10; s++) {
    const a = (s / 10) * Math.PI * 2 - Math.PI / 2;
    for (let m = 0; m < 10; m++) {
      let val = 0; const u = s * 10 + m;
      for (let k = 0; k < 16; k++) val += Math.abs(mem32[БАЗА_СОСТ + u * 16 + k]);
      const n = Math.min(255, val >> 4);
      ringCtx.fillStyle = pct >= 100 ? `rgb(${80 + (n >> 1)}, ${120 + (n >> 1)}, 60)` : `rgb(${n >> 2}, ${70 + Math.min(185, n)}, ${100 + (n >> 1)})`;
      ringCtx.beginPath(); ringCtx.arc(110 + Math.cos(a) * (22 + m * 8.2), 110 + Math.sin(a) * (22 + m * 8.2), 3.5, 0, Math.PI * 2); ringCtx.fill();
    }
  }
  cubeCtx.fillStyle = '#030507'; cubeCtx.fillRect(0, 0, 220, 220);
  const cell = 220 / 25, zOff = БАЗА_КУБ + mem32[СРЕЗ_Z] * 625;
  for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) {
    if (viewMapMode) {
      const v = mem32[БАЗА_КАРТА + y * 25 + x];
      cubeCtx.fillStyle = v > 130 ? `rgb(${Math.min(255, v)}, ${Math.min(220, (v * 4) >> 2)}, 35)` : (v > 18 ? `rgb(10, ${45 + v}, ${65 + (v >> 1)})` : '#091219');
    } else {
      const v = Math.min(255, Math.abs(mem32[zOff + y * 25 + x]));
      cubeCtx.fillStyle = v > 2 ? `rgb(0, ${Math.min(255, 55 + v)}, ${v >> 1})` : '#07111a';
    }
    cubeCtx.fillRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1);
  }
}

window.runCmd = (raw) => {
  const c = raw.trim().toUpperCase(); if (!c) return; log(`> ${c}`);
  if (c === 'ВИТОК') { computeSteps(1); renderAll(); log(`Такт ${mem32[ТАКТ]} | Наработка ${mem32[НАРАБОТКА]} т.`); }
  else if (c === 'СПИРАЛЬ') { computeSteps(10); renderAll(); }
  else if (c === 'СРЕЗ+') { viewMapMode = false; mem32[СРЕЗ_Z] = (mem32[СРЕЗ_Z] + 1) % 25; renderAll(); log(`Срез Z=${mem32[СРЕЗ_Z]}`); }
  else if (c === 'ЭТАЛОН') { for (let k = 0; k < 1600; k++) mem32[БАЗА_ЭТАЛОН + k] = ((mem32[БАЗА_ЭТАЛОН + k] * 3) + mem32[БАЗА_СОСТ + k]) >> 2; saveState(false); renderAll(); }
  else if (c === 'ОБУЧИТЬ') { const a = trainEtalon(), r = buildMap(); saveState(false); renderAll(); log(`Обучено ${a} связей, пик=${r.pk} [${r.px},${r.py}]`); }
  else if (c === 'КАРТА') { const r = buildMap(); viewMapMode = !viewMapMode; renderAll(); log(viewMapMode ? `Карта КПД: пик=${r.pk} [${r.px},${r.py}]` : `Срез Z=${mem32[СРЕЗ_Z]}`); }
  else if (c === 'СОХРАНИТЬ') { saveState(false); renderAll(); }
  else if (c === 'СБРОС') { clearInterval(window._auto); window._auto = null; localStorage.removeItem(STORAGE_KEY); mem32.fill(0); initFreshSeeds(); viewMapMode = false; computeSteps(1); renderAll(); log('ПЗУ очищено (Такт 1).'); }
  else if (c === 'ИМПУЛЬС') { mem32[ИМП] = 600; computeSteps(1); renderAll(); }
  else if (c === 'АВТОР') { log('© 2026 Чиркин Дмитрий Николаевич. СТОУНХЕНДЖ — КУБ-ИИ, КУБкод, ЛЕКСИКОН.'); }
  else if (c === 'АВТО') { if (!window._auto) { window._auto = setInterval(() => { computeSteps(1); renderAll(); }, 140); log('Автоход включён (автозапись каждые 50 т.).'); } }
  else if (c === 'СТОП') { clearInterval(window._auto); window._auto = null; saveState(false); renderAll(); }
  else log('Слова: ВИТОК, АВТО, СТОП, СРЕЗ+, ЭТАЛОН, ОБУЧИТЬ, КАРТА, СОХРАНИТЬ, СБРОС, ИМПУЛЬС, АВТОР');
};
window.sendInp = () => { runCmd(inp.value); inp.value = ''; };

if (loadState()) {
  log(`[ПЗУ ВОССТАНОВЛЕНО] Поднят сохранённый опыт: Такт ${mem32[ТАКТ]}, Наработка ${mem32[НАРАБОТКА]} т., Обучений ${mem32[ОБУЧЕНИЙ]}!`);
  renderAll();
} else {
  initFreshSeeds(); computeSteps(1); renderAll();
  log('Чистый старт v1.4. Опыт будет автоматически сохраняться каждые 50 тактов и по кнопке СОХРАНИТЬ.');
}
