import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import { after, before, test } from "node:test";
import { createLocalServer, listenLocal } from "./access.mjs";

let server;
let port;
let handled = 0;

before(async () => {
  server = createLocalServer((req, res) => {
    handled += 1;
    res.writeHead(200);
    res.end("ok");
  });
  await new Promise((resolve) => listenLocal(server, 0, resolve));
  port = server.address().port;
});

after(() => server.close());

function send({ method = "POST", headers = {}, host = "127.0.0.1" } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host, port, method, path: "/api/render", headers }, (res) => {
      res.resume();
      res.on("end", () => resolve(res));
    });
    req.on("error", reject);
    req.end();
  });
}

for (const origin of [
  "https://wbmaker2.github.io",
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:4173",
]) {
  test(`허용한 사이트의 요청을 처리한다: ${origin}`, async () => {
    const res = await send({ headers: { Origin: origin } });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["access-control-allow-origin"], origin);
    assert.equal(res.headers.vary, "Origin");
  });
}

for (const origin of [
  "https://evil.example",
  "http://wbmaker2.github.io",
  "https://wbmaker2.github.io.evil.example",
  "http://localhost.evil.example",
  "http://192.168.0.10:5173",
  "null",
]) {
  test(`다른 사이트의 요청은 처리하지 않고 거절한다: ${origin}`, async () => {
    const count = handled;
    const res = await send({ headers: { Origin: origin, "Content-Type": "text/plain" } });
    assert.equal(res.statusCode, 403);
    assert.equal(res.headers["access-control-allow-origin"], undefined);
    assert.equal(handled, count);
  });
}

test("허용한 사이트의 사전 요청(preflight)에 응답한다", async () => {
  const res = await send({ method: "OPTIONS", headers: { Origin: "https://wbmaker2.github.io" } });
  assert.equal(res.statusCode, 204);
  assert.equal(res.headers["access-control-allow-origin"], "https://wbmaker2.github.io");
  assert.equal(res.headers["access-control-allow-headers"], "Content-Type");
});

test("다른 사이트의 사전 요청(preflight)은 거절한다", async () => {
  const res = await send({ method: "OPTIONS", headers: { Origin: "https://evil.example" } });
  assert.equal(res.statusCode, 403);
});

test("Origin이 없는 이 컴퓨터의 명령줄 요청은 처리한다", async () => {
  assert.equal((await send()).statusCode, 200);
});

test("다른 도메인을 이 컴퓨터로 연결한 요청(DNS rebinding)은 거절한다", async () => {
  const res = await send({ method: "GET", headers: { Host: `evil.example:${port}` } });
  assert.equal(res.statusCode, 403);
});

test("이 컴퓨터의 네트워크 주소로는 접속할 수 없다", async (t) => {
  assert.equal(server.address().address, "127.0.0.1");
  const lan = Object.values(os.networkInterfaces()).flat().find((i) => i.family === "IPv4" && !i.internal);
  if (!lan) return t.skip("네트워크 주소가 없음");
  await assert.rejects(send({ host: lan.address }), { code: "ECONNREFUSED" });
});
