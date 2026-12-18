// The app's own API suites, run against the real backend instead of the built-in mock: proves that both
// follow the same contract. Suites that reach into the mock's data (load/save) are covered by supabase/tests.
const { jest: base } = require('./package.json');

module.exports = {
  ...base,
  globalSetup: '<rootDir>/backend-tests/globalSetup.js',
  globalTeardown: '<rootDir>/backend-tests/globalTeardown.js',
  testMatch: ['account', 'admin', 'adminPanel', 'authFlow', 'authScreens', 'catalogCart', 'checkoutOrders', 'delivery', 'favouritesDetails', 'location', 'notifications', 'productSizes', 'productSizesForm', 'productSizesShopping', 'screensSmoke', 'sellerRegistration', 'serviceRange', 'shopApplications', 'shopkeeper', 'shopManagement', 'tracking'].map((n) => `<rootDir>/src/__tests__/${n}.test.js`),
  moduleNameMapper: { '/services/devMocks$': '<rootDir>/backend-tests/bridge.js', '^\\./devMocks$': '<rootDir>/backend-tests/bridge.js', '/services/devMocks/mockAuth$': '<rootDir>/backend-tests/bridge.js' },
  maxWorkers: 1, // one database
};
