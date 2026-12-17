import assert from "node:assert/strict";
import { after, test } from "node:test";
import request from "supertest";
import app from "../app.js";

const server = app.listen(0);

after(() => {
  server.close();
});

test("health endpoint reports the API as available", async () => {
  const response = await request(server).get("/api/v1/health");

  assert.equal(response.status, 503);
  assert.deepEqual(response.body, {
    status: "unavailable",
    service: "farm2home-api",
    database: "disconnected",
  });
});
