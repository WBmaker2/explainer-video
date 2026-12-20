#!/usr/bin/env node
/**
 * Local Render Bridge for Explainer Studio
 * Wraps vendor/explainer-video's Playwright + FFmpeg + Readcheck pipeline
 * over a lightweight CORS-enabled HTTP server (default: http://localhost:4321).
 */

import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

// Ensure Homebrew / standard paths are available for ffmpeg on macOS
const extraPaths = ["/opt/homebrew/bin", "/usr/local/bin"];
const curPath = process.env.PATH || "";
for (const p of extraPaths) {
  if (!curPath.split(":").includes(p)) {
    process.env.PATH = `${p}:${process.env.PATH || ""}`;
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const VENDOR = path.join(ROOT, "vendor", "explainer-video");
const PORT = Number(process.env.PORT || 4321);

const { runReadcheck } = await import(pathToFileURL(path.join(VENDOR, "core/render/readcheck.mjs")).href);
const { renderExplainer } = await import(pathToFileURL(path.join(VENDOR, "core/render/render-video.mjs")).href);
const { launchHeadlessBrowser } = await import(pathToFileURL(path.join(VENDOR, "core/render/browser.mjs")).href);
const { chromium } = await import(pathToFileURL(path.join(VENDOR, "node_modules/playwright-core/index.mjs")).href);

// Prefer Playwright's verified bundled Chromium if CHROME_PATH is not explicitly provided
if (!process.env.CHROME_PATH) {
  try {
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) {
      process.env.CHROME_PATH = bundled;
    }
  } catch {
    // fallback to browser.mjs auto-discovery
  }
}

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(res, status, data) {
  setCors(res);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req, maxBytes = 150 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("요청 크기가 허용 한도(150MB)를 초과했습니다."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf-8")));
      } catch (err) {
        reject(new Error(`잘못된 JSON 요청: ${err.message}`));
      }
    });
    req.on("error", reject);
  });
}

function checkFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function normalizeAudioLoudness(inWav, outWav) {
  try {
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        inWav,
        "-af",
        "loudnorm=I=-14:TP=-1.5:LRA=11",
        "-ar",
        "48000",
        "-ac",
        "2",
        outWav,
      ],
      { stdio: "ignore" }
    );
    return outWav;
  } catch {
    return inWav;
  }
}

const server = http.createServer(async (req, res) => {
  setCors(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://localhost:${PORT}`);

  if (req.method === "GET" && url.pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true,
      engine: "doorlessai/explainer-video",
      ffmpeg: checkFfmpeg(),
      port: PORT,
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/readcheck") {
    let tmpDir = null;
    let browser = null;
    try {
      const body = await readJsonBody(req);
      if (!body.html) {
        sendJson(res, 400, { error: "html 필드가 필요합니다." });
        return;
      }
      const aspect = body.aspect === "9:16" ? "9:16" : "16:9";
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "explainer-qa-"));
      const htmlPath = path.join(tmpDir, "scene.html");
      fs.writeFileSync(htmlPath, body.html, "utf-8");

      browser = await launchHeadlessBrowser();
      const report = await runReadcheck({
        target: htmlPath,
        aspects: body.both ? ["16:9", "9:16"] : [aspect],
        samples: Number(body.samples || 6),
        browserInstance: browser,
      });
      sendJson(res, 200, report);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    } finally {
      if (browser) await browser.close().catch(() => {});
      if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/render") {
    let tmpDir = null;
    let browser = null;
    try {
      const body = await readJsonBody(req);
      if (!body.html) {
        sendJson(res, 400, { error: "html 필드가 필요합니다." });
        return;
      }
      if (!checkFfmpeg()) {
        sendJson(res, 500, { error: "FFmpeg가 설치되어 있지 않습니다." });
        return;
      }

      const aspect = body.aspect === "9:16" ? "9:16" : "16:9";
      const fps = Number(body.fps) === 60 ? 60 : 30;
      const duration = body.duration ? Number(body.duration) : null;

      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "explainer-render-"));
      const htmlPath = path.join(tmpDir, "scene.html");
      const outMp4 = path.join(tmpDir, "output.mp4");
      fs.writeFileSync(htmlPath, body.html, "utf-8");

      let audioPath = null;
      if (body.audioWavBase64) {
        const rawWav = path.join(tmpDir, "raw.wav");
        const normWav = path.join(tmpDir, "mastered.wav");
        fs.writeFileSync(rawWav, Buffer.from(body.audioWavBase64, "base64"));
        audioPath = normalizeAudioLoudness(rawWav, normWav);
      }

      browser = await launchHeadlessBrowser();

      if (body.runReadcheck !== false) {
        const qa = await runReadcheck({
          target: htmlPath,
          aspects: [aspect],
          samples: 5,
          browserInstance: browser,
        });
        if (!qa.passed) {
          console.warn("[Readcheck Warning]", JSON.stringify(qa.aspects[aspect]?.issues || []));
        }
      }

      await renderExplainer({
        target: htmlPath,
        aspect,
        fps,
        duration,
        outMp4,
        audioPath,
        browserInstance: browser,
      });

      const mp4Buffer = fs.readFileSync(outMp4);
      setCors(res);
      res.writeHead(200, {
        "Content-Type": "video/mp4",
        "Content-Length": mp4Buffer.length,
        "Content-Disposition": `attachment; filename="explainer-${aspect.replace(":", "x")}.mp4"`,
      });
      res.end(mp4Buffer);
    } catch (err) {
      console.error("[Render Error]", err);
      sendJson(res, 500, { error: err.message });
    } finally {
      if (browser) await browser.close().catch(() => {});
      if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    return;
  }

  sendJson(res, 404, { error: "Not Found" });
});

server.listen(PORT, () => {
  console.log(`Explainer Studio Local Render Bridge listening on http://localhost:${PORT}`);
  console.log(`Engine root: ${VENDOR} | FFmpeg: ${checkFfmpeg() ? "ready" : "missing"}`);
});
