# Otya Official Logo Assets — Integration Standard

The owner's `Otya_Complete_Ecosystem_Logos_v2.zip` is the permanent artwork source of truth. The later single-brand product decision supersedes the archive's legacy product placements. Otya is the customer-facing brand and Atlas is the private company app. O, OID, OEnd and OBackup are internal service identities. Omy Play and Opoint promotional assets are retired.

## Current source and build
- Website mark: `public/brand/otya-master-mark.webp`, exact original WebP from the approved archive (SHA-256 `2f1694daa4aada8777ee3d4a593d380c091ed96eeb0af6b561a637f6d54138b3`).
- Native and web install icon: `apps/otya-client/assets/brand/otya-master-icon.png`, exact original 1024px app icon (SHA-256 `455e9c381210997752dfd9af15454822ca0253ce3082aff5ed45241e200d4a3b`).
- The build verifies exact source bytes and dimensions, creates 192px and 512px versions and generates a social card without older product imagery. It can run without the asset host.
- Active interfaces display product names as text alongside the Otya identity. Use no new substitute logo, and keep original source files untouched.
- Account emails load first-party Otya app artwork with readable brand text. Legacy SVG wrappers retain their URL for compatibility but identify O correctly.

## Placement and release gates
Use the original mark and the appropriate launcher variant. Keep old source archives and old R2 assets separately for retention/rollback until dependencies and recoverability are checked. No permanent storage deletion is implied by removing generated website artwork.

Verify exact source hashes, generated dimensions and install metadata, mobile rendering in light/dark mode, email layout, native launchers and OAuth branding before declaring all surfaces complete. The company registration status is not changed by this visual update.
