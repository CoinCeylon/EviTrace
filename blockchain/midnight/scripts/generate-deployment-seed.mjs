import {
    generateRandomSeed,
} from "@midnight-ntwrk/wallet-sdk-hd";

import {
    writeFileSync,
} from "node:fs";

import {
    fileURLToPath,
} from "node:url";

const seedPath = fileURLToPath(
    new URL("../.deployment-wallet-seed", import.meta.url)
);

const seed = generateRandomSeed();

writeFileSync(
    seedPath,
    Buffer.from(seed).toString("hex"),
    {
        flag: "wx",
        mode: 0o600,
    }
);

console.log("Deployment wallet seed created successfully.");
console.log("Back up the seed securely before funding the wallet.");