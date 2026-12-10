import test from 'node:test';
import assert from 'node:assert/strict';

import {
    WalletTimeoutError,
    withWalletTimeout
} from '../src/services/walletTimeout.ts';

test('returns successful wallet response', async () => {
    const expected = { networkId: 0 };

    const result = await withWalletTimeout(
        Promise.resolve(expected), 100
    );

    assert.deepEqual(result, expected);
});

test('preserves the original wallet rejection', async () => {
    const error = new Error('Permission rejected');

    await assert.rejects(
        withWalletTimeout(Promise.reject(error), 100),
        err => err === error
    );
});

test('times out when wallet never responds', async () => {
    await assert.rejects(
        withWalletTimeout(
            new Promise(() => {}), 20
        ),
        WalletTimeoutError
    );
});

test('late wallet response cannot replace timeout result', async () => {
    let resolveWallet;

    const operation = new Promise(resolve => {
        resolveWallet = resolve;
    });

    const result = withWalletTimeout(operation, 20);

    await assert.rejects(
        result,
        WalletTimeoutError
    );

    resolveWallet({ connected: true });

    await operation;

    await assert.rejects(
        result,
        WalletTimeoutError
    );
});
