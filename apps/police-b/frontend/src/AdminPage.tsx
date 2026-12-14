import React, { useCallback, useEffect, useState } from 'react';
import type { BrowserWallet } from '@evitrace/wallet-sdk';
import {
  attachOperationWitness,
  createStationUser,
  fetchPeerInstitutions,
  fetchStationUsers,
  prepareInitializeRegistry,
  STATION_CONFIG,
  submitOperation,
  updateStationUser,
  upsertPeerInstitution,
} from './api';
import { describeKeyHash } from './roles';
import type {
  BlockchainStatusResponse,
  PeerInstitution,
  StationRole,
  StationUser,
  TransactionOperation,
  WalletConnectResponse,
} from './types';

interface AdminPageProps {
  user: StationUser;
  operations: TransactionOperation[];
  chainStatus: BlockchainStatusResponse | null;
  cardanoWallet: BrowserWallet | null;
  walletInfo: WalletConnectResponse | null;
  walletMatchesRole: boolean;
  onRefresh: () => Promise<void>;
  onBanner: (banner: { type: 'success' | 'error' | 'info'; text: string }) => void;
}

type AdminTab = 'users' | 'registry' | 'peers';

export function AdminPage({
  user,
  operations,
  chainStatus,
  cardanoWallet,
  walletInfo,
  walletMatchesRole,
  onRefresh,
  onBanner,
}: AdminPageProps) {
  const [tab, setTab] = useState<AdminTab>('users');
  const [users, setUsers] = useState<StationUser[]>([]);
  const [peers, setPeers] = useState<PeerInstitution[]>([]);

  // New User Form
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<StationRole>('OFFICER');
  const [newPassword, setNewPassword] = useState('');
  const [newKeyHash, setNewKeyHash] = useState('');

  // Registry Init Form
  const [initialSupervisorHash, setInitialSupervisorHash] = useState('');

  // Peer Institution Form
  const [peerId, setPeerId] = useState('GAD');
  const [peerName, setPeerName] = useState('Government Analyst Department');
  const [peerUrl, setPeerUrl] = useState('');
  const [peerApiKey, setPeerApiKey] = useState('');

  const loadAdminLists = useCallback(async () => {
    try {
      const [uRes, pRes] = await Promise.all([
        fetchStationUsers(),
        fetchPeerInstitutions(),
      ]);
      setUsers(uRes.users);
      setPeers(pRes.institutions);
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load admin records',
      });
    }
  }, [onBanner]);

  useEffect(() => {
    void loadAdminLists();
  }, [loadAdminLists]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createStationUser({
        username: newUsername.trim(),
        full_name: newFullName.trim(),
        role: newRole,
        password: newPassword,
        bound_key_hash: newKeyHash.trim() || undefined,
      });
      setNewUsername('');
      setNewFullName('');
      setNewPassword('');
      setNewKeyHash('');
      await loadAdminLists();
      onBanner({ type: 'success', text: 'Station user created in Neon PostgreSQL.' });
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create user',
      });
    }
  }

  async function handleToggleActive(target: StationUser) {
    if (target.user_id === user.user_id) {
      onBanner({ type: 'error', text: 'You cannot deactivate your own active Admin account.' });
      return;
    }
    try {
      await updateStationUser(target.user_id, { is_active: !target.is_active });
      await loadAdminLists();
      onBanner({
        type: 'success',
        text: `Updated ${target.username} status to ${!target.is_active ? 'Active' : 'Disabled'}.`,
      });
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update user',
      });
    }
  }

  async function handleAdminSign(op: TransactionOperation) {
    if (!cardanoWallet || !walletInfo) {
      onBanner({ type: 'error', text: 'Connect your Admin 1AM Beta wallet first.' });
      return;
    }
    if (!walletMatchesRole) {
      onBanner({
        type: 'error',
        text: 'Connected 1AM wallet does not match your bound Admin key hash.',
      });
      return;
    }
    try {
      const witness = await cardanoWallet.signTx(op.unsigned_tx_cbor, true);
      await attachOperationWitness(op.operation_id, witness);
      await onRefresh();
      onBanner({
        type: 'success',
        text: `Administrator witness attached to ${op.operation_id}.`,
      });
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Admin signing failed',
      });
    }
  }

  async function handleSavePeer(e: React.FormEvent) {
    e.preventDefault();
    try {
      await upsertPeerInstitution({
        institution_id: peerId,
        institution_name: peerName,
        api_url: peerUrl,
        api_key: peerApiKey || undefined,
      });
      setPeerUrl('');
      setPeerApiKey('');
      await loadAdminLists();
      onBanner({ type: 'success', text: `Saved peer endpoint for ${peerId}.` });
    } catch (err: unknown) {
      onBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save peer institution',
      });
    }
  }

  return (
    <div>
      <nav className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'users' ? 'active' : ''}`}
          onClick={() => setTab('users')}
        >
          Station Users & Role Keys ({users.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'registry' ? 'active' : ''}`}
          onClick={() => setTab('registry')}
        >
          Supervisor Registry & Admin Multisig
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'peers' ? 'active' : ''}`}
          onClick={() => setTab('peers')}
        >
          Peer Institution Endpoints ({peers.length})
        </button>
      </nav>

      {tab === 'users' ? (
        <div className="grid-2">
          <section className="card">
            <h2>Station Role Accounts ({STATION_CONFIG.institutionId})</h2>
            <p className="card-sub">
              Each account is bound to a 56-character Cardano payment key hash for 1AM Beta verification.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Bound Key Hash</th>
                    <th>Status</th>
                    <th>Control</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.user_id}>
                      <td>
                        <strong>{u.username}</strong>
                        <div style={{ fontSize: '0.78rem', color: '#526071' }}>{u.full_name}</div>
                      </td>
                      <td>
                        <span className="badge badge-blue">{u.role}</span>
                      </td>
                      <td className="mono">
                        {u.bound_key_hash
                          ? `${u.bound_key_hash.slice(0, 12)}...`
                          : 'Unbound'}
                      </td>
                      <td>
                        <span className={`badge ${u.is_active ? 'badge-green' : 'badge-amber'}`}>
                          {u.is_active ? 'ACTIVE' : 'DISABLED'}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => void handleToggleActive(u)}
                        >
                          {u.is_active ? 'Disable' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <h2>Provision New Station User</h2>
            <p className="card-sub">
              Add an Officer, Supervisor, Treasury, or Admin user to Neon PostgreSQL.
            </p>
            <form className="form-grid" onSubmit={(e) => void handleCreateUser(e)}>
              <div className="field">
                <label htmlFor="admUser">Username *</label>
                <input
                  id="admUser"
                  required
                  placeholder="officer_2"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="admRole">Role *</label>
                <select
                  id="admRole"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as StationRole)}
                >
                  <option value="OFFICER">OFFICER</option>
                  <option value="SUPERVISOR">SUPERVISOR</option>
                  <option value="TREASURY">TREASURY</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </div>
              <div className="field full">
                <label htmlFor="admName">Full Name & Rank *</label>
                <input
                  id="admName"
                  required
                  placeholder="Sub-Inspector Fernando"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="admPass">Initial Password *</label>
                <input
                  id="admPass"
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="admKey">Cardano Payment Key Hash</label>
                <input
                  id="admKey"
                  className="mono"
                  placeholder="56-char hex hash"
                  value={newKeyHash}
                  onChange={(e) => setNewKeyHash(e.target.value)}
                />
              </div>
              <div className="field full">
                <button type="submit" className="btn btn-primary">
                  Create Station Account
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {tab === 'registry' ? (
        <div className="grid-2">
          <section className="card">
            <h2>Initialize On-Chain Supervisor Registry</h2>
            {chainStatus?.configured ? (
              <>
                <p className="card-sub">
                  Mints your station&apos;s Supervisor Registry NFT (requires Administrator + Treasury witnesses).
                </p>
                <div className="field" style={{ marginBottom: '0.75rem' }}>
                  <label htmlFor="initSup">Initial Supervisor Key Hash (56-char hex)</label>
                  <input
                    id="initSup"
                    className="mono"
                    placeholder="d5d5615399532205cd944f6254b67cfd15f61ec22f91e84d59a69de8"
                    value={initialSupervisorHash}
                    onChange={(e) => setInitialSupervisorHash(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    void prepareInitializeRegistry(initialSupervisorHash.trim())
                      .then(async (prep) => {
                        await onRefresh();
                        onBanner({
                          type: 'info',
                          text: `Prepared Registry Init ${prep.operationId}. Sign Admin witness on the right.`,
                        });
                      })
                      .catch((err: unknown) =>
                        onBanner({
                          type: 'error',
                          text: err instanceof Error ? err.message : 'Init failed',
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
                    'Awaiting GAD keys to generate shared cardano-deployment.json.'}
                </span>
              </div>
            )}
          </section>

          <section className="card">
            <h2>Administrator Multi-Sig Operations</h2>
            <p className="card-sub">
              Co-sign Registry initialization transactions using your Administrator 1AM Beta wallet.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Operation</th>
                    <th>Type</th>
                    <th>Signers</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {operations.map((op) => (
                    <tr key={op.operation_id}>
                      <td className="mono">{op.operation_id}</td>
                      <td>{op.operation_type}</td>
                      <td>{op.required_signers.map(describeKeyHash).join(', ')}</td>
                      <td style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => void handleAdminSign(op)}
                        >
                          Sign Admin Witness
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
                  ))}
                  {operations.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ color: '#64748b' }}>
                        No operations queued.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {tab === 'peers' ? (
        <div className="grid-2">
          <section className="card">
            <h2>Registered Peer Institutions</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>API URL</th>
                  </tr>
                </thead>
                <tbody>
                  {peers.map((p) => (
                    <tr key={p.institution_id}>
                      <td className="mono">{p.institution_id}</td>
                      <td>{p.institution_name}</td>
                      <td className="mono">{p.api_url}</td>
                    </tr>
                  ))}
                  {peers.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ color: '#64748b' }}>
                        Using environment peer URLs (POLICE_A_API_URL / POLICE_B_API_URL / GAD_API_URL).
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card">
            <h2>Register / Update Peer URL (e.g., GAD)</h2>
            <form className="form-grid" onSubmit={(e) => void handleSavePeer(e)}>
              <div className="field">
                <label htmlFor="pId">Institution ID *</label>
                <input
                  id="pId"
                  required
                  value={peerId}
                  onChange={(e) => setPeerId(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="pName">Institution Name *</label>
                <input
                  id="pName"
                  required
                  value={peerName}
                  onChange={(e) => setPeerName(e.target.value)}
                />
              </div>
              <div className="field full">
                <label htmlFor="pUrl">Render API Base URL *</label>
                <input
                  id="pUrl"
                  required
                  placeholder="https://evitrace-gad.onrender.com"
                  value={peerUrl}
                  onChange={(e) => setPeerUrl(e.target.value)}
                />
              </div>
              <div className="field full">
                <label htmlFor="pKey">Inter-Institution API Key (Optional)</label>
                <input
                  id="pKey"
                  value={peerApiKey}
                  onChange={(e) => setPeerApiKey(e.target.value)}
                />
              </div>
              <div className="field full">
                <button type="submit" className="btn btn-primary">
                  Save Peer Institution
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </div>
  );
}
