/** Wording shown in the app: checklists, notice templates, playbook steps, disclaimers. */

export const DISCLAIMERS = [
  'This is not financial or legal advice.',
  'Test with your bank first. Send a prenote or a small test file before a full run.',
  'You are responsible for every entry in every file you upload.',
  'Files and this browser hold bank details. Handle them carefully and delete them when you are done.',
  'This project is not affiliated with or endorsed by Buildium.',
];

export const CHECKLIST: { phase: string; items: { id: string; text: string }[] }[] = [
  {
    phase: 'While payments are down',
    items: [
      { id: 'pause-late-fees', text: 'Pause automatic late fees in Buildium' },
      { id: 'pause-epay', text: 'Stop or note scheduled owner draws and vendor payments' },
      { id: 'notify-tenants', text: 'Tell tenants how to pay and that outage late fees will be reversed' },
      { id: 'notify-owners', text: 'Tell owners when to expect their draw' },
      { id: 'record-manual', text: 'Record every payment made by hand in the register' },
    ],
  },
  {
    phase: 'The day payments come back',
    items: [
      { id: 'hold-queue', text: 'Do not release queued payments until the double-payment check is done' },
      { id: 'cancel-doubles', text: 'Cancel queued payments that were already paid by hand' },
      { id: 'list-failed', text: 'Export failed tenant payments and load them here' },
      { id: 'ask-redo', text: 'Ask affected tenants to pay again; check autopay is still on' },
    ],
  },
  {
    phase: 'The week after',
    items: [
      { id: 'reverse-fees', text: 'Reverse late fees charged because of the outage' },
      { id: 'resume-late-fees', text: 'Turn automatic late fees back on, and tell tenants the date' },
      { id: 'enter-manual', text: 'Enter manual payments in Buildium so owner and vendor ledgers match' },
      { id: 'reconcile', text: 'Reconcile the trust account against the bank statement' },
      { id: 'delete-files', text: 'Delete bank files from this browser and your downloads folder' },
    ],
  },
];

export interface Template {
  id: string;
  title: string;
  audience: 'Tenants' | 'Owners' | 'Vendors';
  subject: string;
  body: string;
}

export const TEMPLATES: Template[] = [
  {
    id: 'tenant-down',
    title: 'Online payments are down',
    audience: 'Tenants',
    subject: 'Online rent payments are temporarily unavailable',
    body: `Hello,

Online payments through our resident portal have been unavailable since {{startDate}} because of a problem at our payment processor, {{processor}}. The problem is not with your account.

If your rent is due, you can pay by check or money order at our office. Please do not send bank or card details by email or text.

We will not keep late fees caused by this outage. If one appears on your account, we will reverse it.

We will write again when online payments are back.

{{company}}
{{phone}}
{{email}}`,
  },
  {
    id: 'tenant-redo',
    title: 'Please pay again',
    audience: 'Tenants',
    subject: 'Online payments are back: please check your rent payment',
    body: `Hello,

Online payments have been working again since {{recoveryDate}}. Payments attempted during the outage may have failed, and failed payments are not retried for you.

Please sign in to the resident portal and check your last payment:
- If it shows as failed or missing, please pay again.
- If you use autopay, check that it is still turned on.
- If you already paid us by check or money order, you do not need to do anything.

Late fees start again on {{lateFeeDate}}. Fees charged because of the outage will be reversed.

{{company}}
{{phone}}
{{email}}`,
  },
  {
    id: 'tenant-fee',
    title: 'Late fee reversed',
    audience: 'Tenants',
    subject: 'We reversed your late fee',
    body: `Hello,

We reversed the late fee charged to your account during the online payment outage that started on {{startDate}}. You do not need to do anything.

If your balance still looks wrong, reply to this message or call us.

{{company}}
{{phone}}
{{email}}`,
  },
  {
    id: 'owner-delay',
    title: 'Your draw may be late',
    audience: 'Owners',
    subject: 'Owner payments: processor outage',
    body: `Hello,

Our payment processor, {{processor}}, has been down since {{startDate}}. This affects how we send owner draws.

We are preparing to pay owners through our own bank instead. Your payment may come from a different sender name, or as a check. We will not ask you for bank details by email. If you get a message that does, please call us before replying.

{{company}}
{{phone}}
{{email}}`,
  },
  {
    id: 'owner-back',
    title: 'Payments are back to normal',
    audience: 'Owners',
    subject: 'Owner payments are back to normal',
    body: `Hello,

Our payment processor has been working again since {{recoveryDate}}. Future draws will be sent the usual way.

If we paid you by hand during the outage, that payment replaces the scheduled one. We are checking for double payments. If you receive the same draw twice, please tell us and do not spend the second one.

Some tenants need to pay their rent again, so part of this month's income may post later than usual.

{{company}}
{{phone}}
{{email}}`,
  },
  {
    id: 'vendor-delay',
    title: 'Payment method change',
    audience: 'Vendors',
    subject: 'Your payment during our processor outage',
    body: `Hello,

Our payment processor has been down since {{startDate}}. We are paying approved bills through our own bank or by check until it is back.

Your bank details on file stay the same. If anyone asks you to change them, please call us first.

{{company}}
{{phone}}
{{email}}`,
  },
];

export const PLAYBOOK: { title: string; steps: string[] }[] = [
  {
    title: 'First hour',
    steps: [
      'Check the processor and Buildium status pages. Write down the start time.',
      'Pause automatic late fees.',
      'Call the bank: confirm ACH file upload is enabled, the daily limit and the cutoff time.',
      'Send the tenant and owner notices.',
    ],
  },
  {
    title: 'While it is down',
    steps: [
      'Export unpaid owner draws and vendor bills. Fix every flagged row.',
      'Send a prenote or a small test file first. Ask the bank to confirm it.',
      'Have a second person compare the file total with the source list before upload.',
      'Record every check, wire and transfer in the register the same day.',
      'Never take bank changes by email. Call the payee on a number you already have.',
    ],
  },
  {
    title: 'When it comes back',
    steps: [
      'Hold the queue. Do not release anything yet.',
      'Export the processor queue and run the double-payment check.',
      'Cancel the matches, review the near matches, then release the rest.',
      'Ask tenants with failed payments to pay again.',
      'Reverse outage late fees. Announce the date late fees resume.',
      'Enter manual payments in Buildium and reconcile the trust account.',
      'Delete bank files from the browser and downloads folder.',
    ],
  },
  {
    title: 'Set up before the next outage',
    steps: [
      'Ask the bank for ACH origination and your company ID. Approval can take time.',
      'Keep a current, secure copy of owner and vendor bank details.',
      'Send one test file each year.',
    ],
  },
];
