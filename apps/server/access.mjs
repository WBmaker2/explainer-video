import http from "node:http";

// 배포된 웹 스튜디오. 이 컴퓨터에서 띄운 개발 서버(localhost)는 포트와 관계없이 허용한다.
const ALLOWED_SITES = new Set(["https://wbmaker2.github.io"]);
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1"]);

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function isAllowedOrigin(origin) {
  if (ALLOWED_SITES.has(origin)) return true;
  const url = parseUrl(origin);
  return url?.protocol === "http:" && LOCAL_HOSTNAMES.has(url.hostname);
}

// 외부 도메인을 127.0.0.1로 연결해 우회하는 요청(DNS rebinding)을 막는다.
function isLocalHost(host) {
  return LOCAL_HOSTNAMES.has(parseUrl(`http://${host}`)?.hostname);
}

/** 이 컴퓨터와 허용한 사이트에서 온 요청만 handler로 넘기는 HTTP 서버를 만든다. */
export function createLocalServer(handler) {
  return http.createServer((req, res) => {
    const { origin, host } = req.headers;
    res.setHeader("Vary", "Origin");

    // 브라우저는 다른 사이트로 보내는 POST에 항상 Origin을 붙인다. Origin이 없으면 명령줄 도구 등이다.
    if (!isLocalHost(host) || (origin !== undefined && !isAllowedOrigin(origin))) {
      res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "허용되지 않은 사이트의 요청입니다." }));
      return;
    }

    if (origin !== undefined) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    return handler(req, res);
  });
}

/** 같은 네트워크의 다른 기기가 접속하지 못하도록 이 컴퓨터에서만 연결을 받는다. */
export function listenLocal(server, port, onListening) {
  return server.listen(port, "127.0.0.1", onListening);
}
