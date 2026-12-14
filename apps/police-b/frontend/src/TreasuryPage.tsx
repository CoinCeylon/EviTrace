import { useState } from 'react';
import type { BrowserWallet } from '@evitrace/wallet-sdk';
import {
  attachOperationWitness,
  STATION_CONFIG,
  submitOperation,
} from './api';
import { describeKeyHash } from './roles';
import type {
  BlockchainStatusResponse,
  EvidenceItem,
  StationUser,
  TransactionOperation,
  WalletConnectResponse,
} from './types';

interface TreasuryPageProps {
  user: StationUser;
  evidenceList: EvidenceItem[];
  operations: TransactionOperation[];
  chainStatus: BlockchainStatusResponse | null;
  cardanoWallet: BrowserWallet | null;
  walletInfo: WalletConnectResponse | null;
  walletMatchesRole: boolean;
  onRefresh: () => Promise<void>;
  onBanner: (banner: { type: 'success' | 'error' | 'info'; text: string }) => void;
}

type TreasuryTab = 'fees' | 'ledger';

export function TreasuryPage({
  user,
  evidenceList,
  operations,
  chainStatus,
  cardanoWallet,
  walletInfo,
  walletMatchesRole,
  onRefresh,
  onBanner,
}: TreasuryPageProps) {
  const [tab, setTab] = useState<TreasuryTab>('fees');

  const myKey = user.bound_key_hash?.toLowerCase() || '';
  const awaitingTreasury = operations.filter(
    (op) =>
      op.status === 'AWAITING_SIGNATURES' &&
      (!myKey ||
        (op.required_signers.some((s) => s.toLowerCase() === myKey) &&
          !op.collected_signatures?.[myKey]))
  );
  const readyCount = operations.filter(
    (op) => op.status === 'READY_FOR_SUBMISSION'
  ).length;
  const confirmedCount = operations.filter((op) =>
    ['SUBMITTED', 'CONFIRMED', 'VERIFIED'].includes(op.status)
  ).length;

  async function handleTreasurySign(op: TransactionOperation) {
    if (!cardanoWallet || !walletInfo) {
      onBanner({ type: 'error', text: 'Connect your Treasury 1AM Beta wallet first.' });
      return;
    }
    if (!walletMatchesRole) {
      onBanner({
        type: 'error',
        text: 'Connected 1AM wallet does not match your bound Treasury key hash.',
      });
      return;
    }
    try {
      const witness = await cardanoWallet.signTx(op.unsigned_tx_cbor, true);
      await attachOperationWitness(op.operation_id, witness);
      await onRefresh();
      onBanner({
        type: 'success',
        text: `Treasury fee-funding witness attached to ${op.operation_id}.`,
      });
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Treasury signing failed',
      });
    }
  }

  return (
    <div>
      <nav className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'fees' ? 'active' : ''}`}
          onClick={() => setTab('fees')}
        >
          Treasury Fee & Multi-Sig Queue ({awaitingTreasury.length} Pending)
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'ledger' ? 'active' : ''}`}
          onClick={() => setTab('ledger')}
        >
          On-Chain Asset Ledger ({evidenceList.length})
        </button>
      </nav>

      {tab === 'fees' ? (
        <>
          <section className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h2>{STATION_CONFIG.institutionName} — Treasury Fee Custodian</h2>
                <p className="card-sub" style={{ margin: 0 }}>
                  Every institutional Cardano transaction spends a Treasury UTxO and requires Treasury co-signature.
                </p>
              </div>
              <button type="button" className="btn btn-outline" onClick={() => void onRefresh()}>
                Refresh Queue
              </button>
            </div>

            <div className="form-grid" style={{ marginTop: '1rem' }}>
              <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '8px', border: '1px solid #dbe2ec' }}>
                <div style={{ fontSize: '0.78rem', color: '#526071' }}>Awaiting Treasury Signature</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{awaitingTreasury.length}</div>
              </div>
              <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '8px', border: '1px solid #dbe2ec' }}>
                <div style={{ fontSize: '0.78rem', color: '#526071' }}>Ready to Broadcast</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{readyCount}</div>
              </div>
              <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '8px', border: '1px solid #dbe2ec' }}>
                <div style={{ fontSize: '0.78rem', color: '#526071' }}>Submitted / Confirmed</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{confirmedCount}</div>
              </div>
            </div>

            {chainStatus?.treasuryAddress ? (
              <p className="mono" style={{ marginTop: '0.85rem', wordBreak: 'break-all' }}>
                Treasury Address: {chainStatus.treasuryAddress}
              </p>
            ) : null}
          </section>

          <section className="card">
            <h2>Fee Authorization & Co-Signing Queue</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Operation ID</th>
                    <th>Type</th>
                    <th>Expected Tx ID</th>
                    <th>Signers</th>
                    <th>Status</th>
                    <th>Treasury Action</th>
                  </tr>
                </thead>
                <tbody>
                  {operations.map((op) => {
                    const collected = Object.keys(op.collected_signatures || {});
                    const alreadySigned = myKey ? collected.includes(myKey) : false;
                    return (
                      <tr key={op.operation_id}>
                        <td className="mono">{op.operation_id}</td>
                        <td>{op.operation_type}</td>
                        <td className="mono">
                          {op.expected_tx_id.slice(0, 14)}...
                        </td>
                        <td>
                          {op.required_signers.map((s) => (
                            <div key={s} className="mono">
                              {collected.includes(s.toLowerCase()) ? '[SIGNED] ' : '[PENDING] '}
                              {describeKeyHash(s)}
                            </div>
                          ))}
                        </td>
                        <td>
                          <span className="badge badge-blue">{op.status}</span>
                        </td>
                        <td style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={alreadySigned || op.status !== 'AWAITING_SIGNATURES'}
                            onClick={() => void handleTreasurySign(op)}
                          >
                            {alreadySigned ? 'Treasury Signed' : 'Sign Treasury Fee Witness'}
                          </button>
                          {op.status === 'READY_FOR_SUBMISSION' ? (
                            <button
                              type="button"
                              className="btn btn-emerald"
                              onClick={() =>
                                void submitOperation(op.operation_id).then(() => onRefresh())
                              }
                            >
                              Broadcast Tx
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                  {operations.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ color: '#64748b' }}>
                        No transactions awaiting Treasury fee authorization.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}

      {tab === 'ledger' ? (
        <section className="card">
          <h2>Station Evidence & On-Chain Anchor Status</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Evidence ID</th>
                  <th>Case</th>
                  <th>Status</th>
                  <th>On-Chain Status</th>
                  <th>State Tx ID</th>
                </tr>
              </thead>
              <tbody>
                {evidenceList.map((item) => (
                  <tr key={item.evidence_id}>
                    <td className="mono">{item.evidence_id}</td>
                    <td>{item.case_id}</td>
                    <td>{item.current_status}</td>
                    <td>
                      <span className="badge badge-slate">{item.verification_status}</span>
                    </td>
                    <td className="mono">{item.current_state_tx_id || 'Off-chain only'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
