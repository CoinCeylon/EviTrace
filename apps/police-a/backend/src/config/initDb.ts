import crypto from 'node:crypto';
import { query } from './db.js';

function hashSeedPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export async function initDb(): Promise<void> {
  await query(`
    CREATE TABLE IF NOT EXISTS evidence (
      evidence_id VARCHAR(64) PRIMARY KEY,
      case_id VARCHAR(64) NOT NULL,
      description TEXT NOT NULL,
      evidence_type VARCHAR(100) NOT NULL,
      collection_date TIMESTAMPTZ,
      location VARCHAR(255),
      collecting_officer VARCHAR(150),
      condition VARCHAR(150),
      seal_ref VARCHAR(100),
      file_path TEXT,
      file_hash VARCHAR(64),
      current_status VARCHAR(50) NOT NULL DEFAULT 'REGISTERED',
      policy_id VARCHAR(64),
      asset_name VARCHAR(128),
      asset_unit VARCHAR(192),
      evidence_commitment VARCHAR(64),
      case_link_commitment VARCHAR(64),
      current_state_tx_id VARCHAR(128),
      current_state_output_index INTEGER,
      current_version BIGINT,
      on_chain_custodian VARCHAR(64),
      pending_recipient VARCHAR(64),
      verification_status VARCHAR(32) NOT NULL DEFAULT 'OFF_CHAIN_ONLY',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    ALTER TABLE evidence
      ADD COLUMN IF NOT EXISTS policy_id VARCHAR(64),
      ADD COLUMN IF NOT EXISTS asset_name VARCHAR(128),
      ADD COLUMN IF NOT EXISTS asset_unit VARCHAR(192),
      ADD COLUMN IF NOT EXISTS evidence_commitment VARCHAR(64),
      ADD COLUMN IF NOT EXISTS case_link_commitment VARCHAR(64),
      ADD COLUMN IF NOT EXISTS current_state_tx_id VARCHAR(128),
      ADD COLUMN IF NOT EXISTS current_state_output_index INTEGER,
      ADD COLUMN IF NOT EXISTS current_version BIGINT,
      ADD COLUMN IF NOT EXISTS on_chain_custodian VARCHAR(64),
      ADD COLUMN IF NOT EXISTS pending_recipient VARCHAR(64),
      ADD COLUMN IF NOT EXISTS verification_status VARCHAR(32) NOT NULL DEFAULT 'OFF_CHAIN_ONLY';
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS events (
      event_id VARCHAR(64) PRIMARY KEY,
      evidence_id VARCHAR(64) NOT NULL REFERENCES evidence(evidence_id) ON DELETE CASCADE,
      event_type VARCHAR(64) NOT NULL,
      from_institution VARCHAR(64) NOT NULL,
      to_institution VARCHAR(64),
      officer_name VARCHAR(64),
      recorded_condition VARCHAR(150),
      event_timestamp TIMESTAMPTZ NOT NULL,
      event_hash VARCHAR(64) NOT NULL,
      signature TEXT NOT NULL,
      tx_id VARCHAR(128),
      tx_status VARCHAR(20) NOT NULL DEFAULT 'Pending'
        CHECK (tx_status IN ('Pending', 'Submitted', 'Confirmed', 'Failed')),
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS institutions (
      institution_id VARCHAR(64) PRIMARY KEY,
      institution_name VARCHAR(150) NOT NULL,
      api_url TEXT NOT NULL,
      api_key VARCHAR(128),
      public_key TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    ALTER TABLE institutions
      ADD COLUMN IF NOT EXISTS api_key VARCHAR(128);
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS examination_reports (
      report_id VARCHAR(64) PRIMARY KEY,
      evidence_id VARCHAR(64) NOT NULL REFERENCES evidence(evidence_id) ON DELETE CASCADE,
      gad_institution_id VARCHAR(64) NOT NULL,
      examiner_id VARCHAR(128),
      examiner_name VARCHAR(150),
      report_summary TEXT,
      report_file_hash VARCHAR(64) NOT NULL,
      report_commitment VARCHAR(64),
      salt VARCHAR(64),
      tx_id VARCHAR(128),
      tx_status VARCHAR(20) NOT NULL DEFAULT 'Pending',
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS commitment_openings (
      opening_id VARCHAR(64) PRIMARY KEY,
      evidence_id VARCHAR(64) NOT NULL REFERENCES evidence(evidence_id) ON DELETE CASCADE,
      event_id VARCHAR(64) REFERENCES events(event_id) ON DELETE SET NULL,
      commitment_type VARCHAR(32) NOT NULL,
      protocol_version VARCHAR(32) NOT NULL DEFAULT 'v1',
      canonical_payload JSONB NOT NULL,
      salt VARCHAR(64) NOT NULL,
      commitment VARCHAR(64) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS transaction_operations (
      operation_id VARCHAR(64) PRIMARY KEY,
      operation_type VARCHAR(40) NOT NULL,
      evidence_id VARCHAR(64) REFERENCES evidence(evidence_id) ON DELETE CASCADE,
      event_id VARCHAR(64) REFERENCES events(event_id) ON DELETE SET NULL,
      unsigned_tx_cbor TEXT NOT NULL,
      signed_tx_cbor TEXT,
      expected_tx_id VARCHAR(128) NOT NULL,
      submitted_tx_id VARCHAR(128),
      required_signers JSONB NOT NULL,
      collected_signatures JSONB NOT NULL DEFAULT '{}'::jsonb,
      expected_state JSONB,
      status VARCHAR(32) NOT NULL DEFAULT 'AWAITING_SIGNATURES'
        CHECK (status IN (
          'AWAITING_SIGNATURES',
          'READY_FOR_SUBMISSION',
          'SUBMITTED',
          'CONFIRMED',
          'VERIFIED',
          'RECONCILIATION_REQUIRED',
          'FAILED'
        )),
      last_error TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS utxo_reservations (
      tx_hash VARCHAR(64) NOT NULL,
      output_index INTEGER NOT NULL,
      operation_id VARCHAR(64) NOT NULL REFERENCES transaction_operations(operation_id) ON DELETE CASCADE,
      purpose VARCHAR(32) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'CONSUMED', 'RELEASED')),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (tx_hash, output_index)
    );
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS station_users (
      user_id VARCHAR(64) PRIMARY KEY,
      username VARCHAR(64) UNIQUE NOT NULL,
      full_name VARCHAR(150) NOT NULL,
      role VARCHAR(32) NOT NULL
        CHECK (role IN ('ADMIN', 'SUPERVISOR', 'OFFICER', 'TREASURY')),
      password_hash TEXT NOT NULL,
      bound_key_hash VARCHAR(64),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  const instId = (process.env.INSTITUTION_ID || 'POLICE_A').toUpperCase();
  const isPoliceB = instId === 'POLICE_B';

  const seedUsers = isPoliceB
    ? [
        {
          userId: 'USR-PB-ADMIN',
          username: 'admin',
          fullName: 'Chief Admin Jayawardena (Police B)',
          role: 'ADMIN',
          password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@2026',
          boundKeyHash: '697c41a12fd544940ac5955304031cc0d2da6693a97021de7ffe58e7',
        },
        {
          userId: 'USR-PB-SUP',
          username: 'supervisor',
          fullName: 'ASP Wickramasinghe (Police B)',
          role: 'SUPERVISOR',
          password: process.env.DEFAULT_SUPERVISOR_PASSWORD || 'Supervisor@2026',
          boundKeyHash: '4f6ec893be619364ecd8aec061813f8a306b3bf42e17e19692f1ea77',
        },
        {
          userId: 'USR-PB-OFF',
          username: 'officer',
          fullName: 'Sergeant Perera (Police B)',
          role: 'OFFICER',
          password: process.env.DEFAULT_OFFICER_PASSWORD || 'Officer@2026',
          boundKeyHash: '31388315b5a74822fece0f600664907592f936206db77cdf53cc12a3',
        },
        {
          userId: 'USR-PB-TRS',
          username: 'treasury',
          fullName: 'Treasury Officer Karunaratne (Police B)',
          role: 'TREASURY',
          password: process.env.DEFAULT_TREASURY_PASSWORD || 'Treasury@2026',
          boundKeyHash: '0598d1acc6cbb41e0fa9b302cf01b1b64221ec2671f6c7f9eecd664b',
        },
      ]
    : [
        {
          userId: 'USR-PA-ADMIN',
          username: 'admin',
          fullName: 'Chief Admin Senanayake (Police A)',
          role: 'ADMIN',
          password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@2026',
          boundKeyHash: '3a0822c2c8d438d5547bb702bba9f982392a7fd0cf07429dff8f0936',
        },
        {
          userId: 'USR-PA-SUP',
          username: 'supervisor',
          fullName: 'ASP Bandara (Police A)',
          role: 'SUPERVISOR',
          password: process.env.DEFAULT_SUPERVISOR_PASSWORD || 'Supervisor@2026',
          boundKeyHash: 'd5d5615399532205cd944f6254b67cfd15f61ec22f91e84d59a69de8',
        },
        {
          userId: 'USR-PA-OFF',
          username: 'officer',
          fullName: 'Inspector Silva (Police A)',
          role: 'OFFICER',
          password: process.env.DEFAULT_OFFICER_PASSWORD || 'Officer@2026',
          boundKeyHash: '1675e5349a3cdac62ff481b5e269fda36b70622ac582bf5e8c102daf',
        },
        {
          userId: 'USR-PA-TRS',
          username: 'treasury',
          fullName: 'Treasury Officer Dias (Police A)',
          role: 'TREASURY',
          password: process.env.DEFAULT_TREASURY_PASSWORD || 'Treasury@2026',
          boundKeyHash: '7df9fa18b9112c66051411d043ea1e7de0e7ee0a3df3fa8826d292ac',
        },
      ];

  for (const u of seedUsers) {
    await query(
      `INSERT INTO station_users (user_id, username, full_name, role, password_hash, bound_key_hash)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (username) DO NOTHING`,
      [u.userId, u.username, u.fullName, u.role, hashSeedPassword(u.password), u.boundKeyHash]
    );
  }

  console.log(`[${process.env.INSTITUTION_ID}] Database tables & station users verified/created.`);
}
