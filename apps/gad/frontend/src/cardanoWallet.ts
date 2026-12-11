export type WalletProof = {
    key: string
    signature: string
}

export type CardanoWallet = {
    getNetworkId(): Promise<number>
    getChangeAddress(): Promise<string>

    signData(
        address: string,
        payload: string
    ): Promise<WalletProof>

    signTx(
        transaction: string,
        partialSign: boolean
    ): Promise<string>
}

export type CardanoProvider = {
    enable(): Promise<CardanoWallet>
}

export type WalletChallenge = {
    challengeId: string
    address: string
    paymentKeyHash: string
    payloadHex: string
    expiresAt: number
}

export type VerifiedWallet = {
    verified: true
    userId: string
    role: string
    address: string
    paymentKeyHash: string
    verifiedAt: number
    expiresAt: number
}

type Api = <T>(
    path: string,
    body: unknown
) => Promise<T>

const alphabet =
    'qpzry9x8gf2tvdw0s3jn54khce6mua7l'

const generators = [
    0x3b6a57b2,
    0x26508e6d,
    0x1ea119fa,
    0x3d4233dd,
    0x2a1462b3
]

function polymod(values: number[]): number {
    let checksum = 1

    for (const value of values) {
        const top = checksum >>> 25

        checksum =
            ((checksum & 0x1ffffff) << 5) ^ value

        for (let i = 0; i < 5; i++) {
            if ((top >>> i) & 1) {
                checksum ^= generators[i]
            }
        }
    }

    return checksum >>> 0
}

export function readPaymentKey(
    addressHex: string
): string {
    if (!/^(?:[a-f0-9]{2})+$/i.test(addressHex)) {
        throw new Error('Invalid Cardano address bytes')
    }

    const hex = addressHex.toLowerCase()
    const header = parseInt(hex.slice(0, 2), 16)

    const network = header & 15
    const addressType = header >>> 4

    if (
        network !== 0 ||
        ![0, 2, 6].includes(addressType) ||
        hex.length !== (addressType === 6 ? 58 : 114)
    ) {
        throw new Error(
            'Unsupported testnet payment address'
        )
    }

    return hex.slice(2, 58)
}

export function decodeRegisteredAddress(
    address: string
): string {
    if (
        !address.startsWith('addr_test1') ||
        address !== address.toLowerCase() ||
        address.length > 120
    ) {
        throw new Error('Invalid registered address')
    }

    const hrp = 'addr_test'
    const data = address.slice(hrp.length + 1)

    const values = [...data].map(
        character => alphabet.indexOf(character)
    )

    if (
        values.length < 7 ||
        values.some(value => value < 0)
    ) {
        throw new Error('Invalid Bech32 address')
    }

    const expanded = [
        ...[...hrp].map(c => c.charCodeAt(0) >>> 5),
        0,
        ...[...hrp].map(c => c.charCodeAt(0) & 31)
    ]

    if (polymod([...expanded, ...values]) !== 1) {
        throw new Error('Invalid address checksum')
    }

    const bytes: number[] = []

    let accumulator = 0
    let bits = 0

    for (const value of values.slice(0, -6)) {
        accumulator =
            ((accumulator << 5) | value) & 4095

        bits += 5

        while (bits >= 8) {
            bits -= 8

            bytes.push(
                (accumulator >>> bits) & 255
            )
        }
    }

    if (
        bits >= 5 ||
        ((accumulator << (8 - bits)) & 255) !== 0
    ) {
        throw new Error('Invalid address padding')
    }

    const hex = bytes.map(
        byte => byte.toString(16).padStart(2, '0')
    ).join('')

    readPaymentKey(hex)

    return hex
}

export function discover1AM(): CardanoProvider {
    const browser = window as Window & {
        cardano?: Record<string, CardanoProvider>
    }

    const provider = browser.cardano?.['1am']

    if (typeof provider?.enable !== 'function') {
        throw new Error(
            '1AM Wallet is unavailable. Open the extension.'
        )
    }

    return provider
}

export async function connectTestnetWallet(
    provider: CardanoProvider = discover1AM()
): Promise<CardanoWallet> {
    const wallet = await provider.enable()

    if (await wallet.getNetworkId() !== 0) {
        throw new Error(
            'Switch 1AM to the required testnet'
        )
    }

    return wallet
}

export async function verifyRegisteredWallet(
    api: Api,
    provider?: CardanoProvider
): Promise<VerifiedWallet> {
    const wallet = await connectTestnetWallet(provider)

    const challenge = await api<WalletChallenge>(
        '/cardano/wallet/challenge',
        {}
    )

    const addressHex = decodeRegisteredAddress(
        challenge.address
    )

    const registeredKey = readPaymentKey(addressHex)

    if (registeredKey !== challenge.paymentKeyHash) {
        throw new Error(
            'Server challenge identity mismatch'
        )
    }

    const activeKey = readPaymentKey(
        await wallet.getChangeAddress()
    )

    if (activeKey !== registeredKey) {
        throw new Error(
            'Wrong wallet. Switch to your registered GAD wallet.'
        )
    }

    if (
        !/^[a-f0-9]{64}$/.test(challenge.challengeId) ||
        !/^(?:[a-f0-9]{2})+$/i.test(challenge.payloadHex) ||
        !Number.isFinite(challenge.expiresAt) ||
        challenge.expiresAt <= Date.now()
    ) {
        throw new Error(
            'Invalid or expired wallet challenge'
        )
    }

    const proof = await wallet.signData(
        addressHex,
        challenge.payloadHex
    )

    const grant = await api<VerifiedWallet>(
        '/cardano/wallet/verify',
        {
            challengeId: challenge.challengeId,
            proof: {
                key: proof.key,
                signature: proof.signature
            }
        }
    )

    if (
        grant.verified !== true ||
        grant.address !== challenge.address ||
        grant.paymentKeyHash !== registeredKey ||
        !Number.isFinite(grant.expiresAt) ||
        grant.expiresAt <= Date.now()
    ) {
        throw new Error(
            'Wallet verification response is invalid'
        )
    }

    return grant
}
