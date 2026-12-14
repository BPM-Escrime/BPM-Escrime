/**
 * Validation d'un XML de résultats contre le schéma FIE 3.3 (docs/fie/competitionSchema-v20.xsd,
 * docs/adr/0076), pour les tests seulement : xmllint-wasm est une devDependency.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateXML } from 'xmllint-wasm';

const XSD = readFileSync(join(__dirname, '../../../../docs/fie/competitionSchema-v20.xsd'), 'utf8');

/** Erreurs de validation (fichier, ligne, élément en cause) ; liste vide : fichier valide */
export async function fieXsdErrors(xml: string): Promise<string[]> {
  const result = await validateXML({
    xml: [{ fileName: 'resultats.xml', contents: xml }],
    schema: [{ fileName: 'competitionSchema-v20.xsd', contents: XSD }],
  });
  return result.valid ? [] : result.errors.map(e => e.rawMessage);
}
