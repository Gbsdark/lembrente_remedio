/* ==========================================================================
   js/storage.js
   Camada de persistência local (localStorage) indexada por data ISO local
   YYYY-MM-DD, garantindo zero perda de histórico na virada do dia.
   ========================================================================== */

const STORAGE_KEYS = {
  medications: 'remedios_pwa_medications_v1',
  logs: 'remedios_pwa_logs_v1',
  alertState: 'remedios_pwa_alert_state_v1',
  prefs: 'remedios_pwa_ui_prefs_v1'
};

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEKDAY_FULL = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado'
];
const MONTH_FULL = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro'
];

/* --------------------------------------------------------------------------
   Helpers seguros de JSON e localStorage
   -------------------------------------------------------------------------- */
function safeReadJSON(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch (error) {
    console.warn(`Falha ao ler ${key} do localStorage:`, error);
    return fallback;
  }
}

function safeWriteJSON(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(`Falha ao salvar ${key} no localStorage:`, error);
    return false;
  }
}

function generateId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return `med_${window.crypto.randomUUID()}`;
  }
  return `med_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function pad2(num) {
  return String(num).padStart(2, '0');
}

/* --------------------------------------------------------------------------
   Helpers de data e hora no fuso horário LOCAL (nunca desloca por UTC)
   -------------------------------------------------------------------------- */
export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

export function getCurrentTimeHHMM(date = new Date()) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function parseDateKey(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function addDaysToDateKey(dateKey, offsetDays) {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + offsetDays);
  return getLocalDateKey(date);
}

/**
 * Retorna array de chaves ISO em ordem cronológica (mais antiga -> hoje).
 * Com daysBack = 15, retorna 16 dias (15 anteriores + hoje).
 */
export function getRecentDateKeys(daysBack = 15, referenceDateKey = getLocalDateKey()) {
  const keys = [];
  for (let i = daysBack; i >= 0; i -= 1) {
    keys.push(addDaysToDateKey(referenceDateKey, -i));
  }
  return keys;
}

export function formatWeekdayShort(dateKey) {
  const date = parseDateKey(dateKey);
  return WEEKDAY_SHORT[date.getDay()];
}

export function formatDayNumber(dateKey) {
  return dateKey.slice(8, 10);
}

export function formatShortDate(dateKey) {
  const [, month, day] = dateKey.split('-');
  return `${day}/${month}`;
}

export function formatFullDate(dateKey) {
  const date = parseDateKey(dateKey);
  const day = pad2(date.getDate());
  const month = MONTH_FULL[date.getMonth()];
  const weekday = WEEKDAY_FULL[date.getDay()];
  return `${weekday}, ${day} de ${month}`;
}

export function formatRelativeDayLabel(dateKey, todayKey = getLocalDateKey()) {
  if (dateKey === todayKey) return 'Hoje';
  if (dateKey === addDaysToDateKey(todayKey, -1)) return 'Ontem';
  return formatFullDate(dateKey);
}

/* --------------------------------------------------------------------------
   CRUD de Medicamentos
   -------------------------------------------------------------------------- */
function normalizeMedication(input, existing = null) {
  const nowIso = new Date().toISOString();
  const time = String(input.time || '').trim();
  return {
    id: existing ? existing.id : String(input.id || generateId()),
    name: String(input.name || '').trim().slice(0, 80),
    dosage: String(input.dosage || '').trim().slice(0, 40),
    time: TIME_PATTERN.test(time) ? time : '08:00',
    notes: String(input.notes || '').trim().slice(0, 160),
    createdAt: existing && existing.createdAt ? existing.createdAt : (input.createdAt || nowIso),
    updatedAt: nowIso
  };
}

function sortMedicationsByTime(list) {
  return [...list].sort((a, b) => {
    const timeCompare = (a.time || '').localeCompare(b.time || '');
    if (timeCompare !== 0) return timeCompare;
    return (a.name || '').localeCompare(b.name || '', 'pt-BR');
  });
}

export function getMedications() {
  const data = safeReadJSON(STORAGE_KEYS.medications, []);
  if (!Array.isArray(data)) return [];
  const valid = data.filter(
    (item) => item && typeof item === 'object' && item.id && item.name && item.dosage && item.time
  );
  return sortMedicationsByTime(valid);
}

function saveMedications(list) {
  return safeWriteJSON(STORAGE_KEYS.medications, sortMedicationsByTime(list));
}

export function addMedication({ name, dosage, time, notes = '' }) {
  const list = getMedications();
  const newMed = normalizeMedication({ name, dosage, time, notes });
  list.push(newMed);
  saveMedications(list);
  return newMed;
}

export function updateMedication(id, { name, dosage, time, notes = '' }) {
  const list = getMedications();
  const index = list.findIndex((item) => item.id === id);
  if (index === -1) return null;
  const updated = normalizeMedication({ name, dosage, time, notes }, list[index]);
  list[index] = updated;
  saveMedications(list);
  return updated;
}

export function deleteMedication(id) {
  const list = getMedications();
  const filtered = list.filter((item) => item.id !== id);
  if (filtered.length === list.length) return false;
  saveMedications(filtered);
  return true;
}

/* --------------------------------------------------------------------------
   Registros Diários (Logs por data ISO YYYY-MM-DD)
   -------------------------------------------------------------------------- */
export function getAllLogs() {
  const data = safeReadJSON(STORAGE_KEYS.logs, {});
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

function saveAllLogs(logs) {
  return safeWriteJSON(STORAGE_KEYS.logs, logs);
}

export function getDayLogs(dateKey) {
  const all = getAllLogs();
  const dayData = all[dateKey];
  return dayData && typeof dayData === 'object' && !Array.isArray(dayData) ? dayData : {};
}

/**
 * Alterna ou define o status "Tomado" de um medicamento em uma data específica.
 * Nunca apaga registros de outras datas.
 */
export function setMedicationTaken(dateKey, medication, taken, customTimeHHMM = null) {
  if (!DATE_KEY_PATTERN.test(dateKey) || !medication || !medication.id) {
    return null;
  }

  const allLogs = getAllLogs();
  if (!allLogs[dateKey] || typeof allLogs[dateKey] !== 'object') {
    allLogs[dateKey] = {};
  }

  const now = new Date();
  const takenAt = taken ? (customTimeHHMM || getCurrentTimeHHMM(now)) : null;

  allLogs[dateKey][medication.id] = {
    taken: Boolean(taken),
    takenAt,
    updatedAt: now.toISOString(),
    snapshot: {
      id: medication.id,
      name: medication.name,
      dosage: medication.dosage,
      time: medication.time,
      notes: medication.notes || ''
    }
  };

  saveAllLogs(allLogs);

  if (taken) {
    clearSnoozeForMedication(dateKey, medication.id);
  }

  return allLogs[dateKey][medication.id];
}

export function toggleMedicationTaken(dateKey, medication) {
  const dayLogs = getDayLogs(dateKey);
  const current = dayLogs[medication.id];
  const nextTaken = !(current && current.taken);
  return setMedicationTaken(dateKey, medication, nextTaken);
}

/**
 * Retorna a visão consolidada de um dia específico, combinando os medicamentos
 * ativos e snapshots históricos de remédios que tenham sido excluídos depois.
 */
export function getDaySummary(dateKey) {
  const medications = getMedications();
  const dayLogs = getDayLogs(dateKey);
  const activeIds = new Set(medications.map((m) => m.id));

  const items = medications.map((med) => {
    const log = dayLogs[med.id];
    const taken = Boolean(log && log.taken);
    return {
      medication: med,
      taken,
      takenAt: taken && log.takenAt ? log.takenAt : null,
      isArchived: false
    };
  });

  // Preserva registros históricos de medicamentos excluídos posteriormente
  Object.entries(dayLogs).forEach(([medId, log]) => {
    if (activeIds.has(medId) || !log || !log.taken || !log.snapshot) return;
    items.push({
      medication: {
        id: medId,
        name: log.snapshot.name || 'Medicamento removido',
        dosage: log.snapshot.dosage || '',
        time: log.snapshot.time || '00:00',
        notes: log.snapshot.notes || ''
      },
      taken: true,
      takenAt: log.takenAt || null,
      isArchived: true
    });
  });

  items.sort((a, b) => {
    const timeCompare = (a.medication.time || '').localeCompare(b.medication.time || '');
    if (timeCompare !== 0) return timeCompare;
    return (a.medication.name || '').localeCompare(b.medication.name || '', 'pt-BR');
  });

  const totalCount = items.length;
  const takenCount = items.filter((item) => item.taken).length;
  const percent = totalCount > 0 ? Math.round((takenCount / totalCount) * 100) : 0;

  let status = 'pending';
  if (totalCount > 0 && takenCount === totalCount) {
    status = 'complete';
  } else if (takenCount > 0 && takenCount < totalCount) {
    status = 'partial';
  }

  return {
    dateKey,
    items,
    totalCount,
    takenCount,
    pendingCount: Math.max(0, totalCount - takenCount),
    percent,
    status
  };
}

/**
 * Gera estatísticas e lista detalhada dos últimos 15 dias anteriores + hoje.
 */
export function getHistoryReport(daysBack = 15, referenceDateKey = getLocalDateKey()) {
  const chronologicalKeys = getRecentDateKeys(daysBack, referenceDateKey);
  const days = [...chronologicalKeys].reverse().map((dateKey) => getDaySummary(dateKey));

  let totalExpected = 0;
  let totalTaken = 0;
  let completeDays = 0;

  days.forEach((day) => {
    totalExpected += day.totalCount;
    totalTaken += day.takenCount;
    if (day.status === 'complete') {
      completeDays += 1;
    }
  });

  const adherencePercent =
    totalExpected > 0 ? Math.round((totalTaken / totalExpected) * 100) : 0;

  return {
    days,
    totalDays: days.length,
    totalExpected,
    totalTaken,
    completeDays,
    adherencePercent
  };
}

/**
 * Gera texto organizado pronto para colar no WhatsApp ou enviar ao médico.
 */
export function generateReportText(daysBack = 15, referenceDateKey = getLocalDateKey()) {
  const report = getHistoryReport(daysBack, referenceDateKey);
  const oldestKey = addDaysToDateKey(referenceDateKey, -daysBack);
  const lines = [];

  lines.push('RELATÓRIO DE MEDICAMENTOS (Últimos 15 dias + Hoje)');
  lines.push(`Período: ${formatShortDate(oldestKey)} a ${formatShortDate(referenceDateKey)}`);
  lines.push(`Adesão geral: ${report.adherencePercent}% (${report.totalTaken}/${report.totalExpected} doses)`);
  lines.push(`Dias 100% completos: ${report.completeDays} de ${report.totalDays}`);
  lines.push('');

  if (report.totalExpected === 0) {
    lines.push('Nenhum medicamento cadastrado neste período.');
    return lines.join('\n');
  }

  report.days.forEach((day) => {
    const label = day.dateKey === referenceDateKey
      ? `Hoje (${formatShortDate(day.dateKey)})`
      : `${formatWeekdayShort(day.dateKey)}, ${formatShortDate(day.dateKey)}`;

    const statusLabel =
      day.status === 'complete'
        ? 'Completo'
        : day.status === 'partial'
          ? 'Parcial'
          : 'Pendente';

    lines.push(`• ${label} — ${statusLabel} (${day.takenCount}/${day.totalCount})`);

    day.items.forEach((item) => {
      const med = item.medication;
      const info = `${med.time} ${med.name} (${med.dosage})`;
      if (item.taken) {
        const at = item.takenAt ? `às ${item.takenAt}` : 'tomado';
        lines.push(`   [OK] ${info} — tomado ${at}`);
      } else {
        lines.push(`   [ ] ${info} — pendente`);
      }
    });

    lines.push('');
  });

  lines.push('Gerado pelo app Lembrete de Remédios (dados locais no aparelho).');
  return lines.join('\n').trim();
}

/* --------------------------------------------------------------------------
   Estado de alertas e adiamentos ("Adiar 10 min")
   -------------------------------------------------------------------------- */
function getAlertState() {
  const data = safeReadJSON(STORAGE_KEYS.alertState, { firedByDate: {}, snoozes: {} });
  return {
    firedByDate: data && typeof data.firedByDate === 'object' ? data.firedByDate : {},
    snoozes: data && typeof data.snoozes === 'object' ? data.snoozes : {}
  };
}

function saveAlertState(state) {
  // Mantém apenas chaves de hoje e ontem para não inflar o estado efêmero de alarmes
  // (os logs históricos de medicamentos nunca são removidos).
  const todayKey = getLocalDateKey();
  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const keepKeys = new Set([todayKey, yesterdayKey]);

  const cleanFired = {};
  Object.keys(state.firedByDate).forEach((key) => {
    if (keepKeys.has(key)) cleanFired[key] = state.firedByDate[key];
  });

  const cleanSnoozes = {};
  Object.keys(state.snoozes).forEach((key) => {
    if (keepKeys.has(key)) cleanSnoozes[key] = state.snoozes[key];
  });

  return safeWriteJSON(STORAGE_KEYS.alertState, {
    firedByDate: cleanFired,
    snoozes: cleanSnoozes
  });
}

export function hasAlertFired(dateKey, alertKey) {
  const state = getAlertState();
  const list = state.firedByDate[dateKey];
  return Array.isArray(list) && list.includes(alertKey);
}

export function markAlertFired(dateKey, alertKey) {
  const state = getAlertState();
  if (!Array.isArray(state.firedByDate[dateKey])) {
    state.firedByDate[dateKey] = [];
  }
  if (!state.firedByDate[dateKey].includes(alertKey)) {
    state.firedByDate[dateKey].push(alertKey);
  }
  saveAlertState(state);
}

export function setSnoozeForMedication(dateKey, medId, targetTimestampMs) {
  const state = getAlertState();
  if (!state.snoozes[dateKey] || typeof state.snoozes[dateKey] !== 'object') {
    state.snoozes[dateKey] = {};
  }
  state.snoozes[dateKey][medId] = targetTimestampMs;
  saveAlertState(state);
}

export function getSnoozesForDate(dateKey) {
  const state = getAlertState();
  const daySnoozes = state.snoozes[dateKey];
  return daySnoozes && typeof daySnoozes === 'object' ? daySnoozes : {};
}

export function clearSnoozeForMedication(dateKey, medId) {
  const state = getAlertState();
  if (state.snoozes[dateKey] && medId in state.snoozes[dateKey]) {
    delete state.snoozes[dateKey][medId];
    saveAlertState(state);
  }
}

/* --------------------------------------------------------------------------
   Preferências leves de UI
   -------------------------------------------------------------------------- */
export function getPrefs() {
  const prefs = safeReadJSON(STORAGE_KEYS.prefs, {});
  return prefs && typeof prefs === 'object' ? prefs : {};
}

export function setPref(key, value) {
  const prefs = getPrefs();
  prefs[key] = value;
  return safeWriteJSON(STORAGE_KEYS.prefs, prefs);
}

/* --------------------------------------------------------------------------
   Backup Manual (Exportar / Importar JSON)
   -------------------------------------------------------------------------- */
export function exportBackupData() {
  return {
    app: 'Lembrete de Remédios',
    version: 1,
    exportedAt: new Date().toISOString(),
    medications: getMedications(),
    logs: getAllLogs()
  };
}

export function getStorageStats() {
  const meds = getMedications();
  const logs = getAllLogs();
  const logDays = Object.keys(logs).filter((key) => DATE_KEY_PATTERN.test(key)).length;
  return {
    medicationCount: meds.length,
    recordedDaysCount: logDays
  };
}

export function validateBackupPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'O arquivo JSON não contém um objeto válido.' };
  }
  if (!Array.isArray(payload.medications)) {
    return { valid: false, error: 'Lista de medicamentos ausente ou em formato inválido.' };
  }
  if (!payload.logs || typeof payload.logs !== 'object' || Array.isArray(payload.logs)) {
    return { valid: false, error: 'Histórico diário (logs) ausente ou em formato inválido.' };
  }

  const validMeds = payload.medications.every(
    (med) => med && typeof med === 'object' && med.id && med.name && med.dosage && TIME_PATTERN.test(String(med.time || ''))
  );
  if (!validMeds) {
    return { valid: false, error: 'Um ou mais medicamentos do backup estão incompletos ou com horário inválido.' };
  }

  return { valid: true };
}

export function importBackupData(payload, mode = 'merge') {
  const validation = validateBackupPayload(payload);
  if (!validation.valid) {
    return { ok: false, error: validation.error };
  }

  const incomingMeds = payload.medications.map((med) => ({
    id: String(med.id),
    name: String(med.name).trim().slice(0, 80),
    dosage: String(med.dosage).trim().slice(0, 40),
    time: String(med.time).trim(),
    notes: String(med.notes || '').trim().slice(0, 160),
    createdAt: med.createdAt || new Date().toISOString(),
    updatedAt: med.updatedAt || new Date().toISOString()
  }));

  const incomingLogs = payload.logs;

  if (mode === 'replace') {
    const cleanLogs = {};
    Object.entries(incomingLogs).forEach(([dateKey, entries]) => {
      if (DATE_KEY_PATTERN.test(dateKey) && entries && typeof entries === 'object' && !Array.isArray(entries)) {
        cleanLogs[dateKey] = entries;
      }
    });
    saveMedications(incomingMeds);
    saveAllLogs(cleanLogs);
    return {
      ok: true,
      medicationCount: incomingMeds.length,
      recordedDaysCount: Object.keys(cleanLogs).length
    };
  }

  // Mesclagem segura: preserva histórico local e mantém a versão mais recente em conflitos
  const currentMeds = getMedications();
  const medsMap = new Map(currentMeds.map((m) => [m.id, m]));
  incomingMeds.forEach((med) => {
    const existing = medsMap.get(med.id);
    if (!existing) {
      medsMap.set(med.id, med);
      return;
    }
    const existingDate = Date.parse(existing.updatedAt || '') || 0;
    const incomingDate = Date.parse(med.updatedAt || '') || 0;
    if (incomingDate >= existingDate) {
      medsMap.set(med.id, med);
    }
  });

  const mergedLogs = getAllLogs();
  Object.entries(incomingLogs).forEach(([dateKey, entries]) => {
    if (!DATE_KEY_PATTERN.test(dateKey) || !entries || typeof entries !== 'object' || Array.isArray(entries)) {
      return;
    }
    if (!mergedLogs[dateKey] || typeof mergedLogs[dateKey] !== 'object') {
      mergedLogs[dateKey] = {};
    }
    Object.entries(entries).forEach(([medId, entry]) => {
      if (!entry || typeof entry !== 'object') return;
      const existing = mergedLogs[dateKey][medId];
      if (!existing) {
        mergedLogs[dateKey][medId] = entry;
        return;
      }
      const existingDate = Date.parse(existing.updatedAt || '') || 0;
      const incomingDate = Date.parse(entry.updatedAt || '') || 0;
      if (incomingDate >= existingDate) {
        mergedLogs[dateKey][medId] = entry;
      }
    });
  });

  const finalMeds = Array.from(medsMap.values());
  saveMedications(finalMeds);
  saveAllLogs(mergedLogs);

  return {
    ok: true,
    medicationCount: finalMeds.length,
    recordedDaysCount: Object.keys(mergedLogs).length
  };
}
