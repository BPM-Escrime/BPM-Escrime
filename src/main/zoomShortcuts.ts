/**
 * BPM - Escrime - Raccourcis de zoom indépendants de la disposition du clavier
 * Les rôles zoomIn / zoomOut du menu natif attendent Ctrl+Maj+= et la touche « - » d'un
 * clavier QWERTY : en AZERTY, « - » est sur la touche 6 (Ctrl+6 pour Chromium) et le pavé
 * numérique n'est jamais reconnu. Le caractère produit (input.key) et la touche du pavé
 * (input.code) décident ici. Licensed under GPL-3.0
 */

export type ZoomAction = 'in' | 'out' | 'reset';

type KeyInput = Pick<Electron.Input, 'type' | 'key' | 'code' | 'control' | 'meta' | 'alt'>;

/** Pas d'un cran, comme les rôles zoomIn / zoomOut d'Electron */
export const ZOOM_STEP = 0.5;

/** Action de zoom d'une touche, ou null si la touche n'en est pas une */
export function zoomShortcut(input: KeyInput, isMac: boolean): ZoomAction | null {
  if (input.type !== 'keyDown') return null;
  // Alt exclu : AltGr vaut Ctrl+Alt sous Windows
  if (!(isMac ? input.meta : input.control) || input.alt) return null;
  if (input.key === '+' || input.key === '=' || input.code === 'NumpadAdd') return 'in';
  if (input.key === '-' || input.code === 'NumpadSubtract') return 'out';
  // Ctrl+0 : touche « à » en AZERTY (code Digit0) ou pavé numérique
  if (input.key === '0' || input.code === 'Digit0' || input.code === 'Numpad0') return 'reset';
  return null;
}

/** Niveau de zoom après l'action */
export function nextZoomLevel(level: number, action: ZoomAction): number {
  if (action === 'reset') return 0;
  return level + (action === 'in' ? ZOOM_STEP : -ZOOM_STEP);
}

/** Branche le zoom au clavier sur une page : la touche ne va ni à la page ni au menu */
export function attachZoomShortcuts(
  contents: Pick<Electron.WebContents, 'on' | 'getZoomLevel' | 'setZoomLevel'>,
  isMac = process.platform === 'darwin'
): void {
  contents.on('before-input-event', (event, input) => {
    const action = zoomShortcut(input, isMac);
    if (!action) return;
    event.preventDefault();
    contents.setZoomLevel(nextZoomLevel(contents.getZoomLevel(), action));
  });
}
