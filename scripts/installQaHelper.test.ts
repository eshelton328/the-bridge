import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { qaHelperLabel, qaHelperPaths, renderQaHelperPlist } from './installQaHelper.ts'

describe('installQaHelper', () => {
  it('renders a valid launchd plist targeting the main clone and private qa folders', () => {
    const plist = renderQaHelperPlist({
      home: '/home/dev',
      nodePath: '/home/dev/.nvm/versions/node/v24.8.0/bin/node',
      pathEnv: '/home/dev/.nvm/versions/node/v24.8.0/bin:/opt/homebrew/bin:/usr/bin:/bin',
      owner: 'example-owner',
      host: 'machine.example.invalid',
    })
    const paths = qaHelperPaths('/home/dev')
    assert.match(plist, new RegExp(`<string>${qaHelperLabel}</string>`))
    assert.ok(plist.includes(`<string>${paths.cliPath}</string>`))
    assert.ok(plist.includes(`<string>${paths.runDir}</string>`))
    assert.ok(plist.includes(`<string>${paths.stateDir}</string>`))
    assert.ok(plist.includes(`<string>${paths.factsPath}</string>`))
    assert.ok(!plist.includes('-worktrees/'))
  })
})
