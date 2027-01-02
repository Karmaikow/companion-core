/** Números do monitor de FPS (modo GOD ou `?medir`). Quem mede é o AdaptiveResolution; quem mostra é o ui/FpsMeter. */
import { create } from 'zustand';

export interface PerfSample { fps: number; /** quadro mais demorado da janela (ms) */ worst: number; dpr: number; min: number; max: number; w: number; h: number; high: boolean }
const KEY = 'cc-fps';
const saved = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

/** `?medir` no endereço: mostra mesmo sem ser Administrador */
export const METER_URL = typeof location !== 'undefined' && new URLSearchParams(location.search).has('medir');

export const usePerfMeter = create<{ on: boolean; sample: PerfSample | null; setOn: (on: boolean) => void }>((set) => ({
  on: METER_URL || saved(), sample: null,
  setOn: (on) => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* ok */ } set({ on, sample: null }); },
}));
