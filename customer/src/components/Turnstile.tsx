import { useEffect, useRef, useState } from 'react';

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId?: string) => void;
  getResponse?: (widgetId?: string) => string;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
    yvosTurnstileToken?: (token: string) => void;
    yvosTurnstileExpired?: () => void;
    yvosTurnstileError?: () => void;
  }
}

let loader: Promise<TurnstileApi | null> | null = null;

function loadTurnstile(): Promise<TurnstileApi | null> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (loader) return loader;

  loader = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onerror = () => resolve(null);
    document.head.appendChild(script);

    const started = Date.now();
    const timer = window.setInterval(() => {
      if (window.turnstile) {
        window.clearInterval(timer);
        resolve(window.turnstile);
      } else if (Date.now() - started > 10000) {
        window.clearInterval(timer);
        resolve(null);
      }
    }, 100);
  });

  return loader;
}

type Props = {
  token: string;
  onToken: (token: string) => void;
  onExpired: () => void;
  onError: () => void;
  challengeKey: number;
};

export default function Turnstile({ token, onToken, onExpired, onError, challengeKey }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;

  const tokenRef = useRef(onToken);
  const expiredRef = useRef(onExpired);
  const errorRef = useRef(onError);
  tokenRef.current = onToken;
  expiredRef.current = onExpired;
  errorRef.current = onError;

  useEffect(() => {
    if (!siteKey) {
      if (import.meta.env.DEV) {
        const timer = window.setTimeout(() => tokenRef.current('dev-turnstile-token'), 50);
        return () => window.clearTimeout(timer);
      }
      setFailed(true);
      return;
    }

    let disposed = false;
    let widgetId: string | undefined;
    let pollTimer: number | undefined;
    let lastResponse = '';
    setFailed(false);

    window.yvosTurnstileToken = (next) => tokenRef.current(next);
    window.yvosTurnstileExpired = () => expiredRef.current();
    window.yvosTurnstileError = () => errorRef.current();

    void loadTurnstile().then((api) => {
      if (disposed || !api || !container.current) {
        if (!disposed) setFailed(true);
        return;
      }
      widgetId = api.render(container.current, {
        sitekey: siteKey,
        theme: 'auto',
        callback: 'yvosTurnstileToken',
        'expired-callback': 'yvosTurnstileExpired',
        'error-callback': 'yvosTurnstileError',
      });

      if (api.getResponse) {
        pollTimer = window.setInterval(() => {
          if (disposed) return;
          const response = api.getResponse?.(widgetId);
          if (response && response !== lastResponse) {
            lastResponse = response;
            tokenRef.current(response);
          }
        }, 300);
      }
    });

    return () => {
      disposed = true;
      if (pollTimer) window.clearInterval(pollTimer);
      if (widgetId) window.turnstile?.reset(widgetId);
      if (container.current) container.current.replaceChildren();
    };
  }, [siteKey, challengeKey]);

  return (
    <div className="turnstile-field">
      <div ref={container} className="turnstile-widget" role="group" aria-label="Verification" />
      {failed && (
        <p className="field-error" role="alert">
          Verification is unavailable. Please refresh and try again.
        </p>
      )}
      {siteKey && !token && !failed && (
        <p className="hint" role="status">
          Waiting for the security check to finish.
        </p>
      )}
    </div>
  );
}
