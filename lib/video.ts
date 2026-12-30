/** How to play a video from its address: YouTube and Vimeo in their player, a file by itself. */
export function playable(address: string): { kind: 'player' | 'file'; src: string } | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  const host = url.hostname.replace(/^(www|m)\./, '');
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? url.pathname.slice(1) : (url.searchParams.get('v') ?? url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1]);
    return id && /^[\w-]{6,20}$/.test(id) ? { kind: 'player', src: `https://www.youtube-nocookie.com/embed/${id}` } : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = url.pathname.match(/^\/(?:video\/)?(\d+)/)?.[1];
    return id ? { kind: 'player', src: `https://player.vimeo.com/video/${id}` } : null;
  }
  return /\.(mp4|webm)$/i.test(url.pathname) ? { kind: 'file', src: address } : null;
}
