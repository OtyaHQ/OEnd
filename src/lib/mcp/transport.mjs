// Shared stateless MCP transport guards. Public and private authorization and
// body-size limits remain separate at their respective entrypoints.
export class McpBodyTooLargeError extends Error {
  constructor() { super('mcp_body_too_large'); this.name = 'McpBodyTooLargeError' }
}

function cancelBody(body) {
  try { void body?.cancel().catch(() => {}) } catch {}
}

export async function readBoundedUtf8(message, maxBytes, { preserveBom = false } = {}) {
  const declared = Number(message.headers.get('content-length') || 0)
  if (declared > maxBytes) {
    cancelBody(message.body)
    throw new McpBodyTooLargeError()
  }
  if (!message.body) return ''
  const reader = message.body.getReader()
  // Signed raw bodies must round-trip every valid UTF-8 byte, including BOM.
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: preserveBom })
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) throw new McpBodyTooLargeError()
      if (value.byteLength > 0) {
        const decoded = decoder.decode(value, { stream: true })
        if (decoded) chunks.push(decoded)
      }
    }
    chunks.push(decoder.decode())
    return chunks.join('')
  } catch (error) {
    cancelBody(reader)
    throw error
  } finally {
    try { reader.releaseLock() } catch {}
  }
}

export function isRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

export function validRpcId(id) {
  return typeof id === 'string' || (typeof id === 'number' && Number.isSafeInteger(id))
}

export function validRpcRequest(message) {
  return isRecord(message)
    && message.jsonrpc === '2.0'
    && validRpcId(message.id)
    && typeof message.method === 'string'
    && message.method.length > 0
    && isRecord(message.params)
}

export function validClientMeta(params) {
  if (!isRecord(params) || !isRecord(params._meta)) return false
  const meta = params._meta
  const clientInfo = meta['io.modelcontextprotocol/clientInfo']
  const clientInfoValid = clientInfo === undefined
    || (isRecord(clientInfo)
      && typeof clientInfo.name === 'string' && clientInfo.name.length > 0
      && typeof clientInfo.version === 'string' && clientInfo.version.length > 0)
  return typeof meta['io.modelcontextprotocol/protocolVersion'] === 'string'
    && clientInfoValid
    && isRecord(meta['io.modelcontextprotocol/clientCapabilities'])
}

export function correlationId(request) {
  const ray = request.headers.get('CF-Ray') || ''
  if (/^[a-f0-9]{16,32}(?:-[a-z0-9]{1,12})?$/i.test(ray)) return ray
  return crypto.randomUUID()
}
