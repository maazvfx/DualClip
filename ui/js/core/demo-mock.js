// --- Browser-only Demo Mock (loaded lazily outside WebView2) ---
(function() {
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
      auto_expire_days: 7,
      auto_expire_hours: 168,
      supporter_status: false,
      hotkey: { win: false, ctrl: true, alt: true, shift: false, vk: 86 },
      blocklist: { enabled: false, apps: [], sites: [] },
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

  window.__dcHandleBrowserDemoRpc = function(method, args) {
    const s = demoState;
    const findClip = (id) => s.clips.find(c => String(c.id) === String(id));
    switch (method) {
      case 'get_clips': {
        const [col = 'all', fType = 'all', fApp = 'all', _fTime = 'any', query = '', sort = 'recent', limit = 100, offset = 0] = args;
        let list = s.clips.slice();
        if (col === 'favorites') list = list.filter(c => c.favorite);
        else if (col === 'pins') list = list.filter(c => c.pinned);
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
        else list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.sort_rank || 0) - (a.sort_rank || 0));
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
        const now = Date.now();
        const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
        const allTimeCopies = s.clips.length;
        const weeklyCopies = s.clips.filter(c => {
          const t = c.created_at ? new Date(c.created_at).getTime() : now;
          return t >= weekAgo;
        }).length;
        const totalPastes = s.clips.reduce((acc, c) => acc + (c.use_count || 0), 0);
        // Approximate weekly pastes from use_count (demo has no paste_events table)
        const weeklyPastes = Math.max(0, Math.round(totalPastes * 0.35));
        const timeSavedMinutes = Math.round((totalPastes * 3.2) / 60 * 10) / 10;

        const appCounts = {};
        s.clips.forEach(c => {
          const p = (c.src_process || '').trim();
          if (p) appCounts[p] = (appCounts[p] || 0) + 1;
        });
        const topApps = Object.keys(appCounts)
          .map(proc => ({
            process: proc,
            name: proc,
            count: appCounts[proc],
            percent: allTimeCopies > 0 ? Math.round((appCounts[proc] / allTimeCopies) * 1000) / 10 : 0
          }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5);

        const topReused = s.clips
          .filter(c => (c.use_count || 0) > 0)
          .sort((a, b) => (b.use_count || 0) - (a.use_count || 0) || (b.last_used_at || '').localeCompare(a.last_used_at || ''))
          .slice(0, 3)
          .map(c => ({
            id: c.id,
            text: c.custom_title || c.title || (c.text_content || '').slice(0, 60),
            useCount: c.use_count || 0
          }));

        return {
          ok: true,
          weeklyCopies,
          allTimeCopies,
          timeSavedMinutes,
          weeklyPastes,
          totalPastes,
          topApps,
          topReused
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
      case 'set_blocklist': s.settings.blocklist = { enabled: !!args[0], apps: args[1] || [], sites: Array.isArray(args[2]) ? args[2] : s.settings.blocklist.sites }; return { ok: true };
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
  };
})();
