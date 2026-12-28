// Isolated VM Ethernet, LAN, TCP and SAB delegate. No remote relay.
export const networkPage=String.raw`/**
 * Single-guest, isolated Ethernet link. Connect reply only to the VM's RX queue.
 * Both directions use raw Ethernet II Uint8Arrays (no length prefix or FCS).
 * handle returns true if accepted (A replies may arrive later), false if ignored.
 * config.lookup(lowercaseName) -> Promise<string>: public IPv4, '' for NXDOMAIN,
 * reject for SERVFAIL. The provider must settle its own requests, including timeouts.
 * No external I/O here, no query history, cache or waiting queue.
 */
function makeLAN(reply, stats, config) {
  'use strict';

  const mac = new Uint8Array([2, 0, 0, 0, 0, 2]);
  const allMAC = new Uint8Array(6).fill(255);
  const allIP = new Uint8Array(4).fill(255);
  const zeroIP = new Uint8Array(4);
  const cookie = new Uint8Array([99, 130, 83, 99]);

  function ipv4(text) {
    if (typeof text !== 'string') throw new TypeError('Expected IPv4 address');
    if (text.length > 15) throw new RangeError('Invalid IPv4 address');
    const parts = text.split('.');
    if (parts.length !== 4 || parts.some(s => !/^(0|[1-9][0-9]{0,2})$/.test(s) || +s > 255)) {
      throw new RangeError('Invalid IPv4 address');
    }
    return new Uint8Array(parts.map(Number));
  }

  const guest = ipv4(config.guest);
  const router = ipv4(config.router);
  const dns = ipv4(config.dns);
  const broadcast = router.slice();
  broadcast[3] = 255;
  const maxLookups = 16;
  let pending = 0;

  // Exclude private, shared, local, documentation, benchmarking, multicast
  // and reserved ranges. 192.0.0.9 and .10 are globally reachable anycasts.
  function publicIPv4(text) {
    const ip = ipv4(text);
    const [a, b, c, d] = ip;
    if (a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
        (a === 192 && b === 0 && c === 0 && d !== 9 && d !== 10) ||
        (a === 192 && b === 0 && c === 2) || (a === 192 && b === 88 && c === 99) ||
        (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) ||
        (a === 203 && b === 0 && c === 113)) return null;
    return ip;
  }

  function count(key) {
    const n = stats[key];
    stats[key] = Number.isSafeInteger(n) && n >= 0 ? Math.min(n + 1, Number.MAX_SAFE_INTEGER) : 1;
  }

  function send(kind, out) {
    if (!out) return false;
    try {
      reply(out);
    } catch (_) {
      count('replyErrors');
      return true; // Consumed; never retry a possibly delivered frame.
    }
    count(kind);
    count('tx');
    return true;
  }

  // Callers check the containing protocol's bounds before reading fields.
  function u16(b, i) {
    return (b[i] << 8) | b[i + 1];
  }

  function put16(b, i, x) {
    b[i] = x >>> 8;
    b[i + 1] = x;
  }

  function matches(b, i, value) {
    if (i + value.length > b.length) return false;
    for (let j = 0; j < value.length; j++) {
      if (b[i + j] !== value[j]) return false;
    }
    return true;
  }

  function checksum(bytes, sum) {
    let i = 0;
    for (; i + 1 < bytes.length; i += 2) sum += u16(bytes, i);
    if (i < bytes.length) sum += bytes[i] << 8;
    while (sum > 65535) sum = (sum & 65535) + (sum >>> 16);
    return (~sum) & 65535;
  }

  function ethernet(dest, type, length) {
    const out = new Uint8Array(Math.max(60, 14 + length));
    out.set(dest, 0);
    out.set(mac, 6);
    put16(out, 12, type);
    return out;
  }

  function udpFrame(destMAC, src, dst, sport, dport, body) {
    const length = 8 + body.length;
    const out = ethernet(destMAC, 0x0800, 20 + length);
    const ip = out.subarray(14, 34);
    const udp = out.subarray(34, 34 + length);
    ip[0] = 0x45;
    put16(ip, 2, 20 + length);
    ip[8] = 64;
    ip[9] = 17;
    ip.set(src, 12);
    ip.set(dst, 16);
    put16(ip, 10, checksum(ip, 0));
    put16(udp, 0, sport);
    put16(udp, 2, dport);
    put16(udp, 4, length);
    udp.set(body, 8);
    const pseudo = u16(src, 0) + u16(src, 2) + u16(dst, 0) + u16(dst, 2) + 17 + length;
    put16(udp, 6, checksum(udp, pseudo) || 0xffff);
    return out;
  }

  function arp(client, a) {
    if (a.length < 28 || u16(a, 0) !== 1 || u16(a, 2) !== 0x0800 ||
        a[4] !== 6 || a[5] !== 4 || !matches(a, 8, client)) return;
    if (u16(a, 6) === 2) {
      if (!config.learn || !matches(a, 14, guest) || !matches(a, 18, mac) || !matches(a, 24, router)) return;
      config.learn(client);
      return true; // Reply to the router's own probe, not a request to answer.
    }
    if (u16(a, 6) !== 1 || (!matches(a, 24, router) && !matches(a, 24, dns))) return;
    if (config.learn && matches(a, 14, guest)) config.learn(client);
    const out = ethernet(client, 0x0806, 28);
    const answer = out.subarray(14);
    answer.set(a.subarray(0, 6));
    put16(answer, 6, 2);
    answer.set(mac, 8);
    answer.set(a.subarray(24, 28), 14);
    answer.set(client, 18);
    answer.set(a.subarray(14, 18), 24);
    return out;
  }

  function dhcp(client, q) {
    // BOOTREQUEST, Ethernet, no relay. Only the main options field is supported.
    if (q.length < 240 || q[0] !== 1 || q[1] !== 1 || q[2] !== 6 || q[3] !== 0 ||
        !matches(q, 24, zeroIP) || !matches(q, 28, client) || !matches(q, 236, cookie)) return;
    const renewing = matches(q, 12, guest);
    if (!renewing && !matches(q, 12, zeroIP)) return;
    let type = 0, ended = false, serverSeen = false, requested = null;
    let p = 240;
    while (p < q.length) {
      const code = q[p++];
      if (code === 0) continue;
      if (code === 255) { ended = true; break; }
      if (p >= q.length) return;
      const size = q[p++];
      if (p + size > q.length) return;
      if (code === 53) {
        if (size !== 1 || type || (q[p] !== 1 && q[p] !== 3)) return;
        type = q[p];
      } else if (code === 54) {
        if (size !== 4 || serverSeen || !matches(q, p, router)) return;
        serverSeen = true;
      } else if (code === 50) {
        if (size !== 4 || requested) return;
        requested = q.subarray(p, p + 4);
      } else if (code === 52) {
        return;
      }
      p += size;
    }
    if (!ended || !type || (type === 1 && renewing)) return;
    if (type === 3 && requested && !matches(requested, 0, guest)) return;
    if (config.learn) config.learn(client);

    const a = new Uint8Array(300);
    a.set([2, 1, 6]);
    a.set(q.subarray(4, 8), 4); // xid
    a[10] = q[10] & 0x80;
    if (renewing) a.set(guest, 12);
    a.set(guest, 16); // yiaddr
    a.set(client, 28);
    a.set(cookie, 236);
    a.set([
      53, 1, type === 1 ? 2 : 5,
      54, 4, ...router,
      51, 4, 0, 1, 81, 128, // 86400 seconds
      1, 4, 255, 255, 255, 0,
      3, 4, ...router,
      6, 4, ...dns,
      255
    ], 240);
    const sendAll = !renewing && a[10] !== 0;
    return udpFrame(sendAll ? allMAC : client, router, sendAll ? allIP : guest, 67, 68, a);
  }

  // Accept one EDNS(0) OPT, checking all option lengths without reflecting data.
  function validOPT(q, p) {
    if (p + 11 > q.length || q[p] !== 0 || u16(q, p + 1) !== 41 ||
        q[p + 5] !== 0 || q[p + 6] !== 0 || p + 11 + u16(q, p + 9) !== q.length) return false;
    p += 11;
    while (p < q.length) {
      if (p + 4 > q.length) return false;
      p += 4 + u16(q, p + 2);
    }
    return p === q.length;
  }

  function parseQuestion(q) {
    if (q.length < 17 || (u16(q, 2) & 0xfecf) !== 0 || u16(q, 4) !== 1 ||
        u16(q, 6) !== 0 || u16(q, 8) !== 0 || u16(q, 10) > 1) return;
    const opt = u16(q, 10) === 1;
    const labels = [];
    let p = 12;
    // A single first question has no prior name to point to. Reject compression.
    for (;;) {
      if (p >= q.length || p - 12 >= 255) return;
      const n = q[p++];
      if (n === 0) break;
      if (n > 63 || p + n > q.length || p + n - 12 >= 255) return;
      const label = String.fromCharCode(...q.subarray(p, p + n));
      if (!/^[A-Za-z0-9-]+$/.test(label) || label[0] === '-' || label[n - 1] === '-') return;
      labels.push(label);
      p += n;
    }
    if (labels.length < 2 || /^(?:[0-9]+|0[xX][0-9a-fA-F]+)$/.test(labels[labels.length - 1])) return;
    if (p + 4 > q.length || u16(q, p + 2) !== 1) return; // IN only
    const type = u16(q, p), end = p + 4;
    if (!type || (opt ? !validOPT(q, end) : end !== q.length)) return;

    // Own at most 271 bytes, never a view into the VM's reusable frame buffer.
    return { name: labels.join('.').toLowerCase(), type, opt, wire: new Uint8Array(q.subarray(0, end)) };
  }

  function dnsFrame(client, port, question, rcode, address) {
    const { wire, opt } = question;
    const end = wire.length;
    const a = new Uint8Array(end + (address ? 16 : 0) + (opt ? 11 : 0));
    a.set(wire); // Retain the ID, original spelling, QDCOUNT and optional ARCOUNT.
    put16(a, 2, 0x8080 | (u16(wire, 2) & 0x0110) | rcode); // QR, RA, echo RD/CD
    put16(a, 6, address ? 1 : 0);
    if (address) a.set([0xc0, 12, 0, 1, 0, 1, 0, 0, 0, address[0]===198 && (address[1]===18 || address[1]===19) ? 5 : 30, 0, 4, ...address], end);
    if (opt) a.set([0, 0, 41, 2, 0, 0, 0, 0, 0, 0, 0], a.length - 11);
    return udpFrame(client, dns, guest, 53, port, a);
  }

  async function resolveA(client, port, question) {
    // Reserve before calling the provider, even if it re-enters handle().
    // Do not race a timer: an unsettled provider still occupies its slot.
    pending++;
    let rcode = 2, address = null;
    try {
      const result = await config.lookup(question.name);
      if (result === '') {
        rcode = 3;
      } else {
        if (typeof result==='string' && result.startsWith('~')) {
          const ip=ipv4(result.slice(1));
          if(ip[0]===198 && (ip[1]===18 || ip[1]===19)) address=ip;
        } else address = publicIPv4(result);
        if (address) rcode = 0;
      }
    } catch (_) {
      // Rejection, synchronous exception or malformed IPv4: SERVFAIL.
    } finally {
      pending--;
    }
    send('dns', dnsFrame(client, port, question, rcode, address));
  }

  function handleDNS(client, port, q) {
    const question = parseQuestion(q);
    if (!question) return false;
    if (question.type !== 1) return send('dns', dnsFrame(client, port, question, 0, null));
    if (pending >= maxLookups) return send('dns', dnsFrame(client, port, question, 2, null));
    resolveA(new Uint8Array(client), port, question);
    return true;
  }

  function respond(frame) {
    if (!(frame instanceof Uint8Array) || frame.length < 14) return;
    if (!matches(frame, 0, mac) && !matches(frame, 0, allMAC)) return;
    const client = frame.subarray(6, 12);
    if ((client[0] & 1) || matches(client, 0, mac) || !client.some(x => x !== 0)) return;
    const etherType = u16(frame, 12);
    if (etherType === 0x0806) {
      const result = arp(client, frame.subarray(14));
      return result === true || send('arp', result);
    }
    if (etherType !== 0x0800 || frame.length < 34) return;

    // Bound UDP to the IPv4 datagram, never to Ethernet padding. No fragments.
    const ip = frame.subarray(14);
    const ihl = (ip[0] & 15) * 4, total = u16(ip, 2);
    if ((ip[0] >>> 4) !== 4 || ihl < 20 || total < ihl + 8 || total > ip.length ||
        ip[9] !== 17 || (u16(ip, 6) & 0xbfff) !== 0) return;
    const udp = ip.subarray(ihl, total);
    if (u16(udp, 4) !== udp.length) return;
    const sport = u16(udp, 0), dport = u16(udp, 2);
    const fromGuest = matches(ip, 12, guest);
    if (sport === 68 && dport === 67) {
      if (!fromGuest && !matches(ip, 12, zeroIP)) return;
      if (!matches(ip, 16, router) && !matches(ip, 16, allIP) && !matches(ip, 16, broadcast)) return;
      return send('dhcp', dhcp(client, udp.subarray(8)));
    }
    if (fromGuest && sport !== 0 && dport === 53 && matches(ip, 16, dns)) {
      if (config.learn) config.learn(client);
      return handleDNS(client, sport, udp.subarray(8));
    }
  }

  return function handle(frame) {
    count('rx');
    if (respond(frame)) return true;
    count('dropped');
    return false;
  };
}

// Microterm: one unprefixed Ethernet frame per input/reply. Native IO owns the remote socket.
function makeTCP(reply, stats, call, allowed) {
  const FIN = 1, SYN = 2, RST = 4, PSH = 8, ACK = 16
  const CAP = 24576, MSS = 1360, MAX_FLOWS = 12, MAX_SEGMENTS = 128
  // Idle connected shells are valid. Only bound pending work and half-closed flows.
  const RTO = 650, DRAIN_LIMIT = 120000, OPEN_LIMIT = 12000, WRITE_LIMIT = 15000
  const flows = new Map(), empty = new Uint8Array(0)
  // The native bridge is shared even if LocalWire is recreated in the same WebView.
  const slot = Symbol.for('microterm.natIO.tcp.v2')
  const pool = globalThis[slot] || (globalThis[slot] = { serial: 0, active: 0 })
  // Host sockets already exist. Keep their IDs and budget separate from NAT opens.
  const FORWARD_MIN = 1000000000
  const forwards = pool.forwards || (pool.forwards = new Map())
  const natIDs = pool.natIDs || (pool.natIDs = new Set())
  const router = new Uint8Array([192, 168, 128, 1]), guest = new Uint8Array([192, 168, 128, 15])
  const nic = new Uint8Array([2, 0, 0, 0, 0, 2])
  let stopped = false, ipID = 0, guestMAC = null, arpAt = 0
  function inc(k) { stats[k] = (stats[k] || 0) + 1 }
  function u16(b, i) { return b[i] * 256 + b[i + 1] }
  function u32(b, i) { return u16(b, i) * 65536 + u16(b, i + 2) }
  function put(b, i, v) { b[i] = v >>> 8; b[i + 1] = v }
  function long(b, i, v) { put(b, i, v >>> 16); put(b, i + 2, v) }
  function sum(b, i, end, s = 0) {
    for (; i + 1 < end; i += 2) s += u16(b, i)
    if (i < end) s += b[i] << 8
    while (s > 65535) s = (s & 65535) + (s >>> 16)
    return s
  }
  // All live sequence intervals are much smaller than 2^31.
  function diff(a, b) { return (a - b) | 0 }
  async function io(f, op, other = {}) {
    try { return await call(f.id, op, other) } catch { return 'error' }
  }

  function track(addr, key, id, state, ack, win, mss) {
    const isn = crypto.getRandomValues(new Uint32Array(1))[0]
    const f = { ...addr, key, id, state, ack, seq: isn, base: isn, win, mss,
      out: [], activity: Date.now(), backlog: 0, used: 0, pending: new Uint8Array(CAP) }
    flows.set(key, f)
    if (id >= FORWARD_MIN) forwards.set(id, f)
    else { natIDs.add(id); pool.active++ }
    return f
  }
  function send(f, flags, data = empty, seq = f.seq) {
    if (stopped) return
    const opt = flags & SYN ? 4 : 0, b = new Uint8Array(54 + opt + data.length)
    b.set(f.mac); b.set([2, 0, 0, 0, 0, 2, 8, 0, 69], 6)
    put(b, 16, b.length - 14); put(b, 18, ++ipID); b[22] = 64; b[23] = 6
    b.set(f.remote, 26); b.set(f.local, 30); put(b, 24, ~sum(b, 14, 34))
    put(b, 34, f.dport); put(b, 36, f.sport); long(b, 38, seq)
    if (flags & ACK) long(b, 42, f.ack)
    b[46] = (20 + opt) * 4; b[47] = flags
    if (!(flags & RST)) {
      f.advertised = CAP - f.backlog
      put(b, 48, f.advertised)
    }
    if (opt) b.set([2, 4, MSS >>> 8, MSS & 255], 54)
    b.set(data, 54 + opt)
    put(b, 50, ~sum(b, 34, b.length, sum(b, 26, 34, 6 + b.length - 34)))
    reply(b); inc('txTCP')
  }
  function close(f, abort = false) {
    if (f.dead) return
    f.dead = true; flows.delete(f.key)
    if (f.id >= FORWARD_MIN) forwards.delete(f.id)
    else { natIDs.delete(f.id); pool.active-- }
    f.out.length = 0; f.buf = f.pending = null
    void io(f, 'drop'); inc('reaped')
    if (!abort || f.state === 'resolving') return
    // Cancel a half-open SYN at ISN+1 without inventing a peer ACK number.
    if (f.state === 'synSent') send(f, RST)
    else send(f, RST | ACK, empty, f.state === 'opening' ? 0 : f.seq)
  }
  function finish(f) {
    // A guest FIN only shuts down native writes; native EOF only ends guest-bound data.
    if (f.finDone && f.sentFin && !f.out.length) close(f)
  }
  function fail(f, reason) {
    if (!f.dead) { inc(reason); close(f, true) }
  }
  function queue(f, flags, data = empty) {
    const seq = f.seq, n = data.length + ((flags & (SYN | FIN)) ? 1 : 0)
    f.out.push({ seq, flags, data, n, time: Date.now(), tries: 0 })
    f.seq = (seq + n) >>> 0
    send(f, flags, data, seq)
  }
  function advance(f, ack) {
    if (ack === f.base) return
    f.base = ack; f.activity = Date.now()
    while (f.out.length) {
      const p = f.out[0], n = diff(ack, p.seq)
      if (n >= p.n) { f.out.shift(); continue }
      // Only data segments can be partially acknowledged. Never discard later segments.
      if (n > 0) { p.data = p.data.subarray(n); p.seq = ack; p.n -= n }
      p.time = f.activity; p.tries = 0
      break
    }
  }
  async function open(f, ip) {
    const r = await io(f, 'open', { ip, port: f.dport })
    if (f.dead) {
      // A late successful connect may have installed a socket after the first drop.
      if (r === 'ok') void io(f, 'drop')
      return
    }
    if (r !== 'ok') return fail(f, 'connectError')
    f.state = 'synReceived'; f.activity = Date.now()
    queue(f, SYN | ACK); inc('synAck')
  }

  // One guest, one shared ARP request per RTO, including after snapshot restore.
  function probe(now) {
    if (now < arpAt) return
    arpAt = now + RTO
    const b = new Uint8Array(60)
    b.fill(255, 0, 6); b.set(nic, 6); put(b, 12, 0x0806)
    b.set([0, 1, 8, 0, 6, 4, 0, 1], 14)
    b.set(nic, 22); b.set(router, 28); b.set(guest, 38)
    reply(b); inc('arpProbe')
  }
  function startSyn(f) {
    f.mac = guestMAC; f.state = 'synSent'
    queue(f, SYN); inc('forwardSyn')
  }
  function learn(client) {
    if (stopped || guestMAC || (client[0] & 1) || !client.some(x => x) ||
        nic.every((x, i) => x === client[i])) return
    guestMAC = new Uint8Array(client) // never retain the VM frame
    for (const f of flows.values()) if (f.state === 'resolving') startSyn(f)
  }
  function forward(id, port) {
    if (stopped || !Number.isSafeInteger(id) || id < FORWARD_MIN || forwards.has(id) ||
        !Number.isInteger(port) || port < 1 || port > 65535 || forwards.size >= MAX_FLOWS) return false
    // Keys always describe packets FROM the guest, even for active opens.
    if (!pool.nextPort) pool.nextPort = 49152 + (crypto.getRandomValues(new Uint16Array(1))[0] & 16383)
    let key, dport
    do {
      dport = pool.nextPort
      pool.nextPort = dport === 65535 ? 49152 : dport + 1
      key = port + ':192.168.128.1:' + dport
    } while (flows.has(key))
    const addr = { mac: guestMAC, local: guest, remote: router, sport: port, dport }
    const f = track(addr, key, id, 'resolving', 0, 0, MSS)
    f.deadline = f.activity + OPEN_LIMIT
    if (guestMAC) startSyn(f)
    else probe(f.activity)
    return true
  }
  function unforward(id) {
    const f = forwards.get(id)
    if (!f || flows.get(f.key) !== f) return false
    close(f, true)
    return true
  }
  async function notifyAccepted(f) {
    const r = await io(f, 'accepted')
    if (f.dead) return
    if (r !== 'ok') return fail(f, 'acceptError')
    f.state = 'up'; f.activity = Date.now()
    if (f.backlog || f.gotFin) drain(f)
    pump(f)
  }

  // One in-flight write, one bounded staging area. Both count against the advertised window.
  async function drain(f) {
    if (f.dead || f.writing) return
    f.writing = true
    try {
      while (!f.dead && f.backlog) {
        const n = f.backlog
        const b = btoa(String.fromCharCode(...f.pending.subarray(0, n)))
        f.used = 0; f.writeStart = Date.now()
        const r = await io(f, 'write', { b })
        if (f.dead) return
        if (r !== 'ok') return fail(f, 'writeError')
        f.backlog -= n; f.activity = Date.now()
        const gain = CAP - f.backlog - f.advertised
        if (!f.gotFin && (f.advertised === 0 || gain >= MSS || (!f.backlog && gain > 500))) {
          inc('windowUpdate'); send(f, ACK)
        }
      }
      if (!f.dead && f.gotFin && !f.finDone) {
        f.writeStart = Date.now()
        const r = await io(f, 'fin')
        if (f.dead) return
        if (r !== 'ok') return fail(f, 'finError')
        f.finDone = true; f.activity = Date.now(); finish(f)
      }
    } catch { fail(f, 'writeError') } finally { f.writing = false }
  }
  // Read at most one native chunk ahead. Recompute credit after every await, including EOF.
  async function pump(f) {
    if (f.dead || f.busy || f.state !== 'up' || f.sentFin || f.waiting) return
    f.busy = true
    try {
      while (!f.dead && f.out.length < MAX_SEGMENTS) {
        const room = Math.min(f.win, CAP) - diff(f.seq, f.base)
        if (room <= 0) break
        if (f.eof) { f.sentFin = true; queue(f, FIN | ACK); break }
        if (f.buf && f.buf.length) {
          const n = Math.min(room, f.mss, f.buf.length), data = f.buf.slice(0, n)
          f.buf = f.buf.subarray(n)
          queue(f, PSH | ACK, data); continue
        }
        f.buf = null
        const r = await io(f, 'read')
        if (f.dead) return
        // Yield to input and the timer even if the bridge resolves 'wait' immediately.
        if (r === 'wait' || r === ':') { f.waiting = true; break }
        if (r === 'eof') { f.eof = true; continue }
        if (typeof r !== 'string' || r[0] !== ':') return fail(f, 'readError')
        f.buf = Uint8Array.from(atob(r.slice(1)), c => c.charCodeAt(0))
        if (!f.buf.length) { f.waiting = true; break }
        f.activity = Date.now()
      }
    } catch { fail(f, 'pumpError') } finally { f.busy = false }
  }

  function tick() {
    const now = Date.now()
    for (const f of flows.values()) {
      if ((f.state === 'opening' && now - f.activity >= OPEN_LIMIT) ||
          (f.state !== 'up' && f.deadline && now >= f.deadline) ||
          ((f.gotFin || f.sentFin) && now - f.activity >= DRAIN_LIMIT) ||
          (f.writing && now - f.writeStart >= WRITE_LIMIT)) {
        fail(f, 'timeout'); continue
      }
      if (f.state === 'resolving') { probe(now); continue }
      const p = f.out[0]
      if (f.state === 'up' && !f.win) {
        // A lost window update must not deadlock us. Solicit an ACK without consuming credit.
        if ((!f.sentFin || p) && now >= f.probeAt) {
          f.probeAt = now + f.probeDelay
          f.probeDelay = Math.min(4000, f.probeDelay * 2)
          inc('windowProbe'); send(f, ACK, empty, (f.base - 1) >>> 0)
        }
        continue
      }
      if (p && now - p.time >= Math.min(5200, RTO * (1 << p.tries))) {
        if (p.tries >= 5) { fail(f, 'retryLimit'); continue }
        p.tries++; p.time = now; inc('retransmit')
        send(f, p.flags, p.data.subarray(0, f.win), p.seq)
      }
      if (f.waiting) { f.waiting = false; pump(f) }
    }
  }
  // No window scaling is offered. Validate the option walk even on non-SYN packets.
  function options(b, end) {
    let mss = MSS
    for (let i = 54; i < end;) {
      const kind = b[i++]
      if (!kind) break
      if (kind === 1) continue
      if (i >= end) return 0
      const len = b[i]
      if (len < 2 || i + len - 1 > end) return 0
      if (kind === 2) {
        if (len !== 4) return 0
        mss = Math.min(mss, u16(b, i + 1))
      }
      i += len - 1
    }
    return mss
  }
  function input(frame) {
    if (stopped) return
    const b = frame instanceof Uint8Array ? frame : new Uint8Array(frame)
    // Fixed IPv4 header, DF allowed, no reserved flag, MF, or fragment offset.
    if (b.length < 54 || u16(b, 12) !== 0x0800 || b[14] !== 0x45 || b[23] !== 6 ||
        (u16(b, 20) & 0xbfff)) return inc('invalid')
    if (u32(b, 26) !== 0xc0a8800f) return inc('notGuest')
    const end = 14 + u16(b, 16), start = 34 + (b[46] >>> 4) * 4
    if (start < 54 || end < start || end > b.length) return inc('invalid')
    const mss = options(b, start), sport = u16(b, 34), dport = u16(b, 36)
    if (!mss || !sport || !dport) return inc('invalid')
    // The guest may deliver a partial (even nonzero) checksum before TX offload.
    inc('rxTCP')
    if (!guestMAC) learn(b.subarray(6, 12))
    const ip = b.subarray(30, 34).join('.'), key = sport + ':' + ip + ':' + dport
    const flags = b[47], seq = u32(b, 38), ack = u32(b, 42), win = u16(b, 48)
    const n = end - start, syn = !!(flags & SYN), fin = !!(flags & FIN)
    const initial = (flags & 0x3f) === SYN && !n // allow ECN negotiation bits
    let f = flows.get(key)
    if (f && f.state === 'resolving') return
    if (flags & RST) {
      if (!f || syn || fin) return
      if (f.state === 'synSent') {
        // No peer ISN yet: only an ACK covering our SYN validates a reset.
        if ((flags & ACK) && ack === f.seq) { inc('forwardRefused'); close(f) }
        return
      }
      if (seq === f.ack && (f.state !== 'synReceived' || !(flags & ACK) || ack === f.seq)) close(f)
      else if ((f.state === 'up' || f.state === 'accepting') && (diff(seq, f.ack) >>> 0) < CAP - f.backlog) send(f, ACK)
      return
    }
    if (!f) {
      const addr = { mac: b.slice(6, 12), local: b.slice(26, 30), remote: b.slice(30, 34), sport, dport }
      let permit = false
      if (initial && pool.active < MAX_FLOWS) {
        try { permit = allowed(ip, dport) === true } catch { inc('policyError') }
      }
      if (!permit) {
        // CLOSED: reset old connections without opening a native socket or answering RSTs.
        if (flags & ACK) send(addr, RST, empty, ack)
        else {
          addr.ack = (seq + n + Number(syn) + Number(fin)) >>> 0
          send(addr, RST | ACK, empty, 0)
        }
        inc('refused'); return
      }
      do { pool.serial = pool.serial % (FORWARD_MIN - 1) + 1 } while (natIDs.has(pool.serial))
      f = track(addr, key, pool.serial, 'opening', (seq + 1) >>> 0, win, mss)
      inc('syn'); open(f, ip); return
    }
    if (f.state === 'opening') return // no ACK can establish a not-yet-sent SYN
    const activeHandshake = f.state === 'synSent'
    if (activeHandshake) {
      if ((flags & (0x3f & ~PSH)) !== (SYN | ACK) || ack !== f.seq) { inc('badHandshake'); return }
      f.ack = (seq + 1) >>> 0; f.mss = mss
      f.state = 'accepting'; f.deadline = Date.now() + OPEN_LIMIT
      inc('established')
    } else if (syn) {
      if (initial && f.state === 'synReceived' && ((seq + 1) >>> 0) === f.ack) {
        inc('retransmit'); send(f, SYN | ACK, empty, f.base)
      } else if (f.state === 'up' || f.state === 'accepting') send(f, ACK)
      return
    }
    if (!(flags & ACK)) return
    if (f.state === 'synReceived') {
      if (seq !== f.ack || ack !== f.seq) { inc('badHandshake'); return }
      f.state = 'up'; inc('established')
    }
    // In-order receiver: duplicate ACK for gaps, retransmissions and keepalive probes.
    if ((!activeHandshake && seq !== f.ack) || (diff(ack, f.base) >>> 0) > diff(f.seq, f.base)) {
      inc('outOfOrder'); send(f, ACK); return
    }
    advance(f, ack)
    if (!win && (f.win || !f.probeAt)) {
      f.probeDelay = 1000; f.probeAt = Date.now() + 750
    } else if (win && !f.win) {
      f.activity = Date.now(); f.waiting = false
    }
    f.win = win
    if (n || fin) {
      const room = f.gotFin ? 0 : CAP - f.backlog, take = Math.min(n, room)
      if (take) {
        f.pending.set(b.subarray(start, start + take), f.used)
        f.used += take; f.backlog += take
      }
      const acceptFin = fin && n < room
      if (acceptFin) f.gotFin = true
      if (take || acceptFin) {
        f.ack = (f.ack + take + Number(acceptFin)) >>> 0
        f.activity = Date.now()
      }
      send(f, ACK)
      if (f.state === 'up' && (take || acceptFin)) drain(f)
    } else if (activeHandshake) send(f, ACK)
    // SYN+ACK payload and early banners use the normal bounded receive window.
    // Do not touch the native stream until the host confirms ownership.
    if (f.state === 'accepting') {
      if (activeHandshake && !f.dead) void notifyAccepted(f)
      return
    }
    finish(f); pump(f)
  }
  const timer = setInterval(tick, 100)
  function reset() {
    guestMAC = null; arpAt = 0
    for (const f of Array.from(flows.values())) close(f)
  }
  function stop() {
    if (stopped) return
    stopped = true; clearInterval(timer); reset()
  }
  return { input, learn, forward, unforward, stop, reset }
}

// The patched frontend calls this instead of opening the upstream WebSocket.
function makeWire(shared) {
  const stats=Object.create(null)
  const ctrl=new Int32Array(shared,0,4),data=new Uint8Array(shared,16)
  const queue=[]
  let pending=0,offset=0,partial=new Uint8Array(0),done=false,accepted=false
  const call=(id,op,extra={})=>window.webkit.messageHandlers.mtLocalIO.postMessage({...extra,id,op}).catch(()=> 'error')
  function reply(frame){
    if(done||pending+frame.length+4>262144||queue.length>=512)return
    const pkt=new Uint8Array(frame.length+4)
    new DataView(pkt.buffer).setUint32(0,frame.length);pkt.set(frame,4)
    queue.push(pkt);pending+=pkt.length;Atomics.store(ctrl,3,1)
  }
  const tcp=makeTCP(reply,stats,call,(_,port)=>port>=1&&port<=65535)
  const lan=makeLAN(reply,stats,{
    learn:tcp.learn,
    guest:'192.168.128.15',router:'192.168.128.1',dns:'192.168.128.1',
    lookup:async name=>{const result=await call(0,'dns',{name});if(result==='error')throw Error('lookup');return result}
  })
  // true reserves the flow; 'accepted' signals completion, 'drop' releases it.
  window.__mtForward=tcp.forward
  window.__mtUnforward=tcp.unforward
  function send(raw){
    const a=new Uint8Array(raw)
    if(a.length>1048576)throw Error('frame budget')
    const b=new Uint8Array(partial.length+a.length); b.set(partial);b.set(a,partial.length)
    let i=0
    while(i+4<=b.length){
      const n=new DataView(b.buffer,i,4).getUint32(0)
      if(n<14||n>65535)throw Error('frame length')
      if(i+4+n>b.length)break
      const f=b.subarray(i+4,i+4+n);i+=4+n
      if(f[12]===8&&f[13]===0&&f[23]===6)tcp.input(f);else lan(f)
    }
    partial=b.slice(i)
  }
  function receive(limit){
    let written=0;limit=Math.min(limit>>>0,data.length)
    while(written<limit&&queue.length){
      const frame=queue[0],n=Math.min(frame.length-offset,limit-written)
      data.set(frame.subarray(offset,offset+n),written);written+=n;pending-=n;offset+=n
      if(offset===frame.length){queue.shift();offset=0}
    }
    ctrl[2]=written;Atomics.store(ctrl,3,pending>0?1:0)
  }
  function reset(){
    queue.length=0;offset=pending=0;partial=new Uint8Array(0);Atomics.store(ctrl,3,0)
    tcp.reset();void call(0,'reset')
  }
  function disable(){
    if(done)return
    done=true
    if(window.__mtForward===tcp.forward)delete window.__mtForward
    if(window.__mtUnforward===tcp.unforward)delete window.__mtUnforward
    reset();tcp.stop()
    removeEventListener('offline',reset);removeEventListener('online',reset);removeEventListener('pagehide',disable)
  }
  addEventListener('offline',reset);addEventListener('online',reset);addEventListener('pagehide',disable)
  return {disable,onWorkerMessage(event){
    const m=event.data
    try {
      ctrl[1]=0;ctrl[2]=0
      if(done){ctrl[1]=-1;return}
      switch(m.type){
        case 'accept':accepted=true;data[0]=1;break
        case 'send':if(accepted)send(m.buf);else ctrl[1]=-1;break
        case 'recv':receive(m.len);break
        case 'recv-is-readable':data[0]=pending?1:0;break
        default:ctrl[1]=-1
      }
    } catch {partial=new Uint8Array(0);ctrl[1]=-1}
    finally {Atomics.store(ctrl,0,1);Atomics.notify(ctrl,0)}
  }}
}
`
