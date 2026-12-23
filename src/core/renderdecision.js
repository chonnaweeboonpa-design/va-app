// Pure decision for what to do when synced events from another device arrive.
//   dirty: the user typed into / changed a field since the last render (real input events only)
//   focusInside: a field inside the screen has focus
//   hasNewEvents: the merged list holds events the store lacked
//   screen: 'setup' when the first-run setup form is showing, otherwise the screen id
//   settingsExistNow: the merged events already contain settings
// Returns 'none' | 'render' (re-render now, nothing to lose) | 'banner' (keep the screen, show a tap-to-refresh banner).
export function decideRender({ dirty, focusInside, hasNewEvents, screen, settingsExistNow }) {
  if (!hasNewEvents) return 'none';
  // The setup form is obsolete once settings exist: only typed text keeps it on screen.
  const editing = screen === 'setup' && settingsExistNow ? !!dirty : !!(dirty || focusInside);
  return editing ? 'banner' : 'render';
}
