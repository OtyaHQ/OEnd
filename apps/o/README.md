# O

This is the privileged owner interface to **O**, the shared internal intelligence service of the Otya ecosystem.

It is not a second backend and it is not a browser admin dashboard. O is the secure Android-first interface to the existing OTYA intelligence and operations plane: conversation, voice, approvals, incidents, support, releases, system health, connected services, memory and device actions.

## Ecosystem architecture

The shared product boundaries, frontend/backend access rules, API gateway, identity integration and cross-product migration sequence are maintained in the [canonical Otya architecture index](https://github.com/OtyaHQ/OEnd/blob/main/docs/architecture/README.md). This repository owns O's private application and owner-control rules; it does not define a separate ecosystem backend or public API.

## Product direction

O should feel like a persistent intelligent partner rather than a command console:

- natural text and real-time voice conversation
- interruption / barge-in during voice replies
- stable personality: friendly, professional, calm and lightly humorous when appropriate
- persistent context and operational memory
- proactive but restrained notifications
- system awareness across Otya services
- reflection, verification and confidence-aware answers
- owner-only action approvals and biometric step-up
- Android assistant role and device capabilities where the OS permits them
- no secrets or infrastructure credentials stored in the APK

## Technology

### App

- Flutter 3.47.x / Dart for the primary UI and feature architecture
- Riverpod for application state and dependency injection
- go_router for navigation and deep links
- Dio + WebSocket for authenticated REST and real-time agent sessions
- Android Kotlin for assistant-role, voice interaction, notification access and device-level capabilities
- Android BiometricPrompt through Flutter local_auth for sensitive approvals
- Firebase Cloud Messaging for proactive owner alerts when the app is not active

### Backend

O connects to the existing Otya End backend and approved Cloudflare services. Server-side intelligence remains server-side.

Target backend building blocks:

- Cloudflare Workers / existing Otya services
- Cloudflare Agents SDK + Durable Objects for durable agent identity, state and real-time sessions
- Workers AI for default inference
- AI Gateway for observability, fallback/routing and provider control
- Cloudflare Voice for real-time STT / LLM / TTS transport where appropriate
- AI Search / Vectorize for private product and long-term semantic knowledge
- Workflows for durable multi-step operations
- D1 / Durable Object SQLite for structured state and audit history
- R2 for larger owner artifacts and reports
- FCM for Android wake-up notifications and urgent incident delivery

## Security boundary

The public Omy Play and other public surfaces must never inherit O owner permissions.

O uses the normal Otya identity, then obtains a separate short-lived owner authorization after server-side role checks and step-up verification. High-impact operations require explicit approval and may require fresh biometric/server verification.

Never commit:

- Cloudflare API tokens
- Firebase Admin credentials
- Resend keys
- GitHub tokens / private keys
- signing keys
- internal service secrets
- owner access / refresh tokens

## Communications identity

Owner security notices, operational reports and approved alerts use **Otya** as the common ecosystem sender identity. The owner interface remains restricted: its alert events are server-authorized, auditable and routed through OID/OEnd; they must never expose owner memory, approval data or internal operations to public product channels. O uses email and its dedicated owner FCM alert path where configured. Phone SMS verification is an Opoint-only capability and is not part of O.

See the [Otya Standard](https://github.com/OtyaHQ/OEnd/blob/main/docs/architecture/COMMUNICATIONS_STANDARD.md).

## Initial feature areas

- **Talk** — persistent owner conversation, voice and multimodal context
- **Pulse** — what needs attention now: health, incidents, crashes, releases and support
- **Activity** — what O observed, investigated, changed, verified or is waiting on
- **Approvals** — sensitive actions awaiting owner authorization
- **Memory** — decisions, incidents, lessons and unresolved work
- **Connections** — GitHub, Cloudflare, Gmail/Resend, Firebase, Telegram and Otya service status
- **Device** — assistant role, wake experience, notifications, media and approved phone actions
- **Settings** — personality, voice, permissions, autonomy, interruption policy, privacy and security

## Migration rule

Existing AI/admin capabilities are not copied into the client. Their browser UI is retired; O is the sole owner experience. Privileged execution remains behind authenticated server APIs, with short-lived owner authorization, biometric step-up and explicit approval for high-impact actions.

See `docs/ARCHITECTURE.md`, `docs/MIGRATION_MAP.md`, and `docs/AI_EXECUTION_AND_EVALUATION_CONTRACT.md` for the AI execution, safety, hybrid operation, and evaluation gates.

The Otya-wide product and permission boundaries are defined in `docs/AI_PRODUCT_ISOLATION.md`. O is shared internal intelligence; this owner client retains privileged, separately authorized access. Atlas embeddings are scoped and advisory. Retired media is not an active product.


---

# O — Official AI Product Branding

The permanent AI product logo is supplied in the owner's `Otya_Complete_Ecosystem_Logos_v2.zip`, folder `02_AI_Logo_O_4Dots/`. Use the supplied four-dot O mark.

## Correct files and usage

- `O_AI_4Dots_Logo_Transparent.webp` or its exact transparent PNG: AI interface, assistant/chat widgets, feature badges and product pages.
- `O_AI_4Dots_Logo_App_Icon_1024x1024.png`: AI app/launcher icon.
- `O_AI_4Dots_Logo.svg`: scalable web/design artwork.
- Supplied white-background, monochrome and print files: use only for their intended contexts.

The O mark is used for the AI product and the `otya-ai` Google Cloud OAuth project. The Otya parent logo is reserved for umbrella-company placements. Do not use it as the AI product mark.

Do not redraw, recolour, crop, retype, distort or generate a replacement. Preserve the exact supplied artwork.

## Rollout gate

Update app, web, login/OAuth and assistant surfaces with the matching original file; then build, test and visually inspect them before marking the AI brand rollout complete.

## Continuous integration

The O application CI workflow runs Flutter dependency resolution, static analysis, the test suite and an Android debug APK build on changes to `main` and `production/**` branches, and on pull requests targeting those branches. Signed owner-release builds remain a separate manual workflow and are not part of normal CI.
