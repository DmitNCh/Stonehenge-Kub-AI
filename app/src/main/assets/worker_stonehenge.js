// © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
// Вычислитель СТОУНХЕНДЖ — КУБ-ИИ: 10 Стержней x 10 Матричных ИИ + Куб 25x25x25
self.onmessage = ({ data }) => {
  const mem32 = new Int32Array(data.mem.buffer);
  const СТАТ = 16, ШАГОВ = 17, ТАКТ = 18, СРЕЗ_Z = 19, ЭНЕРГИЯ = 20, ПУЛЬС = 21, ИМП = 22;

  const БАЗА_СОСТ = 4096;   // [100 * 16] текущие векторы 100 ИИ
  const БАЗА_СЛЕД = 8192;   // [100 * 16] буфер следующего шага
  const БАЗА_ВЕСА = 16384;  // [100 * 256] матрицы весов 100 ИИ
  const БАЗА_КУБ  = 65536;  // [25 * 25 * 25 = 15625] трёхмерная решётка Куба

  for (let u = 0; u !== 100; u++) {
    const wOff = БАЗА_ВЕСА + u * 256;
    for (let k = 0; k !== 256; k++) {
      const diag = ((k % 17) === 0) ? 96 : 0;
      const wave = (((u * 7 + k * 13) % 19) - 9) * 3;
      mem32[wOff + k] = diag + wave;
    }
    mem32[БАЗА_СОСТ + u * 16 + (u % 16)] = 120 + (u * 5);
  }

  while (true) {
    while (Atomics.load(mem32, СТАТ) === 0) {
      Atomics.wait(mem32, СТАТ, 0, 50);
      Atomics.add(mem32, ПУЛЬС, 1);
    }

    const cmd = Atomics.load(mem32, СТАТ);
    if (cmd === 1) {
      Atomics.store(mem32, СТАТ, 2);
      const loops = Math.max(1, Atomics.load(mem32, ШАГОВ));

      if (Atomics.load(mem32, ИМП) !== 0) {
        const power = Atomics.exchange(mem32, ИМП, 0);
        for (let s = 0; s !== 10; s++) {
          mem32[БАЗА_СОСТ + (s * 10) * 16] += power;
        }
      }

      for (let step = 0; step !== loops; step++) {
        let totalEnergy = 0;
        const t = Atomics.load(mem32, ТАКТ) + 1;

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

            // Проекция витка в трёхмерную решётку Куба 25x25x25
            const z = (s * 2 + m + t) % 25;
            const x = (s * 2 + (m % 5) + 2) % 25;
            const y = (m * 2 + (s % 5) + 2) % 25;
            const cIdx = БАЗА_КУБ + z * 625 + y * 25 + x;
            mem32[cIdx] = ((mem32[cIdx] * 3) >> 2) + (nodeEnergy >> 4);
          }
        }

        // Фиксация нового слоя состояния 100 матричных ИИ и затухание Куба
        for (let k = 0; k !== 1600; k++) {
          mem32[БАЗА_СОСТ + k] = mem32[БАЗА_СЛЕД + k];
        }
        for (let c = 0; c !== 15625; c++) {
          mem32[БАЗА_КУБ + c] = (mem32[БАЗА_КУБ + c] * 15) >> 4;
        }

        Atomics.store(mem32, ЭНЕРГИЯ, totalEnergy);
        Atomics.store(mem32, ТАКТ, t);
      }

      Atomics.store(mem32, СТАТ, 3);
      self.postMessage({ done: true });
    }
  }
};
