import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  ArrowDownCircleIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  InfoIcon,
  Loader2Icon,
  RotateCwIcon,
  SparklesIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { APP_VERSION } from "../../branding";
import { isElectron } from "../../env";
import { cn } from "../../lib/utils";
import { useDesktopUpdateState } from "../../state/desktopUpdate";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  compareAppVersions,
  formatByteSize,
  formatRelativeTime,
  generateSparkles,
  parseReleaseNotes,
  RELEASE_CATEGORIES,
  type ReleaseCategoryMeta,
  type ReleaseNotesSection,
  type SparkleParticle,
  type UpdateReleaseNotesDigest,
} from "./aboutUpdate.logic";
import { SettingsPageContainer } from "./settingsLayout";

export interface GitHubReleaseInfo {
  version: string;
  tag: string;
  name: string;
  notes: string;
  releasedAt: string;
  pageURL: string;
  downloadURL: string;
  size?: number;
}

const GITHUB_REPO_OWNER = "soumyachk101";
const GITHUB_REPO_NAME = "SwarmCode-Dessktop-Release";
const GITHUB_SOURCE_REPO = "SwarmCode-Dessktop";

// MARK: - Progress Slider

export function UpdateProgressSlider({
  fraction,
  trackHeight = 14,
  headDiameter = 20,
}: {
  fraction: number;
  trackHeight?: number;
  headDiameter?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sparklesRef = useRef<SparkleParticle[]>(generateSparkles(16));
  const animFrameRef = useRef<number | null>(null);

  const clampedFraction = Math.max(0, Math.min(fraction, 1));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let startTime = performance.now();

    const render = () => {
      const now = performance.now();
      const elapsed = (now - startTime) / 1000;

      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      if (clampedFraction <= 0.005) {
        animFrameRef.current = requestAnimationFrame(render);
        return;
      }

      const headX = trackHeight / 2 + (width - trackHeight) * clampedFraction;
      const fillWidth = Math.max(headX, trackHeight / 2);

      // Clip to rounded capsule
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(0, 0, fillWidth, height, height / 2);
      ctx.clip();

      // Draw Gradient
      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, "#67B9EE");
      gradient.addColorStop(0.5, "#1A77B4");
      gradient.addColorStop(1, "#126CAF");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      // Draw Sparkles
      const verticalInset = 2;
      const horizontalInset = 4;
      const usableWidth = width - horizontalInset * 2;
      const usableHeight = height - verticalInset * 2;

      for (const p of sparklesRef.current) {
        const twinkle = 0.5 + 0.5 * Math.sin(elapsed * p.speed + p.phase);
        const opacity = 0.12 + 0.78 * twinkle * twinkle;
        const drift = Math.sin(elapsed * p.speed * 0.31 + p.phase * 2.1) * p.drift;
        const px = horizontalInset + p.x * usableWidth + drift;
        const py = verticalInset + p.y * usableHeight;

        ctx.fillStyle = `rgba(255, 255, 255, ${opacity.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      animFrameRef.current = requestAnimationFrame(render);
    };

    animFrameRef.current = requestAnimationFrame(render);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [clampedFraction, trackHeight]);

  const headLeft = trackHeight / 2 + (160 - trackHeight) * clampedFraction - headDiameter / 2;

  return (
    <div
      className="relative flex items-center"
      style={{ height: headDiameter, width: 160 }}
      role="progressbar"
      aria-valuenow={Math.round(clampedFraction * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Updating Swarm Code"
    >
      {/* Background Track */}
      <div
        className="absolute inset-x-0 rounded-full bg-white/10 dark:bg-white/10 backdrop-blur-sm border border-white/10"
        style={{ height: trackHeight }}
      />
      {/* Canvas Fill & Sparkles */}
      <canvas
        ref={canvasRef}
        width={160}
        height={trackHeight}
        className="absolute inset-y-0 my-auto rounded-full pointer-events-none"
        style={{ height: trackHeight, width: 160 }}
      />
      {/* Soft White Circular Head */}
      <div
        className="absolute rounded-full bg-white/95 shadow-md shadow-sky-950/20 border border-white transition-all duration-75 pointer-events-none"
        style={{
          width: headDiameter * 0.72,
          height: headDiameter * 0.72,
          left: Math.max(0, headLeft + headDiameter * 0.14),
          top: (headDiameter - headDiameter * 0.72) / 2,
        }}
      />
    </div>
  );
}

// MARK: - Identity & Version Pills (Sticky Chrome Accessory)

export function AboutIdentityPill({ version = APP_VERSION }: { version?: string }) {
  return (
    <div
      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-border/60 bg-muted/30 backdrop-blur-md shadow-xs select-none"
      title={`Swarm Code ${version}`}
    >
      <img
        src="/icons/app-icon-512.png"
        alt="Swarm Code Logo"
        className="size-4.5 rounded-full object-cover shrink-0"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).src = "/icons/swarmcode-logo.svg";
        }}
      />
      <span className="text-xs font-semibold text-foreground tracking-tight">v{version}</span>
    </div>
  );
}

export function AboutVersionPill({
  isReadyToInstall,
  isDownloading,
  downloadPercent,
  isChecking,
  lastError,
  lastCheckedAt,
  onAction,
}: {
  isReadyToInstall: boolean;
  isDownloading: boolean;
  downloadPercent: number | null;
  isChecking: boolean;
  lastError: string | null;
  lastCheckedAt: Date | string | null | undefined;
  onAction: () => void;
}) {
  if (isDownloading) {
    const fraction = (downloadPercent ?? 10) / 100;
    return (
      <div className="inline-flex items-center gap-2.5 px-3 py-1 rounded-full border border-sky-500/30 bg-sky-500/10 backdrop-blur-md">
        <UpdateProgressSlider fraction={fraction} trackHeight={10} headDiameter={16} />
        <span className="text-2xs font-semibold text-sky-400 tabular-nums">
          {Math.round(fraction * 100)}%
        </span>
      </div>
    );
  }

  if (isReadyToInstall) {
    return (
      <button
        type="button"
        onClick={onAction}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white font-medium text-xs shadow-sm transition-all duration-150 cursor-pointer"
        title="Installs new update and relaunches Swarm Code"
      >
        <ArrowDownCircleIcon className="size-3.5 fill-white/20 stroke-white shrink-0" />
        <span>Update & restart</span>
      </button>
    );
  }

  if (isChecking) {
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-border/60 bg-muted/20 text-muted-foreground text-xs font-medium backdrop-blur-sm select-none">
        <Loader2Icon className="size-3.5 animate-spin text-muted-foreground shrink-0" />
        <span>Checking…</span>
      </div>
    );
  }

  if (lastError) {
    return (
      <div
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-500 dark:text-amber-400 text-xs font-medium backdrop-blur-sm select-none"
        title={lastError}
      >
        <TriangleAlertIcon className="size-3.5 shrink-0" />
        <span>Check failed</span>
      </div>
    );
  }

  return (
    <div
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-medium backdrop-blur-sm select-none"
      title={`Up to date. Last checked ${formatRelativeTime(lastCheckedAt)}`}
    >
      <CheckCircle2Icon className="size-3.5 fill-emerald-500/20 stroke-emerald-500 shrink-0" />
      <span className="font-medium text-foreground">Up to date</span>
    </div>
  );
}

// MARK: - Section Cards (New, Bugs, Refinements)

export function UpdateReleaseSectionCards({
  digest,
  version,
}: {
  digest: UpdateReleaseNotesDigest;
  version: string;
}) {
  const [selectedSection, setSelectedSection] = useState<ReleaseNotesSection | null>(null);

  return (
    <>
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3 w-full">
        {RELEASE_CATEGORIES.map((category) => {
          const section = digest.sections.find((s) => s.category.id === category.id);
          const hasContent = Boolean(section && section.changeCount > 0);
          const countText = section
            ? category.countSummary(section.changeCount)
            : "Nothing here";

          return (
            <button
              key={category.id}
              type="button"
              disabled={!hasContent}
              onClick={() => {
                if (section) setSelectedSection(section);
              }}
              style={{
                backgroundColor: hasContent ? `${category.cardTint}15` : undefined,
                borderColor: hasContent ? `${category.cardTint}30` : undefined,
              }}
              className={cn(
                "group relative flex flex-col items-center justify-center p-3 sm:p-4 rounded-[14px] border border-transparent transition-all duration-150 text-center select-none",
                hasContent
                  ? "hover:brightness-105 active:scale-[0.98] cursor-pointer shadow-xs"
                  : "bg-muted/15 border-border/20 opacity-45 cursor-default",
              )}
              title={hasContent ? `View ${category.sectionTitle.toLowerCase()}` : "Nothing here"}
            >
              <img
                src={category.assetName}
                alt={category.cardTitle}
                className={cn(
                  "size-6.5 sm:size-7 object-contain mb-1.5 transition-transform duration-150",
                  hasContent && "group-hover:scale-105",
                )}
              />
              <span className="text-xs sm:text-[12.5px] font-medium text-foreground leading-tight">
                {category.cardTitle}
              </span>
              <span className="text-2xs sm:text-[11px] text-muted-foreground mt-0.5">
                {countText}
              </span>
            </button>
          );
        })}
      </div>

      {/* Popover / Modal for Category Bullets */}
      <Dialog
        open={Boolean(selectedSection)}
        onOpenChange={(open) => {
          if (!open) setSelectedSection(null);
        }}
      >
        <DialogContent className="max-w-md p-5 rounded-2xl border border-border/80 shadow-xl backdrop-blur-xl bg-background/95">
          {selectedSection ? (
            <div className="space-y-4">
              <DialogHeader className="flex flex-row items-center gap-3 space-y-0 text-left">
                <img
                  src={selectedSection.category.assetName}
                  alt={selectedSection.category.cardTitle}
                  className="size-7 object-contain shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <DialogTitle className="text-sm font-semibold text-foreground">
                    {selectedSection.category.sectionTitle}
                  </DialogTitle>
                  <DialogDescription className="text-2xs text-muted-foreground font-mono">
                    {version} · {selectedSection.category.countSummary(selectedSection.changeCount)}
                  </DialogDescription>
                </div>
              </DialogHeader>

              <div className="max-h-[340px] overflow-y-auto space-y-2.5 pr-1 text-xs/relaxed text-foreground/80 scrollbar-thin">
                {selectedSection.bullets.map((bullet, idx) => (
                  <div key={idx} className="flex items-start gap-2.5">
                    <span
                      className="size-1.5 rounded-full mt-1.5 shrink-0"
                      style={{ backgroundColor: selectedSection.category.cardTint }}
                    />
                    <span className="flex-1">{bullet}</span>
                  </div>
                ))}
                {selectedSection.rollup ? (
                  <div className="pt-2 text-2xs italic text-muted-foreground border-t border-border/40">
                    {selectedSection.rollup}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

// MARK: - About Software Update Section

export function AboutSoftwareUpdateSection({
  updateInfo,
  onInstall,
}: {
  updateInfo: GitHubReleaseInfo | null;
  onInstall?: () => void;
}) {
  const digest = parseReleaseNotes(updateInfo?.notes);

  if (!updateInfo) return null;

  return (
    <div className="space-y-3">
      {/* 3 Section Cards */}
      {!digest.isEmpty ? (
        <UpdateReleaseSectionCards digest={digest} version={updateInfo.version} />
      ) : null}

      {/* Release build summary row */}
      <div className="rounded-xl border border-border/60 bg-muted/20 p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-muted-foreground">
        <div className="space-y-0.5">
          <div className="font-medium text-foreground">Signed and notarized release build</div>
          <div>
            Released {new Date(updateInfo.releasedAt).toLocaleDateString()}
            {updateInfo.size ? ` · ${formatByteSize(updateInfo.size)}` : ""} · Update &amp; restart
            installs it in place and relaunches.
          </div>
        </div>
        <a
          href={updateInfo.pageURL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-blue-500 hover:text-blue-400 hover:underline shrink-0"
        >
          <span>Release notes</span>
          <ExternalLinkIcon className="size-3" />
        </a>
      </div>
    </div>
  );
}

// MARK: - App Card

export function AboutAppCard({
  currentVersion,
  isChecking,
  lastCheckedAt,
  lastError,
  updateInfo,
  onCheckNow,
}: {
  currentVersion: string;
  isChecking: boolean;
  lastCheckedAt: Date | string | null | undefined;
  lastError: string | null;
  updateInfo: GitHubReleaseInfo | null;
  onCheckNow: () => void;
}) {
  const updateAvailable =
    updateInfo && compareAppVersions(updateInfo.version, currentVersion) > 0;

  const detailText = isChecking
    ? "Asking GitHub for the latest release…"
    : lastError
      ? `${lastError} Checked ${formatRelativeTime(lastCheckedAt)}.`
      : updateAvailable
        ? `Swarm Code ${updateInfo.version} is ready to install. Checked ${formatRelativeTime(lastCheckedAt)}.`
        : `Swarm Code checks GitHub for new versions a few times a day. Checked ${formatRelativeTime(lastCheckedAt)}.`;

  return (
    <div className="rounded-2xl border border-border/70 bg-card/60 backdrop-blur-xs shadow-xs divide-y divide-border/40 overflow-hidden">
      {/* App Header Row */}
      <div className="flex items-center gap-4 p-4 sm:p-5">
        <img
          src="/icons/app-icon-512.png"
          alt="Swarm Code Icon"
          className="size-14 rounded-2xl shadow-md border border-white/10 shrink-0 object-cover"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = "/icons/swarmcode-logo.svg";
          }}
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-foreground tracking-tight">Swarm Code</h2>
          <p className="text-xs text-muted-foreground mt-0.5 font-mono">
            Version {currentVersion} ({import.meta.env.DEV ? "dev" : "alpha"})
          </p>
        </div>
      </div>

      {/* Software Update Check Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="text-sm font-medium text-foreground">Software update</div>
          <div className="text-xs text-muted-foreground leading-normal">{detailText}</div>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={isChecking}
          onClick={onCheckNow}
          className="shrink-0 cursor-pointer"
        >
          {isChecking ? (
            <>
              <Loader2Icon className="size-3.5 animate-spin mr-1.5" />
              <span>Checking…</span>
            </>
          ) : (
            <>
              <RotateCwIcon className="size-3.5 mr-1.5" />
              <span>Check now</span>
            </>
          )}
        </Button>
      </div>

      {/* About Tagline */}
      <div className="px-4 py-3 sm:px-5 text-xs text-muted-foreground leading-relaxed">
        The coding app by Soumya Chakraborty: a native home for your coding agents, built in Swift
        with Liquid Glass and cross-platform desktop runtime.
      </div>

      {/* License Summary */}
      <div className="px-4 py-3 sm:px-5 text-xs text-muted-foreground/80">
        Swarm Code and SwiftTerm are MIT licensed.
      </div>
    </div>
  );
}

// MARK: - Credits Section

export function CreditsSection({ onShowLicenses }: { onShowLicenses: () => void }) {
  const credits = [
    {
      title: "Website",
      detail: "swarmcode.vercel.app",
      linkTitle: "Open website",
      url: "https://swarmcode.vercel.app",
    },
    {
      title: "GitHub Profile",
      detail: "Soumya Chakraborty on GitHub (@soumyachk101)",
      linkTitle: "@soumyachk101",
      url: "https://github.com/soumyachk101",
    },
    {
      title: "Source code",
      detail: "Swarm Code repository on GitHub.",
      linkTitle: `${GITHUB_REPO_OWNER}/${GITHUB_SOURCE_REPO}`,
      url: `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_SOURCE_REPO}`,
    },
    {
      title: "Releases",
      detail: "Latest release builds and changelog.",
      linkTitle: "Releases",
      url: `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`,
    },
    {
      title: "Working indicators",
      detail: "Ported from Zeron by Wing, MIT License.",
      linkTitle: "zeronsh/zeron",
      url: "https://github.com/zeronsh/zeron",
    },
    {
      title: "Terminal",
      detail: "SwiftTerm by Miguel de Icaza, MIT License.",
      linkTitle: "SwiftTerm",
      url: "https://github.com/migueldeicaza/SwiftTerm",
    },
    {
      title: "Welcome tour",
      detail: "Ported from TourKit by Ram Patra, MIT License.",
      linkTitle: "rampatra/TourKit",
      url: "https://github.com/rampatra/TourKit",
    },
  ];

  return (
    <div className="space-y-2.5">
      <h3 className="text-sm font-semibold text-foreground px-1">Credits</h3>
      <div className="rounded-2xl border border-border/70 bg-card/60 backdrop-blur-xs shadow-xs divide-y divide-border/40 overflow-hidden">
        {/* Made By Soumya Chakraborty Card */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <img
              src="/icons/swarmcode-logo.svg"
              alt="Swarm Code Logo"
              className="size-10 object-contain shrink-0"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = "/icons/app-icon-512.png";
              }}
            />
            <div>
              <div className="text-sm font-semibold text-foreground">
                Made by Soumya Chakraborty
              </div>
              <div className="text-xs text-muted-foreground">
                Swarm Code is a coding app by Soumya Chakraborty for Mac, Windows and Linux.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="https://swarmcode.vercel.app"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-blue-500 hover:text-blue-400 hover:bg-blue-500/10 transition-colors"
            >
              <span>Website</span>
              <ExternalLinkIcon className="size-3" />
            </a>
            <a
              href="https://github.com/soumyachk101"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-blue-500 hover:text-blue-400 hover:bg-blue-500/10 transition-colors"
            >
              <span>GitHub</span>
              <ExternalLinkIcon className="size-3" />
            </a>
          </div>
        </div>

        {/* Credits Rows */}
        {credits.map((item, idx) => (
          <div
            key={idx}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 sm:px-5"
          >
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-foreground">{item.title}</div>
              <div className="text-2xs text-muted-foreground">{item.detail}</div>
            </div>
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-500 hover:text-blue-400 hover:underline shrink-0"
            >
              <span>{item.linkTitle}</span>
              <ExternalLinkIcon className="size-3" />
            </a>
          </div>
        ))}

        {/* Licenses Row */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-foreground">Licenses</div>
            <div className="text-2xs text-muted-foreground">
              MIT, with the notices for what the app builds on.
            </div>
          </div>
          <Button
            size="xs"
            variant="outline"
            onClick={onShowLicenses}
            className="shrink-0 cursor-pointer"
          >
            Show
          </Button>
        </div>
      </div>
    </div>
  );
}

// MARK: - Licenses Modal

export function LicensesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-6 rounded-2xl border border-border/80 shadow-2xl backdrop-blur-2xl bg-background/95 max-h-[85vh] flex flex-col">
        <DialogHeader className="text-left pb-3 border-b border-border/50">
          <DialogTitle className="text-base font-semibold text-foreground">
            Licenses &amp; Notices
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Swarm Code open-source licenses, third-party notices, and trademarks.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-6 pt-3 pr-2 text-xs font-mono text-muted-foreground leading-relaxed scrollbar-thin">
          <section className="space-y-2">
            <h4 className="text-xs font-semibold text-foreground font-sans uppercase tracking-wider">
              Swarm Code License
            </h4>
            <pre className="p-3 rounded-lg bg-muted/40 border border-border/40 whitespace-pre-wrap break-words">
{`MIT License

Copyright (c) 2026 Soumya Chakraborty

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`}
            </pre>
          </section>

          <section className="space-y-2">
            <h4 className="text-xs font-semibold text-foreground font-sans uppercase tracking-wider">
              Third-Party Notices
            </h4>
            <div className="p-3 rounded-lg bg-muted/40 border border-border/40 text-xs/normal font-sans text-muted-foreground space-y-2">
              <p>
                <strong>SwiftTerm:</strong> Copyright (c) Miguel de Icaza. MIT License.
              </p>
              <p>
                <strong>Zeron:</strong> Copyright (c) Wing. MIT License.
              </p>
              <p>
                <strong>TourKit:</strong> Copyright (c) Ram Patra. MIT License.
              </p>
              <p>
                <strong>React, TanStack Router, Effect, Electron:</strong> Respective open-source contributors and licenses.
              </p>
            </div>
          </section>

          <section className="space-y-2">
            <h4 className="text-xs font-semibold text-foreground font-sans uppercase tracking-wider">
              Trademarks
            </h4>
            <p className="p-3 rounded-lg bg-muted/40 border border-border/40 text-xs font-sans text-muted-foreground">
              Swarm Code and the bee icon are marks of Soumya Chakraborty. Other trademarks belong to their respective owners.
            </p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// MARK: - Main About Panel

export function AboutSettingsPanel() {
  const desktopState = useDesktopUpdateState();
  const [githubRelease, setGithubRelease] = useState<GitHubReleaseInfo | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [licensesOpen, setLicensesOpen] = useState(false);

  // Check GitHub releases
  const fetchGitHubLatestRelease = useCallback(async () => {
    setIsChecking(true);
    setLastError(null);
    try {
      const res = await fetch(
        `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`,
        {
          headers: {
            Accept: "application/vnd.github.v3+json",
          },
        },
      );
      if (!res.ok) {
        throw new Error(`GitHub responded with ${res.status}`);
      }
      const data = await res.json();
      const assets = Array.isArray(data.assets) ? data.assets : [];
      const primaryAsset = assets[0];
      setGithubRelease({
        version: (data.tag_name || data.name || "").replace(/^v/i, ""),
        tag: data.tag_name || "",
        name: data.name || "",
        notes: data.body || "",
        releasedAt: data.published_at || data.created_at || new Date().toISOString(),
        pageURL: data.html_url || `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`,
        downloadURL: primaryAsset?.browser_download_url || "",
        size: primaryAsset?.size,
      });
      setLastCheckedAt(new Date());
    } catch (err: unknown) {
      console.warn("Failed to check GitHub releases:", err);
      setLastError(err instanceof Error ? err.message : "The last check did not reach GitHub");
      setLastCheckedAt(new Date());
    } finally {
      setIsChecking(false);
    }
  }, []);

  // Initial check on mount
  useEffect(() => {
    void fetchGitHubLatestRelease();
  }, [fetchGitHubLatestRelease]);

  // Handle Check Now button
  const handleCheckNow = useCallback(async () => {
    if (window.desktopBridge && typeof window.desktopBridge.checkForUpdate === "function") {
      try {
        setIsChecking(true);
        const result = await window.desktopBridge.checkForUpdate();
        if (!result.checked && result.state.message) {
          setLastError(result.state.message);
        }
      } catch (err: unknown) {
        setLastError(err instanceof Error ? err.message : "Update check failed");
      } finally {
        setIsChecking(false);
        setLastCheckedAt(new Date());
      }
    }
    await fetchGitHubLatestRelease();
  }, [fetchGitHubLatestRelease]);

  // Determine active update action & state
  const isDownloading = desktopState?.status === "downloading";
  const downloadPercent = desktopState?.downloadPercent ?? null;
  const isReadyToInstall =
    desktopState?.status === "downloaded" ||
    (Boolean(githubRelease) &&
      compareAppVersions(githubRelease?.version ?? "", APP_VERSION) > 0);

  const handleUpdateAction = useCallback(async () => {
    if (window.desktopBridge) {
      if (desktopState?.status === "available") {
        await window.desktopBridge.downloadUpdate();
        return;
      }
      if (desktopState?.status === "downloaded") {
        await window.desktopBridge.installUpdate();
        return;
      }
    }
    // Fallback: open release download link
    if (githubRelease?.downloadURL || githubRelease?.pageURL) {
      window.open(githubRelease.downloadURL || githubRelease.pageURL, "_blank");
    }
  }, [desktopState, githubRelease]);

  return (
    <SettingsPageContainer className="max-w-2xl py-6 space-y-6">
      {/* Sticky Chrome Accessory / Top Header Pills */}
      <div className="flex items-center justify-between gap-3 pb-2 border-b border-border/40">
        <AboutIdentityPill version={APP_VERSION} />
        <AboutVersionPill
          isReadyToInstall={isReadyToInstall}
          isDownloading={isDownloading}
          downloadPercent={downloadPercent}
          isChecking={isChecking || desktopState?.status === "checking"}
          lastError={lastError || desktopState?.message || null}
          lastCheckedAt={lastCheckedAt || desktopState?.checkedAt}
          onAction={handleUpdateAction}
        />
      </div>

      {/* Software Update Section with 3 Category Cards */}
      <AboutSoftwareUpdateSection
        updateInfo={githubRelease}
        onInstall={handleUpdateAction}
      />

      {/* App Info Card */}
      <AboutAppCard
        currentVersion={APP_VERSION}
        isChecking={isChecking || desktopState?.status === "checking"}
        lastCheckedAt={lastCheckedAt || desktopState?.checkedAt}
        lastError={lastError || desktopState?.message || null}
        updateInfo={githubRelease}
        onCheckNow={handleCheckNow}
      />

      {/* Credits & Attribution Section */}
      <CreditsSection onShowLicenses={() => setLicensesOpen(true)} />

      {/* Licenses Dialog */}
      <LicensesDialog open={licensesOpen} onOpenChange={setLicensesOpen} />
    </SettingsPageContainer>
  );
}
