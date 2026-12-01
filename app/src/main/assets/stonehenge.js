// © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
// СТОУНХЕНДЖ — КУБ-ИИ v1.5: Бортовая Система Диагностики (БСД) смартфона
const hud = document.getElementById('hud'), sensBox = document.getElementById('sens');
const term = document.getElementById('term'), inp = document.getElementById('inp');
const ringCtx = document.getElementById('ringCanvas').getContext('2d');
const cubeCtx = document.getElementById('cubeCanvas').getContext('2d');

function log(msg) {
  term.textContent += '\n' + msg;
  if (term.textContent.length > 9000) term.textContent = term.textContent.slice(-6500);
  term.scrollTop = term.scrollHeight;
}

const STORAGE_KEY = 'STONEHENGE_BSD_CHIRKIN_V15';
const ИМЕНА = [
  'S0:Заряд АКБ', 'S1:Темп.АКБ', 'S2:Вольтаж', 'S3:Своб.ОЗУ', 'S4:Ритм ЦП',
  'S5:Связь', 'S6:Шина ПЗУ', 'S7:Движение', 'S8:Арена WASM', 'S9:Здоровье'
];

const ТАКТ = 18, СРЕЗ_Z = 19, ЭНЕРГИЯ = 20, ПУЛЬС = 21, НАРАБОТКА = 23, ОБУЧЕНИЙ = 25, СОХРАНЕНИЙ = 26, ПОРОГ = 60;
const БАЗА_СОСТ = 4096, БАЗА_СЛЕД = 8192, БАЗА_ЭТАЛОН = 12288, БАЗА_ВЕСА = 16384, БАЗА_КУБ = 65536, БАЗА_КАРТА = 90000;
const БАЗА_ДАТЧ = 92000, БАЗА_НОРМА = 92020, БАЗА_ОТКЛ = 92040;

const wasmMem = new WebAssembly.Memory({ initial: 512, maximum: 512 });
const mem32 = new Int32Array(wasmMem.buffer);
let rightMode = 2; // 0=Срез Z, 1=Эталон КПД, 2=Карта Диагностики Отклонений
let lastTickMs = performance.now(), autoMs = 220;
let curTel = { bat: 85, tempC: 31.0, volt: 4000, ramPct: 55, ramMb: 2048, net: 1, mov: 9810, plug: 0, jitter: 2 };

function stampAuthor() { mem32[0] = 0x04270414; mem32[1] = 0x041D00A9; mem32[2] = 2026; mem32[3] = 0x53544847; }

function initFresh() {
  stampAuthor();
  for (let u = 0; u !== 100; u++) {
    const wOff = БАЗА_ВЕСА + u * 256;
    for (let k = 0; k !== 256; k++) mem32[wOff + k] = (((k % 17) === 0) ? 96 : 0) + ((((u * 7 + k * 13) % 19) - 9) * 3);
    mem32[БАЗА_СОСТ + u * 16 + (u % 16)] = 200;
    mem32[БАЗА_ЭТАЛОН + u * 16 + (u % 16)] = 200;
  }
  const defN = [800, 320, 395, 500, 950, 800, 900, 980, 850, 900];
  for (let s = 0; s < 10; s++) { mem32[БАЗА_ДАТЧ + s] = defN[s]; mem32[БАЗА_НОРМА + s] = defN[s]; }
}

function pollPhoneHardware() {
  const now = performance.now();
  curTel.jitter = Math.min(200, Math.floor(Math.abs((now - lastTickMs) - autoMs)));
  lastTickMs = now;

  if (typeof AndroidBSD !== 'undefined' && AndroidBSD.readTelemetry) {
    const p = AndroidBSD.readTelemetry().split(',').map(Number);
    if (p.length >= 8) {
      curTel.bat = p[0]; curTel.tempC = p[1] / 10.0; curTel.volt = p[2];
      curTel.ramPct = p[3]; curTel.ramMb = p[4]; curTel.net = p[5]; curTel.mov = p[6]; curTel.plug = p[7];
    }
  } else { curTel.net = navigator.onLine ? 2 : 0; }

  mem32[БАЗА_ДАТЧ + 0] = curTel.bat * 10;
  mem32[БАЗА_ДАТЧ + 1] = Math.round(curTel.tempC * 10);
  mem32[БАЗА_ДАТЧ + 2] = Math.floor(curTel.volt / 10);
  mem32[БАЗА_ДАТЧ + 3] = curTel.ramPct * 10;
  mem32[БАЗА_ДАТЧ + 4] = Math.max(100, 1000 - curTel.jitter * 4);
  mem32[БАЗА_ДАТЧ + 5] = curTel.net === 2 ? 1000 : (curTel.net === 1 ? 650 : 120);
  mem32[БАЗА_ДАТЧ + 6] = 900;
  mem32[БАЗА_ДАТЧ + 7] = Math.min(1500, Math.floor(curTel.mov / 10));
  mem32[БАЗА_ДАТЧ + 8] = Math.min(1200, 500 + (mem32[ЭНЕРГИЯ] >> 12));

  let h = 100;
  if (curTel.tempC > 40.0) h -= Math.round((curTel.tempC - 40) * 6);
  if (curTel.bat < 20) h -= (20 - curTel.bat) * 2;
  if (curTel.ramPct < 18) h -= (18 - curTel.ramPct) * 2;
  if (curTel.net === 0) h -= 12;
  if (curTel.jitter > 80) h -= 10;
  mem32[БАЗА_ДАТЧ + 9] = Math.max(10, Math.min(100, h)) * 10;

  for (let s = 0; s < 10; s++) {
    mem32[БАЗА_СОСТ + (s * 10) * 16] = mem32[БАЗА_ДАТЧ + s];
    mem32[БАЗА_ОТКЛ + s] = mem32[БАЗА_ДАТЧ + s] - mem32[БАЗА_НОРМА + s];
  }
}

function packR(off, len) {
  const b = new Uint8Array(mem32.buffer, off * 4, len * 4);
  let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
}
function unpackR(b64, off, len) {
  const s = atob(b64), b = new Uint8Array(mem32.buffer, off * 4, len * 4);
  for (let i = 0; i < Math.min(s.length, b.length); i++) b[i] = s.charCodeAt(i);
}

function saveBSD(silent) {
  try {
    mem32[СОХРАНЕНИЙ]++;
    const snap = {
      t: mem32[ТАКТ], z: mem32[СРЕЗ_Z], e: mem32[ЭНЕРГИЯ], n: mem32[НАРАБОТКА],
      tr: mem32[ОБУЧЕНИЙ], sv: mem32[СОХРАНЕНИЙ], rm: rightMode,
      et: packR(БАЗА_ЭТАЛОН, 1600), norm: packR(БАЗА_НОРМА, 10), kr: packR(БАЗА_КАРТА, 625)
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
    if (!silent) log(`[ПЗУ БСД #${snap.sv}] Эталон нормы телефона сохранён (${snap.n} т.).`);
  } catch (e) {}
}

function loadBSD() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return false;
    const s = JSON.parse(raw); initFresh();
    mem32[ТАКТ] = s.t || 0; mem32[СРЕЗ_Z] = s.z || 0; mem32[ЭНЕРГИЯ] = s.e || 0;
    mem32[НАРАБОТКА] = s.n || 0; mem32[ОБУЧЕНИЙ] = s.tr || 0; mem32[СОХРАНЕНИЙ] = s.sv || 0;
    rightMode = (s.rm !== undefined) ? s.rm : 2;
    if (s.et) unpackR(s.et, БАЗА_ЭТАЛОН, 1600);
    if (s.norm) unpackR(s.norm, БАЗА_НОРМА, 10);
    if (s.kr) unpackR(s.kr, БАЗА_КАРТА, 625);
    stampAuthor(); return true;
  } catch (e) { return false; }
}
function buildMaps() {
  for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) {
    const s = Math.floor((x * 10) / 25), m = Math.floor((y * 10) / 25), u = s * 10 + m;
    let refP = 0;
    for (let k = 0; k < 16; k++) refP += Math.abs(mem32[БАЗА_ЭТАЛОН + u * 16 + k]);
    mem32[БАЗА_КАРТА + y * 25 + x] = Math.min(255, refP >> 4);
  }
}

function computeBSD(loops) {
  for (let st = 0; st < loops; st++) {
    pollPhoneHardware();
    let totE = 0; const t = mem32[ТАКТ] + 1;
    for (let s = 0; s < 10; s++) {
      const lS = (s + 9) % 10, rS = (s + 1) % 10;
      for (let m = 0; m < 10; m++) {
        const u = s * 10 + m, hU = lS * 10 + ((m + 9) % 10), lU = lS * 10 + m, rU = rS * 10 + m;
        const wOff = БАЗА_ВЕСА + u * 256, outOff = БАЗА_СЛЕД + u * 16, curOff = БАЗА_СОСТ + u * 16;
        let nE = 0;
        for (let i = 0; i < 16; i++) {
          let sum = 0; for (let j = 0; j < 16; j++) sum += mem32[curOff + j] * mem32[wOff + i * 16 + j];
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
    for (let k = 0; k < 1600; k++) mem32[БАЗА_СОСТ + k] = mem32[БАЗА_СЛЕД + k];
    for (let c = 0; c < 15625; c++) mem32[БАЗА_КУБ + c] = (mem32[БАЗА_КУБ + c] * 15) >> 4;

    // Автонаработка индивидуальной нормы телефона (только когда телефон здоров >= 85%)
    if (mem32[БАЗА_ДАТЧ + 9] >= 850) {
      for (let s = 0; s < 10; s++) mem32[БАЗА_НОРМА + s] = ((mem32[БАЗА_НОРМА + s] * 15) + mem32[БАЗА_ДАТЧ + s]) >> 4;
      for (let k = 0; k < 1600; k++) mem32[БАЗА_ЭТАЛОН + k] = ((mem32[БАЗА_ЭТАЛОН + k] * 15) + mem32[БАЗА_СОСТ + k]) >> 4;
      mem32[НАРАБОТКА]++;
      if (mem32[НАРАБОТКА] % 30 === 0) buildMaps();
    }
    mem32[ЭНЕРГИЯ] = totE; mem32[ТАКТ] = t; mem32[ПУЛЬС]++;
    if (t % 50 === 0) saveBSD(true);
  }
}

function runDiagnostics(applyMeasure) {
  let issues = [], adj = 0;
  const netStr = curTel.net === 2 ? 'Wi-Fi' : (curTel.net === 1 ? 'LTE' : 'Офлайн');
  if (curTel.tempC > 39.5) issues.push(`S1 Нагрев АКБ (${curTel.tempC.toFixed(1)}°C > нормы)`);
  if (curTel.bat < 22 && curTel.plug === 0) issues.push(`S0 Низкий заряд (${curTel.bat}%)`);
  if (curTel.ramPct < 20) issues.push(`S3 Теснота ОЗУ (своб. ${curTel.ramPct}% / ${curTel.ramMb}МБ)`);
  if (curTel.net === 0) issues.push('S5 Обрыв связи (перевод маршрута в автономный кэш ПЗУ)');
  if (curTel.jitter > 65) issues.push(`S4 Скачок задержки ЦП (${curTel.jitter} мс)`);

  // Поиск стержня с наибольшим отклонением от накопленного Эталона
  let maxS = 0, maxD = 0;
  for (let s = 0; s < 10; s++) {
    const d = Math.abs(mem32[БАЗА_ОТКЛ + s]);
    if (d > maxD) { maxD = d; maxS = s; }
  }

  if (applyMeasure) {
    // Плавная коррекция коэффициентов (без раскачки) + реальная аппаратная мера энергосбережения
    for (let u = 0; u < 100; u++) {
      const wOff = БАЗА_ВЕСА + u * 256;
      for (let i = 0; i < 16; i++) {
        const diff = mem32[БАЗА_ЭТАЛОН + u * 16 + i] - mem32[БАЗА_СОСТ + u * 16 + i];
        if (Math.abs(diff) > 15) {
          const idx = wOff + i * 16 + i;
          mem32[idx] = Math.max(52, Math.min(136, mem32[idx] + (diff > 0 ? 1 : -1))); adj++;
        }
      }
    }
    mem32[ОБУЧЕНИЙ]++;
    if (curTel.tempC > 38.5 || curTel.bat < 25 || curTel.jitter > 60) {
      autoMs = 450; // Реальная разгрузка ЦП и батареи смартфона!
      if (window._auto) { clearInterval(window._auto); window._auto = setInterval(() => { computeBSD(1); renderAll(); }, autoMs); }
      log(`[МЕРА ПРИНЯТА] Снижена частота опроса ЦП до ${autoMs}мс для разгрузки, скорректировано ${adj} весов.`);
    } else {
      autoMs = 220;
      log(`[МЕРА ПРИНЯТА] Штатный контур укреплён: мягко выровнено ${adj} кубиков поля (${ИМЕНА[maxS]}).`);
    }
    saveBSD(true);
  } else {
    log(`=== БОРТОВОЙ ДИАГНОЗ (Здоровье ${mem32[БАЗА_ДАТЧ + 9] / 10}% | Сеть: ${netStr}) ===`);
    if (issues.length === 0) log(`Все 10 систем в штатной норме! Макс. рабочее смещение: ${ИМЕНА[maxS]} (Δ=${maxD}).`);
    else issues.forEach(x => log('! ОТКЛОНЕНИЕ: ' + x));
  }
}
function renderAll() {
  const nar = mem32[НАРАБОТКА], pct = Math.min(100, Math.floor((nar * 100) / ПОРОГ));
  const mName = rightMode === 2 ? 'ДИАГНОЗ ОТКЛ.' : (rightMode === 1 ? 'КАРТА ЭТАЛОНА' : 'СРЕЗ Z:' + mem32[СРЕЗ_Z] + '/24');
  const netStr = curTel.net === 2 ? 'WiFi' : (curTel.net === 1 ? 'LTE' : 'ОФЛАЙН');
  const movStr = curTel.mov > 12200 ? 'БЕГ/ШАГ' : 'Покой';

  hud.textContent = `БСД v1.5 ПЗУ#${mem32[СОХРАНЕНИЙ]} | ТАКТ:${mem32[ТАКТ]} | ${mName}\nНОРМА: ${pct}% (${nar} т.) | МЕР: ${mem32[ОБУЧЕНИЙ]} | ЗДОРОВЬЕ: ${mem32[БАЗА_ДАТЧ + 9] / 10}%`;
  if (sensBox) sensBox.textContent = `АКБ:${curTel.bat}% (${curTel.tempC.toFixed(1)}°C, ${curTel.volt}мВ) | ОЗУ своб:${curTel.ramPct}% (${curTel.ramMb}МБ)\nСЕТЬ:${netStr} | ЦП джиттер:${curTel.jitter}мс | ДВИЖ:${movStr} (${(curTel.mov/1000).toFixed(2)}g)`;

  // Левый экран: 10 адресных стержней телефона (краснеет луч, если на стержне есть отклонение)
  ringCtx.fillStyle = '#030507'; ringCtx.fillRect(0, 0, 220, 220);
  for (let s = 0; s < 10; s++) {
    const a = (s / 10) * Math.PI * 2 - Math.PI / 2;
    const dev = Math.abs(mem32[БАЗА_ОТКЛ + s]);
    for (let m = 0; m < 10; m++) {
      let val = 0; const u = s * 10 + m;
      for (let k = 0; k < 16; k++) val += Math.abs(mem32[БАЗА_СОСТ + u * 16 + k]);
      const n = Math.min(255, val >> 4);
      ringCtx.fillStyle = dev > 140 ? `rgb(255, ${Math.max(40, 140 - (dev >> 2))}, 40)`
                        : (pct >= 100 ? `rgb(80, ${130 + (n >> 1)}, 90)` : `rgb(30, ${90 + (n >> 1)}, ${130 + (n >> 1)})`);
      ringCtx.beginPath(); ringCtx.arc(110 + Math.cos(a) * (22 + m * 8.2), 110 + Math.sin(a) * (22 + m * 8.2), 3.6, 0, Math.PI * 2); ringCtx.fill();
    }
  }

  // Правый экран: Режим 2 = Карта отклонений (зелёный=норма, жёлтый=нагрузка, красный=аномалия)
  cubeCtx.fillStyle = '#030507'; cubeCtx.fillRect(0, 0, 220, 220);
  const cell = 220 / 25, zOff = БАЗА_КУБ + mem32[СРЕЗ_Z] * 625;
  for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) {
    if (rightMode === 2) {
      const s = Math.floor((x * 10) / 25), m = Math.floor((y * 10) / 25), u = s * 10 + m;
      let diff = Math.abs(mem32[БАЗА_ОТКЛ + s]) >> 1;
      for (let k = 0; k < 16; k++) diff += Math.abs(mem32[БАЗА_СОСТ + u * 16 + k] - mem32[БАЗА_ЭТАЛОН + u * 16 + k]) >> 4;
      cubeCtx.fillStyle = diff > 130 ? `rgb(235, 55, 45)` : (diff > 55 ? `rgb(230, 185, 40)` : `rgb(20, 135, 75)`);
    } else if (rightMode === 1) {
      const v = mem32[БАЗА_КАРТА + y * 25 + x];
      cubeCtx.fillStyle = v > 120 ? `rgb(${Math.min(255, v)}, ${Math.min(220, (v * 4) >> 2)}, 35)` : `rgb(12, ${45 + v}, 80)`;
    } else {
      const v = Math.min(255, Math.abs(mem32[zOff + y * 25 + x]));
      cubeCtx.fillStyle = v > 2 ? `rgb(0, ${Math.min(255, 55 + v)}, ${v >> 1})` : '#07111a';
    }
    cubeCtx.fillRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1);
  }
}

window.runCmd = (raw) => {
  const c = raw.trim().toUpperCase(); if (!c) return; log(`> ${c}`);
  if (c === 'АВТО') {
    if (!window._auto) { lastTickMs = performance.now(); window._auto = setInterval(() => { computeBSD(1); renderAll(); }, autoMs); log(`Бортовой мониторинг запущен (опрос каждые ${autoMs}мс).`); }
  } else if (c === 'СТОП') { clearInterval(window._auto); window._auto = null; saveBSD(false); renderAll(); }
  else if (c === 'ДИАГНОЗ') { rightMode = 2; computeBSD(1); runDiagnostics(false); renderAll(); }
  else if (c === 'МЕРА') { rightMode = 2; computeBSD(1); runDiagnostics(true); renderAll(); }
  else if (c === 'СТЕРЖНИ') {
    let r = 'Показания 10 стержней БСД (Текущее / Норма):';
    for (let s = 0; s < 10; s++) r += `\n  ${ИМЕНА[s]}: ${mem32[БАЗА_ДАТЧ + s]} / ${mem32[БАЗА_НОРМА + s]} (Δ=${mem32[БАЗА_ОТКЛ + s]})`;
    log(r);
  } else if (c === 'ЭТАЛОН') {
    for (let s = 0; s < 10; s++) mem32[БАЗА_НОРМА + s] = mem32[БАЗА_ДАТЧ + s];
    for (let k = 0; k < 1600; k++) mem32[БАЗА_ЭТАЛОН + k] = mem32[БАЗА_СОСТ + k];
    buildMaps(); saveBSD(false); renderAll();
    log('Текущее состояние всех 10 датчиков телефона принято за чистый ЭТАЛОН!');
  } else if (c === 'КАРТА') { buildMaps(); rightMode = (rightMode === 1) ? 2 : 1; renderAll(); log(rightMode === 1 ? 'Открыта Золотая карта Эталона.' : 'Открыта Карта отклонений БСД.'); }
  else if (c === 'СРЕЗ+') { rightMode = 0; mem32[СРЕЗ_Z] = (mem32[СРЕЗ_Z] + 1) % 25; renderAll(); log(`Томограф Z=${mem32[СРЕЗ_Z]}`); }
  else if (c === 'СОХРАНИТЬ' || c === 'ПЗУ') { saveBSD(false); renderAll(); }
  else if (c === 'СБРОС') { clearInterval(window._auto); window._auto = null; localStorage.removeItem(STORAGE_KEY); mem32.fill(0); initFresh(); computeBSD(1); renderAll(); log('Память БСД сброшена.'); }
  else if (c === 'АВТОР') { log('© 2026 Чиркин Дмитрий Николаевич. Бортовая Система Диагностики «СТОУНХЕНДЖ — КУБ-ИИ».'); }
  else log('Команды БСД: АВТО, СТОП, ДИАГНОЗ, МЕРА, СТЕРЖНИ, ЭТАЛОН, КАРТА, СРЕЗ+, СОХРАНИТЬ, СБРОС, АВТОР');
};
window.sendInp = () => { runCmd(inp.value); inp.value = ''; };

if (loadBSD()) {
  computeBSD(1); renderAll();
  log(`[ПЗУ БСД] Профиль вашего смартфона загружен (Наработка ${mem32[НАРАБОТКА]} т.). Нажмите АВТО или ДИАГНОЗ.`);
} else {
  initFresh(); computeBSD(1); buildMaps(); renderAll();
  log('БСД v1.5 готова! Нажмите АВТО для снятия живой телеметрии АКБ, температуры, ОЗУ, сети и движения.');
}


// === БЛОК КРУГЛОСУТОЧНОЙ КООРДИНАЦИИ И КУБ-СЕТИ (v1.7 © Чиркин Д.Н.) ===
let kubPeerUrl = localStorage.getItem('kub_peer_url') || '';
let lastPcSyncId = 0;
let lastPlanText = 'Штатный режим';

function evaluateCoordination() {
  computeBSD(1);
  renderAll();
  if (typeof AndroidBSD !== 'undefined' && AndroidBSD.readBgSummary) {
    const p = AndroidBSD.readBgSummary().split('|');
    const bgOn = p[0] === '1' ? 'АКТИВНА (24/7)' : 'Остановлена';
    const bgTicks = Number(p[1]) || 0;
    const mins = Number(p[2]) || 1;
    const avgBat = Number(p[3]) || curTel.bat;
    const avgTemp = ((Number(p[4]) || 300) / 10.0).toFixed(1);
    const avgRam = Number(p[5]) || curTel.ramPct;
    const drops = Number(p[6]) || 0;
    const batDelta = Number(p[7]) || 0;
    const svcDec = p[8] || 'Штатный режим';

    const drainPerHour = mins >= 5 && batDelta > 0 ? ((batDelta * 60) / mins).toFixed(1) : '0.8';
    const estHours = (curTel.bat / Math.max(0.5, Number(drainPerHour))).toFixed(1);

    log(`=== СВОДКА КООРДИНАТОРА (Фон: ${bgOn}) ===`);
    log(`Накоплено замеров: ${bgTicks} (${mins} мин.) | Наработка: ${mem32[НАРАБОТКА]} т.`);
    log(`Профиль: АКБ ${avgBat}%, Темп ${avgTemp}°C, ОЗУ ${avgRam}%, Обрывов: ${drops}`);
    log(`Разряд: ~${drainPerHour}%/ч | Резерв хода: ~${estHours} ч.`);

    if (curTel.tempC > 39.0 || Number(avgTemp) > 38.5) {
      lastPlanText = 'РЕШЕНИЕ 1 (Тепловая разгрузка): Щадящий шаг 450мс до остывания ниже 36°C.';
    } else if (curTel.bat < 25) {
      lastPlanText = `РЕШЕНИЕ 2 (Бережливый контур): Заряд ${curTel.bat}% (~${estHours}ч). Только сторож и запись маршрута.`;
    } else if (curTel.net === 0 || drops > 3) {
      lastPlanText = `РЕШЕНИЕ 3 (Автономный кэш): Провалов сети ${drops}. Запись пакетов в ПЗУ до Wi-Fi.`;
    } else if (curTel.mov > 12200) {
      lastPlanText = 'РЕШЕНИЕ 4 (Беговой контур): Движение активно! Плотный контроль шага S7.';
    } else {
      lastPlanText = `РЕШЕНИЕ 5 (Оптимальное окно): Резерв ~${estHours}ч, нагрев ${curTel.tempC.toFixed(1)}°C. Полная синхронизация с ПК!`;
    }
    log('>>> ' + lastPlanText);
    log('Шторка 24/7: ' + svcDec);
  } else {
    log('Режим ПК: ожидание/приём живой телеметрии от телефона по КУБ-СЕТИ...');
  }
}

async function syncKubNet() {
  const isPhone = (typeof AndroidBSD !== 'undefined');
  if (isPhone && kubPeerUrl) {
    try {
      const rods = Array.from(mem32.slice(БАЗА_ТЕКУЩ, БАЗА_ТЕКУЩ + 10));
      const norms = Array.from(mem32.slice(БАЗА_ЭТАЛОН, БАЗА_ЭТАЛОН + 10));
      const payload = {
        ts: Date.now(),
        ticks: mem32[ТАКТЫ],
        work: mem32[НАРАБОТКА],
        health: mem32[ЗДОРОВЬЕ],
        fixes: mem32[МЕРЫ_СЧЕТ],
        tel: curTel,
        rods: rods,
        norms: norms,
        plan: lastPlanText
      };
      await fetch(kubPeerUrl + '/kub_sync', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
      });
    } catch (e) {}
  } else if (!isPhone && location.protocol.startsWith('http')) {
    try {
      const r = await fetch('/kub_sync');
      const j = await r.json();
      if (j.connected && j.data && j.last_sync !== lastPcSyncId) {
        lastPcSyncId = j.last_sync;
        const d = j.data;
        curTel = d.tel || curTel;
        mem32[ТАКТЫ] = d.ticks || mem32[ТАКТЫ];
        mem32[НАРАБОТКА] = d.work || mem32[НАРАБОТКА];
        mem32[ЗДОРОВЬЕ] = d.health || mem32[ЗДОРОВЬЕ];
        mem32[МЕРЫ_СЧЕТ] = d.fixes || mem32[МЕРЫ_СЧЕТ];
        if (d.rods) for (let i = 0; i < 10; i++) mem32[БАЗА_ТЕКУЩ + i] = d.rods[i];
        if (d.norms) for (let i = 0; i < 10; i++) mem32[БАЗА_ЭТАЛОН + i] = d.norms[i];
        renderAll();
        if (lastPcSyncId === 1 || lastPcSyncId % 10 === 0) {
          log(`[КУБ-СЕТЬ ПК] Связь с телефоном АКТИВНА (пакет #${lastPcSyncId}, АКБ ${curTel.bat}%, ${curTel.tempC.toFixed(1)}°C)`);
          if (d.plan) log(`>>> Смартфон: ${d.plan}`);
        }
      }
    } catch (e) {}
  }
}

const _baseRunCmd = runCmd;
function dispatchKubCmd(raw) {
  if (!raw) return;
  const clean = raw.trim();
  const c = clean.toUpperCase();
  if (!c) return;

  if (c === 'РЕШЕНИЕ') {
    log('> РЕШЕНИЕ');
    evaluateCoordination();
  } else if (c === 'ФОН' || c === 'ФОН 24/7') {
    log('> ФОН 24/7');
    if (typeof AndroidBSD !== 'undefined' && AndroidBSD.toggleService) {
      log(AndroidBSD.toggleService(true));
      evaluateCoordination();
    } else log('Фоновая служба работает на стороне Android APK.');
  } else if (c === 'СТОПФОН') {
    log('> СТОПФОН');
    if (typeof AndroidBSD !== 'undefined' && AndroidBSD.toggleService) {
      log(AndroidBSD.toggleService(false));
    }
  } else if (c.startsWith('СЕТЬ')) {
    log('> ' + clean);
    let addr = clean.slice(4).trim();
    if (!addr) {
      addr = prompt('Введите IP:ПОРТ компьютера (например 192.168.1.50:8080):', kubPeerUrl.replace('http://', '')) || '';
    }
    if (addr) {
      if (!addr.startsWith('http')) addr = 'http://' + addr;
      kubPeerUrl = addr.replace(/\/$/, '');
      localStorage.setItem('kub_peer_url', kubPeerUrl);
      log('Узел ПК задан: ' + kubPeerUrl + ' — начинаю синхронизацию КУБ-СЕТЬ!');
      syncKubNet();
    } else {
      log('Текущий узел ПК: ' + (kubPeerUrl || 'не задан. Пример: СЕТЬ 192.168.1.10:8080'));
    }
  } else {
    _baseRunCmd(clean);
  }
}

window.runCmd = dispatchKubCmd;
runCmd = dispatchKubCmd;

function bindConsoleControls() {
  const inp = document.getElementById('cmd') || document.querySelector('input');
  const allBtns = Array.from(document.querySelectorAll('button'));
  const sendBtn = document.getElementById('sendBtn') || allBtns.find(b => b.textContent.trim().toUpperCase() === 'ПУСК');

  if (inp) {
    const newInp = inp.cloneNode(true);
    inp.parentNode.replaceChild(newInp, inp);
    newInp.placeholder = 'СЕТЬ 192.168.x.x:8080, РЕШЕНИЕ, ДИАГНОЗ, СТЕРЖНИ...';
    newInp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const v = newInp.value;
        newInp.value = '';
        dispatchKubCmd(v);
      }
    });
    if (sendBtn) {
      const newBtn = sendBtn.cloneNode(true);
      sendBtn.parentNode.replaceChild(newBtn, sendBtn);
      newBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const v = newInp.value;
        newInp.value = '';
        dispatchKubCmd(v);
      });
    }
  }

  // Перепривязываем верхние кнопки и добавляем кнопку СЕТЬ ПК
  document.querySelectorAll('button[onclick]').forEach(b => {
    const oc = b.getAttribute('onclick') || '';
    const m = oc.match(/runCmd\(['"]([^'"]+)['"]\)/);
    if (m) {
      b.removeAttribute('onclick');
      b.addEventListener('click', () => dispatchKubCmd(m[1]));
    }
  });

  const bar = document.querySelector('.btns') || (allBtns[0] && allBtns[0].parentNode);
  if (bar && !Array.from(bar.querySelectorAll('button')).some(b => b.textContent.includes('СЕТЬ'))) {
    const netBtn = document.createElement('button');
    netBtn.textContent = 'СЕТЬ ПК';
    netBtn.style.borderColor = '#00e5ff';
    netBtn.style.color = '#00e5ff';
    netBtn.addEventListener('click', () => dispatchKubCmd('СЕТЬ'));
    bar.insertBefore(netBtn, bar.firstChild);
  }
}

setTimeout(() => {
  bindConsoleControls();
  if (!window._auto) dispatchKubCmd('АВТО');
  evaluateCoordination();
  setInterval(syncKubNet, 2000);
}, 350);
