# Private cross-repository validation access

**Purpose:** allow the OEnd GitHub Actions validation workflow to check out the private Opoint and Omy Play repositories before any coordinated Otya release.

## Required secret

Create one repository or organization Actions secret named:

`OTYA_CROSS_REPO_READ_TOKEN`

Use a GitHub fine-grained personal access token or an approved GitHub App installation token that can read only these private repositories:

- `OtyaHQ/OPoint`
- `OtyaHQ/Omy_Play`

Required repository permissions:

- **Contents: Read-only**
- Metadata is granted automatically by GitHub.

Do not grant Contents: write, Actions: write, Administration, Secrets, or workflow permissions. A classic PAT with broad `repo` scope is not preferred when a fine-grained token or GitHub App can be used.

## Why the secret is required

The default `GITHUB_TOKEN` issued to a workflow in `OtyaHQ/OEnd` is scoped to OEnd. It cannot automatically read the separate private Opoint and Omy Play repositories. Anonymous `git clone` therefore fails for both repositories.

The deployment validation job uses `actions/checkout` with the read-only token and `persist-credentials: false`. It fetches each repository's `main` branch, records the exact commit SHA, and validates that source. The credential is passed through the checkout action, not embedded in a URL or printed in shell output.

## Operational checks

1. Store the token in OEnd's GitHub Actions secrets (or an organization Actions secret restricted to OEnd).
2. Confirm the token's repository selection is limited to Opoint and Omy Play.
3. Run the OEnd deployment validation workflow with `component=validate-only`.
4. Rotate the token under the normal credential policy and update the secret before expiry.

A missing or insufficient token deliberately fails the validation job with an explicit message. Production deployment remains separately gated by the existing `DEPLOY` confirmation.
