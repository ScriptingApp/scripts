// Opt-in headless restore. Do not infer a successful restore from vm-boot-mode:
// it is sent before WASI starts. No host file deletion or disk rollback here.
export const RECOVERY_PATCH = 'snapshot-guard-v2'

export function patchRecoveryWorker(input: string): string {
  let s = input
  function edit(anchor: string, replacement: string) {
    const i = s.indexOf(anchor)
    if (i < 0 || i !== s.lastIndexOf(anchor)) throw Error('Unexpected snapshot worker: ' + anchor.slice(0, 50))
    s = s.slice(0, i) + replacement + s.slice(i + anchor.length)
  }
  const receiver = 'self.onmessage = event => {\n  const message = event.data || {};'
  edit(receiver, `let mtGuard = null;
${receiver}
  if (!started && message.type === 'mt-guard' && !mtGuard) {
    mtGuard = message;
    return;
  }`)
  const beforePack = '  const tPack0 = performance.now();'
  edit(beforePack, `  let mtReported = false;
  function mtSignal(state, identity = '') {
    if (!mtGuard || mtReported) return;
    mtReported = true;
    postMessage({type:'mt-restore',state,identity});
  }
  const mtIdentity = mtGuard && snapMeta && snapStore.binSize === snapMeta.snapshotBytes
    && Number.isSafeInteger(snapMeta.savedAt) && Number.isSafeInteger(snapMeta.diskWriteGen)
    ? JSON.stringify([snapMeta, snapStore.binSize]) : '';
  if (mtGuard && ((mtGuard.expected && (!canResumeSnapshot || mtGuard.expected !== mtIdentity))
      || (canResumeSnapshot && !mtIdentity) || !snapStore)) {
    cleanupResources(null);
    mtSignal('changed');
    return;
  }
  if (!canResumeSnapshot) mtSignal('cold');
${beforePack}`)
  // Pack loading can turn a compatible restore into a cold boot on a cache miss.
  // Never let that boot touch the data disk while the host awaits a restore.
  const cacheCheck = '  if (!pack.fromCache) {\n    canResumeSnapshot = false;'
  edit(cacheCheck, `  if (mtGuard && canResumeSnapshot && (!pack.fromCache || readDiskWriteGen() !== currentDiskGen)) {
    cleanupResources(null);
    mtSignal('changed');
    return;
  }
${cacheCheck}`)
  const stdout = 'if (bytes.byteLength > 0) sawOutput = true;'
  edit(stdout, `if (bytes.byteLength > 0) {
        sawOutput = true;
        if (useSnapshot) mtSignal('output');
      }`)
  const stderr = "const stderr = new ConsoleStdout(bytes => postBytes('stderr', bytes));"
  edit(stderr, `let mtErr = '';
    const stderr = new ConsoleStdout(bytes => {
      if (mtGuard && useSnapshot && !sawOutput) mtErr = (mtErr + new TextDecoder().decode(bytes)).slice(-256);
      postBytes('stderr', bytes);
    });`)
  edit('return {code, sawOutput};', `return {code, sawOutput, mtErr};`)
  const fallback = 'if (res.code !== 0 && !res.sawOutput) {'
  edit(fallback, `if (mtGuard && !res.sawOutput) {
        // On this fork RAM is a single grow. If linear memory is still smaller
        // than guest RAM, no resumed guest could have executed a store.
        const earlyOOM = res.code === 1 && /(?:^|\\n)error: OutOfMemory\\s*$/.test(res.mtErr)
          && memory && memory.buffer.byteLength < effectiveGuestRamMiB * 1048576
          && readDiskWriteGen() === currentDiskGen;
        mtFailure = earlyOOM ? 'oom' : 'failed';
        return;
      }
      ${fallback}`)
  edit('  let finalCode = 0;', '  let mtFailure = null;\n  let finalCode = 0;')
  const cleanup = '    cleanupResources(null);\n  }\n  postStatus(\'exit\','
  edit(cleanup, `    cleanupResources(null);
    if (mtFailure) mtSignal(mtFailure, mtFailure === 'oom' ? mtIdentity : '');
  }
  postStatus('exit',`)
  return s
}

// Only wrap the Microterm VM worker, never the disk / network / CPU workers.
export function guardedWorkerExpression(expr: string): string {
  return '(/[?&]mt_rg=1(?:&|$)/.test(location.search)?window.__mtGuardWorker(' + expr + '):' + expr + ')'
}

export function recoveryBridge(expected: string): string {
  return `(() => {
    let used = false;
    window.__mtGuardWorker = w => {
      if (used) { w.terminate(); throw Error('Duplicate restore'); }
      used = true;
      w.addEventListener('message', e => {
        if (e.data?.type !== 'mt-restore') return;
        e.stopImmediatePropagation();
        window.__mtRestore = e.data;
      });
      w.postMessage({type:'mt-guard',expected:${JSON.stringify(expected)}});
      return w;
    };
  })();`
}

export interface RestoreSignal { state: string; identity?: string }
const delay = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms) })

export async function waitForRestore(wv: WebViewController, stopped: () => boolean): Promise<RestoreSignal> {
  const deadline = Date.now() + 90000
  while (!stopped() && Date.now() < deadline) {
    const raw = await Promise.race([
      wv.callAsyncJavaScript('return JSON.stringify(window.__mtRestore || null)'),
      delay(5000).then(() => { throw Error('Snapshot page unresponsive') }),
    ])
    const signal = JSON.parse(String(raw))
    if (signal) return signal
    await delay(200)
  }
  throw Error(stopped() ? 'Session stopped' : 'Snapshot handshake timed out')
}

// The caller owns one unpublished controller at a time. A failed guarded start
// stays failed for the life of the session; it must not re-enter default prep.
export async function recoverOnce(
  attempt: (expected: string) => Promise<RestoreSignal>,
  release: () => Promise<void>,
  stopped: () => boolean,
): Promise<'cold' | 'output'> {
  let expected = ''
  for (;;) {
    if (stopped()) throw Error('Session stopped')
    let keep = false
    try {
      const r = await attempt(expected)
      if (stopped()) throw Error('Session stopped')
      if (r.state === 'output' || (r.state === 'cold' && !expected)) {
        keep = true
        return r.state
      }
      if (r.state !== 'oom' || expected || !r.identity || r.identity.length > 131072) {
        throw Error('Snapshot restore stopped (' + r.state + '); no automatic reset')
      }
      expected = r.identity
    } finally {
      if (!keep) await release()
    }
    await delay(1200)
  }
}
