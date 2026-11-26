/*
 * Sandbox mock of the WebView2 host bridge.
 *
 * Injected before ui/ scripts run. It replaces window.chrome.webview with an
 * in-page implementation of the same JSON protocol the C# host speaks, so the
 * real UI can run in plain Chromium without touching the user's machine.
 *
 * Config comes from window.__MOCK_CONFIG (set by the harness init script):
 *   clips          dataset size (default 500)
 *   seed           deterministic data seed (default 7)
 *   rpcLatency     ms added to every RPC reply (default 0)
 *   searchLatency  ms added to get_clips with a query (default 18)
 */
(function () {
  'use strict';

  var cfg = Object.assign(
    { clips: 500, seed: 7, rpcLatency: 0, searchLatency: 18 },
    window.__MOCK_CONFIG || {}
  );

  // --- deterministic RNG ---------------------------------------------------
  var _seed = cfg.seed >>> 0;
  function rnd() {
    _seed = (_seed + 0x6D2B79F5) >>> 0;
    var t = _seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function pick(arr) { return arr[Math.floor(rnd() * arr.length) % arr.length]; }
  function pickInt(min, max) { return min + Math.floor(rnd() * (max - min + 1)); }

  // --- synthetic clipboard rows -------------------------------------------
  var APPS = [
    'Code', 'chrome', 'slack', 'notepad', 'explorer', 'figma',
    'terminal', 'WINWORD', 'discord', 'spotify', 'Wispr Flow'
  ];
  var WORDS = [
    'clipboard', 'history', 'builder', 'release', 'commit', 'branch', 'sprint',
    'invoice', 'meeting', 'notes', 'design', 'palette', 'cache', 'window',
    'layout', 'preview', 'search', 'collection', 'shortcut', 'hotkey', 'index',
    'render', 'buffer', 'thread', 'vendor', 'deploy', 'rollback', 'patch'
  ];
  var SNIPPETS = [
    function () { return 'git commit -m "fix: keep the virtual pool stable while scrolling"\n';
    },
    function () { return 'https://github.com/example/dualclip/pull/' + pickInt(100, 999) + '\n';
    },
    function () {
      return 'function renderPool(items) {\n  const pool = document.getElementById("virtualPool");\n  pool.replaceChildren(...items.map(createRow));\n  return pool.childElementCount;\n}\n';
    },
    function () { return JSON.stringify({ ok: true, app: 'DualClip', version: '1.0.2', rows: pickInt(10, 999) }) + '\n'; },
    function () { return '# Weekly plan\n\n- ' + pick(WORDS) + ' review\n- ship ' + pick(WORDS) + '\n'; }
  ];

  function makeIconSvg(hue) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">' +
      '<rect width="32" height="32" rx="7" fill="hsl(' + hue + ' 55% 45%)"/>' +
      '<text x="16" y="21" font-family="Segoe UI" font-size="14" fill="#fff" text-anchor="middle">' +
      'D</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  var now = Date.now();
  var clips = [];
  for (var i = 0; i < cfg.clips; i++) {
    var app = pick(APPS);
    var isImage = rnd() < 0.12;
    var text = isImage
      ? ''
      : (rnd() < 0.25
          ? pick(SNIPPETS)()
          : new Array(pickInt(4, 28)).fill(0).map(function () { return pick(WORDS); }).join(' ') + ' ');
    var ageMinutes = i < 8 ? i * 3 : pickInt(60, 60 * 24 * 65);
    var usedAt = new Date(now - ageMinutes * 60000 - i * 1000).toISOString();
    var createdAt = new Date(now - (ageMinutes + 5) * 60000 - i * 1000).toISOString();
    clips.push({
      id: cfg.clips - i,
      sort_rank: cfg.clips - i,
      text_content: text,
      preview: isImage ? 'Screenshot Image' : text.slice(0, 120),
      title: '',
      track: rnd() < 0.15 ? 'voice' : 'manual',
      use_count: rnd() < 0.4 ? pickInt(1, 12) : 0,
      src_process: app,
      app_icon: '',
      is_image: isImage ? 1 : 0,
      image_path: '',
      image_data: '',
      thumbnail_data: isImage
        ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="68"><rect width="120" height="68" fill="#2a2f3a"/>' +
            '<circle cx="38" cy="30" r="14" fill="#5b8cff"/><rect x="62" y="20" width="46" height="8" rx="4" fill="#8a93a6"/>' +
            '<rect x="62" y="36" width="34" height="8" rx="4" fill="#8a93a6"/></svg>')
        : '',
      img_dims: isImage ? '1920 x 1080' : '',
      img_size: isImage ? '412 KB' : '',
      char_count: text.length,
      created_at: createdAt,
      last_used_at: usedAt,
      pinned: rnd() < 0.04 ? 1 : 0,
      favorite: rnd() < 0.06 ? 1 : 0,
      tags: rnd() < 0.18 ? [pick(['work', 'code', 'ops', 'design'])] : [],
      nickname: '',
      custom_title: '',
      collection: 'all',
      meta_json: JSON.stringify({ src_process: app, app_icon: rnd() < 0.1 ? makeIconSvg(pickInt(0, 360)) : '' })
    });
  }

  var stats = { calls: 0, get_clips: 0, lastQuery: '', rowsServed: 0, rpc: {}, log: [], unknown: [], pastes: 0 };

  // Paste history, mirroring the real backend's paste_events table closely enough
  // for the usage dashboard and milestones to be exercised for real.
  var pasteEvents = [];
  var startedAt = now;

  function recordPaste(clip) {
    if (!clip) return;
    clip.use_count = (clip.use_count || 0) + 1;
    clip.last_used_at = new Date().toISOString();
    stats.pastes++;
    pasteEvents.push({ clip_id: clip.id, ts: Date.now() });
    if (pasteEvents.length > 5000) pasteEvents.splice(0, pasteEvents.length - 5000);
  }

  function usageStats() {
    var weekAgo = Date.now() - 7 * 86400000;
    var totalPastes = clips.reduce(function (s, c) { return s + (c.use_count || 0); }, 0);
    var weeklyPastes = pasteEvents.filter(function (e) { return e.ts >= weekAgo; }).length;
    var byApp = {};
    clips.forEach(function (c) {
      var p = c.src_process || '';
      if (!p) return;
      byApp[p] = (byApp[p] || 0) + 1;
    });
    var topApps = Object.keys(byApp)
      .sort(function (a, b) { return byApp[b] - byApp[a]; })
      .slice(0, 5)
      .map(function (p) {
        return { process: p, name: p, count: byApp[p], percent: Math.round(byApp[p] / Math.max(1, clips.length) * 1000) / 10 };
      });
    var topReused = clips.filter(function (c) { return c.use_count > 0; })
      .slice()
      .sort(function (a, b) { return b.use_count - a.use_count; })
      .slice(0, 3)
      .map(function (c) { return { id: c.id, text: (c.text_content || c.preview || '').slice(0, 80), useCount: c.use_count }; });
    return {
      ok: true,
      allTimeCopies: clips.length,
      weeklyCopies: clips.filter(function (c) { return new Date(c.created_at).getTime() >= weekAgo; }).length,
      totalPastes: totalPastes,
      weeklyPastes: weeklyPastes,
      timeSavedMinutes: Math.round(totalPastes * 3.2 / 60 * 10) / 10,
      topApps: topApps,
      topReused: topReused
    };
  }

  function findClip(id) {
    for (var i = 0; i < clips.length; i++) if (clips[i].id === id) return clips[i];
    return null;
  }

  function deleteClip(id) {
    for (var i = 0; i < clips.length; i++) {
      if (clips[i].id === id) { clips.splice(i, 1); return true; }
    }
    return false;
  }

  function filterCollection(list, collection) {
    if (!collection || collection === 'all') return list;
    if (collection === 'pins') return list.filter(function (c) { return c.pinned; });
    if (collection === 'favorites') return list.filter(function (c) { return c.favorite; });
    if (collection === 'most_used') return list.slice().sort(function (a, b) { return b.use_count - a.use_count; });
    return list.filter(function (c) { return c.collection === collection; });
  }

  function handleGetClips(args) {
    var collection = args[0], query = args[4] || '', limit = args[6] || 100, offset = args[7] || 0;
    var list = filterCollection(clips, collection);
    if (query) {
      var q = String(query).toLowerCase();
      list = list.filter(function (c) {
        return (c.text_content && c.text_content.toLowerCase().indexOf(q) !== -1) ||
               (c.preview && c.preview.toLowerCase().indexOf(q) !== -1) ||
               (c.src_process && c.src_process.toLowerCase().indexOf(q) !== -1);
      });
    }
    stats.get_clips++;
    stats.lastQuery = query;
    var page = list.slice(offset, offset + limit);
    stats.rowsServed += page.length;
    return { ok: true, clips: page, gen: stats.get_clips, total: list.length, stale: false };
  }

  var DEFAULTS = {
    get_collections: function () { return { ok: true, collections: [] }; },
    get_collection_counts: function () { return { ok: true, counts: {}, total: clips.length }; },
    get_pinned: function () { return { ok: true, pinned: false }; },
    get_paused: function () { return { ok: true, paused: false }; },
    get_incognito_status: function () { return { ok: true, paused: false, is_timed: false, remaining_seconds: 0 }; },
    get_clear_stats: function () { return { ok: true, total: clips.length, pinned: 0, images: 0, starred: 0 }; },
    get_tags_for_clip: function () { return { ok: true, tags: [] }; },
    get_tag_stats: function () { return { ok: true, tags: [] }; },
    get_suggested_tags: function () { return { ok: true, tags: [] }; },
    get_clip: function (args) { return { ok: true, clip: clips.find(function (c) { return c.id === args[0]; }) || null }; },
    get_clip_text: function (args) {
      var c = clips.find(function (x) { return x.id === args[0]; });
      return { ok: true, text: c ? c.text_content : '' };
    },
    get_clip_temp_file: function () { return { ok: false, error: 'sandbox' }; },
    get_running_apps: function () { return { ok: true, apps: [] }; },
    get_usage_stats: function () { return usageStats(); },
    reset_usage_stats: function () {
      clips.forEach(function (c) { c.use_count = 0; });
      pasteEvents.length = 0;
      stats.pastes = 0;
      return { ok: true };
    },
    set_track_stats: function () { return { ok: true }; },
    get_storage_stats: function () {
      var images = clips.filter(function (c) { return c.is_image; }).length;
      return {
        ok: true, totalClips: clips.length, textClips: clips.length - images, imageClips: images,
        imagesSizeBytes: images * 412 * 1024, totalSizeBytes: clips.length * 512 + images * 412 * 1024,
        dbSizeBytes: 1024 * 512 + clips.length * 512, protectedClips: 0, pinnedClips: 0, favoriteClips: 0
      };
    },
    paste_clip: function (args) { recordPaste(findClip(args[0])); return { ok: true }; },
    paste_delete: function (args) { recordPaste(findClip(args[0])); deleteClip(args[0]); return { ok: true }; },
    paste_text: function () { stats.pastes++; pasteEvents.push({ clip_id: -1, ts: Date.now() }); return { ok: true }; },
    copy_clip: function () { return { ok: true }; },
    mark_used: function (args) { recordPaste(findClip(args[0])); return { ok: true }; },
    toggle_pin: function (args) {
      var c = findClip(args[0]);
      if (c) c.pinned = c.pinned ? 0 : 1;
      return { ok: true };
    },
    toggle_favorite: function (args) {
      var c = findClip(args[0]);
      if (c) c.favorite = c.favorite ? 0 : 1;
      return { ok: true };
    },
    delete_clip: function (args) { deleteClip(args[0]); return { ok: true }; },
    hide_window: function () { stats.hidden = (stats.hidden || 0) + 1; return { ok: true }; },
    get_hotkey: function () { return { ok: true, win: false, ctrl: true, alt: false, shift: false, vk: 86 }; },
    get_capture_filters: function () { return { ok: true, minLen: 1, ignoreWhitespace: true }; },
    get_auto_sort_rules: function () { return { ok: true, rules: [] }; },
    get_line_display: function () { return { ok: true, mode: '1' }; },
    get_thumb_size: function () { return { ok: true, size: 'sm' }; },
    get_layout_preset: function () { return { ok: true, preset: 'standard' }; },
    get_clip_details: function () { return { ok: true, details: 'hidden' }; },
    get_supporter_status: function () { return { ok: true, is_supporter: false }; },
    get_max_clips: function () { return { ok: true, max_clips: 500 }; },
    get_remember_window_size: function () { return { ok: true, remember: true }; },
    get_restore_clipboard: function () { return { ok: true, enabled: true }; },
    get_prevent_screen_capture: function () { return { ok: true, enabled: false }; },
    get_quick_number_paste: function () { return { ok: true, enabled: true }; },
    ui_ready: function () { return { ok: true }; }
  };

  function reply(id, result) {
    if (!id) return; // fire-and-forget
    listeners.forEach(function (cb) {
      try { cb({ data: { __rpc_response_id: id, result: result } }); } catch (e) { }
    });
  }

  var listeners = [];

  var timers = new Set();
  var pending = 0;

  function handle(msg) {
    if (!msg || msg.id === undefined) return;
    var method = msg.method;
    var args = msg.args || [];
    stats.calls++;
    stats.rpc[method] = (stats.rpc[method] || 0) + 1;
    if (stats.log.length > 400) stats.log.shift();
    stats.log.push(method);
    var result;
    var delay = cfg.rpcLatency;
    try {
      if (method === 'get_clips') {
        result = handleGetClips(args);
        if (args[4]) delay += cfg.searchLatency;
      } else if (DEFAULTS[method]) {
        result = DEFAULTS[method](args);
      } else {
        // The real host would answer ok:true for unknown methods too, but the
        // harness records them so a UI call with no mock behind it is visible.
        stats.unknown.push(method);
        result = { ok: true };
      }
    } catch (e) {
      result = { ok: false, error: String(e && e.message || e) };
    }
    if (msg.id === 0) return;
    pending++;
    var t = setTimeout(function () {
      timers.delete(t);
      pending--;
      reply(msg.id, result);
    }, delay);
    timers.add(t);
  }

  window.chrome = window.chrome || {};
  window.chrome.webview = {
    postMessage: function (msg) { handle(msg); },
    addEventListener: function (type, cb) { if (type === 'message') listeners.push(cb); },
    removeEventListener: function (type, cb) {
      var i = listeners.indexOf(cb);
      if (i >= 0) listeners.splice(i, 1);
    }
  };

  // Harness hooks (read-only inspection, no UI behaviour changes).
  window.__MOCK = {
    stats: stats,
    clips: clips,
    config: cfg,
    pushEvent: function (name, data) {
      listeners.forEach(function (cb) {
        try { cb({ data: { event: name, data: data } }); } catch (e) { }
      });
    }
  };
})();
