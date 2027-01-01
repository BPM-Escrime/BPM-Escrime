/** Teinte de la pastille d'état d'une prestation (présentation seule). */
export const statusBadge = (status: string): string =>
  status === 'running'
    ? 'badge-info'
    : ['called', 'ready', 'interrupted', 'deliberating'].includes(status)
      ? 'badge-warning'
      : ['finished', 'validated', 'published'].includes(status)
        ? 'badge-success'
        : ['withdrawn', 'excluded', 'cancelled'].includes(status)
          ? 'badge-danger'
          : 'artistic-badge-neutral';
