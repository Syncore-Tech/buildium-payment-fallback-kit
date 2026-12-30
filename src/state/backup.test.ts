import { describe, expect, it } from 'vitest';
import { initialState } from '../config';
import { sampleState } from '../sample/load';
import { parseState } from './backup';

const sample = sampleState('2026-12-31');

describe('parseState', () => {
  it('restores a full backup unchanged', () => {
    expect(parseState(JSON.stringify(sample))).toEqual(sample);
  });

  it('fills in fields added since the backup was made', () => {
    expect(parseState('{"version":1,"settings":{"companyName":"Maple"}}')).toEqual({
      ...initialState(),
      settings: { ...initialState().settings, companyName: 'Maple' },
    });
  });

  it('refuses other files and damaged records', () => {
    const [first] = sample.register;
    const [payment] = sample.payments;
    const bad: unknown[] = [
      null,
      [],
      { version: 2 },
      { version: 1, register: {} },
      { version: 1, register: [null] },
      { version: 1, register: [{ ...first, amountCents: '10' }] },
      { version: 1, register: [{ ...first, amountCents: 10.5 }] },
      { version: 1, register: [{ ...first, status: 'maybe' }] },
      { version: 1, payments: [{ ...payment, kind: 'tenant' }] },
      { version: 1, payments: [{ ...payment, sec: 'WEB' }] },
      { version: 1, payments: [{ ...payment, accountType: 'loan' }] },
      { version: 1, settings: { companyName: null } },
      { version: 1, settings: { ownerSec: 'WEB' } },
    ];
    for (const data of bad) expect(() => parseState(JSON.stringify(data)), JSON.stringify(data)).toThrow();
    expect(() => parseState('not json')).toThrow();
  });
});
