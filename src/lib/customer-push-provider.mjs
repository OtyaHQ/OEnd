// Provider-neutral customer inbox hint port. It deliberately chooses a single
// provider when constructed; it never falls back on an ambiguous response.
// A future durable dispatcher must pin the chosen mode to each claimed event.
import { createCustomerFcmTransport } from './customer-fcm-transport.mjs'
import { createCustomerAppwriteTransport } from './customer-appwrite-transport.mjs'

export function createCustomerPushProvider({mode='disabled', fcm, appwrite}={}) {
  if (mode === 'disabled') return async () => ({status:'disabled'})
  const supported = mode === 'direct-fcm' || mode === 'appwrite-fcm'
  if (!supported || !fcm && !appwrite ||
      fcm?.enabled === true && appwrite?.enabled === true ||
      mode === 'direct-fcm' && (fcm?.enabled !== true || appwrite?.enabled === true) ||
      mode === 'appwrite-fcm' && (appwrite?.enabled !== true || fcm?.enabled === true)) {
    return async () => ({status:'configuration_required'})
  }
  const send = mode === 'direct-fcm'
    ? createCustomerFcmTransport({...fcm, enabled:true})
    : createCustomerAppwriteTransport({...appwrite, enabled:true})
  return async (device,eventId) => {
    if (typeof eventId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(eventId)) return {status:'skipped'}
    return send(device,eventId)
  }
}
