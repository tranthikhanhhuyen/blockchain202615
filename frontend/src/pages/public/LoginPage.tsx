import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Lock, Building2, UserPlus, Loader2, CheckCircle2, Info } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest } from "../../lib/api";

export function LoginPage() {
  const { login, registerConsumer } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextParam = searchParams.get("next");

  const [tab, setTab] = useState<"login" | "consumer" | "manufacturer">("login");

  // Sign in state (never embed passwords in frontend code)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Consumer Registration state
  const [consumerForm, setConsumerForm] = useState({
    fullName: "",
    email: "",
    password: ""
  });

  // Manufacturer Onboarding Request state
  const [regForm, setRegForm] = useState({
    fullName: "",
    email: "",
    password: "",
    companyName: "",
    businessRegistrationNumber: "",
    countryOfOrigin: "",
    address: "",
    contactPhone: "",
    website: "",
    walletAddress: ""
  });
  const [regSuccess, setRegSuccess] = useState<string | null>(null);

  const redirectAfterAuth = (role: "ADMIN" | "MANUFACTURER" | "CONSUMER") => {
    if (nextParam && nextParam.startsWith("/")) {
      navigate(nextParam, { replace: true });
      return;
    }
    if (role === "ADMIN") navigate("/admin", { replace: true });
    else if (role === "MANUFACTURER") navigate("/manufacturer", { replace: true });
    else navigate("/verify", { replace: true });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const user = await login(email.trim(), password);
      redirectAfterAuth(user.role);
    } catch (err: any) {
      setError(err?.message || "Invalid credentials");
    } finally {
      setLoading(false);
    }
  };

  const handleConsumerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const user = await registerConsumer(
        consumerForm.fullName.trim(),
        consumerForm.email.trim(),
        consumerForm.password
      );
      redirectAfterAuth(user.role);
    } catch (err: any) {
      setError(err?.message || "Unable to create consumer account");
    } finally {
      setLoading(false);
    }
  };

  const handleManufacturerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setRegSuccess(null);
    try {
      const res = await apiRequest("/auth/register-manufacturer", {
        method: "POST",
        body: JSON.stringify(regForm)
      });
      setRegSuccess(res.message);
    } catch (err: any) {
      setError(err?.message || "Registration request failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <div className="text-center mb-6">
        <div className="inline-block bg-white border border-slate-200 rounded-lg px-5 py-3 shadow-sm mb-3">
          <img
            src="/bclogo.jpg"
            alt="TRUSTCHAIN Logo"
            className="h-24 w-auto object-contain mx-auto"
          />
        </div>
        <h1 className="text-xl font-bold text-navy-900">TRUSTCHAIN Account Access</h1>
        <p className="text-xs text-slate-600 mt-1">
          Sign in as a Consumer, Manufacturer, or Administrator to verify products or manage the
          registry
        </p>
      </div>

      {nextParam && nextParam.startsWith("/verify") && (
        <div className="mb-4 p-3 rounded-md bg-blue-50 border border-blue-200 text-xs text-navy-900 flex items-start gap-2">
          <Info className="w-4 h-4 text-trust-blue shrink-0 mt-0.5" />
          <span>
            Please sign in (or create a free Consumer account) to authenticate products on
            TRUSTCHAIN.
          </span>
        </div>
      )}

      <div className="tc-card overflow-hidden">
        <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setTab("login");
              setError(null);
            }}
            className={`py-3 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              tab === "login"
                ? "border-navy-900 text-navy-900 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("consumer");
              setError(null);
            }}
            className={`py-3 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              tab === "consumer"
                ? "border-navy-900 text-navy-900 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Consumer Sign Up
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("manufacturer");
              setError(null);
            }}
            className={`py-3 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
              tab === "manufacturer"
                ? "border-navy-900 text-navy-900 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Manufacturer
          </button>
        </div>

        <div className="p-6">
          {error && (
            <div className="mb-4 p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}

          {tab === "login" ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="tc-label">Email Address</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.example"
                  className="tc-input"
                />
              </div>

              <div>
                <label className="tc-label">Password</label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="tc-input"
                />
              </div>

              <button type="submit" disabled={loading} className="tc-btn-primary w-full py-2.5">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {loading ? "Signing In..." : "Sign In"}
              </button>

              <p className="text-[11px] text-slate-500 text-center pt-2 border-t border-slate-100">
                Demo account credentials (Admin, Manufacturer, Consumer) are documented in the
                project README and configured via server environment variables.
              </p>
            </form>
          ) : tab === "consumer" ? (
            <form onSubmit={handleConsumerRegister} className="space-y-4">
              <div>
                <label className="tc-label">Full Name *</label>
                <input
                  type="text"
                  required
                  value={consumerForm.fullName}
                  onChange={(e) => setConsumerForm({ ...consumerForm, fullName: e.target.value })}
                  placeholder="Your full name"
                  className="tc-input"
                />
              </div>
              <div>
                <label className="tc-label">Email Address *</label>
                <input
                  type="email"
                  required
                  value={consumerForm.email}
                  onChange={(e) => setConsumerForm({ ...consumerForm, email: e.target.value })}
                  placeholder="you@example.com"
                  className="tc-input"
                />
              </div>
              <div>
                <label className="tc-label">Password (min 8 chars) *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={consumerForm.password}
                  onChange={(e) => setConsumerForm({ ...consumerForm, password: e.target.value })}
                  placeholder="Create a secure password"
                  className="tc-input"
                />
              </div>
              <button type="submit" disabled={loading} className="tc-btn-primary w-full py-2.5">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Create Consumer Account &amp; Verify
              </button>
            </form>
          ) : regSuccess ? (
            <div className="space-y-4">
              <div className="p-4 rounded bg-emerald-50 border border-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-900 leading-relaxed">{regSuccess}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  setRegSuccess(null);
                }}
                className="tc-btn-primary w-full"
              >
                Return to Sign In
              </button>
            </div>
          ) : (
            <form onSubmit={handleManufacturerRegister} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="tc-label">Representative Name *</label>
                  <input
                    type="text"
                    required
                    value={regForm.fullName}
                    onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                    className="tc-input"
                  />
                </div>
                <div>
                  <label className="tc-label">Corporate Email *</label>
                  <input
                    type="email"
                    required
                    value={regForm.email}
                    onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                    className="tc-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="tc-label">Company Name *</label>
                  <input
                    type="text"
                    required
                    value={regForm.companyName}
                    onChange={(e) => setRegForm({ ...regForm, companyName: e.target.value })}
                    className="tc-input"
                  />
                </div>
                <div>
                  <label className="tc-label">Business Reg. Number *</label>
                  <input
                    type="text"
                    required
                    value={regForm.businessRegistrationNumber}
                    onChange={(e) =>
                      setRegForm({ ...regForm, businessRegistrationNumber: e.target.value })
                    }
                    className="tc-input font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="tc-label">Country of Origin *</label>
                  <input
                    type="text"
                    required
                    value={regForm.countryOfOrigin}
                    onChange={(e) => setRegForm({ ...regForm, countryOfOrigin: e.target.value })}
                    className="tc-input"
                  />
                </div>
                <div>
                  <label className="tc-label">Contact Phone *</label>
                  <input
                    type="text"
                    required
                    value={regForm.contactPhone}
                    onChange={(e) => setRegForm({ ...regForm, contactPhone: e.target.value })}
                    className="tc-input"
                  />
                </div>
              </div>

              <div>
                <label className="tc-label">Registered Business Address *</label>
                <input
                  type="text"
                  required
                  value={regForm.address}
                  onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
                  className="tc-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="tc-label">Account Password (min 8 chars) *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={regForm.password}
                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                    className="tc-input"
                  />
                </div>
                <div>
                  <label className="tc-label">Ethereum Wallet (Optional)</label>
                  <input
                    type="text"
                    placeholder="0x..."
                    value={regForm.walletAddress}
                    onChange={(e) => setRegForm({ ...regForm, walletAddress: e.target.value })}
                    className="tc-input font-mono text-xs"
                  />
                </div>
              </div>

              <button type="submit" disabled={loading} className="tc-btn-primary w-full py-2.5">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Submit Manufacturer Onboarding Request
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
