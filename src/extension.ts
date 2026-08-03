import * as vscode from "vscode"
import { TokenManager } from "./tokenManager"
import {
  AiClient,
  ApiProvider,
  DEFAULT_BASE_URLS,
  DEFAULT_MODELS,
} from "./aiClient"
import { GitService } from "./gitService"
import { SYSTEM_PROMPTS } from "./prompts"
import { logger } from "./logger"

let tokenManager: TokenManager
let aiClient: AiClient | null = null
let extensionContext: vscode.ExtensionContext

interface GitRepository {
  rootUri: vscode.Uri
  inputBox: {
    value: string
  }
}

interface GitApi {
  repositories: GitRepository[]
}

interface ScmProviderContext {
  rootUri?: vscode.Uri
}

// @note commit style options
const COMMIT_STYLES = [
  { label: "Default", value: "default", description: "With scope: feat(auth): message" },
  { label: "Simple", value: "simple", description: "Without scope: feat: message" },
  { label: "Short", value: "short", description: "One line: feat: change1; change2" },
]

const PROVIDER_OPTIONS: Array<{
  label: string
  value: ApiProvider
  description: string
}> = [
  {
    label: "OpenAI Compatible",
    value: "openai",
    description: "OpenAI, OpenRouter, Groq, Azure OpenAI, local LLMs, etc.",
  },
  {
    label: "Anthropic Compatible",
    value: "anthropic",
    description: "Anthropic Claude API and compatible proxies",
  },
]

const SETTINGS_OVERRIDE_PREFIX = "lazycommit.override."

/**
 * @note Extension activation entry point
 */
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  extensionContext = context
  logger.activate(context)
  tokenManager = new TokenManager(context)

  logger.info("Activating LazyCommit")

  const token = await tokenManager.getToken()
  if (!isConfigured(token)) {
    logger.warn("Extension is not configured yet")
    showSetupNotification()
  } else if (token) {
    aiClient = createClient(token)
    logger.info(
      `Ready (provider=${getProvider()} baseUrl=${getSetting("baseUrl", "")} model=${getSetting("model", "")})`
    )
  }

  const generateCommand = vscode.commands.registerCommand(
    "lazycommit.generateMessage",
    async (scmProvider?: ScmProviderContext) => {
      await generateCommitMessage(scmProvider)
    }
  )

  const configureCommand = vscode.commands.registerCommand(
    "lazycommit.configure",
    async () => {
      await configureApi()
    }
  )

  const inputTokenCommand = vscode.commands.registerCommand(
    "lazycommit.inputToken",
    async () => {
      await promptForToken()
    }
  )

  const selectProviderCommand = vscode.commands.registerCommand(
    "lazycommit.selectProvider",
    async () => {
      await selectProvider()
    }
  )

  const setBaseUrlCommand = vscode.commands.registerCommand(
    "lazycommit.setBaseUrl",
    async () => {
      await setBaseUrl()
    }
  )

  const selectModelCommand = vscode.commands.registerCommand(
    "lazycommit.selectModel",
    async () => {
      await setModel()
    }
  )

  const selectCommitStyleCommand = vscode.commands.registerCommand(
    "lazycommit.selectCommitStyle",
    async () => {
      await selectCommitStyle()
    }
  )

  const showOutputCommand = vscode.commands.registerCommand(
    "lazycommit.showOutput",
    () => {
      logger.show(false)
    }
  )

  context.subscriptions.push(
    generateCommand,
    configureCommand,
    inputTokenCommand,
    selectProviderCommand,
    setBaseUrlCommand,
    selectModelCommand,
    selectCommitStyleCommand,
    showOutputCommand
  )
}

/**
 * @note Whether required API settings are present
 */
function isConfigured(token?: string): boolean {
  return Boolean(token && getSetting("baseUrl", "") && getSetting("model", ""))
}

/**
 * @note Build AI client from current settings
 */
function createClient(token: string): AiClient {
  const provider = getProvider()
  const baseUrl = getSetting("baseUrl", DEFAULT_BASE_URLS.openai)
  const model = getSetting("model", DEFAULT_MODELS.openai)

  logger.debug(
    `Creating AI client provider=${provider} baseUrl=${baseUrl} model=${model} token=${logger.maskSecret(token)}`
  )

  return new AiClient({
    provider,
    baseUrl,
    apiKey: token,
    model,
  })
}

/**
 * @note Refresh in-memory client if token exists
 */
async function refreshClient(): Promise<void> {
  const token = await tokenManager.getToken()
  aiClient = token ? createClient(token) : null
  logger.info(aiClient ? "AI client refreshed" : "AI client cleared (no token)")
}

function getProvider(): ApiProvider {
  const provider = getSetting("apiProvider", "openai")
  return provider === "anthropic" ? "anthropic" : "openai"
}

/**
 * @note Read setting with globalState fallback when user settings are unwritable
 */
function getSetting(key: string, defaultValue: string): string {
  const override = extensionContext.globalState.get<string>(
    `${SETTINGS_OVERRIDE_PREFIX}${key}`
  )
  if (override) {
    return override
  }

  return vscode.workspace.getConfiguration("lazycommit").get<string>(key) || defaultValue
}

/**
 * @note Persist setting to user config, falling back to globalState on failure
 */
async function updateSetting(key: string, value: string): Promise<void> {
  const config = vscode.workspace.getConfiguration("lazycommit")

  try {
    await config.update(key, value, vscode.ConfigurationTarget.Global)
    await extensionContext.globalState.update(`${SETTINGS_OVERRIDE_PREFIX}${key}`, undefined)
    logger.debug(`Setting updated in user settings: ${key}=${value}`)
  } catch (error) {
    await extensionContext.globalState.update(`${SETTINGS_OVERRIDE_PREFIX}${key}`, value)
    logger.warn(
      `Could not write user settings for ${key}; saved to extension storage instead (${error instanceof Error ? error.message : String(error)})`
    )
  }
}

/**
 * @note Prompt user to complete first-time setup
 */
function showSetupNotification(): void {
  vscode.window
    .showWarningMessage(
      "LazyCommit is not configured. Set your API provider, base URL, token, and model.",
      "Configure"
    )
    .then((selection) => {
      if (selection === "Configure") {
        configureApi()
      }
    })
}

/**
 * @note Guided setup for provider, base URL, token, and model
 */
async function configureApi(): Promise<void> {
  logger.info("Starting API configuration wizard")
  logger.show()

  const providerItem = await vscode.window.showQuickPick(
    PROVIDER_OPTIONS.map((option) => ({
      label: option.label,
      description:
        option.value === getProvider() ? "(current)" : option.description,
      value: option.value,
    })),
    {
      placeHolder: "Select API compatibility mode",
      title: "LazyCommit: Configure API",
    }
  )

  if (!providerItem) {
    return
  }

  const provider = providerItem.value
  await updateSetting("apiProvider", provider)
  logger.info(`Provider selected: ${provider}`)

  const baseUrl = await vscode.window.showInputBox({
    prompt: "Enter API base URL",
    placeHolder: DEFAULT_BASE_URLS[provider],
    value: getSetting("baseUrl", "") || DEFAULT_BASE_URLS[provider],
    ignoreFocusOut: true,
    validateInput: (value) => {
      if (!value.trim()) {
        return "Base URL cannot be empty"
      }
      if (!/^https?:\/\//i.test(value.trim())) {
        return "Base URL must start with http:// or https://"
      }
      return undefined
    },
  })

  if (!baseUrl) {
    logger.warn("Configuration cancelled at base URL step")
    return
  }

  const normalizedBaseUrl = baseUrl.trim().replace(/\/+$/, "")
  await updateSetting("baseUrl", normalizedBaseUrl)
  logger.info(`Base URL set: ${normalizedBaseUrl}`)

  const token = await vscode.window.showInputBox({
    prompt: "Enter API token / key",
    password: true,
    placeHolder: provider === "anthropic" ? "sk-ant-..." : "sk-...",
    ignoreFocusOut: true,
    validateInput: (value) => {
      if (!value.trim()) {
        return "API token cannot be empty"
      }
      return undefined
    },
  })

  if (!token) {
    logger.warn("Configuration cancelled at API token step")
    return
  }

  await tokenManager.saveToken(token.trim())
  logger.info(`API token saved (${logger.maskSecret(token.trim())})`)

  const model = await vscode.window.showInputBox({
    prompt: "Enter model ID",
    placeHolder: DEFAULT_MODELS[provider],
    value: getSetting("model", "") || DEFAULT_MODELS[provider],
    ignoreFocusOut: true,
    validateInput: (value) => {
      if (!value.trim()) {
        return "Model ID cannot be empty"
      }
      return undefined
    },
  })

  if (!model) {
    logger.warn("Configuration cancelled at model ID step")
    return
  }

  await updateSetting("model", model.trim())
  logger.info(`Model set: ${model.trim()}`)
  await refreshClient()

  const shouldTest = await vscode.window.showInformationMessage(
    "LazyCommit configured. Test the connection?",
    "Test",
    "Skip"
  )

  if (shouldTest === "Test" && aiClient) {
    const ok = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: "Testing LazyCommit API connection...",
        cancellable: false,
      },
      async () => aiClient!.validateCredentials()
    )

    if (ok) {
      vscode.window.showInformationMessage("Connection successful!")
    } else {
      logger.show(false)
      vscode.window.showErrorMessage(
        "Connection failed. Check Output > LazyCommit for details."
      )
    }
    return
  }

  vscode.window.showInformationMessage("LazyCommit API configuration saved.")
}

/**
 * @note Prompt user to input API token
 */
async function promptForToken(): Promise<void> {
  const provider = getProvider()
  const token = await vscode.window.showInputBox({
    prompt: "Enter API token / key",
    password: true,
    placeHolder: provider === "anthropic" ? "sk-ant-..." : "sk-...",
    ignoreFocusOut: true,
  })

  if (!token) {
    return
  }

  await tokenManager.saveToken(token.trim())
  logger.info(`API token updated (${logger.maskSecret(token.trim())})`)
  await refreshClient()
  vscode.window.showInformationMessage("API token saved successfully!")
}

/**
 * @note Select OpenAI or Anthropic compatible mode
 */
async function selectProvider(): Promise<void> {
  const current = getProvider()
  const selected = await vscode.window.showQuickPick(
    PROVIDER_OPTIONS.map((option) => ({
      label: option.label,
      description: option.value === current ? "(current)" : option.description,
      value: option.value,
    })),
    {
      placeHolder: "Select API compatibility mode",
      title: "LazyCommit: Select API Provider",
    }
  )

  if (!selected) {
    return
  }

  await updateSetting("apiProvider", selected.value)
  logger.info(`API provider changed to ${selected.value}`)

  const currentBaseUrl = getSetting("baseUrl", "")
  const previousDefaults = Object.values(DEFAULT_BASE_URLS)
  if (!currentBaseUrl || previousDefaults.includes(currentBaseUrl)) {
    await updateSetting("baseUrl", DEFAULT_BASE_URLS[selected.value])
    logger.info(`Base URL reset to default for provider: ${DEFAULT_BASE_URLS[selected.value]}`)
  }

  const currentModel = getSetting("model", "")
  const previousModels = Object.values(DEFAULT_MODELS)
  if (!currentModel || previousModels.includes(currentModel)) {
    await updateSetting("model", DEFAULT_MODELS[selected.value])
    logger.info(`Model reset to default for provider: ${DEFAULT_MODELS[selected.value]}`)
  }

  await refreshClient()
  vscode.window.showInformationMessage(`API provider set to ${selected.label}`)
}

/**
 * @note Set custom API base URL
 */
async function setBaseUrl(): Promise<void> {
  const provider = getProvider()
  const baseUrl = await vscode.window.showInputBox({
    prompt: "Enter API base URL (without trailing path like /chat/completions)",
    placeHolder: DEFAULT_BASE_URLS[provider],
    value: getSetting("baseUrl", DEFAULT_BASE_URLS[provider]),
    ignoreFocusOut: true,
    validateInput: (value) => {
      if (!value.trim()) {
        return "Base URL cannot be empty"
      }
      if (!/^https?:\/\//i.test(value.trim())) {
        return "Base URL must start with http:// or https://"
      }
      return undefined
    },
  })

  if (!baseUrl) {
    return
  }

  const normalizedBaseUrl = baseUrl.trim().replace(/\/+$/, "")
  await updateSetting("baseUrl", normalizedBaseUrl)
  logger.info(`Base URL updated: ${normalizedBaseUrl}`)
  await refreshClient()
  vscode.window.showInformationMessage(`Base URL updated to ${normalizedBaseUrl}`)
}

/**
 * @note Set model ID via input
 */
async function setModel(): Promise<void> {
  const provider = getProvider()
  const model = await vscode.window.showInputBox({
    prompt: "Enter model ID",
    placeHolder: DEFAULT_MODELS[provider],
    value: getSetting("model", DEFAULT_MODELS[provider]),
    ignoreFocusOut: true,
    validateInput: (value) => {
      if (!value.trim()) {
        return "Model ID cannot be empty"
      }
      return undefined
    },
  })

  if (!model) {
    return
  }

  await updateSetting("model", model.trim())
  logger.info(`Model updated: ${model.trim()}`)
  await refreshClient()
  vscode.window.showInformationMessage(`Model set to ${model.trim()}`)
}

/**
 * @note Show commit style selection quick pick
 */
async function selectCommitStyle(): Promise<void> {
  const currentStyle = getSetting("commitFormat", "default")

  const items = COMMIT_STYLES.map((style) => ({
    label: style.label,
    description: style.value === currentStyle ? "(current)" : style.description,
    value: style.value,
  }))

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: "Select commit message style",
    title: "LazyCommit: Select Commit Style",
  })

  if (!selected) {
    return
  }

  await updateSetting("commitFormat", selected.value)
  logger.info(`Commit style changed to ${selected.value}`)
  vscode.window.showInformationMessage(`Commit style changed to ${selected.label}`)
}

/**
 * @note Generate commit message from staged changes
 */
async function generateCommitMessage(scmProvider?: ScmProviderContext): Promise<void> {
  logger.info("Generate commit message requested")
  logger.show()

  const token = await tokenManager.getToken()
  if (!isConfigured(token)) {
    logger.warn("Generate aborted: extension is not configured")
    showSetupNotification()
    return
  }

  if (!aiClient && token) {
    aiClient = createClient(token)
  }

  const targetRepository = getTargetRepository(scmProvider)
  const targetRepoPath = targetRepository?.rootUri.fsPath
  logger.debug(`Target repository: ${targetRepoPath || "(none)"}`)

  const gitService = new GitService()
  let stagedDiff: string | null
  try {
    stagedDiff = await gitService.getStagedDiff(targetRepoPath)
  } catch (error) {
    logger.error("Failed to read staged changes", error)
    logger.show(false)
    const errorMsg = error instanceof Error ? error.message : "Unknown error"
    vscode.window.showErrorMessage(
      `Failed to read staged changes: ${errorMsg}. See Output > LazyCommit.`
    )
    return
  }

  if (!stagedDiff) {
    logger.warn("Generate aborted: no staged changes found")
    vscode.window.showWarningMessage("No staged changes found. Stage some changes first.")
    return
  }

  const format = getSetting("commitFormat", "default")
  logger.info(`Using commit format "${format}" with staged diff (${stagedDiff.length} chars)`)
  const systemPrompt = SYSTEM_PROMPTS[format as keyof typeof SYSTEM_PROMPTS]

  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: "Generating commit message...",
      cancellable: false,
    },
    async () => {
      try {
        const message = await aiClient!.generateCommitMessage(systemPrompt, stagedDiff)

        if (targetRepository) {
          targetRepository.inputBox.value = message
        } else {
          const gitExtension = vscode.extensions.getExtension("vscode.git")
          if (gitExtension) {
            const git = gitExtension.exports.getAPI(1) as GitApi
            const repo = git.repositories[0]
            if (repo) {
              repo.inputBox.value = message
            }
          }
        }

        logger.info("Commit message applied to SCM input box")
        logger.debug(`Generated message:\n${message}`)
      } catch (error) {
        logger.error("Failed to generate commit message", error)
        logger.show(false)
        const errorMsg = error instanceof Error ? error.message : "Unknown error"
        vscode.window.showErrorMessage(
          `Failed to generate commit message: ${errorMsg}. See Output > LazyCommit.`
        )
      }
    }
  )
}

/**
 * @note Resolve current git repository from scm context
 */
function getTargetRepository(scmProvider?: ScmProviderContext): GitRepository | null {
  const gitExtension = vscode.extensions.getExtension("vscode.git")
  if (!gitExtension) {
    return null
  }

  const git = gitExtension.exports.getAPI(1) as GitApi

  if (scmProvider?.rootUri) {
    const scmRoot = scmProvider.rootUri.fsPath
    const matchedByScm = git.repositories.find((repo) => repo.rootUri.fsPath === scmRoot)
    if (matchedByScm) {
      return matchedByScm
    }
  }

  const activeFilePath = vscode.window.activeTextEditor?.document.uri.fsPath
  if (activeFilePath) {
    const matchedByEditor = git.repositories.find((repo) =>
      activeFilePath.startsWith(repo.rootUri.fsPath)
    )
    if (matchedByEditor) {
      return matchedByEditor
    }
  }

  return git.repositories[0] ?? null
}

export function deactivate(): void {}
