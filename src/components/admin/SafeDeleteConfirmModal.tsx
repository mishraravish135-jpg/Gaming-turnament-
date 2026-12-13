import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ShieldAlert, Trash2, X } from 'lucide-react';

interface SafeDeleteConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (reason: string, permanentPhrase?: string) => Promise<void> | void;
  recordName: string;
  recordId: string;
  tournamentName?: string | null;
  playerOrTeamName?: string | null;
  recordTypeLabel: string;
}

export const SafeDeleteConfirmModal: React.FC<SafeDeleteConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  recordName,
  recordId,
  tournamentName,
  playerOrTeamName,
  recordTypeLabel,
}) => {
  const [deleteMode, setDeleteMode] = useState<'trash' | 'permanent'>('trash');
  const [reason, setReason] = useState('');
  const [confirmedCheckbox, setConfirmedCheckbox] = useState(false);
  const [confirmPhraseInput, setConfirmPhraseInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteMode === 'permanent') {
      if (!confirmedCheckbox || confirmPhraseInput.trim().toUpperCase() !== 'PERMANENTLY DELETE') {
        setErrorMsg('Please check the acknowledgement box and type PERMANENTLY DELETE exactly to confirm.');
        return;
      }
    }
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await onConfirm(
        reason.trim() || (deleteMode === 'permanent' ? 'Permanent deletion by Admin' : 'Moved to Trash by Admin'),
        deleteMode === 'permanent' ? 'PERMANENTLY DELETE' : undefined
      );
      setIsSubmitting(false);
      onClose();
    } catch (err) {
      setIsSubmitting(false);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fadeIn">
      <div className="w-full max-w-lg rounded-2xl border border-red-500/30 bg-slate-900 p-6 shadow-2xl shadow-red-950/40 text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center space-x-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/20 text-red-400">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">Safe Deletion & Archive</h3>
              <p className="text-xs text-slate-400">Manage record lifecycle securely</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleExecute} className="mt-5 space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-400">Record Type:</span>
              <span className="font-semibold text-red-400">{recordTypeLabel}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Record Name:</span>
              <span className="font-medium text-white truncate max-w-[260px]">{recordName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Record ID:</span>
              <span className="font-mono text-xs text-slate-300">{recordId}</span>
            </div>
            {tournamentName && (
              <div className="flex justify-between">
                <span className="text-slate-400">Tournament:</span>
                <span className="font-medium text-slate-200 truncate max-w-[260px]">{tournamentName}</span>
              </div>
            )}
            {playerOrTeamName && (
              <div className="flex justify-between">
                <span className="text-slate-400">Player/Squad:</span>
                <span className="font-medium text-slate-200 truncate max-w-[260px]">{playerOrTeamName}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setDeleteMode('trash')}
              className={`rounded-xl border p-3 text-left transition-all ${
                deleteMode === 'trash'
                  ? 'border-amber-500 bg-amber-500/10 text-amber-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <div className="font-bold text-sm">Move to Trash</div>
              <div className="text-[11px] opacity-80">Soft delete, can be restored later</div>
            </button>
            <button
              type="button"
              onClick={() => setDeleteMode('permanent')}
              className={`rounded-xl border p-3 text-left transition-all ${
                deleteMode === 'permanent'
                  ? 'border-red-500 bg-red-500/10 text-red-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:bg-slate-800'
              }`}
            >
              <div className="font-bold text-sm">Permanent Erase</div>
              <div className="text-[11px] opacity-80">Irreversible deletion (Owner / Sec 01)</div>
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Reason for Deletion / Archival (Optional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Duplicate test record or cancelled tournament..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {deleteMode === 'permanent' && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/20 p-4 space-y-3 animate-fadeIn">
              <div className="flex items-start space-x-2 text-red-400">
                <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
                <p className="text-xs">
                  Warning: Permanent erasure destroys the database record completely and leaves a tombstone audit record. This cannot be undone.
                </p>
              </div>
              <label className="flex items-center space-x-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmedCheckbox}
                  onChange={(e) => setConfirmedCheckbox(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-red-600 focus:ring-0"
                />
                <span>I understand this action is irreversible and authorized.</span>
              </label>
              <div>
                <label className="block text-xs text-slate-400 mb-1 font-mono">
                  Type &quot;PERMANENTLY DELETE&quot; to confirm:
                </label>
                <input
                  type="text"
                  value={confirmPhraseInput}
                  onChange={(e) => setConfirmPhraseInput(e.target.value)}
                  placeholder="PERMANENTLY DELETE"
                  className="w-full font-mono text-sm tracking-wider rounded-xl border border-red-500/50 bg-slate-950 px-3 py-2 text-white placeholder-slate-600 focus:outline-none"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-center space-x-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex justify-end space-x-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-lg transition-all ${
                deleteMode === 'permanent'
                  ? 'bg-red-600 hover:bg-red-500 shadow-red-900/40'
                  : 'bg-amber-600 hover:bg-amber-500 shadow-amber-900/40'
              } disabled:opacity-50`}
            >
              {isSubmitting ? 'Processing...' : deleteMode === 'permanent' ? 'Permanently Erase' : 'Move to Trash'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
