import type { OrganItem } from '../types/anatomy';

export function speakOrgan(
  item: Pick<OrganItem, 'nameVi' | 'nameEn'>,
  enabled: boolean,
): void {
  if (!enabled) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(item.nameVi ?? item.nameEn);
    utterance.lang = item.nameVi ? 'vi-VN' : 'en-US';
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore browser speech synthesis failures quietly
  }
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}
