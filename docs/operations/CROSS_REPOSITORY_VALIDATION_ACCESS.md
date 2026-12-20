# Private cross-repository validation access

**Purpose:** allow the OEnd GitHub Actions validation workflow to check out the private Opoint and Omy Play repositories before any coordinated Otya release.

## Required secret

Create one repository or organization Actions secret named:

`OTYA_CROSS_REPO_READ_TOKEN`

Use a GitHub fine-grained personal access token or an approved GitHub App installation token that can read only these private repositories:

- `OtyaHQ/OPoint`
- `OtyaHQ/Omy`

Required repository permissions:

- **Contents: Read-only**
- Metadata is granted automatically by GitHub.

Do not grant Contents: write, Actions: write, Administration, Secrets, or workflow permissions. A classic PAT with broad `repo` scope is not preferred when a fine-grained token or GitHub App can be used.

## Why the secret is required

The default `GITHUB_TOKEN` issued to a workflow in `OtyaHQ/OEnd` is scoped to OEnd. It cannot automatically read the separate private Opoint and Omy Play repositories. If these repositories are private, anonymous cloning cannot access them. Public source can be validated without the dedicated token.

The deployment validation job uses `actions/checkout` with the read-only token and `persist-credentials: false`. It fetches each repository's `main` branch, records the exact commit SHA, and validates that source. The credential is passed through the checkout action, not embedded in a URL or printed in shell output.

## Operational checks

1. Store the token in OEnd's GitHub Actions secrets (or an organization Actions secret restricted to OEnd).
2. Confirm the token's repository selection is limited to Opoint and Omy Play.
3. Run the OEnd deployment validation workflow with `component=validate-only`.
4. Rotate the token under the normal credential policy and update the secret before expiry.

When the token is not configured, CI first checks the public GitHub metadata for both fixed repository IDs, owner ID, exact names, public visibility, active state and main default branch. Only if both are public and match may the default read-only workflow token check out and validate their source; otherwise validation is skipped with a visible notice. In either case the workflow reports `cross_repo_ready=false` and blocks production authorization. The dedicated read token, successful source validation and explicit `DEPLOY` confirmation remain required for production. Backup and operations-readiness credential gates remain mandatory. Operations readiness also uses the verified-public diagnostic path to run the read-only product D1 recovery checks without the dedicated repository token when both repositories are verified public. This does not satisfy the final readiness gate, permit backups, or authorize deployment.
