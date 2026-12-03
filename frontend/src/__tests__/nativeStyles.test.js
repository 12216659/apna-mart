/* global __dirname */
// Guards against style helpers that exist on web (react-native-web) but not in React Native
// itself. StyleSheet.absoluteFillObject was removed from React Native; spreading it is a silent
// no-op on phones (it collapsed the map picker to zero height in Expo Go) while web looks fine.
import fs from 'fs';
import path from 'path';
import { StyleSheet } from 'react-native';

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sourceFiles(full);
    return /\.(js|jsx|ts|tsx)$/.test(e.name) ? [full] : [];
  });
}

describe('native-only style pitfalls', () => {
  it('no source file uses StyleSheet.absoluteFillObject', () => {
    const offenders = sourceFiles(path.join(__dirname, '..')).filter((f) =>
      fs
        .readFileSync(f, 'utf8')
        .split('\n')
        .some((line) => /StyleSheet\.absoluteFillObject/.test(line) && !line.trim().startsWith('//'))
    );
    expect(offenders).toEqual([]);
  });

  it('StyleSheet.absoluteFill is a usable fill style', () => {
    expect(StyleSheet.flatten(StyleSheet.absoluteFill)).toMatchObject({ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 });
  });
});
