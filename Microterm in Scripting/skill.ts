// Scripting Agent skill installed from the Microterm config UI via ScriptingAgent.createSkill /
// updateSkill. The instructions are Markdown and point at the bundled mt_call.tsx CLI so the
// user does not need to install a separate skill package (second script).

export const SKILL_NAME = "Microterm in Scripting"
export const SKILL_DESCRIPTION =
  "Run commands and exchange files in a persistent ARM64 Debian or Alpine VM in Scripting, with OPFS, App Group or iCloud workspace storage, optional loopback port forwarding and device-backed IPv4 TCP access with Fake-IP compatibility for trusted VPNs."

export function buildSkillInstructions(cliPath: string): string {
  return `# Microterm in Scripting

The installed **Microterm in Scripting** script runs a local AArch64 Debian or Alpine Linux VM inside Scripting and exposes it as the ScriptSession service \`Microterm in Scripting\`. The VM has its own Linux userland (user \`user\`, passwordless \`sudo -n\`) and a persistent \`/workspace\` shared with the host.

## First launch and upgrades (4.6)

If a response contains \`setupRequired: true\` or \`code: "setup_required"\`, stop. The command was not submitted. Ask the user to open Microterm in Scripting directly and confirm the local setup for this version and data set. Do not automate confirmation, choose defaults, retry, or start a second instance. After confirmation, wait for an explicit user request before submitting work. This differs from an unknown or timed-out command, which might already have run.

Use it for Linux shell work: running commands, installing packages with \`apt-get\`, testing ARM64 binaries, or keeping files in \`/workspace\`.

## Run a command

Use the shell tool with the CLI below — one command per call:

    scripting-ts run "${cliPath}" --queryparameters '{"cmd":"uname -a"}'

The call returns JSON:

    {"ok":true,"reply":{"commandId":"c1_1798377175343","state":"completed","commandOk":true,"exitCode":0,"output":"...","truncated":false,"timedOut":false,"ms":123}}

The outer ok only confirms RPC delivery. For exec, require reply.commandOk, state completed, exitCode 0, and any expected application-level evidence. Never treat missing output as proof. With CLI and service versions 4.2.1 or later, state not_submitted means no command was published. In 4.2.3 this includes daemon_unavailable: inspect daemonProbe (state, stage, elapsedMs, claimedMs) separately from booted. An ack verifies this session; stale is not proof of failure. A retry is never automatic. No guest command was sent. Otherwise an unknown state, result_error, timeout, or transport failure is NOT cancellation. Do not automatically replay a command, especially one that modifies data. If an exec timeout or result error includes a commandId, check for late output on the same running guest:

    scripting-ts run "${cliPath}" --queryparameters '{"command":"commandResult","commandId":"c1_1798377175343"}'

This is a read-only lookup of retained files, not job history. Normally delivered results are cleaned up. Missing files leave the outcome unknown. Late commands can delay automatic snapshots while waiting for a valid exit record. If snapshotGuardUnavailable is true, protection could not be established. An outer RPC timeout may not provide an ID.

## Preview a guest web service (4.4)

Only enable forwarding when requested. Start the VM with networking enabled and wait for booted=true first. Confirm that the guest server is listening on 0.0.0.0 or 192.168.128.15, not guest localhost. Serve only the intended content, never secrets, unauthenticated admin tools or a private working directory. Other apps and websites on this device may be able to reach the listener.

    scripting-ts run "${cliPath}" --queryparameters '{"command":"forward","guestPort":8000,"localPort":18000}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"status"}'
    scripting-ts run "${cliPath}" --queryparameters '{"command":"unforward"}'

One mapping at a time, TCP only. Both ports must be integers 1024–65535. The local port defaults to the guest port; the VM management port and 18920 are reserved locally. A returned URL means that 127.0.0.1 is bound, not that the guest is ready. Check the expected response before reporting success. Inspect reply.forwarding on status after an ambiguous result. Stop the mapping when finished unless asked to keep it open. Network reset and shutdown clear it. Snapshots do not restore host listeners or connections.

In 4.5, status.workspace reports backend, revision, optional epoch, mirror and coldOnly. A settings request opens configuration; show still opens the terminal. /workspace can use local OPFS, a native App Group directory or a shared iCloud directory. Use the service file APIs instead of mirror sync or direct host paths. The user must stop Linux and use Settings to choose a location, migrate or hand off write access. Only the assigned device may write. Never take over, change the location, replay a timed-out write, or fall back to another workspace. If access is unavailable, report it and wait for the user to check iCloud sync and handoff. Native workspaces cold boot. Restores use a new local data set, not the original iCloud directory.\n\nIn 4.3, Backup & Restore is an offline settings action, not an RPC. Save work, sync Linux, stop the sandbox and reopen settings. Keep the entire unencrypted .mtb directory private. Only import trusted backups. Existing persistent disks, the shared workspace (excluding command queues), distro and resource settings are included, not RAM snapshots, temporary filesystems, mirror-only edits or runtime downloads. Restoring stages a separate data set; it does not merge files. Confirm the volume list before switching. Do not retry old commands or assume a previous result ID belongs to a newly selected data set.\n\nIn 4.2.2, status exposes bootPhase and bootElapsedMs for the page readiness wait. A ready page is not a daemon receipt. OPFS rootfs downloads can reuse complete verified chunks after interruption. Default startup waits can extend on transfer progress, but this does not extend the caller's deadline. Never clear a disk or snapshot to retry a download.

Since 4.2.1 the CLI passes an absolute deadline including queue and startup time, reserving up to 1200 ms for the reply. Direct ScriptSession clients can supply deadlineAt (Unix ms, no more than 300000 ms ahead); clients without it keep the previous behavior. When provided, phasesMs reports elapsed milliseconds in dispatch, startup, runtime preparation, attachment, readiness, snapshot waiting, clock sync, command publication, result waiting and reply handling where applicable. These are elapsed times, not guest CPU usage. An already published job may still run past either deadline. Restart an older running service after upgrading to use this protection.\n\nOptional query parameters for \`cmd\`:

- \`cwd\`: working directory inside the guest (default \`/workspace\`).
- \`timeoutMs\`: per-command timeout in ms (default 60000).
- \`maxOutputChars\`: output is truncated to this length (default 12000, max 1000000 UTF-16 units). For large output, redirect to a file in \`/workspace\` and read it with \`readFile\`.
- \`callTimeout\`: overall ScriptSession deadline in ms (default 240000, increased for longer commands to timeoutMs + 60000 up to 300000). Use a longer shell deadline than the RPC deadline. If an RPC fails before delivery is confirmed, inspect status and the intended effects before retrying.
- \`stealth\`: \`false\` disables the invisible keep-alive window (slower; rarely needed).

\`cmd\` runs with \`/bin/sh\`. Heredocs are unreliable in this guest: write a script with \`writeFile\` and run it with \`sh /workspace/<file>\` instead. Native workspaces support same-domain rename on closed paths. Do not assume rename support on legacy OPFS. Verify the destination before removing a source after copying.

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
- First install downloads the site and a pinned TinyArm pair. Start interactively to grant permissions (including C runtime for DNS). Older mirrors require an explicit reinstall after stopping and backing up. Never reset or reinstall on the user's behalf without approval.
- Later calls reuse the service. A compatible automatic snapshot can resume in seconds. Changes to the data disk trigger saves after a quiet interval; a snapshot is not a backup. Reconnect TCP sessions after restore. Do not automatically replay a command that timed out.
- By default guest TCP uses the device network, with public IPv4 and short-lived DNS mappings for 198.18.0.0/15 on a matching tunnel. Fake-IP compatibility is on by default. Use only with a trusted VPN; turn it off under Network and restart the sandbox for public IPv4 only. No direct LAN access or LAN listeners, general UDP, IPv6, or relay fallback. The launch parameter network=off disables guest networking.
- Everything the VM writes outside \`/workspace\` lives in the VM disk image; \`/workspace\` is the shared bridge for files you read and write from here.
- The first use may show permission prompts (script session call, file access). Allow once.
- If a call returns \`{"ok":false,"code":"SCRIPT_SESSION_START_FAILED",...}\`, open the Microterm in Scripting script once in the app, then retry.
`
}
