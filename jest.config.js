module.exports = {
  testEnvironment: 'jsdom',
  testMatch: ['<rootDir>/src/**/*.test.{js,jsx,ts,tsx}'],
  transform: {
    '^.+\\.(js|jsx|ts|tsx)$': 'babel-jest',
  },
  setupFiles: ['fake-indexeddb/auto'],
  moduleNameMapper: {
    '\\.(css|scss)$': '<rootDir>/jest.styleMock.js',
  },
};
