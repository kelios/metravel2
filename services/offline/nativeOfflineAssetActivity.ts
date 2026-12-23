// Only the startup sweep needs this fence. Mark a generation before any native
// mkdir/download can start; keep it through the uncommitted stage→save gap.
const protectedDirectories = new Set<string>()
let tracking = true
let overflowed = false
export function protectNativeOfflineAssetGeneration(directory: string): void {
  if (!tracking) return
  if (protectedDirectories.size >= 4096) { overflowed = true; return }
  protectedDirectories.add(directory)
}
export function isNativeOfflineAssetGenerationProtected(directory: string): boolean {
  return overflowed || protectedDirectories.has(directory)
}
export function finishNativeOfflineStartupSweep(): void {
  tracking = false
  protectedDirectories.clear()
}
