/* ==========================================================================
   js/app.js
   Orquestração de telas, navegação por abas, barra de progresso, modais,
   faixa horizontal de 15 dias + hoje, histórico, alertas e backup JSON.
   ========================================================================== */

import {
  getLocalDateKey,
  getRecentDateKeys,
  formatWeekdayShort,
  formatDayNumber,
  formatShortDate,
  formatFullDate,
  formatRelativeDayLabel,
  getMedications,
  addMedication,
  updateMedication,
  deleteMedication,
  getDaySummary,
  toggleMedicationTaken,
  setMedicationTaken,
  getHistoryReport,
  generateReportText,
  getSnoozesForDate,
  getPrefs,
  setPref,
  exportBackupData,
  getStorageStats,
  validateBackupPayload,
  importBackupData
} from './storage.js';

import {
  getNotificationPermission,
  isAudioReady,
  enableAlerts,
  snoozeMedication,
  formatSnoozeTime,
  startNotificationScheduler,
  triggerTestAlert
} from './notifications.js';

const HISTORY_DAYS_BACK = 15; // 15 dias anteriores + hoje = 16 dias

const state = {
  activeTab: 'today',
  selectedDateKey: getLocalDateKey(),
  lastTodayKey: getLocalDateKey(),
  dueQueue: [],
  activeDueEvent: null,
  confirmAction: null,
  lastFocusedElement: null,
  toastTimerId: null,
  stripScrolledOnce: false
};

const dom = {};

/* --------------------------------------------------------------------------
   Helpers de segurança e UI
   -------------------------------------------------------------------------- */
function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function showToast(message, variant = 'default', durationMs = 3200) {
  if (!dom.toast) return;
  dom.toast.textContent = message;
  dom.toast.className = 'toast';
  if (variant === 'success') dom.toast.classList.add('is-success');
  if (variant === 'error') dom.toast.classList.add('is-error');
  dom.toast.hidden = false;

  if (state.toastTimerId !== null) {
    window.clearTimeout(state.toastTimerId);
  }
  state.toastTimerId = window.setTimeout(() => {
    dom.toast.hidden = true;
    state.toastTimerId = null;
  }, durationMs);
}

function syncBodyModalLock() {
  const anyOpen =
    !dom.medModal.hidden || !dom.dueAlertModal.hidden || !dom.confirmModal.hidden;
  document.body.classList.toggle('modal-open', anyOpen);
}

function openModal(modalEl, focusSelector = null) {
  state.lastFocusedElement = document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;
  modalEl.hidden = false;
  syncBodyModalLock();
  if (focusSelector) {
    const target = modalEl.querySelector(focusSelector);
    if (target instanceof HTMLElement) {
      window.setTimeout(() => target.focus(), 60);
    }
  }
}

function closeModal(modalEl) {
  modalEl.hidden = true;
  syncBodyModalLock();
  if (state.lastFocusedElement && document.contains(state.lastFocusedElement)) {
    state.lastFocusedElement.focus();
  }
  state.lastFocusedElement = null;
}

function isIOSDevice() {
  const ua = window.navigator.userAgent || '';
  const isClassicIOS = /iPad|iPhone|iPod/.test(ua);
  const isIPadOS =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return isClassicIOS || isIPadOS;
}

function isStandaloneMode() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

/* --------------------------------------------------------------------------
   Mapeamento do DOM
   -------------------------------------------------------------------------- */
function cacheDom() {
  dom.headerDateLabel = document.getElementById('header-date-label');
  dom.btnEnableAlerts = document.getElementById('btn-enable-alerts');
  dom.alertBtnText = document.getElementById('alert-btn-text');

  dom.iosBanner = document.getElementById('ios-install-banner');
  dom.btnDismissIosBanner = document.getElementById('btn-dismiss-ios-banner');

  dom.navTabs = Array.from(document.querySelectorAll('.nav-tab'));
  dom.panelToday = document.getElementById('panel-today');
  dom.panelHistory = document.getElementById('panel-history');
  dom.panelSettings = document.getElementById('panel-settings');

  dom.dayStrip = document.getElementById('day-strip');
  dom.selectedDayEyebrow = document.getElementById('selected-day-eyebrow');
  dom.selectedDayTitle = document.getElementById('selected-day-title');
  dom.btnBackToday = document.getElementById('btn-back-today');
  dom.progressCountText = document.getElementById('progress-count-text');
  dom.progressPercentText = document.getElementById('progress-percent-text');
  dom.dayProgressBar = document.getElementById('day-progress-bar');
  dom.dayProgressFill = document.getElementById('day-progress-fill');
  dom.selectedDayHint = document.getElementById('selected-day-hint');

  dom.medTotalBadge = document.getElementById('med-total-badge');
  dom.medicationsList = document.getElementById('medications-list');
  dom.emptyState = document.getElementById('empty-state');
  dom.btnEmptyAdd = document.getElementById('btn-empty-add');
  dom.fabAddMed = document.getElementById('fab-add-med');

  dom.btnCopyReport = document.getElementById('btn-copy-report');
  dom.metricAdherence = document.getElementById('metric-adherence');
  dom.metricAdherenceDetail = document.getElementById('metric-adherence-detail');
  dom.metricTaken = document.getElementById('metric-taken');
  dom.metricCompleteDays = document.getElementById('metric-complete-days');
  dom.metricCompleteDetail = document.getElementById('metric-complete-detail');
  dom.historyList = document.getElementById('history-list');

  dom.btnExportJson = document.getElementById('btn-export-json');
  dom.inputImportJson = document.getElementById('input-import-json');
  dom.fileImportLabel = document.querySelector('label[for="input-import-json"]');
  dom.storageSummary = document.getElementById('storage-summary');
  dom.notificationStatusDesc = document.getElementById('notification-status-description');
  dom.btnTestAlert = document.getElementById('btn-test-alert');

  dom.medModal = document.getElementById('med-modal');
  dom.medModalTitle = document.getElementById('med-modal-title');
  dom.medForm = document.getElementById('med-form');
  dom.medIdInput = document.getElementById('med-id');
  dom.medNameInput = document.getElementById('med-name');
  dom.medDosageInput = document.getElementById('med-dosage');
  dom.medTimeInput = document.getElementById('med-time');
  dom.medNotesInput = document.getElementById('med-notes');
  dom.medFormError = document.getElementById('med-form-error');
  dom.btnDeleteFromModal = document.getElementById('btn-delete-from-modal');

  dom.dueAlertModal = document.getElementById('due-alert-modal');
  dom.dueAlertQueue = document.getElementById('due-alert-queue');
  dom.dueAlertTitle = document.getElementById('due-alert-title');
  dom.dueAlertDesc = document.getElementById('due-alert-desc');
  dom.dueAlertNotes = document.getElementById('due-alert-notes');
  dom.btnAlertTake = document.getElementById('btn-alert-take');
  dom.btnAlertSnooze = document.getElementById('btn-alert-snooze');

  dom.confirmModal = document.getElementById('confirm-modal');
  dom.confirmTitle = document.getElementById('confirm-title');
  dom.confirmMessage = document.getElementById('confirm-message');
  dom.btnConfirmAccept = document.getElementById('btn-confirm-accept');
  dom.btnConfirmCancel = document.getElementById('btn-confirm-cancel');

  dom.toast = document.getElementById('toast');
}

/* --------------------------------------------------------------------------
   Renderização do cabeçalho e banner iOS
   -------------------------------------------------------------------------- */
function renderHeader() {
  const todayKey = getLocalDateKey();
  dom.headerDateLabel.textContent = formatFullDate(todayKey);
}

function updateAlertsButtonUI() {
  const permission = getNotificationPermission();
  const audioOk = isAudioReady();

  dom.btnEnableAlerts.classList.remove('is-active', 'is-blocked');

  if (permission === 'granted') {
    dom.btnEnableAlerts.classList.add('is-active');
    dom.alertBtnText.textContent = audioOk ? 'Alertas ativos' : 'Som pendente';
    dom.notificationStatusDesc.textContent = audioOk
      ? 'Notificações do navegador e alerta sonoro suave estão prontos para tocar nos horários marcados.'
      : 'Notificações permitidas. Toque em "Ativar Alertas" no topo para liberar o som neste dispositivo.';
  } else if (permission === 'denied') {
    dom.btnEnableAlerts.classList.add('is-blocked');
    dom.alertBtnText.textContent = audioOk ? 'Só som/tela' : 'Ativar Som';
    dom.notificationStatusDesc.textContent =
      'As notificações do navegador estão bloqueadas nas configurações do aparelho. Mesmo assim, o alerta sonoro e o banner interno continuam funcionando com o app aberto.';
  } else if (permission === 'unsupported') {
    if (audioOk) dom.btnEnableAlerts.classList.add('is-active');
    dom.alertBtnText.textContent = audioOk ? 'Som ativo' : 'Ativar Alertas';
    dom.notificationStatusDesc.textContent =
      'Este navegador não oferece notificações do sistema. Use o banner interno e o alerta sonoro suave mantendo o app aberto.';
  } else {
    if (audioOk) dom.btnEnableAlerts.classList.add('is-active');
    dom.alertBtnText.textContent = audioOk ? 'Alertas ativos' : 'Ativar Alertas';
    dom.notificationStatusDesc.textContent =
      'Toque em "Ativar Alertas" no topo para permitir notificações do navegador e liberar o som suave no iPhone/Android.';
  }
}

function renderIosInstallBanner() {
  const prefs = getPrefs();
  const shouldShow = isIOSDevice() && !isStandaloneMode() && !prefs.iosBannerDismissed;
  dom.iosBanner.hidden = !shouldShow;
}

/* --------------------------------------------------------------------------
   Navegação por abas
   -------------------------------------------------------------------------- */
function switchTab(tabName) {
  state.activeTab = tabName;

  dom.navTabs.forEach((btn) => {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  dom.panelToday.hidden = tabName !== 'today';
  dom.panelHistory.hidden = tabName !== 'history';
  dom.panelSettings.hidden = tabName !== 'settings';

  dom.fabAddMed.hidden = tabName !== 'today';

  if (tabName === 'today') {
    renderTodayPanel();
  } else if (tabName === 'history') {
    renderHistoryPanel();
  } else if (tabName === 'settings') {
    renderSettingsPanel();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* --------------------------------------------------------------------------
   Aba 1: Faixa de 15 dias + Hoje, resumo e lista de medicamentos
   -------------------------------------------------------------------------- */
function renderDayStrip() {
  const todayKey = getLocalDateKey();
  const dateKeys = getRecentDateKeys(HISTORY_DAYS_BACK, todayKey);

  const html = dateKeys
    .map((dateKey) => {
      const summary = getDaySummary(dateKey);
      const isToday = dateKey === todayKey;
      const isSelected = dateKey === state.selectedDateKey;
      const weekday = isToday ? 'Hoje' : formatWeekdayShort(dateKey);
      const dayNumber = formatDayNumber(dateKey);

      const statusText =
        summary.status === 'complete'
          ? 'todas as doses tomadas'
          : summary.status === 'partial'
            ? 'parcial'
            : 'pendente';

      const classes = ['day-chip', `status-${summary.status}`];
      if (isToday) classes.push('is-today');
      if (isSelected) classes.push('is-selected');

      return `
        <button
          type="button"
          class="${classes.join(' ')}"
          role="option"
          aria-selected="${isSelected}"
          aria-label="${escapeHtml(formatRelativeDayLabel(dateKey, todayKey))} (${escapeHtml(formatShortDate(dateKey))}) — ${statusText}"
          data-date-key="${dateKey}"
        >
          <span class="day-chip-weekday">${escapeHtml(weekday)}</span>
          <span class="day-chip-number">${escapeHtml(dayNumber)}</span>
          <span class="day-chip-indicator" aria-hidden="true"></span>
        </button>
      `;
    })
    .join('');

  dom.dayStrip.innerHTML = html;

  // Rola até o dia selecionado na primeira renderização para destacar "Hoje"
  const activeChip = dom.dayStrip.querySelector('.day-chip.is-selected');
  if (activeChip && typeof activeChip.scrollIntoView === 'function') {
    activeChip.scrollIntoView({
      behavior: state.stripScrolledOnce ? 'smooth' : 'auto',
      inline: 'center',
      block: 'nearest'
    });
    state.stripScrolledOnce = true;
  }
}

function renderTodayPanel() {
  const todayKey = getLocalDateKey();
  const isToday = state.selectedDateKey === todayKey;
  const summary = getDaySummary(state.selectedDateKey);
  const snoozes = isToday ? getSnoozesForDate(todayKey) : {};
  const activeMedCount = getMedications().length;

  renderDayStrip();

  dom.selectedDayEyebrow.textContent = isToday
    ? 'Acompanhamento de hoje'
    : `Registro salvo em ${formatShortDate(state.selectedDateKey)}`;
  dom.selectedDayTitle.textContent = formatRelativeDayLabel(state.selectedDateKey, todayKey);
  dom.btnBackToday.hidden = isToday;
  dom.selectedDayHint.hidden = isToday;

  dom.progressCountText.textContent = `${summary.takenCount} de ${summary.totalCount} tomados`;
  dom.progressPercentText.textContent = `${summary.percent}%`;
  dom.dayProgressBar.setAttribute('aria-valuenow', String(summary.percent));
  dom.dayProgressFill.style.width = `${summary.percent}%`;
  dom.dayProgressFill.classList.toggle('is-complete', summary.status === 'complete');
  dom.dayProgressFill.classList.toggle('is-partial', summary.status === 'partial');

  dom.medTotalBadge.textContent =
    activeMedCount === 1 ? '1 cadastrado' : `${activeMedCount} cadastrados`;

  if (summary.items.length === 0) {
    dom.medicationsList.innerHTML = '';
    dom.emptyState.hidden = false;
    return;
  }

  dom.emptyState.hidden = true;
  const nowMs = Date.now();

  dom.medicationsList.innerHTML = summary.items
    .map((item) => {
      const { medication: med, taken, takenAt, isArchived } = item;
      const snoozeTarget = !taken && isToday ? snoozes[med.id] : null;
      const isSnoozed = typeof snoozeTarget === 'number' && snoozeTarget > nowMs;

      const cardClasses = ['med-card'];
      if (taken) cardClasses.push('is-taken');
      if (isArchived) cardClasses.push('is-deleted-snapshot');

      const statusBadge = taken
        ? `<span class="status-pill is-taken">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>
            Tomado${takenAt ? ` às ${escapeHtml(takenAt)}` : ''}
          </span>`
        : `<span class="status-pill is-pending">Pendente</span>`;

      const snoozeBadge = isSnoozed
        ? `<span class="status-pill is-snoozed">Adiado até ${escapeHtml(formatSnoozeTime(snoozeTarget))}</span>`
        : '';

      const archivedBadge = isArchived
        ? `<span class="status-pill is-archived">Removido (histórico preservado)</span>`
        : '';

      const notesHtml = med.notes
        ? `<p class="med-notes">${escapeHtml(med.notes)}</p>`
        : '';

      const iconActionsHtml = isArchived
        ? ''
        : `
          <div class="med-icon-actions">
            <button
              type="button"
              class="icon-btn"
              data-action="edit"
              data-med-id="${escapeHtml(med.id)}"
              aria-label="Editar ${escapeHtml(med.name)}"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
              </svg>
            </button>
            <button
              type="button"
              class="icon-btn icon-btn-danger"
              data-action="delete"
              data-med-id="${escapeHtml(med.id)}"
              aria-label="Excluir ${escapeHtml(med.name)}"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                <path d="M10 11v6"></path>
                <path d="M14 11v6"></path>
                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
              </svg>
            </button>
          </div>
        `;

      const actionAreaHtml = isArchived
        ? ''
        : `
          <div class="med-card-actions">
            <button
              type="button"
              class="btn btn-taken-toggle ${taken ? 'is-taken' : ''}"
              data-action="toggle-taken"
              data-med-id="${escapeHtml(med.id)}"
              aria-pressed="${taken}"
            >
              ${
                taken
                  ? `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg><span>Tomado • Desmarcar</span>`
                  : `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="9 12 11 14 15 10"></polyline></svg><span>Marcar como tomado</span>`
              }
            </button>
          </div>
        `;

      return `
        <article class="${cardClasses.join(' ')}" data-med-card-id="${escapeHtml(med.id)}">
          <div class="med-card-top">
            <div class="med-info">
              <span class="med-time-badge">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
                ${escapeHtml(med.time)}
              </span>
              <h4 class="med-name">${escapeHtml(med.name)}</h4>
              <p class="med-dosage">${escapeHtml(med.dosage)}</p>
              ${notesHtml}
            </div>
            ${iconActionsHtml}
          </div>
          <div class="med-status-meta">
            ${statusBadge}
            ${snoozeBadge}
            ${archivedBadge}
          </div>
          ${actionAreaHtml}
        </article>
      `;
    })
    .join('');
}

/* --------------------------------------------------------------------------
   Aba 2: Histórico (15 dias anteriores + hoje)
   -------------------------------------------------------------------------- */
function renderHistoryPanel() {
  const todayKey = getLocalDateKey();
  const report = getHistoryReport(HISTORY_DAYS_BACK, todayKey);

  dom.metricAdherence.textContent = `${report.adherencePercent}%`;
  dom.metricAdherenceDetail.textContent = `${report.totalTaken} de ${report.totalExpected} doses`;
  dom.metricTaken.textContent = String(report.totalTaken);
  dom.metricCompleteDays.textContent = String(report.completeDays);
  dom.metricCompleteDetail.textContent = `de ${report.totalDays} dias`;

  dom.historyList.innerHTML = report.days
    .map((day) => {
      const title =
        day.dateKey === todayKey
          ? `Hoje (${formatShortDate(day.dateKey)})`
          : formatFullDate(day.dateKey);

      const statusLabel =
        day.status === 'complete'
          ? 'Completo'
          : day.status === 'partial'
            ? 'Parcial'
            : 'Pendente';

      const itemsHtml =
        day.items.length === 0
          ? `<p class="history-empty-day">Nenhum medicamento cadastrado ou registrado neste dia.</p>`
          : `<ul class="history-med-list">
              ${day.items
                .map((item) => {
                  const med = item.medication;
                  const statusClass = item.taken ? 'is-taken' : 'is-pending';
                  const statusText = item.taken
                    ? `Tomado${item.takenAt ? ` ${escapeHtml(item.takenAt)}` : ''}`
                    : 'Pendente';
                  const archivedNote = item.isArchived ? ' • removido depois' : '';

                  return `
                    <li class="history-med-item">
                      <div class="history-med-main">
                        <span class="history-med-name">${escapeHtml(med.name)}</span>
                        <span class="history-med-meta">${escapeHtml(med.time)} • ${escapeHtml(med.dosage)}${archivedNote}</span>
                      </div>
                      <span class="history-med-status ${statusClass}">${statusText}</span>
                    </li>
                  `;
                })
                .join('')}
            </ul>`;

      return `
        <article class="history-day-card">
          <div class="history-day-header">
            <div class="history-day-title-group">
              <span class="history-status-dot status-${day.status}" aria-hidden="true"></span>
              <div>
                <h4 class="history-day-date">${escapeHtml(title)}</h4>
                <p class="history-day-sub">${day.takenCount} de ${day.totalCount} doses tomadas</p>
              </div>
            </div>
            <span class="history-day-badge status-${day.status}">${statusLabel}</span>
          </div>
          ${itemsHtml}
          <div class="history-day-footer">
            <button type="button" class="text-link-btn" data-open-date="${day.dateKey}">
              Abrir e ajustar este dia →
            </button>
          </div>
        </article>
      `;
    })
    .join('');
}

/* --------------------------------------------------------------------------
   Aba 3: Ajustes e Backup Manual
   -------------------------------------------------------------------------- */
function renderSettingsPanel() {
  const stats = getStorageStats();
  const medLabel =
    stats.medicationCount === 1 ? '1 medicamento' : `${stats.medicationCount} medicamentos`;
  const daysLabel =
    stats.recordedDaysCount === 1 ? '1 dia' : `${stats.recordedDaysCount} dias`;

  dom.storageSummary.textContent =
    `Armazenamento local ativo: ${medLabel} cadastrados e ${daysLabel} com registros históricos salvos neste aparelho.`;
  updateAlertsButtonUI();
}

/* --------------------------------------------------------------------------
   Modal de Adicionar / Editar Medicamento
   -------------------------------------------------------------------------- */
function openMedModal(medication = null) {
  dom.medFormError.hidden = true;
  dom.medFormError.textContent = '';

  if (medication) {
    dom.medModalTitle.textContent = 'Editar medicamento';
    dom.medIdInput.value = medication.id;
    dom.medNameInput.value = medication.name;
    dom.medDosageInput.value = medication.dosage;
    dom.medTimeInput.value = medication.time;
    dom.medNotesInput.value = medication.notes || '';
    dom.btnDeleteFromModal.hidden = false;
  } else {
    dom.medModalTitle.textContent = 'Adicionar medicamento';
    dom.medIdInput.value = '';
    dom.medForm.reset();
    dom.medTimeInput.value = '08:00';
    dom.btnDeleteFromModal.hidden = true;
  }

  openModal(dom.medModal, '#med-name');
}

function handleMedFormSubmit(event) {
  event.preventDefault();

  const id = dom.medIdInput.value.trim();
  const name = dom.medNameInput.value.trim();
  const dosage = dom.medDosageInput.value.trim();
  const time = dom.medTimeInput.value.trim();
  const notes = dom.medNotesInput.value.trim();

  if (!name) {
    dom.medFormError.textContent = 'Informe o nome do medicamento.';
    dom.medFormError.hidden = false;
    dom.medNameInput.focus();
    return;
  }
  if (!dosage) {
    dom.medFormError.textContent = 'Informe a dosagem (ex.: 500 mg ou 1 comprimido).';
    dom.medFormError.hidden = false;
    dom.medDosageInput.focus();
    return;
  }
  if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(time)) {
    dom.medFormError.textContent = 'Escolha um horário válido no formato HH:MM.';
    dom.medFormError.hidden = false;
    dom.medTimeInput.focus();
    return;
  }

  if (id) {
    updateMedication(id, { name, dosage, time, notes });
    showToast('Medicamento atualizado com sucesso!', 'success');
  } else {
    addMedication({ name, dosage, time, notes });
    showToast('Medicamento adicionado!', 'success');
  }

  closeModal(dom.medModal);
  refreshAllViews();
}

/* --------------------------------------------------------------------------
   Modal de Confirmação Reutilizável
   -------------------------------------------------------------------------- */
function requestConfirmation({ title, message, confirmLabel = 'Confirmar', danger = true, onConfirm }) {
  dom.confirmTitle.textContent = title;
  dom.confirmMessage.textContent = message;
  dom.btnConfirmAccept.textContent = confirmLabel;
  dom.btnConfirmAccept.className = danger
    ? 'btn btn-danger btn-full'
    : 'btn btn-primary btn-full';
  state.confirmAction = onConfirm;
  openModal(dom.confirmModal, '#btn-confirm-cancel');
}

function promptDeleteMedication(medId) {
  const med = getMedications().find((item) => item.id === medId);
  if (!med) return;

  requestConfirmation({
    title: 'Excluir medicamento?',
    message: `Deseja remover "${med.name}" (${med.dosage}) da sua lista? Os registros já marcados como tomados nos dias anteriores continuarão salvos no histórico.`,
    confirmLabel: 'Excluir',
    danger: true,
    onConfirm: () => {
      deleteMedication(med.id);
      if (!dom.medModal.hidden) {
        closeModal(dom.medModal);
      }
      refreshAllViews();
      showToast('Medicamento excluído. Histórico anterior preservado.');
    }
  });
}

/* --------------------------------------------------------------------------
   Fila e Modal de Alerta Interno ("Tomei" / "Adiar 10 min")
   -------------------------------------------------------------------------- */
function enqueueDueAlert(dueEvent) {
  const alreadyQueued =
    (state.activeDueEvent &&
      state.activeDueEvent.medication.id === dueEvent.medication.id &&
      !dueEvent.isTest) ||
    state.dueQueue.some(
      (item) => item.medication.id === dueEvent.medication.id && !dueEvent.isTest
    );

  if (alreadyQueued) return;

  state.dueQueue.push(dueEvent);
  if (!state.activeDueEvent) {
    presentNextDueAlert();
  }
}

function presentNextDueAlert() {
  if (state.dueQueue.length === 0) {
    state.activeDueEvent = null;
    if (!dom.dueAlertModal.hidden) {
      closeModal(dom.dueAlertModal);
    }
    return;
  }

  const next = state.dueQueue.shift();
  state.activeDueEvent = next;

  const remainingCount = state.dueQueue.length;
  const labelPrefix = next.isTest
    ? 'Alerta de teste'
    : next.isSnooze
      ? 'Lembrete adiado'
      : 'Hora do seu medicamento';

  dom.dueAlertQueue.textContent =
    remainingCount > 0
      ? `${labelPrefix} • +${remainingCount} na fila`
      : labelPrefix;

  dom.dueAlertTitle.textContent = next.medication.name;
  dom.dueAlertDesc.textContent = `${next.medication.dosage} • ${next.medication.time}`;

  if (next.medication.notes) {
    dom.dueAlertNotes.textContent = next.medication.notes;
    dom.dueAlertNotes.hidden = false;
  } else {
    dom.dueAlertNotes.hidden = true;
  }

  openModal(dom.dueAlertModal, '#btn-alert-take');
}

function handleAlertTake() {
  const current = state.activeDueEvent;
  if (!current) return;

  if (current.isTest) {
    showToast('Alerta de teste funcionando perfeitamente!', 'success');
  } else {
    setMedicationTaken(current.dateKey, current.medication, true);
    showToast(`${current.medication.name} registrado como tomado!`, 'success');
    refreshAllViews();
  }

  state.activeDueEvent = null;
  if (state.dueQueue.length > 0) {
    presentNextDueAlert();
  } else {
    closeModal(dom.dueAlertModal);
  }
}

function handleAlertSnooze() {
  const current = state.activeDueEvent;
  if (!current) return;

  if (current.isTest) {
    showToast('No uso real, este botão adia o lembrete por 10 minutos.');
  } else {
    const targetMs = snoozeMedication(current.dateKey, current.medication.id, 10);
    showToast(
      `Adiado! Vamos lembrar de "${current.medication.name}" às ${formatSnoozeTime(targetMs)}.`
    );
    refreshAllViews();
  }

  state.activeDueEvent = null;
  if (state.dueQueue.length > 0) {
    presentNextDueAlert();
  } else {
    closeModal(dom.dueAlertModal);
  }
}

/* --------------------------------------------------------------------------
   Copiar Relatório (WhatsApp / Médico) com fallback seguro
   -------------------------------------------------------------------------- */
async function copyTextWithFallback(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      console.warn('Clipboard API falhou, usando fallback:', error);
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch (error) {
    console.error('Fallback de cópia falhou:', error);
    return false;
  }
}

async function handleCopyReport() {
  const reportText = generateReportText(HISTORY_DAYS_BACK, getLocalDateKey());
  const copied = await copyTextWithFallback(reportText);
  if (copied) {
    showToast('Relatório copiado! Pronto para colar no WhatsApp.', 'success');
  } else {
    showToast('Não foi possível copiar automaticamente.', 'error');
  }
}

/* --------------------------------------------------------------------------
   Exportar e Importar JSON (Backup Manual)
   -------------------------------------------------------------------------- */
function handleExportJson() {
  const payload = exportBackupData();
  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `lembrete-remedios-backup-${getLocalDateKey()}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  showToast('Backup JSON baixado com sucesso!', 'success');
}

function handleImportJsonFile(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = '';
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try {
      parsed = JSON.parse(String(reader.result || ''));
    } catch {
      showToast('Arquivo inválido: não é um JSON válido.', 'error');
      return;
    }

    const validation = validateBackupPayload(parsed);
    if (!validation.valid) {
      showToast(validation.error, 'error', 4200);
      return;
    }

    const medCount = parsed.medications.length;
    const dayCount = Object.keys(parsed.logs).length;

    requestConfirmation({
      title: 'Importar backup JSON?',
      message: `Encontramos ${medCount} medicamento(s) e ${dayCount} dia(s) de histórico no arquivo. Os dados serão mesclados com segurança ao que já está salvo neste aparelho.`,
      confirmLabel: 'Mesclar dados',
      danger: false,
      onConfirm: () => {
        const result = importBackupData(parsed, 'merge');
        if (result.ok) {
          refreshAllViews();
          showToast('Backup importado e histórico atualizado!', 'success');
        } else {
          showToast(result.error || 'Falha ao importar backup.', 'error');
        }
      }
    });
  };
  reader.onerror = () => {
    showToast('Erro ao ler o arquivo selecionado.', 'error');
  };
  reader.readAsText(file, 'utf-8');
}

/* --------------------------------------------------------------------------
   Atualização geral e virada de dia
   -------------------------------------------------------------------------- */
function refreshAllViews() {
  renderHeader();
  if (state.activeTab === 'today') {
    renderTodayPanel();
  } else if (state.activeTab === 'history') {
    renderHistoryPanel();
  } else if (state.activeTab === 'settings') {
    renderSettingsPanel();
  }
}

function handleDayChange(newTodayKey) {
  const wasViewingOldToday = state.selectedDateKey === state.lastTodayKey;
  state.lastTodayKey = newTodayKey;
  if (wasViewingOldToday) {
    state.selectedDateKey = newTodayKey;
  }
  refreshAllViews();
  showToast('Novo dia iniciado! Seu histórico anterior foi preservado.', 'success', 4200);
}

/* --------------------------------------------------------------------------
   Vínculo de eventos
   -------------------------------------------------------------------------- */
function bindEvents() {
  // Botão "Ativar Alertas" no topo
  dom.btnEnableAlerts.addEventListener('click', async () => {
    const result = await enableAlerts();
    updateAlertsButtonUI();

    if (result.permission === 'granted') {
      showToast('Alertas e som ativados com sucesso!', 'success');
    } else if (result.permission === 'denied') {
      showToast(
        'Notificações bloqueadas no navegador, mas o alerta na tela e o som estão prontos.',
        'default',
        4200
      );
    } else if (result.audioUnlocked) {
      showToast('Som suave desbloqueado! Mantenha o app aberto para os alertas.', 'success');
    } else {
      showToast('Alertas internos na tela ativados.');
    }
  });

  // Dispensar banner iOS
  dom.btnDismissIosBanner.addEventListener('click', () => {
    dom.iosBanner.hidden = true;
    setPref('iosBannerDismissed', true);
  });

  // Navegação por abas
  dom.navTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      if (targetTab) switchTab(targetTab);
    });
  });

  // Faixa horizontal de dias
  dom.dayStrip.addEventListener('click', (event) => {
    const chip = event.target.closest('.day-chip');
    if (!chip) return;
    const dateKey = chip.dataset.dateKey;
    if (!dateKey || dateKey === state.selectedDateKey) return;
    state.selectedDateKey = dateKey;
    renderTodayPanel();
  });

  // Voltar para hoje
  dom.btnBackToday.addEventListener('click', () => {
    state.selectedDateKey = getLocalDateKey();
    renderTodayPanel();
  });

  // Abrir modal de novo medicamento
  dom.fabAddMed.addEventListener('click', () => openMedModal());
  dom.btnEmptyAdd.addEventListener('click', () => openMedModal());

  // Delegação de cliques nos cards de medicamentos
  dom.medicationsList.addEventListener('click', (event) => {
    const actionBtn = event.target.closest('[data-action]');
    if (!actionBtn) return;

    const action = actionBtn.dataset.action;
    const medId = actionBtn.dataset.medId;
    if (!medId) return;

    const medication = getMedications().find((m) => m.id === medId);
    if (!medication) return;

    if (action === 'toggle-taken') {
      const updatedLog = toggleMedicationTaken(state.selectedDateKey, medication);
      renderTodayPanel();
      if (updatedLog && updatedLog.taken) {
        showToast(`Registrado como tomado às ${updatedLog.takenAt}.`, 'success');
      } else {
        showToast('Dose voltou para pendente.');
      }
    } else if (action === 'edit') {
      openMedModal(medication);
    } else if (action === 'delete') {
      promptDeleteMedication(medId);
    }
  });

  // Salvar e excluir dentro do modal de medicamento
  dom.medForm.addEventListener('submit', handleMedFormSubmit);
  dom.btnDeleteFromModal.addEventListener('click', () => {
    const id = dom.medIdInput.value.trim();
    if (id) promptDeleteMedication(id);
  });

  // Fechar modais via botão
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modalId = btn.dataset.closeModal;
      const modalEl = document.getElementById(modalId);
      if (modalEl) closeModal(modalEl);
    });
  });

  // Fechar modais clicando fora (exceto alerta urgente de remédio)
  dom.medModal.addEventListener('click', (event) => {
    if (event.target === dom.medModal) closeModal(dom.medModal);
  });
  dom.confirmModal.addEventListener('click', (event) => {
    if (event.target === dom.confirmModal) {
      state.confirmAction = null;
      closeModal(dom.confirmModal);
    }
  });

  // Botões do modal de confirmação
  dom.btnConfirmCancel.addEventListener('click', () => {
    state.confirmAction = null;
    closeModal(dom.confirmModal);
  });
  dom.btnConfirmAccept.addEventListener('click', () => {
    const callback = state.confirmAction;
    state.confirmAction = null;
    closeModal(dom.confirmModal);
    if (typeof callback === 'function') callback();
  });

  // Tecla Escape para acessibilidade
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!dom.confirmModal.hidden) {
      state.confirmAction = null;
      closeModal(dom.confirmModal);
    } else if (!dom.medModal.hidden) {
      closeModal(dom.medModal);
    }
  });

  // Botões do modal de alerta na hora do remédio
  dom.btnAlertTake.addEventListener('click', handleAlertTake);
  dom.btnAlertSnooze.addEventListener('click', handleAlertSnooze);

  // Histórico: copiar relatório e abrir dia
  dom.btnCopyReport.addEventListener('click', handleCopyReport);
  dom.historyList.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-open-date]');
    if (!btn) return;
    const targetDate = btn.dataset.openDate;
    if (!targetDate) return;
    state.selectedDateKey = targetDate;
    switchTab('today');
  });

  // Ajustes: Backup JSON e teste de alerta
  dom.btnExportJson.addEventListener('click', handleExportJson);
  dom.inputImportJson.addEventListener('change', handleImportJsonFile);
  if (dom.fileImportLabel) {
    dom.fileImportLabel.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        dom.inputImportJson.click();
      }
    });
  }
  dom.btnTestAlert.addEventListener('click', async () => {
    await enableAlerts();
    updateAlertsButtonUI();
    triggerTestAlert();
  });
}

/* --------------------------------------------------------------------------
   Inicialização do aplicativo
   -------------------------------------------------------------------------- */
function init() {
  cacheDom();
  renderHeader();
  renderIosInstallBanner();
  updateAlertsButtonUI();
  renderTodayPanel();
  bindEvents();

  startNotificationScheduler({
    onDue: enqueueDueAlert,
    onDayChange: handleDayChange
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
