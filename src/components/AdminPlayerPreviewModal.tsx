import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ShieldAlert, Wallet, X, Award, RotateCcw, Plus, Minus, CheckCircle2 } from 'lucide-react';
import { formatINR } from '../lib/api';
import type { User, WalletAccount } from '../types';

interface AdminPlayerPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  adminUser: User;
}

export function AdminPlayerPreviewModal({ isOpen, onClose, adminUser }: AdminPlayerPreviewModalProps) {
  const [simBalance, setSimBalance] = useState<number>(5000);
  const [customInput, setCustomInput] = useState('5000');
  const [activeTab, setActiveTab] = useState<'overview' | 'wallet' | 'teams' | 'notifications' | 'support'>('overview');
  const [simTransactions, setSimTransactions] = useState([
    {
      id: 'tx-demo-1',
      type: 'ADMIN_CREDIT',
      description: 'Admin Simulation Sandbox Credit',
      amount: 5000,
      balanceAfter: 5000,
      referenceId: 'SIM-REF-001',
      createdAt: new Date().toISOString(),
      status: 'Completed',
    },
  ]);

  if (!isOpen) return null;

  const handleSetBalance = (val: number) => {
    const newBal = Math.max(0, val);
    setSimBalance(newBal);
    setCustomInput(String(newBal));
    setSimTransactions((prev) => [
      {
        id: `tx-sim-${Date.now()}`,
        type: 'OWNER_ADJUSTMENT',
        description: `Admin Preview Simulation Balance Set to ${formatINR(newBal)}`,
        amount: newBal - (prev[0]?.balanceAfter || 0),
        balanceAfter: newBal,
        referenceId: `SIM-SET-${Date.now().toString().slice(-4)}`,
        createdAt: new Date().toISOString(),
        status: 'Completed',
      },
      ...prev,
    ]);
  };

  const handleAddBalance = (delta: number) => {
    handleSetBalance(simBalance + delta);
  };

  const demoUser = {
    id: 'DEMO_PLAYER_UID_SIMULATION_999',
    booyahId: 'BOOYAH-PREVIEW-999',
    ffUid: '999888777',
    ign: 'AdminSimulator99',
    email: 'preview.sandbox@booyaharena.gg',
    role: 'player',
    walletId: 'WAL-PREVIEW-999',
    walletBalance: simBalance,
    pointsBalance: 1250,
    status: 'active',
    createdAt: new Date().toISOString(),
    stats: {
      matchesPlayed: 14,
      wins: 5,
      kills: 42,
      totalPoints: 2150,
      mvpCount: 1,
    },
  } as User;

  const demoWallet = {
    userId: demoUser.id,
    walletId: 'WAL-PREVIEW-999',
    booyahId: 'BOOYAH-PREVIEW-999',
    currency: 'INR',
    availableBalance: simBalance,
    reservedEntryBalance: 0,
    pendingWithdrawalBalance: 0,
    securityHoldAmount: 0,
    totalVerifiedWinning: 2500,
    totalAdminFunding: simBalance,
    securityStatus: 'ACTIVE',
    createdAt: new Date().toISOString(),
  } as WalletAccount;

  return createPortal(
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[94vh] overflow-y-auto rounded-2xl border border-[#00D4FF]/40 bg-[#06070B] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Simulation Banner Header */}
        <div className="bg-gradient-to-r from-amber-500/20 via-[#0D1017] to-amber-500/20 px-4 sm:px-6 py-3 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-amber-500/10 border border-amber-500/40 flex items-center justify-center text-amber-300">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-amber-300">
                ADMIN PLAYER PREVIEW – SIMULATION MODE
              </p>
              <p className="text-[11px] text-slate-400">
                Isolated sandbox for admin inspection. Real player financial ledger &amp; wallets are completely unaffected.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-bold text-slate-200 bg-white/10 hover:bg-white/20 rounded-md border border-white/20"
            >
              Exit Preview
            </button>
          </div>
        </div>

        {/* Admin Preview Balance Control Toolbar */}
        <div className="bg-[#0D1017] border-b border-white/[0.08] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#00D4FF]" />
            <span className="text-xs font-semibold text-white">Admin Simulated Balance Control:</span>
            <span className="font-mono text-sm font-extrabold text-emerald-400 tabular-nums">
              {formatINR(simBalance)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSetBalance(0)}
              className="px-2.5 py-1 rounded bg-red-500/15 border border-red-500/30 text-red-300 text-[11px] font-semibold hover:bg-red-500/25"
            >
              Set ₹0
            </button>
            <button
              type="button"
              onClick={() => handleAddBalance(500)}
              className="px-2.5 py-1 rounded bg-[#00D4FF]/15 border border-[#00D4FF]/30 text-[#00D4FF] text-[11px] font-semibold hover:bg-[#00D4FF]/25"
            >
              + ₹500
            </button>
            <button
              type="button"
              onClick={() => handleAddBalance(1000)}
              className="px-2.5 py-1 rounded bg-[#00D4FF]/15 border border-[#00D4FF]/30 text-[#00D4FF] text-[11px] font-semibold hover:bg-[#00D4FF]/25"
            >
              + ₹1,000
            </button>
            <button
              type="button"
              onClick={() => handleAddBalance(5000)}
              className="px-2.5 py-1 rounded bg-[#A855F7]/15 border border-[#A855F7]/30 text-[#A855F7] text-[11px] font-semibold hover:bg-[#A855F7]/25"
            >
              + ₹5,000
            </button>
            <div className="flex items-center gap-1">
              <input
                type="number"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder="Custom ₹"
                className="w-24 rounded border border-white/20 bg-[#06070B] px-2 py-1 text-xs font-mono text-white"
              />
              <button
                type="button"
                onClick={() => handleSetBalance(Number(customInput) || 0)}
                className="px-3 py-1 rounded bg-emerald-500 text-[#06070B] text-xs font-bold"
              >
                Apply
              </button>
            </div>
          </div>
        </div>

        {/* Simulated Player Dashboard Body */}
        <div className="p-4 sm:p-6 space-y-6 bg-[#06070B] text-slate-100 flex-1">
          {/* Simulated Profile Strip */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-[#00D4FF] to-[#A855F7] flex items-center justify-center font-bold text-[#06070B] text-lg">
                AS
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">{demoUser.ign}</h3>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-[#00D4FF]/15 text-[#00D4FF] border border-[#00D4FF]/30">
                    SIMULATION PLAYER
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                  Booyah UID: <strong className="text-white">{demoUser.booyahId}</strong> · Wallet ID: <strong className="text-[#A855F7]">{demoWallet.walletId}</strong> · FF UID: <strong className="text-white">{demoUser.ffUid}</strong>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 text-center font-mono">
              <div className="bg-[#06070B] px-3 py-2 rounded border border-white/10">
                <p className="text-[10px] text-slate-400">Matches</p>
                <p className="text-sm font-bold text-white">{demoUser.stats.matchesPlayed}</p>
              </div>
              <div className="bg-[#06070B] px-3 py-2 rounded border border-white/10">
                <p className="text-[10px] text-slate-400">Wins</p>
                <p className="text-sm font-bold text-emerald-400">{demoUser.stats.wins}</p>
              </div>
              <div className="bg-[#06070B] px-3 py-2 rounded border border-white/10">
                <p className="text-[10px] text-slate-400">Kills</p>
                <p className="text-sm font-bold text-[#00D4FF]">{demoUser.stats.kills}</p>
              </div>
            </div>
          </div>

          {/* Simulation Navigation Tabs */}
          <div className="w-full max-w-full overflow-x-auto flex items-center gap-1 p-1 bg-[#0D1017] rounded-lg border border-white/[0.08] lg:w-fit">
            {[
              { id: 'overview', label: 'My Tournaments & Matches' },
              { id: 'wallet', label: `Wallet (${formatINR(simBalance)})` },
              { id: 'teams', label: 'Squads (1)' },
              { id: 'notifications', label: 'Notifications (2)' },
              { id: 'support', label: 'Support & Disputes' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as typeof activeTab)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  activeTab === t.id ? 'bg-[#00D4FF] text-[#06070B]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB: WALLET */}
          {activeTab === 'wallet' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-xl border border-emerald-500/30 bg-[#0D1017] p-4">
                  <p className="text-[11px] font-mono text-slate-400">Available Balance</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-white tabular-nums">
                    {formatINR(simBalance)}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-500">Simulated Sandbox Currency</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0D1017] p-4">
                  <p className="text-[11px] font-mono text-slate-400">Reserved Entry Fees</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-[#00D4FF] tabular-nums">₹0</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0D1017] p-4">
                  <p className="text-[11px] font-mono text-slate-400">Pending Withdrawals</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-[#A855F7] tabular-nums">₹0</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0D1017] p-4">
                  <p className="text-[11px] font-mono text-slate-400">Verified Winnings</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-amber-300 tabular-nums">₹2,500</p>
                </div>
              </div>

              {/* Simulated Transaction Ledger */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.08] bg-[#090B10] flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-white">Simulated Wallet Ledger &amp; Admin Adjustments</h3>
                  <span className="font-mono text-[11px] text-[#00D4FF]">{simTransactions.length} entry(s)</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-slate-400">
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Description</th>
                        <th className="py-3 px-4">Amount Delta</th>
                        <th className="py-3 px-4 text-right">Balance After</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05]">
                      {simTransactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-3 px-4 font-mono font-bold text-[#00D4FF]">{tx.type}</td>
                          <td className="py-3 px-4">
                            <p className="text-white">{tx.description}</p>
                            <p className="text-[10px] font-mono text-slate-500">Ref: {tx.referenceId}</p>
                          </td>
                          <td className={`py-3 px-4 font-mono font-bold ${tx.amount >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                            {tx.amount >= 0 ? `+${formatINR(tx.amount)}` : formatINR(tx.amount)}
                          </td>
                          <td className="py-3 px-4 font-mono text-right text-white font-bold">
                            {formatINR(tx.balanceAfter)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB: OVERVIEW / TOURNAMENTS */}
          {activeTab === 'overview' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5 text-center space-y-2">
                <p className="text-sm font-bold text-white">Simulation Tournament &amp; Match Lobby</p>
                <p className="text-xs text-slate-400 max-w-lg mx-auto">
                  In simulation mode, you can inspect how tournament card layouts, registration buttons, room credentials, and match scorecards render for regular players.
                </p>
                <div className="pt-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 text-xs font-mono font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Free Fire MAX Free &amp; Paid Tournaments Fully Operational in Sandbox</span>
                  </span>
                </div>
              </div>
            </div>
          )}

          {activeTab !== 'wallet' && activeTab !== 'overview' && (
            <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-10 text-center text-slate-400 text-xs">
              Simulated {activeTab} view is active. No real player records are impacted.
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
