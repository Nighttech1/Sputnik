/**
 * Загружает @mintplex-labs/piper-tts-web через jsdelivr (esm.sh вызывает fs.readFile в браузере).
 * wasmPaths на jsdelivr — cdnjs возвращает 404 для onnxruntime-web.
 * numThreads=1 — без crossOriginIsolated многопоточность не работает, используем однопоточный режим.
 */
const ONNX_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/';
const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';

window._piperTtsSession = null;

window.piperTtsReady = (async function () {
  try {
    const ortModule = await import('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/+esm');
    const ort = ortModule.default || ortModule;
    if (ort && ort.env && ort.env.wasm) ort.env.wasm.numThreads = 1;
    const tts = await import('https://cdn.jsdelivr.net/npm/@mintplex-labs/piper-tts-web@1.0.4/+esm');
    window.piperTts = tts;
    return tts;
  } catch (e) {
    console.error('[Piper TTS] Failed to load:', e);
    window.piperTts = null;
    throw e;
  }
})();

window._piperTtsCurrentAudio = null;
window._piperTtsPitch = 1.0;
window._piperTtsRate = 1.0;

/** Воспроизвести Blob (WAV) с применением pitch и rate через Web Audio API. */
window.piperTtsPlayBlob = function (blob) {
  const pitch = (window._piperTtsPitch != null ? Number(window._piperTtsPitch) : 1.0);
  const rate = (window._piperTtsRate != null ? Number(window._piperTtsRate) : 1.0);
  const useEffects = (pitch !== 1.0 || rate !== 1.0);

  if (!useEffects) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      window._piperTtsCurrentAudio = audio;
      audio.onended = function () {
        window._piperTtsCurrentAudio = null;
        URL.revokeObjectURL(url);
        resolve();
      };
      audio.onerror = function (e) {
        URL.revokeObjectURL(url);
        reject(e);
      };
      audio.play().catch(reject);
    });
  }

  return (async function () {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);
    source.detune.value = (pitch - 1) * 1200;
    source.playbackRate.value = rate;
    window._piperTtsCurrentSource = source;
    source.start(0);
    return new Promise(function (resolve) {
      source.onended = function () {
        window._piperTtsCurrentSource = null;
        ctx.close();
        resolve();
      };
    });
  })();
};

/** Разбить текст на чанки ~35 символов — первый голос за ~2 сек, паузы минимальны. */
function _chunkText(str, maxLen) {
  maxLen = maxLen || 35;
  const parts = str.split(/(?<=[.!?]\s+)/);
  const chunks = [];
  let buf = '';
  for (const p of parts) {
    if (buf.length + p.length <= maxLen) {
      buf += p;
    } else {
      if (buf) chunks.push(buf.trim());
      if (p.length <= maxLen) {
        buf = p;
      } else {
        for (let i = 0; i < p.length; i += maxLen) chunks.push(p.slice(i, i + maxLen).trim());
        buf = '';
      }
    }
  }
  if (buf.trim()) chunks.push(buf.trim());
  return chunks.filter(Boolean).length ? chunks.filter(Boolean) : [str];
}

/** Синтез и воспроизведение текста голосом Irina. Крупные чанки (~400 символов) — минимум пауз. */
window.piperTtsSpeak = async function () {
  const str = (window._piperTtsText != null ? String(window._piperTtsText) : '').trim();
  if (!str) throw new Error('Piper TTS: empty text');
  const tts = await window.piperTtsReady;
  if (!tts || !tts.TtsSession) throw new Error('Piper TTS not loaded');
  if (!window._piperTtsSession) {
    window._piperTtsSession = await tts.TtsSession.create({
      voiceId: 'ru_RU-irina-medium',
      wasmPaths: {
        onnxWasm: ONNX_BASE,
        piperData: WASM_BASE + '.data',
        piperWasm: WASM_BASE + '.wasm'
      }
    });
  }
  const chunks = _chunkText(str, 400);
  let nextWavPromise = null;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const wav = nextWavPromise ? await nextWavPromise : await window._piperTtsSession.predict(chunk);
    nextWavPromise = chunks[i + 1] ? window._piperTtsSession.predict(chunks[i + 1]) : null;
    await window.piperTtsPlayBlob(wav);
  }
};

/** Предзагрузка TtsSession (вызывать при открытии AI Core). */
window.piperTtsWarmup = async function () {
  const tts = await window.piperTtsReady;
  if (!tts || !tts.TtsSession) return;
  if (window._piperTtsSession) return;
  window._piperTtsSession = await tts.TtsSession.create({
    voiceId: 'ru_RU-irina-medium',
    wasmPaths: {
      onnxWasm: ONNX_BASE,
      piperData: WASM_BASE + '.data',
      piperWasm: WASM_BASE + '.wasm'
    }
  });
};

/** Остановить воспроизведение. */
window.piperTtsStop = function () {
  if (window._piperTtsCurrentAudio) {
    window._piperTtsCurrentAudio.pause();
    window._piperTtsCurrentAudio = null;
  }
  if (window._piperTtsCurrentSource) {
    try { window._piperTtsCurrentSource.stop(); } catch (_) {}
    window._piperTtsCurrentSource = null;
  }
};
