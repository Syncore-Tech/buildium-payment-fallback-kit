import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { config } from '../config';

it('keeps unreadable data and says so instead of starting empty in silence', async () => {
  localStorage.setItem(config.storageKey, '{broken');
  // Imported late because the store reads localStorage as it loads.
  const store = await import('./store');
  expect(store.getState().register).toEqual([]);
  expect(localStorage.getItem(`${config.storageKey}:unreadable`)).toBe('{broken');
  expect(renderHook(() => store.useSaveError()).result.current).toContain('could not be read');
  // Still shown after a later save succeeds, until the user erases everything.
  store.update((s) => ({ ...s, matchWindowDays: 7 }));
  expect(renderHook(() => store.useSaveError()).result.current).toContain('could not be read');
  store.eraseAll();
  expect(renderHook(() => store.useSaveError()).result.current).toBe('');
});
