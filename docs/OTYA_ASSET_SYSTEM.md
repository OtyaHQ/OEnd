# Otya Official Logo Assets — Integration Standard

The permanent source of truth is the owner's `Otya_Complete_Ecosystem_Logos_v2.zip` and its `WHERE_TO_USE_GUIDE.txt`. This package supersedes the previous banner-derived v4 logo set.

## Four official logo identities

- Otya parent/umbrella: `01_Main_Logo_Otya/Otya_Main_Logo_Transparent.webp` (plus the exact PNG, SVG, app-icon, favicon, monochrome, white-background and print variants in that folder).
- O AI: `02_AI_Logo_O_4Dots/O_AI_4Dots_Logo_Transparent.webp` (plus exact SVG, PNG, app-icon, monochrome, white-background and print variants).
- Omy media player: `03_Media_Player_Logo_Omy/Omy_Media_Player_Logo_Transparent.webp` (plus exact SVG, PNG, app-icon, monochrome, white-background and print variants).
- Opoint retail/mobile money: `04_Retail_MoMo_Logo_Opoint/Opoint_Retail_MoMo_Logo_Transparent.webp` (plus exact SVG, PNG, app-icon, monochrome, white-background, full-lockup and print variants).

Use the exact matching logo file. Do not create one generic Otya logo component that displays the umbrella mark on every product. Product identity must be selected explicitly: Otya, O, Omy or Opoint. OEnd/OID are service identifiers and do not have separate logo folders in this package.

## Placement

Follow the package guide: parent wordmark for Otya umbrella surfaces; four-dot O for AI app/assistant and the AI OAuth project; Omy for the media player and its OAuth project; Opoint for the merged retail/mobile-money product and its OAuth project.

Dedicated `*_App_Icon_1024x1024.png` files are the source for launcher/store/app-icon placements. Use transparent artwork for interface placements and the correct white-background/monochrome/print variant where required.

## Hosting

The existing `brand/otya/v4/` assets are older artwork, not an approved substitute for this ZIP. The new source family is reserved under `brand/otya/official/v2/`. Do not change production URLs to this family until every original file is uploaded and checked against the ZIP's file size and SHA-256. Preserve the old objects for rollback until production checks pass.

## Release gates

- Verify source file hash, object size, content type and public delivery.
- Update websites, metadata, favicons, authentication emails, app bundles, launcher icons, OAuth pages and documentation.
- Build and test each affected product, including offline media startup.
- Inspect actual deployed pages/apps before marking a surface complete.

No logo is considered deployed merely because a manifest or documentation entry exists.
