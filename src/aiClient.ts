export type ApiProvider = "openai" | "anthropic"

interface ChatMessage {
  role: "user" | "assistant" | "system"
  content: string
}

interface OpenAIChatCompletion {
  choices: Array<{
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
    try {
      await this.generateCommitMessage(
        "Reply with exactly: ok",
        "ping"
      )
      return true
    } catch {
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
    if (this.provider === "anthropic") {
      return this.generateWithAnthropic(systemPrompt, changes)
    }

    return this.generateWithOpenAI(systemPrompt, changes)
  }

  private async generateWithOpenAI(
    systemPrompt: string,
    changes: string
  ): Promise<string> {
    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: changes },
    ]

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: 0.3,
        max_tokens: 256,
        top_p: 0.95,
        stream: false,
      }),
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`API Error (${response.status}): ${error}`)
    }

    const data = (await response.json()) as OpenAIChatCompletion
    const message = data.choices[0]?.message?.content

    if (!message) {
      throw new Error("No response received from the API")
    }

    return message.trim()
  }

  private async generateWithAnthropic(
    systemPrompt: string,
    changes: string
  ): Promise<string> {
    const response = await fetch(`${this.baseUrl}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 256,
        temperature: 0.3,
        system: systemPrompt,
        messages: [{ role: "user", content: changes }],
      }),
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`API Error (${response.status}): ${error}`)
    }

    const data = (await response.json()) as AnthropicMessageResponse
    const message = data.content
      .filter((block) => block.type === "text" && block.text)
      .map((block) => block.text)
      .join("\n")
      .trim()

    if (!message) {
      throw new Error("No response received from the API")
    }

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
