import React, { useState } from 'react';
import { CheckCircle2, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  showGuideFallback?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  showGuideFallback = false,
}) => {
  const { isInstallable, isInstalled, isIOS, swReady, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (showGuideFallback) {
      return (
        <span className="inline-flex h-9 items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Installed App</span>
        </span>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-2.5 text-xs font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Install TurebNex as a desktop or tablet app"
      >
        <Download className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
        {!compact && <span>Install App</span>}
      </button>
    );
  }

  if (!isIOS && !showGuideFallback) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] px-2.5 text-xs font-medium text-[var(--tn-text)] hover:bg-[var(--tn-surface-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="View installation instructions for desktop, Android, or iPad"
      >
        <Smartphone className="h-3.5 w-3.5 text-[var(--tn-highlight)]" />
        {!compact && <span>{isIOS ? 'Install on iPad' : 'Install App Guide'}</span>}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-lg border border-[var(--tn-border-strong)] bg-[var(--tn-panel)] p-6 text-[var(--tn-text)] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-semibold">
                  Install TurebNex Engineering App
                </h3>
                <p className="mt-0.5 text-xs text-[var(--tn-text-subtle)]">
                  Service Worker: {swReady ? 'Active & offline cache ready' : 'Registering...'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded p-1 text-[var(--tn-text-muted)] hover:bg-[var(--tn-surface-hover)] hover:text-[var(--tn-text)] cursor-pointer"
                aria-label="Close instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2 text-xs text-[var(--tn-text-muted)] leading-relaxed">
                <li>1. Open this workspace in Safari on iPad or iPhone.</li>
                <li>2. Tap the Share button in Safari&apos;s toolbar.</li>
                <li>3. Select Add to Home Screen and confirm with Add.</li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2 text-xs text-[var(--tn-text-muted)] leading-relaxed">
                <li>
                  1. Open TurebNex directly in its own browser tab (Chrome, Edge, or Chromium) outside an embedded preview frame if the browser suppresses the install badge.
                </li>
                <li>
                  2. Click the Install TurebNex icon in the browser address bar or choose Menu → Install TurebNex.
                </li>
                <li>
                  3. All projects, sketches, CAM setups, and CAE studies stay cached offline in IndexedDB.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-md bg-[var(--tn-primary)] px-4 py-2 text-xs font-semibold text-[var(--tn-on-primary)] hover:opacity-90 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};
