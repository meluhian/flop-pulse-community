# FLOP Pulse Community

**[Open the live dashboard](https://flop-pulse-community.moistosprey64.chatgpt.site/)** · Paste a public FLOP Testnet address to begin. No wallet connection required.

A read-only FLOP Testnet dashboard for balances, locked escrow, Agent vouchers, compute channels, settlements, faucet eligibility and the network fee multiplier. Paste a public SS58 address (prefix 42). Use Change wallet to replace or forget it. No signing, private keys, connected accounts or default address.

## Run the dashboard

This repository contains the app and its Worker API. GitHub Pages alone cannot serve the API. Use Node.js 24 and Git to run both locally.

```sh
git clone https://github.com/meluhian/flop-pulse-community.git
cd flop-pulse-community
npm ci
npm test
npx wrangler@4 dev --local --port 8793
```

## Testing
Visit http://localhost:8793. For the browser smoke test run `node smoke.mjs` while the server runs. Set CHROME to the local Chromium executable if needed. The smoke test uses synthetic addresses and mocks provider outages.

## Isolation and limits
Use a dedicated origin and separate Worker. Static GitHub Pages alone cannot run the API. No secrets, databases, cron or private receipt files are required. Before public hosting, review provider capacity and apply request limits. Each visitor generates upstream calls.

The current address and snapshots persist in browser local storage. Switching or forgetting removes the old local snapshot. The Worker receives the public address in a request header and uses public FLOPScan, FLOP Testnet RPC and faucet information. Providers may log queries. The service worker caches only app files.

Activity depends on explorer coverage without any private backfill. Lifetime Agent totals come from finalized streams. New-method amounts require enough issuance history to reconcile the policy boundary or a continuous local checkpoint. Missing coverage displays a dash. The inherited balance decoder rejects runtime versions outside 1014057 and 1014058. Test live provider compatibility before release.

## License

[ISC](LICENSE)
