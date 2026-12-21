# AIGAMERIA Economy

The AIGAMERIA earning ledger, Frontier Guide, quests, referral network, watch-only wallet and sponsor desk — one self-contained economy app with the RDR2-inspired **Frontier** design system.

It is its own repository and its own server, with zero npm dependencies:

- `site/economy/index.html`, `app.css`, `app.js` — the economy page, served at `/economy/`.
- `server/index.js` — the Node HTTP server (page, `/api/economy/*` and `/api/health`).
- `server/economy/` — the event-sourced ledger engine (`events.js`, `projection.js`, `commission.js`, `wallet.js`, `advisor.js`, `seed.js`, `engine.js`), re-exported by `server/economy.js`.
- `tests/economy-api.test.js` — the ledger API suite.
- `tests/economy-experience.test.js` — the static design and wiring suite.
- `scripts/economy-acceptance.mjs` — the real Chromium acceptance (guest views at five viewports and the signed-in account pipeline).
- `scripts/economy-users-stub.mjs` — a stand-in users API for the acceptance run.

## Run

```sh
PORT=8080 DATA_DIR=./data node server/index.js
```

Then open `http://localhost:8080/economy/`. On a server app, `PORT` defaults to `8080` and the container reads it from the environment; `DATA_DIR` is durable storage, not baked into the image.

Environment:

| Variable | What it is |
| --- | --- |
| `ECONOMY_USERS_API` | the users API that verifies an account session (`GET /api/v1/users/session?token=…`, profile email) |
| `ECONOMY_SERVICE_KEY` | the service key for verified earning routes |
| `ECONOMY_WALLET_URL` | the watch-only wallet/prices service (without it an account says "Wallet unavailable") |
| `ECONOMY_MODEL_BASE_URL` + `ECONOMY_MODEL` (+ `ECONOMY_MODEL_API_KEY`) | an OpenAI-compatible model provider for the Guide's grounded rewrite |
| `ECONOMY_TIMEOUT_MS` | the external service timeout |

## Routes

| Route | What it answers |
| --- | --- |
| `GET /` | redirects to `/economy/` |
| `GET /economy/` | the page (`site/economy/`) |
| `GET /api/health` | health of this server |
| `GET /api/economy/session` | mode (account/guest), masked account, account key, referral code, commission config |
| `GET /api/economy/summary` · `series?range=&series=&from=&to=` | totals, sources, crypto source, referral, quests, recommendation, recent, audit mini, series points |
| `GET /api/economy/ledger` · `reports` · `audit` | ledger entries and integrity, weekly/monthly/lifetime reports, the hash-chain audit trail |
| `POST /api/economy/ledger/reversals` | append a reversal event (the original entry stays) |
| `GET /api/economy/quests` · `POST …/quests/:id/accept\|complete` | the quest board and progress (XP and points only — completion creates no money) |
| `GET /api/economy/referrals` · `POST …/referrals/claim` | the network dashboard and tree, commissions; claim a sponsor referral code (accounts) |
| `GET /api/economy/commissions` · `POST …/commissions/:evt/approve\|pay` · `PUT …/commission/config` | commission list, owner approval, service payment and rates (`<DATA_DIR>/economy/commission.json`) |
| `POST /api/economy/events/earnings` · `…/events/earnings/:evt/approve\|reverse` | service-key routes: post a verified earning (duplicates refused), approve or reverse it |
| `GET /api/economy/advisor` · `POST …/advisor/ask` | the Frontier Guide — deterministic answers with event citations; a model rewrite is kept only with a citation and matching figures |
| `GET /api/economy/wallet` · `POST …/wallet/link\|estimate\|transfer` · `DELETE …/wallet/:id` | watch-only wallet, fee estimate, transfer request |
| `POST /api/economy/wallet/transfer/:id/signature\|txhash\|confirm` | device signature, broadcast hash, operator or on-chain confirmation (a payout only after confirmation) |
| `GET /api/economy/sponsors` and its POST routes | sponsor profiles, campaigns, matching, proposals, offers, contracts and milestones |
| `POST /api/economy/workspace/reset` | bring the sample workspace back (guest only) |

## Data and honesty

- One durable ledger per identity under `<DATA_DIR>/economy/`: `accounts/<hash>/` or `guests/<workspace>/`, each with an append-only `events.jsonl` (SHA-256 hash-chained, numbered in order) and an atomic `state.json`.
- A **guest workspace** starts from a sample event log, sample network and demo sponsor catalogue (`demo: true`, "Sample workspace — demo data"). A **signed-in account** starts empty and real (`demo: false`), never sees sample data, and its referral code is registered when its session is first read.
- A verified earning is posted with a verification method and reference and a service key; it waits as pending until its approval event. A reversal is a new negative entry; the original is never edited. A duplicate `(source, externalId, type)` is refused.
- A commission exists only for a verified earning of a referred account. Rates live in `<DATA_DIR>/economy/commission.json`, not in the page. A confirmed milestone becomes a verified earning event of the creator ledger through the same pipeline.
- The wallet is watch-only: only the address is stored on the server. An account transfer is an intent signed on the device (Web Crypto Ed25519; the key stays in browser storage), then submitted and confirmed; nothing is reported as paid before confirmation. A guest transfer is recorded and says it was not broadcast.
- Image, layout and typography never come from a CDN: everything is in the three page files. Fonts are system stacks.

The detailed design and honesty record is in [docs/economy/ECONOMY_OS.md](./docs/economy/ECONOMY_OS.md). Acceptance evidence and its latest report live in `evidence/economy/` and `docs/economy/ECONOMY_ACCEPTANCE.md`.

## Test

```sh
npm run check
npm test
```

The Chromium acceptance runs in CI on push to `main` (`.github/workflows/economy-acceptance.yml`): the API and static suites, then the real page at desktop 1440×900, iPad 820×1180, iPhone 15 Pro Max 430×932, iPhone SE 375×667 and Android 360×800, plus the signed-in account pipeline with the users API stand-in. Every control is at least 44px, every view has no horizontal overflow, and no request leaves this origin. The workflow commits the evidence and report back.
