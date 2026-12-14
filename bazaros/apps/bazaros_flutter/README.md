# bazaros_flutter

Cross-platform BazarOS app (Android, Web, macOS, Windows). **Scaffolded in Phase 2.**

- State: Riverpod · Navigation: GoRouter · Offline store and sync queue: Drift (SQLite)
- Feature-first layout: `lib/features/<module>/{data,domain,presentation}`
- Offline sales carry a client-generated `client_sale_id` (UUIDv4) and sync through the `create_pos_sale` RPC.
- Bangla receipts are rendered as monochrome raster bitmaps and sent as ESC/POS raster bytes (Phase 3).
