// The QA helper's reads of the disk for a launch (NCC-202): what is at a path, a real path, and the launch folder,
// which must be a real 0700 folder of the helper's own user, so no other user reads a launch's logs or database.
import { lstatSync, mkdirSync, realpathSync, rmSync } from 'node:fs'
import { sep } from 'node:path'

/** A folder, nothing, or something else (a file or a symlink, which is never followed). */
export function pathKind(path: string): 'dir' | 'none' | 'other' {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (stat === undefined) return 'none'
  return stat.isDirectory() ? 'dir' : 'other'
}

/** The real path of `path`, or undefined when it cannot be read. */
export function realPath(path: string): string | undefined {
  try {
    return realpathSync.native(path)
  } catch {
    return undefined
  }
}

/** Whether `path` is `root` or a path in it, by its parts: `/a/bc` is not in `/a/b`. */
export const isInside = (path: string, root: string) => path === root || path.startsWith(root + sep)

/** A remove of a folder tree inside `root` only; it throws for any other path and does nothing when it is not there. */
export const removeInside =
  (root: string) =>
  (path: string): void => {
    if (path === root || !isInside(path, root) || path.split(sep).includes('..'))
      throw new Error('The path is not in the QA state folder')
    rmSync(path, { recursive: true, force: true })
  }

/** Makes the folder `path` with mode 0700; throws unless it is then a real 0700 folder of this user. */
export function makeOwnDir(path: string): void {
  mkdirSync(path, { recursive: true, mode: 0o700 })
  const stat = lstatSync(path)
  if (!stat.isDirectory() || (stat.mode & 0o777) !== 0o700 || stat.uid !== process.getuid?.()) {
    throw new Error('The QA launch folder is not a 0700 folder of this user')
  }
}
