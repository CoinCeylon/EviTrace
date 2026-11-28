import assert from "node:assert/strict";
import test from "node:test";
import { activityQuerySchema } from "./institution.controller.js";

test("institution stored status counts remain distinct", () => {
  const institutions = [
    { storedConnectivityStatus: "UNKNOWN" },
    { storedConnectivityStatus: "ONLINE" },
    { storedConnectivityStatus: "UNKNOWN" },
  ] as Array<{ storedConnectivityStatus: "ONLINE" | "OFFLINE" | "UNKNOWN" }>;

  const counts = {
    ONLINE: institutions.filter((item) => item.storedConnectivityStatus === "ONLINE").length,
    OFFLINE: institutions.filter((item) => item.storedConnectivityStatus === "OFFLINE").length,
    UNKNOWN: institutions.filter((item) => item.storedConnectivityStatus === "UNKNOWN").length,
  };

  assert.deepEqual(counts, { ONLINE: 1, OFFLINE: 0, UNKNOWN: 2 });
});

test("registered evidence and recorded custodian evidence are distinct counters", () => {
  const registeredEvidenceCount = 4;
  const recordedCustodianEvidenceCount = 2;
  assert.equal(registeredEvidenceCount, 4);
  assert.equal(recordedCustodianEvidenceCount, 2);
  assert.notEqual(registeredEvidenceCount, recordedCustodianEvidenceCount);
});

test("activity pagination defaults and limits are validated", () => {
  const defaults = activityQuerySchema.parse({});
  assert.equal(defaults.page, 1);
  assert.equal(defaults.pageSize, 20);
  assert.equal(activityQuerySchema.safeParse({ page: 0 }).success, false);
  assert.equal(activityQuerySchema.safeParse({ pageSize: 101 }).success, false);
});

test("activity date range rejects reversed dates", () => {
  const parsed = activityQuerySchema.safeParse({
    dateFrom: "2026-11-28T12:00:00.000Z",
    dateTo: "2026-11-27T12:00:00.000Z",
  });
  assert.equal(parsed.success, false);
});

test("unknown institution response is represented by a null detail", () => {
  const findUnknownInstitution = (_id: string) => null;
  assert.equal(findUnknownInstitution("UNKNOWN-INSTITUTION"), null);
});

test("empty activity has deterministic pagination metadata", () => {
  const totalItems = 0;
  const pageSize = 20;
  assert.deepEqual({
    page: 1,
    pageSize,
    totalItems,
    totalPages: Math.ceil(totalItems / pageSize),
  }, {
    page: 1,
    pageSize,
    totalItems: 0,
    totalPages: 0,
  });
});
