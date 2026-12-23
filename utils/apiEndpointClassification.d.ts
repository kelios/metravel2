export type ApiEndpointClassification = 'metro-self-proxy' | 'loopback' | 'other'
export function classifyApiEndpoint(parsed?: Pick<URL, 'hostname' | 'port'> | null): ApiEndpointClassification
