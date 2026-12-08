import { useEffect, useState } from 'react';
import { api } from '../lib/api';

type Deployment = { basicDemo: boolean; ai?: boolean; voice?: boolean };

const list = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0];

// Shown only when the API reports BASIC_DEMO=true (the free Vercel + Atlas demo, docs/VERCEL.md).
export function DemoNotice() {
  const [info, setInfo] = useState<Deployment | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api<Deployment>('/deployment', { signal: controller.signal }).then(setInfo).catch(() => {});
    return () => controller.abort();
  }, []);
  if (!info?.basicDemo) return null;
  const on = info.ai ? `AI interviews${info.voice ? ' and voice answers' : ''} are on, within the free AI plan's daily limits. ` : '';
  const off = list([...(info.ai ? [] : ['hosted AI']), ...(info.voice ? [] : ['voice transcription']), 'code execution', 'account email']);
  return <aside className="card demo-notice" aria-label="Demo limitations">
    <strong>Free practice demo</strong> — Create a new demo account; existing Google Cloud accounts have not been migrated.
    {' '}{on}{off[0].toUpperCase() + off.slice(1)} are off. The server may take a moment to wake up.
    {' '}Saved work resumes when the server is awake. Use sample information only.
  </aside>;
}
