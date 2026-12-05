import { describe, expect, it } from 'vitest'
import { agyDialogOf } from './agyDialog.ts'
import { dialogKeys } from './claudeDialog.ts'

const rule = '─'.repeat(80)

describe('agyDialogOf', () => {
  it('parses an Antigravity Command permission dialog with ">" cursor, heading above rule, and strips footer hints', () => {
    const screen = [
      '● Ran 3 commands (ls -la · grep · xcodebuild)',
      '',
      'Command',
      rule,
      '',
      'Reason: Allows modifying provisioning assets outside the workspace.',
      'Requesting permission for:',
      '   xcodebuild -scheme Canary archive',
      '',
      'Run this command?',
      '> 1. Yes, run command',
      "  2. Yes, and always allow in this conversation for commands that start with 'xcodebuild'",
      "  3. Yes, and always allow for commands that start with 'xcodebuild' (Persist to settings.json)",
      '  4. No, cancel',
      '',
      '  ↑/↓ Navigate · tab Amend · ctrl+g edit/expand command',
      'esc to cancel                                              auto · Gemini 4 Neon · high',
    ].join('\n')

    const parsed = agyDialogOf(screen)
    expect(parsed).not.toBeNull()
    expect(parsed?.picked).toBe(1)
    expect(parsed?.dialog.title).toBe('Command')
    expect(parsed?.dialog.body).toContain('Reason: Allows modifying provisioning assets')
    expect(parsed?.dialog.body).toContain('Run this command?')
    expect(parsed?.dialog.raw).not.toContain('↑/↓ Navigate')
    expect(parsed?.dialog.raw).not.toContain('esc to cancel')
    expect(parsed?.dialog.options).toEqual([
      { n: 1, label: 'Yes, run command' },
      { n: 2, label: "Yes, and always allow in this conversation for commands that start with 'xcodebuild'" },
      {
        n: 3,
        label: "Yes, and always allow for commands that start with 'xcodebuild' (Persist to settings.json)",
      },
      { n: 4, label: 'No, cancel' },
    ])
    expect(parsed && dialogKeys(parsed, 1)).toEqual(['enter'])
    expect(parsed && dialogKeys(parsed, 3)).toEqual(['down', 'down', 'enter'])
  })

  it('returns null when the normal Antigravity input box is visible', () => {
    const idleScreen = [
      '  Desktop is much better for the upload.',
      '',
      rule,
      '>',
      rule,
      '? for shortcuts                                            auto · Gemini 4 Neon · high',
    ].join('\n')
    expect(agyDialogOf(idleScreen)).toBeNull()
  })

  it('filters out free-text Other options and treats multi-select checkbox dialogs as read-only', () => {
    const questionScreen = [
      rule,
      'Which approach should we take?',
      '  1. Tailscale OTA',
      '> 2. TestFlight',
      '  3. Other',
      '',
      '  ↑/↓ Navigate · enter to select',
    ].join('\n')
    const single = agyDialogOf(questionScreen)
    expect(single?.picked).toBe(2)
    expect(single?.dialog.title).toBe('Which approach should we take?')
    expect(single?.dialog.options).toEqual([
      { n: 1, label: 'Tailscale OTA' },
      { n: 2, label: 'TestFlight' },
    ])
    expect(single && dialogKeys(single, 1)).toEqual(['up', 'enter'])

    const multiScreen = [
      rule,
      'Pick targets',
      '> 1. [ ] iOS',
      '  2. [x] macOS',
      '  ↑/↓ Navigate · space to toggle',
    ].join('\n')
    const multi = agyDialogOf(multiScreen)
    expect(multi?.dialog.options).toBeUndefined()
    expect(multi?.picked).toBeUndefined()
  })

  it('keeps stable dialog IDs even if ANSI codes or status bar metadata change', () => {
    const body = ['Command', rule, 'Run this command?', '> 1. Yes, run command', '  2. No, cancel'].join('\n')
    const a = agyDialogOf(`\x1b[1m${body}\x1b[0m\nesc to cancel   auto · Gemini 4 Neon · high`)
    const b = agyDialogOf(`${body}\nesc to cancel   plan · Gemini 4 Carbon · medium`)
    expect(a?.dialog.id).toBe(b?.dialog.id)
  })
})
