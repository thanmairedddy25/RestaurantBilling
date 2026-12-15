# Saffron & Ember POS — Single-Restaurant Billing & Management System

A full-stack **Single-Restaurant POS, Billing & Management System** built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS**, **Lucide Icons**, and **local SQLite (`node:sqlite`)** — designed for zero-config local execution as a college CSE project.

---

## Key Features

- **Direct Instant Access (No Login / No Roles):** Opens directly into the Executive Dashboard (`/dashboard`) and POS Terminal (`/pos`) for a single restaurant (`Saffron & Ember Kitchen`).
- **Executive Analytics Dashboard (`/dashboard`):** Live KPIs (Today's Sales, Orders Today, Total Revenue, Pending/Completed/Cancelled counts, Average Order Value, Low-Stock alerts), 14-day daily sales chart, 6-month revenue chart, order status distribution, channel revenue comparison, popular dishes, and recent transactions.
- **Commercial POS Terminal (`/pos`):** Searchable, filterable, sortable dish catalog; Dine-In, Takeaway, and Delivery workflows; percentage/fixed discounts; configurable GST (CGST+SGST or IGST, tax-inclusive or exclusive); service charge & round-off; and instant **Bill & Pay** split checkout.
- **Order Management (`/orders`):** Track lifecycle (`pending` → `confirmed` → `preparing` → `ready` → `served` → `completed` / `cancelled`), edit pending orders, cancel with reason, and generate/view invoices.
- **Visual Floor & Table Management (`/tables`):** Section-wise floor layout (`available`, `occupied`, `reserved`, `cleaning`), table CRUD, **Transfer Order** between tables, and **Merge Bills**.
- **Menu & Categories (`/menu`):** Full dish CRUD, custom categories, availability toggles, and local image upload (`/uploads/`).
- **Invoices & Payments (`/invoices`, `/payments`):** Immutable historical tax invoices with print/reprint and `jspdf` PDF download; Cash, UPI, Card, Online, and Other payment recording with partial payments, split payments, and refunds.
- **Inventory, Recipes, Suppliers & CRM (`/inventory`, `/suppliers`, `/customers`):** Stock tracking, low-stock notifications, stock movement ledger, recipe-to-ingredient automatic deduction on order completion, supplier directory & purchase payments, and customer loyalty points.
- **Reports & Settings (`/reports`, `/settings`):** Daily, weekly, monthly, yearly, item-wise, category, payment-method, GST, discount, cancelled-order, inventory, and customer reports with CSV/PDF export and print; editable single-restaurant profile (name, address, phone, GSTIN, tax rates) + **Reset Demo Data** button.

---

## Local Persistence (SQLite)

- Locally, the app automatically initializes and seeds `./data/restaurant.db` using Node.js 24's built-in `node:sqlite` (`DatabaseSync`) on first run.
- All orders, invoices, payments, menu changes, tables, customers, inventory, and settings persist across page refreshes and server restarts.
- Use **Settings → Reset Demo Data** at any time to restore the default sample dataset.

---

## Vercel Serverless Deployment Note

- On Vercel serverless (`VERCEL=1`), the local filesystem is read-only except `/tmp`, so the app automatically falls back to `/tmp/restaurant.db` (which persists only for warm serverless function instances and resets on cold starts).
- For **true persistent multi-instance storage on Vercel**, connect an external serverless database such as **Turso (libSQL / SQLite over HTTP)** or **Neon / Vercel Postgres** by replacing the `getDb()` adapter in `src/lib/db.ts`.

---

## Running Locally & Testing

```bash
# 1. Install dependencies
npm install

# 2. Run automated unit & SQLite integration tests
npm test

# 3. Typecheck & lint
npm run typecheck
npm run lint

# 4. Production build & start
npm run build
npm run start
```
