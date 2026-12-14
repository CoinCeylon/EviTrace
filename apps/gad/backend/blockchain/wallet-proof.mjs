import { createRequire } from "node:module";

// Temporarily reuse the Mesh dependency installed
// by the shared Blockchain SDK.

const requireFromSdk = createRequire(
    import.meta.resolve("@evitrace/blockchain-sdk")
);

const {
    Address,
    Crypto,
    CoseSign1,
    checkSignature,
    getPublicKeyFromCoseKey
} = requireFromSdk("@meshsdk/core-cst");

function isHex(value, maxLength = 32768) {
    return (
        typeof value === "string" &&
        value.length <= maxLength &&
        /^(?:[a-fA-F0-9]{2})+$/.test(value)
    );
}

function addressBytes(value) {
    if (value instanceof Uint8Array) {
        return Buffer.from(value).toString("hex");
    }

    if (value instanceof Address) {
        return value.toBytes();
    }

    if (isHex(value)) {
        return value.toLowerCase();
    }

    if (
        typeof value === "string" &&
        value.startsWith("addr_test1")
    ) {
        return Address.fromBech32(value).toBytes();
    }

    throw new Error("Unsupported signed address");
}

export async function verifyWalletProof({
    payload,
    payloadHex,
    address,
    paymentKeyHash,
    proof
} = {}) {
    try {
        if (
            typeof payload !== "string" ||
            !isHex(payloadHex) ||
            Buffer.from(payload, "utf8")
                .toString("hex") !== payloadHex ||
            typeof paymentKeyHash !== "string" ||
            !/^[a-f0-9]{56}$/.test(paymentKeyHash) ||
            !isHex(proof?.key) ||
            !isHex(proof?.signature)
        ) {
            return false;
        }

        if (
            typeof address !== "string" ||
            !address.startsWith("addr_test1")
        ) {
            return false;
        }

        const parsedAddress =
            Address.fromBech32(address);

        const bytes = Buffer.from(
            parsedAddress.toBytes(),
            "hex"
        );

        const addressType = bytes[0] >> 4;
        const networkId = bytes[0] & 15;

        // Prototype supports key-controlled
        // base and enterprise payment addresses.

        if (
            networkId !== 0 ||
            ![0, 2, 6].includes(addressType)
        ) {
            return false;
        }

        const addressPaymentHash =
            bytes.subarray(1, 29).toString("hex");

        if (addressPaymentHash !== paymentKeyHash) {
            return false;
        }

        await Crypto.ready();

        const publicKey = Buffer.from(
            getPublicKeyFromCoseKey(proof.key)
        );

        if (publicKey.length !== 32) {
            return false;
        }

        const actualKeyHash =
            Crypto.Ed25519PublicKey
                .fromHex(publicKey.toString("hex"))
                .hash()
                .hex();

        // Critical: only the authorized PAYMENT key
        // is accepted, never a matching staking key.

        if (actualKeyHash !== paymentKeyHash) {
            return false;
        }

        const cose =
            CoseSign1.fromCbor(proof.signature);

        if (
            addressBytes(cose.getAddress()) !==
            bytes.toString("hex")
        ) {
            return false;
        }

        const signedPayload = cose.getPayload();

        // Require the original, unhashed challenge.
        // Detached or hashed payloads are not enabled.

        if (
            !(signedPayload instanceof Uint8Array) ||
            !Buffer.from(signedPayload).equals(
                Buffer.from(payloadHex, "hex")
            )
        ) {
            return false;
        }

        return await checkSignature(
            payloadHex,
            {
                key: proof.key,
                signature: proof.signature
            },
            address
        ) === true;

    } catch {
        // Malformed CBOR, invalid addresses or
        // cryptographic verification errors.

        return false;
    }
}
