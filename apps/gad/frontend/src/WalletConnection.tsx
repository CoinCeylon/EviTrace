import { WalletTimeoutError, withWalletTimeout } from './services/walletTimeout'
import { useRef, useState } from 'react'
import { api, type User } from './gadBackend'

type CardanoInfo = Awaited<
  ReturnType<typeof import('./services/walletService').connectCardano>
>

type MidnightInfo = Awaited<
  ReturnType<typeof import('./services/walletService').connectMidnight>
>

type Chain = 'cardano' | 'midnight'

function formatAda(value: string) {
  const n = BigInt(value)
  return `${n / 1000000n}.${(n % 1000000n)
    .toString().padStart(6, '0')} ADA`
}

export function WalletConnection({ user }: { user: User }) {
  const [cardano, setCardano] = useState<CardanoInfo | null>(null)
  const [midnight, setMidnight] = useState<MidnightInfo | null>(null)
  const [busy, setBusy] = useState<Chain | 'backend' | null>(null)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const [backendPassed, setBackendPassed] = useState(false)

  async function connect(chain: Chain) {
    if (lock.current) return

    lock.current = true
    setBusy(chain)
    setBackendPassed(false)
    setError('')

    if (chain === 'cardano') setCardano(null)
    else setMidnight(null)

    try {
      if (chain === 'cardano') {
        setCardano(await withWalletTimeout(
          import('./services/walletService')
            .then(service => service.connectCardano())
        ))
      } else {
        setMidnight(await withWalletTimeout(
          import('./services/walletService')
            .then(service => service.connectMidnight())
        ))
      }
    } catch (err) {
      setError(
        err instanceof WalletTimeoutError
          ? 'Wallet connection timed out. Close any pending wallet request before trying again.'
          : chain === 'cardano'
          ? 'Cardano connection failed. Check that 1AM Beta is installed, unlocked, permitted and configured for Preprod.'
          : 'Midnight connection failed. Check that 1AM Beta is installed, unlocked, permitted and configured for Midnight Preprod.'
      )
    } finally {
      lock.current = false
      setBusy(null)
    }
  }

  async function testBackend() {
    if (lock.current || !cardano || !midnight) return

    lock.current = true
    setBusy('backend')
    setBackendPassed(false)
    setError('')

    try {
      const result = await api<{
        message: string
        ownershipVerified: boolean
      }>('/wallet/connect', {
        cardanoAddress: cardano.address,
        cardanoNetworkId: cardano.networkId,
        midnightAddress: midnight.address,
        midnightConnection: {
          status: midnight.connection.status,
          networkId: midnight.connection.networkId
        }
      })

      if (
        result.message !== 'Wallet information received' ||
        result.ownershipVerified !== false
      ) {
        throw new Error('Unexpected backend response')
      }

      setBackendPassed(true)
    } catch {
      setError(
        'Backend connection test failed. Check your GAD session, wallet networks and server connection.'
      )
    } finally {
      lock.current = false
      setBusy(null)
    }
  }

  function clear() {
    setBackendPassed(false)
    setCardano(null)
    setMidnight(null)
    setError('')
  }

  return (
    <section>
      <div className="rw-header">
        <div>
          <h1>Wallet connection</h1>
          <p>Read-only connection to the shared EviTrace Wallet SDK.</p>
          <p className="mono">{user.user}</p>
        </div>

        <button disabled={busy !== null} onClick={clear}>
          Clear wallet information
        </button>
      </div>

      <div className="practice-note">
        <strong>Testnet connection only</strong>
        <p>
          Connected wallet addresses are not verified identities.
          Connecting a wallet does not authorize evidence actions.
          All GAD transaction signatures and confirmations remain simulated.
        </p>
      </div>

      {error && <p className="err" role="alert">{error}</p>}

      <div style={{
        display: 'grid',
        gridTemplateColumns:
          'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
        gap: '20px',
        marginTop: '20px'
      }}>

        <article className="card gad-role-detail">
          <h2>Cardano wallet</h2>
          <p role="status">
            {cardano ? 'Connected to testnet' :
              busy === 'cardano' ? 'Connecting...' : 'Disconnected'}
          </p>

          {cardano ? (
            <>
              <dl className="gad-facts">
                <dt>Network ID</dt>
                <dd>{cardano.networkId}</dd>
                <dt>Network</dt>
                <dd>Testnet - Preprod not independently verified</dd>
                <dt>Balance</dt>
                <dd>{formatAda(cardano.balanceLovelace)}</dd>
                <dt>Available UTxOs</dt>
                <dd>{cardano.utxoCount}</dd>
                <dt>Ownership</dt>
                <dd>Not verified</dd>
              </dl>
              <h3>Public wallet address</h3>
              <p className="mono"
                style={{ overflowWrap: 'anywhere' }}>
                {cardano.address}
              </p>
            </>
          ) : (
            <p className="muted">
              Retrieve the public address, ADA balance and UTxO count.
            </p>
          )}

          <button className="primary"
            disabled={busy !== null}
            onClick={() => void connect('cardano')}>
            {busy === 'cardano' ? 'Connecting...' :
              cardano ? 'Refresh Cardano wallet' :
              'Connect Cardano wallet'}
          </button>
        </article>

        <article className="card gad-role-detail">
          <h2>Midnight wallet</h2>
          <p role="status">
            {midnight ? 'Connected' :
              busy === 'midnight' ? 'Connecting...' : 'Disconnected'}
          </p>

          {midnight ? (
            <>
              <dl className="gad-facts">
                <dt>Network</dt>
                <dd>{midnight.connection.networkId}</dd>
                <dt>Connection</dt>
                <dd>{midnight.connection.status}</dd>
                <dt>DUST balance (raw)</dt>
                <dd>{midnight.dust.balance}</dd>
                <dt>DUST capacity (raw)</dt>
                <dd>{midnight.dust.cap}</dd>
                <dt>Ownership</dt>
                <dd>Not verified</dd>
              </dl>

              <h3>Public wallet address</h3>
              <p className="mono"
                style={{ overflowWrap: 'anywhere' }}>
                {midnight.address}
              </p>

              <h3>Unshielded token balances (raw)</h3>

              {Object.keys(midnight.balances).length === 0
                ? <p>No token balances returned.</p>
                : Object.entries(midnight.balances).map(
                  ([token, amount]) => (
                    <p key={token}
                      style={{ overflowWrap: 'anywhere' }}>
                      <strong>{token}</strong>: {amount}
                    </p>
                  )
                )
              }
            </>
          ) : (
            <p className="muted">
              Retrieve the public address, token balances and DUST.
            </p>
          )}

          <button className="primary"
            disabled={busy !== null}
            onClick={() => void connect('midnight')}>
            {busy === 'midnight' ? 'Connecting...' :
              midnight ? 'Refresh Midnight wallet' :
              'Connect Midnight wallet'}
          </button>
        </article>
      </div>

      <article className="card gad-role-detail"
        style={{ marginTop: '20px' }}>

        <h2>Backend connection test</h2>

        <p>
          Send public wallet information to the authenticated
          GAD backend. No private keys, recovery phrases or
          wallet credentials are transmitted.
        </p>

        <button className="primary"
          disabled={!cardano || !midnight || busy !== null}
          onClick={() => void testBackend()}>
          {busy === 'backend'
            ? 'Testing backend connection...'
            : 'Test backend connection'}
        </button>

        {(!cardano || !midnight) && (
          <p className="muted">
            Connect both wallets to enable this test.
          </p>
        )}

        {backendPassed && (
          <div className="practice-note"
            role="status"
            style={{ marginTop: '16px' }}>

            <h3>Wallet information received</h3>

            <p>
              Authenticated backend communication successful.
            </p>

            <dl className="gad-facts">
              <dt>Session authentication</dt>
              <dd>Passed</dd>

              <dt>Wallet data validation</dt>
              <dd>Passed</dd>

              <dt>Ownership verified</dt>
              <dd>No</dd>

              <dt>Permanent wallet binding</dt>
              <dd>Not performed</dd>
            </dl>

            <p>
              This response confirms receipt and basic validation
              only. It is not proof of wallet ownership.
            </p>
          </div>
        )}
      </article>

      <p className="muted" style={{ marginTop: '20px' }}>
        Wallet information is held temporarily in this page.
        Clearing or leaving this page removes the displayed information,
        but does not revoke browser extension permissions.
        No wallet identity is permanently bound to your GAD account.
      </p>
    </section>
  )
}
