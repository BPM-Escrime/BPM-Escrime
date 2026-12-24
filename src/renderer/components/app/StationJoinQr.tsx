/**
 * BPM - Escrime - QR « Rejoindre la salle » du poste serveur (#2460, docs/adr/0029) : à
 * l'écran et en version imprimable. Adresse et empreinte seulement.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useState } from 'react';
import { buildJoinCode } from '../../../shared/domain/stations/joinCode';
import { escapeHtml } from '../../../shared/utils/escapeHtml';
import { usePlatform } from '../../platform/PlatformContext';
import { useTranslation } from '../../hooks/useTranslation';
import { useToast } from '../Toast';
import { Button } from '../common/Button';

export const StationJoinQr: React.FC<{ url: string; fingerprint: string }> = ({
  url,
  fingerprint,
}) => {
  const { t } = useTranslation();
  const platform = usePlatform();
  const { showToast } = useToast();
  const [shown, setShown] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const code = buildJoinCode(url, fingerprint);

  useEffect(() => {
    let cancelled = false;
    setImage(null);
    if (!shown || !code) return;
    void import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(code, { width: 600, margin: 2 }))
      .then(data => {
        if (!cancelled) setImage(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [shown, code]);

  if (!code) return null;

  const print = async () => {
    if (!image) return;
    const title = escapeHtml(t('clientServer.join_title'));
    try {
      await platform.print(
        `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head>` +
          `<body style="font-family:sans-serif;text-align:center"><h1>${title}</h1>` +
          `<img src="${image}" alt="${title}" width="420" height="420">` +
          `<p>${escapeHtml(url)}</p>` +
          `<p style="font-size:12px;word-break:break-all">${escapeHtml(fingerprint)}</p></body></html>`
      );
    } catch {
      showToast(t('clientServer.join_print_failed'), 'error');
    }
  };

  return (
    <div className="station-join">
      <Button variant="secondary" aria-expanded={shown} onClick={() => setShown(v => !v)}>
        {t('clientServer.join_title')}
      </Button>
      {shown && image && (
        <>
          <img src={image} alt={t('clientServer.join_title')} width={220} height={220} />
          <Button variant="secondary" onClick={() => void print()}>
            {t('clientServer.join_print')}
          </Button>
        </>
      )}
    </div>
  );
};
