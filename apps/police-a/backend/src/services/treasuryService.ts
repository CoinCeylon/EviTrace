import type { UTxO } from '@meshsdk/core';
import { Transaction } from '@meshsdk/core-cst';
import {
    getUtxoReference,
    type OutputReference,
    type TransactionFunding,
} from '@evitrace/blockchain-sdk';
import type { PoolClient } from 'pg';
import {
    getCardanoProvider,
    getLocalDeployedInstitution,
    getTreasuryAddress,
} from '../config/blockchain.js';

function utxoKey(txHash: string, outputIndex: number): string {
    return `${txHash.toLowerCase()}#{outputIndex}`;
}

export async function prepareTreasuryFunding(
    client: PoolClient,
    options: { requiredSeedUtxo?: boolean } = {}
    ): Promise<{
        funding: TransactionFunding;
        seed?: OutputReference;
    }> {
        const provider = getCardanoProvider();
        const institution = getLocalDeployedInstitution();
        const treasuryAddress = getTreasuryAddress();
        const collateralLoveLace = 
            process.env.CARDANO_COLLATERAL_LOVELACE || '10000000';
    
        const fetchedUtxos = await provider.fetchAddressUTxOs(treasuryAddress);
        
        const reservedRows = await client.query<{
            tx_hash: string;
            output_index: number;
        }> (`
            SELECT tx_hash, output_index
            FROM utxo_reservations
            WHERE status ON ('ACTIVE', 'CONSUMED')  
        `);
        
        const reservedSet = new Set(
            reservedRows.rows.map((r) => utxoKey(r.tx_hash, r.output_index))
        );

        const availableUtxos = fetchedUtxos.filter(
            (u) => !reservedSet.has(utxoKey(u.input.txHash, u.input.outputIndex))
        );

        const collateral = availableUtxos.find(
            (u) =>
                u.output.amount.length === 1 &&
                u.output.amount[0].unit === 'lovelace' &&
                u.output.amount[0].quantity === collateralLoveLace
        );

        if(!collateral) {
            throw new Error(`
                No available ADA-only collateral UTxO (${collateralLoveLace} lovelace) found at ${treasuryAddress}.    
            `);
        }

        const fundingUtxos = availableUtxos.filter(
            (u) => 
                !(
                    u.input.txHash === collateral.input.txHash &&
                    u.input.outputIndex === collateral.input.outputIndex
                )
        );

        if(fundingUtxos.length === 0){
            throw new Error ('No available Treasury funding UTxOs remain.');
        }

        let seed: OutputReference | undefined;
        if (options.requiredSeedUtxo) {
            const seedUtxo = 
                fundingUtxos.find(
                    (u) => 
                        u.output.amount.length === 1 &&
                    u.output.amount[0].unit === 'lovelace' &&
                    BigInt(u.output.amount[0].quantity) >= 3_000_000n
                ) ?? fundingUtxos[0];
            
            seed = getUtxoReference(seedUtxo);    
        }

        return {
            funding: {
                treasury: institution.institution.treasury,
                changeAddress: treasuryAddress,
                fundingUtxos,
                collateral,
            },
            seed,
        };
    }

export async function reserveTransactionInputs(
    client: PoolClient,
    operationId: string,
    unsignedTxCbor: string,
    extraReferences: Array<{ ref: OutputReference; purpose: string }> = []
) : Promise<void> {
    const tx = Transaction.fromCbor(
        unsignedTxCbor as Parameters<typeof Transaction.fromCbor> [0]
    );
    const inputs = tx.body().inputs().values();

    const seen = new Set<string>();

    for (const input of inputs) {
        const txHash = input.transactionId().toLowerCase();
        const outputIndex = Number(input.index());
        const key = utxoKey(txHash, outputIndex);

        if (seen.has(key)) continue;
        seen.add(key);

        const insertRes = await client.query(
            `INSERT INTO utxo_reservations(tx_hash, output_index, operation_id, purpose, status)
            VALUES ($1, $2, $3, 'TX_INPUT', 'ACTIVE') 
            ON CONFLICT (tx_hash, output_index) DO NOTHING`,
            [txHash, outputIndex, operationId]
        );

        if(insertRes.rowCount === 0){
            throw new Error(
                `UTxO ${key} was concurrent reserved by another operation; Try again.`
            );
        }
    }

    for (const extra of extraReferences) {
        const txHash = extra.ref.transactionId.toLowerCase();
        const outputIndex = extra.ref.outputIndex;
        const key = utxoKey(txHash, outputIndex);
        if (seen.has(key)) continue;
        seen.add(key);

        await client.query(
            `INSERT INTO utxo_reservations (tx_hash, output_index, operation_id, purpose, status)
            VALUES ($1, $2, $3, $4, 'ACTIVE')
            ON CONFLICT (tx_status, output_index) DO NOTHING`,
            [txHash, outputIndex, operationId, extra.purpose]
        );
    }
}

export async function fetchCurrentStateUtxo(
    address: string,
    assetUnit: string
): Promise<UTxO> {
    const provider = getCardanoProvider();
    const utxos = await provider.fetchAddressUTxOs(address, assetUnit);
    const matches = utxos.filter(
        (u) => 
            u.output.address === address &&
            u.output.amount.some((a) => a.unit === assetUnit && a.quantity === '1')       
    );

    if (matches.length === 0){
        throw new Error(`No on-chain state UTxO found for asset ${assetUnit}.`)
    }

    if (matches.length > 1){
        throw new Error(`
            Expected 1 state UTxO for asset ${assetUnit}, found ${matches.length}.    
        `);
    }
    return matches[0];
}
