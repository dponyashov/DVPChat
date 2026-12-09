const MUTED_CHATS_KEY = "ec_muted_chats";

export function getMutedChatIds(): Set<string> {
  try {
    const raw = localStorage.getItem(MUTED_CHATS_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

export function isChatMuted(chatId: string): boolean {
  return getMutedChatIds().has(chatId);
}

export function toggleChatMute(chatId: string): boolean {
  const set = getMutedChatIds();
  let muted: boolean;
  if (set.has(chatId)) {
    set.delete(chatId);
    muted = false;
  } else {
    set.add(chatId);
    muted = true;
  }
  localStorage.setItem(MUTED_CHATS_KEY, JSON.stringify(Array.from(set)));
  return muted;
}

export function playNotificationSound() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5

    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Игнорируем, если браузер заблокировал автоплей до первого клика
  }
}

export function showBrowserNotification(title: string, body: string) {
  playNotificationSound();

  if (typeof Notification === "undefined") return;
  if (Notification.permission === "granted") {
    new Notification(title, { body });
  } else if (Notification.permission === "default") {
    Notification.requestPermission().then((perm) => {
      if (perm === "granted") {
        new Notification(title, { body });
      }
    });
  }
}
