import * as vscode from "vscode"

type LogLevel = "INFO" | "WARN" | "ERROR" | "DEBUG"

/**
 * @note LazyCommit Output channel logger for VS Code / VSCodium
 */
class Logger {
  private channel: vscode.OutputChannel | null = null

  /**
   * @note Create and register the Output channel
   */
  activate(context: vscode.ExtensionContext): void {
    this.channel = vscode.window.createOutputChannel("LazyCommit")
    context.subscriptions.push(this.channel)
  }

  /**
   * @note Reveal the LazyCommit Output channel
   */
  show(preserveFocus = true): void {
    this.channel?.show(preserveFocus)
  }

  info(message: string): void {
    this.write("INFO", message)
  }

  warn(message: string): void {
    this.write("WARN", message)
  }

  error(message: string, error?: unknown): void {
    if (error === undefined) {
      this.write("ERROR", message)
      return
    }

    const detail = error instanceof Error ? error.message : String(error)
    this.write("ERROR", `${message}: ${detail}`)
  }

  debug(message: string): void {
    this.write("DEBUG", message)
  }

  /**
   * @note Mask secrets before logging (keeps prefix for identification)
   */
  maskSecret(value: string): string {
    const trimmed = value.trim()
    if (trimmed.length <= 8) {
      return "***"
    }

    return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`
  }

  private write(level: LogLevel, message: string): void {
    if (!this.channel) {
      return
    }

    const timestamp = new Date().toISOString()
    this.channel.appendLine(`[${timestamp}] [${level}] ${message}`)
  }
}

export const logger = new Logger()
