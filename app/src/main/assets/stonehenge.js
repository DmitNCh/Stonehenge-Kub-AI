// © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
// Среда ЛЕКСИКОН, визуализатор 10 стержней и срезов Куба 25x25x25
const hud = document.getElementById('hud');
const term = document.getElementById('term');
const inp = document.getElementById('inp');
const ringCtx = document.getElementById('ringCanvas').getContext('2d');
const cubeCtx = document.getElementById('cubeCanvas').getContext('2d');

function log(msg) {
  term.textContent += '\n' + msg;
  term.scrollTop = term.scrollHeight;
}

if (!window.crossOriginIsolated) {
  hud.textContent = 'ОШИБКА: Нет crossOriginIsolated (COOP/COEP)! SharedArrayBuffer заблокирован.';
  log('ВНИМАНИЕ: Запускайте через APK или скрипт запускатора ПК с заголовками COOP/COEP.');
} else {
  const wasmMem = new WebAssembly.Memory({ initial: 512, maximum: 512, shared: true }); // 32 МБ
  const mem32 = new Int32Array(wasmMem.buffer);
  const СТАТ = 16, ШАГОВ = 17, ТАКТ = 18, СРЕЗ_Z = 19, ЭНЕРГИЯ = 20, ПУЛЬС = 21, ИМП = 22;
  const БАЗА_СОСТ = 4096, БАЗА_КУБ = 65536;

  const worker = new Worker('worker_stonehenge.js');
  worker.postMessage({ mem: wasmMem });

  worker.onmessage = () => {
    Atomics.store(mem32, СТАТ, 0);
    renderAll();
    const t = Atomics.load(mem32, ТАКТ);
    const e = Atomics.load(mem32, ЭНЕРГИЯ);
    const z = Atomics.load(mem32, СРЕЗ_Z);
    log(`[ТАКТ ${t}] Энергия кольца: ${e} | Активный срез Z=${z}`);
  };

  function stepStonehenge(count) {
    if (Atomics.load(mem32, СТАТ) !== 0) return;
    Atomics.store(mem32, ШАГОВ, count);
    Atomics.store(mem32, СТАТ, 1);
    Atomics.notify(mem32, СТАТ, 1);
  }

  function renderAll() {
    const t = Atomics.load(mem32, ТАКТ);
    const e = Atomics.load(mem32, ЭНЕРГИЯ);
    const z = Atomics.load(mem32, СРЕЗ_Z);
    const p = Atomics.load(mem32, ПУЛЬС);
    hud.textContent = `СТОУНХЕНДЖ 32МБ | ТАКТ: ${t} | Z: ${z}/24 | ЭНЕРГИЯ: ${e} | ПУЛЬС: ${p}`;

    // Отрисовка радара: 10 стержней x 10 каскадов ИИ
    ringCtx.fillStyle = '#030507';
    ringCtx.fillRect(0, 0, 220, 220);
    const cx = 110, cy = 110;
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
        ringCtx.fillStyle = `rgb(${norm >> 2}, ${80 + (norm >> 1)}, ${120 + (norm >> 1)})`;
        ringCtx.beginPath();
        ringCtx.arc(x, y, 3.2, 0, Math.PI * 2);
        ringCtx.fill();
      }
    }

    // Отрисовка среза Z решётки Куба 25x25
    cubeCtx.fillStyle = '#030507';
    cubeCtx.fillRect(0, 0, 220, 220);
    const cell = 220 / 25;
    const zOff = БАЗА_КУБ + z * 625;
    for (let y = 0; y < 25; y++) {
      for (let x = 0; x < 25; x++) {
        const v = Math.min(255, Math.abs(mem32[zOff + y * 25 + x]));
        cubeCtx.fillStyle = v > 4 ? `rgb(0, ${Math.min(255, 40 + v)}, ${v >> 1})` : '#071018';
        cubeCtx.fillRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1);
      }
    }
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
      const nextZ = (Atomics.load(mem32, СРЕЗ_Z) + 1) % 25;
      Atomics.store(mem32, СРЕЗ_Z, nextZ);
      renderAll();
      log(`Срез Куба переключён на Z = ${nextZ}`);
    } else if (cmd === 'ИМПУЛЬС') {
      Atomics.store(mem32, ИМП, 600);
      stepStonehenge(1);
      log('Подан фазовый импульс +600 во все 10 стержней.');
    } else if (cmd === 'КОЛЬЦО') {
      let rep = 'Сводка 10 стержней: ';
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

  setInterval(renderAll, 500);
  log('Память SharedArrayBuffer 32 МБ (512 стр.) выделена. 10 Стержней × 10 ИИ и Куб 25×25×25 готовы.');
  stepStonehenge(1);
}
