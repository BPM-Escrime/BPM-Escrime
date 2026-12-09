/**
 * BPM - Escrime - Recherche d'un match du tableau par son code court (#2476)
 * Validation par Entrée ou la loupe ; `onSearch` rend un message (code inconnu, match en attente)
 * ou null quand la saisie du score s'ouvre. `resetToken` qui change : champ vidé et focus rendu
 * (fermeture de la saisie). Raccourcis : Ctrl+F (Cmd+F), même depuis un autre champ, et « / »
 * hors d'un champ de saisie ; aucun quand une boîte de dialogue est ouverte.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { Icon } from '../common/Icon';
import { useTranslation } from '../../hooks/useTranslation';

interface MatchCodeSearchProps {
  onSearch: (input: string) => string | null;
  resetToken?: number;
  /** Libellés du champ : par défaut ceux du tableau (code de match) */
  placeholder?: string;
  label?: string;
  /** Classe ajoutée au formulaire (largeur propre à l'écran) */
  className?: string;
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

const MatchCodeSearch: React.FC<MatchCodeSearchProps> = ({
  onSearch,
  resetToken,
  placeholder,
  label,
  className,
}) => {
  const { t } = useTranslation();
  const fieldLabel = label ?? t('tableauToolbar.code_search_label');
  const [value, setValue] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const msgId = useId();

  useEffect(() => {
    if (resetToken === undefined || resetToken === 0) return;
    setValue('');
    setMessage(null);
    inputRef.current?.focus();
  }, [resetToken]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const find =
        (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f';
      const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target);
      if (!find && !slash) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const submit = () => {
    if (!value.trim()) return;
    setMessage(onSearch(value));
  };

  return (
    <form
      className={className ? `tt-code-search ${className}` : 'tt-code-search'}
      role="search"
      onSubmit={e => {
        e.preventDefault();
        submit();
      }}
    >
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={e => {
          setValue(e.target.value);
          if (message) setMessage(null);
        }}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            setValue('');
            setMessage(null);
          }
        }}
        placeholder={placeholder ?? t('tableauToolbar.code_search_placeholder')}
        aria-label={fieldLabel}
        aria-keyshortcuts="Control+F Meta+F /"
        title={`${fieldLabel} (Ctrl+F)`}
        aria-describedby={message ? msgId : undefined}
        aria-invalid={message ? true : undefined}
        autoComplete="off"
        spellCheck={false}
        maxLength={10}
      />
      <button type="submit" title={t('tableauToolbar.code_search_go')}>
        <Icon icon={Search} />
        <span className="sr-only">{t('tableauToolbar.code_search_go')}</span>
      </button>
      {message && (
        <div id={msgId} className="tt-code-search-msg" role="status">
          {message}
        </div>
      )}
    </form>
  );
};

export default MatchCodeSearch;
