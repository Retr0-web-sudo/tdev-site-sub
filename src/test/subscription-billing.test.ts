import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

const dbQuery = vi.hoisted(() => vi.fn());
vi.mock("@neondatabase/serverless", () => ({
  neon: () => ({ query: dbQuery }),
  neonConfig: {},
}));
vi.mock("../../server/middleware", () => ({
  authenticate: (req, res, next) => {
    if (!req.headers.authorization) return res.status(401).json({ success: false });
    req.userId = "test-user";
    next();
  },
  requireAdmin: (_req, _res, next) => next(),
  cacheControl: () => (_req, _res, next) => next(),
}));
import router from "../../server/subscription-routes";

let server: Server;
let base: string;
let initialCronSecret: string | undefined;
let initialDbUrl: string | undefined;

beforeAll(async () => {
  initialCronSecret = process.env.CRON_SECRET;
  initialDbUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgresql://test:local@invalid.example/test";
  const app = express();
  app.use(express.json());
  app.use("/api", router);
  await new Promise<void>((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
afterAll(async () => {
  if (initialCronSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = initialCronSecret;
  if (initialDbUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = initialDbUrl;
  await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
});
beforeEach(() => dbQuery.mockReset());

describe("Subscription mutations stay unavailable without payment verification", () => {
  it("rejects even authenticated subscription creation without touching the database", async () => {
    const res = await fetch(base + "/subscriptions", { method: "POST", headers: { authorization: "test", "content-type": "application/json" }, body: JSON.stringify({ planId: "sample" }) });
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ success: false, error: expect.stringContaining("No payment was collected") });
    expect(dbQuery).not.toHaveBeenCalled();
  });
  it("returns unauthorized when the recurring cron secret is missing", async () => {
    delete process.env.CRON_SECRET;
    expect((await fetch(base + "/cron/billing", { method: "POST" })).status).toBe(401);
    expect(dbQuery).not.toHaveBeenCalled();
  });
  it("does not fabricate renewals even for an authorized cron request", async () => {
    process.env.CRON_SECRET = "test-cron-secret";
    const res = await fetch(base + "/cron/billing", { method: "POST", headers: { "x-cron-secret": "test-cron-secret" } });
    expect(res.status).toBe(503);
    expect(dbQuery).not.toHaveBeenCalled();
  });
  it("does not activate a subscription via the update endpoint", async () => {
    const res = await fetch(base + "/subscriptions/test-id", { method: "PATCH", headers: { authorization: "test", "content-type": "application/json" }, body: JSON.stringify({ status: "active" }) });
    expect(res.status).toBe(503);
    expect(dbQuery).not.toHaveBeenCalled();
  });
});
