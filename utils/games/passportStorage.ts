/** The traveller passport is web-only until native game screens are available. */
export function passportStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  return null
}
