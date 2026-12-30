// Writes the fictional CSV files in src/sample. Run with: npm run sample
// Routing numbers start with 99, a prefix no US bank uses, so they pass the
// checksum but cannot reach a real account.
import { mkdirSync, writeFileSync } from 'node:fs';

const out = new URL('../src/sample/', import.meta.url);
mkdirSync(out, { recursive: true });

function sampleRouting(n) {
  const base = `99${String(n).padStart(6, '0')}`;
  const weights = [3, 7, 1, 3, 7, 1, 3, 7];
  const sum = weights.reduce((t, w, i) => t + w * Number(base[i]), 0);
  return base + ((10 - (sum % 10)) % 10);
}

const banks = [110, 220, 330, 440, 550].map(sampleRouting);
const quote = (v) => (/[",]/.test(v) ? `"${v}"` : v);
const save = (name, rows) => {
  writeFileSync(new URL(name, out), rows.map((r) => r.map((v) => quote(String(v))).join(',')).join('\n') + '\n');
  console.log(`${name}: ${rows.length - 1} rows`);
};

const owners = [
  ['Dana Hartwell', 2450], ['Marcus Ilesanmi', 1875.5], ['Juniper Lane Holdings LLC', 6320.75],
  ['Priya Raghunath', 3110], ['Tobias Fenwick', 980.25], ['Elena Marchetti-Cruz', 4275],
  ['Oakhollow Rentals LLC', 8140.4], ['Samuel Okonjo', 1540], ['Greta Lindqvist', 2015.6],
  ['Winslow Family Trust', 5230], ['Hector Villaseñor', 1760], ['Naomi Brightwater', 2890.35],
  ['Copper Kettle Properties LLC', 7415], ['Ian Prescott-Vale', 1325.8], ['Yuki Tanabe', 3640],
  ['Rosalind Achterberg', 2205], ['Blue Heron Partners LP', 9120.15], ['Calvin Mbeki-Stone', 1695],
  ['Fiona Drummond', 2570.9], ['Leopold Sarkisian', 1105], ['Amara Nwachukwu', 3385.45],
  ['Stonebridge Duplex LLC', 4820], ['Theo Vanterpool', 1450], ['Beatrix Colloway', 2765.2],
  ['Omar Haddadin', 1990],
];
const vendors = [
  ['Clearbrook Plumbing Inc', 845.5, 'INV-2041'], ['Summit Ridge Roofing LLC', 3200, 'INV-2042'],
  ['Cedar Point Landscaping', 610, 'INV-2043'], ['Brightwire Electric Co', 1275.75, 'INV-2044'],
  ['Tidewater Cleaning Services', 420, 'INV-2045'], ['Ironwood Locksmiths', 185, 'INV-2046'],
  ['Northgate Pest Control', 240, 'INV-2047'], ['Fairlane HVAC Services', 1890.25, 'INV-2048'],
  ['Pinecrest Painting', 975, 'INV-2049'], ['Harbor Appliance Repair', 0, 'INV-2050'],
];

const payments = [
  ...owners.map(([name, amount], i) => [
    name, 'Owner Draw', banks[i % 5], `9900${String(100100 + i * 37)}`,
    i % 4 === 3 ? 'Savings' : 'Checking', amount.toFixed(2), `SAMPLE-DRAW-${String(i + 1).padStart(2, '0')}`,
  ]),
  ...vendors.map(([name, amount, inv], i) => [
    name, 'Vendor Bill', banks[(i + 2) % 5], `9900${String(200200 + i * 41)}`, 'Checking', amount.toFixed(2), `SAMPLE-${inv}`,
  ]),
];
// Three deliberate problems: a mistyped routing number, a zero amount (Harbor Appliance), a duplicate bill.
payments[23][2] = payments[23][2].slice(0, 8) + ((Number(payments[23][2][8]) + 1) % 10);
payments.push([...payments[25]]);

save('payments.csv', [
  ['Payee Name', 'Payment Type', 'Routing Number', 'Account Number', 'Account Type', 'Amount', 'Memo'],
  ...payments,
]);

// The queue the processor would release after recovery: the same payments, with its own spelling.
const queueNames = { 'Priya Raghunath': 'Raghunath, Priya', 'Cedar Point Landscaping': 'CEDAR POINT LANDSC' };
save('processor-queue.csv', [
  ['Transaction ID', 'Payee', 'Amount', 'Scheduled Date', 'Status'],
  ...payments.slice(0, 34).map((p, i) => [
    `SAMPLE-TX-${5001 + i}`, queueNames[p[0]] ?? p[0], p[5], i < 25 ? '12/18/2026' : '12/21/2026',
    i === 19 ? 'Cancelled' : 'Pending',
  ]),
]);

save('failed-tenant-payments.csv', [
  ['Tenant', 'Unit', 'Amount', 'Due Date', 'Method', 'Late Fee'],
  ['Jolene Abernathy', '12 Alder Ct #2', '1450.00', '12/18/2026', 'Bank account', '75.00'],
  ['Desmond Achebe', '48 Birch Row', '1825.00', '12/18/2026', 'Card', '75.00'],
  ['Kirsten Vollmer', '7 Cedar Walk #5', '1190.00', '12/19/2026', 'Bank account', ''],
  ['Rafael Quintanilla', '7 Cedar Walk #8', '1210.00', '12/19/2026', 'Bank account', '50.00'],
  ['Mei-Lin Castellan', '220 Dogwood Ave', '2075.00', '12/20/2026', 'Card', '75.00'],
  ['Augustus Penhaligon', '31 Elm Terrace #1', '1375.00', '12/20/2026', 'Bank account', ''],
  ['Shanelle Whitcombe', '31 Elm Terrace #3', '1375.00', '12/21/2026', 'Card', '50.00'],
  ['Bartholomew Finch', '9 Foxglove Ln', '1640.00', '12/21/2026', 'Bank account', '75.00'],
]);
