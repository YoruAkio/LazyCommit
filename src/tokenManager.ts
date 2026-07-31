import * as vscode from "vscode"

/**
 * @note Manages API token storage using VSCode SecretStorage
 */
export class TokenManager {
  private static readonly TOKEN_KEY = "lazycommit.apiToken"
  private static readonly LEGACY_TOKEN_KEY = "lazycommit.githubToken"
  private context: vscode.ExtensionContext

  constructor(context: vscode.ExtensionContext) {
    this.context = context
  }

  /**
   * @note Save API token to secure storage
   */
  async saveToken(token: string): Promise<void> {
    await this.context.secrets.store(TokenManager.TOKEN_KEY, token)
    // @note clear legacy GitHub Models token if present
    await this.context.secrets.delete(TokenManager.LEGACY_TOKEN_KEY)
  }

  /**
   * @note Get API token from secure storage
   */
  async getToken(): Promise<string | undefined> {
    const token = await this.context.secrets.get(TokenManager.TOKEN_KEY)
    if (token) {
      return token
    }

    // @note one-time migration from old GitHub token key
    const legacyToken = await this.context.secrets.get(TokenManager.LEGACY_TOKEN_KEY)
    if (legacyToken) {
      await this.saveToken(legacyToken)
      return legacyToken
    }

    return undefined
  }

  /**
   * @note Delete API token from secure storage
   */
  async deleteToken(): Promise<void> {
    await this.context.secrets.delete(TokenManager.TOKEN_KEY)
    await this.context.secrets.delete(TokenManager.LEGACY_TOKEN_KEY)
  }
}
