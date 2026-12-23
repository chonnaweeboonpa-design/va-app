// Pure rule for syncing without a tap: always when the connection returns, and when the app comes
// back to the foreground if the last sync started at least `minGapMs` ago.
export function shouldAutoSync(reason, now, lastAt, minGapMs = 60000) {
  if (reason === 'online') return true;
  if (reason !== 'visible') return false;
  if (lastAt === null) return true;
  const gap = now - lastAt;
  return gap < 0 || gap >= minGapMs; // negative: the device clock was moved back
}
