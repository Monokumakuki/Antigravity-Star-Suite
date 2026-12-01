"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { HostGuard, stripDebugArgs, withDebugArgs, hasDebugArgs, hostExeFromCommandLine, relaunchScript, DEBUG_ARGS } = require("./host-guard.cjs");

const HOST = "C:\\Users\\Test\\AppData\\Local\\Programs\\antigravity\\Antigravity.exe";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "star-guard-"));

function makeGuard(overrides = {}) {
  const calls = { discover: 0, repair: [], relaunch: [], logs: [] };
  const state = { found: null, hosts: [], relaunchResult: { closed: true, started: true }, connectAfterRelaunch: true, connected: false };
  const stateDir = overrides.stateDir || tmp();
  const guard = new HostGuard({
    stateDir,
    discover: async () => {
      calls.discover++;
      if (state.found) return state.found;
      return state.connected ? { port: 1, target: { webSocketDebuggerUrl: "ws://127.0.0.1:1/x" } } : null;
    },
    probe: async () => state.hosts,
    repair: async hostExe => {
      calls.repair.push(hostExe);
      return [{ path: "C:\\x.lnk", arguments: DEBUG_ARGS }];
    },
    relaunch: async (hostExe, pids) => {
      calls.relaunch.push({ hostExe, pids });
      if (state.relaunchResult.closed || state.appearAfterRelaunch) state.connected = state.connectAfterRelaunch;
      return state.relaunchResult;
    },
    log: line => calls.logs.push(line),
    onEvent: () => {},
    pollMs: 1,
    now: () => 1_000_000,
    ...overrides,
  });
  return { guard, calls, state, stateDir };
}

test("host argument rewriting keeps existing flags and drops stale ports", () => {
  assert.equal(hasDebugArgs("--remote-debugging-port=9222"), true);
  assert.equal(hasDebugArgs('--profile "a b"'), false);
  assert.equal(stripDebugArgs('--profile "a b" --remote-debugging-port=9222 --remote-debugging-address=127.0.0.1'), '--profile "a b"');
  assert.equal(withDebugArgs('--profile "a b" --remote-debugging-port=9222'), '--profile "a b" ' + DEBUG_ARGS);
  assert.equal(withDebugArgs(""), DEBUG_ARGS);
  assert.equal(hostExeFromCommandLine(`"${HOST}" "--remote-debugging-port=0"`), HOST);
  assert.equal(hostExeFromCommandLine(`${HOST} --flag`), HOST);
});

test("connected host needs no repair and clears relaunch memory", async () => {
  const { guard, calls, state } = makeGuard();
  state.found = { port: 5, target: { webSocketDebuggerUrl: "ws://127.0.0.1:5/x" } };
  guard.tried.add(3);
  const status = await guard.tick();
  assert.equal(status.state, "connected");
  assert.equal(status.connected, true);
  assert.equal(calls.repair.length, 0);
  assert.equal(calls.relaunch.length, 0);
  assert.equal(guard.tried.size, 0);
});

test("no host reports host-down without touching launch entries", async () => {
  const { guard, calls } = makeGuard();
  const status = await guard.tick();
  assert.equal(status.state, "host-down");
  assert.equal(calls.repair.length, 0);
  assert.equal(guard.hint, "Antigravity 未启动");
});

test("a host started with the debug flag is only waited on", async () => {
  const { guard, calls, state } = makeGuard();
  state.hosts = [{ pid: 7, started: 999_000, debug: true, exe: HOST }];
  const status = await guard.tick();
  assert.equal(status.state, "connecting");
  assert.equal(calls.repair.length, 0);
  assert.equal(calls.relaunch.length, 0);
});

test("a freshly started host without the flag is repaired and relaunched exactly once", async () => {
  const { guard, calls, state } = makeGuard();
  state.hosts = [{ pid: 9, started: 990_000, debug: false, exe: HOST }];
  const first = await guard.tick();
  assert.equal(first.state, "connected");
  assert.equal(calls.repair.length, 1);
  assert.equal(calls.relaunch.length, 1);
  assert.deepEqual(calls.relaunch[0].pids, [9]);
  assert.equal(calls.relaunch[0].hostExe, HOST);
  const second = await guard.tick();
  assert.equal(second.state, "connected");
  assert.equal(calls.relaunch.length, 1, "the same pid is never relaunched twice");
});

test("an older host without the flag keeps running and only gets repaired entries", async () => {
  const { guard, calls, state } = makeGuard();
  state.hosts = [{ pid: 11, started: 1, debug: false, exe: HOST }];
  const status = await guard.tick();
  assert.equal(status.state, "needs-restart");
  assert.match(status.message, /重开一次 Antigravity/);
  assert.equal(calls.repair.length, 1);
  assert.equal(calls.relaunch.length, 0);
  assert.match(guard.hint, /重开一次 Antigravity/);
});

test("a host that refuses to close is left alone instead of being killed", async () => {
  const { guard, calls, state } = makeGuard();
  state.hosts = [{ pid: 13, started: 999_000, debug: false, exe: HOST }];
  state.relaunchResult = { closed: false, started: false };
  const status = await guard.tick();
  assert.equal(status.state, "needs-restart");
  assert.equal(calls.relaunch.length, 1);
  assert.match(status.message, /重开一次 Antigravity/);
});

test("a host restarted by someone else while we waited counts as connected", async () => {
  const { guard, calls, state } = makeGuard();
  state.hosts = [{ pid: 14, started: 999_000, debug: false, exe: HOST }];
  state.relaunchResult = { closed: false, started: false };
  state.appearAfterRelaunch = true;
  const status = await guard.tick();
  assert.equal(status.state, "connected");
  assert.equal(status.connected, true);
  assert.equal(calls.relaunch.length, 1);
});

test("auto relaunch can be disabled while entry repair still happens", async () => {
  const { guard, calls, state } = makeGuard({ autoRelaunch: false });
  state.hosts = [{ pid: 15, started: 999_000, debug: false, exe: HOST }];
  const status = await guard.tick();
  assert.equal(status.state, "needs-restart");
  assert.equal(calls.repair.length, 1);
  assert.equal(calls.relaunch.length, 0);
});

test("a lock held by the other plugin stops duplicate repairs and relaunches", async () => {
  const { guard, calls, state, stateDir } = makeGuard();
  fs.writeFileSync(path.join(stateDir, "guard.lock"), "12345");
  state.hosts = [{ pid: 21, started: 999_000, debug: false, exe: HOST }];
  const status = await guard.tick();
  assert.equal(status.state, "connecting");
  assert.equal(calls.repair.length, 0);
  assert.equal(calls.relaunch.length, 0);
  assert(fs.existsSync(path.join(stateDir, "guard.lock")), "the other owner's lock is left untouched");
});

test("a stale lock is reclaimed so a crashed instance cannot block recovery", async () => {
  const { guard, calls, state, stateDir } = makeGuard({ now: () => Date.now() });
  const lock = path.join(stateDir, "guard.lock");
  fs.writeFileSync(lock, "99999");
  const old = new Date(Date.now() - 10 * 60 * 1000);
  fs.utimesSync(lock, old, old);
  state.hosts = [{ pid: 23, started: Date.now() - 1000, debug: false, exe: HOST }];
  const status = await guard.tick();
  assert.equal(status.state, "connected");
  assert.equal(calls.relaunch.length, 1);
  assert.equal(fs.existsSync(lock), false, "the lock is released after the tick");
});

test("a host that appears after the guard started is treated as new even beyond the grace window", async () => {
  const { guard, calls, state } = makeGuard();
  state.hosts = [];
  await guard.tick();
  state.hosts = [{ pid: 31, started: 1, debug: false, exe: HOST }];
  const status = await guard.tick();
  assert.equal(status.state, "connected");
  assert.equal(calls.relaunch.length, 1);
  assert.deepEqual(calls.relaunch[0].pids, [31]);
});

test("recovery decisions are logged once per state instead of once per tick", async () => {
  const { guard, calls, state } = makeGuard();
  state.hosts = [{ pid: 25, started: 1, debug: false, exe: HOST }];
  await guard.tick();
  await guard.tick();
  const recovery = calls.logs.filter(line => line.startsWith("repair-only"));
  assert.equal(recovery.length, 1);
});

// Regression: a host started through ProcessStartInfo(UseShellExecute=false) inherits this
// PowerShell's redirected stdout and dies with "EPIPE: broken pipe" the moment the pipe closes.
test("relaunch detaches the host through ShellExecute instead of inheriting stdio", () => {
  const script = relaunchScript();
  assert.match(script, /Start-Process -FilePath \$env:STAR_HOST/);
  assert.doesNotMatch(script, /UseShellExecute=\$false/);
  assert.doesNotMatch(script, /ProcessStartInfo/);
});

test("relaunch still refuses to force-kill and waits for the observed pids", () => {
  const script = relaunchScript();
  assert.match(script, /CloseMainWindow/);
  assert.doesNotMatch(script, /Stop-Process|Kill\(/);
  assert.match(script, /AddSeconds\(45\)/);
});
