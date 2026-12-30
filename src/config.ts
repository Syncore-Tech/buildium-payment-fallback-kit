import type { AppState } from './types';

interface Config {
  appName: string;
  storageKey: string;
  matchWindowDays: number;
  settings: AppState['settings'];
  outage: AppState['outage'];
}

/** Every default lives here. Change this file to adapt the kit to your office. */
export const config: Config = {
  appName: 'Buildium Payment Fallback Kit',
  storageKey: 'payment-fallback-kit:v1',

  /** Days either side of a manual payment in which a queued payment counts as the same one. */
  matchWindowDays: 14,

  settings: {
    companyName: '',
    companyId: '',
    immediateDestination: '',
    immediateDestinationName: '',
    immediateOrigin: '',
    immediateOriginName: '',
    odfiRouting: '',
    effectiveDate: '',
    ownerSec: 'PPD',
    vendorSec: 'CCD',
    ownerDescription: 'OWNER DRAW',
    vendorDescription: 'VENDOR PAY',
    includeAddenda: false,
    balanced: false,
    offsetRouting: '',
    offsetAccount: '',
    offsetAccountType: 'checking',
    lineEnding: 'crlf',
    contactPhone: '',
    contactEmail: '',
    bankPhone: '',
    bankCutoff: '',
  },

  outage: { processor: '', startDate: '', recoveryDate: '', lateFeeDate: '' },
};

export function initialState(): AppState {
  return {
    version: 1,
    sample: false,
    settings: { ...config.settings },
    outage: { ...config.outage },
    matchWindowDays: config.matchWindowDays,
    payments: [],
    register: [],
    files: [],
    queue: [],
    tenants: [],
    checklist: {},
  };
}
