function createAudioMeter(onAmplitude, count = 19) {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!onAmplitude || !AudioContext || !navigator.mediaDevices?.getUserMedia || reducedMotion.matches)
    return { start() {}, stop() {} };

  let current = null;

  function stop() {
    if (!current) return;
    const meter = current;
    current = null;
    cancelAnimationFrame(meter.frame);
    meter.stream?.getTracks().forEach(track => track.stop());
    meter.context?.close().catch(() => {});
    onAmplitude(null);
  }

  async function start() {
    stop();
    const meter = {};
    current = meter;
    try {
      // Recognition requests its own permission. The meter only starts after that session
      // begins, and it avoids another prompt when Permissions API exposes a prompt state.
      const permission = await navigator.permissions?.query({ name: 'microphone' }).catch(() => null);
      if (current !== meter || (permission && permission.state !== 'granted')) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (current !== meter) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      meter.stream = stream;
      const context = new AudioContext();
      meter.context = context;
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.76;
      analyser.minDecibels = -80;
      analyser.maxDecibels = -18;
      context.createMediaStreamSource(stream).connect(analyser);
      await context.resume();
      if (current !== meter) return;
      const samples = new Float32Array(analyser.fftSize);
      const frequency = new Uint8Array(analyser.frequencyBinCount);
      const bars = new Float32Array(count);
      let updated = 0;
      const nyquist = context.sampleRate / 2;
      const lowerBin = Math.max(1, Math.floor(100 / nyquist * frequency.length));
      const upperBin = Math.min(frequency.length, Math.floor(5000 / nyquist * frequency.length));

      function sample(time) {
        if (current !== meter) return;
        meter.frame = requestAnimationFrame(sample);
        if (time - updated < 50) return;
        updated = time;
        analyser.getFloatTimeDomainData(samples);
        analyser.getByteFrequencyData(frequency);
        const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
        const level = Math.max(0, Math.min(1, (rms - 0.008) * 8));
        for (let bar = 0; bar < bars.length; bar++) {
          const bin = Math.min(upperBin - 1, Math.round(lowerBin * (upperBin / lowerBin) ** (bar / bars.length)));
          bars[bar] = Math.min(1, frequency[bin] / 255 * (0.35 + level));
        }
        onAmplitude({ bars, level });
      }

      meter.frame = requestAnimationFrame(sample);
    } catch {
      if (current === meter) stop();
    }
  }

  return { start, stop };
}

export function setupVoice({ note, mic, state, status, onActiveChange, onTranscript, onPhaseChange, onAmplitude }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    mic.disabled = true;
    state.textContent = 'Voice unavailable in this browser';
    status.textContent = 'You can type your journal note.';
    return;
  }

  const recognition = new Recognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = 'en-IN';
  const originalReadOnly = note.readOnly;
  let phase = 'idle';
  let original = '';
  let transcript = '';
  let failed = false;
  let timeout;
  const meter = createAudioMeter(onAmplitude);

  function setPhase(next) {
    clearTimeout(timeout);
    phase = next;
    mic.setAttribute('aria-pressed', String(next === 'listening' || next === 'stopping'));
    mic.setAttribute('aria-label', next === 'idle' ? 'Start microphone' : 'Stop microphone');
    state.textContent = {
      idle: 'Tap to speak',
      starting: 'Waiting for microphone…',
      listening: 'Listening…',
      stopping: 'Finishing transcription…'
    }[next];
    note.readOnly = next === 'idle' ? originalReadOnly : true;
    onActiveChange?.(next !== 'idle');
    onPhaseChange?.(next, failed);
    if (next !== 'listening') meter.stop();
  }

  function publishTranscript(active, final) {
    onTranscript?.({ text: transcript, active, final });
  }

  function writeTranscript() {
    const combined = [original, transcript].filter(Boolean).join(' ');
    note.value = combined.slice(0, note.maxLength > 0 ? note.maxLength : 4000);
  }

  function finish() {
    if (phase !== 'idle') return;
    writeTranscript();
    publishTranscript(false, true);
  }

  function resetAfterFailure(message) {
    failed = true;
    setPhase('idle');
    status.textContent = message;
    finish();
  }

  function stop(cancel = false) {
    setPhase('stopping');
    try {
      timeout = setTimeout(() => resetAfterFailure('Transcription ended. Review any words captured or try again.'), 3000);
      if (cancel && typeof recognition.abort === 'function') recognition.abort();
      else recognition.stop();
    } catch {
      resetAfterFailure('The microphone stopped. Review any words captured or try again.');
    }
  }

  mic.onclick = () => {
    if (phase === 'listening' || phase === 'starting') {
      stop(phase === 'starting');
      return;
    }
    if (phase !== 'idle') return;
    original = note.value.trim();
    transcript = '';
    status.textContent = '';
    failed = false;
    setPhase('starting');
    publishTranscript(true, false);
    try {
      timeout = setTimeout(() => {
        resetAfterFailure('The microphone did not start. Check the browser permission prompt or type your note.');
        try { recognition.abort?.(); } catch {}
      }, 10000);
      recognition.start();
    } catch {
      resetAfterFailure('The microphone could not start. Try again or type your note.');
    }
  };

  recognition.onstart = () => {
    if (phase !== 'starting') return;
    setPhase('listening');
    meter.start();
  };
  recognition.onresult = event => {
    if (phase !== 'listening' && phase !== 'stopping') return;
    transcript = Array.from(event.results, result => result[0]?.transcript?.trim()).filter(Boolean).join(' ');
    writeTranscript();
    publishTranscript(true, Array.from(event.results).every(result => result.isFinal === true));
    if (note.maxLength > 0 && note.value.length === note.maxLength && phase === 'listening') {
      status.textContent = 'Your note reached the character limit.';
      stop();
    }
  };
  recognition.onerror = event => {
    if (phase === 'idle' || event.error === 'aborted') return;
    failed = true;
    status.textContent = {
      'not-allowed': 'Microphone permission is needed for voice. You can type your note.',
      'audio-capture': 'No microphone was found. You can type your note.',
      'no-speech': 'No speech was detected. Try again or type your note.'
    }[event.error] || 'Voice transcription is unavailable. You can type your note.';
    setPhase('stopping');
    timeout = setTimeout(() => resetAfterFailure(status.textContent), 3000);
  };
  recognition.onend = () => {
    if (phase === 'idle') return;
    setPhase('idle');
    finish();
    if (!failed && transcript && !status.textContent) status.textContent = 'Transcript added. Edit it or review your entries.';
  };

  window.addEventListener('pagehide', () => {
    meter.stop();
    if (phase !== 'idle') {
      try { recognition.abort?.(); } catch {}
    }
  });

  return { stop: () => {
    if (phase === 'listening' || phase === 'starting') stop(phase === 'starting');
  } };
}

export function speakText(text) {
  if (!text?.trim() || !('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return false;
  window.speechSynthesis.cancel();
  const speech = new window.SpeechSynthesisUtterance(text.trim());
  speech.lang = 'en-IN';
  speech.rate = 0.94;
  const voice = window.speechSynthesis.getVoices?.().find(candidate => candidate.lang.toLowerCase() === 'en-in');
  if (voice) speech.voice = voice;
  try {
    window.speechSynthesis.speak(speech);
    return true;
  } catch {
    return false;
  }
}
