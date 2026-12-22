import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      // Only Next's bundler can resolve these specifiers.
      'next/image': fileURLToPath(new URL('./test/stubs/next-image.tsx', import.meta.url)),
      'next/navigation': fileURLToPath(new URL('./test/stubs/next-navigation.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'src/**/*.tsx'],
      exclude: ['src/**/*.d.ts', 'src/cli/bin.ts'],
    },
  },
})
