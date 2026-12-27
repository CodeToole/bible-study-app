import type { ResolvedMedia } from './mediaUrl';
import type { Slide } from '../types/teach';

/**
 * Live output sync between the Go Live operator console and the second-monitor
 * Audience Output window (?view=output).
 *
 * Transport: BroadcastChannel('bible-study-live-output') plus a localStorage
 * fallback (storage events) so it works across windows/tabs on the same origin.
 * The latest live state is always saved under 'bible-study-live-output-state'
 * so a newly opened Audience window can paint immediately.
 */

export const LIVE_OUTPUT_CHANNEL = 'bible-study-live-output';
export const LIVE_OUTPUT_STATE_KEY = 'bible-study-live-output-state';
const LIVE_OUTPUT_MESSAGE_KEY = 'bible-study-live-output-message';
const AUDIENCE_PRESENCE_PREFIX = 'bible-study-live-output-audience:';

export type OutputState = 'live' | 'logo' | 'black' | 'clear';

export interface LogoSettings {
  title: string;
  subtitle: string;
}

export const LOGO_KEY = 'bible-study-logo-screen';
export const DEFAULT_LOGO: LogoSettings = { title: 'Bible Study', subtitle: '' };

export function readLogo(): LogoSettings {
  try {
    const raw = localStorage.getItem(LOGO_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LogoSettings>;
      return {
        title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : DEFAULT_LOGO.title,
        subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : '',
      };
    }
  } catch {
    // Ignore unreadable storage.
  }
  return DEFAULT_LOGO;
}

/** What the audience sees. Speaker notes are deliberately never included. */
export interface LiveOutputState {
  output: OutputState;
  slide: Slide | null;
  overlay: ResolvedMedia | null;
  overlayLabel: string;
  logo: LogoSettings;
  scheduleTitle: string;
  index: number;
  total: number;
  updatedAt: number;
}

export function idleLiveState(): LiveOutputState {
  return {
    output: 'logo',
    slide: null,
    overlay: null,
    overlayLabel: '',
    logo: readLogo(),
    scheduleTitle: '',
    index: 0,
    total: 0,
    updatedAt: 0,
  };
}

type SyncMessage =
  | { type: 'STATE'; state: LiveOutputState; from: string }
  | { type: 'REQUEST_STATE'; from: string }
  | { type: 'AUDIENCE_HELLO'; from: string }
  | { type: 'AUDIENCE_HEARTBEAT'; from: string }
  | { type: 'AUDIENCE_BYE'; from: string }
  | { type: 'OPERATOR_BYE'; from: string };

function stripSpeakerNotes(slide: Slide | null): Slide | null {
  if (!slide) return null;
  return { ...slide, speakerNotes: '' };
}

function sanitizeState(value: unknown): LiveOutputState | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<LiveOutputState>;
  const output: OutputState =
    raw.output === 'live' || raw.output === 'logo' || raw.output === 'black' || raw.output === 'clear' ? raw.output : 'logo';
  const logo =
    raw.logo && typeof raw.logo.title === 'string'
      ? { title: raw.logo.title, subtitle: typeof raw.logo.subtitle === 'string' ? raw.logo.subtitle : '' }
      : readLogo();
  return {
    output,
    slide: raw.slide && typeof raw.slide === 'object' ? stripSpeakerNotes(raw.slide as Slide) : null,
    overlay: raw.overlay && typeof raw.overlay === 'object' && typeof raw.overlay.embedUrl === 'string' ? raw.overlay : null,
    overlayLabel: typeof raw.overlayLabel === 'string' ? raw.overlayLabel : '',
    logo,
    scheduleTitle: typeof raw.scheduleTitle === 'string' ? raw.scheduleTitle : '',
    index: typeof raw.index === 'number' ? raw.index : 0,
    total: typeof raw.total === 'number' ? raw.total : 0,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
  };
}

export function readSavedLiveState(): LiveOutputState | null {
  try {
    const raw = localStorage.getItem(LIVE_OUTPUT_STATE_KEY);
    return raw ? sanitizeState(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function saveLiveState(state: LiveOutputState) {
  try {
    localStorage.setItem(LIVE_OUTPUT_STATE_KEY, JSON.stringify(state));
  } catch {
    // Storage may be unavailable; BroadcastChannel still works.
  }
}

function openChannel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(LIVE_OUTPUT_CHANNEL) : null;
  } catch {
    return null;
  }
}

/** Send over BroadcastChannel and, as a fallback, through a localStorage write (fires 'storage' in other windows). */
function createTransport(onMessage: (message: SyncMessage) => void) {
  const channel = openChannel();
  const seen = new Set<string>();
  const handle = (payload: unknown) => {
    if (!payload || typeof payload !== 'object') return;
    const wrapped = payload as { id?: string; message?: SyncMessage };
    if (!wrapped.message || typeof wrapped.message.type !== 'string') return;
    if (wrapped.id) {
      if (seen.has(wrapped.id)) return;
      seen.add(wrapped.id);
      if (seen.size > 200) seen.clear();
    }
    onMessage(wrapped.message);
  };
  if (channel) channel.onmessage = (event) => handle(event.data);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== LIVE_OUTPUT_MESSAGE_KEY || !event.newValue) return;
    try {
      handle(JSON.parse(event.newValue));
    } catch {
      // Ignore malformed messages.
    }
  };
  window.addEventListener('storage', onStorage);
  return {
    send(message: SyncMessage) {
      const wrapped = { id: crypto.randomUUID(), message, at: Date.now() };
      try {
        channel?.postMessage(wrapped);
      } catch {
        // Ignore channel errors.
      }
      try {
        localStorage.setItem(LIVE_OUTPUT_MESSAGE_KEY, JSON.stringify(wrapped));
      } catch {
        // Ignore storage errors.
      }
    },
    close() {
      window.removeEventListener('storage', onStorage);
      channel?.close();
    },
  };
}

const HEARTBEAT_MS = 2000;
const AUDIENCE_TIMEOUT_MS = 6500;

/* ------------------------------------------------------------------ */
/* Operator side                                                       */
/* ------------------------------------------------------------------ */

export interface OperatorSync {
  publish(state: Omit<LiveOutputState, 'updatedAt'>): void;
  close(): void;
}

export function createOperatorSync(onAudienceChange: (connected: boolean, count: number) => void): OperatorSync {
  const selfId = crypto.randomUUID();
  let current: LiveOutputState = readSavedLiveState() ?? idleLiveState();
  const audiences = new Map<string, number>();
  let lastReported = '';

  const report = () => {
    const now = Date.now();
    for (const [id, at] of audiences) {
      if (now - at > AUDIENCE_TIMEOUT_MS) audiences.delete(id);
    }
    const signature = [...audiences.keys()].sort().join(',');
    if (signature !== lastReported) {
      lastReported = signature;
      onAudienceChange(audiences.size > 0, audiences.size);
    }
  };

  const scanPresence = () => {
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(AUDIENCE_PRESENCE_PREFIX)) continue;
        const at = Number(localStorage.getItem(key));
        const id = key.slice(AUDIENCE_PRESENCE_PREFIX.length);
        if (Number.isFinite(at) && Date.now() - at <= AUDIENCE_TIMEOUT_MS) {
          audiences.set(id, Math.max(audiences.get(id) ?? 0, at));
        } else if (Date.now() - at > AUDIENCE_TIMEOUT_MS * 4) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore storage errors.
    }
    report();
  };

  const transport = createTransport((message) => {
    if (message.from === selfId) return;
    switch (message.type) {
      case 'REQUEST_STATE':
      case 'AUDIENCE_HELLO':
        audiences.set(message.from, Date.now());
        // Another operator instance (Teach Mode vs Go Live) may have published since; use the saved state.
        current = readSavedLiveState() ?? current;
        transport.send({ type: 'STATE', state: current, from: selfId });
        report();
        break;
      case 'AUDIENCE_HEARTBEAT':
        audiences.set(message.from, Date.now());
        report();
        break;
      case 'AUDIENCE_BYE':
        audiences.delete(message.from);
        report();
        break;
      default:
        break;
    }
  });

  const timer = window.setInterval(scanPresence, 1000);
  scanPresence();

  return {
    publish(next) {
      current = { ...next, slide: stripSpeakerNotes(next.slide), updatedAt: Date.now() };
      saveLiveState(current);
      transport.send({ type: 'STATE', state: current, from: selfId });
    },
    close() {
      window.clearInterval(timer);
      transport.close();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Audience side                                                       */
/* ------------------------------------------------------------------ */

export interface AudienceSync {
  close(): void;
}

export function createAudienceSync(onState: (state: LiveOutputState) => void): AudienceSync {
  const selfId = crypto.randomUUID();
  const presenceKey = AUDIENCE_PRESENCE_PREFIX + selfId;

  const saved = readSavedLiveState();
  if (saved) onState(saved);

  const transport = createTransport((message) => {
    if (message.type === 'STATE') {
      const state = sanitizeState(message.state);
      if (state) onState(state);
    }
  });

  const writePresence = () => {
    try {
      localStorage.setItem(presenceKey, String(Date.now()));
    } catch {
      // Ignore.
    }
  };

  writePresence();
  transport.send({ type: 'AUDIENCE_HELLO', from: selfId });
  transport.send({ type: 'REQUEST_STATE', from: selfId });

  const heartbeat = window.setInterval(() => {
    writePresence();
    transport.send({ type: 'AUDIENCE_HEARTBEAT', from: selfId });
  }, HEARTBEAT_MS);

  // If the operator has not answered yet (e.g. it opened later), ask again a few times.
  let retries = 0;
  const retry = window.setInterval(() => {
    retries += 1;
    transport.send({ type: 'REQUEST_STATE', from: selfId });
    if (retries >= 5) window.clearInterval(retry);
  }, 1000);

  const bye = () => {
    transport.send({ type: 'AUDIENCE_BYE', from: selfId });
    try {
      localStorage.removeItem(presenceKey);
    } catch {
      // Ignore.
    }
  };
  window.addEventListener('pagehide', bye);
  window.addEventListener('beforeunload', bye);

  return {
    close() {
      window.clearInterval(heartbeat);
      window.clearInterval(retry);
      window.removeEventListener('pagehide', bye);
      window.removeEventListener('beforeunload', bye);
      bye();
      transport.close();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Opening / focusing the Audience window                              */
/* ------------------------------------------------------------------ */

export const AUDIENCE_WINDOW_NAME = 'bible-study-audience-output';

export function audienceOutputUrl(): string {
  const url = new URL(window.location.href);
  url.search = '?view=output';
  url.hash = '';
  return url.toString();
}

export function isAudienceOutputLocation(location: Location = window.location): boolean {
  const params = new URLSearchParams(location.search);
  return params.get('view') === 'output' || location.pathname.replace(/\/+$/, '') === '/output';
}

let audienceWindow: Window | null = null;

/** Opens the Audience Output window, or focuses it if it is already open. Returns false if the popup was blocked. */
export function openAudienceWindow(): boolean {
  if (audienceWindow && !audienceWindow.closed) {
    audienceWindow.focus();
    return true;
  }
  const opened = window.open(audienceOutputUrl(), AUDIENCE_WINDOW_NAME, 'popup=yes,width=1280,height=720');
  if (!opened) return false;
  audienceWindow = opened;
  opened.focus();
  return true;
}

export function isAudienceWindowOpen(): boolean {
  return Boolean(audienceWindow && !audienceWindow.closed);
}
