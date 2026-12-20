import type { BeatAudioClip } from "./geminiTts";
import { audioBufferToWavBlob } from "./webAudioSynth";

export interface ActiveMicSession {
  stop: () => Promise<BeatAudioClip>;
  cancel: () => void;
}

/**
 * Starts browser microphone recording for a teacher's live voiceover on a single beat.
 * When stopped, decodes the recorded audio and normalizes it into a standard 48kHz PCM WAV
 * BeatAudioClip so it works seamlessly with live preview, IndexedDB, WebCodecs MP4, and FFmpeg.
 */
export async function startBeatMicRecording(beatId: string): Promise<ActiveMicSession> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("이 브라우저는 마이크 녹음(MediaDevices API)을 지원하지 않습니다.");
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : MediaRecorder.isTypeSupported("audio/mp4")
      ? "audio/mp4"
      : "";

  const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  recorder.start(100);

  const stopStream = () => {
    stream.getTracks().forEach((t) => t.stop());
  };

  return {
    cancel() {
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // ignore
      }
      stopStream();
    },
    stop() {
      return new Promise<BeatAudioClip>((resolve, reject) => {
        recorder.onstop = async () => {
          stopStream();
          try {
            const rawBlob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
            const rawBuf = await rawBlob.arrayBuffer();
            const AudioCtx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            const ctx = new AudioCtx({ sampleRate: 48000 });
            try {
              const decoded = await ctx.decodeAudioData(rawBuf.slice(0));
              const wavBlob = audioBufferToWavBlob(decoded);
              const wavBuf = await wavBlob.arrayBuffer();
              const blobUrl = URL.createObjectURL(wavBlob);
              resolve({
                beatId,
                blobUrl,
                arrayBuffer: wavBuf,
                durationSec: decoded.duration,
                mimeType: "audio/wav",
                provider: "mic",
              });
            } finally {
              await ctx.close();
            }
          } catch (err) {
            reject(new Error(`녹음 오디오 변환 실패: ${(err as Error).message}`));
          }
        };
        recorder.onerror = () => {
          stopStream();
          reject(new Error("마이크 녹음 중 오류가 발생했습니다."));
        };
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      });
    },
  };
}
