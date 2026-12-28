import { Capacitor } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { audioCues } from '../engine/audio';

export type Look = 'posters' | 'night' | 'day';
export interface Settings { look: Look; voice: boolean; sound: boolean; here: string[]; last: string; spots: Record<string, [number, number]> }
const KEY = 'lumo.settings.v2';
const base: Settings = { look: 'posters', voice: true, sound: true, here: [], last: '', spots: {} };
export const settings: Settings = (() => { try { return { ...base, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...base }; } })();
export function keep(p: Partial<Settings>) { Object.assign(settings, p); try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* storage off */ } }

// Android apps have no browser speech, so the phone's own voice is used there.
export function say(text: string) {
  if (!settings.voice) return;
  if (Capacitor.isNativePlatform()) { void TextToSpeech.stop().catch(() => {}).then(() => text ? TextToSpeech.speak({ text, lang: 'en-GB', rate: 1.1 }) : undefined).catch(() => {}); return; }
  try { speechSynthesis.cancel(); if (!text) return; const u = new SpeechSynthesisUtterance(text); u.lang = 'en-GB'; u.rate = 1.12; speechSynthesis.speak(u); } catch { /* no voice here */ }
}
audioCues.speak = (text: string, on: boolean) => { if (on) say(text); };
