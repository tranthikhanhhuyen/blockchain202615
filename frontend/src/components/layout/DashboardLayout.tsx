import React, { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Building2,
  Users,
  Package,
  ShieldAlert,
  Blocks,
  BarChart3,
  FileText,
  Settings,
  QrCode,
  Truck,
  RotateCcw,
  PlusCircle,
  LogOut,
  Wallet,
  ExternalLink,
  Menu,
  X
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useWallet } from "../../context/WalletContext";

const ADMIN_NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/admin/organizations", label: "Organizations", icon: Building2 },
  { to: "/admin/users", label: "User Management", icon: Users },
  { to: "/admin/products", label: "Products", icon: Package },
  { to: "/admin/counterfeit", label: "Counterfeit Detection", icon: ShieldAlert },
  { to: "/admin/explorer", label: "Blockchain Explorer", icon: Blocks },
  { to: "/admin/reports", label: "Reports & Analytics", icon: BarChart3 },
  { to: "/admin/audit-logs", label: "Audit Logs", icon: FileText },
  { to: "/admin/settings", label: "Settings", icon: Settings }
];

const MFG_NAV = [
  { to: "/manufacturer", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/manufacturer/profile", label: "Company Profile", icon: Building2 },
  { to: "/manufacturer/products", label: "Products", icon: Package },
  { to: "/manufacturer/register", label: "Register Product", icon: PlusCircle },
  { to: "/manufacturer/qr", label: "QR Management", icon: QrCode },
  { to: "/manufacturer/supply-chain", label: "Supply Chain", icon: Truck },
  { to: "/manufacturer/transactions", label: "Blockchain Transactions", icon: Blocks },
  { to: "/manufacturer/analytics", label: "Verification Analytics", icon: BarChart3 },
  { to: "/manufacturer/recalls", label: "Product Recalls", icon: RotateCcw },
  { to: "/manufacturer/settings", label: "Settings", icon: Settings }
];

export function DashboardLayout({ role }: { role: "ADMIN" | "MANUFACTURER" }) {
  const { user, logout } = useAuth();
  const { connectedAddress, connect, connecting, hasMetaMask } = useWallet();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = role === "ADMIN" ? ADMIN_NAV : MFG_NAV;

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white text-slate-700">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
        <Link to="/" className="flex items-center gap-2.5">
          <img
            src="/bclogo-mark.png"
            alt="TRUSTCHAIN Logo"
            className="w-8 h-8 object-contain shrink-0"
          />
          <div>
            <div className="text-sm font-bold tracking-wider text-navy-900 leading-none">
              TRUSTCHAIN
            </div>
            <div className="text-[10px] text-slate-500 uppercase tracking-wider mt-0.5">
              {role === "ADMIN" ? "Admin Console" : "Manufacturer Portal"}
            </div>
          </div>
        </Link>
        <button
          type="button"
          className="lg:hidden text-slate-400 hover:text-navy-900"
          onClick={() => setSidebarOpen(false)}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-blue-50 text-trust-blue font-semibold border border-blue-200/70"
                    : "text-slate-600 hover:text-navy-900 hover:bg-slate-100/80 border border-transparent"
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-2">
        <Link
          to="/verify"
          className="flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium text-slate-600 hover:text-navy-900 hover:bg-slate-100 transition-colors"
        >
          <span>Public Verification Portal</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
        <div className="px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-md">
          <div className="text-xs font-semibold text-navy-900 truncate">{user?.fullName}</div>
          <div className="text-[11px] text-slate-500 truncate">
            {user?.companyName || user?.email}
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F9FC]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 no-print">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-64 shrink-0">{sidebarContent}</div>
          <div className="flex-1 bg-navy-950/50" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-700 truncate">
              {role === "ADMIN"
                ? "TRUSTCHAIN Ecosystem Administration"
                : user?.companyName || "Manufacturer Workspace"}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {role === "MANUFACTURER" && (
              <button
                type="button"
                onClick={connect}
                disabled={connecting}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  connectedAddress
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                {connectedAddress
                  ? `MetaMask: ${connectedAddress.slice(0, 6)}…${connectedAddress.slice(-4)}`
                  : hasMetaMask
                  ? "Connect MetaMask"
                  : "MetaMask Not Installed"}
              </button>
            )}
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-100 text-[11px] font-mono text-slate-600">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Hardhat 31337
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
