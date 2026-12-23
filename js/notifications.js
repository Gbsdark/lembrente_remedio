/* ==========================================================================
   js/notifications.js
   Verificador de horários, Web Notifications API, alerta sonoro suave via
   Web Audio API (compatível com iOS/Safari) e lógica de "Adiar 10 min".
   ========================================================================== */

import {
  getLocalDateKey,
  getCurrentTimeHHMM,
  getMedications,
  getDayLogs,
  hasAlertFired,
  markAlertFired,
  setSnoozeForMedication,
  getSnoozesForDate,
  clearSnoozeForMedication
} from './storage.js';

const CHECK_INTERVAL_MS = 15000;
const SNOOZE_DEFAULT_MINUTES = 10;

let audioContext = null;
let audioUnlocked = false;
let schedulerTimerId = null;
let lastKnownDateKey = getLocalDateKey();
let onDueCallback = null;
let onDayChangeCallback = null;
let visibilityBound = false;

/* --------------------------------------------------------------------------
   Status e permissão de Web Notifications
   -------------------------------------------------------------------------- */
export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  return window.Notification.permission;
}

export function isAudioReady() {
  return audioUnlocked;
}

/* --------------------------------------------------------------------------
   Desbloqueio e síntese de som suave via Web Audio API (sem MP3 externo)
   -------------------------------------------------------------------------- */
function getOrCreateAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioContext) {
    audioContext = new AudioCtx();
  }
  return audioContext;
}

/**
 * Deve ser chamado diretamente dentro de um evento de clique/toque do usuário
 * para desbloquear a reprodução de áudio no iOS/Safari e Chrome mobile.
 */
export async function unlockAudio() {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    // Emite um pulso silencioso mínimo para garantir liberação total no iOS
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);

    audioUnlocked = true;
    return true;
  } catch (error) {
    console.warn('Não foi possível desbloquear o áudio:', error);
    return false;
  }
}

/**
 * Reproduz um acorde/sino suave e acolhedor (3 notas curtas em cascata).
 */
export function playGentleChime() {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 523.25, start: 0.0, duration: 0.45, peak: 0.14 },  // Dó 5
      { freq: 659.25, start: 0.18, duration: 0.5, peak: 0.12 },  // Mi 5
      { freq: 783.99, start: 0.36, duration: 0.65, peak: 0.1 }   // Sol 5
    ];

    notes.forEach(({ freq, start, duration, peak }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);

      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.linearRampToValueAtTime(peak, now + start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + start);
      osc.stop(now + start + duration + 0.05);
    });

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([120, 80, 120]);
    }

    return true;
  } catch (error) {
    console.warn('Não foi possível tocar o alerta sonoro:', error);
    return false;
  }
}

/* --------------------------------------------------------------------------
   Solicitação de permissão + desbloqueio de áudio (botão "Ativar Alertas")
   -------------------------------------------------------------------------- */
export async function enableAlerts() {
  const audioOk = await unlockAudio();

  let permission = getNotificationPermission();
  if (permission === 'default' && isNotificationSupported()) {
    try {
      permission = await window.Notification.requestPermission();
    } catch (error) {
      console.warn('Erro ao solicitar permissão de notificação:', error);
      permission = getNotificationPermission();
    }
  }

  // Feedback sonoro bem suave ao ativar para confirmar ao usuário
  if (audioOk) {
    playGentleChime();
  }

  return {
    audioUnlocked: audioOk,
    permission
  };
}

/* --------------------------------------------------------------------------
   Exibição de notificação nativa do sistema (quando permitido)
   -------------------------------------------------------------------------- */
export function showSystemNotification(medication, { isSnooze = false, isTest = false } = {}) {
  if (!isNotificationSupported() || window.Notification.permission !== 'granted') {
    return false;
  }

  const title = isTest
    ? 'Lembrete de Remédios (Teste)'
    : isSnooze
      ? `Lembrete adiado: ${medication.name}`
      : `Hora do remédio: ${medication.name}`;

  const bodyParts = [];
  if (medication.dosage) bodyParts.push(medication.dosage);
  if (medication.time) bodyParts.push(`previsto às ${medication.time}`);
  if (medication.notes) bodyParts.push(medication.notes);

  try {
    const notification = new window.Notification(title, {
      body: bodyParts.join(' • ') || 'Toque para registrar sua dose.',
      tag: isTest ? 'remedios-test' : `remedios-${medication.id}-${getLocalDateKey()}`,
      renotify: true,
      requireInteraction: true
    });

    notification.onclick = () => {
      try {
        window.focus();
      } catch (focusError) {
        console.debug('Focus não permitido:', focusError);
      }
      notification.close();
    };

    return true;
  } catch (error) {
    console.warn('Notificação direta indisponível neste navegador:', error);
    return false;
  }
}

/* --------------------------------------------------------------------------
   Lógica de "Adiar 10 min"
   -------------------------------------------------------------------------- */
export function snoozeMedication(dateKey, medId, minutes = SNOOZE_DEFAULT_MINUTES) {
  const targetTimestampMs = Date.now() + minutes * 60 * 1000;
  setSnoozeForMedication(dateKey, medId, targetTimestampMs);
  return targetTimestampMs;
}

export function formatSnoozeTime(timestampMs) {
  const date = new Date(timestampMs);
  return getCurrentTimeHHMM(date);
}

/* --------------------------------------------------------------------------
   Verificador de horários e mudança de dia
   -------------------------------------------------------------------------- */
export function checkDueMedications() {
  const now = new Date();
  const todayKey = getLocalDateKey(now);

  // Detecta virada de dia com o aplicativo aberto
  if (todayKey !== lastKnownDateKey) {
    lastKnownDateKey = todayKey;
    if (typeof onDayChangeCallback === 'function') {
      onDayChangeCallback(todayKey);
    }
  }

  const currentTime = getCurrentTimeHHMM(now);
  const nowMs = now.getTime();
  const medications = getMedications();
  const dayLogs = getDayLogs(todayKey);
  const snoozes = getSnoozesForDate(todayKey);

  const dueEvents = [];

  medications.forEach((med) => {
    const log = dayLogs[med.id];
    if (log && log.taken) {
      // Já foi tomado hoje: remove qualquer adiamento pendente
      if (med.id in snoozes) {
        clearSnoozeForMedication(todayKey, med.id);
      }
      return;
    }

    // 1. Verifica se existe adiamento ("Adiar 10 min") que chegou ao horário
    const snoozeTarget = snoozes[med.id];
    if (typeof snoozeTarget === 'number' && nowMs >= snoozeTarget) {
      clearSnoozeForMedication(todayKey, med.id);
      dueEvents.push({ medication: med, dateKey: todayKey, isSnooze: true });
      return;
    }

    // 2. Verifica se chegou o horário programado exato do remédio hoje
    if (med.time === currentTime) {
      const alertKey = `${med.id}@${med.time}`;
      if (!hasAlertFired(todayKey, alertKey)) {
        markAlertFired(todayKey, alertKey);
        dueEvents.push({ medication: med, dateKey: todayKey, isSnooze: false });
      }
    }
  });

  if (dueEvents.length > 0) {
    playGentleChime();
    dueEvents.forEach((event) => {
      showSystemNotification(event.medication, { isSnooze: event.isSnooze });
      if (typeof onDueCallback === 'function') {
        onDueCallback(event);
      }
    });
  }
}

export function startNotificationScheduler({ onDue, onDayChange } = {}) {
  onDueCallback = onDue || null;
  onDayChangeCallback = onDayChange || null;
  lastKnownDateKey = getLocalDateKey();

  if (schedulerTimerId !== null) {
    window.clearInterval(schedulerTimerId);
  }

  // Checagem imediata e loop periódico leve
  checkDueMedications();
  schedulerTimerId = window.setInterval(checkDueMedications, CHECK_INTERVAL_MS);

  if (!visibilityBound && typeof document !== 'undefined') {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkDueMedications();
      }
    });
  }
}

export function stopNotificationScheduler() {
  if (schedulerTimerId !== null) {
    window.clearInterval(schedulerTimerId);
    schedulerTimerId = null;
  }
}

export function triggerTestAlert() {
  const sampleMedication = {
    id: 'test-alert',
    name: 'Exemplo: Vitamina D',
    dosage: '1 cápsula',
    time: getCurrentTimeHHMM(),
    notes: 'Este é um alerta de teste para confirmar som e visual.'
  };

  playGentleChime();
  showSystemNotification(sampleMedication, { isTest: true });

  if (typeof onDueCallback === 'function') {
    onDueCallback({
      medication: sampleMedication,
      dateKey: getLocalDateKey(),
      isSnooze: false,
      isTest: true
    });
  }
}
