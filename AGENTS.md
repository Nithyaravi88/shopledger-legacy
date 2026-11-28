# Repository Guidelines

## Stack

ShopLedger uses Node.js with CommonJS, Express 4, and body-parser 1. The UI uses plain HTML, CSS, and JavaScript. The app stores its records in a local JSON file.

## Module Map

- `server.js` serves the UI in `public/`, mounts the API under `/api`, and serves printable invoices.
- `routes/` contains the product, order, customer, and reporting routers.
- `lib/` contains order and inventory logic, pricing, coupons, GST, khata, invoices, reporting, date helpers, and storage.
- `config.js` holds shop settings and business defaults. `lib/store.js` reads and writes `data/db.json`.

## Commands

- `npm ci` installs the dependencies recorded in `package-lock.json`.
- `npm start` runs `node server.js` on port 3000 by default. Set `PORT` to override it.
- `node --check routes/orders.js` checks a JavaScript file's syntax without running it.
- `npm test` currently runs a placeholder that exits with an error.

There is no build step or configured test suite.

## Rules for Changes

- Write **characterization tests** before changing behaviour. Run them against the existing implementation to capture what it does today.
- Change only the module the ticket is about.
- Tests must never read or write `data/db.json`. Use in-memory data or separate temporary fixtures.
- Add no dependencies, including development dependencies.
