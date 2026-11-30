import { useCallback, useRef } from "react";
import type { PlateSource } from "./types";

// 试听只做现象演示：每个源用正交双振荡器合成 cos(ωt+φ)，
// 同频两源在叠加节点中自然产生相干相长/相消，异频源形成拍频与加厚背景层。
export function usePlateAudio() {
  const ctxRef = useRef<AudioContext | null>(null);
  const stopTimer = useRef<number | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const oscsRef = useRef<OscillatorNode[]>([]);

  const stop = useCallback(() => {
    if (stopTimer.current !== null) window.clearTimeout(stopTimer.current);
    stopTimer.current = null;
    const oscs = oscsRef.current;
    const master = masterRef.current;
    oscsRef.current = [];
    masterRef.current = null;
    if (master) {
      const ctx = master.context;
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
      } catch {
        /* noop */
      }
      window.setTimeout(() => {
        try {
          master.disconnect();
        } catch {
          /* noop */
        }
      }, 180);
    }
    for (const o of oscs) {
      try {
        o.stop();
      } catch {
        /* noop */
      }
    }
  }, []);

  const play = useCallback(
    (sources: PlateSource[], seconds = 2.4) => {
      stop();
      const ctx = (ctxRef.current ??= new AudioContext());
      void ctx.resume();
      const master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);
      masterRef.current = master;
      const t0 = ctx.currentTime + 0.06;
      master.gain.exponentialRampToValueAtTime(0.45, t0 + 0.2);
      const oscs: OscillatorNode[] = [];
      for (const s of sources) {
        const g = ctx.createGain();
        g.gain.value = 0.3 * s.level;
        // I 路：sin(ωt)·cosφ；Q 路：sin(ωt+π/2)·sinφ = cos(ωt)·sinφ
        const iOsc = ctx.createOscillator();
        iOsc.type = "sine";
        iOsc.frequency.value = s.freq;
        const qOsc = ctx.createOscillator();
        qOsc.type = "sine";
        qOsc.frequency.value = s.freq;
        const iGain = ctx.createGain();
        iGain.gain.value = Math.cos(s.phase);
        const qGain = ctx.createGain();
        qGain.gain.value = Math.sin(s.phase);
        const qShift = ctx.createDelay(1);
        qShift.delayTime.value = 1 / (4 * s.freq);
        iOsc.connect(iGain).connect(g);
        qOsc.connect(qShift).connect(qGain).connect(g);
        g.connect(master);
        iOsc.start(t0);
        qOsc.start(t0);
        iOsc.stop(t0 + seconds + 0.1);
        qOsc.stop(t0 + seconds + 0.1);
        oscs.push(iOsc, qOsc);
      }
      oscsRef.current = oscs;
      master.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
      stopTimer.current = window.setTimeout(stop, seconds * 1000 + 140);
    },
    [stop],
  );

  return { play, stop };
}
