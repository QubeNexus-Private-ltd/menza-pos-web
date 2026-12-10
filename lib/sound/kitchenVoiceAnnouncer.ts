import { apiClient } from '@/lib/api/client';

export type KdsAudioMode = 'mute' | 'chime' | 'voice';
export type KdsVoiceLanguage = 'en' | 'hi' | 'hinglish' | 'both';

export interface KdsVoiceSettings {
  mode: KdsAudioMode;
  language: KdsVoiceLanguage;
  speakNewOrder: boolean;
  speakReady: boolean;
  includeItems: boolean;
}

export interface KdsAnnouncementItem {
  itemName?: string;
  quantity?: number;
}

export interface KdsOrderAnnouncementPayload {
  orderId: number;
  pickupToken?: string | null;
  tokenNumber?: number | string | null;
  orderNumber?: string | null;
  tableName?: string | null;
  orderTypeName?: string | null;
  roundNumber?: number;
  ticketVersion?: number;
  isAddOn?: boolean;
  items?: KdsAnnouncementItem[];
}

export const DEFAULT_KDS_VOICE_SETTINGS: KdsVoiceSettings = {
  mode: 'voice',
  language: 'en',
  speakNewOrder: true,
  speakReady: true,
  includeItems: true,
};

const STORAGE_KEY = 'menza_kds_voice_settings_v1';
const MANUAL_REPLAY_STORAGE_PREFIX = 'menza_kds_manual_replays_v1_';
const DEDUPE_TTL_MS = 10_000;
const MAX_QUEUE_LENGTH = 6;
const MAX_AUDIO_CACHE = 40;
export const MAX_MANUAL_REPLAYS_PER_STAGE = 2;

let sharedAudioCtx: AudioContext | null = null;
const recentEvents = new Map<string, number>();
const audioBlobCache = new Map<string, Blob>();

interface QueuedAnnouncement {
  eventKey: string;
  kind: 'new_order' | 'order_ready';
  enText: string;
  hiText: string;
  hinglishText: string;
  settings: KdsVoiceSettings;
  isManual?: boolean;
}

const announcementQueue: QueuedAnnouncement[] = [];
let isProcessingQueue = false;
let currentSettingsSnapshot: KdsVoiceSettings = DEFAULT_KDS_VOICE_SETTINGS;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
  }
  if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function loadKdsVoiceSettings(): KdsVoiceSettings {
  if (typeof window === 'undefined') return DEFAULT_KDS_VOICE_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_KDS_VOICE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<KdsVoiceSettings>;
    return {
      mode: parsed.mode === 'mute' || parsed.mode === 'chime' || parsed.mode === 'voice' ? parsed.mode : 'voice',
      language:
        parsed.language === 'en' ||
        parsed.language === 'hi' ||
        parsed.language === 'hinglish' ||
        parsed.language === 'both'
          ? parsed.language
          : 'en',
      speakNewOrder: parsed.speakNewOrder !== false,
      speakReady: parsed.speakReady !== false,
      includeItems: parsed.includeItems !== false,
    };
  } catch {
    return DEFAULT_KDS_VOICE_SETTINGS;
  }
}

export function saveKdsVoiceSettings(settings: KdsVoiceSettings): void {
  currentSettingsSnapshot = settings;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Unlocks browser AudioContext & warms up SpeechSynthesis voice list on first user click.
 */
export function unlockKitchenAudio(): void {
  getSharedAudioContext();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
    } catch {
      // Ignore WebView speech synthesis quirks
    }
  }
}

export function playKitchenBellChime(kind: 'new_order' | 'order_ready' = 'new_order'): Promise<void> {
  return new Promise((resolve) => {
    try {
      const ctx = getSharedAudioContext();
      if (!ctx) {
        resolve();
        return;
      }

      const now = ctx.currentTime;
      const firstFreq = kind === 'order_ready' ? 659.25 : 587.33;
      const secondFreq = kind === 'order_ready' ? 987.77 : 880;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(firstFreq, now);
      gain1.gain.setValueAtTime(0.18, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.23);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(secondFreq, now + 0.11);
      gain2.gain.setValueAtTime(0.22, now + 0.11);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.11);
      osc2.stop(now + 0.39);

      window.setTimeout(resolve, 340);
    } catch {
      resolve();
    }
  });
}

function extractSpokenToken(payload: KdsOrderAnnouncementPayload): string {
  const numeric = payload.tokenNumber;
  if (typeof numeric === 'number' && Number.isFinite(numeric) && numeric > 0) {
    return String(Math.trunc(numeric));
  }
  const raw = String(payload.pickupToken || payload.tokenNumber || '').trim();
  if (raw) {
    const match = raw.match(/\d+/);
    if (match) {
      const parsed = parseInt(match[0], 10);
      if (!Number.isNaN(parsed) && parsed > 0) {
        return String(parsed);
      }
    }
    return raw;
  }
  return String(payload.orderId);
}

function formatItemsForSpeech(items: KdsAnnouncementItem[] | undefined, language: 'en' | 'hi'): string {
  if (!Array.isArray(items) || items.length === 0) return '';

  const cleaned = items
    .map((item) => {
      const name = String(item.itemName || '').trim();
      const qty = Number(item.quantity || 1);
      if (!name) return null;
      return qty > 1 ? `${qty} ${name}` : name;
    })
    .filter((entry): entry is string => Boolean(entry));

  if (cleaned.length === 0) return '';

  const preview = cleaned.slice(0, 3).join(', ');
  const remaining = cleaned.length - 3;
  if (remaining > 0) {
    return language === 'hi'
      ? ` ${preview}, और ${remaining} अन्य आइटम।`
      : ` ${preview}, and ${remaining} more items.`;
  }
  return ` ${preview}.`;
}

function buildAnnouncementScripts(
  kind: 'new_order' | 'order_ready',
  payload: KdsOrderAnnouncementPayload,
  includeItems = true
): { enText: string; hiText: string; hinglishText: string } {
  const token = extractSpokenToken(payload);
  const tableLabel = payload.tableName?.trim() || '';
  const hasDineInTable =
    Boolean(tableLabel) &&
    !['COUNTER', 'SELF PICKUP', 'SELF-PICKUP', 'DELIVERY', 'DINE-IN'].includes(tableLabel.toUpperCase());

  const enLocation = hasDineInTable ? `, for ${tableLabel}` : '';
  const hiLocation = hasDineInTable ? `, ${tableLabel}` : '';
  const hiAddOnTarget = hasDineInTable ? tableLabel : 'काउंटर';
  const hinglishAddOnTarget = hasDineInTable ? tableLabel : 'Counter';

  const enItems = includeItems ? formatItemsForSpeech(payload.items, 'en') : '';
  const hiItems = includeItems ? formatItemsForSpeech(payload.items, 'hi') : '';

  if (kind === 'new_order') {
    const enPrefix = payload.isAddOn
      ? `Additional order received${enLocation}. Token number ${token}.`
      : `New order received. Token number ${token}${enLocation}.`;
    const hiPrefix = payload.isAddOn
      ? `${hiAddOnTarget} के लिए अतिरिक्त ऑर्डर प्राप्त हुआ है। टोकन नंबर ${token}।`
      : `नया ऑर्डर प्राप्त हुआ है। टोकन नंबर ${token}${hiLocation}।`;
    const hinglishPrefix = payload.isAddOn
      ? `${hinglishAddOnTarget} के लिए add-on order प्राप्त हुआ है। Token ${token}।`
      : `नया order प्राप्त हुआ है। Token number ${token}${hiLocation}।`;

    return {
      enText: `${enPrefix}${enItems}`,
      hiText: `${hiPrefix}${hiItems}`,
      hinglishText: `${hinglishPrefix}${hiItems}`,
    };
  }

  return {
    enText: `Token number ${token}${enLocation}, is ready for pickup.${enItems}`,
    hiText: `टोकन नंबर ${token}${hiLocation} का ऑर्डर तैयार हो चुका है।${hiItems}`,
    hinglishText: `Token number ${token}${hiLocation} का order तैयार हो चुका है।${hiItems}`,
  };
}

function pickPreferredBrowserVoice(lang: 'en' | 'hi'): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const targetPrefix = lang === 'hi' ? 'hi' : 'en-in';
  const preferredKeywords =
    lang === 'hi'
      ? ['swara', 'madhur', 'natural', 'google', 'hindi']
      : ['neerja', 'prabhat', 'natural', 'google', 'india'];

  const exactMatches = voices.filter((v) => v.lang.toLowerCase().startsWith(targetPrefix));
  const pool =
    exactMatches.length > 0
      ? exactMatches
      : lang === 'en'
      ? voices.filter((v) => v.lang.toLowerCase().startsWith('en'))
      : voices;

  for (const kw of preferredKeywords) {
    const found = pool.find((v) => v.name.toLowerCase().includes(kw));
    if (found) return found;
  }

  return pool[0] || null;
}

function speakWithBrowserFallback(text: string, lang: 'en' | 'hi'): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
      resolve();
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
      utterance.rate = 1.02;
      utterance.pitch = 1.0;

      const voice = pickPreferredBrowserVoice(lang);
      if (voice) {
        utterance.voice = voice;
      }

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const safetyTimer = window.setTimeout(done, 10_000);
      utterance.onend = () => {
        window.clearTimeout(safetyTimer);
        done();
      };
      utterance.onerror = () => {
        window.clearTimeout(safetyTimer);
        done();
      };

      window.speechSynthesis.speak(utterance);
    } catch {
      resolve();
    }
  });
}

function playBlobAudio(blob: Blob): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false);
      return;
    }
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    let settled = false;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(ok);
    };

    const safetyTimer = window.setTimeout(() => finish(true), 12_000);
    audio.onended = () => {
      window.clearTimeout(safetyTimer);
      finish(true);
    };
    audio.onerror = () => {
      window.clearTimeout(safetyTimer);
      finish(false);
    };

    audio.play().catch(() => {
      window.clearTimeout(safetyTimer);
      finish(false);
    });
  });
}

async function fetchNeuralTtsBlob(text: string, lang: 'en' | 'hi'): Promise<Blob | null> {
  const key = `${lang}|${text}`;
  const cached = audioBlobCache.get(key);
  if (cached) return cached;

  try {
    const response = await apiClient.post(
      '/VoiceOrder/tts',
      { text, language: lang },
      {
        responseType: 'blob',
        timeout: 7000,
      }
    );

    if (response.status === 200 && response.data instanceof Blob && response.data.size > 0) {
      if (audioBlobCache.size >= MAX_AUDIO_CACHE) {
        const firstKey = audioBlobCache.keys().next().value;
        if (firstKey) audioBlobCache.delete(firstKey);
      }
      audioBlobCache.set(key, response.data);
      return response.data;
    }
  } catch {
    // Fallback cleanly to browser voice on network or unconfigured speech error
  }
  return null;
}

async function speakCleanText(text: string, lang: 'en' | 'hi'): Promise<void> {
  if (!text.trim()) return;

  const blob = await fetchNeuralTtsBlob(text, lang);
  if (blob) {
    const played = await playBlobAudio(blob);
    if (played) return;
  }

  await speakWithBrowserFallback(text, lang);
}

async function processQueue(): Promise<void> {
  if (isProcessingQueue) return;
  isProcessingQueue = true;

  try {
    while (announcementQueue.length > 0) {
      const next = announcementQueue.shift();
      if (!next) break;

      if (!next.isManual && currentSettingsSnapshot.mode === 'mute') {
        announcementQueue.length = 0;
        break;
      }

      await playKitchenBellChime(next.kind);

      if (!next.isManual && next.settings.mode !== 'voice') {
        continue;
      }

      if (next.settings.language === 'en') {
        await speakCleanText(next.enText, 'en');
      } else if (next.settings.language === 'hi') {
        await speakCleanText(next.hiText, 'hi');
      } else if (next.settings.language === 'hinglish') {
        await speakCleanText(next.hinglishText, 'hi');
      } else {
        await speakCleanText(next.enText, 'en');
        if (next.isManual || currentSettingsSnapshot.mode === 'voice') {
          await speakCleanText(next.hiText, 'hi');
        }
      }
    }
  } finally {
    isProcessingQueue = false;
  }
}

function pruneDedupeCache(now: number): void {
  for (const [k, expiresAt] of recentEvents.entries()) {
    if (expiresAt <= now) {
      recentEvents.delete(k);
    }
  }
}

function enqueueAnnouncement(
  kind: 'new_order' | 'order_ready',
  payload: KdsOrderAnnouncementPayload,
  settings: KdsVoiceSettings,
  options?: { isManual?: boolean }
): void {
  const isManual = Boolean(options?.isManual);
  const { enText, hiText, hinglishText } = buildAnnouncementScripts(kind, payload, settings.includeItems !== false);
  const versionPart = kind === 'new_order' ? payload.roundNumber || 1 : payload.ticketVersion || 1;
  const eventKey = `${kind}:${payload.orderId}:${versionPart}${isManual ? `:manual:${Date.now()}` : ''}`;

  if (announcementQueue.length >= MAX_QUEUE_LENGTH) {
    if (isManual) {
      announcementQueue.pop();
    } else {
      announcementQueue.shift();
    }
  }

  const entry: QueuedAnnouncement = {
    eventKey,
    kind,
    enText,
    hiText,
    hinglishText,
    settings,
    isManual,
  };

  if (isManual) {
    // Manual replay jumps ahead of buffered automatic announcements for instant pass feedback
    announcementQueue.unshift(entry);
  } else {
    announcementQueue.push(entry);
  }

  void processQueue();
}

export function announceKitchenEvent(
  kind: 'new_order' | 'order_ready',
  payload: KdsOrderAnnouncementPayload,
  settings: KdsVoiceSettings
): void {
  currentSettingsSnapshot = settings;
  if (settings.mode === 'mute') return;
  if (kind === 'new_order' && !settings.speakNewOrder) return;
  if (kind === 'order_ready' && !settings.speakReady) return;

  const now = Date.now();
  pruneDedupeCache(now);

  const versionPart = kind === 'new_order' ? payload.roundNumber || 1 : payload.ticketVersion || 1;
  const eventKey = `${kind}:${payload.orderId}:${versionPart}`;
  if (recentEvents.has(eventKey)) {
    return;
  }
  recentEvents.set(eventKey, now + DEDUPE_TTL_MS);

  enqueueAnnouncement(kind, payload, settings, { isManual: false });
}

export function replayKitchenEvent(
  kind: 'new_order' | 'order_ready',
  payload: KdsOrderAnnouncementPayload,
  settings: KdsVoiceSettings
): void {
  unlockKitchenAudio();
  const manualSettings: KdsVoiceSettings = { ...settings, mode: 'voice' };
  enqueueAnnouncement(kind, payload, manualSettings, { isManual: true });
}

export function loadManualReplayCounts(restId: number): Record<string, number> {
  if (typeof window === 'undefined' || !restId) return {};
  try {
    const raw = window.sessionStorage.getItem(`${MANUAL_REPLAY_STORAGE_PREFIX}${restId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed || {})) {
      const num = Number(val);
      if (Number.isFinite(num) && num > 0) {
        clean[key] = Math.min(MAX_MANUAL_REPLAYS_PER_STAGE, Math.trunc(num));
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveManualReplayCounts(restId: number, counts: Record<string, number>): void {
  if (typeof window === 'undefined' || !restId) return;
  try {
    const entries = Object.entries(counts);
    const trimmed = entries.length > 200 ? Object.fromEntries(entries.slice(-200)) : counts;
    window.sessionStorage.setItem(`${MANUAL_REPLAY_STORAGE_PREFIX}${restId}`, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export async function testKitchenVoice(settings: KdsVoiceSettings): Promise<void> {
  currentSettingsSnapshot = settings;
  unlockKitchenAudio();

  const sample: KdsOrderAnnouncementPayload = {
    orderId: 12,
    pickupToken: 'TK-012',
    tokenNumber: 12,
    tableName: 'Table 4',
    items: [
      { itemName: 'Paneer Tikka', quantity: 2 },
      { itemName: 'Butter Naan', quantity: 1 },
    ],
  };

  const scripts = buildAnnouncementScripts('order_ready', sample, settings.includeItems !== false);
  await playKitchenBellChime('order_ready');

  if (settings.mode !== 'voice') return;

  if (settings.language === 'en') {
    await speakCleanText(scripts.enText, 'en');
  } else if (settings.language === 'hi') {
    await speakCleanText(scripts.hiText, 'hi');
  } else if (settings.language === 'hinglish') {
    await speakCleanText(scripts.hinglishText, 'hi');
  } else {
    await speakCleanText(scripts.enText, 'en');
    await speakCleanText(scripts.hiText, 'hi');
  }
}
