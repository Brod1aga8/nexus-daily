/* NEXUS INFINITY companion: local automatic snapshots, optional UI sounds, diagnostics. */
(() => {
  'use strict';
  const BACKUP_INTERVAL = 24 * 60 * 60 * 1000;
  const MAX_SNAPSHOTS = 3;
  const SOUND_KEY = 'nexus.infinity.sounds';
  const $ = (s, root=document) => root.querySelector(s);

  async function createLocalSnapshot() {
    if (!window.NexusDB) return;
    const now = Date.now();
    const existing = await NexusDB.getAll('backupSnapshots');
    const latest = existing.sort((a,b) => b.createdAt-a.createdAt)[0];
    if (latest && now-latest.createdAt < BACKUP_INTERVAL) return;
    const stores = {};
    const names = (await NexusDB.getStoreNames()).filter(n => n !== 'backupSnapshots');
    for (const name of names) stores[name] = await NexusDB.getAll(name);
    await NexusDB.put('backupSnapshots', {
      id: `auto-${now}`, createdAt: now,
      format: 'nexus-infinity-local-snapshot', version: 1, stores
    });
    const all = (await NexusDB.getAll('backupSnapshots')).sort((a,b) => b.createdAt-a.createdAt);
    for (const old of all.slice(MAX_SNAPSHOTS)) await NexusDB.delete('backupSnapshots', old.id);
    console.info('[NEXUS] Local automatic snapshot created');
  }

  function playTone(kind='tap') {
    if (localStorage.getItem(SOUND_KEY) !== 'on') return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      const tones = { tap: [520, 0.045], success: [760, 0.11], alert: [260, 0.09] };
      const [frequency, duration] = tones[kind] || tones.tap;
      osc.type = 'sine'; osc.frequency.setValueAtTime(frequency, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.035, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + duration + 0.015);
      osc.onended = () => ctx.close();
    } catch (_) { /* Audio is an optional enhancement. */ }
  }

  function installSettings() {
    const settings = $('#page-settings .settings-panel');
    if (!settings || $('#infinity-sound-setting')) return;
    const row = document.createElement('div');
    row.className = 'setting-row'; row.id = 'infinity-sound-setting';
    row.innerHTML = '<span><strong>Звуковые эффекты</strong><small>Ненавязчивые системные сигналы; можно отключить</small></span><label class="infinity-switch"><input id="infinity-sounds" type="checkbox"><span>Включить</span></label>';
    settings.appendChild(row);
    const checkbox = $('#infinity-sounds');
    checkbox.checked = localStorage.getItem(SOUND_KEY) === 'on';
    checkbox.addEventListener('change', () => {
      localStorage.setItem(SOUND_KEY, checkbox.checked ? 'on' : 'off');
      if (checkbox.checked) playTone('success');
    });
    const info = document.createElement('p');
    info.className = 'small-note';
    info.textContent = 'Автоматические локальные снимки создаются примерно раз в 24 часа (до 3 последних). Они не заменяют экспорт JSON во внешнее хранилище.';
    settings.appendChild(info);
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.id === 'export-data' || button.id === 'import-data') return;
    const isSuccess = button.type === 'submit' || /сохранить|создать|готово|выполнено/i.test(button.textContent || '');
    playTone(isSuccess ? 'success' : 'tap');
  }, true);

  const boot = () => {
    installSettings();
    createLocalSnapshot().catch(error => console.warn('[NEXUS] Automatic snapshot skipped:', error));
    if (window.MutationObserver) {
      const observer = new MutationObserver(installSettings);
      observer.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => observer.disconnect(), 10000);
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
