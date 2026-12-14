import {
  ArrowLeftRight,
  BellRing,
  Blocks,
  Building2,
  FileBarChart,
  Fingerprint,
  FolderSearch,
  GitBranch,
  LayoutDashboard,
  ScrollText,
  Users,
} from 'lucide-react'
import type { NavigationGroup } from '../../types/navigation'

export const navigationGroups: NavigationGroup[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
      { label: 'Institutions', to: '/institutions', icon: Building2 },
    ],
  },
  {
    label: 'Evidence and Audit',
    items: [
      { label: 'Evidence Tracking', to: '/evidence', icon: FolderSearch },
      { label: 'Chain of Custody Audit', to: '/custody-audit', icon: GitBranch },
      { label: 'Transfers', to: '/transfers', icon: ArrowLeftRight },
    ],
  },
  {
    label: 'Verification',
    items: [
      { label: 'Blockchain Monitoring', to: '/blockchain', icon: Blocks },
      { label: 'Digital Signatures', to: '/signatures', icon: Fingerprint },
      { label: 'Alerts', to: '/alerts', icon: BellRing },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Reports', to: '/reports', icon: FileBarChart },
      { label: 'User Management', to: '/users', icon: Users },
      { label: 'Audit Logs', to: '/audit-logs', icon: ScrollText },
    ],
  },
]
