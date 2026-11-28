import {
} from 'lucide-react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../../components/layout/AppLayout'
import { LoginPage } from '../../features/auth/LoginPage'
import { DashboardPage } from '../../features/dashboard/DashboardPage'
import { NotFoundPage } from '../../features/shared/NotFoundPage'
import { InstitutionsPage } from '../../features/institutions/InstitutionsPage'
import { InstitutionDetailPage } from '../../features/institutions/InstitutionDetailPage'
import { EvidencePage } from '../../features/evidence/EvidencePage'
import { EvidenceDetailPage } from '../../features/evidence/EvidenceDetailPage'
import { CustodyAuditPage } from '../../features/custody/CustodyAuditPage'
import { TransfersPage } from '../../features/transfers/TransfersPage'
import { TransferDetailPage } from '../../features/transfers/TransferDetailPage'
import { SignaturesPage } from '../../features/signatures/SignaturesPage'
import { BlockchainPage } from '../../features/blockchain/BlockchainPage'
import { AlertsPage } from '../../features/alerts/AlertsPage'
import { AlertDetailPage } from '../../features/alerts/AlertDetailPage'
import { ReportsPage } from '../../features/reports/ReportsPage'
import { UsersPage } from '../../features/users/UsersPage'
import { AuditLogsPage } from '../../features/audit/AuditLogsPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<AppLayout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route
          path="/institutions"
          element={<InstitutionsPage />}
        />
        <Route path="/institutions/:institutionId" element={<InstitutionDetailPage />} />
        <Route
          path="/evidence"
          element={<EvidencePage />}
        />
        <Route path="/evidence/:evidenceId" element={<EvidenceDetailPage />} />
        <Route
          path="/custody-audit"
          element={<CustodyAuditPage />}
        />
        <Route
          path="/transfers"
          element={<TransfersPage />}
        />
        <Route path="/transfers/:transferId" element={<TransferDetailPage />} />
        <Route
          path="/blockchain"
          element={<BlockchainPage />}
        />
        <Route
          path="/signatures"
          element={<SignaturesPage />}
        />
        <Route
          path="/alerts"
          element={<AlertsPage />}
        />
        <Route path="/alerts/:alertId" element={<AlertDetailPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/audit-logs" element={<AuditLogsPage />} />
        <Route
          path="/reports"
          element={<ReportsPage />}
        />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
