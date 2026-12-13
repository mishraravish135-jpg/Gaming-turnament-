import { ArrowLeft, Calendar, ExternalLink, Instagram, Radio, Star, Trophy, Youtube } from 'lucide-react';
import { formatDateTime } from '../lib/api';
import type { SponsorMatch } from '../types';

interface SponsorMatchesViewProps {
  sponsorMatches: SponsorMatch[];
  onSelectTournament?: (id: string) => void;
  onBack?: () => void;
}

export function SponsorMatchesView({
  sponsorMatches,
  onSelectTournament,
  onBack,
}: SponsorMatchesViewProps) {
  const sorted = [...sponsorMatches].sort((a, b) => {
    if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
    return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
  });

  const liveMatches = sorted.filter((m) => m.isLive);
  const upcomingOrArchive = sorted.filter((m) => !m.isLive);

  return (
    <div className="mx-auto max-w-[1360px] px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Home</span>
            </button>
          )}
          <p className="text-xs font-semibold uppercase tracking-widest text-[#00D4FF]">
            CREATOR & GUILD PROMOTION SHOWCASE
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-extrabold text-white">
            Sponsor & Creator Matches
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400 max-w-2xl">
            Official exhibition lobbies and community showdowns hosted with Free Fire Guilds, YouTubers, and esports partners — separate from ranked circuit brackets.
          </p>
        </div>
      </div>

      {/* Live Stream Spotlight */}
      {liveMatches.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-red-400">
            <Radio className="h-4 w-4" />
            <span>LIVE NOW ON YOUTUBE</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {liveMatches.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-red-500/45 bg-[#0D1017] p-5 space-y-4 min-w-0"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {m.sponsorLogoUrl && (
                      <img
                        src={m.sponsorLogoUrl}
                        alt={m.sponsorName}
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-xl object-cover border border-white/15 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#00D4FF] truncate">
                        {m.bannerLabel || `Sponsored by ${m.sponsorName}`}
                      </p>
                      <h2 className="font-display text-2xl font-bold text-white truncate">
                        {m.title}
                      </h2>
                      <p className="text-xs text-slate-400 truncate">
                        {m.sponsorType}: <span className="text-white font-semibold">{m.sponsorName}</span>{' '}
                        {m.sponsorHandle ? `(${m.sponsorHandle})` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-red-300 border border-red-500/45 bg-red-500/15 px-2.5 py-1 rounded shrink-0">
                    <Radio className="h-3.5 w-3.5" />
                    <span>LIVE</span>
                  </span>
                </div>

                {m.sponsorDescription && (
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {m.sponsorDescription}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {m.instagramUrl && (
                      <a
                        href={m.instagramUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-pink-300 hover:underline"
                      >
                        <Instagram className="h-4 w-4" />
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
                        <Youtube className="h-4 w-4" />
                        <span>YouTube Channel</span>
                      </a>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(m.youtubeLiveUrl || m.youtubeUrl) && (
                      <a
                        href={m.youtubeLiveUrl || m.youtubeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-bold text-white bg-red-500 hover:bg-red-600 transition-colors whitespace-nowrap"
                      >
                        <Youtube className="h-4 w-4" />
                        <span>Watch YouTube Live</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {m.attachedTournamentId && onSelectTournament && (
                      <button
                        type="button"
                        onClick={() => onSelectTournament(m.attachedTournamentId!)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] whitespace-nowrap"
                      >
                        <Trophy className="h-3.5 w-3.5" />
                        <span>Open Lobby</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Scheduled & Featured Sponsor Matches */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#A855F7]">
          <Star className="h-4 w-4" />
          <span>FEATURED SPONSOR & CREATOR SHOWDOWNS</span>
        </div>

        {sorted.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-10 text-center text-sm text-slate-400">
            No Sponsor or Creator Showcase Matches are published right now. Check back soon!
          </div>
        ) : upcomingOrArchive.length === 0 ? (
          <p className="text-xs text-slate-400">All active sponsor matches are streaming LIVE above.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {upcomingOrArchive.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-white/[0.08] bg-[#0D1017] p-5 flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="space-y-3 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    {m.sponsorLogoUrl && (
                      <img
                        src={m.sponsorLogoUrl}
                        alt={m.sponsorName}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 rounded-lg object-cover border border-white/15 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#00D4FF] truncate">
                        {m.bannerLabel || `Sponsored by ${m.sponsorName}`}
                      </p>
                      <h3 className="font-display text-xl font-bold text-white truncate">
                        {m.title}
                      </h3>
                      <p className="text-xs text-slate-400 truncate">
                        {m.sponsorType} · {m.sponsorName}
                      </p>
                    </div>
                  </div>

                  {m.sponsorDescription && (
                    <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                      {m.sponsorDescription}
                    </p>
                  )}

                  <div className="space-y-1 text-xs text-slate-400 pt-1">
                    <p className="inline-flex items-center gap-1.5 font-mono">
                      <Calendar className="h-3.5 w-3.5 text-[#A855F7] shrink-0" />
                      <span>{formatDateTime(m.scheduledAt)}</span>
                    </p>
                    {m.prizeInfo && (
                      <p className="text-emerald-400 font-semibold truncate">{m.prizeInfo}</p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    {m.instagramUrl && (
                      <a
                        href={m.instagramUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-pink-300 hover:underline"
                      >
                        <Instagram className="h-3.5 w-3.5" />
                        <span>IG</span>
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
                        <span>YT</span>
                      </a>
                    )}
                  </div>

                  {m.attachedTournamentId && onSelectTournament && (
                    <button
                      type="button"
                      onClick={() => onSelectTournament(m.attachedTournamentId!)}
                      className="px-3 py-1.5 rounded font-semibold text-[#06070B] bg-[#00D4FF] hover:bg-[#38BDF8] whitespace-nowrap"
                    >
                      View Linked Lobby
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
