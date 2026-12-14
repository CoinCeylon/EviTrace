import React, { useState } from 'react';
import type { BrowserWallet } from '@evitrace/wallet-sdk';
import {
  attachOperationWitness,
  prepareUpdateSupervisor,
  STATION_CONFIG,
  submitOperation,
} from './api';
import { describeKeyHash } from './roles';
import type {
  BlockchainStatusResponse,
  CustodyEvent,
  EvidenceItem,
  StationUser,
  TransactionOperation,
  WalletConnectResponse,
} from './types';

interface SupervisorPageProps {
  user: StationUser;
  evidenceList: EvidenceItem[];
  selectedEvidenceId: string;
  onSelectEvidence: (id: string) => void;
  selectedEvents: CustodyEvent[];
  operations: TransactionOperation[];
  chainStatus: BlockchainStatusResponse | null;
  cardanoWallet: BrowserWallet | null;
  walletInfo: WalletConnectResponse | null;
  walletMatchesRole: boolean;
  onRefresh: () => Promise<void>;
  onBanner: (banner: { type: 'success' | 'error' | 'info'; text: string }) => void;
}

type SupervisorTab = 'approvals' | 'audit' | 'rotation';

export function SupervisorPage({
  user,
  evidenceList,
  selectedEvidenceId,
  onSelectEvidence,
  selectedEvents,
  operations,
  chainStatus,
  cardanoWallet,
  walletInfo,
  walletMatchesRole,
  onRefresh,
  onBanner,
}: SupervisorPageProps) {
  const [tab, setTab] = useState<SupervisorTab>('approvals');
  const [newSupervisorHash, setNewSupervisorHash] = useState('');

  const myKey = user.bound_key_hash?.toLowerCase() || '';
  const pendingMySig = operations.filter(
    (op) =>
      op.status === 'AWAITING_SIGNATURES' &&
      (!myKey ||
        (op.required_signers.some((s) => s.toLowerCase() === myKey) &&
          !op.collected_signatures?.[myKey]))
  );

  async function handleSupervisorCoSign(op: TransactionOperation) {
    if (!cardanoWallet || !walletInfo) {
      onBanner({ type: 'error', text: 'Connect your Supervisor 1AM Beta wallet first.' });
      return;
    }
    if (!walletMatchesRole) {
      onBanner({
        type: 'error',
        text: 'Connected 1AM wallet does not match your bound Supervisor key hash.',
      });
      return;
    }
    try {
      const witness = await cardanoWallet.signTx(op.unsigned_tx_cbor, true);
      await attachOperationWitness(op.operation_id, witness);
      await onRefresh();
      onBanner({
        type: 'success',
        text: `Supervisor authorization witness attached to ${op.operation_id}.`,
      });
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Supervisor signing failed',
      });
    }
  }

  async function handleRotateSupervisor(e: React.FormEvent) {
    e.preventDefault();
    try {
      const prep = await prepareUpdateSupervisor(newSupervisorHash.trim());
      setNewSupervisorHash('');
      await onRefresh();
      setTab('approvals');
      onBanner({
        type: 'info',
        text: `Supervisor key rotation transaction ${prep.operationId} prepared.`,
      });
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to prepare supervisor rotation',
      });
    }
  }

  const selectedEvidence =
    evidenceList.find((e) => e.evidence_id === selectedEvidenceId) ?? null;

  return (
    <div>
      <nav className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'approvals' ? 'active' : ''}`}
          onClick={() => setTab('approvals')}
        >
          Supervisor Co-Sign Queue ({pendingMySig.length} Awaiting)
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'audit' ? 'active' : ''}`}
          onClick={() => setTab('audit')}
        >
          Station Custody Audit ({evidenceList.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'rotation' ? 'active' : ''}`}
          onClick={() => setTab('rotation')}
        >
          Supervisor Registry Key Rotation
        </button>
      </nav>

      {tab === 'approvals' ? (
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <div>
              <h2>Supervisor Custody Authorization ({STATION_CONFIG.institutionId})</h2>
              <p className="card-sub" style={{ margin: 0 }}>
                Cardano evidence mints and custody transitions require Supervisor partial signature.
              </p>
            </div>
            <button type="button" className="btn btn-outline" onClick={() => void onRefresh()}>
              Refresh Queue
            </button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Operation ID</th>
                  <th>Action</th>
                  <th>Evidence</th>
                  <th>Signatures Collected</th>
                  <th>Status</th>
                  <th>Supervisor Action</th>
                </tr>
              </thead>
              <tbody>
                {operations.map((op) => {
                  const collected = Object.keys(op.collected_signatures || {});
                  const alreadySignedByMe = myKey ? collected.includes(myKey) : false;
                  return (
                    <tr key={op.operation_id}>
                      <td className="mono">{op.operation_id}</td>
                      <td>{op.operation_type}</td>
                      <td className="mono">{op.evidence_id || '-'}</td>
                      <td>
                        {op.required_signers.map((s) => (
                          <div key={s} className="mono">
                            {collected.includes(s.toLowerCase()) ? '[SIGNED] ' : '[PENDING] '}
                            {describeKeyHash(s)}
                          </div>
                        ))}
                      </td>
                      <td>
                        <span className="badge badge-amber">{op.status}</span>
                      </td>
                      <td style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={alreadySignedByMe || op.status !== 'AWAITING_SIGNATURES'}
                          onClick={() => void handleSupervisorCoSign(op)}
                        >
                          {alreadySignedByMe ? 'Supervisor Signed' : 'Co-Sign as Supervisor'}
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
                      No multi-signature operations awaiting Supervisor approval.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {tab === 'audit' ? (
        <div className="grid-2">
          <section className="card">
            <h2>Station Custody Overview</h2>
            <p className="card-sub">
              Supervisory inspection of all registered and transferred evidence items.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Evidence ID</th>
                    <th>Case</th>
                    <th>Officer</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {evidenceList.map((item) => (
                    <tr
                      key={item.evidence_id}
                      style={{
                        cursor: 'pointer',
                        background:
                          item.evidence_id === selectedEvidenceId ? '#eff6ff' : undefined,
                      }}
                      onClick={() => onSelectEvidence(item.evidence_id)}
                    >
                      <td className="mono">{item.evidence_id}</td>
                      <td>{item.case_id}</td>
                      <td>{item.collecting_officer || 'N/A'}</td>
                      <td>
                        <span className="badge badge-blue">{item.current_status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <h2>Cryptographic Event Verification</h2>
            {selectedEvidence ? (
              <div className="timeline">
                {selectedEvents.map((ev) => (
                  <div key={ev.event_id} className="timeline-item">
                    <div className="timeline-head">
                      <span>{ev.event_type}</span>
                      <span className="badge badge-slate">{ev.tx_status}</span>
                    </div>
                    <div className="timeline-meta">
                      {ev.from_institution} -&gt; {ev.to_institution || ev.from_institution} ·{' '}
                      {ev.officer_name || 'N/A'}
                    </div>
                    <div className="timeline-meta mono" style={{ wordBreak: 'break-all' }}>
                      HMAC Sig: {ev.signature}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="card-sub">Select an item to verify its custody signatures.</p>
            )}
          </section>
        </div>
      ) : null}

      {tab === 'rotation' ? (
        <section className="card">
          <h2>Rotate On-Chain Supervisor Key</h2>
          {chainStatus?.configured ? (
            <form className="form-grid" onSubmit={(e) => void handleRotateSupervisor(e)}>
              <div className="field full">
                <label htmlFor="newSup">New Supervisor Payment Key Hash (56-char hex)</label>
                <input
                  id="newSup"
                  className="mono"
                  required
                  placeholder="56-character hex payment key hash"
                  value={newSupervisorHash}
                  onChange={(e) => setNewSupervisorHash(e.target.value)}
                />
              </div>
              <div className="field full">
                <button type="submit" className="btn btn-primary">
                  Prepare Supervisor Rotation Tx
                </button>
              </div>
            </form>
          ) : (
            <div className="alert alert-info" style={{ marginBottom: 0 }}>
              <span>
                {chainStatus?.message ||
                  'Waiting for shared cardano-deployment.json before rotating on-chain Supervisor keys.'}
              </span>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
