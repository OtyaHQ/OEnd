# Otya private acceptance checklist

This launcher runs the **existing** Atlas Web UI, customer-only HTTPS API, OEnd
router, OID authentication, owned encrypted mail/records, and Atlas backend using
fresh synthetic SQLite data. It does not deploy, send actual email, call payment
providers, use production accounts, or expose a public listener. It is an
acceptance environment, not the production runtime.

## Start the temporary test environment

Use a trusted Linux workstation with Node 24 and OpenSSL, and check out matching
reviewed OEnd and Atlas-Otya source revisions. From the OEnd checkout:

```sh
bash scripts/rehearse-portable-ecosystem.sh /path/to/Atlas-Otya
node scripts/portable-acceptance.mjs --synthetic-rehearsal /path/to/Atlas-Otya
```

The first command runs the automated acceptance suite. The second prints the
Atlas Web and customer API loopback HTTPS URLs, the temporary certificate path,
and three synthetic email addresses. Keep that terminal open. The launcher
creates its own temporary directory and removes only that directory at clean
shutdown. No existing database is accepted as input.

Use the generated test certificate only in a dedicated local test trust store
or browser profile; do not disable certificate verification, install it in a
production device's general trust store, or expose the listener publicly.
The certificate is valid for one day and 127.0.0.1 only. For command-line API
testing use `curl --cacert <printed-certificate-path>`. Never point a test
build at the live API. A device/emulator test needs a separately approved
debug-only trusted certificate and loopback forwarding; physical-device TLS
and signing are not established by this launcher.

## Manual checks

| Role / service | Action | Expected |
| --- | --- | --- |
| Atlas Web staff | Open the printed Atlas Web URL, request sign-in for `synthetic-owner@local.invalid`; type `code staff` in the launcher terminal, enter the displayed synthetic code in Atlas Web | Staff sees Otya Test Company, Main branch, Demo product, and seeded overview |
| Atlas Web staff | Create a branch and a test catalog product | Authorized operations succeed; repeated SKU is rejected; no live financial execution |
| Atlas Web visitor | Sign out and sign in as `synthetic-visitor@local.invalid`; type `code visitor` | No company membership or staff records |
| Otya Client/API | Request a code using `synthetic-customer@local.invalid`; type `code customer` | Customer profile, demo notice, demo record and a synthetic 3,000 UGX receipt; no staff endpoints |
| Customer private records | Create an object, read it, mark the notice read, delete the object | Own data only; exact retries are safe; deleted IDs cannot be reused |
| Recovery | Run the automated suite above | Synthetic archive restoration, session continuity, old-primary fencing and tamper rejection |
| Email | Request synthetic codes; run the email tests | Encrypted local inbox; no real mail is delivered |
| MTN/Airtel | Run mobile-provider evidence and connector status tests | Exact authenticated fixture matching; no posting, retry or provider calls |

Type `quit` in the launcher terminal to stop and remove temporary synthetic
data. Restarting creates a fresh fixture. The operator-only code command never
exposes the inbox via HTTP; use it only for these synthetic accounts.

## Still required before production

- Approved live TLS and signed Android build; real device UI and accessibility
  acceptance; customer production API integration.
- Private Atlas Web ingress with authentication, staging acceptance, and
  production backup credential verification. Do not expose this localhost
  rehearsal through a public tunnel.
- Physically independent backup copies with verified restoration, live MTA
  delivery/receiving, multi-site fencing and operator recovery procedure.
- MTN/Airtel merchant approval, sandbox acceptance and separately provisioned
  production connector credentials. No real transactions in this checklist.
