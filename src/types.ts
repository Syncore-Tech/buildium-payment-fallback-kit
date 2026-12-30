export type Kind = 'owner' | 'vendor';
export type AccountType = 'checking' | 'savings';
export type Sec = 'PPD' | 'CCD';
/** Calendar date as YYYY-MM-DD. Never carries a time or time zone. */
export type IsoDate = string;

export interface Payment {
  id: string;
  payee: string;
  kind: Kind | '';
  routing: string;
  account: string;
  accountType: AccountType | '';
  /** null when the source text could not be read as money. */
  amountCents: number | null;
  amountRaw: string;
  reference: string;
  /** Empty means "choose automatically". */
  sec: Sec | '';
  include: boolean;
}

export type RegisterStatus = 'prepared' | 'sent' | 'void';
export type PayMethod = 'nacha' | 'check' | 'transfer' | 'wire' | 'cash' | 'other';

export interface RegisterEntry {
  id: string;
  payee: string;
  kind: Kind | '';
  amountCents: number;
  date: IsoDate;
  method: PayMethod;
  reference: string;
  accountLast4: string;
  status: RegisterStatus;
  paymentId?: string;
  fileId?: string;
}

export interface StoredFile {
  id: string;
  name: string;
  /** Empty once the user deletes the stored copy. */
  content: string;
  createdOn: IsoDate;
  effectiveDate: IsoDate;
  count: number;
  totalCents: number;
  prenote: boolean;
}

export interface QueueItem {
  id: string;
  payee: string;
  amountCents: number | null;
  amountRaw: string;
  date: IsoDate | '';
  reference: string;
  status: string;
  handled: boolean;
}

export type TenantStatus = 'todo' | 'contacted' | 'repaid';

export interface TenantItem {
  id: string;
  tenant: string;
  unit: string;
  /** 0 when the tenant only needs a late fee reversed. */
  amountCents: number;
  dueDate: IsoDate | '';
  method: string;
  status: TenantStatus;
  lateFeeCents: number;
  lateFeeReversed: boolean;
}

export interface Settings {
  companyName: string;
  companyId: string;
  immediateDestination: string;
  immediateDestinationName: string;
  immediateOrigin: string;
  immediateOriginName: string;
  odfiRouting: string;
  /** Empty means "next banking day". */
  effectiveDate: IsoDate | '';
  ownerSec: Sec;
  vendorSec: Sec;
  ownerDescription: string;
  vendorDescription: string;
  includeAddenda: boolean;
  balanced: boolean;
  offsetRouting: string;
  offsetAccount: string;
  offsetAccountType: AccountType;
  lineEnding: 'crlf' | 'lf';
  contactPhone: string;
  contactEmail: string;
  bankPhone: string;
  bankCutoff: string;
}

export interface Outage {
  processor: string;
  startDate: IsoDate | '';
  recoveryDate: IsoDate | '';
  lateFeeDate: IsoDate | '';
}

export interface AppState {
  version: 1;
  sample: boolean;
  settings: Settings;
  outage: Outage;
  matchWindowDays: number;
  payments: Payment[];
  register: RegisterEntry[];
  files: StoredFile[];
  queue: QueueItem[];
  tenants: TenantItem[];
  checklist: Record<string, boolean>;
}

export interface Issue {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  field?: string;
}
