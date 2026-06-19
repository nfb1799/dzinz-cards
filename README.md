# DZINZ CARDS — Vendor

Offline-first PWA for running a Pokémon card table at a show. Inventory, point-of-sale, and a cash-flow dashboard — all stored locally, no backend, no login.

## Stack

- **React + Vite**
- **vite-plugin-pwa** — installable, works fully offline (service worker + manifest)
- **localStorage** for all state (`dzinz:` namespace)
- Custom CSS, DZINZ brand palette (dark `#0f0f0f` / gold `#c9a84c`), mobile-first

## Run

```bash
npm install
npm run dev        # local dev
npm run build      # production build (emits sw.js + manifest)
npm run preview    # serve the build
npm run deploy     # gh-pages (builds first via predeploy)
```

`npm run icons` regenerates the PWA PNG icons from `scripts/generate-icons.mjs` (pure Node, no image deps).

## Tabs

- **Sell** — search inventory, tap **+** to add to the cart, adjust qty with steppers, edit each price for haggling, pick Cash/Venmo, confirm. Sale deducts stock and logs the transaction; cards at 0 qty drop out of the sell list and show **SOLD OUT** in inventory.
- **Inventory** — add (with **bulk-add mode** to keep entering cards back-to-back), edit, delete, and search by name or set. Shows qty / cost / asking price.
- **Dashboard** — revenue, COGS, gross profit, margin, and a Cash vs Venmo split for the current show; full transaction log; **New show** archives the current show (kept under `dzinz:archivedShows`) and starts a fresh one, keeping inventory; export transactions, inventory, or any past show as CSV.

## Card lookup & scanner (Add card)

- **Lookup** — searches the [Pokémon TCG API](https://pokemontcg.io). Trailing tokens are parsed: a card number (`charizard 199`, `lugia tg12`, `199/165`) and/or a set name (`charizard obsidian flames`). A `#` prefix forces number search (`charizard #151`) for numbers that are also set names.
- **Scanner** — on-device OCR ([Tesseract.js](https://tesseract.js.org)) reads the card's name + number from the camera, then runs the lookup so you confirm the exact print. Engine assets are self-hosted under `public/tesseract/` and runtime-cached (not precached) so scanning works offline after first use.
  - **Camera needs a secure context**: works on `localhost` and over HTTPS (e.g. the deployed gh-pages site), but **not** over a plain `http://<lan-ip>` address — browsers block `getUserMedia` there.

## Data model (localStorage)

- `dzinz:inventory` — `[{ id, name, set, number, image, condition, quantity, cost, price }]`
- `dzinz:transactions` — `[{ id, at, items[], total, cost, profit, payment }]`
- `dzinz:archivedShows` — `[{ id, startedAt, endedAt, transactions[], revenue, cost, profit, count }]`
- `dzinz:showStartedAt` — timestamp of the current show
