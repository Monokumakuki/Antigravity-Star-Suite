"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PAGE_URL, WS_URL, Cdp } = require("./host.cjs");

// The 2.34.x host serves the workspace over https from its own loopback port, which is not the
// debug port. Matching only http + the debug port made both plugins report "等待连接".
test("page matching accepts the https workspace page on a separate loopback port", () => {
  assert.ok(PAGE_URL.test("https://127.0.0.1:63180/"));
  assert.ok(PAGE_URL.test("http://127.0.0.1:57914/"));
  assert.ok(PAGE_URL.test("http://localhost:8080/app"));
});

test("page matching still ignores non-workspace targets", () => {
  assert.ok(!PAGE_URL.test("data:text/html;charset=utf-8,%3Chtml%3E"));
  assert.ok(!PAGE_URL.test("plugin://swarm--swarm_board-57772/?token=x"));
  assert.ok(!PAGE_URL.test("https://example.com/"));
  assert.ok(!PAGE_URL.test("https://127.0.0.1.evil.com/"));
});

test("only loopback websocket urls can be attached", () => {
  assert.throws(() => new Cdp("ws://10.0.0.5:9222/devtools/page/x"), /仅允许本机宿主/);
  assert.ok(WS_URL.test("ws://127.0.0.1:63708/devtools/page/4514EE78"));
});
