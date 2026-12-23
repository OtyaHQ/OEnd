# Optional owned Linux server rehearsal

This package runs the same tested synthetic OID/OEnd customer stack on a Linux host without Cloudflare, AWS, Resend or GitHub access. It is not a production deployment or a public customer app. No installation or start occurs automatically.

Prerequisites:

- A reviewed OEnd source release and a verified Node 24 Linux runtime at `/opt/otya/node/bin/node`. No runtime npm packages or internet are needed for this slice.
- A dedicated unprivileged `otya-rehearsal` user and group. Source and runtime are read-only to this user; the operator must control their integrity.
- Existing private data/witness directories (0700, owned by that user) at the two paths in the example. Keep the witness separate from the customer directory. The shared filesystem must support exclusive creation and atomic rename; this is not distributed fencing.
- Copy the example config to `/etc/otya/customer-host.json`, owned by the service user, mode 0600. Generate four distinct cryptographically random 32-byte hex keys, each in its own private 0600 file, using your approved key-custody procedure. Never commit them or put them in command arguments. Keep archive keys separate and hold recoverable copies securely offline.

The unit intentionally has no automatic restart or boot installation section, no public port exposure, no production data access, and no timer or automated promotion. Install and start it manually only after reviewing those paths and Linux service hardening on the target. Verify the unit with `systemd-analyze verify` before installing. The service uses loopback only; optional local Atlas service access also uses explicitly configured loopback. Do not expose the rehearsal through any reverse proxy or Cloudflare tunnel.

For a cold backup, stop the service gracefully and verify it has stopped. Use the existing private operator CLI and independently administered encrypted volumes. Before promotion, verify the independent backup copies using `backup-verify`, then restore a new inactive candidate under the shared authority. Promotion requires the latest digest, exact candidate bytes and expected active site. A crash may leave a lock: do not clear it or restart a former primary until all writers are independently fenced. Use the existing operator procedure rather than an unattended failover timer.

The unit is a preparation artifact; on-host installation, target Linux sandbox enforcement, live recovery, TLS ingress, real mail and actual multi-machine failover still require separate acceptance.
