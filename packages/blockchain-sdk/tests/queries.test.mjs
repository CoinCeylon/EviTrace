import test from "node:test";
import assert from "node:assert/strict";

import {
    createCardanoAuditClient,
    CardanoQueryError,
} from "../dist/index.js";


const POLICY = "aa".repeat(28);
const ASSET_NAME = "bb".repeat(32);
const ASSET_UNIT = POLICY + ASSET_NAME;

const TX_ID = "cc".repeat(32);
const COMMITMENT = "dd".repeat(32);


// Minimal deployment fixture for query tests.

const deployment = {
    network: "preprod",

    networkId: 0,

    institutions: [],

    evidence: {
        policyId: POLICY,
        address: "test-script-address",
    },
};


// Create an isolated audit client.

function createClient(options = {}) {

    return createCardanoAuditClient({
        projectId: "preprod-test-project",
        deployment,
        ...options,
    });
}


// Replace fetch only for the duration of a test.

async function withMockFetch(mock, action) {

    const originalFetch = globalThis.fetch;

    globalThis.fetch = mock;

    try {

        return await action();

    } finally {

        globalThis.fetch = originalFetch;
    }
}


function jsonResponse(data, status = 200) {

    return new Response(
        JSON.stringify(data),
        {
            status,

            headers: {
                "Content-Type": "application/json",
            },
        }
    );
}


// Configuration tests.

test("Q01: Create read-only audit client", () => {

    const client = createClient();

    assert.ok(client);
});


test("Q02: Reject missing project ID", () => {

    assert.throws(
        () => createClient({
            projectId: "",
        })
    );
});


test("Q03: Reject non-Preprod project ID", () => {

    assert.throws(
        () => createClient({
            projectId: "mainnet-test-project",
        })
    );
});


test("Q04: Reject invalid confirmation threshold", () => {

    assert.throws(
        () => createClient({
            minimumConfirmations: 0,
        })
    );
});


test("Q05: Reject wrong evidence NFT policy", async () => {

    const client = createClient();

    await assert.rejects(
        () => client.getEvidence(
            "ff".repeat(28) + ASSET_NAME
        ),

        error =>
            error instanceof CardanoQueryError &&
            error.kind === "INCONSISTENT"
    );
});


test("Q06: Reject unknown institution", async () => {

    const client = createClient();

    await assert.rejects(
        () => client.getInstitutionRegistry(
            "UNKNOWN"
        )
    );
});


// Transaction status tests.

test("Q07: Identify confirmed transaction", async () => {

    const client = createClient({
        minimumConfirmations: 3,
    });

    await withMockFetch(

        async url => {

            if (url.endsWith("/blocks/latest")) {

                return jsonResponse({
                    height: 105,
                });
            }

            return jsonResponse({
                hash: TX_ID,
                block_height: 100,
                valid_contract: true,
            });
        },

        async () => {

            const result =
                await client.getTransactionStatus(TX_ID);

            assert.equal(result.status, "CONFIRMED");
            assert.equal(result.confirmations, 6);
        }
    );
});


test("Q08: Identify insufficient confirmations", async () => {

    const client = createClient({
        minimumConfirmations: 5,
    });

    await withMockFetch(

        async url => {

            if (url.endsWith("/blocks/latest")) {

                return jsonResponse({
                    height: 101,
                });
            }

            return jsonResponse({
                hash: TX_ID,
                block_height: 100,
                valid_contract: true,
            });
        },

        async () => {

            const result =
                await client.getTransactionStatus(TX_ID);

            assert.equal(result.status, "PENDING");
            assert.equal(result.confirmations, 2);
        }
    );
});


test("Q09: Identify failed script transaction", async () => {

    const client = createClient();

    await withMockFetch(

        async () => jsonResponse({
            hash: TX_ID,
            valid_contract: false,
        }),

        async () => {

            const result =
                await client.getTransactionStatus(TX_ID);

            assert.equal(result.status, "FAILED");
        }
    );
});


test("Q10: Identify missing transaction", async () => {

    const client = createClient();

    await withMockFetch(

        async () => jsonResponse({}, 404),

        async () => {

            const result =
                await client.getTransactionStatus(TX_ID);

            assert.equal(result.status, "NOT_FOUND");
        }
    );
});


test("Q11: Handle provider server error", async () => {

    const client = createClient();

    await withMockFetch(

        async () => jsonResponse({}, 500),

        async () => {

            const result =
                await client.getTransactionStatus(TX_ID);

            assert.equal(
                result.status,
                "UNABLE_TO_VERIFY"
            );
        }
    );
});


test("Q12: Handle network failure", async () => {

    const client = createClient();

    await withMockFetch(

        async () => {

            throw new Error("Network unavailable");
        },

        async () => {

            const result =
                await client.getTransactionStatus(TX_ID);

            assert.equal(
                result.status,
                "UNABLE_TO_VERIFY"
            );
        }
    );
});


// Audit status tests.

test("Q13: Report missing evidence as incomplete", async () => {

    const client = createClient();

    await withMockFetch(

        async () => jsonResponse({}, 404),

        async () => {

            const result =
                await client.auditEvidence(ASSET_UNIT);

            assert.equal(
                result.status,
                "INCOMPLETE"
            );
        }
    );
});


test("Q14: Do not classify provider errors as tampering", async () => {

    const client = createClient();

    await withMockFetch(

        async () => jsonResponse({}, 503),

        async () => {

            const result =
                await client.auditEvidence(ASSET_UNIT);

            assert.equal(
                result.status,
                "UNABLE_TO_VERIFY"
            );
        }
    );
});


test("Q15: Detect incorrect NFT policy during audit", async () => {

    const client = createClient();

    const result = await client.auditEvidence(
        "ff".repeat(28) + ASSET_NAME
    );

    assert.equal(
        result.status,
        "INCONSISTENT"
    );
});


test("Q16: Detect NFT outside expected script address", async () => {

    const client = createClient();

    await withMockFetch(

        async () => jsonResponse([
            {
                address: "unexpected-address",
                quantity: "1",
            },
        ]),

        async () => {

            const result =
                await client.auditEvidence(ASSET_UNIT);

            assert.equal(
                result.status,
                "INCONSISTENT"
            );
        }
    );
});


test("Q17: Detect invalid NFT quantity", async () => {

    const client = createClient();

    await withMockFetch(

        async () => jsonResponse([
            {
                address: deployment.evidence.address,
                quantity: "2",
            },
        ]),

        async () => {

            const result =
                await client.auditEvidence(ASSET_UNIT);

            assert.equal(
                result.status,
                "INCONSISTENT"
            );
        }
    );
});


test("Q18: Verify commitment through audit client", async () => {

    const client = createClient();

    client.getEvidence = async () => ({
        datum: {
            evidenceCommitment: COMMITMENT,
        },
    });

    const result =
        await client.verifyEvidenceIntegrity({
            assetUnit: ASSET_UNIT,
            evidenceCommitment: COMMITMENT,
        });

    assert.equal(result.verified, true);
});


test("Q19: Detect altered report commitment", async () => {

    const client = createClient();

    client.getEvidence = async () => ({
        datum: {
            reportCommitment: COMMITMENT,
        },
    });

    const result =
        await client.verifyReportCommitment({
            assetUnit: ASSET_UNIT,
            reportCommitment: "ff".repeat(32),
        });

    assert.equal(result.verified, false);
});


test("Q20: Verify historical event commitment", async () => {

    const client = createClient();

    client.getEvidenceHistory = async () => [
        {
            transactionId: TX_ID,

            state: {
                datum: {
                    eventCommitment: COMMITMENT,
                },
            },
        },
    ];

    const result =
        await client.verifyEventCommitment({
            assetUnit: ASSET_UNIT,
            transactionId: TX_ID,
            eventCommitment: COMMITMENT,
        });

    assert.equal(result.verified, true);
});