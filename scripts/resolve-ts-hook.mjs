/** Lets node:test load the app's extensionless TypeScript imports. */
export async function resolve(specifier, context, nextResolve) {
  const relative = specifier.startsWith('./') || specifier.startsWith('../')
  const hasExt = /\.[cm]?[jt]sx?$|\.json$|\.mjs$/.test(specifier)
  if (relative && !hasExt) {
    return nextResolve(`${specifier}.ts`, context)
  }
  return nextResolve(specifier, context)
}
