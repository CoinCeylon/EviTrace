import {
    connectCardanoWallet,
    connectMidnightWallet
} from "@evitrace/wallet-sdk";

export async function connectCardano() {
    const wallet = await connectCardanoWallet();

    return {
        networkId: await wallet.getNetworkId(),
        address: await wallet.getChangeAddress(),
        balanceLovelace: String(await wallet.getLovelace()),
        utxoCount: (await wallet.getUtxos()).length
    };
}

export async function connectMidnight() {
    const wallet = await connectMidnightWallet();

    const connection = await wallet.getConnectionStatus();

    if (
        connection.status !== "connected" ||
        connection.networkId !== "preprod"
    ) {
        throw new Error(
            "Midnight wallet is not connected to Preprod."
        );
    }

    const { unshieldedAddress } =
        await wallet.getUnshieldedAddress();

    const balances =
        await wallet.getUnshieldedBalances();

    const dust =
        await wallet.getDustBalance();

    return {
        connection: {
            status: connection.status,
            networkId: connection.networkId
        },
        address: unshieldedAddress,
        balances: Object.fromEntries(
            Object.entries(balances).map(
                ([token, amount]) => [
                    token,
                    amount.toString()
                ]
            )
        ),
        dust: {
            cap: dust.cap.toString(),
            balance: dust.balance.toString()
        }
    };
}
