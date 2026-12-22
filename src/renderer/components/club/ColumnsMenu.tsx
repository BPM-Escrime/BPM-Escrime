/**
 * BPM - Escrime - Mode Club : bouton « Colonnes » d'un tableau (choix des colonnes affichées).
 * Licensed under GPL-3.0
 */
import React, { useEffect, useRef, useState } from 'react';
import { Columns3 } from 'lucide-react';
import { Button } from '../common/Button';
import { ToggleChip } from '../common/ToggleChip';

interface ColumnsMenuProps<C extends string> {
  label: string;
  title: string;
  columns: readonly C[];
  visible: ReadonlySet<C>;
  labelOf: (c: C) => string;
  onToggle: (c: C) => void;
}

export function ColumnsMenu<C extends string>({
  label,
  title,
  columns,
  visible,
  labelOf,
  onToggle,
}: ColumnsMenuProps<C>) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // Fermeture au clic hors du menu ou à Échap
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="club-columns" ref={ref}>
      <Button
        title={title}
        aria-expanded={open}
        icon={<Columns3 size={14} aria-hidden="true" />}
        onClick={() => setOpen(o => !o)}
      >
        {label}
      </Button>
      {open && (
        <div className="club-columns-menu" role="group" aria-label={title}>
          {columns.map(c => (
            <ToggleChip key={c} pressed={visible.has(c)} onToggle={() => onToggle(c)}>
              {labelOf(c)}
            </ToggleChip>
          ))}
        </div>
      )}
    </div>
  );
}
