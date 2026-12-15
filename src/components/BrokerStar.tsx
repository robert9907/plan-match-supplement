// Hidden broker unlock star (gold ☆/★). Renders the Plan Match passkey page in
// an iframe and reports its state. Rates only load after a real fingerprint /
// passkey unlock verified server-side by planmatch.generationhealth.me.

import { useEffect, useRef } from 'react';

export const STAR_ORIGIN = 'https://planmatch.generationhealth.me';

export type StarState = 'ready' | 'unlocked' | 'locked';

export function BrokerStar({ onState }: { onState: (s: StarState) => void }) {
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.origin !== STAR_ORIGIN) return;
      if (e.source !== frameRef.current?.contentWindow) return;
      const d = e.data as { gh?: string; state?: string } | null;
      if (!d || d.gh !== 'broker-star') return;
      if (d.state === 'ready' || d.state === 'unlocked' || d.state === 'locked') onState(d.state);
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onState]);

  return (
    <iframe
      ref={frameRef}
      src={`${STAR_ORIGIN}/broker-star.html`}
      title="Broker access"
      allow="publickey-credentials-get *"
      scrolling="no"
      width={30}
      height={30}
      style={{
        colorScheme: 'light',
        border: 0,
        width: 30,
        height: 30,
        background: 'transparent',
        overflow: 'hidden',
        verticalAlign: 'middle',
      }}
    />
  );
}
