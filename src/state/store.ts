import { useSyncExternalStore } from 'react';
import { config, initialState } from '../config';
import type { AppState } from '../types';
import { parseState } from './backup';

/** All app data, saved to localStorage on every change. Nothing is sent anywhere. */

let saveError = '';
/** Stays up after later saves succeed: the lost register still matters. */
let loadError = '';
let state: AppState = load();
const listeners = new Set<() => void>();

function load(): AppState {
  const base = initialState();
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(config.storageKey);
    if (!raw) return base;
    return parseState(raw);
  } catch {
    // Keep unreadable data instead of overwriting it: the register may matter.
    loadError = `Your saved data could not be read, so the app started empty. Any copy is kept in this browser's localStorage under "${config.storageKey}:unreadable". Check with your bank what was already paid before you send anything.`;
    try {
      if (raw) localStorage.setItem(`${config.storageKey}:unreadable`, raw);
    } catch {
      // Storage is blocked or full; the banner below reports it on the next save.
    }
    return base;
  }
}

function emit(): void {
  listeners.forEach((l) => l());
}

export function update(change: (s: AppState) => AppState): void {
  state = change(state);
  try {
    localStorage.setItem(config.storageKey, JSON.stringify(state));
    saveError = '';
  } catch {
    saveError = 'Your last change was not saved: browser storage is full or blocked. Export the register before closing this tab.';
  }
  emit();
}

export function eraseAll(): void {
  try {
    localStorage.removeItem(`${config.storageKey}:unreadable`);
  } catch {
    // Storage is blocked; the save below reports it.
  }
  loadError = '';
  update(() => initialState());
}

// A second tab must not overwrite the register with an old copy.
window.addEventListener('storage', (e) => {
  if (e.key !== config.storageKey && e.key !== null) return;
  state = load();
  emit();
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const getState = (): AppState => state;
export const useAppState = (): AppState => useSyncExternalStore(subscribe, () => state);
export const useSaveError = (): string => useSyncExternalStore(subscribe, () => saveError || loadError);
