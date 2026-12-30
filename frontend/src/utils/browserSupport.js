// What this browser can run (website only).

/** maplibre-gl's worker uses class static blocks, which Safari reads from iOS 16.4. */
export function canRunMap(FunctionCtor = Function) {
  try {
    return Boolean(new FunctionCtor('class A { static {} }'));
  } catch {
    return false;
  }
}
