/** What the player home shows for "add the app": the full card, a small link to bring it back, or nothing. */
export function installCoachMode(dismissed: boolean, installed: boolean, platform: string): 'card' | 'link' | 'none' {
  if (installed || platform === 'desktop') return 'none';
  return dismissed ? 'link' : 'card';
}
