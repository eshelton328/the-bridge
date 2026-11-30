import { chmodSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isInside, makeOwnDir, pathKind, realPath, removeInside } from './disk.ts'

const root = () => realpathSync(mkdtempSync(join(tmpdir(), 'qa-disk-')))

describe('disk', () => {
  it('tells a folder, nothing and a file or symlink apart, and gives a real path', () => {
    const dir = root()
    writeFileSync(join(dir, 'file'), '')
    symlinkSync(dir, join(dir, 'link'))
    expect([dir, join(dir, 'none'), join(dir, 'file'), join(dir, 'link')].map(pathKind)).toEqual([
      'dir',
      'none',
      'other',
      'other',
    ])
    expect(realPath(join(dir, 'link'))).toBe(dir)
    expect(realPath(join(dir, 'none'))).toBeUndefined()
  })

  it('tells a path in a folder by its parts', () => {
    expect([isInside('/a/b', '/a/b'), isInside('/a/b/c', '/a/b'), isInside('/a/bc', '/a/b')]).toEqual([
      true,
      true,
      false,
    ])
  })

  it('removes a folder tree inside the root only', () => {
    const dir = root()
    mkdirSync(join(dir, 'NCC-1', 'brain', 'notes'), { recursive: true })
    removeInside(dir)(join(dir, 'NCC-1', 'brain'))
    expect(pathKind(join(dir, 'NCC-1', 'brain'))).toBe('none')
    removeInside(dir)(join(dir, 'NCC-1', 'brain'))
    expect(() => {
      removeInside(join(dir, 'NCC-1'))(dir)
    }).toThrow()
    expect(() => {
      removeInside(dir)(join(dir, 'NCC-1', '..', '..'))
    }).toThrow()
    expect(pathKind(dir)).toBe('dir')
  })

  it('makes a 0700 launch folder, and refuses one that is 0755 or a symlink', () => {
    const dir = root()
    makeOwnDir(join(dir, 'a', 'NCC-1'))
    expect(lstatSync(join(dir, 'a', 'NCC-1')).mode & 0o777).toBe(0o700)
    mkdirSync(join(dir, 'open'))
    chmodSync(join(dir, 'open'), 0o755)
    expect(() => {
      makeOwnDir(join(dir, 'open'))
    }).toThrow()
    symlinkSync(join(dir, 'a', 'NCC-1'), join(dir, 'link'))
    expect(() => {
      makeOwnDir(join(dir, 'link'))
    }).toThrow()
  })
})
