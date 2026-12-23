/* global module */
const SELF_PROXY_PORTS = new Set(['8081', '8082', '8085', '19006'])

// Host/port classification is independent of platform. Web/native callers own
// their distinct fallback and warning policy; no environment or RN imports.
function classifyApiEndpoint(parsed) {
  const host = String(parsed?.hostname || '').trim().toLowerCase()
  const port = String(parsed?.port || '').trim()
  const loopback = host === 'localhost' || host === '127.0.0.1' || host === '::1'
  if (!loopback) return 'other'
  return SELF_PROXY_PORTS.has(port) ? 'metro-self-proxy' : 'loopback'
}

module.exports = { classifyApiEndpoint }
