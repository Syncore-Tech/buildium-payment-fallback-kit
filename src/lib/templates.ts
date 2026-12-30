import type { Outage, Settings } from '../types';
import { formatDate } from './dates';

/** Replaces {{name}} fields. Missing values stay visible as [name] so nobody sends a blank. */
export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] || `[${key}]`);
}

export function templateValues(settings: Settings, outage: Outage): Record<string, string> {
  return {
    company: settings.companyName || '[company name]',
    phone: settings.contactPhone || '[phone]',
    email: settings.contactEmail || '[email]',
    processor: outage.processor || '[processor name]',
    startDate: formatDate(outage.startDate) || '[outage start date]',
    recoveryDate: formatDate(outage.recoveryDate) || '[recovery date]',
    lateFeeDate: formatDate(outage.lateFeeDate) || '[late fee resume date]',
  };
}
