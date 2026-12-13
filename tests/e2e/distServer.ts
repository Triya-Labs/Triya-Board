import { existsSync, readFileSync, statSync } from "node:fs";
import type { Server } from "node:http";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

export interface DistServer {
  /** For example `http://localhost:49231`. */
  readonly origin: string;
  /**
   * Simulates a deployment: from now on `/sw.js` is served with one more line in it, which a
   * browser treats as a new version of the service worker.
   */
  publishNewVersion(): void;
  close(): Promise<void>;
}

/**
 * Serves the production build in `dist/` on its own port, for the one flow the shared preview
 * server cannot show: a new version arriving while the app is open. Each test that needs it
 * starts its own server, so "deploying" in one test cannot disturb any other.
 */
export async function serveDist(): Promise<DistServer> {
  let version = 0;

  const server: Server = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    let file = normalize(join(DIST, pathname));
    if (!file.startsWith(DIST)) {
      response.writeHead(403).end();
      return;
    }
    // Unknown paths get index.html, as on Cloudflare Workers (wrangler.jsonc).
    if (!existsSync(file) || statSync(file).isDirectory()) {
      file = join(DIST, "index.html");
    }
    let body: Buffer | string = readFileSync(file);
    if (pathname === "/sw.js" && version > 0) {
      body = `${body.toString("utf8")}\n// simulated deployment ${version}\n`;
    }
    response.writeHead(200, {
      "Content-Type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    response.end(body);
  });

  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    origin: `http://localhost:${port}`,
    publishNewVersion: () => {
      version += 1;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
