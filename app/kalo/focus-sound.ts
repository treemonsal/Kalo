"use client";

import { readStored } from "./storage";

/**
 * Quiet sound for the focus timer, synthesised on the device: no files, no streams, nothing to license.
 * Rain is filtered noise. The music is a slow four-chord loop with a soft beat; its melody is drawn anew for every bar.
 */
export type Soundscape = "off" | "rain" | "music";
export const FOCUS_SOUND_KEY = "kalo-focus-sound";
export const soundscapeOf = (value: string | null): Soundscape => value === "rain" || value === "music" ? value : "off";

const BEAT = 60 / 72;
export const BAR = BEAT * 4;
const midi = (note: number) => 440 * 2 ** ((note - 69) / 12);
const chords = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]];
const scale = [72, 74, 76, 79, 81];

function noise(context: BaseAudioContext, seconds: number) {
  const buffer = context.createBuffer(1, Math.floor(context.sampleRate * seconds), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function tone(context: BaseAudioContext, out: AudioNode, frequency: number, at: number, length: number, peak: number, type: OscillatorType = "sine") {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(peak, at + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  oscillator.connect(gain).connect(out);
  oscillator.start(at);
  oscillator.stop(at + length + 0.05);
}

function hit(context: BaseAudioContext, out: AudioNode, buffer: AudioBuffer, at: number, length: number, peak: number, cut: number) {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  source.buffer = buffer;
  filter.type = "bandpass";
  filter.frequency.value = cut;
  gain.gain.setValueAtTime(peak, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(out);
  source.start(at, Math.random());
  source.stop(at + length + 0.02);
}

/** One bar of music from `at` on. */
export function playBar(context: BaseAudioContext, out: AudioNode, buffer: AudioBuffer, bar: number, at: number) {
  const chord = chords[bar % chords.length];
  chord.forEach((note, i) => {
    tone(context, out, midi(note), at + i * 0.018, BEAT * 3.4, 0.1);
    tone(context, out, midi(note + 12), at + i * 0.018, BEAT * 1.4, 0.018, "triangle");
    if (i) tone(context, out, midi(note), at + BEAT * 2.5 + i * 0.012, BEAT * 1.4, 0.05);
  });
  tone(context, out, midi(chord[0] - 12), at, BEAT * 1.8, 0.2);
  tone(context, out, midi(chord[0] - 12), at + BEAT * 2.5, BEAT * 1.2, 0.13);
  for (const beat of [0, 2]) {
    const kick = context.createOscillator();
    const gain = context.createGain();
    const start = at + beat * BEAT;
    kick.frequency.setValueAtTime(110, start);
    kick.frequency.exponentialRampToValueAtTime(42, start + 0.12);
    gain.gain.setValueAtTime(0.32, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
    kick.connect(gain).connect(out);
    kick.start(start);
    kick.stop(start + 0.26);
  }
  for (const beat of [1, 3]) hit(context, out, buffer, at + beat * BEAT, 0.16, 0.16, 1800);
  // The off-beats sit a little late, which makes the pulse relaxed instead of mechanical.
  for (let i = 0; i < 8; i += 1) hit(context, out, buffer, at + i * BEAT / 2 + (i % 2 ? 0.05 : 0), 0.04, i % 2 ? 0.03 : 0.05, 7000);
  if (bar % 8 >= 2) for (const beat of [0.5, 1.5, 2, 3, 3.5]) if (Math.random() < 0.42)
    tone(context, out, midi(scale[Math.floor(Math.random() * scale.length)]), at + beat * BEAT, BEAT * 1.5, 0.05, "triangle");
}

export function playRain(context: BaseAudioContext, out: AudioNode, at: number) {
  const buffer = noise(context, 4);
  const sources = ([["lowpass", 650, 0.5], ["bandpass", 2400, 0.1]] as const).map(([type, frequency, volume], i) => {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = i ? 1 : 0.8;
    filter.type = type;
    filter.frequency.value = frequency;
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(out);
    source.start(at, i * 1.7);
    return source;
  });
  return () => sources.forEach(source => source.stop());
}

/** Everything goes through one soft low-pass, so nothing in it ever draws attention. */
export function output(context: BaseAudioContext) {
  const master = context.createGain();
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 3200;
  master.connect(filter).connect(context.destination);
  return master;
}

/** A finger only counts as a user action once it lifts, a mouse and a key at once. */
const WAKING = ["pointerdown", "pointerup", "touchend", "keydown"] as const;
let context: AudioContext | null = null;
let stopCurrent: (() => void) | null = null;
let playing: Soundscape = "off";
const wake = () => { if (context && context.state !== "running" && context.state !== "closed") void context.resume().catch(() => undefined); };

/** Switches the sound. Called from the tap itself, because browsers only allow sound after one. */
export function setSoundscape(sound: Soundscape) {
  if (typeof window === "undefined" || sound === playing) return;
  playing = sound;
  stopCurrent?.();
  stopCurrent = null;
  if (sound === "off") return;
  try {
    context ??= new AudioContext();
    wake();
    // After a reload with a running timer there was no tap yet; the next one starts the sound.
    for (const type of WAKING) window.addEventListener(type, wake);
    const current = context;
    const master = output(current);
    const start = current.currentTime + 0.08;
    master.gain.setValueAtTime(0, start);
    master.gain.linearRampToValueAtTime(0.9, start + 1.6);
    let stopSource: () => void;
    if (sound === "rain") stopSource = playRain(current, master, start);
    else {
      const buffer = noise(current, 2);
      let bar = 0;
      let next = start;
      // Always two bars ahead, so a throttled background tab leaves no gap.
      const fill = () => {
        if (next < current.currentTime) next = current.currentTime + 0.1;
        while (next < current.currentTime + BAR * 2) { playBar(current, master, buffer, bar, next); bar += 1; next += BAR; }
      };
      fill();
      const timer = window.setInterval(fill, 1000);
      stopSource = () => window.clearInterval(timer);
    }
    stopCurrent = () => {
      for (const type of WAKING) window.removeEventListener(type, wake);
      const now = current.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + 0.4);
      window.setTimeout(() => { stopSource(); master.disconnect(); }, 500);
    };
  } catch { playing = "off"; }
}

export const storedSoundscape = () => soundscapeOf(readStored(FOCUS_SOUND_KEY));
