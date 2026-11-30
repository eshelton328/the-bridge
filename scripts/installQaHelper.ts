// Generates and optionally installs the macOS LaunchAgent plist for the QA helper (NCC-202 / NCC-204, R19).
// Always targets the main clone (`~/ncc-1701/projects/ncc-1701/the-bridge`), never a branch worktree.
// Usage:
//   node scripts/installQaHelper.ts --print
//   node scripts/installQaHelper.ts --install
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const qaHelperLabel = 'com.ncc.qa-helper'

export type QaHelperInstallOptions = {
  readonly home: string
  readonly nodePath: string
  readonly pathEnv: string
  readonly owner: string
  readonly host: string
  readonly repoRoot?: string
}

const xmlEscape = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

export function qaHelperPaths(home: string, repoRoot = join(home, 'ncc-1701', 'projects', 'ncc-1701', 'the-bridge')) {
  const qaRoot = join(home, '.local', 'share', 'ncc', 'qa')
  return {
    repoRoot,
    serverDir: join(repoRoot, 'server'),
    cliPath: join(repoRoot, 'server', 'src', 'qaHelperCli.ts'),
    qaRoot,
    runDir: join(qaRoot, 'run'),
    stateDir: join(qaRoot, 'launches'),
    logDir: join(qaRoot, 'logs'),
    factsPath: join(home, 'ncc-1701', 'engine', 'projects', 'ncc-1701', 'facts', 'qa.json'),
    brainDir: join(home, 'ncc-1701', 'engine'),
    plistPath: join(home, 'Library', 'LaunchAgents', `${qaHelperLabel}.plist`),
  }
}

export function renderQaHelperPlist(options: QaHelperInstallOptions): string {
  const p = qaHelperPaths(options.home, options.repoRoot)
  const envEntries: readonly [string, string][] = [
    ['HOME', options.home],
    ['PATH', options.pathEnv],
    ['QA_HELPER_DIR', p.runDir],
    ['QA_HELPER_FACTS', p.factsPath],
    ['QA_HELPER_STATE', p.stateDir],
    ['QA_HELPER_BRAIN', p.brainDir],
    ['QA_HELPER_OWNER', options.owner],
    ['QA_HELPER_HOST', options.host],
  ]
  const envXml = envEntries
    .map(([k, v]) => `    <key>${xmlEscape(k)}</key>\n    <string>${xmlEscape(v)}</string>`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${qaHelperLabel}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xmlEscape(options.nodePath)}</string>
    <string>${xmlEscape(p.cliPath)}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${xmlEscape(p.serverDir)}</string>
  <key>EnvironmentVariables</key>
  <dict>
${envXml}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${xmlEscape(join(p.logDir, 'stdout.log'))}</string>
  <key>StandardErrorPath</key>
  <string>${xmlEscape(join(p.logDir, 'stderr.log'))}</string>
</dict>
</plist>
`
}

if (import.meta.main) {
  const mode = process.argv[2]
  if (mode !== '--print' && mode !== '--install') {
    process.stderr.write('usage: node scripts/installQaHelper.ts [--print | --install]\n')
    process.exit(2)
  }
  const owner = process.env.QA_HELPER_OWNER?.trim()
  const host = process.env.QA_HELPER_HOST?.trim()
  if (!owner || !host) {
    process.stderr.write('Set QA_HELPER_OWNER and QA_HELPER_HOST before running installQaHelper.ts\n')
    process.exit(2)
  }
  const home = homedir()
  const nodeBinDir = dirname(process.execPath)
  const pathParts = [nodeBinDir, '/opt/homebrew/bin', '/usr/local/bin', join(home, '.local', 'bin'), '/usr/bin', '/bin']
  const options: QaHelperInstallOptions = {
    home,
    nodePath: process.execPath,
    pathEnv: [...new Set(pathParts)].join(':'),
    owner,
    host,
  }
  const plist = renderQaHelperPlist(options)
  if (mode === '--print') {
    process.stdout.write(plist)
  } else {
    const p = qaHelperPaths(home)
    for (const dir of [p.qaRoot, p.runDir, p.stateDir, p.logDir]) {
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      chmodSync(dir, 0o700)
    }
    mkdirSync(dirname(p.plistPath), { recursive: true })
    writeFileSync(p.plistPath, plist, { mode: 0o644 })
    const domain = `gui/${String(process.getuid?.() ?? 501)}`
    try {
      execFileSync('launchctl', ['bootout', `${domain}/${qaHelperLabel}`], { stdio: 'ignore' })
    } catch {
      // Not loaded yet.
    }
    execFileSync('launchctl', ['bootstrap', domain, p.plistPath], { stdio: 'inherit' })
    process.stdout.write(`Installed and started ${qaHelperLabel} (${p.plistPath})\n`)
  }
}
