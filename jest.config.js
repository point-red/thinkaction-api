module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  globals: {
    'ts-jest': {
      tsconfig: {
        typeRoots: ['./node_modules/@types', './custom.d.ts'],
      },
    },
  },
  moduleNameMapper: {
    '^axios$': '<rootDir>/node_modules/axios/dist/node/axios.cjs',
  },
  transform: {
    '^.+\\.tsx?$': 'ts-jest', // Transform TypeScript files with ts-jest
    '^.+\\.jsx?$': 'babel-jest', // Transform JavaScript files with babel-jest
  },
  testMatch: ['**/**/*.test.ts'],
};
