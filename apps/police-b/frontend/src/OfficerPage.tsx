import React, { useMemo, useState } from 'react';
import type { BrowserWallet } from '@evitrace/wallet-sdk';
import {
  attachOperationWitness,
  initiateTransfer,
  prepareBlockchainAccept,
  prepareBlockchainTransfer,
  prepareMintEvidence,
  receiveTransfer,
  registerEvidence,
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

interface OfficerPageProps {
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

type OfficerTab = 'inventory' | 'register' | 'transfers' | 'signing';

export function OfficerPage({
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
}: OfficerPageProps) {
  const [tab, setTab] = useState<OfficerTab>('inventory');
  const [searchTerm, setSearchTerm] = useState('');

  // Intake Form
  const [caseId, setCaseId] = useState('');
  const [evidenceType, setEvidenceType] = useState('DIGITAL_MEDIA');
  const [description, setDescription] = useState('');
  const [collectingOfficer, setCollectingOfficer] = useState(user.full_name);
  const [location, setLocation] = useState('');
  const [condition, setCondition] = useState('Sealed intact');
  const [sealRef, setSealRef] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  // Transfer Forms
  const [outboundEvidenceId, setOutboundEvidenceId] = useState('');
  const [toInstitution, setToInstitution] = useState(
    STATION_CONFIG.peerInstitutions[0] || 'POLICE_B'
  );
  const [outboundOfficer, setOutboundOfficer] = useState(user.full_name);
  const [outboundCondition, setOutboundCondition] = useState('');

  const [inboundEvidenceId, setInboundEvidenceId] = useState('');
  const [fromInstitution, setFromInstitution] = useState(
    STATION_CONFIG.peerInstitutions[0] || 'POLICE_B'
  );
  const [inboundOfficer, setInboundOfficer] = useState(user.full_name);
  const [inboundCondition, setInboundCondition] = useState('');

  const filteredEvidence = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return evidenceList;
    return evidenceList.filter(
      (item) =>
        item.evidence_id.toLowerCase().includes(q) ||
        item.case_id.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.current_status.toLowerCase().includes(q)
    );
  }, [evidenceList, searchTerm]);

  const selectedEvidence =
    evidenceList.find((e) => e.evidence_id === selectedEvidenceId) ?? null;

  const inTransitItems = evidenceList.filter(
    (e) => e.current_status === 'IN_TRANSIT'
  );
  const transferableItems = evidenceList.filter((e) =>
    ['REGISTERED', 'IN_CUSTODY', 'REPORT_RECEIVED'].includes(e.current_status)
  );

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('case_id', caseId.trim());
      fd.append('evidence_type', evidenceType);
      fd.append('description', description.trim());
      if (collectingOfficer.trim()) {
        fd.append('collecting_officer', collectingOfficer.trim());
      }
      if (location.trim()) fd.append('location', location.trim());
      if (condition.trim()) fd.append('condition', condition.trim());
      if (sealRef.trim()) fd.append('seal_ref', sealRef.trim());
      if (evidenceFile) fd.append('file', evidenceFile);

      const res = await registerEvidence(fd);
      onBanner({
        type: 'success',
        text: `Evidence ${res.evidence.evidence_id} registered & signed by ${user.full_name}.`,
      });
      setCaseId('');
      setDescription('');
      setSealRef('');
      setEvidenceFile(null);
      onSelectEvidence(res.evidence.evidence_id);
      await onRefresh();
      setTab('inventory');
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to register evidence',
      });
    }
  }

  async function handleDispatch(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await initiateTransfer(outboundEvidenceId.trim(), {
        to_institution: toInstitution,
        officer_name: outboundOfficer.trim(),
        recorded_condition: outboundCondition.trim() || undefined,
      });
      onBanner({
        type: 'success',
        text: `Transfer initiated for ${res.evidence.evidence_id} -> ${toInstitution}.`,
      });
      onSelectEvidence(res.evidence.evidence_id);
      await onRefresh();
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Transfer initiation failed',
      });
    }
  }

  async function handleReceive(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await receiveTransfer(inboundEvidenceId.trim(), {
        from_institution: fromInstitution,
        officer_name: inboundOfficer.trim(),
        recorded_condition: inboundCondition.trim() || undefined,
      });
      onBanner({
        type: 'success',
        text: `Accepted ${res.evidence.evidence_id} into ${STATION_CONFIG.institutionId} custody.`,
      });
      onSelectEvidence(res.evidence.evidence_id);
      await onRefresh();
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Transfer receipt failed',
      });
    }
  }

  async function handleSignOperation(op: TransactionOperation) {
    if (!cardanoWallet || !walletInfo) {
      onBanner({ type: 'error', text: 'Connect your Officer 1AM Beta wallet first.' });
      return;
    }
    if (!walletMatchesRole) {
      onBanner({
        type: 'error',
        text: 'Connected 1AM wallet does not match your bound Officer key hash.',
      });
      return;
    }
    try {
      const witness = await cardanoWallet.signTx(op.unsigned_tx_cbor, true);
      await attachOperationWitness(op.operation_id, witness);
      await onRefresh();
      onBanner({
        type: 'success',
        text: `Officer witness attached to ${op.operation_id}.`,
      });
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Signing failed',
      });
    }
  }

  return (
    <div>
      <nav className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'inventory' ? 'active' : ''}`}
          onClick={() => setTab('inventory')}
        >
          Station Custody Register ({evidenceList.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'register' ? 'active' : ''}`}
          onClick={() => setTab('register')}
        >
          + Intake New Evidence
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'transfers' ? 'active' : ''}`}
          onClick={() => setTab('transfers')}
        >
          Custody Transfers ({inTransitItems.length} Incoming)
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'signing' ? 'active' : ''}`}
          onClick={() => setTab('signing')}
        >
          Officer Multi-Sig Queue ({operations.length})
        </button>
      </nav>

      {tab === 'inventory' ? (
        <div className="grid-2">
          <section className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <div>
                <h2>Evidence Register</h2>
                <p className="card-sub" style={{ margin: 0 }}>
                  Officer intake and custody records stored in Neon PostgreSQL.
                </p>
              </div>
              <button type="button" className="btn btn-outline" onClick={() => void onRefresh()}>
                Refresh
              </button>
            </div>
            <div className="field" style={{ marginBottom: '0.85rem' }}>
              <input
                type="search"
                placeholder="Search Evidence ID, Case ID, description..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Evidence ID</th>
                    <th>Case</th>
                    <th>Status</th>
                    <th>Verification</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEvidence.map((item) => (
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
                      <td>
                        <span className="badge badge-blue">{item.current_status}</span>
                      </td>
                      <td>
                        <span className="badge badge-slate">{item.verification_status}</span>
                      </td>
                    </tr>
                  ))}
                  {filteredEvidence.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ color: '#64748b' }}>
                        No evidence records found.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <h2>Chain of Custody Timeline</h2>
            {selectedEvidence ? (
              <>
                <p className="card-sub">
                  <strong>{selectedEvidence.evidence_id}</strong> · Case{' '}
                  <strong>{selectedEvidence.case_id}</strong> — {selectedEvidence.description}
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
                  {['REGISTERED', 'IN_CUSTODY', 'REPORT_RECEIVED'].includes(
                    selectedEvidence.current_status
                  ) ? (
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => {
                        setOutboundEvidenceId(selectedEvidence.evidence_id);
                        setTab('transfers');
                      }}
                    >
                      Dispatch Transfer
                    </button>
                  ) : null}

                  {selectedEvidence.current_status === 'IN_TRANSIT' ? (
                    <button
                      type="button"
                      className="btn btn-emerald"
                      onClick={() => {
                        setInboundEvidenceId(selectedEvidence.evidence_id);
                        setTab('transfers');
                      }}
                    >
                      Receive Into Custody
                    </button>
                  ) : null}

                  {chainStatus?.configured && walletInfo ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        void prepareMintEvidence(
                          selectedEvidence.evidence_id,
                          walletInfo.paymentKeyHash
                        )
                          .then(async (prep) => {
                            await onRefresh();
                            setTab('signing');
                            onBanner({
                              type: 'info',
                              text: `Prepared on-chain mint ${prep.operationId}.`,
                            });
                          })
                          .catch((err: unknown) =>
                            onBanner({
                              type: 'error',
                              text: err instanceof Error ? err.message : 'Mint prep failed',
                            })
                          );
                      }}
                    >
                      Prepare On-Chain Mint
                    </button>
                  ) : null}
                </div>

                {selectedEvidence.file_hash ? (
                  <p className="mono" style={{ wordBreak: 'break-all' }}>
                    File SHA-256: {selectedEvidence.file_hash}
                  </p>
                ) : null}

                <div className="timeline">
                  {selectedEvents.map((ev) => (
                    <div key={ev.event_id} className="timeline-item">
                      <div className="timeline-head">
                        <span>
                          {ev.event_type} ({ev.from_institution}
                          {ev.to_institution && ev.to_institution !== ev.from_institution
                            ? ` -> ${ev.to_institution}`
                            : ''}
                          )
                        </span>
                        <span className="badge badge-slate">{ev.tx_status}</span>
                      </div>
                      <div className="timeline-meta">
                        Officer: {ev.officer_name || 'N/A'} · Condition:{' '}
                        {ev.recorded_condition || 'N/A'} ·{' '}
                        {new Date(ev.event_timestamp).toLocaleString()}
                      </div>
                      <div className="timeline-meta mono" style={{ wordBreak: 'break-all' }}>
                        Event Hash: {ev.event_hash}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="card-sub">Select an evidence item on the left to inspect its events.</p>
            )}
          </section>
        </div>
      ) : null}

      {tab === 'register' ? (
        <section className="card">
          <h2>Officer Evidence Intake ({STATION_CONFIG.institutionId})</h2>
          <p className="card-sub">
            Seized items are cryptographically hashed and signed under your officer session.
          </p>
          <form className="form-grid" onSubmit={(e) => void handleRegister(e)}>
            <div className="field">
              <label htmlFor="offCase">Case ID *</label>
              <input
                id="offCase"
                required
                placeholder="CASE-2026-101"
                value={caseId}
                onChange={(e) => setCaseId(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="offType">Category *</label>
              <select
                id="offType"
                value={evidenceType}
                onChange={(e) => setEvidenceType(e.target.value)}
              >
                <option value="DIGITAL_MEDIA">DIGITAL_MEDIA</option>
                <option value="MOBILE_DEVICE">MOBILE_DEVICE</option>
                <option value="FORENSIC_SAMPLE">FORENSIC_SAMPLE</option>
                <option value="DOCUMENT">DOCUMENT</option>
                <option value="PHYSICAL_ITEM">PHYSICAL_ITEM</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="offName">Collecting Officer</label>
              <input
                id="offName"
                value={collectingOfficer}
                onChange={(e) => setCollectingOfficer(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="offSeal">Tamper-Evident Seal Ref</label>
              <input
                id="offSeal"
                placeholder="SEAL-7721"
                value={sealRef}
                onChange={(e) => setSealRef(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="offLoc">Seizure Location</label>
              <input
                id="offLoc"
                placeholder="Intake Room B"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="offCond">Recorded Condition</label>
              <input
                id="offCond"
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
              />
            </div>
            <div className="field full">
              <label htmlFor="offDesc">Evidence Description *</label>
              <textarea
                id="offDesc"
                rows={2}
                required
                placeholder="Seized Kingston 64GB USB drive in anti-static bag"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="field full">
              <label htmlFor="offFile">Attach Digital File / Image (Auto SHA-256)</label>
              <input
                id="offFile"
                type="file"
                onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)}
              />
            </div>
            <div className="field full">
              <button type="submit" className="btn btn-primary">
                Register & Sign Custody Record
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {tab === 'transfers' ? (
        <div className="grid-2">
          <section className="card">
            <h2>Dispatch Outbound Custody Transfer</h2>
            <p className="card-sub">
              Release custody from {STATION_CONFIG.institutionId} to another station or GAD.
            </p>
            <form className="form-grid" onSubmit={(e) => void handleDispatch(e)}>
              <div className="field full">
                <label htmlFor="outEvd">Evidence ID *</label>
                <input
                  id="outEvd"
                  list="off-transferable"
                  required
                  value={outboundEvidenceId}
                  onChange={(e) => setOutboundEvidenceId(e.target.value)}
                />
                <datalist id="off-transferable">
                  {transferableItems.map((item) => (
                    <option key={item.evidence_id} value={item.evidence_id}>
                      {item.case_id} — {item.description}
                    </option>
                  ))}
                </datalist>
              </div>
              <div className="field">
                <label htmlFor="outDest">Destination *</label>
                <select
                  id="outDest"
                  value={toInstitution}
                  onChange={(e) => setToInstitution(e.target.value)}
                >
                  {STATION_CONFIG.peerInstitutions.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="outOff">Releasing Officer *</label>
                <input
                  id="outOff"
                  required
                  value={outboundOfficer}
                  onChange={(e) => setOutboundOfficer(e.target.value)}
                />
              </div>
              <div className="field full">
                <label htmlFor="outCond">Seal Condition</label>
                <input
                  id="outCond"
                  placeholder="Seal intact prior to courier dispatch"
                  value={outboundCondition}
                  onChange={(e) => setOutboundCondition(e.target.value)}
                />
              </div>
              <div className="field full">
                <button type="submit" className="btn btn-primary">
                  Initiate Custody Transfer
                </button>
              </div>
            </form>
          </section>

          <section className="card">
            <h2>Receive Incoming Custody Transfer</h2>
            <p className="card-sub">
              Accept incoming IN_TRANSIT evidence and acknowledge receipt to sender.
            </p>
            <form className="form-grid" onSubmit={(e) => void handleReceive(e)}>
              <div className="field full">
                <label htmlFor="inEvd">Incoming Evidence ID *</label>
                <input
                  id="inEvd"
                  list="off-intransit"
                  required
                  value={inboundEvidenceId}
                  onChange={(e) => setInboundEvidenceId(e.target.value)}
                />
                <datalist id="off-intransit">
                  {inTransitItems.map((item) => (
                    <option key={item.evidence_id} value={item.evidence_id}>
                      {item.case_id} — {item.description}
                    </option>
                  ))}
                </datalist>
              </div>
              <div className="field">
                <label htmlFor="inFrom">From Institution *</label>
                <select
                  id="inFrom"
                  value={fromInstitution}
                  onChange={(e) => setFromInstitution(e.target.value)}
                >
                  {STATION_CONFIG.peerInstitutions.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="inOff">Receiving Officer *</label>
                <input
                  id="inOff"
                  required
                  value={inboundOfficer}
                  onChange={(e) => setInboundOfficer(e.target.value)}
                />
              </div>
              <div className="field full">
                <label htmlFor="inCond">Intake Condition</label>
                <input
                  id="inCond"
                  placeholder="Seal verified on arrival"
                  value={inboundCondition}
                  onChange={(e) => setInboundCondition(e.target.value)}
                />
              </div>
              <div className="field full">
                <button type="submit" className="btn btn-emerald">
                  Accept Into Custody
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {tab === 'signing' ? (
        <section className="card">
          <h2>Officer Cardano Witness Queue</h2>
          <p className="card-sub">
            Prepare on-chain transfer/accept transactions and sign your Officer partial witness via 1AM Beta.
          </p>
          {selectedEvidence && chainStatus?.configured && walletInfo ? (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  void prepareBlockchainTransfer(
                    selectedEvidence.evidence_id,
                    walletInfo.paymentKeyHash,
                    toInstitution
                  )
                    .then(() => onRefresh())
                    .catch((err: unknown) =>
                      onBanner({
                        type: 'error',
                        text: err instanceof Error ? err.message : 'Prep failed',
                      })
                    );
                }}
              >
                Prepare On-Chain Transfer ({selectedEvidence.evidence_id})
              </button>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  void prepareBlockchainAccept(
                    selectedEvidence.evidence_id,
                    walletInfo.paymentKeyHash
                  )
                    .then(() => onRefresh())
                    .catch((err: unknown) =>
                      onBanner({
                        type: 'error',
                        text: err instanceof Error ? err.message : 'Prep failed',
                      })
                    );
                }}
              >
                Prepare On-Chain Accept ({selectedEvidence.evidence_id})
              </button>
            </div>
          ) : null}

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Operation</th>
                  <th>Type</th>
                  <th>Evidence</th>
                  <th>Signers</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {operations.map((op) => {
                  const signedCount = Object.keys(op.collected_signatures || {}).length;
                  return (
                    <tr key={op.operation_id}>
                      <td className="mono">{op.operation_id}</td>
                      <td>{op.operation_type}</td>
                      <td className="mono">{op.evidence_id || '-'}</td>
                      <td>
                        {signedCount}/{op.required_signers.length} (
                        {op.required_signers.map(describeKeyHash).join(', ')})
                      </td>
                      <td>
                        <span className="badge badge-blue">{op.status}</span>
                      </td>
                      <td style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => void handleSignOperation(op)}
                        >
                          Sign Officer Witness
                        </button>
                        {op.status === 'READY_FOR_SUBMISSION' ? (
                          <button
                            type="button"
                            className="btn btn-emerald"
                            onClick={() =>
                              void submitOperation(op.operation_id).then(() => onRefresh())
                            }
                          >
                            Submit
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
                {operations.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ color: '#64748b' }}>
                      No Cardano operations queued yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
