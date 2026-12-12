import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import type { PdfDocType, PdfTemplate } from '../../../shared/types/pdfTemplate.types';
import {
  buildDefaultTemplate,
  PDF_DOC_TYPES,
  PDF_ELEMENT_IDS,
} from '../../../shared/types/pdfTemplate.types';

interface PdfTemplateState {
  templates: Record<PdfDocType, PdfTemplate>;
}

interface PdfTemplateActions {
  setTemplate: (docType: PdfDocType, template: PdfTemplate) => void;
  resetTemplate: (docType: PdfDocType) => void;
  importTemplate: (template: PdfTemplate) => void;
}

function migrateTemplate(template: PdfTemplate | undefined, docType: PdfDocType): PdfTemplate {
  // Type de document ajouté depuis l'enregistrement (« Appel », #2718) : modèle par défaut
  if (!template) return buildDefaultTemplate(docType);
  const expected = PDF_ELEMENT_IDS[template.docType];
  const existing = new Set(template.elements.map(e => e.id));
  const missing = expected.filter(id => !existing.has(id));
  if (missing.length === 0) return template;
  const maxOrder = Math.max(...template.elements.map(e => e.order), 0);
  return {
    ...template,
    elements: [
      ...template.elements,
      ...missing.map((id, i) => ({ id, visible: true, order: maxOrder + (i + 1) * 10 })),
    ],
  };
}

export const usePdfTemplateStore = create<PdfTemplateState & PdfTemplateActions>()(
  devtools(
    immer(
      persist(
        set => ({
          templates: {
            pool: buildDefaultTemplate('pool'),
            tableau: buildDefaultTemplate('tableau'),
            ranking: buildDefaultTemplate('ranking'),
            appel: buildDefaultTemplate('appel'),
          },

          setTemplate: (docType, template) =>
            set(s => {
              s.templates[docType] = template;
            }),

          resetTemplate: docType =>
            set(s => {
              s.templates[docType] = buildDefaultTemplate(docType);
            }),

          importTemplate: template =>
            set(s => {
              s.templates[template.docType] = template;
            }),
        }),
        {
          name: 'bellepoule-pdf-templates',
          // Fusion par type de document : un enregistrement antérieur à « Appel » (#2718)
          // remplaçait tout l'objet `templates` et laissait ce type sans modèle
          merge: (persisted, current) => {
            const saved = (persisted as Partial<PdfTemplateState> | undefined)?.templates;
            const templates = { ...current.templates };
            PDF_DOC_TYPES.forEach(docType => {
              templates[docType] = migrateTemplate(saved?.[docType], docType);
            });
            return { ...current, templates };
          },
        }
      )
    ),
    { name: 'PdfTemplateStore' }
  )
);
