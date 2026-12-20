# Mainline consolidation and production release register

**Evidence date:** 2026-12-20. **Scope:** private engineering operations; do not publish this register externally.

## Verified production progress

- OID: exact reviewed consent schema migration applied in production after capturing a D1 recovery bookmark; all three users preserved, schema matches staging, zero consent records/events seeded and zero foreign-key violations. Evidence: OEnd PR #446.
- Opoint: main-reviewed migrations 0012 and 0013 applied in production after recovery bookmark; 13 reviewed records and 223 application schema objects agree with staging. Existing company, branch, staff counts remained 1/1/1; sole active branch marked primary; no legal registration claimed and no governance records seeded. Evidence: Opoint PR #197.
- Public production checks: website, accounts, O operational via status API; unauthenticated OID consent and Opoint account routes rejected access; Omy health ready; Opoint capabilities responded with provider, payment, AI and phone execution disabled. These are public reachability/access-boundary checks, not authenticated end-to-end acceptance.
- Opoint PR #195 merged into main (merge commit `18887b106eac67dbf95951e20c08af1c0f8c0e82`); corrected invalid Actions dispatch expression and aligned regression test; local 10/10 workflow/guard tests. No deployment was triggered by that manual workflow.
- Opoint PR #197 remains a draft; 130 backend tests and 10 workspace-session tests passed locally. Omy PR #222 remains draft; 18 backend tests and schema verifier passed; Flutter runtime/build outstanding. OWeb PR #5 remains draft, local 19 tests passed; real BFF integration/build outstanding.

## GitHub Actions blocker

Hosted job metadata for Opoint run 50628277407 shows failure in seconds, empty runner name/group, zero steps and one inaccessible check-run annotation. Other OEnd/Omy jobs exhibit the same pre-step pattern. The Opoint safe pruning workflow rerun 50607457971 attempt 2 again failed before recording any steps. The provider-side cause is **not established**. The connected API does not expose Actions billing, runner administration, or annotation details; owner UI inspection is necessary. Do not change billing, disable security checks, or treat a local test as a hosted pass.

## Branch census and content checks

Initial census: 7 repositories, 134 non-main refs, 22 open PRs. All branch heads were ahead of main before the #195 merge. Compared each branch's merge-base-to-head changed path set with the current main and branch tree blob/mode identifiers. This is a path-equivalence check, not a full-tree or history equivalence claim. The table records the **initial observed head SHA**, not authority to delete a moved ref. For PR #195 the final merged head is `84253d125460e40e32fec05ec52c06baf699c458`.

### Changed-path equivalent: 14 retirement candidates

Before deleting, re-check head SHA, default/protected status, open PR head/base references, release pins and actual main contents. For a merged PR, prove exact head/ancestor and use a leased delete. For content-equivalent historical branches, use independent current-tree review; do not merge stale differences to preserve ancestry merely for cleanup.

| Repository | Branch | Observed head | Ahead | Behind | Changed paths differing from main |
|---|---|---|---:|---:|---:|
| O | `ci/owner-client-reproducible-build` | `753b481b0f8f0caa66994d7e7d3e27e4ec02559d` | 27 | 1 | 0 |
| OEnd | `architecture/oweb-customer-installed-workspace` | `8b02eb588c04e47fe598c1b145e6279c7e71856e` | 8 | 7 | 0 |
| OEnd | `chore/dependabot-label-config-2026-11-22` | `4cff35bb6bc952fdb64f470744ce947f37efaa49` | 1 | 162 | 0 |
| OEnd | `feat/oid-opoint-transactional-email-20261126` | `6c3b81d6a49724d746e75616ff569880ae9eb95d` | 6 | 9 | 0 |
| OEnd | `fix/readiness-core-migration-format` | `1a1be1d616ff04de6c58e5ce72e20b9350c9d331` | 1 | 1 | 0 |
| OEnd | `fix/reject-sensitive-artifact-scan-paths` | `6b417d8adcf6b6e855841046178a2ac26b5ce9a4` | 9 | 3 | 0 |
| OEnd | `fix/telegram-webhook-auth-circuit-breaker` | `fde35a757e0628061b7c6562a1a0eb213fe4f629` | 7 | 3 | 0 |
| OEnd | `security/atomic-2fa-recovery-codes` | `07b071d4190539356cfa5f967bd70e99d4891dfc` | 4 | 24 | 0 |
| Omy | `chore/canonical-omy-github-links` | `bb2e686b1df9624fc1e811af8769535239cd9841` | 4 | 4 | 0 |
| Omy | `fix/android-gradle-kotlin-compatibility` | `830e945cf2f16cada2be95d8cc733626fe068eaa` | 3 | 4 | 0 |
| OPoint | `fix/backend-ci-path-filters` | `b3082de0e00399682ecca632213fb8554e066eb8` | 1 | 1 | 0 |
| OPoint | `fix/codeql-sarif-without-ghas` | `76da8e90779fa428b1d3bd09e8461d56aa30faa0` | 1 | 3 | 0 |
| OPoint | `fix/staging-dashboard-manual-dispatch-guard` | `8688a29a8bb1221bf8ce34509841907577cdef71` | 4 | 0 | 0 |
| OWeb | `architecture/unified-oweb-portal-and-opoint-client` | `4a004d5fbd3af347c0c0e09424d85d1fbe853a56` | 43 | 1 | 0 |

### Changed-path differences: 120 branches requiring reconciliation or explicit supersession

Do not indiscriminately merge or delete: stacked PRs, incompatible prototypes, historical migrations, dependency updates, conflicting branding and provider changes require owner-product review and tests. Paths differing from main do not prove that the branch has useful changes; some are already superseded by a newer implementation.

| Repository | Branch | Observed head | Ahead | Behind | Changed paths differing from main |
|---|---|---|---:|---:|---:|
| .github | `docs/official-social-channels-20261124` | `ece70ef7f862f6ec69def4105bb3c4f45a8d922f` | 1 | 4 | 1 |
| .github | `docs/organization-profile-links-20261124` | `d04d8c8a3d3c8f9ffc8fb73819ae1918ee7876c9` | 1 | 5 | 1 |
| .github | `docs/otya-communications-standard-20261125` | `2800220452662a1a310f1e74e67cd10d09d08603` | 2 | 3 | 1 |
| O | `ai-product-boundaries` | `b15328e8806026ea22641a165a327d51ce1924a4` | 13 | 41 | 10 |
| O | `brand/owner-app-identity-20261120` | `299f2204c17f47b61ccf5cef5e3efb0650b6f035` | 14 | 37 | 9 |
| O | `domain-portability-foundation` | `db9dcf9c94aff4f8d643b3c158f84c1d96df6e88` | 12 | 41 | 7 |
| O | `feat/next-canonical-endpoints-otp-only-20261118` | `de090bb7e5e2dd0dcd1a7c5be681ff9edf7a159e` | 11 | 40 | 6 |
| O | `identity/o-canonical-mainline-20261121` | `f3a6a6e24b97d903d3cb6ea2ffdd901f46807e0e` | 52 | 18 | 19 |
| O | `integration/o-package-identity-clean-mainline` | `402e4d8e2e798d469c408baec71f145ff902f6b4` | 57 | 18 | 21 |
| O | `production/canonical-product-names-20261120` | `c63513109b7f92a0447666dd41562e3d32256c15` | 88 | 39 | 20 |
| OEnd | `brand/canonical-otya-family-20261120` | `91b9c95b563caf8398f836e4e8c588b03d1255b9` | 99 | 349 | 43 |
| OEnd | `brand/otya-v3-website-rollout` | `16506307cf0bc32de633b58d41b193f7d18791bc` | 13 | 344 | 7 |
| OEnd | `chore/refresh-cloudflare-build-toolchain` | `2376c5d461a17ecd4c50fbf23a2e63eec69f6e17` | 22 | 3 | 7 |
| OEnd | `ci/authenticate-private-ecosystem-validation` | `49da9600b21fe3622ff6f830d3676a5f669aaa05` | 4 | 3 | 2 |
| OEnd | `dependabot/github_actions/github-actions-safe-updates-dd39455b1f` | `00a3b43e4e594f020bda4e5e5d16f178aa8c8a94` | 1 | 3 | 1 |
| OEnd | `dependabot/npm_and_yarn/ai-worker/next-worker-safe-updates-6f3f368010` | `3af4c408b6a78de5ea91086b41d21de797a9fb25` | 1 | 3 | 1 |
| OEnd | `dependabot/npm_and_yarn/backend-safe-updates-00be883d9d` | `1047048e0e79c37f1f08a38145a2428265e28741` | 1 | 3 | 2 |
| OEnd | `dependabot/npm_and_yarn/multi-0063edd08f` | `2a3a25f25ee77535dfbd69d62a9872637b95db91` | 1 | 7 | 2 |
| OEnd | `dependabot/npm_and_yarn/multi-d2887fcb5c` | `800fa5e4e30e2ca241520d4d1eb56ef4a2f55d8b` | 1 | 7 | 2 |
| OEnd | `dependabot/npm_and_yarn/tailwindcss-4.3.5` | `e35c89a5f185f9641d1212098b7751c1f89156ff` | 1 | 2 | 2 |
| OEnd | `docs/branded-apps-shared-identity-standard` | `233314e60f7a48af67f6c299a2422108c109d5e6` | 5 | 0 | 4 |
| OEnd | `docs/company-operating-system-readiness-20261124` | `2b92525ef193eb764181244a55d21f6ef6f92a42` | 1 | 29 | 1 |
| OEnd | `docs/ecosystem-deep-audit-2026-12-15` | `a36f79dd24ff1fe38a0e881bb9a7989a8c0290ab` | 10 | 0 | 2 |
| OEnd | `docs/portable-d1-recovery-certification-2026-11-26` | `2cd1a2cf324d856a20bf1d0e72c49c817bf6b0b7` | 3 | 7 | 2 |
| OEnd | `docs/prototype-worker-release-policy-20261126` | `88d8f7f187bb438794a021c5515fa0e8274f5d7f` | 1 | 7 | 1 |
| OEnd | `docs/refresh-ecosystem-architecture-20261214` | `d5b5c93f5ae5d4c4c60528d24ae496517a4a3776` | 1 | 3 | 1 |
| OEnd | `domain-portability-ci-20261117` | `9f7e804989f410f640cd86aac7502b068de177e6` | 251 | 375 | 121 |
| OEnd | `domain-portability-ci2-20261117` | `6ab5953dff0b25e6ba8eeefeff84c0bfe0e752c4` | 252 | 375 | 121 |
| OEnd | `domain-portability-ci4-20261117` | `4fa07291581378575cb942726d1559d88b9210b3` | 253 | 375 | 121 |
| OEnd | `domain-portability-ci5-20261117` | `fd734e5851beeba07dd45317ada38b2bc45d2a85` | 256 | 375 | 123 |
| OEnd | `domain-portability-foundation` | `4da32091d44469de587b83e2d2f2cce8f0a899d6` | 273 | 375 | 127 |
| OEnd | `feat/backup-staggered-workflow-schedules-20261123` | `a3e0df355b17916bddc75b90d2e683dacd5421fa` | 4 | 139 | 3 |
| OEnd | `feat/cloudflare-only-portability-baseline` | `1d402b5127fa0cca7879e86c9da096277ac48a57` | 13 | 3 | 6 |
| OEnd | `feat/cloudflare-vpc-egress-probe` | `0c472582867914b6ec4564f1074cf3527aa43d04` | 18 | 3 | 10 |
| OEnd | `feat/cloudflare-vpc-egress-probe-refresh` | `de29c60b1727a36bdb578f49804aa043059dc19d` | 18 | 3 | 12 |
| OEnd | `feat/cloudflare-vpc-egress-probe-refresh-2` | `bdc16ef6487422345c0b756b19b826addff321d3` | 22 | 3 | 13 |
| OEnd | `feat/d1-time-travel-bookmark-backups-20261123` | `1ac77d2664d60f5c05b021fd055df749013f7167` | 12 | 141 | 5 |
| OEnd | `feat/dynamic-product-email-routing` | `ebbb6bb6df17a2a06a85fd0d80276ad632667c4d` | 15 | 30 | 12 |
| OEnd | `feat/mcp-stateless-public-mcp-v1` | `ce454a41dbe068596de26e3958d1dbf2198045f1` | 59 | 0 | 14 |
| OEnd | `feat/oid-public-id-password-login-20261124` | `542d4609f4835ab354a2a348ed01d45e2ff5381f` | 3 | 33 | 2 |
| OEnd | `feat/omy-release-email-unsubscribe-20261126` | `b34d176566ec2661e79f451c41d7e91839a02117` | 43 | 7 | 17 |
| OEnd | `feat/opoint-transactional-account-notices-20261126` | `eaf9f298c614a0523cd19bc7023764d3d630d155` | 4 | 9 | 2 |
| OEnd | `feat/otya-mcp-protocol-foundation` | `0d15ea4628b48eb456e12479af77ad42d169b077` | 36 | 0 | 40 |
| OEnd | `feat/otya-mcp-readiness` | `c71b140bc2d4a5fea6da77056610e1984b49f976` | 1 | 309 | 1 |
| OEnd | `feat/otya-point-same-origin-gateway-20261110` | `21f81fb9ae178780c11fc5c961475acb942be9fa` | 15 | 376 | 6 |
| OEnd | `feat/otyapoint-private-dashboard-bff-20261110` | `92b04522ddd12a2c050cfb2afff6a13b86708974` | 3 | 378 | 3 |
| OEnd | `feat/otyid-staging-isolation` | `d4530cd428205697880167cf1c6193688943dbbb` | 33 | 352 | 18 |
| OEnd | `feat/secure-primary-email-change-20261110` | `7a821fc3e3ca0e9c27653d151eb81ed364e6e800` | 147 | 376 | 47 |
| OEnd | `feature/otyapoint-email-otp-login` | `66913606057ad257d4ca917d401efa8ebb2fc74e` | 27 | 352 | 11 |
| OEnd | `feature/passwordless-email-otp-sign-in` | `352944bfa7654bdc0a8750f29bb9309ad8da4d98` | 28 | 353 | 11 |
| OEnd | `fix/domain-migration-ai-gateway-tests-20261118` | `a26d6f8b8eefbd527dbf0a8bca5fb34f1f294a7a` | 256 | 375 | 123 |
| OEnd | `fix/oid-consent-schema-readiness` | `283cf219cfaf3beeeb8cee42adee603503412c4b` | 10 | 0 | 7 |
| OEnd | `fix/readiness-cross-repo-diagnostics` | `ce601d54dc67155d3045fbb113a98f8f96616cc3` | 1 | 2 | 1 |
| OEnd | `fix/resend-webhook-smoke-deploy-20261110` | `d5790c1b6c1e6295b0b350b98218acd3eaa1c8fa` | 5 | 379 | 2 |
| OEnd | `fix/site-canonical-dark-theme-tokens-20261122` | `65fca05a332d0c1d3824bd8501b2eba70705bdc4` | 2 | 148 | 2 |
| OEnd | `fix/verify-omy-route-without-zone-write` | `654df367b04ae587f96ee042a266b79f8e49b914` | 2 | 117 | 2 |
| OEnd | `identity-ai-separation` | `88fa470d9a3b22c8cc2f88d0ab140bcdc7119249` | 155 | 376 | 81 |
| OEnd | `integrate/oend-beta-hardening-20261214` | `161359e5866d7d3bccfc64a689245a631a9608cd` | 34 | 3 | 1 |
| OEnd | `ops/provision-resend-webhook-secret-20261122` | `fbabfed5dfd9f4b51f7afa8b4d1aa887871e5cc2` | 6 | 158 | 2 |
| OEnd | `ops/rename-obackup-runtime` | `f81e6e98b6e935ca93e998140c59f85c1809aa7c` | 16 | 118 | 12 |
| OEnd | `otya-engine-preview-pilot` | `96530e50609ea2a3c059f6061e4a6736e14ee154` | 11 | 7 | 6 |
| OEnd | `product-ai-isolation-20261111` | `eaa65657f68c8bf335628442cdd90f17b380cfb8` | 2 | 376 | 2 |
| OEnd | `product-ai-isolation-foundation-2026-11-11` | `8cfc9b00c3af1dea6de9a81711f9e6a5e6f5f0b4` | 2 | 376 | 2 |
| OEnd | `product-backend-isolation` | `510b24442415014fa6386aab12a8100888da3782` | 4 | 376 | 4 |
| OEnd | `production/canonical-worker-identities-20261120` | `77935f7a73fc2b05181becdd9486946d543b0f48` | 153 | 351 | 75 |
| OEnd | `production/otya-site-cutover-20261118` | `6fc7c956132423cb385993859a2cd8373c694fba` | 160 | 352 | 75 |
| OEnd | `security/cloudflare-platform-control-plane` | `45ca9093c8da23cf66e67eb76d16ad9fb344b21e` | 7 | 24 | 5 |
| OEnd | `security/host-only-browser-sessions-20261124` | `c277d0f0c9647ca443ab90ad8ab1deb870cd2b81` | 34 | 29 | 6 |
| OEnd | `security/no-telegram-login-2026-11-11` | `d5fa469ab4337b00b24f3163518337cccbdfda91` | 38 | 376 | 23 |
| OEnd | `security/telegram-auth-retirement-20261123` | `dd2261a4c06ee006fc6be052dd85595ca37e4067` | 1 | 76 | 1 |
| OEnd | `security/telegram-login-disabled-20261118` | `3096c6754afd08123cc8c1745db5d4f86bca2e27` | 47 | 369 | 28 |
| OEnd | `security/telegram-messaging-only-authenticator` | `298410adb24255cf7c400786c67d432ae54ca731` | 81 | 76 | 20 |
| OEnd | `security/telegram-notifications-only-20261123` | `3582886b2c7620f17853cc99112cd46f961a47db` | 45 | 76 | 25 |
| OEnd | `site/website-improvements-2026-12` | `5718b3632100cae1f94c6d198efa1ca7b80fe8fd` | 11 | 0 | 11 |
| OEnd | `website/homepage-portfolio-refresh` | `6cd69763e385779c203aa10400726fabe7431680` | 127 | 0 | 36 |
| OHub | `chore/canonical-domain-smoke-checks-20261118` | `da2e11d212fac20f1d0f2a0c7c9e6d6317c1e7e9` | 2 | 46 | 1 |
| OHub | `domain-portability-foundation` | `3c5d2e8da5dce82a184e2b02816b606142653d09` | 11 | 56 | 7 |
| OHub | `migration/canonical-otya-site-20261120` | `16b4fe225b6cee1666bf78c934b850831f3a8ccd` | 2 | 44 | 1 |
| OHub | `security/telegram-notifications-only-20261123` | `887aaa37cafd19bc9821851e8cd631756d516c39` | 2 | 14 | 2 |
| Omy | `chore/align-cloudflare-wrangler-version` | `5fe9878749be34c4e21512c011f0bf480cc33be1` | 1 | 4 | 2 |
| Omy | `chore/android-toolchain-refresh-2026-11-09` | `25597f3bc24730d86462a2d31ae8b72e64975db6` | 32 | 100 | 17 |
| Omy | `dependabot/github_actions/github-actions-safe-updates-1a76dff6fe` | `96d16d28347ba9dfbc3703b184a4b52f41576fe7` | 1 | 4 | 2 |
| Omy | `dependabot/gradle/android/android-safe-updates-a9ff945211` | `b756413ed406d76e27b004181c37f3923badfb93` | 1 | 4 | 1 |
| Omy | `dependabot/gradle/android/com.android.application-9.5.3` | `328fccb9bab56183fc49d03d1d79a68bee827ba7` | 1 | 4 | 1 |
| Omy | `domain-portability-foundation` | `6e7e01a9dbfea08fb9b43fad688320de616c200c` | 52 | 98 | 31 |
| Omy | `fix/analytics-consent-opt-in-default` | `376a038194f8ac097ad0abe02855c6544ad36597` | 34 | 0 | 14 |
| Omy | `production/oend-identity-cutover-20261120` | `722fc54d01c54fe645bbb65da6e62d022eb6b6e3` | 4 | 89 | 2 |
| OPoint | `architecture/android-oweb-offline-retail` | `cc8dd365c8166a0085a56b7ad9fac7f23962cd59` | 6 | 3 | 5 |
| OPoint | `architecture/customer-owned-distribution` | `ba96604c4d1fe0d1457661cf3e102d34e48f3717` | 7 | 3 | 2 |
| OPoint | `comms/otp-delivery-status-polish` | `4e29c5275917c9cdf11c905ddf08ceb8e8620955` | 7 | 0 | 2 |
| OPoint | `company-operations-ci-20261117` | `0781b9b01af63a185a43817a522957cf810a5f66` | 59 | 121 | 17 |
| OPoint | `company-operations-ci2-20261117` | `441c61c5670b62175eadf4b546538285cc020c13` | 61 | 121 | 17 |
| OPoint | `company-operations-ci3-20261117` | `5c3e89d54f63afbe0fae2cd7f1f7e57f74adde64` | 62 | 121 | 17 |
| OPoint | `docs/record-quickteller-private-worker-binding-20261110` | `ea4ff0cce9a04e58a99b7c391980d12527cf4567` | 2 | 132 | 2 |
| OPoint | `docs/refresh-otya-api-deployment-status-20261110` | `a5dd4fb28e41227c7f4e8275aaa08c5f80a82f96` | 4 | 133 | 2 |
| OPoint | `docs/unify-oweb-with-opoint-platform` | `1fc13f6eed65414314df89f0438eaf335981dbad` | 2 | 3 | 2 |
| OPoint | `domain-portability-foundation` | `e32bcebc72c7fb93cc4ea73b3135e62dababfe7a` | 3 | 124 | 3 |
| OPoint | `experiment/opoint-vinext-cloudflare-build` | `6bc73a7a6582bda0dba5f66c593992814c534a02` | 61 | 58 | 13 |
| OPoint | `feat/company-operations-level-1-2` | `ea7dea786b51a4abb51cc79fae95f752839ce200` | 74 | 121 | 24 |
| OPoint | `feat/enterprise-v1-foundation` | `daa2ffe158a1a23ce6b1df9c9aaa545a3cbc503b` | 50 | 122 | 23 |
| OPoint | `feat/flutter-client-foundation-20261124` | `143b8198fa7914d6bc6947912ba3abcea9c3ec5e` | 59 | 10 | 14 |
| OPoint | `feat/journal-branch-attribution` | `99cb65b0266135ffb44686a9f3cc52a5fcaf6230` | 48 | 0 | 18 |
| OPoint | `feat/otya-workspace-mainline-integration-20261126` | `f3394f17fb82f9dbbe684b2b60a04777aa87b83c` | 102 | 3 | 3 |
| OPoint | `feat/otya-workspace-vinext-mainline-20261122` | `4bab1a34d87a1ecd6b748f322212ff9e13257115` | 16 | 26 | 10 |
| OPoint | `feat/staff-lifecycle-email-notifications` | `6c8adc1e90ee618fc7879761250decb626dc604a` | 11 | 9 | 3 |
| OPoint | `feat/workforce-permission-enforcement` | `80c588f3948a7de21d7831a4fd213f1946b12eee` | 47 | 122 | 23 |
| OPoint | `feature/dashboard-otyapoint-auth-workforce` | `fce028ffe3e5be4b45cc517adfd2e8e0191724f7` | 39 | 58 | 18 |
| OPoint | `feature/provider-agent-account-access` | `c56193251376670f2b1fcb5285ff48ee523ac9aa` | 17 | 119 | 8 |
| OPoint | `feature/provider-operator-access` | `8a886e4626659742167460e72f09e808876960b9` | 1 | 59 | 1 |
| OPoint | `fix/bounded-json-request-bodies` | `ff117465cba53beded037828d78eb6f2448d145a` | 3 | 0 | 2 |
| OPoint | `fix/reconciliation-null-provider-uniqueness` | `bb272f7c438c0aa6bf614d919ae39577929d5f77` | 66 | 0 | 20 |
| OPoint | `fix/shared-bounded-json-reader` | `b5f2b248cfd30c02c808d3e4dc542eecf1a4034f` | 25 | 0 | 19 |
| OPoint | `opoint-rebuild-foundation` | `c26563d6349f0dd24f394aaf3bfa0fe08d574d33` | 86 | 122 | 24 |
| OPoint | `opoint/production-backend-foundation-20261111` | `14200645bd5b24ab67d2c0bcb20d39f1884e7a1f` | 2 | 124 | 2 |
| OPoint | `production/oend-identity-cutover-20261120` | `7d89707c0ca01411292d264ed3c3aadce877a908` | 27 | 57 | 15 |
| OPoint | `production/opoint-permanent-20261120` | `541a74b0a32ab479aaa657bdb2d1d832ab188ee8` | 38 | 58 | 7 |
| OPoint | `spike/customer-db-adapter-contract-postgres` | `2a8babf9c0d4dffe545cf543c08c022a96ca5765` | 14 | 3 | 7 |
| OWeb | `build/static-distribution-artifact` | `c82b7c943fe8eaffa01792b59243ded6c69165a6` | 2 | 1 | 2 |
| OWeb | `feat/oweb-otya-ecosystem-portal` | `34f103508b7aa8f3d819d38d5f606444e7cad900` | 10 | 1 | 7 |
| OWeb | `feat/oweb-same-origin-auth-bff` | `c3bc3d5e44bad2b68ad272d53ac9166984703073` | 27 | 0 | 13 |

## Cloudflare retirement safety

- Eight Workers are present (six production including OBackup, two isolated staging). Every one of the ten listed D1 databases appears in an active Worker binding via production, staging or OBackup; specifically the legacy `otya-auth-db`, `otya-store-db` and `omy-play-prod-db` are **still bound to OBackup**. Do not delete them until backup dependencies and verified restore/retention are reconciled.
- All four listed KV namespaces are bound. Five of six R2 buckets are Worker-bound; `otya-assets` has actual objects and an active canonical `assets.otya.site` custom domain, plus the legacy `assets.petersmartlink.com` domain. Preserve the bucket and test consumer migration before disabling the old hostname. No resources were deleted based on naming alone.
- D1 update API currently exposes replication settings, not rename. Migrate names through a deliberate validated cutover if required, not by duplicating or deleting live data stores.
- Canonical product names: OID, OEnd, O, Omy, Opoint, OWeb, OHub and OBackup. Retain legacy public API routes, package IDs, schema identifiers and backups only as compatibility/recovery requirements until verified retirement.

## Next release gate

Restore runner assignment and recover the exact failed annotation; then validate OID and Opoint authenticated staging, merge reviewed PRs in dependency order, run safe branch prune and confirm the refs, deploy pinned main versions with recovery points and post-deploy health, and retire verified-unused resources. No declaration of full production completion until these gates are met.
