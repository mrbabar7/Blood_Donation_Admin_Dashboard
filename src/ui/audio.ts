// Small WebRTC / audio helpers for the call screens.

export type Quality = "good" | "fair" | "poor" | "unknown";

/** Round-trip time + packet loss -> a label an agent can act on. */
export function rateQuality(m: { rttMs: number | null; lossPct: number | null }): Quality {
  if (m.rttMs === null && m.lossPct === null) return "unknown";
  const rtt = m.rttMs ?? 0, loss = m.lossPct ?? 0;
  if (rtt < 150 && loss < 2) return "good";
  if (rtt < 300 && loss < 6) return "fair";
  return "poor";
}

export const QUALITY_LABEL: Record<Quality, string> = { good: "Good connection", fair: "Fair connection", poor: "Poor connection", unknown: "Measuring…" };
export const QUALITY_COLOR: Record<Quality, string> = { good: "var(--success)", fair: "var(--amber)", poor: "var(--crimson)", unknown: "var(--text-faint)" };

/** Reads RTT (ms) and inbound audio packet loss (%) from a peer connection. Returns nulls when unavailable. */
export async function readCallStats(pc: RTCPeerConnection): Promise<{ rttMs: number | null; lossPct: number | null }> {
  let rttMs: number | null = null, lost = 0, received = 0, sawInbound = false;
  try {
    const report = await pc.getStats();
    report.forEach((r: any) => {
      if (r.type === "candidate-pair" && (r.nominated || r.selected) && typeof r.currentRoundTripTime === "number") rttMs = Math.round(r.currentRoundTripTime * 1000);
      if (r.type === "inbound-rtp" && (r.kind === "audio" || r.mediaType === "audio")) { sawInbound = true; lost += r.packetsLost || 0; received += r.packetsReceived || 0; }
    });
  } catch { /* stats unsupported */ }
  const total = lost + received;
  return { rttMs, lossPct: sawInbound && total > 0 ? Math.round((lost / total) * 1000) / 10 : null };
}

/** Root-mean-square level (0..1) of 8-bit time-domain samples. Silence (128) = 0. */
export function rmsLevel(samples: ArrayLike<number>): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) { const v = (samples[i] - 128) / 128; sum += v * v; }
  return Math.min(1, Math.sqrt(sum / samples.length) * 2.2); // slight gain so normal speech fills the meter
}

/** Live microphone level meter. Calls onLevel(0..1) ~12x/second. Returns a stop function. */
export function startLevelMeter(stream: MediaStream, onLevel: (level: number) => void): () => void {
  let ctx: AudioContext | null = null, timer: number | undefined;
  try {
    const AC = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext;
    ctx = new AC();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    timer = window.setInterval(() => { analyser.getByteTimeDomainData(buf); onLevel(rmsLevel(buf)); }, 80);
  } catch { /* no Web Audio — the meter simply stays empty */ }
  return () => { if (timer) window.clearInterval(timer); try { ctx?.close(); } catch { /* already closed */ } };
}
