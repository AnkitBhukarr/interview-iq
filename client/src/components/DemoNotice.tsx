import { useEffect, useState } from 'react';
import { api } from '../lib/api';

// Shown only when the API reports BASIC_DEMO=true (the free Render + Atlas demo, docs/FREE_DEMO.md).
export function DemoNotice() {
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api<{ basicDemo: boolean }>('/deployment', { signal: controller.signal })
      .then(data => setDemo(data.basicDemo)).catch(() => {});
    return () => controller.abort();
  }, []);
  if (!demo) return null;
  return <aside className="card demo-notice" aria-label="Demo limitations">
    <strong>Free practice demo</strong> — Create a new demo account; existing Google Cloud accounts have not been migrated.
    {' '}Hosted AI, voice transcription, code execution and account email are off. The server may take a moment to wake up.
    {' '}Saved work resumes when the server is awake. Use sample information only.
  </aside>;
}
