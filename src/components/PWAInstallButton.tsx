import React, { useState } from 'react';
import { Download, MoreVertical, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide automatically when already launched from the Home Screen in standalone mode
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const buttonClasses =
    variant === 'full'
      ? 'w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer'
      : 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClasses}>
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-white border border-slate-200 p-6 shadow-xl text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium text-emerald-700">
                  Shyam Gopika Residency
                </p>
                <h3 className="mt-0.5 text-base font-semibold text-slate-900">
                  {isIOS
                    ? 'Install on iPhone / iPad'
                    : isAndroid
                      ? 'Install on Android'
                      : 'Install Portal as App'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-xs text-slate-600 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700">1.</span>
                  <span>
                    Open this site in <strong className="font-medium text-slate-900">Safari</strong>{' '}
                    and tap the{' '}
                    <span className="inline-flex items-center gap-1 font-medium text-slate-900">
                      Share <Share className="w-3 h-3 inline text-emerald-700" />
                    </span>{' '}
                    button.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700">2.</span>
                  <span>
                    Scroll down and tap{' '}
                    <strong className="font-medium text-slate-900">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700">3.</span>
                  <span>
                    Tap <strong className="font-medium text-slate-900">Add</strong> to launch
                    full-screen like a native app.
                  </span>
                </li>
              </ol>
            ) : isAndroid ? (
              <ol className="mt-4 space-y-2.5 text-xs text-slate-600 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700">1.</span>
                  <span>
                    Open this site in <strong className="font-medium text-slate-900">Chrome</strong>{' '}
                    (outside incognito mode) and tap the{' '}
                    <span className="inline-flex items-center gap-0.5 font-medium text-slate-900">
                      menu <MoreVertical className="w-3 h-3 inline text-emerald-700" />
                    </span>{' '}
                    icon in the top right.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700">2.</span>
                  <span>
                    Tap <strong className="font-medium text-slate-900">Install app</strong> or{' '}
                    <strong className="font-medium text-slate-900">Add to Home screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700">3.</span>
                  <span>
                    Tap <strong className="font-medium text-slate-900">Install</strong> to add the
                    SGR Portal icon to your home screen.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-xs text-slate-600 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700">1.</span>
                  <span>
                    Open your live site URL directly in{' '}
                    <strong className="font-medium text-slate-900">Chrome</strong> or{' '}
                    <strong className="font-medium text-slate-900">Edge</strong> (not inside an
                    embedded preview or incognito window).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-emerald-700">2.</span>
                  <span>
                    Click the <strong className="font-medium text-slate-900">Install</strong> icon
                    in the browser address bar or choose{' '}
                    <strong className="font-medium text-slate-900">Install app</strong> from the
                    browser menu.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-emerald-700 hover:bg-emerald-800 py-2 text-xs font-medium text-white transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
