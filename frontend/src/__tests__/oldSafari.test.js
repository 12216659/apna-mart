// iPhones on older iOS versions: features their Safari lacks are filled in, or the page says to update.
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { Platform } from 'react-native';

import { addMissingFeatures } from '../polyfills';
import { canRunMap } from '../utils/browserSupport';

jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: jest.fn(async () => {
    throw new Error('navigator.permissions API is not available');
  }),
  requestForegroundPermissionsAsync: jest.fn(async () => {
    throw new Error('navigator.permissions API is not available');
  }),
}));

describe('missing JavaScript features (before iOS 15.4)', () => {
  const old = () => {
    class OldArray extends Array {}
    class OldString extends String {}
    ['at', 'findLast', 'findLastIndex'].forEach((k) => Object.defineProperty(OldArray.prototype, k, { value: undefined, configurable: true, writable: true }));
    Object.defineProperty(OldString.prototype, 'at', { value: undefined, configurable: true, writable: true });
    const scope = { Array: OldArray, String: OldString, Object: {} };
    addMissingFeatures(scope);
    return scope;
  };

  it('finds from the end', () => {
    const list = old().Array.from([1, 2, 3, 4]);
    expect(list.findLast((n) => n < 3)).toBe(2);
    expect(list.findLast((n) => n > 9)).toBeUndefined();
    expect(list.findLastIndex((n) => n < 3)).toBe(1);
    expect(list.findLastIndex((n) => n > 9)).toBe(-1);
  });

  it('reads from the end', () => {
    const scope = old();
    const list = scope.Array.from(['a', 'b']);
    expect([list.at(-1), list.at(0), list.at(5), list.at(-3)]).toEqual(['b', 'a', undefined, undefined]);
    expect(new scope.String('xyz').at(-1)).toBe('z');
  });

  it('checks own properties and copies plain data', () => {
    const scope = old();
    expect(scope.Object.hasOwn({ a: 1 }, 'a')).toBe(true);
    expect(scope.Object.hasOwn({ a: 1 }, 'toString')).toBe(false);
    const from = { style: { 0: { opacity: 0 } } };
    const copy = scope.structuredClone(from);
    expect(copy).toEqual(from);
    expect(copy.style).not.toBe(from.style);
  });

  it('leaves newer browsers alone and adds nothing that loops over lists would see', () => {
    const at = Array.prototype.at;
    addMissingFeatures(global);
    expect(Array.prototype.at).toBe(at);
    const seen = [];
    for (const k in old().Array.from(['a'])) seen.push(k);
    expect(seen).toEqual(['0']);
  });
});

describe('location without the permissions API (before iOS 16)', () => {
  const os = Platform.OS;
  const { navigator } = global;
  const load = (answer, platform = 'web') => {
    Platform.OS = platform; // read again on every call, outside the isolated copy
    Object.defineProperty(global, 'navigator', { configurable: true, value: { geolocation: { getCurrentPosition: jest.fn(answer) } } });
    let service;
    jest.isolateModules(() => {
      require('react-native').Platform.OS = platform;
      service = require('../services/locationService');
    });
    return service;
  };
  afterEach(() => {
    Platform.OS = os;
    Object.defineProperty(global, 'navigator', { configurable: true, value: navigator });
  });

  it('asks through the location prompt itself and remembers the yes', async () => {
    const service = load((ok) => ok({ coords: {} }));
    expect(await service.getPermission()).toBe('unknown');
    expect(await service.requestPermission()).toBe('granted');
    expect(await service.getPermission()).toBe('granted');
  });

  it('a refusal is a refusal; no signal is not', async () => {
    expect(await load((ok, no) => no({ code: 1 })).requestPermission()).toBe('denied');
    expect(await load((ok, no) => no({ code: 3 })).requestPermission()).toBe('granted');
  });

  it('phones still report real failures', async () => {
    await expect(load(() => {}, 'ios').getPermission()).rejects.toThrow();
  });
});

describe('the map (its worker needs iOS 16.4)', () => {
  it('is only tried where its code can be read', () => {
    expect(canRunMap(Function)).toBe(true);
    expect(
      canRunMap(function Old() {
        throw new SyntaxError('Unexpected token');
      })
    ).toBe(false);
  });
});

describe('the web page', () => {
  const file = join(process.cwd(), 'public/index.html');
  const page = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const script = (page.match(/<script id="old-browser-check">([\s\S]*?)<\/script>/) || [])[1];
  const run = (FunctionCtor) => {
    const root = { innerHTML: '' };
    new Function('Function', 'document', script)(FunctionCtor, { getElementById: () => root });
    return root.innerHTML;
  };

  it('asks for an update when the browser cannot read the app at all', () => {
    expect(
      run(function TooOld() {
        throw new SyntaxError('Unexpected token');
      })
    ).toMatch(/update/i);
  });

  it('says nothing in a browser that can', () => {
    expect(run(Function)).toBe('');
  });
});
