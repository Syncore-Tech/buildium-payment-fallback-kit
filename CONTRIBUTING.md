# Contributing

Bug reports and pull requests are welcome.

## Never share real bank details

Do not put real names, account numbers or bank files in issues, tests or commits. Reproduce the problem with the sample data. Sample routing numbers must start with `99`.

## Set up

```sh
npm install
npm run dev
```

Before you open a pull request, run:

```sh
npm test
npm run build
```

## Ground rules

- **No network calls.** No analytics, remote fonts or APIs. The data must stay on the user's machine.
- **Money is whole cents.** Never use decimal numbers for amounts.
- **Do not guess.** If an amount, date or column is unclear, flag it for the user.
- **Keep `src/lib` pure.** No React, storage or current time in there. Pass dates in.
- **Keep `nachaCheck.ts` separate from `nacha.ts`.** The checker exists to catch generator mistakes, so it must not reuse generator code.
- **Test money logic.** Changes to file generation, validation or matching need a test.
- **Touch targets are at least 44px**, and every control needs a label.

If your bank rejected a file, tell us the rule it gave and which record and positions it named. Do not attach the file.
