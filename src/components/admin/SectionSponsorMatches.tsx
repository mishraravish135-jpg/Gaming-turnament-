import React, { useState } from 'react';
import { ExternalLink, Instagram, Plus, Radio, Star, Trash2, Upload, Youtube } from 'lucide-react';
import { adminApiFetch, formatDateTime } from '../../lib/api';
import {
  deleteSponsorMatchFromFirestore,
  syncSponsorMatchToFirestore,
} from '../../lib/firebase';
import { uploadAdminMedia } from '../../lib/firebaseStorage';
import type { SponsorMatch, SponsorType } from '../../types';
import { toDatetimeLocalValue, type AdminOverviewData } from './adminTypes';

interface SectionSponsorProps {
  data: AdminOverviewData;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

export function SectionSponsorMatches({ data, onNotify, onError }: SectionSponsorProps) {
  const sponsorMatches = data.sponsorMatches || [];

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [sponsorName, setSponsorName] = useState('');
  const [sponsorType, setSponsorType] = useState<SponsorType>('Guild');
  const [sponsorHandle, setSponsorHandle] = useState('');
  const [sponsorDescription, setSponsorDescription] = useState('');
  const [sponsorLogoUrl, setSponsorLogoUrl] = useState(
    '/src/assets/images/trophy_booyah_championship_1795014633810.jpg'
  );
  const [bannerLabel, setBannerLabel] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [youtubeLiveUrl, setYoutubeLiveUrl] = useState('');
  const [isLive, setIsLive] = useState(false);
  const [attachedTournamentId, setAttachedTournamentId] = useState('');
  const [scheduledAt, setScheduledAt] = useState(
    toDatetimeLocalValue(new Date(Date.now() + 24 * 3600 * 1000).toISOString())
  );
  const [prizeInfo, setPrizeInfo] = useState('');
  const [published, setPublished] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setSponsorName('');
    setSponsorType('Guild');
    setSponsorHandle('');
    setSponsorDescription('');
    setSponsorLogoUrl('/src/assets/images/trophy_booyah_championship_1795014633810.jpg');
    setBannerLabel('');
    setInstagramUrl('');
    setYoutubeUrl('');
    setYoutubeLiveUrl('');
    setIsLive(false);
    setAttachedTournamentId('');
    setScheduledAt(toDatetimeLocalValue(new Date(Date.now() + 24 * 3600 * 1000).toISOString()));
    setPrizeInfo('');
    setPublished(true);
  };

  const loadForEdit = (m: SponsorMatch) => {
    setEditingId(m.id);
    setTitle(m.title);
    setSponsorName(m.sponsorName);
    setSponsorType(m.sponsorType);
    setSponsorHandle(m.sponsorHandle || '');
    setSponsorDescription(m.sponsorDescription || '');
    setSponsorLogoUrl(m.sponsorLogoUrl || '');
    setBannerLabel(m.bannerLabel || '');
    setInstagramUrl(m.instagramUrl || '');
    setYoutubeUrl(m.youtubeUrl || '');
    setYoutubeLiveUrl(m.youtubeLiveUrl || '');
    setIsLive(Boolean(m.isLive));
    setAttachedTournamentId(m.attachedTournamentId || '');
    setScheduledAt(toDatetimeLocalValue(m.scheduledAt));
    setPrizeInfo(m.prizeInfo || '');
    setPublished(Boolean(m.published));
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      onError(new Error('Sponsor logo must be under 1.5 MB.'), 'File too large.');
      return;
    }
    try {
      const uploaded = await uploadAdminMedia('sponsors', editingId || `sponsor_${Date.now()}`, file);
      setSponsorLogoUrl(uploaded.url);
    } catch (err) {
      onError(err, 'Sponsor logo upload failed.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('save');
    try {
      const payload = {
        title: title.trim(),
        sponsorName: sponsorName.trim(),
        sponsorType,
        sponsorHandle: sponsorHandle.trim(),
        sponsorDescription: sponsorDescription.trim(),
        sponsorLogoUrl: sponsorLogoUrl.trim(),
        bannerLabel: bannerLabel.trim() || `Sponsored by ${sponsorName.trim()}`,
        instagramUrl: instagramUrl.trim(),
        youtubeUrl: youtubeUrl.trim(),
        youtubeLiveUrl: youtubeLiveUrl.trim(),
        isLive,
        attachedTournamentId: attachedTournamentId || null,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : new Date().toISOString(),
        prizeInfo: prizeInfo.trim(),
        published,
      };
      if (editingId) {
        const res = await adminApiFetch<{ sponsorMatch: SponsorMatch }>(
          `/api/admin/sponsor-matches/${editingId}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }
        );
        await syncSponsorMatchToFirestore(res.sponsorMatch).catch(() => undefined);
        resetForm();
        onNotify(`Sponsor Match "${res.sponsorMatch.title}" updated.`);
      } else {
        const res = await adminApiFetch<{ sponsorMatch: SponsorMatch }>(
          '/api/admin/sponsor-matches',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );
        await syncSponsorMatchToFirestore(res.sponsorMatch).catch(() => undefined);
        resetForm();
        onNotify(`Sponsor Match "${res.sponsorMatch.title}" created.`);
      }
    } catch (e) {
      onError(e, 'Failed to save Sponsor Match.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleLive = async (m: SponsorMatch) => {
    setBusyKey(m.id);
    try {
      const res = await adminApiFetch<{ sponsorMatch: SponsorMatch }>(
        `/api/admin/sponsor-matches/${m.id}/live`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            isLive: !m.isLive,
            youtubeLiveUrl: m.youtubeLiveUrl || m.youtubeUrl,
          }),
        }
      );
      await syncSponsorMatchToFirestore(res.sponsorMatch).catch(() => undefined);
      onNotify(
        res.sponsorMatch.isLive
          ? `"${res.sponsorMatch.title}" is now LIVE on YouTube!`
          : `Live status ended for "${res.sponsorMatch.title}".`
      );
    } catch (e) {
      onError(e, 'Failed to toggle live stream status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (m: SponsorMatch) => {
    setBusyKey(m.id);
    try {
      await adminApiFetch(`/api/admin/sponsor-matches/${m.id}`, {
        method: 'DELETE',
      });
      await deleteSponsorMatchFromFirestore(m.id).catch(() => undefined);
      if (editingId === m.id) resetForm();
      onNotify(`Deleted sponsor match "${m.title}".`);
    } catch (e) {
      onError(e, 'Failed to delete sponsor match.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Create / Edit Sponsor Match Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-white flex items-center gap-2">
            <Star className="h-4 w-4 text-[#00D4FF]" />
            <span>
              {editingId ? 'Edit Sponsor / Promotion Match' : 'Create Sponsor / Promotion Match'}
            </span>
          </h4>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-slate-400 hover:text-white underline"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-slate-400 mb-1">Match Title *</label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Creator Clash Showdown"
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Sponsor / Guild / YouTuber Name *</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={sponsorName}
              onChange={(e) => setSponsorName(e.target.value)}
              placeholder="e.g. Apex Garuda Guild"
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Sponsor Category</label>
            <select
              value={sponsorType}
              onChange={(e) => setSponsorType(e.target.value as SponsorType)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            >
              <option value="Guild">Guild</option>
              <option value="YouTuber">YouTuber / Creator</option>
              <option value="Brand">Esports Brand</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Banner Label</label>
            <input
              type="text"
              maxLength={120}
              value={bannerLabel}
              onChange={(e) => setBannerLabel(e.target.value)}
              placeholder={sponsorName ? `Sponsored by ${sponsorName}` : 'Sponsored by ...'}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Creator / Guild Handle</label>
            <input
              type="text"
              maxLength={80}
              value={sponsorHandle}
              onChange={(e) => setSponsorHandle(e.target.value)}
              placeholder="@handle or Guild Tag"
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Schedule Date & Time</label>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 font-mono text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Instagram Profile URL</label>
            <input
              type="url"
              value={instagramUrl}
              onChange={(e) => setInstagramUrl(e.target.value)}
              placeholder="https://instagram.com/..."
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">YouTube Channel URL</label>
            <input
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://youtube.com/@..."
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">YouTube Live Stream URL</label>
            <input
              type="url"
              value={youtubeLiveUrl}
              onChange={(e) => setYoutubeLiveUrl(e.target.value)}
              placeholder="https://youtube.com/live/..."
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Attach Existing Tournament (Optional)</label>
            <select
              value={attachedTournamentId}
              onChange={(e) => setAttachedTournamentId(e.target.value)}
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            >
              <option value="">Standalone Showcase Match</option>
              {data.tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Prize / Giveaway Info</label>
            <input
              type="text"
              maxLength={160}
              value={prizeInfo}
              onChange={(e) => setPrizeInfo(e.target.value)}
              placeholder="e.g. ₹2,500 + Creator Giveaways"
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Sponsor Logo URL / Upload</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={sponsorLogoUrl}
                onChange={(e) => setSponsorLogoUrl(e.target.value)}
                placeholder="Logo URL or upload image"
                className="flex-1 min-w-0 rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
              />
              <label className="inline-flex items-center gap-1 px-2.5 py-2 rounded border border-white/15 bg-[#0D1017] text-slate-200 hover:border-[#00D4FF] cursor-pointer shrink-0">
                <Upload className="h-3.5 w-3.5" />
                <span>File</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-slate-400 mb-1">Match & Sponsor Description</label>
            <textarea
              rows={2}
              maxLength={600}
              value={sponsorDescription}
              onChange={(e) => setSponsorDescription(e.target.value)}
              placeholder="Showcase match format, stream perks, or guild challenge notes..."
              className="w-full rounded border border-white/15 bg-[#0D1017] px-3 py-2 text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="accent-[#00D4FF]"
              />
              <span>Published on Homepage & Sponsor Hub</span>
            </label>
            <label className="inline-flex items-center gap-2 text-red-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isLive}
                onChange={(e) => setIsLive(e.target.checked)}
                className="accent-red-500"
              />
              <span>Currently LIVE on YouTube</span>
            </label>
          </div>
          <button
            type="submit"
            disabled={busyKey === 'save'}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded font-bold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{editingId ? 'Save Sponsor Match' : 'Publish Sponsor Match'}</span>
          </button>
        </div>
      </form>

      {/* Sponsor Matches Inventory */}
      <div className="rounded-xl border border-white/[0.08] bg-[#06070B] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold text-white">
            Configured Sponsor & Promotion Matches ({sponsorMatches.length})
          </h4>
          <span className="font-mono text-[11px] text-slate-400">
            Separate from regular competitive slots
          </span>
        </div>

        {sponsorMatches.length === 0 ? (
          <p className="text-slate-500 py-4 text-center">No sponsor matches added yet.</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {sponsorMatches.map((m) => (
              <div
                key={m.id}
                className={`rounded-lg border p-3.5 space-y-3 ${
                  m.isLive
                    ? 'border-red-500/45 bg-red-500/[0.05]'
                    : 'border-white/[0.08] bg-[#0D1017]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {m.sponsorLogoUrl && (
                      <img
                        src={m.sponsorLogoUrl}
                        alt={m.sponsorName}
                        className="h-10 w-10 rounded-lg object-cover border border-white/15 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#00D4FF] truncate">
                        {m.bannerLabel || `Sponsored by ${m.sponsorName}`} · {m.sponsorType}
                      </p>
                      <p className="font-display text-lg font-bold text-white truncate">{m.title}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {m.sponsorName} {m.sponsorHandle ? `(${m.sponsorHandle})` : ''} ·{' '}
                        {formatDateTime(m.scheduledAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {m.isLive && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-red-400 border border-red-500/40 bg-red-500/15 px-2 py-0.5 rounded">
                        <Radio className="h-3 w-3" />
                        <span>LIVE</span>
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-slate-400">
                      {m.published ? 'Published' : 'Draft'}
                    </span>
                  </div>
                </div>

                {m.sponsorDescription && (
                  <p className="text-slate-300 line-clamp-2">{m.sponsorDescription}</p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {m.instagramUrl && (
                      <a
                        href={m.instagramUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-pink-300 hover:underline"
                      >
                        <Instagram className="h-3.5 w-3.5" />
                        <span>Instagram</span>
                      </a>
                    )}
                    {m.youtubeUrl && (
                      <a
                        href={m.youtubeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-red-300 hover:underline"
                      >
                        <Youtube className="h-3.5 w-3.5" />
                        <span>YouTube</span>
                      </a>
                    )}
                    {m.youtubeLiveUrl && (
                      <a
                        href={m.youtubeLiveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#00D4FF] hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Stream Link</span>
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyKey === m.id}
                      onClick={() => void handleToggleLive(m)}
                      className={`px-2.5 py-1 rounded font-bold whitespace-nowrap ${
                        m.isLive
                          ? 'bg-red-500 text-white hover:bg-red-600'
                          : 'border border-red-500/40 text-red-300 hover:bg-red-500/15'
                      }`}
                    >
                      {m.isLive ? 'End Live' : 'Go Live on YouTube'}
                    </button>
                    <button
                      type="button"
                      onClick={() => loadForEdit(m)}
                      className="px-2.5 py-1 rounded border border-white/15 text-slate-200 hover:border-[#00D4FF]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === m.id}
                      onClick={() => void handleDelete(m)}
                      className="p-1.5 rounded border border-red-500/30 text-red-300 hover:bg-red-500/10"
                      title="Delete Sponsor Match"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
