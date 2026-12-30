// Fills in what Safari before iOS 15.4 lacks and the libraries use. Imported first in index.js.
// Browsers too old to read the app at all get a message from public/index.html instead.

function fromEnd(list, test, self) {
  for (let i = list.length - 1; i >= 0; i -= 1) if (test.call(self, list[i], i, list)) return i;
  return -1;
}

function at(index) {
  const i = Math.trunc(index) || 0;
  return this[i < 0 ? this.length + i : i];
}

/** Plain data only (objects, arrays, values): all the app's libraries copy. */
function copyData(value) {
  if (Array.isArray(value)) return value.map(copyData);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copyData(item)]));
}

function add(target, name, value) {
  if (!target[name]) Object.defineProperty(target, name, { value, writable: true, configurable: true, enumerable: false });
}

export function addMissingFeatures(scope) {
  add(scope.Array.prototype, 'at', at);
  add(scope.String.prototype, 'at', at);
  add(scope.Array.prototype, 'findLastIndex', function findLastIndex(test, self) {
    return fromEnd(this, test, self);
  });
  add(scope.Array.prototype, 'findLast', function findLast(test, self) {
    return this[fromEnd(this, test, self)];
  });
  add(scope.Object, 'hasOwn', (object, key) => Object.prototype.hasOwnProperty.call(object, key));
  add(scope, 'structuredClone', copyData);
}

if (typeof document !== 'undefined') addMissingFeatures(globalThis);
