// Scripting Agent skill installed from the Microterm config UI via ScriptingAgent.createSkill /
// updateSkill. The instructions are Markdown and point at the bundled mt_call.tsx CLI so the
// user does not need to install a separate skill package (second script).

export const SKILL_NAME = "Microterm in Scripting"
export const SKILL_DESCRIPTION =
  "Run shell commands and exchange files in a local AArch64 Debian Linux sandbox (Microterm in Scripting) inside Scripting."

export function buildSkillInstructions(cliPath: string): string {
  return `# Microterm in Scripting

The installed **Microterm in Scripting** script runs a local AArch64 Debian Linux VM inside Scripting and exposes it as the ScriptSession service \`Microterm in Scripting\`. The VM has its own Linux userland (user \`user\`, passwordless \`sudo -n\`) and a persistent \`/workspace\` shared with the host.

Use it for Linux shell work: running commands, installing packages with \`apt-get\`, testing ARM64 binaries, or keeping files in \`/workspace\`.

## Run a command

Use the shell tool with the CLI below — one command per call:

    scripting-ts run "${cliPath}" --queryparameters '{"cmd":"uname -a"}'

The call returns JSON:

    {"ok":true,"reply":{"exitCode":0,"output":"...","truncated":false,"timedOut":false,"ms":123}}

Optional query parameters for \`cmd\`:

- \`cwd\`: working directory inside the guest (default \`/workspace\`).
- \`timeoutMs\`: per-command timeout in ms (default 60000).
- \`maxOutputChars\`: output is truncated to this length (default 12000). For large output, redirect to a file in \`/workspace\` and read it with \`readFile\`.
- \`callTimeout\`: overall ScriptSession deadline in ms (default 120000, max 300000).
- \`stealth\`: \`false\` disables the invisible keep-alive window (slower; rarely needed).

\`cmd\` runs with \`/bin/sh\`. Heredocs are unreliable in this guest: write a script with \`writeFile\` and run it with \`sh /workspace/<file>\` instead. \`mv\`/\`rename\` do not work on the shared \`/workspace\` mount; \`cp\` and \`rm\` work.

## Workspace files (\`/workspace\`)

    scripting-ts run "${cliPath}" --queryparameters '{"command":"writeFile","path":"notes/a.txt","data":"hello"}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"writeFile","path":"bin/tool.b64","encoding":"base64","data":"..."}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"readFile","path":"notes/a.txt"}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"readFile","path":"out.bin","encoding":"base64","maxChars":40000}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"list","path":"","depth":2}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"delete","path":"notes/a.txt"}'

\`writeFile\` accepts text or \`encoding:"base64"\`; \`readFile\` defaults to text with \`maxChars\` 20000.

## Service control

    scripting-ts run "${cliPath}" --queryparameters '{"command":"status"}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"start","callTimeout":180000}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"show"}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"hide"}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"stop"}'

\`start\` boots the VM and waits until it is ready. \`show\` presents the full-screen terminal UI; \`hide\` hides it again (the sandbox keeps running). \`stop\` shuts the sandbox down and stops the service.

## Limits and notes

- Replies travel as JSON strings and ScriptSession payloads are capped at 64 KiB: keep each reply small.
- The first call cold-starts the service and boots the VM (tens of seconds; the very first run on a device also downloads the site mirror). Later calls reuse the running service; snapshot resume takes a few seconds.
- Everything the VM writes outside \`/workspace\` lives in the VM disk image; \`/workspace\` is the shared bridge for files you read and write from here.
- The first use may show permission prompts (script session call, file access). Allow once.
- If a call returns \`{"ok":false,"code":"SCRIPT_SESSION_START_FAILED",...}\`, open the Microterm in Scripting script once in the app, then retry.
`
}
