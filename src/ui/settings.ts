import { Capacitor } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import type { Sort } from '../domain/find';
import type { Plan } from '../domain/plan';
import type { PodColorId } from '../ble/protocol';
import type { Age } from '../domain/questions';
import { audioCues } from '../engine/audio';

export type Look = 'posters' | 'night' | 'day';
export type Skin = 'studio' | 'telemetry' | 'floorplay' | 'posters';
export const SKINS: [Skin, string][] = [['studio', 'Pulse Studio'], ['telemetry', 'Telemetry'], ['floorplay', 'Floorplay'], ['posters', 'Posters']];
export interface Settings { /** Ages for visitors, on this phone only. */ guestAge: Record<string, Age>; guestColour: Record<string, PodColorId>; /** Who was put in which team by hand. */ team: Record<string, 0 | 1>; look: Look; skin: Skin; /** Optional separate skin for Games tab (empty = same as Train). */ gamesSkin: '' | Skin; voice: boolean; sound: boolean; mute: boolean; here: string[]; last: string; tab: 'Train' | 'Games' | 'History' | 'Settings'; at: Record<string, string>; have: number; sort: Partial<Record<'Train' | 'Games', Sort>>; fair: boolean; plans: Plan[]; spots: Record<string, [number, number]>; /** How long the room is for a bleep test, in metres. 0 is just run. */ lane?: number; /** How many pods he puts out for one. */ using?: number; /** The pods in the order they last stood for one, start first. */ laid?: string[] }
const KEY = 'lumo.settings.v2';
const base: Settings = { guestAge: {}, guestColour: {}, team: {}, look: 'day', skin: 'studio', gamesSkin: '', voice: true, sound: true, mute: false, here: [], last: '', tab: 'Train', at: {}, have: 4, sort: {}, fair: true, plans: [], spots: {} };
export const settings: Settings = (() => { try { const s = { ...base, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; return s.tab === 'Players' ? { ...s, tab: 'Settings' } : s; } catch { return { ...base }; } })();
export function keep(p: Partial<Settings>) { Object.assign(settings, p); try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* storage off */ } }
export function activeSkin(where: 'Train' | 'Games' | 'History' | 'Settings'): Skin {
  if (where === 'Games' && settings.gamesSkin) return settings.gamesSkin;
  return settings.skin || 'studio';
}
export function lightingOf(look: Look): 'day' | 'night' {
  return look === 'night' ? 'night' : 'day';
}

// Android apps have no browser speech, so the phone's own voice is used there.
export function say(text: string) {
  if (!settings.voice || settings.mute) return;
  if (Capacitor.isNativePlatform()) { void TextToSpeech.stop().catch(() => {}).then(() => text ? TextToSpeech.speak({ text, lang: 'en-GB', rate: 1.1 }) : undefined).catch(() => {}); return; }
  try { speechSynthesis.cancel(); if (!text) return; const u = new SpeechSynthesisUtterance(text); u.lang = 'en-GB'; u.rate = 1.12; speechSynthesis.speak(u); } catch { /* no voice here */ }
}
audioCues.quiet = settings.mute;
export function mute(on: boolean) {
  keep({ mute: on }); audioCues.quiet = on;
  if (!on) return;
  if (Capacitor.isNativePlatform()) void TextToSpeech.stop().catch(() => {}); else try { speechSynthesis.cancel(); } catch { /* no voice here */ }
}
audioCues.speak = (text: string, on: boolean) => { if (on) say(text); };
