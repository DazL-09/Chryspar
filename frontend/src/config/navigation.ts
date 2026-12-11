import {
  LayoutDashboard,
  ShoppingBag,
  Clock,
  AlertTriangle,
  Package,
  Tags,
  BarChart3,
  ShieldCheck,
  Users,
  Store,
  Percent,
  LucideIcon,
} from 'lucide-react';

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
}

export interface NavGroup {
  groupName: string;
  items: NavItem[];
}

export const SIDEBAR_NAV_GROUPS: NavGroup[] = [
  {
    groupName: 'IKHTISAR',
    items: [
      { name: 'Dashboard', href: '/', icon: LayoutDashboard },
    ],
  },
  {
    groupName: 'OPERASIONAL KASIR',
    items: [
      { name: 'Daftar Pesanan', href: '/orders', icon: ShoppingBag },
      { name: 'Rekonsiliasi Shift', href: '/shifts', icon: Clock },
    ],
  },
  {
    groupName: 'KATALOG & INVENTORI',
    items: [
      { name: 'Produk', href: '/products', icon: Package },
      { name: 'Kategori', href: '/categories', icon: Tags },
      { name: 'Review Stok Minus', href: '/needs-review', icon: AlertTriangle },
    ],
  },
  {
    groupName: 'LAPORAN & AUDIT',
    items: [
      { name: 'Laporan Penjualan', href: '/reports', icon: BarChart3 },
      { name: 'Log Audit Sistem', href: '/audit-logs', icon: ShieldCheck },
    ],
  },
  {
    groupName: 'PENGATURAN',
    items: [
      { name: 'Staf & Kasir', href: '/staff', icon: Users },
      { name: 'Profil Toko & Struk', href: '/stores', icon: Store },
      { name: 'Pajak & Biaya', href: '/taxes', icon: Percent },
    ],
  },
];
