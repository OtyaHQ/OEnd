// Capabilities are separate from identities. O's public guidance is not an
// owner agent, and possession of a customer account never authorizes staff work.
// The registry is a design contract: restricted capabilities are not enabled
// by this module and must be authorized independently in each backend.
export const O_CAPABILITIES = Object.freeze({
  guest_guidance: Object.freeze({ audience: 'public', access: 'approved_public_content', execution: 'read_only' }),
  customer_assistance: Object.freeze({ audience: 'customer', access: 'verified_own_records_only', execution: 'read_only' }),
  staff_assistance: Object.freeze({ audience: 'staff', access: 'active_membership_and_permission', execution: 'draft_only' }),
  owner_operations: Object.freeze({ audience: 'owner', access: 'verified_owner_and_step_up', execution: 'explicit_approval' }),
  operational_automation: Object.freeze({ audience: 'service', access: 'service_identity_and_scope', execution: 'allowlisted_idempotent_actions' }),
})
