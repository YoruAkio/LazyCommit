<div align="center">

# LazyCommit

**Too lazy to write commit messages? Let AI do it for you.**

</div>

---

## Features

- Generate commit messages from staged changes using any OpenAI- or Anthropic-compatible API
- Configurable base URL, API token, and model ID
- Three commit format styles: **Default**, **Simple**, and **Short**
- Secure API token storage using VS Code SecretStorage
- One-click generation from SCM title bar

## Installation

### From VSIX (Recommended)

1. Go to [Releases](https://github.com/YoruAkio/LazyCommit/releases) page
2. Download the latest `.vsix` file
3. Open VS Code
4. Open command palette (`Cmd+Shift+P` / `Ctrl+Shift+P`)
5. Type `Extensions: Install from VSIX...`
6. Select the downloaded `.vsix` file
7. Reload VS Code when prompted

### From Source

```bash
git clone https://github.com/YoruAkio/LazyCommit.git
cd LazyCommit
bun install
bun run compile
bun run package
```

Then install the generated `.vsix` file using the steps above.

## Setup

1. On first use, you'll see a notification to configure LazyCommit
2. Run **LazyCommit: Configure API** (or click **Configure**)
3. Choose compatibility mode:
   - **OpenAI Compatible** — OpenAI, OpenRouter, Groq, Azure OpenAI, Ollama, LM Studio, etc.
   - **Anthropic Compatible** — Anthropic Claude API and compatible proxies
4. Enter your **base URL**, **API token**, and **model ID**
5. Optionally run the connection test when prompted

### Example configurations

| Provider | Mode | Base URL | Example model |
|----------|------|----------|---------------|
| OpenAI | OpenAI Compatible | `https://api.openai.com/v1` | `gpt-4o-mini` |
| Anthropic | Anthropic Compatible | `https://api.anthropic.com/v1` | `claude-sonnet-4-5` |
| OpenRouter | OpenAI Compatible | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` |
| Ollama | OpenAI Compatible | `http://localhost:11434/v1` | `llama3.2` |

> The extension appends `/chat/completions` (OpenAI mode) or `/messages` (Anthropic mode) to your base URL.

## Usage

1. Stage your changes in Git
2. Click the sparkle icon in the Source Control title bar
3. The generated commit message will appear in the commit input box

## Commands

Open command palette (`Cmd+Shift+P` / `Ctrl+Shift+P`) and type "LazyCommit":

| Command | Description |
|---------|-------------|
| `LazyCommit: Generate Commit Message` | Generate commit message from staged changes |
| `LazyCommit: Configure API` | Guided setup for provider, base URL, token, and model |
| `LazyCommit: Input API Token` | Update the API token |
| `LazyCommit: Select API Provider` | Switch OpenAI / Anthropic compatibility mode |
| `LazyCommit: Set Base URL` | Change the API base URL |
| `LazyCommit: Set Model ID` | Change the model ID |
| `LazyCommit: Select Commit Style` | Switch between default, simple, and short style |
| `LazyCommit: Show Output` | Open the LazyCommit Output channel for logs |

Logs are also written to **View → Output → LazyCommit** during configuration, generation, and API errors.

## Configuration

| Setting | Description | Default |
|---------|-------------|---------|
| `lazycommit.apiProvider` | `openai` or `anthropic` compatibility mode | `openai` |
| `lazycommit.baseUrl` | API base URL | `https://api.openai.com/v1` |
| `lazycommit.model` | Model ID for commit generation | `gpt-4o-mini` |
| `lazycommit.commitFormat` | Commit format style (`default`, `simple`, or `short`) | `default` |

The API token is stored securely in VS Code SecretStorage and is not written to `settings.json`.

### Commit Formats

**Default** - Includes scope:
```
feat(auth): implement complete authentication flow

- add JWT refresh token rotation
- implement password reset API
- add login rate limiting
```

**Simple** - No scope:
```
feat: implement checkout improvements

- add promo code validation
- fix cart quantity sync
- add order confirmation email
```

**Short** - One line with semicolons:
```
feat: add login; fix validation; update UI
```

## Requirements

- VS Code 1.85.0 or higher
- An OpenAI-compatible or Anthropic-compatible API endpoint and token

## Migration note

GitHub Models was retired on July 30, 2026. LazyCommit no longer uses `models.github.ai`. Reconfigure with **LazyCommit: Configure API** using your preferred provider.

## Contributing

Contributions are welcome! Please open an issue or submit a pull request.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
