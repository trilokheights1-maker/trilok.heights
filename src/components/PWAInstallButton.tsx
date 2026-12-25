import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="border border-[#166534]/30 bg-[#166534]/8 px-4 py-3 text-sm text-[#166534] dark:text-[#86EFAC]">
          Trilok Heights Admin is already installed on this device.
        </div>
      );
    }
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={
          variant === 'card'
            ? 'inline-flex items-center gap-2 bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] px-5 py-2.5 text-sm font-medium transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap'
            : 'inline-flex items-center gap-2 border border-[#C9A14A]/50 text-[#0F172A] dark:text-[#F8FAFC] hover:bg-[#C9A14A]/10 px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install Admin App</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm border border-[#E5E2DC] dark:border-[#1F2A3E] bg-white dark:bg-[#101726] p-6 text-[#0F172A] dark:text-[#F8FAFC]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-[#A87E2D] dark:text-[#D9B86A]" />
                <h3 className="font-display text-2xl font-semibold">Install Trilok Heights Admin</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="p-1 text-[#64748B] hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="mt-4 space-y-2 text-sm text-[#475569] dark:text-[#CBD5E1] list-decimal list-inside">
                <li>Tap the Share icon in your Safari toolbar.</li>
                <li>Scroll down and select &ldquo;Add to Home Screen&rdquo;.</li>
                <li>Tap Add to launch Trilok Heights Admin standalone.</li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2 text-sm text-[#475569] dark:text-[#CBD5E1] list-decimal list-inside">
                <li>Open the browser menu (three dots) in Chrome or Edge.</li>
                <li>Select &ldquo;Install app&rdquo; or &ldquo;Add to Home screen&rdquo;.</li>
                <li>Confirm to add Trilok Heights Admin to your phone.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full bg-[#0B1220] dark:bg-[#D9B86A] text-white dark:text-[#0B1220] py-2.5 text-sm font-medium cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 bg-[#92400E] text-white px-3.5 py-2 text-xs font-medium shadow-lg">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Offline mode — showing cached content</span>
    </div>
  );
};
