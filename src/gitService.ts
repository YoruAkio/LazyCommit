import * as vscode from "vscode"
import { execFile } from "child_process"
import { promisify } from "util"

const execFileAsync = promisify(execFile)

/** @note Default Node exec maxBuffer is 1MB; lockfile diffs often exceed it */
const GIT_MAX_BUFFER = 50 * 1024 * 1024

const LOCKFILE_PATHSPECS = [
  ":(exclude)bun.lock",
  ":(exclude)package-lock.json",
  ":(exclude)yarn.lock",
  ":(exclude)pnpm-lock.yaml",
  ":(exclude)*.lockb",
]

const LOCKFILE_NAME_RE =
  /(?:^|\/)(bun\.lock|package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$|\.lockb$/

/**
 * @note Git service for interacting with git repository
 */
export class GitService {
  /**
   * @note resolve default git cwd from workspace root
   * @returns workspace folder path or null
   */
  private getDefaultCwd(): string | null {
    const workspaceFolders = vscode.workspace.workspaceFolders
    if (!workspaceFolders || workspaceFolders.length === 0) {
      return null
    }

    return workspaceFolders[0].uri.fsPath
  }

  /**
   * @note Run a git command and return stdout
   */
  private async runGit(cwd: string, args: string[]): Promise<string> {
    const { stdout } = await execFileAsync("git", args, {
      cwd,
      maxBuffer: GIT_MAX_BUFFER,
      encoding: "utf8",
    })
    return stdout
  }

  /**
   * @note Get staged changes diff
   * @param cwd - optional git repository path
   * @returns staged diff string or null if no changes
   */
  async getStagedDiff(cwd?: string): Promise<string | null> {
    const resolvedCwd = cwd || this.getDefaultCwd()
    if (!resolvedCwd) {
      throw new Error("No workspace folder or git repository found")
    }

    const stagedFiles = (await this.runGit(resolvedCwd, ["diff", "--cached", "--name-only"]))
      .trim()
      .split("\n")
      .filter(Boolean)

    if (stagedFiles.length === 0) {
      return null
    }

    // @note omit lockfile bodies — they blow past buffers and are noise for commit messages
    const diff = (
      await this.runGit(resolvedCwd, ["diff", "--cached", "--", ".", ...LOCKFILE_PATHSPECS])
    ).trim()

    const lockFiles = stagedFiles.filter((file) => LOCKFILE_NAME_RE.test(file))
    const lockfileNote =
      lockFiles.length > 0
        ? `Staged lockfile changes (content omitted): ${lockFiles.join(", ")}\n\n`
        : ""

    if (!diff) {
      return `${lockfileNote}Staged files:\n${stagedFiles.map((file) => `- ${file}`).join("\n")}`
    }

    const result = `${lockfileNote}${diff}`
    const maxLength = 8000
    if (result.length > maxLength) {
      return `${result.substring(0, maxLength)}\n... (truncated)`
    }

    return result
  }

  /**
   * @note Get list of staged files
   * @param cwd - optional git repository path
   * @returns array of staged file names
   */
  async getStagedFiles(cwd?: string): Promise<string[]> {
    const resolvedCwd = cwd || this.getDefaultCwd()
    if (!resolvedCwd) {
      return []
    }

    try {
      const stdout = await this.runGit(resolvedCwd, ["diff", "--cached", "--name-only"])
      return stdout.trim().split("\n").filter(Boolean)
    } catch {
      return []
    }
  }
}
