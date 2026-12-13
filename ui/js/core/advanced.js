// --- Advanced / Power Features ---------------------------------------------
// One master switch plus a flag per power feature. Every flag defaults to OFF,
// so a fresh install stays lean. The flags are mirrored onto <html> as data
// attributes (data-adv, data-adv-tags, ...) which the CSS uses to hide the
// feature's UI, and exposed through isAdvancedFeatureEnabled() for the render
// and routing code that must skip the work entirely, not just the pixels.

const ADVANCED_FEATURE_KEYS = ['tags', 'nicknames', 'transforms', 'autosort', 'usecount'];

const ADVANCED_FEATURE_STORAGE = {
  tags: 'dualclip_adv_tags',
  nicknames: 'dualclip_adv_nicknames',
  transforms: 'dualclip_adv_transforms',
  autosort: 'dualclip_adv_autosort',
  // Paste-count badges keep their own legacy key so the moved toggle and any
  // value already saved under it stay in sync.
  usecount: 'dualclip_show_use_count_badge'
};

const ADVANCED_MASTER_STORAGE = 'dualclip_advanced_enabled';

function readAdvancedFlag(key) {
  try {
    const val = (typeof getSetting === 'function') ? getSetting(key) : localStorage.getItem(key);
    if (val === true || val === '1' || val === 1) return true;
    if (val === false || val === '0' || val === 0 || val === null || val === undefined) return false;
    return Boolean(val);
  } catch (e) { return false; }
}

function writeAdvancedFlag(key, enabled) {
  try {
    if (typeof setSetting === 'function') setSetting(key, !!enabled);
    else localStorage.setItem(key, enabled ? '1' : '0');
  } catch (e) {}
  // The read cache would otherwise serve the pre-toggle value to the immediate
  // repaint, leaving the feature's UI stale until the next unrelated render.
  try { if (typeof invalidateSettingsReadCache === 'function') invalidateSettingsReadCache(key); } catch (e) {}
  try { if (typeof window.invalidateSettingsReadCache === 'function') window.invalidateSettingsReadCache(key); } catch (e) {}
}

function isAdvancedEnabled() {
  return readAdvancedFlag(ADVANCED_MASTER_STORAGE);
}

function isAdvancedFeatureEnabled(feature) {
  if (!isAdvancedEnabled()) return false;
  const key = ADVANCED_FEATURE_STORAGE[feature];
  if (!key) return false;
  return readAdvancedFlag(key);
}

function applyAdvancedFlags() {
  const root = document.documentElement;
  if (!root) return;
  root.setAttribute('data-adv', isAdvancedEnabled() ? 'on' : 'off');
  ADVANCED_FEATURE_KEYS.forEach(f => {
    root.setAttribute('data-adv-' + f, isAdvancedFeatureEnabled(f) ? 'on' : 'off');
  });
  // The Auto-Sort rules only reach the backend while the feature is on, so
  // disabling it stops routing instead of only hiding the settings.
  try {
    if (typeof syncAutoSortRulesToBackend === 'function') syncAutoSortRulesToBackend();
  } catch (e) {}
  // Drop tag chips / nickname-only titles that may already be painted, and
  // repaint so enabling a feature brings its UI straight back.
  try { if (typeof refreshCachedPreferences === 'function') refreshCachedPreferences(); } catch (e) {}
  try {
    if (typeof renderVirtualWindow === 'function') renderVirtualWindow();
    else if (typeof renderClips === 'function') renderClips();
  } catch (e) {}
}

function setAdvancedEnabled(enabled) {
  writeAdvancedFlag(ADVANCED_MASTER_STORAGE, enabled);
  applyAdvancedFlags();
  syncAdvancedSettingsUI();
  if (typeof notifySettingSaved === 'function') notifySettingSaved('row_advanced_master');
}

function setAdvancedFeature(feature, enabled) {
  const key = ADVANCED_FEATURE_STORAGE[feature];
  if (!key) return;
  writeAdvancedFlag(key, enabled);
  applyAdvancedFlags();
  syncAdvancedSettingsUI();
  if (typeof notifySettingSaved === 'function') notifySettingSaved('row_adv_' + feature);
}

function toggleAdvancedMaster(el) {
  const next = el ? !el.classList.contains('on') : !isAdvancedEnabled();
  setAdvancedEnabled(next);
}

function toggleAdvancedFeature(el, feature) {
  const next = el ? !el.classList.contains('on') : !isAdvancedFeatureEnabled(feature);
  setAdvancedFeature(feature, next);
}

function syncAdvancedSettingsUI() {
  const master = document.getElementById('stAdvancedToggle');
  if (master) master.classList.toggle('on', isAdvancedEnabled());
  const map = {
    tags: 'stAdvTagsToggle',
    nicknames: 'stAdvNicknamesToggle',
    transforms: 'stAdvTransformsToggle',
    autosort: 'stAdvAutoSortToggle',
    usecount: 'stShowUseCountBadgeToggle'
  };
  Object.keys(map).forEach(feature => {
    const el = document.getElementById(map[feature]);
    if (el) el.classList.toggle('on', isAdvancedFeatureEnabled(feature));
  });
  const options = document.getElementById('advancedOptions');
  if (options) options.classList.toggle('disabled', !isAdvancedEnabled());
}

applyAdvancedFlags();

window.isAdvancedEnabled = isAdvancedEnabled;
window.isAdvancedFeatureEnabled = isAdvancedFeatureEnabled;
window.applyAdvancedFlags = applyAdvancedFlags;
window.setAdvancedEnabled = setAdvancedEnabled;
window.setAdvancedFeature = setAdvancedFeature;
window.toggleAdvancedMaster = toggleAdvancedMaster;
window.toggleAdvancedFeature = toggleAdvancedFeature;
window.syncAdvancedSettingsUI = syncAdvancedSettingsUI;

window.DC = window.DC || {};
window.DC.advanced = {
  isEnabled: isAdvancedEnabled,
  isFeatureEnabled: isAdvancedFeatureEnabled,
  apply: applyAdvancedFlags,
  syncUI: syncAdvancedSettingsUI
};
