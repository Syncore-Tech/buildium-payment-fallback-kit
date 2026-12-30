# Security

## Reporting a problem

Do not post details of a vulnerability in a public issue. Use the repository host's private reporting feature (on GitHub: **Security > Report a vulnerability**) if it is available. If not, open an issue that only asks for a private contact.

Never include real names, account numbers, bank files or backups. Reproduce the problem with the sample data.

## What to know

- Bank details are stored **unencrypted** in the browser's `localStorage`. Anyone with access to the computer account, and browser extensions with access to the page, can read them.
- Backups and bank files hold full account numbers.
- The built app blocks network connections from its code with a content security policy. The development server (`npm run dev`) does not, because hot reload needs a connection. For real data, use `npm run build` and `npm run preview`.

Most serious: anything that sends data off the machine, puts a wrong account or amount in a bank file, or hides a double payment.
