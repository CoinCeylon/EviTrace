import { useCallback, useEffect, useState } from 'react';
import {
  connectCardanoWallet,
  type BrowserWallet,
} from '@evitrace/wallet-sdk';
import { AdminPage } from './AdminPage';
import {
  fetchBlockchainStatus,
  fetchCurrentUser,
  fetchEvidenceDetail,
  fetchEvidenceList,
  fetchHealth,
  fetchOperationsList,
  getStoredToken,
  setStoredToken,
  STATION_CONFIG,
  verifyWalletWithBackend,
} from './api';
import { LoginPage } from './LoginPage';
import { OfficerPage } from './OfficerPage';
import { describeKeyHash } from './roles';
import { SupervisorPage } from './SupervisorPage';
import { TreasuryPage } from './TreasuryPage';
import type {
  BlockchainStatusResponse,
  CustodyEvent,
  EvidenceItem,
  HealthResponse,
  StationUser,
  TransactionOperation,
  WalletConnectResponse,
} from './types';

export function App() {
  const [currentUser, setCurrentUser] = useState<StationUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [chainStatus, setChainStatus] =
    useState<BlockchainStatusResponse | null>(null);
  const [evidenceList, setEvidenceList] = useState<EvidenceItem[]>([]);
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string>('');
  const [selectedEvents, setSelectedEvents] = useState<CustodyEvent[]>([]);
  const [operations, setOperations] = useState<TransactionOperation[]>([]);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // 1AM Beta Cardano Wallet State
  const [cardanoWallet, setCardanoWallet] = useState<BrowserWallet | null>(
    null
  );
  const [walletInfo, setWalletInfo] = useState<WalletConnectResponse | null>(
    null
  );
  const [walletBusy, setWalletBusy] = useState(false);

  // Check health and existing session token on mount
  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch(() => setHealth(null));

    const token = getStoredToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }

    fetchCurrentUser()
      .then((res) => setCurrentUser(res.user))
      .catch(() => {
        setStoredToken(null);
        setCurrentUser(null);
      })
      .finally(() => setAuthChecking(false));
  }, []);

  const refreshStationData = useCallback(async () => {
    if (!currentUser) return;
    try {
      const [h, chain, evRes, opRes] = await Promise.all([
        fetchHealth(),
        fetchBlockchainStatus().catch(() => ({ configured: false })),
        fetchEvidenceList(),
        fetchOperationsList().catch(() => ({ count: 0, operations: [] })),
      ]);
      setHealth(h);
      setChainStatus(chain);
      setEvidenceList(evRes.evidence);
      setOperations(opRes.operations);
      if (evRes.evidence.length > 0 && !selectedEvidenceId) {
        setSelectedEvidenceId(evRes.evidence[0].evidence_id);
      }
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to refresh station data',
      });
    }
  }, [currentUser, selectedEvidenceId]);

  useEffect(() => {
    if (currentUser) {
      void refreshStationData();
    }
  }, [currentUser, refreshStationData]);

  useEffect(() => {
    if (!currentUser || !selectedEvidenceId) {
      setSelectedEvents([]);
      return;
    }
    fetchEvidenceDetail(selectedEvidenceId)
      .then((res) => setSelectedEvents(res.events))
      .catch(() => setSelectedEvents([]));
  }, [currentUser, selectedEvidenceId]);

  async function handleConnect1AmWallet() {
    setWalletBusy(true);
    setBanner(null);
    try {
      const wallet = await connectCardanoWallet();
      const used = await wallet.getUsedAddresses();
      const cardanoAddress = used[0] || (await wallet.getChangeAddress());

      const verified = await verifyWalletWithBackend({
        cardanoAddress,
        cardanoNetworkId: 0,
      });

      setCardanoWallet(wallet);
      setWalletInfo(verified);

      const expected = currentUser?.bound_key_hash?.toLowerCase();
      if (expected && verified.paymentKeyHash.toLowerCase() !== expected) {
        setBanner({
          type: 'error',
          text: `Role Wallet Mismatch: Logged in as ${currentUser?.role} (expects ${expected.slice(0, 10)}...), but 1AM Beta connected ${describeKeyHash(verified.paymentKeyHash)}. Switch accounts in 1AM Beta.`,
        });
      } else {
        setBanner({
          type: 'success',
          text: `Verified 1AM Beta wallet for ${currentUser?.role} (${describeKeyHash(verified.paymentKeyHash)}).`,
        });
      }
    } catch (err: unknown) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to connect 1AM Beta',
      });
    } finally {
      setWalletBusy(false);
    }
  }

  function handleLogout() {
    setStoredToken(null);
    setCurrentUser(null);
    setCardanoWallet(null);
    setWalletInfo(null);
    setBanner(null);
  }

  if (authChecking) {
    return (
      <div className="container" style={{ textAlign: 'center', marginTop: '4rem' }}>
        <p>Verifying station session...</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginPage
        health={health}
        onLoginSuccess={(loggedInUser) => {
          setCurrentUser(loggedInUser);
          setBanner(null);
        }}
      />
    );
  }

  const walletMatchesRole =
    !currentUser.bound_key_hash ||
    (Boolean(walletInfo) &&
      walletInfo!.paymentKeyHash.toLowerCase() ===
        currentUser.bound_key_hash.toLowerCase());

  return (
    <div>
      <header className="topbar">
        <div>
          <div className="brand-title">
            <h1>EviTrace Custody Console</h1>
            <span className="station-pill">{STATION_CONFIG.institutionId}</span>
            <span
              className="station-pill"
              style={{ background: '#047857', color: '#ecfdf5' }}
            >
              {currentUser.role} PORTAL
            </span>
          </div>
          <div className="topbar-meta">
            Signed in as <strong>{currentUser.full_name}</strong> ({currentUser.username}) ·{' '}
            {health?.institutionName || STATION_CONFIG.institutionName}
          </div>
        </div>

        <div className="wallet-controls">
          <span className="status-chip">
            <span className={`dot ${health?.dbConnected ? 'ok' : 'err'}`} />
            {health?.dbConnected ? 'Neon DB Online' : 'Connecting...'}
          </span>

          {walletInfo ? (
            <span className="status-chip" title={walletInfo.cardanoAddress}>
              <span className={`dot ${walletMatchesRole ? 'ok' : 'warn'}`} />
              {walletMatchesRole
                ? `1AM Verified: ${describeKeyHash(walletInfo.paymentKeyHash)}`
                : `Wrong 1AM Key (${describeKeyHash(walletInfo.paymentKeyHash)})`}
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

          <button
            type="button"
            className="btn btn-outline"
            onClick={handleLogout}
          >
            Sign Out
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

        {currentUser.role === 'ADMIN' ? (
          <AdminPage
            user={currentUser}
            operations={operations}
            chainStatus={chainStatus}
            cardanoWallet={cardanoWallet}
            walletInfo={walletInfo}
            walletMatchesRole={walletMatchesRole}
            onRefresh={refreshStationData}
            onBanner={setBanner}
          />
        ) : null}

        {currentUser.role === 'SUPERVISOR' ? (
          <SupervisorPage
            user={currentUser}
            evidenceList={evidenceList}
            selectedEvidenceId={selectedEvidenceId}
            onSelectEvidence={setSelectedEvidenceId}
            selectedEvents={selectedEvents}
            operations={operations}
            chainStatus={chainStatus}
            cardanoWallet={cardanoWallet}
            walletInfo={walletInfo}
            walletMatchesRole={walletMatchesRole}
            onRefresh={refreshStationData}
            onBanner={setBanner}
          />
        ) : null}

        {currentUser.role === 'OFFICER' ? (
          <OfficerPage
            user={currentUser}
            evidenceList={evidenceList}
            selectedEvidenceId={selectedEvidenceId}
            onSelectEvidence={setSelectedEvidenceId}
            selectedEvents={selectedEvents}
            operations={operations}
            chainStatus={chainStatus}
            cardanoWallet={cardanoWallet}
            walletInfo={walletInfo}
            walletMatchesRole={walletMatchesRole}
            onRefresh={refreshStationData}
            onBanner={setBanner}
          />
        ) : null}

        {currentUser.role === 'TREASURY' ? (
          <TreasuryPage
            user={currentUser}
            evidenceList={evidenceList}
            operations={operations}
            chainStatus={chainStatus}
            cardanoWallet={cardanoWallet}
            walletInfo={walletInfo}
            walletMatchesRole={walletMatchesRole}
            onRefresh={refreshStationData}
            onBanner={setBanner}
          />
        ) : null}
      </main>
    </div>
  );
}
