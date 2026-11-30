// © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
// Универсальное ядро СТОУНХЕНДЖ — КУБ-ИИ v1.2:
// Режим 1 (ПК / Chrome COOP+COEP): SharedArrayBuffer 32 МБ + Web Worker Atomics
// Режим 2 (Android APK WebView): Прямая линейная память WebAssembly 32 МБ (512 страниц) без блокировок!

const hud = document.getElementById('hud');
const term = document.getElementById('term');
const inp = document.getElementById('inp');
const ringCtx = document.getElementById('ringCanvas').getContext('2d');
const cubeCtx = document.getElementById('cubeCanvas').getContext('2d');

function log(msg) {
  term.textContent += '\n' + msg;
  term.scrollTop = term.scrollHeight;
}

const СТАТ = 16, ШАГОВ = 17, ТАКТ = 18, СРЕЗ_Z = 19, ЭНЕРГИЯ = 20, ПУЛЬС = 21, ИМП = 22;
const БАЗА_СОСТ = 4096;   // [100 * 16] текущие векторы 100 ИИ
const БАЗА_СЛЕД = 8192;   // [100 * 16] буфер следующего шага
const БАЗА_ВЕСА = 16384;  // [100 * 256] матрицы весов 100 ИИ
const БАЗА_КУБ  = 65536;  // [25 * 25 * 25 = 15625] трёхмерная решётка Куба

let wasmMem = null;
let mem32 = null;
let useSharedWorker = false;
let worker = null;
let memModeLabel = '';

// Выделение 32 МБ (512 страниц WebAssembly): пробуем SAB, при запрете Android WebView — прямая WASM-память 32 МБ
try {
  if (window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined') {
    wasmMem = new WebAssembly.Memory({ initial: 512, maximum: 512, shared: true });
    mem32 = new Int32Array(wasmMem.buffer);
    useSharedWorker = true;
    memModeLabel = 'SAB-32МБ';
  } else {
    throw new Error('WebView SAB policy');
  }
} catch (e) {
  wasmMem = new WebAssembly.Memory({ initial: 512, maximum: 512 });
  mem32 = new Int32Array(wasmMem.buffer);
  useSharedWorker = false;
  memModeLabel = 'WASM-32МБ (APK)';
}

// Инициализация 100 матриц ИИ (идентичный детерминированный закон бит-в-бит)
function initWeights(m) {
  for (let u = 0; u !== 100; u++) {
    const wOff = БАЗА_ВЕСА + u * 256;
    for (let k = 0; k !== 256; k++) {
      const diag = ((k % 17) === 0) ? 96 : 0;
      const wave = (((u * 7 + k * 13) % 19) - 9) * 3;
      m[wOff + k] = diag + wave;
    }
    m[БАЗА_СОСТ + u * 16 + (u % 16)] = 120 + (u * 5);
  }
}

// Прямой синхронный вычислитель эпох для режима Android APK WebView
function computeDirectSteps(loops) {
  if (mem32[ИМП] !== 0) {
    const power = mem32[ИМП];
    mem32[ИМП] = 0;
    for (let s = 0; s !== 10; s++) {
      mem32[БАЗА_СОСТ + (s * 10) * 16] += power;
    }
  }

  for (let step = 0; step !== loops; step++) {
    let totalEnergy = 0;
    const t = mem32[ТАКТ] + 1;

    for (let s = 0; s !== 10; s++) {
      const leftS = (s + 9) % 10;
      const rightS = (s + 1) % 10;

      for (let m = 0; m !== 10; m++) {
        const u = s * 10 + m;
        const prevHelixU = leftS * 10 + ((m + 9) % 10);
        const leftRingU  = leftS * 10 + m;
        const rightRingU = rightS * 10 + m;

        const wOff = БАЗА_ВЕСА + u * 256;
        const outOff = БАЗА_СЛЕД + u * 16;
        const curOff = БАЗА_СОСТ + u * 16;

        let nodeEnergy = 0;
        for (let i = 0; i !== 16; i++) {
          let sum = 0;
          const rowOff = wOff + i * 16;
          for (let j = 0; j !== 16; j++) {
            sum += mem32[curOff + j] * mem32[rowOff + j];
          }
          const localVal = sum >> 7;
          const ringVal = (mem32[БАЗА_СОСТ + leftRingU * 16 + i] + mem32[БАЗА_СОСТ + rightRingU * 16 + i]) >> 3;
          const helixVal = (mem32[БАЗА_СОСТ + prevHelixU * 16 + ((i + 15) & 15)] * 3) >> 3;

          let nextVal = (localVal >> 1) + ringVal + helixVal;
          if (nextVal > 2048) nextVal = 2048;
          if (nextVal < -2048) nextVal = -2048;
          if (Math.abs(nextVal) < 8) nextVal = 0;

          mem32[outOff + i] = nextVal;
          nodeEnergy += Math.abs(nextVal);
        }

        totalEnergy += nodeEnergy;

        const z = (s * 2 + m + t) % 25;
        const x = (s * 2 + (m % 5) + 2) % 25;
        const y = (m * 2 + (s % 5) + 2) % 25;
        const cIdx = БАЗА_КУБ + z * 625 + y * 25 + x;
        mem32[cIdx] = ((mem32[cIdx] * 3) >> 2) + (nodeEnergy >> 4);
      }
    }

    for (let k = 0; k !== 1600; k++) {
      mem32[БАЗА_СОСТ + k] = mem32[БАЗА_СЛЕД + k];
    }
    for (let c = 0; c !== 15625; c++) {
      mem32[БАЗА_КУБ + c] = (mem32[БАЗА_КУБ + c] * 15) >> 4;
    }

    mem32[ЭНЕРГИЯ] = totalEnergy;
    mem32[ТАКТ] = t;
    mem32[ПУЛЬС] = mem32[ПУЛЬС] + 1;
  }
}

function renderAll() {
  const t = mem32[ТАКТ];
  const e = mem32[ЭНЕРГИЯ];
  const z = mem32[СРЕЗ_Z];
  const p = mem32[ПУЛЬС];
  hud.textContent = `v1.2 [${memModeLabel}] | ТАКТ: ${t} | Z: ${z}/24 | ЭНЕРГИЯ: ${e} | ПУЛЬС: ${p}`;

  // Левый холст: Радар 10 стержней x 10 каскадов Матричного ИИ
  ringCtx.fillStyle = '#030507';
  ringCtx.fillRect(0, 0, 220, 220);
  const cx = 110, cy = 110;

  // Кольцевые линии связи
  ringCtx.strokeStyle = '#0d2636';
  ringCtx.lineWidth = 1;
  for (let m = 0; m < 10; m += 3) {
    ringCtx.beginPath();
    ringCtx.arc(cx, cy, 22 + m * 8.2, 0, Math.PI * 2);
    ringCtx.stroke();
  }

  for (let s = 0; s < 10; s++) {
    const angle = (s / 10) * Math.PI * 2 - Math.PI / 2;
    for (let m = 0; m < 10; m++) {
      const r = 22 + m * 8.2;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      const u = s * 10 + m;
      let val = 0;
      for (let k = 0; k < 16; k++) val += Math.abs(mem32[БАЗА_СОСТ + u * 16 + k]);
      const norm = Math.min(255, val >> 4);
      ringCtx.fillStyle = `rgb(${norm >> 2}, ${70 + Math.min(185, norm)}, ${100 + (norm >> 1)})`;
      ringCtx.beginPath();
      ringCtx.arc(x, y, 3.5, 0, Math.PI * 2);
      ringCtx.fill();
    }
  }

  // Правый холст: Срез Z решётки Куба 25x25
  cubeCtx.fillStyle = '#030507';
  cubeCtx.fillRect(0, 0, 220, 220);
  const cell = 220 / 25;
  const zOff = БАЗА_КУБ + z * 625;
  for (let y = 0; y < 25; y++) {
    for (let x = 0; x < 25; x++) {
      const v = Math.min(255, Math.abs(mem32[zOff + y * 25 + x]));
      cubeCtx.fillStyle = v > 2 ? `rgb(0, ${Math.min(255, 55 + v)}, ${v >> 1})` : '#07111a';
      cubeCtx.fillRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1);
    }
  }
}

function stepStonehenge(count) {
  if (useSharedWorker) {
    if (Atomics.load(mem32, СТАТ) !== 0) return;
    Atomics.store(mem32, ШАГОВ, count);
    Atomics.store(mem32, СТАТ, 1);
    Atomics.notify(mem32, СТАТ, 1);
  } else {
    computeDirectSteps(count);
    renderAll();
    log(`[ТАКТ ${mem32[ТАКТ]}] Энергия кольца: ${mem32[ЭНЕРГИЯ]} | Срез Z=${mem32[СРЕЗ_Z]}`);
  }
}

if (useSharedWorker) {
  worker = new Worker('worker_stonehenge.js');
  worker.postMessage({ mem: wasmMem });
  worker.onmessage = () => {
    Atomics.store(mem32, СТАТ, 0);
    renderAll();
    log(`[ТАКТ ${Atomics.load(mem32, ТАКТ)}] Энергия кольца: ${Atomics.load(mem32, ЭНЕРГИЯ)} | Срез Z=${Atomics.load(mem32, СРЕЗ_Z)}`);
  };
} else {
  initWeights(mem32);
}

window.runCmd = (raw) => {
  const cmd = raw.trim().toUpperCase();
  if (!cmd) return;
  log(`> ${cmd}`);
  if (cmd === 'ВИТОК') {
    stepStonehenge(1);
  } else if (cmd === 'СПИРАЛЬ') {
    stepStonehenge(10);
  } else if (cmd === 'СРЕЗ+') {
    mem32[СРЕЗ_Z] = (mem32[СРЕЗ_Z] + 1) % 25;
    renderAll();
    log(`Срез Куба переключён на Z = ${mem32[СРЕЗ_Z]}`);
  } else if (cmd === 'ИМПУЛЬС') {
    mem32[ИМП] = 600;
    stepStonehenge(1);
    log('Подан фазовый импульс +600 во все 10 стержней.');
  } else if (cmd === 'КОЛЬЦО') {
    let rep = 'Стержни S0..S9: ';
    for (let s = 0; s < 10; s++) {
      let sum = 0;
      for (let m = 0; m < 10; m++) sum += Math.abs(mem32[БАЗА_СОСТ + (s * 10 + m) * 16]);
      rep += `S${s}=${sum} `;
    }
    log(rep);
  } else if (cmd === 'СЛОВА') {
    log('Словарь ЛЕКСИКОН: ВИТОК, СПИРАЛЬ, СРЕЗ+, ИМПУЛЬС, КОЛЬЦО, АВТО, СТОП, СЛОВА');
  } else if (cmd === 'АВТО') {
    if (!window._autoTimer) {
      window._autoTimer = setInterval(() => stepStonehenge(1), 180);
      log('Запущен непрерывный витковый ход.');
    }
  } else if (cmd === 'СТОП') {
    clearInterval(window._autoTimer);
    window._autoTimer = null;
    log('Непрерывный ход остановлен.');
  } else {
    log('Неизвестное слово. Введите СЛОВА для справки.');
  }
};

window.sendInp = () => {
  runCmd(inp.value);
  inp.value = '';
};

setInterval(() => {
  if (!useSharedWorker) mem32[ПУЛЬС] = mem32[ПУЛЬС] + 1;
  renderAll();
}, 500);

log(`Арена памяти 32 МБ (512 страниц WASM) активна [${memModeLabel}].`);
log('10 Стержней × 10 Матричных ИИ + Куб 25×25×25 запущены!');
stepStonehenge(1);
