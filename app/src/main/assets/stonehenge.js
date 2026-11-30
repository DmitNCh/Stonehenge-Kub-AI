// © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
// СТОУНХЕНДЖ — КУБ-ИИ v1.3: Автонаработка Эталона, самообучение и Карта оптимизации

const hud = document.getElementById('hud');
const term = document.getElementById('term');
const inp = document.getElementById('inp');
const ringCtx = document.getElementById('ringCanvas').getContext('2d');
const cubeCtx = document.getElementById('cubeCanvas').getContext('2d');

function log(msg) {
  term.textContent += '\n' + msg;
  if (term.textContent.length > 12000) term.textContent = term.textContent.slice(-9000);
  term.scrollTop = term.scrollHeight;
}

const ТАКТ = 18, СРЕЗ_Z = 19, ЭНЕРГИЯ = 20, ПУЛЬС = 21, ИМП = 22;
const НАРАБОТКА = 23, КАРТА_ГОТОВА = 24, ОБУЧЕНИЙ = 25;
const ПОРОГ_ЗРЕЛОСТИ = 100; // Порог точной наработки для построения Карты оптимизации

const БАЗА_СОСТ   = 4096;   // [1600] текущие векторы 100 ИИ
const БАЗА_СЛЕД   = 8192;   // [1600] буфер следующего шага
const БАЗА_ЭТАЛОН = 12288;  // [1600] автоматически нарабатываемый Эталон
const БАЗА_ВЕСА   = 16384;  // [25600] матрицы весов 100 ИИ
const БАЗА_КУБ    = 65536;  // [15625] Куб 25x25x25
const БАЗА_КАРТА  = 90000;  // [625] Карта оптимизации 25x25

let wasmMem = null, memModeLabel = '', viewMapMode = false;
try {
  if (window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined') {
    wasmMem = new WebAssembly.Memory({ initial: 512, maximum: 512, shared: true });
    memModeLabel = 'SAB-32МБ';
  } else throw new Error('WASM');
} catch (e) {
  wasmMem = new WebAssembly.Memory({ initial: 512, maximum: 512 });
  memModeLabel = 'WASM-32МБ';
}
const mem32 = new Int32Array(wasmMem.buffer);

// Цифровое авторское клеймо в нулевой странице памяти WASM: Чиркин Д.Н. © 2026
mem32[0] = 0x04270414; mem32[1] = 0x041D00A9; mem32[2] = 2026; mem32[3] = 0x53544847;

for (let u = 0; u !== 100; u++) {
  const wOff = БАЗА_ВЕСА + u * 256;
  for (let k = 0; k !== 256; k++) {
    mem32[wOff + k] = (((k % 17) === 0) ? 96 : 0) + ((((u * 7 + k * 13) % 19) - 9) * 3);
  }
  const seed = 120 + (u * 5);
  mem32[БАЗА_СОСТ + u * 16 + (u % 16)] = seed;
  mem32[БАЗА_ЭТАЛОН + u * 16 + (u % 16)] = seed;
}

function buildOptimizationMap() {
  let peakVal = 0, peakX = 0, peakY = 0;
  for (let y = 0; y !== 25; y++) {
    for (let x = 0; x !== 25; x++) {
      const s = Math.floor((x * 10) / 25), m = Math.floor((y * 10) / 25);
      const u = s * 10 + m, lU = ((s + 9) % 10) * 10 + m, rU = ((s + 1) % 10) * 10 + m;
      let refPower = 0, drift = 0, zCol = 0;
      for (let k = 0; k !== 16; k++) {
        const r = Math.abs(mem32[БАЗА_ЭТАЛОН + u * 16 + k]);
        const avg = (Math.abs(mem32[БАЗА_ЭТАЛОН + lU * 16 + k]) + Math.abs(mem32[БАЗА_ЭТАЛОН + rU * 16 + k])) >> 1;
        refPower += r; drift += Math.abs(r - avg);
      }
      for (let z = 0; z !== 25; z++) zCol += Math.abs(mem32[БАЗА_КУБ + z * 625 + y * 25 + x]);
      const stab = Math.max(1, 255 - (drift >> 5));
      const score = Math.min(255, (((refPower >> 5) * stab) >> 7) + (zCol >> 7));
      mem32[БАЗА_КАРТА + y * 25 + x] = score;
      if (score > peakVal) { peakVal = score; peakX = x; peakY = y; }
    }
  }
  mem32[КАРТА_ГОТОВА] = 1;
  return { peakVal, peakX, peakY };
}

function trainWeightsToEtalon() {
  let adj = 0;
  for (let u = 0; u !== 100; u++) {
    const wOff = БАЗА_ВЕСА + u * 256;
    for (let i = 0; i !== 16; i++) {
      const diff = mem32[БАЗА_ЭТАЛОН + u * 16 + i] - mem32[БАЗА_СОСТ + u * 16 + i];
      if (Math.abs(diff) > 12) {
        const dIdx = wOff + i * 16 + i;
        mem32[dIdx] = Math.max(48, Math.min(140, mem32[dIdx] + (diff > 0 ? 1 : -1)));
        adj++;
      }
    }
  }
  mem32[ОБУЧЕНИЙ] = mem32[ОБУЧЕНИЙ] + 1;
  return adj;
}

function computeSteps(loops) {
  if (mem32[ИМП] !== 0) {
    const p = mem32[ИМП]; mem32[ИМП] = 0;
    for (let s = 0; s !== 10; s++) mem32[БАЗА_СОСТ + (s * 10) * 16] += p;
  }
  for (let step = 0; step !== loops; step++) {
    let totalEnergy = 0;
    const t = mem32[ТАКТ] + 1;
    for (let s = 0; s !== 10; s++) {
      const lS = (s + 9) % 10, rS = (s + 1) % 10;
      for (let m = 0; m !== 10; m++) {
        const u = s * 10 + m, hU = lS * 10 + ((m + 9) % 10), lU = lS * 10 + m, rU = rS * 10 + m;
        const wOff = БАЗА_ВЕСА + u * 256, outOff = БАЗА_СЛЕД + u * 16, curOff = БАЗА_СОСТ + u * 16;
        let nodeE = 0;
        for (let i = 0; i !== 16; i++) {
          let sum = 0; const row = wOff + i * 16;
          for (let j = 0; j !== 16; j++) sum += mem32[curOff + j] * mem32[row + j];
          const ringV = (mem32[БАЗА_СОСТ + lU * 16 + i] + mem32[БАЗА_СОСТ + rU * 16 + i]) >> 3;
          const helV = (mem32[БАЗА_СОСТ + hU * 16 + ((i + 15) & 15)] * 3) >> 3;
          let nv = ((sum >> 7) >> 1) + ringV + helV;
          nv = nv > 2048 ? 2048 : (nv < -2048 ? -2048 : (Math.abs(nv) < 8 ? 0 : nv));
          mem32[outOff + i] = nv; nodeE += Math.abs(nv);
        }
        totalEnergy += nodeE;
        const cIdx = БАЗА_КУБ + ((s * 2 + m + t) % 25) * 625 + ((m * 2 + (s % 5) + 2) % 25) * 25 + ((s * 2 + (m % 5) + 2) % 25);
        mem32[cIdx] = ((mem32[cIdx] * 3) >> 2) + (nodeE >> 4);
      }
    }
    for (let k = 0; k !== 1600; k++) mem32[БАЗА_СОСТ + k] = mem32[БАЗА_СЛЕД + k];
    for (let c = 0; c !== 15625; c++) mem32[БАЗА_КУБ + c] = (mem32[БАЗА_КУБ + c] * 15) >> 4;

    const deltaE = Math.abs(totalEnergy - (mem32[ЭНЕРГИЯ] || totalEnergy));
    if (totalEnergy > 50000 && deltaE < (totalEnergy >> 4)) {
      for (let k = 0; k !== 1600; k++) mem32[БАЗА_ЭТАЛОН + k] = ((mem32[БАЗА_ЭТАЛОН + k] * 15) + mem32[БАЗА_СОСТ + k]) >> 4;
      mem32[НАРАБОТКА] = mem32[НАРАБОТКА] + 1;
      if (mem32[НАРАБОТКА] >= ПОРОГ_ЗРЕЛОСТИ && (mem32[НАРАБОТКА] % 25 === 0)) {
        trainWeightsToEtalon();
        const res = buildOptimizationMap();
        if (mem32[НАРАБОТКА] === ПОРОГ_ЗРЕЛОСТИ) {
          viewMapMode = true;
          log(`[АВТО-ЭТАЛОН 100%] Набрана точная наработка (${ПОРОГ_ЗРЕЛОСТИ} т.)! Открыта Карта оптимизации (пик КПД=${res.peakVal} в [${res.peakX},${res.peakY}]).`);
        }
      }
    }
    mem32[ЭНЕРГИЯ] = totalEnergy; mem32[ТАКТ] = t; mem32[ПУЛЬС] = mem32[ПУЛЬС] + 1;
  }
}

function renderAll() {
  const nar = mem32[НАРАБОТКА], pct = Math.min(100, Math.floor((nar * 100) / ПОРОГ_ЗРЕЛОСТИ));
  hud.textContent = `v1.3 [${memModeLabel}] | ТАКТ: ${mem32[ТАКТ]} | ${viewMapMode ? 'КАРТА ОПТИМ.' : 'СРЕЗ Z:' + mem32[СРЕЗ_Z] + '/24'}\nЭТАЛОН: ${pct}% (${nar} т.) | ОБУЧЕНИЙ: ${mem32[ОБУЧЕНИЙ]} | ЭНЕРГИЯ: ${mem32[ЭНЕРГИЯ]}`;
  ringCtx.fillStyle = '#030507'; ringCtx.fillRect(0, 0, 220, 220);
  ringCtx.strokeStyle = pct >= 100 ? '#4d4117' : '#0d2636';
  for (let m = 0; m < 10; m += 3) { ringCtx.beginPath(); ringCtx.arc(110, 110, 22 + m * 8.2, 0, Math.PI * 2); ringCtx.stroke(); }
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
  for (let y = 0; y < 25; y++) {
    for (let x = 0; x < 25; x++) {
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
}

window.runCmd = (raw) => {
  const cmd = raw.trim().toUpperCase(); if (!cmd) return; log(`> ${cmd}`);
  if (cmd === 'ВИТОК') { computeSteps(1); renderAll(); log(`[ТАКТ ${mem32[ТАКТ]}] Наработка: ${mem32[НАРАБОТКА]} т. | Энергия: ${mem32[ЭНЕРГИЯ]}`); }
  else if (cmd === 'СПИРАЛЬ') { computeSteps(10); renderAll(); log(`[ТАКТ ${mem32[ТАКТ]}] +10 тактов | Наработка: ${mem32[НАРАБОТКА]} т.`); }
  else if (cmd === 'СРЕЗ+') { viewMapMode = false; mem32[СРЕЗ_Z] = (mem32[СРЕЗ_Z] + 1) % 25; renderAll(); log(`Открыт срез Куба Z = ${mem32[СРЕЗ_Z]}`); }
  else if (cmd === 'ЭТАЛОН') {
    let refS = 0; for (let k = 0; k < 1600; k++) { mem32[БАЗА_ЭТАЛОН + k] = ((mem32[БАЗА_ЭТАЛОН + k] * 3) + mem32[БАЗА_СОСТ + k]) >> 2; refS += Math.abs(mem32[БАЗА_ЭТАЛОН + k]); }
    log(`Эталон закреплён! Точная наработка: ${mem32[НАРАБОТКА]} тактов, суммарный вес Эталона=${refS}.`);
  } else if (cmd === 'ОБУЧИТЬ') {
    const adj = trainWeightsToEtalon(), res = buildOptimizationMap(); renderAll();
    log(`Обучение #${mem32[ОБУЧЕНИЙ]}: подстроено ${adj} связей к Эталону. Пик КПД=${res.peakVal} в [${res.peakX},${res.peakY}].`);
  } else if (cmd === 'КАРТА') {
    const res = buildOptimizationMap(); viewMapMode = !viewMapMode; renderAll();
    log(viewMapMode ? `КАРТА ОПТИМИЗАЦИИ 25×25 (наработка ${mem32[НАРАБОТКА]} т.): золотые зоны — высший КПД (пик=${res.peakVal} в [${res.peakX},${res.peakY}]).` : `Возврат к срезу Z = ${mem32[СРЕЗ_Z]}.`);
  } else if (cmd === 'ИМПУЛЬС') { mem32[ИМП] = 600; computeSteps(1); renderAll(); log('Подан созидательный импульс +600.'); }
  else if (cmd === 'КОЛЬЦО') {
    let r = 'Эталон стержней: '; for (let s = 0; s < 10; s++) { let sm = 0; for (let m = 0; m < 10; m++) sm += Math.abs(mem32[БАЗА_ЭТАЛОН + (s * 10 + m) * 16]); r += `S${s}=${sm} `; } log(r);
  } else if (cmd === 'АВТОР') { log('АВТОРСКОЕ ПРАВО (стр. 0 WASM): © 2026 Чиркин Дмитрий Николаевич. СТОУНХЕНДЖ — КУБ-ИИ, КУБкод, ЛЕКСИКОН.'); }
  else if (cmd === 'АВТО') { if (!window._auto) { window._auto = setInterval(() => { computeSteps(1); renderAll(); }, 140); log('Автоход включён: идёт автоматическая наработка Эталона (100 тактов -> Карта оптимизации).'); } }
  else if (cmd === 'СТОП') { clearInterval(window._auto); window._auto = null; log(`Останов на такте ${mem32[ТАКТ]}. Наработка: ${mem32[НАРАБОТКА]} т.`); }
  else if (cmd === 'СЛОВА') { log('Слова ЛЕКСИКОН: ВИТОК, СПИРАЛЬ, АВТО, СТОП, СРЕЗ+, ЭТАЛОН, ОБУЧИТЬ, КАРТА, ИМПУЛЬС, КОЛЬЦО, АВТОР'); }
  else log('Введите СЛОВА для списка команд.');
};

window.sendInp = () => { runCmd(inp.value); inp.value = ''; };
log(`Память 32 МБ [${memModeLabel}] активна. Цифровое клеймо автора проверено.`);
log('Нажмите АВТО: машина сама накопит 100 точных тактов Эталона и откроет Карту оптимизации!');
computeSteps(1); renderAll();
