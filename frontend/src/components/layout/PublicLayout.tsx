import React, { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Menu, X, ArrowRight, LogOut } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

const navItems = [
  { to: "/", label: "Home", end: true },
  { to: "/verify", label: "Verify Product" },
  { to: "/how-it-works", label: "How It Works" },
  { to: "/traceability", label: "Product Traceability" },
  { to: "/report", label: "Report Counterfeit" },
  { to: "/about", label: "About TRUSTCHAIN" }
];

export function PublicLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const portalLink =
    user?.role === "ADMIN"
      ? "/admin"
      : user?.role === "MANUFACTURER"
      ? "/manufacturer"
      : user?.role === "CONSUMER"
      ? "/verify"
      : "/login";

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate("/login");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9FC]">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <img
              src="/bclogo-mark.png"
              alt="TRUSTCHAIN Logo"
              className="w-8 h-8 object-contain shrink-0"
            />
            <div className="whitespace-nowrap">
              <div className="text-sm font-bold tracking-wider text-navy-900 leading-none">
                TRUSTCHAIN
              </div>
              <div className="text-[9px] font-medium text-slate-500 tracking-wider mt-0.5">
                PRODUCT AUTHENTICATION
              </div>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1 min-w-0">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `px-2 xl:px-3 py-1.5 rounded-md text-xs xl:text-[13px] font-medium whitespace-nowrap transition-colors ${
                    isActive
                      ? "bg-navy-900/5 text-navy-900 font-semibold"
                      : "text-slate-600 hover:text-navy-900 hover:bg-slate-100/70"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden lg:flex items-center gap-2 shrink-0">
            {user ? (
              <>
                {user.role !== "CONSUMER" ? (
                  <Link
                    to={portalLink}
                    className="tc-btn-primary text-xs px-3 py-1.5 whitespace-nowrap"
                  >
                    <span className="xl:hidden">
                      {user.role === "ADMIN" ? "Admin" : "Console"}
                    </span>
                    <span className="hidden xl:inline">
                      {user.role === "ADMIN" ? "Admin Console" : "Manufacturer Portal"}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </Link>
                ) : (
                  <span className="text-xs font-medium text-slate-700 px-2 whitespace-nowrap">
                    {user.fullName}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="tc-btn-secondary text-xs px-2.5 py-1.5 whitespace-nowrap"
                  title="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <Link to="/login" className="tc-btn-primary text-xs px-3.5 py-1.5 whitespace-nowrap">
                Sign In
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </Link>
            )}
          </div>

          <button
            type="button"
            className="lg:hidden p-2 rounded-md text-slate-600 hover:bg-slate-100"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `block px-3 py-2 rounded-md text-sm font-medium ${
                    isActive ? "bg-navy-900/5 text-navy-900" : "text-slate-600"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              {user ? (
                <>
                  {user.role !== "CONSUMER" && (
                    <Link
                      to={portalLink}
                      onClick={() => setMobileOpen(false)}
                      className="tc-btn-primary w-full"
                    >
                      Open Console
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="tc-btn-secondary w-full"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out ({user.fullName})
                  </button>
                </>
              ) : (
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="tc-btn-primary w-full"
                >
                  Sign In
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-white text-slate-600 border-t border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-4 gap-8 text-xs">
          <div className="md:col-span-2 space-y-2.5">
            <div className="flex items-center gap-2.5 text-navy-900 font-bold tracking-wider text-sm">
              <img
                src="/bclogo-mark.png"
                alt="TRUSTCHAIN Logo"
                className="w-7 h-7 object-contain shrink-0"
              />
              TRUSTCHAIN
            </div>
            <p className="leading-relaxed max-w-md text-slate-600">
              Enterprise blockchain product authentication, cryptographic integrity proofs, supply
              chain provenance, and rule-based anti-counterfeiting intelligence for Cosmetics &amp;
              Skincare brands.
            </p>
            <p className="text-[11px] text-slate-400">
              Topic 11 Academic Platform — Blockchain Technology for Identifying Fake Products.
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-navy-900 font-semibold uppercase tracking-wider text-[11px]">
              Consumer Portal
            </div>
            <ul className="space-y-1.5">
              <li><Link to="/verify" className="hover:text-navy-900">Verify a Product</Link></li>
              <li><Link to="/traceability" className="hover:text-navy-900">Supply Chain Traceability</Link></li>
              <li><Link to="/report" className="hover:text-navy-900">Report Suspected Counterfeit</Link></li>
              <li><Link to="/how-it-works" className="hover:text-navy-900">How Verification Works</Link></li>
            </ul>
          </div>

          <div className="space-y-2">
            <div className="text-navy-900 font-semibold uppercase tracking-wider text-[11px]">
              Enterprise Access
            </div>
            <ul className="space-y-1.5">
              <li><Link to="/login" className="hover:text-navy-900">Manufacturer Portal</Link></li>
              <li><Link to="/login" className="hover:text-navy-900">Administrator Console</Link></li>
              <li><Link to="/about" className="hover:text-navy-900">Security &amp; Trust Architecture</Link></li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
