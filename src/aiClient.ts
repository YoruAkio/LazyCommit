import { logger } from "./logger"

export type ApiProvider = "openai" | "anthropic"

interface ChatMessage {
  role: "user" | "assistant" | "system"
  content: string
}

interface OpenAIChatCompletion {
  choices: Array<{
    finish_reason?: string
    message?: {
      content?: string | null
    }
  }>
}

interface AnthropicMessageResponse {
  content: Array<{
    type: string
    text?: string
  }>
}

export interface AiClientConfig {
  provider: ApiProvider
  baseUrl: string
  apiKey: string
  model: string
}

/**
 * @note OpenAI / Anthropic compatible chat client for commit generation
 */
export class AiClient {
  private provider: ApiProvider
  private baseUrl: string
  private apiKey: string
  private model: string

  constructor(config: AiClientConfig) {
    this.provider = config.provider
    this.baseUrl = normalizeBaseUrl(config.baseUrl)
    this.apiKey = config.apiKey
    this.model = config.model
  }

  /**
   * @note Validate credentials with a lightweight request
   */
  async validateCredentials(): Promise<boolean> {
    logger.info(
      `Testing connection (${this.provider}) ${this.baseUrl} model=${this.model}`
    )

    try {
      await this.generateCommitMessage("Reply with exactly: ok", "ping")
      logger.info("Connection test succeeded")
      return true
    } catch (error) {
      logger.error("Connection test failed", error)
      return false
    }
  }

  /**
   * @note Generate commit message from staged changes
   */
  async generateCommitMessage(
    systemPrompt: string,
    changes: string
  ): Promise<string> {
    logger.info(
      `Generating commit message via ${this.provider} model=${this.model} diffChars=${changes.length}`
    )

    if (this.provider === "anthropic") {
      return this.generateWithAnthropic(systemPrompt, changes)
    }

    return this.generateWithOpenAI(systemPrompt, changes)
  }

  private async generateWithOpenAI(
    systemPrompt: string,
    changes: string
  ): Promise<string> {
    const url = `${this.baseUrl}/chat/completions`
    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: changes },
    ]

    logger.debug(`POST ${url}`)

    const startedAt = Date.now()
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: 0.3,
        max_tokens: 4096,
        top_p: 0.95,
        stream: false,
      }),
    })

    const elapsedMs = Date.now() - startedAt

    if (!response.ok) {
      const error = await response.text()
      logger.error(`OpenAI-compatible API returned ${response.status} in ${elapsedMs}ms`, error)
      throw new Error(`API Error (${response.status}): ${error}`)
    }

    const data = (await response.json()) as OpenAIChatCompletion
    const choice = data.choices[0]
    const message = choice?.message?.content

    if (!message) {
      if (choice?.finish_reason === "length") {
        logger.error("OpenAI-compatible API hit token limit before producing content (reasoning exhausted tokens)")
        throw new Error("Token limit reached before commit message was generated")
      }
      logger.error("OpenAI-compatible API returned an empty response")
      throw new Error("No response received from the API")
    }

    logger.info(`OpenAI-compatible API succeeded in ${elapsedMs}ms (${message.length} chars)`)
    return message.trim()
  }

  private async generateWithAnthropic(
    systemPrompt: string,
    changes: string
  ): Promise<string> {
    const url = `${this.baseUrl}/messages`
    logger.debug(`POST ${url}`)

    const startedAt = Date.now()
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 4096,
        temperature: 0.3,
        system: systemPrompt,
        messages: [{ role: "user", content: changes }],
      }),
    })

    const elapsedMs = Date.now() - startedAt

    if (!response.ok) {
      const error = await response.text()
      logger.error(`Anthropic-compatible API returned ${response.status} in ${elapsedMs}ms`, error)
      throw new Error(`API Error (${response.status}): ${error}`)
    }

    const data = (await response.json()) as AnthropicMessageResponse
    const message = data.content
      .filter((block) => block.type === "text" && block.text)
      .map((block) => block.text)
      .join("\n")
      .trim()

    if (!message) {
      logger.error("Anthropic-compatible API returned an empty response")
      throw new Error("No response received from the API")
    }

    logger.info(`Anthropic-compatible API succeeded in ${elapsedMs}ms (${message.length} chars)`)
    return message
  }
}

/**
 * @note Strip trailing slash from base URL
 */
function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "")
}

export const DEFAULT_BASE_URLS: Record<ApiProvider, string> = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
}

export const DEFAULT_MODELS: Record<ApiProvider, string> = {
  openai: "gpt-4o-mini",
  anthropic: "claude-sonnet-4-5",
}
