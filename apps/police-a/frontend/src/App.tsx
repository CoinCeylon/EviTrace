import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  connectCardanoWallet,
  connectMidnightWallet,
  type BrowserWallet,
} from '@evitrace/wallet-sdk';
import {
  attachOperationWitness,
  fetchBlockchainStatus,
  fetchEvidenceDetail,
  fetchEvidenceList,
  fetchHealth,
  fetchOperation,
  initiateTransfer,
  prepareBlockchainAccept,
  prepareBlockchainTransfer,
  prepareInitializeRegistry,
  prepareMintEvidence,
  receiveTransfer,
  registerEvidence,
  STATION_CONFIG,
  submitOperation,
  verifyWalletWithBackend,
} from './api';
import { describeKeyHash } from './roles';
import type {
  BlockchainStatusResponse,
  CustodyEvent,
  EvidenceItem,
  HealthResponse,
  TransactionOperation,
  WalletConnectResponse,
} from './types';

type TabKey = 'inventory' | 'register' | 'transfers' | 'multisig';

function statusBadgeClass(status: string): string {
  if (status === 'IN_TRANSIT') return 'badge badge-amber';
  if (
    status === 'IN_CUSTODY' ||
    status === 'TRANSFERRED_CONFIRMED' ||
    status === 'VERIFIED' ||
    status === 'CONFIRMED'
  ) {
    return 'badge badge-green';
  }
  if (status === 'REGISTERED' || status === 'REPORT_RECEIVED') {
    return 'badge badge-blue';
  }
  return 'badge badge-slate';
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('inventory');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [chainStatus, setChainStatus] =
    useState<BlockchainStatusResponse | null>(null);
  const [evidenceList, setEvidenceList] = useState<EvidenceItem[]>([]);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string>('');
  const [selectedEvents, setSelectedEvents] = useState<CustodyEvent[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // 1AM Beta Wallet State
  const [cardanoWallet, setCardanoWallet] = useState<BrowserWallet | null>(
    null
  );
  const [walletInfo, setWalletInfo] = useState<WalletConnectResponse | null>(
    null
  );
  const [midnightAddress, setMidnightAddress] = useState<string | null>(null);
  const [walletBusy, setWalletBusy] = useState(false);

  // Register Evidence Form
  const [caseId, setCaseId] = useState('');
  const [evidenceType, setEvidenceType] = useState('DIGITAL_MEDIA');
  const [description, setDescription] = useState('');
  const [collectingOfficer, setCollectingOfficer] = useState('');
  const [location, setLocation] = useState('');
  const [condition, setCondition] = useState('Sealed intact');
  const [sealRef, setSealRef] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  // Transfer Forms
  const [outboundEvidenceId, setOutboundEvidenceId] = useState('');
  const [toInstitution, setToInstitution] = useState(
    STATION_CONFIG.peerInstitutions[0] || 'POLICE_B'
  );
  const [outboundOfficer, setOutboundOfficer] = useState('');
  const [outboundCondition, setOutboundCondition] = useState('');

  const [inboundEvidenceId, setInboundEvidenceId] = useState('');
  const [fromInstitution, setFromInstitution] = useState(
    STATION_CONFIG.peerInstitutions[0] || 'POLICE_B'
  );
  const [inboundOfficer, setInboundOfficer] = useState('');
  const [inboundCondition, setInboundCondition] = useState('');

  // Multisig & Cardano Operation State
  const [operationIdInput, setOperationIdInput] = useState('');
  const [activeOperation, setActiveOperation] =
    useState<TransactionOperation | null>(null);
  const [supervisorHashInput, setSupervisorHashInput] = useState('');

  const loadStationData = useCallback(async () => {
    setLoading(true);
    try {
      const [h, chain, list] = await Promise.all([
        fetchHealth(),
        fetchBlockchainStatus().catch(() => ({ configured: false })),
        fetchEvidenceList(),
      ]);
      setHealth(h);
      setChainStatus(chain);
      setEvidenceList(list.evidence);
      if (list.evidence.length > 0 && !selectedEvidenceId) {
        setSelectedEvidenceId(list.evidence[0].evidence_id);
      }
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? `Backend unreachable (Render cold start may take ~30s): ${err.message}`
            : 'Failed to load station data',
      });
    } finally {
      setLoading(false);
    }
  }, [selectedEvidenceId]);

  useEffect(() => {
    void loadStationData();
  }, [loadStationData]);

  useEffect(() => {
    if (!selectedEvidenceId) {
      setSelectedEvents([]);
      return;
    }
    fetchEvidenceDetail(selectedEvidenceId)
      .then((res) => setSelectedEvents(res.events))
      .catch(() => setSelectedEvents([]));
  }, [selectedEvidenceId]);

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

  const selectedEvidence = useMemo(
    () =>
      evidenceList.find((e) => e.evidence_id === selectedEvidenceId) ?? null,
    [evidenceList, selectedEvidenceId]
  );

  async function handleConnect1AmWallet() {
    setWalletBusy(true);
    setBanner(null);
    try {
      const wallet = await connectCardanoWallet();
      const used = await wallet.getUsedAddresses();
      const cardanoAddress =
        used[0] || (await wallet.getChangeAddress());

      let mnAddr: string | undefined;
      let mnConn: { status: string; networkId: string } | undefined;
      try {
        const mnWallet = await connectMidnightWallet();
        const cfg = await mnWallet.getConfiguration();
        const addrs = await mnWallet.getShieldedAddresses();
        if (addrs.shieldedAddress) {
          mnAddr = addrs.shieldedAddress;
          mnConn = { status: 'connected', networkId: cfg.networkId };
          setMidnightAddress(addrs.shieldedAddress);
        }
      } catch {
        // Midnight connector is optional for Cardano signing
      }

      const verified = await verifyWalletWithBackend({
        cardanoAddress,
        cardanoNetworkId: 0,
        midnightAddress: mnAddr,
        midnightConnection: mnConn,
      });

      setCardanoWallet(wallet);
      setWalletInfo(verified);
      setBanner({
        type: 'success',
        text: `Connected 1AM Beta (${describeKeyHash(verified.paymentKeyHash)})`,
      });
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to connect 1AM Beta wallet',
      });
    } finally {
      setWalletBusy(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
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
      setBanner({
        type: 'success',
        text: `Registered ${res.evidence.evidence_id} (Event ${res.initialEvent.event_id})`,
      });
      setCaseId('');
      setDescription('');
      setSealRef('');
      setEvidenceFile(null);
      setSelectedEvidenceId(res.evidence.evidence_id);
      await loadStationData();
      setActiveTab('inventory');
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Registration failed',
      });
    }
  }

  async function handleInitiateTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await initiateTransfer(outboundEvidenceId.trim(), {
        to_institution: toInstitution,
        officer_name: outboundOfficer.trim(),
        recorded_condition: outboundCondition.trim() || undefined,
      });
      const peerNote = res.peerNotification?.delivered
        ? `Peer ${toInstitution} notified.`
        : `Saved locally (${res.peerNotification?.error || 'peer notice pending'}).`;
      setBanner({
        type: 'success',
        text: `Transfer initiated for ${res.evidence.evidence_id}. ${peerNote}`,
      });
      setSelectedEvidenceId(res.evidence.evidence_id);
      await loadStationData();
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to initiate transfer',
      });
    }
  }

  async function handleReceiveTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await receiveTransfer(inboundEvidenceId.trim(), {
        from_institution: fromInstitution,
        officer_name: inboundOfficer.trim(),
        recorded_condition: inboundCondition.trim() || undefined,
      });
      const ackNote = res.peerAcknowledgement?.delivered
        ? `Acknowledgement sent to ${fromInstitution}.`
        : `Accepted locally (${res.peerAcknowledgement?.error || 'ack pending'}).`;
      setBanner({
        type: 'success',
        text: `Evidence ${res.evidence.evidence_id} is now IN_CUSTODY. ${ackNote}`,
      });
      setSelectedEvidenceId(res.evidence.evidence_id);
      await loadStationData();
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to receive transfer',
      });
    }
  }

  async function handleLoadOperation(opId: string) {
    if (!opId.trim()) return;
    setBanner(null);
    try {
      const op = await fetchOperation(opId.trim());
      setActiveOperation(op);
      setOperationIdInput(op.operation_id);
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Operation not found',
      });
    }
  }

  async function handlePrepareMint(evidenceId: string) {
    if (!walletInfo) {
      setBanner({
        type: 'error',
        text: 'Connect your Officer 1AM Beta wallet first.',
      });
      return;
    }
    try {
      const prep = await prepareMintEvidence(
        evidenceId,
        walletInfo.paymentKeyHash
      );
      setBanner({
        type: 'info',
        text: `Prepared on-chain mint operation ${prep.operationId}. Collect signatures below.`,
      });
      setActiveTab('multisig');
      await handleLoadOperation(prep.operationId);
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to prepare mint',
      });
    }
  }

  async function handleSignWith1Am() {
    if (!cardanoWallet || !activeOperation) {
      setBanner({
        type: 'error',
        text: 'Connect 1AM Beta and load an operation before signing.',
      });
      return;
    }
    try {
      const witnessCbor = await cardanoWallet.signTx(
        activeOperation.unsigned_tx_cbor,
        true
      );
      const updated = await attachOperationWitness(
        activeOperation.operation_id,
        witnessCbor
      );
      setActiveOperation(updated);
      setBanner({
        type: 'success',
        text: `Partial witness attached (${Object.keys(updated.collected_signatures).length}/${updated.required_signers.length} signers).`,
      });
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Wallet signing failed',
      });
    }
  }

  async function handleSubmitOperation() {
    if (!activeOperation) return;
    try {
      const res = await submitOperation(activeOperation.operation_id);
      await handleLoadOperation(activeOperation.operation_id);
      await loadStationData();
      setBanner({
        type: 'success',
        text: `Transaction submitted to Cardano Preprod! Tx ID: ${res.txId || activeOperation.expected_tx_id}`,
      });
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Submission failed',
      });
    }
  }

  const inTransitItems = evidenceList.filter(
    (e) => e.current_status === 'IN_TRANSIT'
  );
  const transferableItems = evidenceList.filter((e) =>
    ['REGISTERED', 'IN_CUSTODY', 'REPORT_RECEIVED'].includes(e.current_status)
  );

  return (
    <div>
      <header className="topbar">
        <div>
          <div className="brand-title">
            <h1>EviTrace Custody Console</h1>
            <span className="station-pill">{STATION_CONFIG.institutionId}</span>
          </div>
          <div className="topbar-meta">
            {health?.institutionName || STATION_CONFIG.institutionName} · API:{' '}
            <span className="mono">{STATION_CONFIG.apiBaseUrl}</span>
          </div>
        </div>

        <div className="wallet-controls">
          <span className="status-chip">
            <span className={`dot ${health?.dbConnected ? 'ok' : 'err'}`} />
            {health?.dbConnected ? 'DB Online' : 'Connecting...'}
          </span>

          <span className="status-chip">
            <span
              className={`dot ${chainStatus?.configured ? 'ok' : 'warn'}`}
            />
            {chainStatus?.configured
              ? 'Cardano Preprod Ready'
              : 'Awaiting Deployment JSON'}
          </span>

          {walletInfo ? (
            <span className="status-chip" title={walletInfo.cardanoAddress}>
              <span className="dot ok" />
              {describeKeyHash(walletInfo.paymentKeyHash)}
              {midnightAddress ? ' + Midnight' : ''}
            </span>
          ) : null}

          <button
            type="button"
            className="btn btn-primary"
            disabled={walletBusy}
            onClick={() => void handleConnect1AmWallet()}
          >
            {walletBusy
              ? 'Connecting...'
              : walletInfo
                ? 'Switch 1AM Account'
                : 'Connect 1AM Beta'}
          </button>
        </div>
      </header>

      <main className="container">
        {banner ? (
          <div className={`alert alert-${banner.type}`}>
            <span>{banner.text}</span>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setBanner(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <nav className="tabs">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'inventory' ? 'active' : ''}`}
            onClick={() => setActiveTab('inventory')}
          >
            Custody Inventory ({evidenceList.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'register' ? 'active' : ''}`}
            onClick={() => setActiveTab('register')}
          >
            + Register Evidence
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'transfers' ? 'active' : ''}`}
            onClick={() => setActiveTab('transfers')}
          >
            Custody Transfers ({inTransitItems.length} Incoming)
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'multisig' ? 'active' : ''}`}
            onClick={() => setActiveTab('multisig')}
          >
            Cardano Multisig & Registry
          </button>
        </nav>

        {activeTab === 'inventory' ? (
          <div className="grid-2">
            <section className="card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  marginBottom: '0.75rem',
                }}
              >
                <div>
                  <h2>Station Evidence Register</h2>
                  <p className="card-sub" style={{ margin: 0 }}>
                    Select an item to inspect its tamper-evident custody chain.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={loading}
                  onClick={() => void loadStationData()}
                >
                  {loading ? 'Refreshing...' : 'Refresh'}
                </button>
              </div>

              <div className="field" style={{ marginBottom: '0.9rem' }}>
                <input
                  type="search"
                  placeholder="Filter by Evidence ID, Case ID, description, or status..."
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
                      <th>Type</th>
                      <th>Status</th>
                      <th>On-Chain</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEvidence.map((item) => (
                      <tr
                        key={item.evidence_id}
                        style={{
                          cursor: 'pointer',
                          background:
                            item.evidence_id === selectedEvidenceId
                              ? '#eff6ff'
                              : undefined,
                        }}
                        onClick={() => setSelectedEvidenceId(item.evidence_id)}
                      >
                        <td className="mono">{item.evidence_id}</td>
                        <td>{item.case_id}</td>
                        <td>{item.evidence_type}</td>
                        <td>
                          <span className={statusBadgeClass(item.current_status)}>
                            {item.current_status}
                          </span>
                        </td>
                        <td>
                          <span className="badge badge-slate">
                            {item.verification_status}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {filteredEvidence.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ color: '#64748b' }}>
                          No evidence items found.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <h2>Chain of Custody Audit</h2>
              {selectedEvidence ? (
                <>
                  <p className="card-sub">
                    <strong>{selectedEvidence.evidence_id}</strong> · Case{' '}
                    <strong>{selectedEvidence.case_id}</strong> —{' '}
                    {selectedEvidence.description}
                  </p>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      marginBottom: '1rem',
                    }}
                  >
                    {['REGISTERED', 'IN_CUSTODY', 'REPORT_RECEIVED'].includes(
                      selectedEvidence.current_status
                    ) ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => {
                          setOutboundEvidenceId(selectedEvidence.evidence_id);
                          setActiveTab('transfers');
                        }}
                      >
                        Initiate Transfer
                      </button>
                    ) : null}

                    {selectedEvidence.current_status === 'IN_TRANSIT' ? (
                      <button
                        type="button"
                        className="btn btn-emerald"
                        onClick={() => {
                          setInboundEvidenceId(selectedEvidence.evidence_id);
                          setActiveTab('transfers');
                        }}
                      >
                        Receive Into Custody
                      </button>
                    ) : null}

                    {chainStatus?.configured && !selectedEvidence.asset_unit ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() =>
                          void handlePrepareMint(selectedEvidence.evidence_id)
                        }
                      >
                        Anchor On-Chain (Mint NFT)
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
                            {ev.to_institution &&
                            ev.to_institution !== ev.from_institution
                              ? ` -> ${ev.to_institution}`
                              : ''}
                            )
                          </span>
                          <span className="badge badge-slate">
                            {ev.tx_status}
                          </span>
                        </div>
                        <div className="timeline-meta">
                          Officer: {ev.officer_name || 'N/A'} · Condition:{' '}
                          {ev.recorded_condition || 'N/A'} ·{' '}
                          {new Date(ev.event_timestamp).toLocaleString()}
                        </div>
                        <div
                          className="timeline-meta mono"
                          style={{ wordBreak: 'break-all' }}
                        >
                          Hash: {ev.event_hash}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="card-sub">
                  Select an evidence record on the left to view its custody
                  events.
                </p>
              )}
            </section>
          </div>
        ) : null}

        {activeTab === 'register' ? (
          <section className="card">
            <h2>Register New Evidence Item ({STATION_CONFIG.institutionId})</h2>
            <p className="card-sub">
              Creates a signed off-chain custody record and computes a SHA-256
              digest if a digital file or photo is attached.
            </p>
            <form
              className="form-grid"
              onSubmit={(e) => void handleRegisterSubmit(e)}
            >
              <div className="field">
                <label htmlFor="caseId">Case ID *</label>
                <input
                  id="caseId"
                  required
                  placeholder="CASE-2026-014"
                  value={caseId}
                  onChange={(e) => setCaseId(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="evidenceType">Evidence Category *</label>
                <select
                  id="evidenceType"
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
                <label htmlFor="officer">Collecting Officer</label>
                <input
                  id="officer"
                  placeholder="Inspector Silva"
                  value={collectingOfficer}
                  onChange={(e) => setCollectingOfficer(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="sealRef">Tamper-Evident Seal Ref</label>
                <input
                  id="sealRef"
                  placeholder="SEAL-4402"
                  value={sealRef}
                  onChange={(e) => setSealRef(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="location">Collection Location</label>
                <input
                  id="location"
                  placeholder="Kandy Central Station Intake Room 2"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="condition">Recorded Condition</label>
                <input
                  id="condition"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                />
              </div>

              <div className="field full">
                <label htmlFor="description">Item Description *</label>
                <textarea
                  id="description"
                  rows={2}
                  required
                  placeholder="256GB encrypted NVMe SSD recovered from suspect workstation"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="field full">
                <label htmlFor="file">
                  Digital Evidence File / Forensic Image (Optional — hashed via
                  SHA-256)
                </label>
                <input
                  id="file"
                  type="file"
                  onChange={(e) =>
                    setEvidenceFile(e.target.files?.[0] ?? null)
                  }
                />
              </div>

              <div className="field full">
                <button type="submit" className="btn btn-primary">
                  Register & Sign Custody Event
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {activeTab === 'transfers' ? (
          <div className="grid-2">
            <section className="card">
              <h2>Initiate Outbound Transfer</h2>
              <p className="card-sub">
                Dispatches custody to another police station or GAD and pushes
                an automatic inter-institution notice.
              </p>
              <form
                className="form-grid"
                onSubmit={(e) => void handleInitiateTransferSubmit(e)}
              >
                <div className="field full">
                  <label htmlFor="outEvd">Evidence ID *</label>
                  <input
                    id="outEvd"
                    list="transferable-list"
                    required
                    placeholder="EVD-..."
                    value={outboundEvidenceId}
                    onChange={(e) => setOutboundEvidenceId(e.target.value)}
                  />
                  <datalist id="transferable-list">
                    {transferableItems.map((item) => (
                      <option key={item.evidence_id} value={item.evidence_id}>
                        {item.case_id} — {item.description}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div className="field">
                  <label htmlFor="toInst">Destination Institution *</label>
                  <select
                    id="toInst"
                    value={toInstitution}
                    onChange={(e) => setToInstitution(e.target.value)}
                  >
                    {STATION_CONFIG.peerInstitutions.map((peer) => (
                      <option key={peer} value={peer}>
                        {peer}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="outOfficer">Releasing Officer *</label>
                  <input
                    id="outOfficer"
                    required
                    placeholder="Inspector Silva"
                    value={outboundOfficer}
                    onChange={(e) => setOutboundOfficer(e.target.value)}
                  />
                </div>

                <div className="field full">
                  <label htmlFor="outCond">Seal / Condition Check</label>
                  <input
                    id="outCond"
                    placeholder="Seal verified intact prior to dispatch"
                    value={outboundCondition}
                    onChange={(e) => setOutboundCondition(e.target.value)}
                  />
                </div>

                <div className="field full">
                  <button type="submit" className="btn btn-primary">
                    Dispatch Custody Transfer
                  </button>
                </div>
              </form>
            </section>

            <section className="card">
              <h2>Accept Incoming Transfer</h2>
              <p className="card-sub">
                Confirms physical/digital receipt at{' '}
                <strong>{STATION_CONFIG.institutionId}</strong> and sends an
                acknowledgement back to the sender.
              </p>
              <form
                className="form-grid"
                onSubmit={(e) => void handleReceiveTransferSubmit(e)}
              >
                <div className="field full">
                  <label htmlFor="inEvd">Incoming Evidence ID *</label>
                  <input
                    id="inEvd"
                    list="intransit-list"
                    required
                    placeholder="EVD-..."
                    value={inboundEvidenceId}
                    onChange={(e) => setInboundEvidenceId(e.target.value)}
                  />
                  <datalist id="intransit-list">
                    {inTransitItems.map((item) => (
                      <option key={item.evidence_id} value={item.evidence_id}>
                        {item.case_id} — {item.description}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div className="field">
                  <label htmlFor="fromInst">Sending Institution *</label>
                  <select
                    id="fromInst"
                    value={fromInstitution}
                    onChange={(e) => setFromInstitution(e.target.value)}
                  >
                    {STATION_CONFIG.peerInstitutions.map((peer) => (
                      <option key={peer} value={peer}>
                        {peer}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="inOfficer">Receiving Officer *</label>
                  <input
                    id="inOfficer"
                    required
                    placeholder="Sergeant Perera"
                    value={inboundOfficer}
                    onChange={(e) => setInboundOfficer(e.target.value)}
                  />
                </div>

                <div className="field full">
                  <label htmlFor="inCond">Intake Condition Notes</label>
                  <input
                    id="inCond"
                    placeholder="Received in sealed evidence pouch"
                    value={inboundCondition}
                    onChange={(e) => setInboundCondition(e.target.value)}
                  />
                </div>

                <div className="field full">
                  <button type="submit" className="btn btn-emerald">
                    Confirm Receipt Into Custody
                  </button>
                </div>
              </form>
            </section>
          </div>
        ) : null}

        {activeTab === 'multisig' ? (
          <div className="grid-2">
            <section className="card">
              <h2>Cardano Deployment & Supervisor Registry</h2>
              {chainStatus?.configured ? (
                <>
                  <p className="card-sub">
                    Connected to Cardano <strong>{chainStatus.network}</strong>.
                    Initialize your institution&apos;s Supervisor Registry NFT
                    once using the <strong>Administrator</strong> +{' '}
                    <strong>Treasury</strong> 1AM Beta wallets.
                  </p>
                  <p className="mono" style={{ wordBreak: 'break-all' }}>
                    Registry Policy: {chainStatus.registryPolicyId}
                    <br />
                    Evidence Policy: {chainStatus.evidencePolicyId}
                  </p>
                  <div className="field" style={{ marginBottom: '0.75rem' }}>
                    <label htmlFor="supHash">
                      Initial Supervisor Payment Key Hash (56-char hex)
                    </label>
                    <input
                      id="supHash"
                      className="mono"
                      placeholder="d5d5615399532205cd944f6254b67cfd15f61ec22f91e84d59a69de8"
                      value={supervisorHashInput}
                      onChange={(e) => setSupervisorHashInput(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      void prepareInitializeRegistry(
                        supervisorHashInput.trim()
                      )
                        .then((prep) => handleLoadOperation(prep.operationId))
                        .catch((err: unknown) =>
                          setBanner({
                            type: 'error',
                            text:
                              err instanceof Error
                                ? err.message
                                : 'Failed to prepare registry init',
                          })
                        );
                    }}
                  >
                    Prepare Registry Init Tx
                  </button>
                </>
              ) : (
                <div className="alert alert-info" style={{ marginBottom: 0 }}>
                  <span>
                    {chainStatus?.message ||
                      'Waiting for GAD public keys to finalize shared cardano-deployment.json.'}
                  </span>
                </div>
              )}

              {selectedEvidence && chainStatus?.configured ? (
                <div style={{ marginTop: '1.25rem' }}>
                  <h3>
                    On-Chain Actions for {selectedEvidence.evidence_id}
                  </h3>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() =>
                        void handlePrepareMint(selectedEvidence.evidence_id)
                      }
                    >
                      1. Prepare Mint NFT
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={!walletInfo}
                      onClick={() => {
                        if (!walletInfo) return;
                        void prepareBlockchainTransfer(
                          selectedEvidence.evidence_id,
                          walletInfo.paymentKeyHash,
                          toInstitution
                        )
                          .then((prep) =>
                            handleLoadOperation(prep.operationId)
                          )
                          .catch((err: unknown) =>
                            setBanner({
                              type: 'error',
                              text:
                                err instanceof Error
                                  ? err.message
                                  : 'Prepare transfer failed',
                            })
                          );
                      }}
                    >
                      2. Prepare On-Chain Transfer
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={!walletInfo}
                      onClick={() => {
                        if (!walletInfo) return;
                        void prepareBlockchainAccept(
                          selectedEvidence.evidence_id,
                          walletInfo.paymentKeyHash
                        )
                          .then((prep) =>
                            handleLoadOperation(prep.operationId)
                          )
                          .catch((err: unknown) =>
                            setBanner({
                              type: 'error',
                              text:
                                err instanceof Error
                                  ? err.message
                                  : 'Prepare accept failed',
                            })
                          );
                      }}
                    >
                      3. Prepare On-Chain Accept
                    </button>
                  </div>
                </div>
              ) : null}
            </section>

            <section className="card">
              <h2>Multi-Signature Co-Signing Queue</h2>
              <p className="card-sub">
                Load an operation ID (<span className="mono">OP-...</span>),
                switch to each required role in 1AM Beta, attach partial
                witnesses, and submit to Cardano Preprod.
              </p>

              <div
                style={{
                  display: 'flex',
                  gap: '0.5rem',
                  marginBottom: '1rem',
                }}
              >
                <input
                  className="mono"
                  style={{ flex: 1 }}
                  placeholder="OP-..."
                  value={operationIdInput}
                  onChange={(e) => setOperationIdInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => void handleLoadOperation(operationIdInput)}
                >
                  Load Operation
                </button>
              </div>

              {activeOperation ? (
                <div>
                  <p>
                    <strong>{activeOperation.operation_type}</strong> · Status:{' '}
                    <span className={statusBadgeClass(activeOperation.status)}>
                      {activeOperation.status}
                    </span>
                  </p>
                  <p className="mono" style={{ wordBreak: 'break-all' }}>
                    Expected Tx ID: {activeOperation.expected_tx_id}
                  </p>

                  <div style={{ marginBottom: '1rem' }}>
                    <strong>Required Signers:</strong>
                    <ul>
                      {activeOperation.required_signers.map((signerHash) => {
                        const signed = Boolean(
                          activeOperation.collected_signatures?.[
                            signerHash.toLowerCase()
                          ]
                        );
                        return (
                          <li key={signerHash} className="mono">
                            {signed ? '[SIGNED] ' : '[PENDING] '}
                            {describeKeyHash(signerHash)} ({signerHash})
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <div style={{ display: 'flex', gap: '0.6rem' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!cardanoWallet}
                      onClick={() => void handleSignWith1Am()}
                    >
                      Sign Partial Witness with 1AM Beta
                    </button>

                    <button
                      type="button"
                      className="btn btn-emerald"
                      disabled={
                        activeOperation.status !== 'READY_FOR_SUBMISSION'
                      }
                      onClick={() => void handleSubmitOperation()}
                    >
                      Submit Transaction
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
