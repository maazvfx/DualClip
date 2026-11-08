// --- Window move guard ---
// Dragging the title bar starts a native window-move loop (start_drag). WebView2 keeps
// dispatching pointer events to the page while that loop runs, so if the cursor slips
// a few pixels below the title bar it lands on the first clip row and that row starts
// its own drag/selection instead of the window continuing to move.
//
// While a move is armed, clip rows are inert (see body.window-moving in layout-chrome.css),
// so a slip can never hand the gesture to a clip. The host clears the guard when the move
// loop exits (onWindowMoveEnded); mouseup/blur cover the cases where it cannot.
(function initWindowMoveGuard() {
  let armed = false;
  let safetyTimer = 0;

  function arm() {
    if (armed) return;
    armed = true;
    document.body.classList.add('window-moving');
    // Safety net only: the host normally disarms the moment the move loop returns.
    clearTimeout(safetyTimer);
    safetyTimer = setTimeout(disarm, 30000);
  }

  function disarm() {
    if (!armed) return;
    armed = false;
    document.body.classList.remove('window-moving');
    clearTimeout(safetyTimer);
    safetyTimer = 0;
  }

  window.__dcArmWindowMove = arm;
  window.__dcDisarmWindowMove = disarm;
  window.__dcIsWindowMoving = function () { return armed; };

  window.addEventListener('mouseup', disarm, true);
  window.addEventListener('pointerup', disarm, true);
  window.addEventListener('pointercancel', disarm, true);
  window.addEventListener('blur', disarm, true);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) disarm();
  });
})();
