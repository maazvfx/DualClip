// --- WebView2 / C# Bridge Adapter ---
(function() {
  // Monotonically increasing rpcId initialized with timestamp offset to prevent cross-reload RPC collisions
  let rpcId = Math.floor((Date.now() % 10000000) * 100);
  const pendingCalls = new Map();

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.addEventListener('message', event => {
      let msg = event.data;
      if (typeof msg === 'string') {
        try { msg = JSON.parse(msg); } catch(e) {}
      }
      if (msg && msg.__rpc_response_id !== undefined) {
        const resolve = pendingCalls.get(msg.__rpc_response_id);
        if (resolve) {
          pendingCalls.delete(msg.__rpc_response_id);
          resolve(msg.result);
        }
      } else if (msg && msg.event) {
        if (msg.event === 'onClipAdded' && typeof window.onClipAdded === 'function') {
          window.onClipAdded(msg.data);
        } else if (msg.event === 'onClipUpdated' && typeof window.onClipUpdated === 'function') {
          window.onClipUpdated(msg.data);
        } else if (msg.event === 'refreshClips') {
          window._lastClearAt = Date.now();
          if (typeof window.refreshClips === 'function') {
            window.refreshClips();
          }
        } else if (msg.event === 'onWindowShow' && typeof window.onWindowShow === 'function') {
          if (typeof window.setWindowVisibility === 'function') window.setWindowVisibility(true);
          window.onWindowShow();
        } else if (msg.event === 'onWindowHide' && typeof window.onWindowHide === 'function') {
          if (typeof window.setWindowVisibility === 'function') window.setWindowVisibility(false);
          window.onWindowHide();
        } else if (msg.event === 'onCaptureStateChanged' && typeof window.onCaptureStateChanged === 'function') {
          window.onCaptureStateChanged(msg.data);
        } else if (msg.event === 'onWindowMoveEnded') {
          // The native move loop returned; clip rows become interactive again.
          if (typeof window.__dcDisarmWindowMove === 'function') window.__dcDisarmWindowMove();
        } else if (msg.event === 'onPauseChanged' && typeof window.onPauseChanged === 'function') {
          window.onPauseChanged(msg.data);
        } else if (msg.event === 'onCycleNext' && typeof window.onCycleNext === 'function') {
          window.onCycleNext();
        } else if (msg.event === 'onWinReleased' && typeof window.onWinReleased === 'function') {
          window.onWinReleased();
        } else if (msg.event === 'onToast') {
          if (msg.data && msg.data.message && typeof window.showToast === 'function') {
            window.showToast(msg.data.message);
          }
        } else if (msg.event === 'onDropZoneShow') {
          if (typeof window.onDropZoneShow === 'function') window.onDropZoneShow();
        } else if (msg.event === 'onDropZoneHide') {
          if (typeof window.onDropZoneHide === 'function') window.onDropZoneHide();
        } else if (msg.event === 'refreshStorageStats') {
          if (typeof window.refreshStorageStats === 'function') window.refreshStorageStats();
        }
      }
    });
  }

  // Browser-only demo data when running outside WebView2 (e.g. localhost preview)
  const demoState = (() => {
    const now = Date.now();
    const iso = (minsAgo) => new Date(now - minsAgo * 60000).toISOString();
    const collections = [
      { id: 'work', name: 'Work', pinned: true, sort_order: 0, parentId: null },
      { id: 'code', name: 'Code Snippets', pinned: true, sort_order: 1, parentId: null },
      { id: 'react', name: 'React', pinned: false, sort_order: 2, parentId: 'code' },
      { id: 'links', name: 'Links & Docs', pinned: false, sort_order: 3, parentId: null },
      { id: 'design', name: 'Design', pinned: false, sort_order: 4, parentId: null },
      { id: 'personal', name: 'Personal', pinned: false, sort_order: 5, parentId: null },
      { id: 'prompts', name: 'Prompts', pinned: false, sort_order: 6, parentId: null },
      { id: 'commands', name: 'Commands', pinned: false, sort_order: 7, parentId: null },
      { id: 'sql', name: 'SQL', pinned: false, sort_order: 8, parentId: null },
      { id: 'css', name: 'CSS', pinned: false, sort_order: 9, parentId: null },
      { id: 'apis', name: 'APIs', pinned: false, sort_order: 10, parentId: null },
      { id: 'emails', name: 'Emails', pinned: false, sort_order: 11, parentId: null },
      { id: 'notes', name: 'Notes', pinned: false, sort_order: 12, parentId: null },
      { id: 'snippets', name: 'Snippets', pinned: false, sort_order: 13, parentId: null },
      { id: 'ideas', name: 'Ideas', pinned: false, sort_order: 14, parentId: null },
      { id: 'projects', name: 'Projects', pinned: false, sort_order: 15, parentId: null },
      { id: 'bugs', name: 'Bugs', pinned: false, sort_order: 16, parentId: null },
      { id: 'docs', name: 'Docs', pinned: false, sort_order: 17, parentId: null },
      { id: 'templates', name: 'Templates', pinned: false, sort_order: 18, parentId: null },
      { id: 'colors', name: 'Colors', pinned: false, sort_order: 19, parentId: null },
      { id: 'regex', name: 'Regex', pinned: false, sort_order: 20, parentId: null },
      { id: 'git', name: 'Git', pinned: false, sort_order: 21, parentId: null },
      { id: 'docker', name: 'Docker', pinned: false, sort_order: 22, parentId: null },
      { id: 'scripts', name: 'Scripts', pinned: false, sort_order: 23, parentId: null },
      { id: 'archive', name: 'Archive', pinned: false, sort_order: 24, parentId: null },
      { id: 'bookmarks', name: 'Bookmarks', pinned: false, sort_order: 25, parentId: null },
      { id: 'quotes', name: 'Quotes', pinned: false, sort_order: 26, parentId: null }
    ];
    let nextId = 100;
    const clips = [
      {
        id: 1, text_content: 'https://github.com/maaz/dualclip', title: 'DualClip GitHub Repo',
        nickname: 'repo', src_process: 'chrome', collection: 'all', pinned: true, favorite: true,
        use_count: 14, tags: ['work', 'git'], created_at: iso(2), last_used_at: iso(2), sort_rank: 120
      },
      {
        id: 2, text_content: 'git status && git add -A && git commit -m "Update UI"', title: 'Quick Git Commit',
        src_process: 'WindowsTerminal', collection: 'all', pinned: true, favorite: false,
        use_count: 9, tags: ['git', 'cli'], created_at: iso(8), last_used_at: iso(8), sort_rank: 119
      },
      {
        id: 3, text_content: 'const debounce = (fn, ms = 250) => {\n  let t;\n  return (...args) => {\n    clearTimeout(t);\n    t = setTimeout(() => fn(...args), ms);\n  };\n};',
        title: 'Debounce Helper (JS)', src_process: 'Code', collection: 'react', pinned: false, favorite: true,
        use_count: 7, tags: ['js', 'utils'], created_at: iso(25), last_used_at: iso(20), sort_rank: 118
      },
      {
        id: 4, text_content: '#3B82F6', title: 'Primary Accent Blue',
        src_process: 'Figma', collection: 'all', pinned: false, favorite: true,
        use_count: 11, tags: ['color', 'design'], created_at: iso(45), last_used_at: iso(30), sort_rank: 117
      },
      {
        id: 5, text_content: 'SELECT id, title, use_count FROM clips WHERE pinned = 1 ORDER BY last_used_at DESC LIMIT 25;',
        title: 'Pinned Clips SQL Query', src_process: 'Code', collection: 'code', pinned: false, favorite: false,
        use_count: 4, tags: ['sql'], created_at: iso(90), last_used_at: iso(70), sort_rank: 116
      },
      {
        id: 6, text_content: 'Hey team, the new release build is ready for testing. Let me know if you spot any layout issues!',
        title: 'Release Check-in Message', src_process: 'Slack', collection: 'all', pinned: false, favorite: false,
        use_count: 3, tags: ['work', 'team'], created_at: iso(140), last_used_at: iso(120), sort_rank: 115
      },
      {
        id: 7, text_content: 'https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API',
        title: 'MDN Clipboard API Docs', src_process: 'chrome', collection: 'links', pinned: false, favorite: false,
        use_count: 5, tags: ['docs', 'web'], created_at: iso(210), last_used_at: iso(180), sort_rank: 114
      },
      {
        id: 8, text_content: 'support@dualclip.app', title: 'Support Email',
        nickname: 'mail', src_process: 'Outlook', collection: 'all', pinned: false, favorite: true,
        use_count: 8, tags: ['work', 'contact'], created_at: iso(360), last_used_at: iso(300), sort_rank: 113
      },
      {
        id: 9, text_content: 'dotnet build DualClip.csproj -c Release',
        title: 'Release Build Command', src_process: 'WindowsTerminal', collection: 'code', pinned: false, favorite: false,
        use_count: 6, tags: ['cli', 'dotnet'], created_at: iso(1500), last_used_at: iso(1450), sort_rank: 112
      },
      {
        id: 10, text_content: '{\n  "theme": "dark",\n  "compact": false,\n  "maxClips": 500\n}',
        title: 'Default App Config JSON', src_process: 'Code', collection: 'all', pinned: false, favorite: false,
        use_count: 2, tags: ['json', 'config'], created_at: iso(1800), last_used_at: iso(1700), sort_rank: 111
      },
      {
        id: 11, text_content: 'Meeting notes: 1) Finalize sidebar spacing 2) Verify keyboard shortcuts 3) Ship v1.0.3',
        title: 'Sprint Notes', src_process: 'Notepad', collection: 'work', pinned: false, favorite: false,
        use_count: 1, tags: ['work', 'notes'], created_at: iso(2900), last_used_at: iso(2800), sort_rank: 110
      },
      {
        id: 12, text_content: 'linear-gradient(135deg, #6366f1 0%, #3b82f6 100%)',
        title: 'Hero Card Gradient', src_process: 'Figma', collection: 'design', pinned: false, favorite: false,
        use_count: 4, tags: ['css', 'design'], created_at: iso(4300), last_used_at: iso(4200), sort_rank: 109
      }
    ];
    const settings = {
      pinned: false,
      clip_details: 'compact',
      layout_preset: 'standard',
      thumb_size: 'sm',
      paused: false,
      ignore_passwords: true,
      capture_images: true,
      min_len: 1,
      ignore_whitespace: true,
      smart_shortcuts: true,
      double_copy_override: true,
      quick_number_paste: true,
      live_preview: true,
      line_display: 'multi',
      restore_clipboard: false,
      prevent_screen_capture: false,
      suppress_in_fullscreen: false,
      start_hidden: false,
      remember_window_size: true,
      window_position_mode: 'cursor',
      tray_position_mode: 'bottom-right',
      auto_expire_days: 0,
      auto_expire_hours: 0,
      supporter_status: false,
      hotkey: { win: false, ctrl: true, alt: true, shift: false, vk: 86 },
      blocklist: { enabled: false, apps: [] },
      auto_sort_rules: []
    };
    return {
      collections,
      clips,
      settings,
      nextId: () => ++nextId
    };
  })();

  function applyBrowserFrameSize(w, h) {
    if (window.chrome && window.chrome.webview) return;
    try {
      const styleId = 'dc-browser-preview-frame-style';
      let st = document.getElementById(styleId);
      if (!st) {
        st = document.createElement('style');
        st.id = styleId;
        st.textContent = [
          'html, body { background: #0b0c10 !important; margin: 0 !important; width: 100% !important; height: 100% !important; display: flex !important; align-items: center !important; justify-content: center !important; overflow: auto !important; }',
          '#appFrame { position: relative !important; flex: 0 0 auto !important; border-radius: 0 !important; box-shadow: 0 18px 50px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.08) !important; overflow: hidden !important; transition: width 0.16s ease, height 0.16s ease; }'
        ].join('\n');
        (document.head || document.documentElement).appendChild(st);
      }
      const frame = document.getElementById('appFrame');
      if (frame) {
        frame.style.width = w + 'px';
        frame.style.height = h + 'px';
        frame.style.maxWidth = '100vw';
        frame.style.maxHeight = '100vh';
      }
    } catch (_) {}
  }

  function handleBrowserDemoRpc(method, args) {
    const s = demoState;
    const findClip = (id) => s.clips.find(c => String(c.id) === String(id));
    switch (method) {
      case 'get_clips': {
        const [col = 'all', fType = 'all', fApp = 'all', _fTime = 'any', query = '', sort = 'recent', limit = 100, offset = 0] = args;
        let list = s.clips.slice();
        if (col === 'favorites') list = list.filter(c => c.favorite);
        else if (col === 'pins') list = list.filter(c => c.pinned);
        else if (col === 'most_used') list = list.filter(c => (c.use_count || 0) > 0).sort((a, b) => (b.use_count || 0) - (a.use_count || 0));
        else if (col && col !== 'all') list = list.filter(c => c.collection === col);
        if (fType === 'links') list = list.filter(c => /^https?:\/\//i.test(c.text_content || ''));
        else if (fType === 'images') list = list.filter(c => c.is_image);
        else if (fType === 'text') list = list.filter(c => !c.is_image);
        if (fApp && fApp !== 'all') list = list.filter(c => (c.src_process || '').toLowerCase() === String(fApp).toLowerCase());
        if (query && String(query).trim()) {
          const q = String(query).trim().toLowerCase();
          list = list.filter(c =>
            (c.text_content || '').toLowerCase().includes(q) ||
            (c.title || '').toLowerCase().includes(q) ||
            (c.nickname || '').toLowerCase().includes(q) ||
            (c.src_process || '').toLowerCase().includes(q) ||
            (Array.isArray(c.tags) && c.tags.some(t => t.toLowerCase().includes(q)))
          );
        }
        if (sort === 'most_used') list.sort((a, b) => (b.use_count || 0) - (a.use_count || 0));
        else if (col !== 'most_used') list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.sort_rank || 0) - (a.sort_rank || 0));
        const sliced = list.slice(offset || 0, (offset || 0) + (limit || 100));
        return { ok: true, clips: sliced, total: list.length, gen: 1 };
      }
      case 'get_clip':
      case 'get_clip_text': {
        const c = findClip(args[0]);
        return c ? { ok: true, clip: c, text: c.text_content } : { ok: false, error: 'Not found' };
      }
      case 'add_clip': {
        const text = String(args[0] || '').trim();
        if (!text) return { ok: false };
        const id = s.nextId();
        const nowIso = new Date().toISOString();
        const item = {
          id, text_content: text, title: text.slice(0, 48), src_process: 'Clipboard',
          collection: 'all', pinned: false, favorite: false, use_count: 0, tags: [],
          created_at: nowIso, last_used_at: nowIso, sort_rank: 200 + id
        };
        s.clips.unshift(item);
        return { ok: true, clip: item };
      }
      case 'update_clip': {
        const c = findClip(args[0]);
        if (c) c.text_content = String(args[1] || '');
        return { ok: !!c };
      }
      case 'delete_clip': {
        const idx = s.clips.findIndex(c => String(c.id) === String(args[0]));
        if (idx >= 0) s.clips.splice(idx, 1);
        return { ok: idx >= 0 };
      }
      case 'toggle_pin': {
        const c = findClip(args[0]);
        if (c) c.pinned = !c.pinned;
        return { ok: !!c, pinned: c ? c.pinned : false };
      }
      case 'toggle_favorite': {
        const c = findClip(args[0]);
        if (c) c.favorite = !c.favorite;
        return { ok: !!c, favorite: c ? c.favorite : false };
      }
      case 'paste_clip':
      case 'copy_clip': {
        const c = findClip(args[0]);
        if (c) {
          c.use_count = (c.use_count || 0) + 1;
          c.last_used_at = new Date().toISOString();
          if (navigator.clipboard && c.text_content) navigator.clipboard.writeText(c.text_content).catch(() => {});
        }
        return { ok: !!c };
      }
      case 'set_custom_title': {
        const c = findClip(args[0]);
        if (c) c.title = String(args[1] || '');
        return { ok: !!c };
      }
      case 'set_nickname': {
        const c = findClip(args[0]);
        if (c) c.nickname = String(args[1] || '');
        return { ok: !!c };
      }
      case 'move_to_collection': {
        const c = findClip(args[0]);
        if (c) c.collection = args[1] || 'all';
        return { ok: !!c };
      }
      case 'get_collections':
        return { ok: true, collections: s.collections.slice() };
      case 'get_collection_counts': {
        const counts = { all: s.clips.length, favorites: s.clips.filter(c => c.favorite).length, pins: s.clips.filter(c => c.pinned).length };
        s.clips.forEach(c => {
          if (c.collection && c.collection !== 'all') counts[c.collection] = (counts[c.collection] || 0) + 1;
        });
        return { ok: true, counts };
      }
      case 'save_collection': {
        const [id, name, pinned, sortOrder, parentId] = args;
        const existing = s.collections.find(c => c.id === id);
        if (existing) {
          existing.name = name || existing.name;
          existing.pinned = !!pinned;
          existing.sort_order = sortOrder | 0;
          existing.parentId = parentId || null;
        } else if (id) {
          s.collections.push({ id, name: name || id, pinned: !!pinned, sort_order: sortOrder | 0, parentId: parentId || null });
        }
        return { ok: true };
      }
      case 'rename_collection': {
        const col = s.collections.find(c => c.id === args[0]);
        if (col) col.name = String(args[1] || col.name);
        return { ok: !!col };
      }
      case 'delete_collection_def': {
        const [id, deleteClips] = args;
        const idx = s.collections.findIndex(c => c.id === id);
        if (idx >= 0) s.collections.splice(idx, 1);
        if (deleteClips) {
          for (let i = s.clips.length - 1; i >= 0; i--) {
            if (s.clips[i].collection === id) s.clips.splice(i, 1);
          }
        } else {
          s.clips.forEach(c => { if (c.collection === id) c.collection = 'all'; });
        }
        return { ok: true };
      }
      case 'set_tags_for_clip': {
        const c = findClip(args[0]);
        if (c) c.tags = Array.isArray(args[1]) ? args[1] : [];
        return { ok: !!c };
      }
      case 'get_tags_for_clip': {
        const c = findClip(args[0]);
        return { ok: true, tags: c && Array.isArray(c.tags) ? c.tags : [] };
      }
      case 'get_tag_stats':
      case 'get_suggested_tags': {
        const map = {};
        s.clips.forEach(c => (c.tags || []).forEach(t => { map[t] = (map[t] || 0) + 1; }));
        const tags = Object.keys(map).map(name => ({ name, count: map[name] })).sort((a, b) => b.count - a.count);
        return { ok: true, tags };
      }
      case 'get_usage_stats': {
        const totalPastes = s.clips.reduce((acc, c) => acc + (c.use_count || 0), 0);
        return {
          ok: true,
          stats: { totalClips: s.clips.length, totalPastes, favoritesCount: s.clips.filter(c => c.favorite).length, pinnedCount: s.clips.filter(c => c.pinned).length }
        };
      }
      case 'get_storage_stats':
        return { ok: true, totalClips: s.clips.length, dbSizeBytes: 128 * 1024, imageCount: 0, imagesSizeBytes: 0 };
      case 'get_clear_stats':
        return { ok: true, total: s.clips.length, pinned: s.clips.filter(c => c.pinned).length, favorites: s.clips.filter(c => c.favorite).length, images: 0 };
      case 'get_pinned': return { ok: true, pinned: s.settings.pinned };
      case 'set_pinned': s.settings.pinned = !!args[0]; return { ok: true };
      case 'get_clip_details': return { ok: true, details: s.settings.clip_details };
      case 'set_clip_details': s.settings.clip_details = args[0] || 'compact'; return { ok: true };
      case 'get_layout_preset': return { ok: true, preset: s.settings.layout_preset };
      case 'set_layout_preset': {
        const preset = args[0] || 'standard';
        s.settings.layout_preset = preset;
        applyBrowserFrameSize(preset === 'compact' ? 300 : 780, preset === 'compact' ? 240 : 580);
        return { ok: true };
      }
      case 'set_window_size': {
        const w = Number(args[0]) || 780;
        const h = Number(args[1]) || 580;
        applyBrowserFrameSize(w, h);
        return { ok: true };
      }
      case 'reset_window_size': {
        const isCompact = (args[0] || s.settings.layout_preset) === 'compact';
        applyBrowserFrameSize(isCompact ? 300 : 780, isCompact ? 240 : 580);
        return { ok: true };
      }
      case 'get_thumb_size': return { ok: true, size: s.settings.thumb_size };
      case 'set_thumb_size': s.settings.thumb_size = args[0] || 'sm'; return { ok: true };
      case 'get_paused': return { ok: true, paused: s.settings.paused };
      case 'set_paused': s.settings.paused = !!args[0]; return { ok: true };
      case 'get_ignore_passwords': return { ok: true, ignore: s.settings.ignore_passwords };
      case 'set_ignore_passwords': s.settings.ignore_passwords = !!args[0]; return { ok: true };
      case 'get_capture_images': return { ok: true, capture: s.settings.capture_images };
      case 'set_capture_images': s.settings.capture_images = !!args[0]; return { ok: true };
      case 'get_capture_filters': return { ok: true, minLen: s.settings.min_len, ignoreWhitespace: s.settings.ignore_whitespace };
      case 'set_capture_filters': s.settings.min_len = args[0] | 0; s.settings.ignore_whitespace = !!args[1]; return { ok: true };
      case 'get_hotkey': return { ok: true, ...s.settings.hotkey };
      case 'get_auto_sort_rules': return { ok: true, rules: s.settings.auto_sort_rules };
      case 'set_auto_sort_rules': s.settings.auto_sort_rules = args[0] || []; return { ok: true };
      case 'get_smart_shortcuts': return { ok: true, enabled: s.settings.smart_shortcuts };
      case 'set_smart_shortcuts': s.settings.smart_shortcuts = !!args[0]; return { ok: true };
      case 'get_running_apps': return { ok: true, apps: ['Code.exe', 'chrome.exe', 'WindowsTerminal.exe', 'Figma.exe', 'Slack.exe'] };
      case 'get_blocklist': return { ok: true, ...s.settings.blocklist };
      case 'set_blocklist': s.settings.blocklist = { enabled: !!args[0], apps: args[1] || [] }; return { ok: true };
      case 'get_double_copy_override': return { ok: true, enabled: s.settings.double_copy_override };
      case 'set_double_copy_override': s.settings.double_copy_override = !!args[0]; return { ok: true };
      case 'get_quick_number_paste': return { ok: true, enabled: s.settings.quick_number_paste };
      case 'set_quick_number_paste': s.settings.quick_number_paste = !!args[0]; return { ok: true };
      case 'get_live_preview': return { ok: true, enabled: s.settings.live_preview };
      case 'set_live_preview': s.settings.live_preview = !!args[0]; return { ok: true };
      case 'get_line_display': return { ok: true, mode: s.settings.line_display };
      case 'set_line_display': s.settings.line_display = args[0] || 'multi'; return { ok: true };
      case 'get_restore_clipboard': return { ok: true, enabled: s.settings.restore_clipboard };
      case 'set_restore_clipboard': s.settings.restore_clipboard = !!args[0]; return { ok: true };
      case 'get_prevent_screen_capture': return { ok: true, enabled: s.settings.prevent_screen_capture };
      case 'set_prevent_screen_capture': s.settings.prevent_screen_capture = !!args[0]; return { ok: true };
      case 'get_suppress_in_fullscreen': return { ok: true, enabled: s.settings.suppress_in_fullscreen };
      case 'set_suppress_in_fullscreen': s.settings.suppress_in_fullscreen = !!args[0]; return { ok: true };
      case 'get_start_hidden': return { ok: true, enabled: s.settings.start_hidden };
      case 'set_start_hidden': s.settings.start_hidden = !!args[0]; return { ok: true };
      case 'get_remember_window_size': return { ok: true, remember: s.settings.remember_window_size };
      case 'set_remember_window_size': s.settings.remember_window_size = !!args[0]; return { ok: true };
      case 'get_window_position_mode': return { ok: true, mode: s.settings.window_position_mode };
      case 'set_window_position_mode': s.settings.window_position_mode = args[0] || 'cursor'; return { ok: true };
      case 'get_tray_position_mode': return { ok: true, mode: s.settings.tray_position_mode };
      case 'set_tray_position_mode': s.settings.tray_position_mode = args[0] || 'bottom-right'; return { ok: true };
      case 'get_auto_expire_days': return { ok: true, days: s.settings.auto_expire_days };
      case 'set_auto_expire_days': s.settings.auto_expire_days = args[0] | 0; return { ok: true };
      case 'get_auto_expire_hours': return { ok: true, hours: s.settings.auto_expire_hours };
      case 'set_auto_expire_hours': s.settings.auto_expire_hours = args[0] | 0; return { ok: true };
      case 'get_supporter_status': return { ok: true, isSupporter: s.settings.supporter_status };
      case 'set_supporter_status': s.settings.supporter_status = !!args[0]; return { ok: true };
      case 'ui_ready': {
        const isCompact = document.documentElement.getAttribute('data-layout-preset') === 'compact';
        applyBrowserFrameSize(isCompact ? 300 : 780, isCompact ? 240 : 580);
        setTimeout(() => {
          try {
            if (typeof window.loadClipsFromBackend === 'function') window.loadClipsFromBackend();
            if (typeof window.refreshCollectionCounts === 'function') window.refreshCollectionCounts();
          } catch (_) {}
        }, 30);
        return { ok: true };
      }
      default:
        return { ok: true };
    }
  }

  function callHost(method, args, timeoutMs) {
    return new Promise((resolve) => {
      if (!window.chrome || !window.chrome.webview) {
        resolve(handleBrowserDemoRpc(method, args || []));
        return;
      }
      const id = ++rpcId;
      const isDialogMethod = ['browse_application', 'export_clips', 'import_into_collection', 'import_dropped_package', 'import_package_base64', 'clear_history', 'clear_collection', 'delete_clips_in_collection'].includes(method);
      const limit = typeof timeoutMs === 'number' ? timeoutMs : (isDialogMethod ? 120000 : 8000);
      const timer = setTimeout(() => {
        if (pendingCalls.has(id)) {
          pendingCalls.delete(id);
          resolve({ ok: false, error: 'RPC timeout: ' + method });
        }
      }, limit);
      pendingCalls.set(id, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
      window.chrome.webview.postMessage({
        id: id,
        method: method,
        args: args || []
      });
    });
  }

  window.pywebview = {
    api: {
      get_clips: (collection, filterType, filterApp, filterTime, query, sort, limit, offset, fuzzy) => {
        if (typeof callHostChecked === 'function') {
          return callHostChecked('get_clips', {
            collection: collection,
            filterType: filterType,
            filterApp: filterApp,
            filterTime: filterTime,
            query: query,
            sort: sort,
            limit: limit,
            offset: offset,
            fuzzyEnabled: fuzzy
          });
        }
        return callHost('get_clips', [collection, filterType, filterApp, filterTime, query, sort, limit, offset, fuzzy]);
      },
      paste_clip: (id, stayOpen) => callHost('paste_clip', [id, !!stayOpen]),
      paste_delete: (id) => callHost('paste_delete', [id]),
      paste_text: (text) => callHost('paste_text', [text]),
      copy_clip: (id) => callHost('copy_clip', [id]),
      set_clipboard_text: (text) => callHost('set_clipboard_text', [text]),
      paste_multi: (ids, stayOpen) => callHost('paste_multi', [ids, !!stayOpen]),
      delete_clip: (id) => callHost('delete_clip', [id]),
      set_custom_title: (id, title) => callHost('set_custom_title', [id, title]),
      set_nickname: (id, nickname) => callHost('set_nickname', [id, nickname]),
      update_clip: (id, newText) => callHost('update_clip', [id, newText]),
      add_clip: (text) => callHost('add_clip', [text]),
      restore_clip: (snapshot) => callHost('restore_clip', [snapshot]),
      toggle_pin: (id) => callHost('toggle_pin', [id]),
      toggle_favorite: (id) => callHost('toggle_favorite', [id]),
      hide_window: () => callHost('hide_window', []),
      window_show_ack: () => callHost('window_show_ack', []),
      set_pinned: (pinned) => callHost('set_pinned', [pinned]),
      set_modal_open: (open) => callHost('set_modal_open', [!!open]),
      get_pinned: () => callHost('get_pinned', []),
      set_window_pos: (x, y) => callHost('set_window_pos', [x, y]),
      start_drag: () => callHost('start_drag', []),
      // persist defaults to true when omitted; transient callers (Settings, lightbox)
      // pass false so their size never overwrites the remembered window size.
      set_window_size: (w, h, animate, persist) => callHost('set_window_size', [w, h, !!animate, persist !== false]),
      resize_window: (w, h) => callHost('resize_window', [w, h]),
      start_resize: (direction) => callHost('start_resize', [direction || 'bottom-right']),
      drag_resize_start: (direction) => callHost('drag_resize_start', [direction || 'bottom-right']),
      drag_resize_step: (direction, dx, dy) => callHost('drag_resize_step', [direction || 'bottom-right', Math.round(dx), Math.round(dy)]),
      drag_resize_end: (direction, dx, dy) => callHost('drag_resize_end', [direction || 'bottom-right', Math.round(dx), Math.round(dy)]),
      // Optional layout arg ('compact' | 'standard'); empty string = native
      // falls back to the mirrored size, then the Standard preset.
      reset_window_size: (layout) => callHost('reset_window_size', [layout || '']),
      set_clip_details: (details) => callHost('set_clip_details', [details || 'hidden']),
      get_clip_details: () => callHost('get_clip_details', []),
      set_layout_preset: (preset) => callHost('set_layout_preset', [preset || 'standard']),
      get_layout_preset: () => callHost('get_layout_preset', []),
      set_show_taskbar: (show) => callHost('set_show_taskbar', [show]),
      set_autostart: (enable) => callHost('set_autostart', [enable]),
      set_start_hidden: (enable) => callHost('set_start_hidden', [enable]),
      get_start_hidden: () => callHost('get_start_hidden', []),
      set_thumb_size: (size) => callHost('set_thumb_size', [size || 'sm']),
      get_thumb_size: () => callHost('get_thumb_size', []),
      set_paused: (paused) => callHost('set_paused', [paused]),
      set_timed_incognito: (minutes) => callHost('set_timed_incognito', [minutes]),
      get_paused: () => callHost('get_paused', []),
      clear_history: (includePinned, excludedCols, keepStarred, deleteUnpinned, deleteImages, colPinned, colStarred, deleteCols) => callHost('clear_history', [
        includePinned,
        excludedCols || [],
        typeof keepStarred === 'boolean' ? keepStarred : true,
        typeof deleteUnpinned === 'boolean' ? deleteUnpinned : true,
        typeof deleteImages === 'boolean' ? deleteImages : true,
        Array.isArray(colPinned) ? colPinned : [],
        Array.isArray(colStarred) ? colStarred : [],
        Array.isArray(deleteCols) ? deleteCols : []
      ]),
      rename_collection: (id, newName) => callHost('rename_collection', [id, newName]),
      move_to_collection: (id, col) => callHost('move_to_collection', [id, col]),
      merge_collection: (sourceCol, targetCol) => callHost('merge_collection', [sourceCol, targetCol]),
      clear_collection: (colId) => callHost('clear_collection', [colId]),
      delete_clips_in_collection: (colId) => callHost('delete_clips_in_collection', [colId]),
      get_collections: () => callHost('get_collections', []),
      get_collection_counts: () => callHost('get_collection_counts', []),
      get_clear_stats: () => callHost('get_clear_stats', []),
      save_collection: (id, name, pinned, sortOrder, parentId = null) => callHost('save_collection', [id, name, !!pinned, sortOrder | 0, parentId || null]),
      set_collection_parent: (colId, parentId) => callHost('set_collection_parent', [colId, parentId || null]),
      delete_collection_def: (id, deleteClips) => callHost('delete_collection_def', deleteClips ? [id, true] : [id]),
      reassign_collection: (fromId, toId) => callHost('reassign_collection', [fromId, toId]),
      migrate_collection_keys: (pairs) => callHost('migrate_collection_keys', [pairs]),
      set_ignore_passwords: (ignore) => callHost('set_ignore_passwords', [ignore]),
      get_ignore_passwords: () => callHost('get_ignore_passwords', []),
      set_capture_images: (capture) => callHost('set_capture_images', [capture]),
      get_capture_images: () => callHost('get_capture_images', []),
      set_capture_filters: (minLen, ignoreWhitespace) => callHost('set_capture_filters', [minLen, ignoreWhitespace]),
      get_capture_filters: () => callHost('get_capture_filters', []),
      set_max_clips: (maxClips) => callHost('set_max_clips', [maxClips]),
      get_hotkey: () => callHost('get_hotkey', []),
      set_hotkey: (win, ctrl, alt, shift, vk) => callHost('set_hotkey', [win, ctrl, alt, shift, vk]),
      set_auto_sort_rules: (rules) => callHost('set_auto_sort_rules', [rules]),
      get_auto_sort_rules: () => callHost('get_auto_sort_rules', []),
      set_suppress_in_fullscreen: (enabled) => callHost('set_suppress_in_fullscreen', [!!enabled]),
      get_suppress_in_fullscreen: () => callHost('get_suppress_in_fullscreen', []),
      set_theme_color: (colorHex) => callHost('set_theme_color', [colorHex]),
      set_tray_theme: (theme) => callHost('set_tray_theme', [theme]),
      set_smart_shortcuts: (enabled) => callHost('set_smart_shortcuts', [enabled]),
      get_smart_shortcuts: () => callHost('get_smart_shortcuts', []),
      get_running_apps: () => callHost('get_running_apps', []),
      set_blocklist: (enable, apps) => callHost('set_blocklist', [enable, apps]),
      get_blocklist: () => callHost('get_blocklist', []),
      set_double_copy_override: (enabled) => callHost('set_double_copy_override', [enabled]),
      get_double_copy_override: () => callHost('get_double_copy_override', []),

      browse_application: () => callHost('browse_application', []),
       get_clip_temp_file: (clipId) => callHost('get_clip_temp_file', [clipId]),
       export_clips: (scope) => callHost('export_clips', [scope]),
       import_into_collection: (collection) => callHost('import_into_collection', [collection]),
        start_file_drag: (clipId, mode) => callHost('start_file_drag', [clipId, mode]),
        set_window_position_mode: (mode) => callHost('set_window_position_mode', [mode]),
       get_window_position_mode: () => callHost('get_window_position_mode', []),
       set_tray_position_mode: (mode) => callHost('set_tray_position_mode', [mode]),
       get_tray_position_mode: () => callHost('get_tray_position_mode', []),
        set_remember_window_size: (remember) => callHost('set_remember_window_size', [remember]),
        get_remember_window_size: () => callHost('get_remember_window_size', []),
       get_usage_stats: () => callHost('get_usage_stats', []),
       get_storage_stats: () => callHost('get_storage_stats', []),
       reset_usage_stats: () => callHost('reset_usage_stats', []),
      set_track_stats: (enabled) => callHost('set_track_stats', [enabled]),
      set_restore_clipboard: (enabled) => callHost('set_restore_clipboard', [enabled]),
      get_restore_clipboard: () => callHost('get_restore_clipboard', []),
      set_prevent_screen_capture: (enabled) => callHost('set_prevent_screen_capture', [enabled]),
      get_prevent_screen_capture: () => callHost('get_prevent_screen_capture', []),
      ui_ready: () => callHost('ui_ready', []),
      get_clip: (id) => callHost('get_clip', [id]),
      get_clip_text: (id) => callHost('get_clip_text', [id]),
      set_auto_expire_days: (days) => callHost('set_auto_expire_days', [days]),
      get_auto_expire_days: () => callHost('get_auto_expire_days', []),
      set_auto_expire_hours: (hours) => callHost('set_auto_expire_hours', [hours]),
      get_auto_expire_hours: () => callHost('get_auto_expire_hours', []),
      // Tagging RPCs
      set_tags_for_clip: (id, tags) => callHost('set_tags_for_clip', [id, tags]),
      get_tags_for_clip: (id) => callHost('get_tags_for_clip', [id]),
      batch_add_tags: (clipIds, tags) => callHost('batch_add_tags', [clipIds, tags]),
      batch_remove_tags: (clipIds, tags) => callHost('batch_remove_tags', [clipIds, tags]),
      get_tag_stats: (tagName) => callHost('get_tag_stats', [tagName]),
      get_all_tags_with_stats: () => callHost('get_tag_stats', []),
      get_suggested_tags: (limit) => callHost('get_suggested_tags', [limit || 10]),
      rename_tag: (oldName, newName) => callHost('rename_tag', [oldName, newName]),
      delete_tag: (tagName) => callHost('delete_tag', [tagName]),
      // Supporter Recognition RPCs
      set_supporter_status: (isSupporter) => callHost('set_supporter_status', [isSupporter]),
      get_supporter_status: () => callHost('get_supporter_status', []),
      // Live Preview RPCs (TASK-002: ViewMode mirror deleted; layout preset lives in localStorage)
      set_live_preview: (enabled) => callHost('set_live_preview', [enabled]),
      get_live_preview: () => callHost('get_live_preview', []),
      
      set_quick_number_paste: (enabled) => callHost('set_quick_number_paste', [!!enabled]),
      get_quick_number_paste: () => callHost('get_quick_number_paste', []),
      set_line_display: (mode) => callHost('set_line_display', [mode]),
      get_line_display: () => callHost('get_line_display', []),
    }
  };


  // Expose bridge helper on window and DC namespace
  window.callHost = callHost;
  window.DC = window.DC || {};
  window.DC.bridge = {
    callHost,
    pendingCalls
  };

  // Trigger ready event
  setTimeout(() => {
    window.dispatchEvent(new Event('pywebviewready'));
  }, 50);

})();
