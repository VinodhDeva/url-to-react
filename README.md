# url-to-react

**An agent skill that rebuilds the UI of a running web app as React components in your own codebase.**

Give your AI coding tool a URL. The skill opens the page in a real browser, measures it, turns the measurements into a design spec, and writes components that follow your project's stack. Then it compares the result with the original and fixes the differences.

- **The source page decides the look:** layout, colours, type, spacing, icons, hover and focus styles, and changes between screen sizes.
- **Your codebase decides the code:** framework, styling method, icon library, naming and existing components are detected and followed.
- **Works in many AI tools:** Kiro, Codex, Cursor, GitHub Copilot, Claude Code, Gemini CLI, and others that read `SKILL.md` and can run shell commands.

Use it only on apps you own or have permission to copy.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/how-it-works-dark.png">
  <img src="docs/images/how-it-works-light.png" width="440" alt="Flow: you give a URL, the stack is detected, the live page is captured (after you sign in, if needed), a design spec is built, you approve the plan, the components are written and compared with the original until they match.">
</picture>

For a guided tour with details on each step, download [`docs/how-it-works.html`](docs/how-it-works.html) and open it in a browser. The diagram was made with [ArchiPilot](https://github.com/VinodhDeva/archipilot).

| Step | What happens | Script |
|---|---|---|
| 1. Detect | Reads dependencies, styling, icons, conventions, existing components and project rules | `detect-stack.mjs` |
| 2. Set up | Installs Playwright in `.url-to-react/tools`, leaving your `package.json` unchanged | `setup.mjs` |
| 3. Capture | Records layout, styles, icons, interaction states and screenshots at 375, 768 and 1440 px | `capture.mjs`, `login.mjs` |
| 4. Spec | Builds tokens, regions, component candidates and responsive changes | `build-spec.mjs`, `inspect.mjs` |
| 5. Plan | You approve the names, files, props and reused components | |
| 6. Generate | The agent writes the components, smallest first | |
| 7. Verify | Checks size, text, styles, positions and pixels against the original | `compare.mjs` |

## Install

You need [Node.js](https://nodejs.org) 18 or newer. Install it on your own computer, because a cloud agent cannot reach localhost or VPN addresses.

```bash
git clone https://github.com/VinodhDeva/url-to-react.git
```

Install it for yourself, in every project:

```bash
node url-to-react/install.mjs --agent kiro,codex --global
```

Or install it in one project, to commit and share with your team:

```bash
node url-to-react/install.mjs --agent kiro,codex --project /path/to/your-app
```

Then start a new session in your AI tool.

| Tool | `--agent` | Project folder | Personal folder | Call it with |
|---|---|---|---|---|
| Kiro | `kiro` | `.kiro/skills` | `~/.kiro/skills` | `/url-to-react` |
| Codex | `codex` | `.agents/skills` | `~/.agents/skills` | `$url-to-react` |
| Cursor | `cursor` | `.agents/skills` | `~/.agents/skills` | `/url-to-react` |
| GitHub Copilot | `copilot` | `.github/skills` | `~/.copilot/skills` | `/url-to-react` |
| Claude Code | `claude` | `.claude/skills` | `~/.claude/skills` | `/url-to-react` |
| Gemini CLI | `gemini` | `.gemini/skills` | `~/.gemini/skills` | Ask by name |

For any other tool, use `--dir <its skills folder>`. To update, run `git pull` and install again.

## Use

Open your AI tool in the React project that should receive the component, and start the app you want to copy. Then ask:

```text
/url-to-react Rebuild the header from http://localhost:3000/dashboard as a React component called AppHeader. Put it in src/components.
```

More examples:

```text
/url-to-react Rebuild the orders page from <url>. Split it into a filter bar, a table and pagination.
/url-to-react Rebuild the dialog that opens when I click "New order" on <url>.
/url-to-react Extract the design spec and icons from <url>. Don't write any code.
```

Start with one small section, such as a header or a card. If the app has a sign-in, a browser window opens: sign in, then close the window when you see the app.

## Run the scripts yourself

Run these in your project folder to debug a capture, or to get only the design spec:

```bash
SKILL=~/.kiro/skills/url-to-react
node $SKILL/scripts/detect-stack.mjs --project . --out .url-to-react/stack.json
node $SKILL/scripts/setup.mjs --project .
cd .url-to-react/tools
node capture.mjs --url http://localhost:3000/dashboard --out ../capture
node build-spec.mjs --capture ../capture
```

| `capture.mjs` option | Use |
|---|---|
| `--selector "main"` | Capture one section |
| `--widths 375,768,1440` | Screen widths to capture |
| `--auth ../auth.json` | Use the session saved by `login.mjs` |
| `--states ../states.json` | Open menus and dialogs first |
| `--wait-for ".table-row"` | Wait for slow data |
| `--mask ".email;.phone"` | Hide private data |
| `--dark` | Dark colour scheme |
| `--insecure` | Accept a self-signed certificate |

Everything is written to `.url-to-react/`, which git ignores. See the [capture format](references/spec-format.md) for what each file contains.

## Privacy

- You type passwords into the browser window, never into the chat. The saved session, `.url-to-react/auth.json`, works like a password: do not share it, and delete it when you finish.
- Typed field values and link query strings are not recorded. Other visible text and screenshots are, so use test data or `--mask`.
- Your AI tool may send the spec and screenshots to its model. Check that this is allowed for the app.

## Limits

- It copies the look, not the behaviour. You connect data, API calls and routes.
- Canvas charts, videos and embedded frames are saved as pictures only. Closed shadow DOM cannot be read.
- Web fonts are named but not downloaded, because they may be licensed.
- Component suggestions are estimates, so review the plan before approving it.

## Repository layout

```text
SKILL.md       instructions the AI tool follows
install.mjs    installer for each AI tool
references/    component rules, stack guidance and capture format
scripts/       stack detection, capture, spec and comparison
docs/          how-it-works diagram, its source and images
```
