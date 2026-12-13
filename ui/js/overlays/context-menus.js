// --- DualClip Context Menus & Submenus ---

function openContextMenu(e, idx) {
  e.preventDefault();
  contextTargetIndex = idx;
  const alreadySelected = selectedIndices.has(idx);
  if (!alreadySelected) {
    selectedIndices.clear();
    selectedIndices.add(idx);
    selectedIndex = idx;
    if (typeof lastAnchorIndex !== 'undefined') {
      lastAnchorIndex = idx;
    }
    const allRows = document.querySelectorAll('.clip-row');
    allRows.forEach(row => {
      const rowIdxAttr = row.getAttribute('data-idx') || row.getAttribute('data-index');
      const rowIdx = parseInt(rowIdxAttr, 10);
      if (rowIdx === idx) {
        row.classList.add('selected');
        row.setAttribute('aria-selected', 'true');
      } else {
        row.classList.remove('selected');
        row.setAttribute('aria-selected', 'false');
      }
    });
    if (typeof syncSelectedIds === 'function') syncSelectedIds();
  } else {
    selectedIndex = idx;
    // Preserve lastAnchorIndex for range selections
  }

  const clip = clips[idx];
  const menu = document.getElementById('contextMenu');
  if (!menu) return;

  menu.style.display = 'block';

  const transMenu = document.getElementById('ctxTransformMenu');
  const copyPlain = document.getElementById('ctxCopyPlain');
  const openUrl = document.getElementById('ctxOpenUrl');
  const favoriteLabel = document.getElementById('ctxFavoriteLabel');
  const nickLabel = document.getElementById('ctxNicknameLabel');
  const renameLabel = document.getElementById('ctxRenameLabel');

  const isMulti = selectedIndices.size > 1 && selectedIndices.has(contextTargetIndex);
  const setDisabled = (el, disabled) => {
    if (!el) return;
    el.classList.toggle('disabled', disabled);
    el.style.opacity = disabled ? '0.45' : '';
    el.style.pointerEvents = disabled ? 'none' : '';
    el.setAttribute('aria-disabled', disabled ? 'true' : 'false');
  };
  if (favoriteLabel) {
    if (isMulti) {
      const favCount = Array.from(selectedIndices).filter(i => clips[i] && clips[i].favorite).length;
      const total = selectedIndices.size;
      if (favCount === total) favoriteLabel.innerText = 'Remove from Favorites';
      else if (favCount === 0) favoriteLabel.innerText = 'Add to Favorites';
      else favoriteLabel.innerText = clip.favorite ? 'Remove from Favorites' : 'Add to Favorites';
    } else {
      favoriteLabel.innerText = clip.favorite ? 'Remove from Favorites' : 'Add to Favorites';
    }
  }

  if (renameLabel) {
    renameLabel.innerText = (clip.custom_title && clip.custom_title.trim())
      ? 'Rename Clip…'
      : 'Rename…';
  }

  if (nickLabel) {
    if (isMulti) {
      nickLabel.innerText = 'Add Tags…';
    } else {
      nickLabel.innerText = (clip.nickname && clip.nickname.trim())
        ? `Edit Tags…`
        : 'Add Tags…';
    }
  }
  // Bulk semantics: single-only items disabled when multi is active on member
  const previewItem = menu.querySelector(`[onclick="contextAction('preview')"]`);
  const renameItem = document.getElementById('ctxRenameItem') || menu.querySelector(`[onclick="contextAction('rename')"]`);
  const nicknameItem = menu.querySelector(`[onclick="contextAction('nickname')"]`);
  const pasteItem = menu.querySelector(`[onclick="contextAction('paste')"]`);
  const pasteDelItem = document.getElementById('ctxPasteDelete');
  const openUrlItem = document.getElementById('ctxOpenUrl');
  const cleanUrlItem = document.getElementById('ctxCleanUrl');
  const transItem = document.getElementById('ctxTransformMenu');
  setDisabled(previewItem, isMulti);
  setDisabled(renameItem, isMulti);
  setDisabled(nicknameItem, false);
  setDisabled(pasteItem, isMulti);
  setDisabled(pasteDelItem, isMulti);
  setDisabled(openUrlItem, isMulti || (openUrlItem && openUrlItem.style.display === 'none'));
  setDisabled(cleanUrlItem, isMulti || (cleanUrlItem && cleanUrlItem.style.display === 'none'));
  
  // Delete label with count
  const deleteItem = menu.querySelector(`[onclick="contextAction('delete')"]`);
  if (deleteItem) {
    const delLabel = deleteItem.querySelector('span');
    if (delLabel) delLabel.innerText = isMulti ? 'Delete Clips' : 'Delete Clip';
  }

  if (typeof renderContextCollectionMenu === 'function') {
    renderContextCollectionMenu();
  }

  if (clip.is_image) {
    if (transMenu) transMenu.style.display = 'none';
    if (copyPlain) copyPlain.style.display = 'none';
    if (openUrl) openUrl.style.display = 'none';
    if (cleanUrlItem) cleanUrlItem.style.display = 'none';
    const copyLbl = document.getElementById('ctxCopyLabel');
    if (copyLbl) copyLbl.innerText = 'Copy';
    const pasteLbl = document.getElementById('ctxPasteLabel');
    if (pasteLbl) pasteLbl.innerText = 'Paste Image';
    const prevLbl = document.getElementById('ctxPreviewLabel');
    if (prevLbl) prevLbl.innerText = 'Preview Image';
  } else {
    if (transMenu) transMenu.style.display = 'flex';
    if (copyPlain) copyPlain.style.display = 'flex';
    const isUrl = clip.type_name === 'Web Link' || clip.collection === 'web' || /^https?:\/\//i.test((clip.text_content || '').trim());
    if (openUrl) openUrl.style.display = isUrl ? 'flex' : 'none';
    if (cleanUrlItem) cleanUrlItem.style.display = isUrl ? 'flex' : 'none';
    const copyLbl = document.getElementById('ctxCopyLabel');
    if (copyLbl) copyLbl.innerText = 'Copy';
    const pasteLbl = document.getElementById('ctxPasteLabel');
    if (pasteLbl) pasteLbl.innerText = 'Paste';
    const prevLbl = document.getElementById('ctxPreviewLabel');
    if (prevLbl) prevLbl.innerText = 'Preview and Edit…';
  }
  if (isMulti) {
    const copyLblMulti = document.getElementById('ctxCopyLabel');
    if (copyLblMulti) copyLblMulti.innerText = 'Copy Clips';
  }

  const mergeItem = document.getElementById('ctxMergeClips');
  if (mergeItem) {
    const multiCount = selectedIndices && selectedIndices.size ? selectedIndices.size : 0;
    mergeItem.style.display = (multiCount >= 2 && selectedIndices.has(contextTargetIndex)) ? 'flex' : 'none';
    const mergeLbl = mergeItem.querySelector('span');
    if (mergeLbl) mergeLbl.innerText = 'Merge Clips';
  }

  const menuWidth = menu.offsetWidth || 220;
  const menuHeight = menu.offsetHeight || 340;
  const targetX = Math.max(10, Math.min(e.clientX, window.innerWidth - menuWidth - 10));
  const targetY = Math.max(10, Math.min(e.clientY, window.innerHeight - menuHeight - 10));
  menu.style.left = `${targetX}px`;
  menu.style.top = `${targetY}px`;

  initSubmenuListeners();
  menu.querySelectorAll('.has-submenu').forEach(el => positionSubmenu(el));
}

function positionSubmenu(itemEl) {
  if (!itemEl) return;
  const sub = itemEl.querySelector(':scope > .submenu');
  if (!sub) return;

  const isHidden = getComputedStyle(sub).display === 'none';
  if (isHidden) {
    sub.style.display = 'block';
    sub.style.visibility = 'hidden';
  }

  const subW = sub.offsetWidth || 190;
  const subH = sub.offsetHeight || 250;
  const parentRect = itemEl.getBoundingClientRect();
  const margin = 8;

  const spaceRight = window.innerWidth - parentRect.right - margin;
  const spaceLeft = parentRect.left - margin;

  if (spaceRight >= subW) {
    itemEl.classList.remove('open-left');
    sub.style.left = '';
    sub.style.right = '';
  } else if (spaceLeft >= subW) {
    itemEl.classList.add('open-left');
    sub.style.left = '';
    sub.style.right = '';
  } else {
    if (spaceRight >= spaceLeft) {
      itemEl.classList.remove('open-left');
      const overflowX = (parentRect.right + subW) - (window.innerWidth - margin);
      sub.style.left = `calc(100% - ${Math.max(0, overflowX)}px)`;
      sub.style.right = 'auto';
    } else {
      itemEl.classList.add('open-left');
      const overflowX = margin - (parentRect.left - subW);
      sub.style.right = `calc(100% - ${Math.max(0, overflowX)}px)`;
      sub.style.left = 'auto';
    }
  }

  const idealTopInWindow = parentRect.top - 4;
  const bottomInWindow = idealTopInWindow + subH;

  if (bottomInWindow > window.innerHeight - margin) {
    const overflowY = bottomInWindow - (window.innerHeight - margin);
    let newTop = -4 - overflowY;
    if (parentRect.top + newTop < margin) {
      newTop = margin - parentRect.top;
    }
    sub.style.top = `${Math.round(newTop)}px`;
    sub.style.bottom = 'auto';
  } else if (idealTopInWindow < margin) {
    sub.style.top = `${Math.round(margin - parentRect.top)}px`;
    sub.style.bottom = 'auto';
  } else {
    sub.style.top = '';
    sub.style.bottom = '';
  }

  if (isHidden) {
    sub.style.display = '';
    sub.style.visibility = '';
  }
}

function initSubmenuListeners() {
  document.querySelectorAll('.has-submenu').forEach(el => {
    if (el._submenuBound) return;
    el._submenuBound = true;
    el.addEventListener('mouseenter', () => {
      if (el._hideT) { clearTimeout(el._hideT); el._hideT = null; }
      el.classList.add('submenu-open');
      positionSubmenu(el);
    });
    el.addEventListener('mouseleave', () => {
      if (el._hideT) clearTimeout(el._hideT);
      el._hideT = setTimeout(() => el.classList.remove('submenu-open'), 300);
    });
  });
}
document.addEventListener('DOMContentLoaded', initSubmenuListeners);

function closeContextMenu() {
  const menu = document.getElementById('contextMenu');
  if (menu) menu.style.display = 'none';
}

window.openContextMenu = openContextMenu;
window.positionSubmenu = positionSubmenu;
window.initSubmenuListeners = initSubmenuListeners;
window.closeContextMenu = closeContextMenu;

// Header burger menu: the window actions that used to be titlebar icons.
(function initHeaderMenu() {
  const btn = document.getElementById('btnHeaderMenu');
  const menu = document.getElementById('headerMenuDropdown');
  if (!btn || !menu || btn.__dcHeaderMenuBound) return;
  btn.__dcHeaderMenuBound = true;

  const isOpen = () => menu.classList.contains('open');

  const esc = (v) => (typeof escapeHtml === 'function' ? escapeHtml(String(v)) : String(v));

  function sidebarOn() {
    try {
      return (typeof getSidebarLayoutSetting === 'function')
        ? getSidebarLayoutSetting() === 'sidebar'
        : localStorage.getItem('dualclip_view_layout') === 'sidebar';
    } catch (e) { return false; }
  }

  function previewOn() {
    try {
      if (typeof isLivePreviewEnabled !== 'undefined') return !!isLivePreviewEnabled;
      return localStorage.getItem('dualclip_live_preview_enabled') === '1';
    } catch (e) { return false; }
  }

  function pinnedOn() {
    try { return !!window.isWindowPinned; } catch (e) { return false; }
  }

  function toggleRow(attr, label, on, action) {
    return `<button type="button" class="compact-menu-item${on ? ' active' : ''}" role="menuitemcheckbox" aria-checked="${on}" ${attr}>
      <span class="compact-menu-label">${esc(label)}</span>
      <span class="compact-menu-count">${on ? 'On' : 'Off'}</span>
    </button>`;
  }

  function isCompactMode() {
    try {
      if (typeof getEffectiveViewMode === 'function') return getEffectiveViewMode() === 'compact';
      return document.documentElement.getAttribute('data-layout-preset') === 'compact';
    } catch (e) { return false; }
  }

  function renderMenu() {
    // The switch row always offers the other mode, so the burger stays useful in both.
    const toCompact = !isCompactMode();
    // Order: mode switch first, window pin second, view toggles last.
    menu.innerHTML =
      `<button type="button" class="compact-menu-item" role="menuitem" data-switch="${toCompact ? 'compact' : 'standard'}">`
      + `<span class="compact-menu-label">Switch to ${toCompact ? 'Compact' : 'Standard'}</span>`
      + '<svg class="compact-menu-go" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 6 15 12 9 18"></polyline></svg>'
      + '</button>'
      + '<div class="compact-menu-sep"></div>'
      + toggleRow('data-toggle="pinned"', 'Always on Top', pinnedOn())
      + '<div class="compact-menu-sep"></div>'
      + toggleRow('data-toggle="sidebar"', 'Sidebar View', sidebarOn())
      + toggleRow('data-toggle="preview"', 'Preview Sidebar', previewOn())
      + '<div class="compact-menu-sep"></div>'
      + '<button type="button" class="compact-menu-item" role="menuitem" data-action="refresh">'
      + '<span class="compact-menu-label">Refresh</span>'
      + '</button>';
  }

  function closeMenu() {
    menu.classList.remove('open');
    btn.classList.remove('active');
    btn.setAttribute('aria-expanded', 'false');
  }

  function openNativeMenu() {
    const toCompact = !isCompactMode();
    const items = [
      { id: 'switch:' + (toCompact ? 'compact' : 'standard'), label: 'Switch to ' + (toCompact ? 'Compact' : 'Standard') },
      { separator: true },
      { id: 'toggle:pinned', label: 'Always on Top', badge: pinnedOn() ? 'On' : 'Off', active: pinnedOn() },
      { separator: true },
      { id: 'toggle:sidebar', label: 'Sidebar View', badge: sidebarOn() ? 'On' : 'Off', active: sidebarOn() },
      { id: 'toggle:preview', label: 'Preview Sidebar', badge: previewOn() ? 'On' : 'Off', active: previewOn() },
      { separator: true },
      { id: 'action:refresh', label: 'Refresh' }
    ];
    const rect = btn.getBoundingClientRect();
    btn.classList.add('active');
    btn.setAttribute('aria-expanded', 'true');
    callHost('show_native_menu', [rect.left, rect.bottom + 4, items]).then((res) => {
      btn.classList.remove('active');
      btn.setAttribute('aria-expanded', 'false');
      const id = res && res.id;
      if (!id) return;
      if (id.startsWith('switch:')) {
        if (typeof applyViewMode === 'function') applyViewMode(id.slice(7));
      } else if (id === 'toggle:pinned') {
        if (typeof toggleWindowPin === 'function') toggleWindowPin();
      } else if (id === 'toggle:sidebar') {
        if (typeof toggleSidebarLayout === 'function') toggleSidebarLayout();
      } else if (id === 'toggle:preview') {
        if (typeof toggleLivePreview === 'function') toggleLivePreview();
      } else if (id === 'action:refresh') {
        window.location.reload();
      }
    }).catch(() => {
      btn.classList.remove('active');
      btn.setAttribute('aria-expanded', 'false');
    });
  }

  function openMenu() {
    if (window.chrome && window.chrome.webview && typeof callHost === 'function') {
      openNativeMenu();
      return;
    }
    renderMenu();
    menu.classList.add('open');
    btn.classList.add('active');
    btn.setAttribute('aria-expanded', 'true');
  }

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isOpen()) closeMenu(); else openMenu();
  });

  menu.addEventListener('click', (e) => {
    const row = e.target.closest('.compact-menu-item');
    if (!row) return;
    e.preventDefault();
    e.stopPropagation();

    const sw = row.getAttribute('data-switch');
    if (sw) {
      closeMenu();
      if (typeof applyViewMode === 'function') applyViewMode(sw);
      return;
    }

    if (row.getAttribute('data-action') === 'refresh') {
      closeMenu();
      window.location.reload();
      return;
    }

    const toggle = row.getAttribute('data-toggle');
    if (toggle === 'sidebar') {
      if (typeof toggleSidebarLayout === 'function') toggleSidebarLayout();
    } else if (toggle === 'preview') {
      if (typeof toggleLivePreview === 'function') toggleLivePreview();
    } else if (toggle === 'pinned') {
      if (typeof toggleWindowPin === 'function') toggleWindowPin();
    } else {
      return;
    }
    // Toggles are settings, not navigation: repaint and stay open.
    renderMenu();
    const again = menu.querySelector('[data-toggle="' + toggle + '"]');
    if (again) again.focus();
  });

  document.addEventListener('click', (e) => {
    if (!isOpen()) return;
    if (e.target.closest('#btnHeaderMenu, #headerMenuDropdown')) return;
    closeMenu();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen()) return;
    closeMenu();
    try { btn.focus(); } catch (_) {}
  });

  window.closeHeaderMenu = closeMenu;
})();
