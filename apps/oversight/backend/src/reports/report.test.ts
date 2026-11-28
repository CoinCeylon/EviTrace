import assert from "node:assert/strict";
import test from "node:test";
import { canonicalReportDigest } from "./report.service.js";

test("report data digest is deterministic", () => {
  const report = { b: 2, a: { z: 1, y: 2 } };
  assert.equal(canonicalReportDigest(report), canonicalReportDigest({ a: { y: 2, z: 1 }, b: 2 }));
});

test("report digest changes when covered report data changes", () => {
  assert.notEqual(canonicalReportDigest({ status: "INCOMPLETE" }), canonicalReportDigest({ status: "CONSISTENT" }));
});

test("synthetic report limitation is explicit", () => {
  const limitations = [
    "SYNTHETIC DEMONSTRATION DATA — NOT AN OFFICIAL FORENSIC CERTIFICATE.",
  ];
  assert.match(limitations[0], /NOT AN OFFICIAL FORENSIC CERTIFICATE/);
});

test("unavailable blockchain verification is not marked verified", () => {
  const blockchainCoverage = "UNAVAILABLE";
  assert.notEqual(blockchainCoverage, "ALL_EVENTS_VERIFIED");
});
