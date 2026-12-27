// Main Worker only. Reject drift (including new call sites) and double patching.
export function patchRamWorker(input: string): string {
  let s = input
  function once(anchor: string, replacement: string) {
    const i = s.indexOf(anchor)
    if (i < 0 || i !== s.lastIndexOf(anchor)) {
      throw Error('Unexpected RAM worker anchor: ' + anchor.trim().slice(0, 80))
    }
    s = s.slice(0, i) + replacement + s.slice(i + anchor.length)
  }
  if (input.match(/\ballocateSharedWasmMemory\b/g)?.length !== 3 ||
      input.match(/\bresolveIOSGuestRamMiB\b/g)?.length !== 2) {
    throw Error('Unexpected RAM worker allocation or resolver count')
  }

  once('function resolveIOSGuestRamMiB(grantedWasmMiB) {',
    `function resolveIOSGuestRamMiB(grantedWasmMiB, mtLargeRam) {
  if (mtLargeRam && grantedWasmMiB >= 3072) return 2560;`)
  once('function allocateSharedWasmMemory(isIOS, maxMemoryPages) {',
    'function allocateSharedWasmMemory(isIOS, maxMemoryPages, mtLargeRam) {')
  once(`  const caps = isIOS
    ? [16384, 8192]`, `  const caps = isIOS
    ? (mtLargeRam ? [57344, 49152, 16384, 8192] : [16384, 8192])`)

  const allocate = 'allocateSharedWasmMemory(!!message.isIOS, message.maxMemoryPages)'
  const profiled = 'allocateSharedWasmMemory(!!message.isIOS, message.maxMemoryPages, mtLargeRam)'
  once(`  let grantedWasmMiB = 0;
  if (importsMemory) {
    const alloc = ${allocate};`, `  let grantedWasmMiB = 0;
  const mtLargeRam = !!message.isIOS && message.mtRamMiB === 2560;
  if (importsMemory) {
    const alloc = ${profiled};`)
  once(`  const guestRamMiB = message.isIOS
    ? resolveIOSGuestRamMiB(grantedWasmMiB)
    : resolveDesktopGuestRamMiB(grantedWasmMiB);
  const effectiveGuestRamMiB = guestRamMiB || Number(message.manifest?.vmMemoryMb || 512);`,
    `  const guestRamMiB = message.isIOS
    ? resolveIOSGuestRamMiB(grantedWasmMiB, mtLargeRam)
    : resolveDesktopGuestRamMiB(grantedWasmMiB);
  let effectiveGuestRamMiB = guestRamMiB || Number(message.manifest?.vmMemoryMb || 512);`)

  // A failed restore can probe a different ceiling for its cold retry. Do not
  // reuse a 2560 MiB config or snapshot identity with a smaller fresh memory.
  const config = 'effectiveConfigBytes = patchVmConfig(pack.configBytes, guestRamMiB, !!dataDiskInode);'
  once('  const ' + config, '  let ' + config)
  once(`        const freshMem = importsMemory
          ? ${allocate}.memory
          : null;
        const cold = await runOnce(false, freshMem);`,
    `        const fresh = importsMemory ? ${profiled} : null;
        if (fresh && mtLargeRam) {
          grantedWasmMiB = fresh.grantedWasmMiB;
          effectiveGuestRamMiB = resolveIOSGuestRamMiB(grantedWasmMiB, mtLargeRam);
          effectiveConfigBytes = patchVmConfig(pack.configBytes, effectiveGuestRamMiB, !!dataDiskInode);
          snapshotMetaTemplate.guestRamMiB = effectiveGuestRamMiB;
        }
        const cold = await runOnce(false, fresh ? fresh.memory : null);`)

  const wasi = '    const wasiInstance = new WASI(args, env, fds, {debug: !!message.wasiDebug});'
  const poll = '    installPollOneoff(wasiInstance, SOCKET_CONN_FD);'
  once(wasi + '\n' + poll, `${wasi}
    // Wasm32 i32 addresses above 2 GiB arrive signed; negative slice offsets
    // are relative to the end of the array. Keep i64 BigInts intact.
    if (grantedWasmMiB > 2048) {
      const imports = wasiInstance.wasiImport;
      for (const name of Object.keys(imports)) {
        if (!/^(path_|fd_)/.test(name)) continue;
        const original = imports[name];
        imports[name] = (...args) => {
          for (let i = 0; i < args.length; i++) {
            if (typeof args[i] === 'number' && args[i] < 0) args[i] >>>= 0;
          }
          return original(...args);
        };
      }
    }
${poll}`)
  return s
}
