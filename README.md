# AfricaPay — Merchant Onboarding, KYC & Payments Demo

A full-stack **Node.js + React + TypeScript** prototype built to demonstrate core workflows for a digital payments platform in Kenya:

- **Single-Entry Merchant Onboarding & KYC:** Private & Government merchant registration, Kenya Data Protection Act consent capture, mock KYC document submission, and Compliance Admin Approve/Reject workflow.
- **M-Pesa (Daraja STK Push / C2B) & Card Checkout Simulator:** Payment initiation for approved merchants plus an idempotent webhook/callback simulator (`COMPLETED`, `FAILED`, `REVERSED`).
- **Transactions, Settlements & Reconciliation:** Live transaction ledger and 1.5% fee settlement batch calculation.
- **Compliance & Audit Trail:** Immutable-style event log of KYC reviews, payment initiations, and callbacks.
- **Bilingual UI:** Instant **English (`EN`)** / **Kiswahili (`SW`)** toggle and **Merchant / Compliance Admin** role switcher.

## Run Locally

```bash
npm install
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend API (Express + TypeScript): `http://localhost:4000`
