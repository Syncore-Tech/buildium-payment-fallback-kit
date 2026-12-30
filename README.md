# Buildium Payment Fallback Kit

A small web app for property managers who use Buildium, for the days when the payment processor is down. It runs on your own computer and helps you:

- turn a CSV of owner draws and vendor bills into a NACHA (ACH) file your own bank can process
- keep a register of everything you paid by hand
- find double payments before the processor releases its queue
- clean up failed tenant payments and late fees, with notices ready to copy
- print a one-page downtime playbook

## Read this first

- This is **not financial or legal advice**.
- **Test with your bank first.** Send a prenote or a small test file before a full run.
- **You are responsible for every entry** in every file you upload.
- **Files contain bank details.** Handle them carefully and delete them when you are done.
- This project is **not affiliated with or endorsed by Buildium**.

## Why it exists

On December 17, 2026, a cyberattack on the processor CSG Forte stopped online payments for Buildium and Rentvine. Buildium payments came back on December 23, and card issues were fixed on December 24. Failed payments had to be redone, and late fees resumed on December 24. ([Hemlane](https://www.hemlane.com/resources/buildium-payments-down-csg-forte-outage/))

Property managers could not pay owners or vendors. Rentvine users could export a NACHA file and pay through their own bank, but "Buildium has no NACHA export". ([Peter Lohmann](https://www.peterlohmann.com/blog/forte-outage-ach-payments-property-managers))

## Setup

You need Node.js 22.22.2 or later (22.x), 24.15 or later (24.x), or 26 and up.

```sh
npm install
npm run dev      # open the address it prints
npm test         # run the tests once
npm run build    # type-check and build into dist/
npm run preview  # serve the build locally
```

Choose **Load sample data** on the first screen to try everything with a fictional company.

Your bank must have ACH origination turned on for your account before it will accept a file. Ask before you need it; approval can take time.

## Using it

1. **Settings.** Enter the company ID, immediate origin and destination, and ODFI routing number your bank gives you.
2. **Payments.** Import a CSV and match its columns. Bad routing numbers, missing accounts, zero or negative amounts and possible duplicates are flagged. Rows with errors never go in the file. For a small test file, choose **Untick all** and tick one or two payments.
3. **Bank file.** Check the totals and each line, then download the file as `.ach` or `.txt`. If the payments or settings change after you confirm, you are asked to confirm again. The file's payments go into the register when you download it.
4. **Register.** Add checks, wires and transfers. Mark a bank file as accepted, or as not used.
5. **Double payments.** After recovery, import the processor queue. Matches on payee, amount and date window are listed to cancel. Near matches, such as a misspelled name, are listed for you to review. Matches in a bank file you have not confirmed are marked: check the bank accepted the file before you cancel them.
6. **Cleanup.** Import or enter failed payments and late fees, then work through them and the notices.
7. **Playbook.** Print it and keep it by the desk.

### About the CSV

The sample file is a guess at a typical layout, not an official Buildium format. That is why there is a column-matching step. Your export may not include bank account numbers; if so, add them from your own secure records. Format routing and account columns as text, because spreadsheets drop leading zeros and round long numbers.

## Screenshots

Placeholders for now.

| Overview | Bank file | Double payments |
| --- | --- | --- |
| ![Overview](docs/screenshots/placeholder.svg) | ![Bank file](docs/screenshots/placeholder.svg) | ![Double payments](docs/screenshots/placeholder.svg) |

## Your data

- Everything is kept in this browser's `localStorage`. There is no server, account, analytics or API key.
- The built app sets a content security policy that blocks network connections from its code.
- The data is **not encrypted**. Anyone who can use your computer account can read it.
- Clearing browser data deletes the register. **Settings > Download backup** saves everything to a file you can restore later or on another computer. The backup holds full account numbers, so store it securely.
- **Settings > Erase everything** removes it all.

## What the bank file supports

- PPD and CCD credits to checking and savings accounts, one batch per payee type and entry class
- Prenotes, one optional addenda record per payment, and optional balanced files with an offsetting debit
- Entry and addenda counts, entry hash, debit and credit totals, 94-character records, and padding with 9s to a multiple of 10
- A separate checker that reads the finished file back before you can download it

It does not support same-day ACH flags, international (IAT) entries, returns or tenant debits. Banks can have their own rules, which is why the test file matters.

## Sample data

"Maple Ridge Property Co", its 25 owners, 10 vendors and tenants are fictional. Sample routing numbers start with `99`, a prefix no US bank uses. They pass the checksum but cannot reach a real account, and the app refuses them once the sample data is cleared. One sample row has a deliberately wrong routing number, one has a zero amount and one is a duplicate.

## Code map

| Path | What is there |
| --- | --- |
| `src/config.ts` | All defaults |
| `src/content.ts` | Checklist, notice and playbook wording |
| `src/lib/nacha.ts` | NACHA file generator |
| `src/lib/nachaCheck.ts` | Independent file checker and field layout |
| `src/lib/aba.ts` | Routing number checks |
| `src/lib/match.ts` | Double-payment matching |
| `src/lib/validate.ts` | Payment and settings checks |
| `src/state/` | Browser storage, backups and changes to money records |
| `src/sample/` | Fictional CSV files (`npm run sample` rebuilds them) |

## License

[MIT](LICENSE), Syncore Technology JSC. See [CONTRIBUTING.md](CONTRIBUTING.md) to help and [SECURITY.md](SECURITY.md) to report a vulnerability.
