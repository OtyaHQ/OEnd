// Shared focus rules for mobile navigation dialogs. Ignore elements which
// cannot receive keyboard focus and restore only the original visible opener.
export function visibleDialogItems(panel) {
  if (!panel) return []
  return Array.from(panel.querySelectorAll(
    'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]',
  )).filter(item => item.tabIndex >= 0 && !item.disabled && item.getClientRects().length > 0
    && !item.closest('[inert],[aria-hidden="true"]'))
}

export function restoreDialogTrigger(trigger) {
  if (trigger?.isConnected && !trigger.disabled && trigger.getClientRects().length > 0
    && !trigger.closest('[inert],[aria-hidden="true"]')) {
    trigger.focus({ preventScroll: true })
  }
}
