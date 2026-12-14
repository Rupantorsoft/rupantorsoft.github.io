# api_worker

Node.js + TypeScript (`strict: true`) service. **Built in Phase 5.**

- Bangla-safe A4/A5 PDF invoices (embedded Bengali font, proper glyph shaping)
- SMS due reminders (বাকি) via webhooks / scheduled jobs
- bKash and SSLCommerz subscription billing webhooks → `subscriptions` (service role only)

Configuration comes from the environment; see `../../.env.example`.
