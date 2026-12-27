export interface ResolvedMedia {
  /** The URL as entered (normalized to https when no scheme was given). */
  url: string;
  /** URL to load in the stage iframe (YouTube links become embed URLs). */
  embedUrl: string;
  kind: 'youtube' | 'web';
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** Parse YouTube start times such as "90", "90s", "1m30s", "1h2m3s". */
function parseStartSeconds(value: string | null): number | null {
  if (!value) return null;
  const raw = value.trim().toLowerCase();
  if (/^\d+$/.test(raw)) return Number(raw);
  const match = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!match || (!match[1] && !match[2] && !match[3])) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}

function youtubeId(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    return parts[0] && VIDEO_ID.test(parts[0]) ? parts[0] : null;
  }
  if (!YOUTUBE_HOSTS.has(host)) return null;
  if (parts[0] === 'watch') {
    const id = parsed.searchParams.get('v');
    return id && VIDEO_ID.test(id) ? id : null;
  }
  if ((parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'embed' || parts[0] === 'v') && parts[1]) {
    return VIDEO_ID.test(parts[1]) ? parts[1] : null;
  }
  return null;
}

/**
 * Turn a teacher-entered address into something the stage can show.
 * Returns null for empty input or anything that is not an http(s) URL.
 */
export function resolveMediaUrl(input: string): ResolvedMedia | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') return null;

  const id = youtubeId(parsed);
  if (id) {
    const start = parseStartSeconds(parsed.searchParams.get('t') ?? parsed.searchParams.get('start'));
    const embed = new URL(`https://www.youtube.com/embed/${id}`);
    embed.searchParams.set('rel', '0');
    if (start && start > 0) embed.searchParams.set('start', String(start));
    return { url: parsed.toString(), embedUrl: embed.toString(), kind: 'youtube' };
  }
  return { url: parsed.toString(), embedUrl: parsed.toString(), kind: 'web' };
}
