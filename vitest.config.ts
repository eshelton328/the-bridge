import { fileURLToPath } from 'node:url'
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { playwright } from '@vitest/browser-playwright'
import { configDefaults, defineConfig } from 'vitest/config'
import { TimedSequencer } from './scripts/testSequencer.ts'

// The web tests that run in the `web-motion` project, not in `web`.
const motionTests = 'src/**/*.motion.test.{ts,tsx}'

// Pure `.test.ts` files in web/src that touch DOM or browser globals stay in the
// Playwright `web` project; all other `.test.ts` files run in Node (`web-node`).
const webDomTsTests = [
  'src/app/colorMode.test.ts',
  'src/app/headerShift.test.ts',
  'src/app/headerTrace.test.ts',
  'src/app/keyboardChatTrace.test.ts',
  'src/app/keyboardProxy.test.ts',
  'src/app/keyboardTrace.test.ts',
  'src/app/keyboardTraceSwitch.test.ts',
  'src/app/launchEnd.test.ts',
  'src/app/launchImages.test.ts',
  'src/app/manifest.test.ts',
  'src/app/mountApp.test.ts',
  'src/app/pageZoom.test.ts',
  'src/app/pendingSkeletons.test.ts',
  'src/app/push/sw.test.ts',
  'src/app/router.test.ts',
  'src/app/textSize.test.ts',
  'src/app/viewport.test.ts',
  'src/blocks/imageUrl.test.ts',
  'src/design/states.test.ts',
  'src/errors/clientErrorSender.test.ts',
  'src/errors/globalHandlers.test.ts',
  'src/errors/reporter.test.ts',
  'src/errors/trayPlace.test.ts',
  'src/lib/inboxClient.test.ts',
  'src/lib/loadFonts.test.ts',
  'src/lib/mermaidSvg.test.ts',
  'src/lib/pageResume.test.ts',
  'src/lib/pushSwitch.test.ts',
  'src/lib/testRender.test.ts',
  'src/pages/projects/liveProjectChats.test.ts',
  'src/pages/workspaces/livePending.test.ts',
  'src/pages/workspaces/liveTranscript.test.ts',
  'src/pages/workspaces/liveTranscriptReport.test.ts',
  'src/pages/workspaces/liveWorkspaces.test.ts',
  'src/pages/workspaces/liveWorkspacesRetry.test.ts',
  'src/pages/workspaces/rewrittenReplies.test.ts',
  'src/state/pushStore.test.ts',
]

// Each project names its Chromium instance, so the names stay unique.
const browser = (name: string) => ({
  enabled: true,
  headless: true,
  provider: playwright(),
  instances: [{ browser: 'chromium' as const, name }],
})

// One config for the repository. `shared`, `contract`, `server`, and `web-node`
// run fast in Node (`pnpm test:fast`); `web`, `web-motion`, and `storybook` run
// in Chromium on demand.
export default defineConfig({
  test: {
    sequence: { sequencer: TimedSequencer },
    projects: [
      {
        test: { name: 'shared', root: './shared', include: ['src/**/*.test.ts'], environment: 'node' },
      },
      {
        test: { name: 'contract', root: './contract', include: ['src/**/*.test.ts'], environment: 'node' },
      },
      {
        test: { name: 'server', root: './server', include: ['src/**/*.test.ts'], environment: 'node' },
      },
      {
        test: {
          name: 'web-node',
          root: './web',
          include: ['src/**/*.test.ts'],
          exclude: [...configDefaults.exclude, motionTests, ...webDomTsTests],
          environment: 'node',
        },
      },
      {
        extends: './web/vite.config.ts',
        test: {
          name: 'web',
          root: './web',
          include: ['src/**/*.test.tsx', ...webDomTsTests],
          exclude: [...configDefaults.exclude, motionTests],
          setupFiles: [fileURLToPath(new URL('./web/src/lib/testSetup.ts', import.meta.url))],
          browser: browser('web'),
        },
      },
      {
        extends: './web/vite.config.ts',
        test: {
          name: 'web-motion',
          root: './web',
          include: [motionTests],
          setupFiles: [fileURLToPath(new URL('./web/src/lib/testSetup.ts', import.meta.url))],
          browser: browser('web-motion'),
        },
      },
      {
        extends: './web/vite.config.ts',
        plugins: [storybookTest({ configDir: './web/.storybook' })],
        server: { warmup: { clientFiles: ['./src/blocks/highlightCode.ts'] } },
        test: { name: 'storybook', root: './web', browser: browser('storybook') },
      },
    ],
  },
})
