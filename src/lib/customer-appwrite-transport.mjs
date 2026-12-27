// Appwrite is a delivery adapter, not the durable Otya inbox. The eventual
// dispatcher must resolve an authorized, opted-in target from Otya device
// records. Never invoke both this adapter and direct FCM for a single event.
const PROJECTS = Object.freeze({staging:'otya-client-staging',production:'6b30a85b0007421613d7'});
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/;
const EVENT = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const URL = 'https://fra.cloud.appwrite.io/v1/messaging/messages/push';

export function createCustomerAppwriteTransport({ enabled=false, projectId, environment, getMessagingKey, fetchImpl=fetch }={}) {
  return async function sendInboxHint(device, eventId) {
    if (enabled !== true) return {status:'disabled'};
    if (!Object.hasOwn(PROJECTS,environment) || PROJECTS[environment] !== projectId || typeof getMessagingKey !== 'function') {
      return {status:'configuration_required'};
    }
    if (!device || device.product !== 'otya-client' || device.environment !== environment ||
      device.projectId !== projectId || device.active !== true || device.pushAllowed !== true ||
      typeof device.appwriteTargetId !== 'string' || !ID.test(device.appwriteTargetId) ||
      typeof eventId !== 'string' || !EVENT.test(eventId)) return {status:'skipped'};
    // Stable ID across queue retries, unique to environment, event and target.
    const raw = new TextEncoder().encode(JSON.stringify(['otya-appwrite-push-v1',projectId,eventId,device.appwriteTargetId]));
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',raw));
    const messageId = 'otya-' + Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('').slice(0,30);
    let key;
    try { key = await getMessagingKey({projectId,environment}); } catch { return {status:'configuration_required'}; }
    if (typeof key !== 'string' || !/^[\x21-\x7e]{32,4096}$/.test(key)) return {status:'configuration_required'};
    let response;
    try {
      response = await fetchImpl(URL,{
        method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
        headers:{'X-Appwrite-Project':projectId,'X-Appwrite-Key':key,'Content-Type':'application/json'},
        body:JSON.stringify({messageId,targets:[device.appwriteTargetId],title:'Otya',
          body:'You have an update. Open Otya to view it.',data:{kind:'inbox_refresh'},priority:'normal',draft:false}),
      });
    } catch {return {status:'unknown',messageId};}
    void response.body?.cancel().catch(()=>undefined);
    // Accepted by a provider does not mean read or delivered to a handset.
    if (response.ok) return {status:'accepted',messageId};
    // A duplicate message ID or an ambiguous response needs reconciliation,
    // never a new ID, direct-FCM fallback or a second SMS.
    if (response.status === 409 || response.status >= 500 || response.status === 408) return {status:'unknown',messageId};
    if (response.status === 429) return {status:'retry_later',messageId};
    if ([401,403,404].includes(response.status)) return {status:'configuration_required'};
    return {status:'rejected',messageId};
  };
}
