# Historical Otya web redesign validation checklist

> Superseded scope: this describes the former player-focused website. For the current four-repository, one-company architecture and public Omy Play scope, use the [product quality standard](architecture/PRODUCT_QUALITY_STANDARD.md) and [web surface consolidation review](architecture/WEB_SURFACE_CONSOLIDATION_REVIEW_2026-12-21.md). Do not use the historical checklist to change product boundaries.

Before merge:

- [ ] Next.js lint/type/build passes.
- [ ] Homepage presents OTYA as one product, not a suite of Player + AI apps.
- [ ] OTYA page includes visible product-interface imagery.
- [ ] Support embeds Ask OTYA through the existing AI endpoint and has an offline/unavailable fallback.
- [ ] Remote config keeps offline playback allowed.
- [ ] Remote feature NEW badges are versioned; seen state remains local to Android.
- [ ] AI/search settings describe embedded, local-first behavior.
- [ ] Privacy/terms/support links point to OTYA-specific pages.
