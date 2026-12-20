import type { BgmPreset, ExplainerStoryboard, SfxType } from "./sceneSchema";
import type { BeatAudioClip } from "./geminiTts";

/**
 * Procedural Web Audio Foley & Ambient BGM synthesizer mirroring
 * doorlessai/explainer-video's core/audio/synth_audio.py, with
 * dynamic voice sidechain ducking (-9dB) and live preview BGM playback.
 */

export interface DuckWindow {
  start: number;
  end: number;
}

export function computeVoiceDuckWindows(
  storyboard: ExplainerStoryboard,
  voiceClips: Record<string, BeatAudioClip>
): DuckWindow[] {
  const windows: DuckWindow[] = [];
  for (const beat of storyboard.beats) {
    const clip = voiceClips[beat.id];
    if (!clip) continue;
    const start = Math.max(0, beat.startSec + 0.08);
    const end = Math.min(storyboard.totalDurationSec, start + Math.max(0.4, clip.durationSec));
    if (end > start) {
      windows.push({ start, end });
    }
  }
  return windows;
}

export function scheduleSfxOnContext(
  ctx: BaseAudioContext,
  destination: AudioNode,
  type: SfxType,
  whenSec: number,
  gainAmount = 0.28
): void {
  const t = Math.max(ctx.currentTime, whenSec);
  const master = ctx.createGain();
  master.gain.setValueAtTime(gainAmount, t);
  master.connect(destination);

  switch (type) {
    case "pop":
    case "chime": {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type === "chime" ? "triangle" : "sine";
      const f0 = type === "chime" ? 880 : 340;
      const f1 = type === "chime" ? 1320 : 620;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + (type === "chime" ? 0.22 : 0.08));
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.9, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + (type === "chime" ? 0.42 : 0.14));
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.45);
      break;
    }

    case "stamp":
    case "sub_drop": {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(type === "stamp" ? 150 : 120, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + (type === "stamp" ? 0.22 : 0.55));
      g.gain.setValueAtTime(1.0, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (type === "stamp" ? 0.28 : 0.62));
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.65);
      break;
    }

    case "radar_ping": {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1046, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.65, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.5);
      break;
    }

    case "keystroke": {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(1600, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.03);
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.05);
      break;
    }

    case "riser": {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(240, t);
      filter.frequency.exponentialRampToValueAtTime(2600, t + 0.7);
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.72);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.45, t + 0.62);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
      osc.connect(filter).connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.8);
      break;
    }

    case "marker":
    case "whoosh":
    default: {
      const dur = type === "marker" ? 0.24 : 0.34;
      const sampleCount = Math.floor(ctx.sampleRate * dur);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = type === "marker" ? 3.5 : 1.4;
      filter.frequency.setValueAtTime(type === "marker" ? 1800 : 320, t);
      filter.frequency.exponentialRampToValueAtTime(type === "marker" ? 3600 : 1900, t + dur * 0.55);
      filter.frequency.exponentialRampToValueAtTime(420, t + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.75, t + dur * 0.3);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);

      noise.connect(filter).connect(g).connect(master);
      noise.start(t);
      noise.stop(t + dur + 0.02);
      break;
    }
  }
}

const BGM_CHORDS: Record<BgmPreset, number[][]> = {
  editorial_pulse: [
    [220.0, 261.63, 329.63],
    [174.61, 220.0, 261.63],
    [196.0, 246.94, 293.66],
    [164.81, 196.0, 246.94],
  ],
  minimal_pad: [
    [196.0, 246.94, 293.66],
    [174.61, 220.0, 261.63],
    [146.83, 220.0, 261.63],
    [164.81, 246.94, 293.66],
  ],
  cyber_grid: [
    [146.83, 220.0, 261.63],
    [130.81, 196.0, 246.94],
    [116.54, 174.61, 220.0],
    [130.81, 196.0, 261.63],
  ],
  docu_drone: [
    [110.0, 164.81, 220.0],
    [98.0, 146.83, 196.0],
    [110.0, 164.81, 246.94],
    [123.47, 164.81, 220.0],
  ],
  bento_warm: [
    [261.63, 329.63, 392.0],
    [220.0, 261.63, 329.63],
    [174.61, 220.0, 261.63],
    [196.0, 246.94, 293.66],
  ],
  finance_drive: [
    [164.81, 196.0, 246.94],
    [146.83, 220.0, 293.66],
    [130.81, 196.0, 261.63],
    [146.83, 220.0, 261.63],
  ],
};

function scheduleAmbientBgm(
  ctx: BaseAudioContext,
  destination: AudioNode,
  preset: BgmPreset,
  durationSec: number,
  duckWindows: DuckWindow[] = []
): void {
  const chords = BGM_CHORDS[preset] || BGM_CHORDS.editorial_pulse;
  const barDur = 3.2;
  const fullGain = 0.115;
  const duckedGain = 0.04; // ~ -9dB sidechain ducking under narration

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.001, 0);
  masterGain.gain.linearRampToValueAtTime(fullGain, Math.min(0.6, durationSec * 0.18));
  masterGain.gain.setValueAtTime(fullGain, Math.max(0.6, durationSec - 1.0));
  masterGain.gain.linearRampToValueAtTime(0.001, durationSec);

  const duckNode = ctx.createGain();
  duckNode.gain.setValueAtTime(1.0, 0);
  const duckRatio = duckedGain / fullGain;
  for (const w of duckWindows) {
    const attackStart = Math.max(0, w.start - 0.12);
    const attackEnd = Math.min(durationSec, w.start + 0.06);
    const releaseStart = Math.min(durationSec, w.end);
    const releaseEnd = Math.min(durationSec, w.end + 0.32);
    duckNode.gain.setValueAtTime(1.0, attackStart);
    duckNode.gain.linearRampToValueAtTime(duckRatio, attackEnd);
    duckNode.gain.setValueAtTime(duckRatio, releaseStart);
    duckNode.gain.linearRampToValueAtTime(1.0, releaseEnd);
  }

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = preset === "cyber_grid" ? 1150 : 760;
  masterGain.connect(duckNode).connect(filter).connect(destination);

  for (let start = 0, barIdx = 0; start < durationSec; start += barDur, barIdx++) {
    const chord = chords[barIdx % chords.length];
    const segEnd = Math.min(durationSec, start + barDur);
    for (const freq of chord) {
      const osc = ctx.createOscillator();
      osc.type = preset === "cyber_grid" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, start);
      env.gain.linearRampToValueAtTime(0.32, start + 0.35);
      env.gain.setValueAtTime(0.28, Math.max(start + 0.4, segEnd - 0.35));
      env.gain.linearRampToValueAtTime(0.001, segEnd);
      osc.connect(env).connect(masterGain);
      osc.start(start);
      osc.stop(segEnd + 0.05);
    }
  }
}

export interface LiveBgmHandle {
  stop: () => void;
  setDucked: (ducked: boolean) => void;
}

/**
 * Starts a gentle looping ambient BGM bed on a live AudioContext during preview playback.
 */
export function startLivePreviewBgm(
  ctx: AudioContext,
  preset: BgmPreset,
  initialDucked = false
): LiveBgmHandle {
  const chords = BGM_CHORDS[preset] || BGM_CHORDS.editorial_pulse;
  const master = ctx.createGain();
  const fullGain = 0.085;
  const duckedGain = 0.032;
  master.gain.setValueAtTime(0.001, ctx.currentTime);
  master.gain.linearRampToValueAtTime(initialDucked ? duckedGain : fullGain, ctx.currentTime + 0.35);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = preset === "cyber_grid" ? 1080 : 720;
  master.connect(filter).connect(ctx.destination);

  let stopped = false;
  let barIdx = 0;
  let timerId = 0;
  const activeOscs = new Set<OscillatorNode>();

  const playNextBar = () => {
    if (stopped) return;
    const now = ctx.currentTime;
    const barDur = 3.2;
    const chord = chords[barIdx % chords.length];
    barIdx++;

    for (const freq of chord) {
      const osc = ctx.createOscillator();
      osc.type = preset === "cyber_grid" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.32, now + 0.4);
      env.gain.setValueAtTime(0.28, now + barDur - 0.4);
      env.gain.linearRampToValueAtTime(0.001, now + barDur);
      osc.connect(env).connect(master);
      osc.start(now);
      osc.stop(now + barDur + 0.05);
      activeOscs.add(osc);
      osc.onended = () => activeOscs.delete(osc);
    }

    timerId = window.setTimeout(playNextBar, (barDur - 0.08) * 1000);
  };

  playNextBar();

  return {
    setDucked(ducked: boolean) {
      if (stopped) return;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(ducked ? duckedGain : fullGain, now + 0.18);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(timerId);
      const now = ctx.currentTime;
      try {
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(master.gain.value, now);
        master.gain.linearRampToValueAtTime(0.0001, now + 0.12);
      } catch {
        // ignore closed context
      }
      setTimeout(() => {
        activeOscs.forEach((osc) => {
          try {
            osc.stop();
          } catch {
            // ignore
          }
        });
        activeOscs.clear();
        try {
          master.disconnect();
          filter.disconnect();
        } catch {
          // ignore
        }
      }, 150);
    },
  };
}

/**
 * Renders a complete stereo AudioBuffer (narration + dynamic sidechain-ducked BGM + Foley SFX)
 * offline in the browser for direct export or synced playback.
 */
export async function renderMixedAudioTrack(params: {
  storyboard: ExplainerStoryboard;
  voiceClips: Record<string, BeatAudioClip>;
  includeBgm?: boolean;
  includeSfx?: boolean;
  sampleRate?: number;
}): Promise<AudioBuffer> {
  const sampleRate = params.sampleRate || 48000;
  const totalSec = Math.max(1, params.storyboard.totalDurationSec);
  const frameCount = Math.ceil(totalSec * sampleRate);
  const offline = new OfflineAudioContext(2, frameCount, sampleRate);

  const duckWindows = computeVoiceDuckWindows(params.storyboard, params.voiceClips);

  if (params.includeBgm !== false) {
    scheduleAmbientBgm(offline, offline.destination, params.storyboard.bgm, totalSec, duckWindows);
  }

  if (params.includeSfx !== false) {
    for (const beat of params.storyboard.beats) {
      for (const ev of beat.sfx) {
        scheduleSfxOnContext(offline, offline.destination, ev.type, beat.startSec + ev.offsetSec, 0.24);
      }
    }
  }

  for (const beat of params.storyboard.beats) {
    const clip = params.voiceClips[beat.id];
    if (!clip) continue;
    try {
      const decoded = await offline.decodeAudioData(clip.arrayBuffer.slice(0));
      const src = offline.createBufferSource();
      src.buffer = decoded;
      const g = offline.createGain();
      g.gain.value = 1.0;
      src.connect(g).connect(offline.destination);
      src.start(beat.startSec + 0.12);
    } catch {
      // Skip malformed clip gracefully
    }
  }

  return offline.startRendering();
}

/**
 * Encodes an AudioBuffer into a standard 16-bit PCM WAV Blob (48kHz stereo).
 */
export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const blockAlign = (numChannels * bitDepth) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = buffer.length * blockAlign;
  const wav = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wav);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  const channels = Array.from({ length: numChannels }, (_, i) => buffer.getChannelData(i));
  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([wav], { type: "audio/wav" });
}
