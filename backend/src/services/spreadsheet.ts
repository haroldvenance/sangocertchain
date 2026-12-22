/**
 * Gabarit Excel (.xlsx) d'import en masse : génération, lecture sécurisée, rapport.
 *
 * Le fichier est généré PAR ORGANISME (liste déroulante de ses types de certificat) et reste réutilisable à l'infini.
 * La lecture ne fait JAMAIS confiance au fichier : zip inspecté avant décompression (anti zip-bomb, macros refusées),
 * formules jamais évaluées (refusées), dates normalisées en AAAA-MM-JJ, aucune valeur exécutée.
 */
import ExcelJS from 'exceljs';
import { AppError } from '../errors.js';
import { config } from '../config.js';

export const IMPORT_SHEET = 'Import';
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const EXAMPLE_PREFIX = /^exemple/i; // la ligne d'exemple porte « EXEMPLE… » dans « Référence interne » : ignorée à l'import

export type ColKind = 'required' | 'recommended' | 'optional';
export interface ImportColumn { key: string; label: string; kind: ColKind; width: number; type: 'text' | 'date' | 'list'; birth?: boolean; note: string; aliases?: string[] }

/** Ordre = ordre des colonnes du gabarit. `key` = nom technique (identique à l'import CSV). */
export const IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'certificate_type_code', label: 'Type de certificat', kind: 'required', width: 30, type: 'list', note: 'Choisissez dans la liste déroulante.', aliases: ['type', 'certificate type'] },
  { key: 'first_name', label: 'Prénom', kind: 'required', width: 18, type: 'text', note: 'Prénom(s) de la personne.', aliases: ['prenoms', 'prenom(s)'] },
  { key: 'last_name', label: 'Nom', kind: 'required', width: 20, type: 'text', note: 'Nom de famille.' },
  { key: 'birth_date', label: 'Date de naissance', kind: 'required', width: 19, type: 'date', birth: true, note: 'OBLIGATOIRE — jj/mm/aaaa. Elle identifie la personne de façon unique sur toute la plateforme (une personne = une seule fiche).', aliases: ['naissance', 'date naissance'] },
  { key: 'email', label: 'E-mail', kind: 'recommended', width: 28, type: 'text', note: 'Recommandé : permet d’inviter la personne à son espace personnel.', aliases: ['email', 'courriel', 'mail'] },
  { key: 'phone', label: 'Téléphone', kind: 'recommended', width: 20, type: 'text', note: 'Format international conseillé : +237 6 00 00 00 00', aliases: ['telephone', 'tel', 'phone'] },
  { key: 'title', label: 'Intitulé du certificat', kind: 'required', width: 34, type: 'text', note: 'Ex. : Formation Excel avancé (3 caractères minimum).', aliases: ['intitule', 'titre'] },
  { key: 'issue_date', label: 'Date d’émission', kind: 'required', width: 17, type: 'date', note: 'jj/mm/aaaa', aliases: ['date emission', 'emission'] },
  { key: 'start_date', label: 'Date de début', kind: 'optional', width: 16, type: 'date', note: 'jj/mm/aaaa (facultatif).', aliases: ['debut', 'date debut'] },
  { key: 'end_date', label: 'Date de fin', kind: 'optional', width: 16, type: 'date', note: 'jj/mm/aaaa — pas avant la date de début.', aliases: ['fin', 'date fin'] },
  { key: 'grade_or_mention', label: 'Mention', kind: 'optional', width: 16, type: 'text', note: 'Ex. : Bien, Très bien (facultatif).', aliases: ['mention', 'grade'] },
  { key: 'description', label: 'Description', kind: 'optional', width: 36, type: 'text', note: 'Texte libre (facultatif).' },
  { key: 'signatory_name', label: 'Signataire', kind: 'required', width: 24, type: 'text', note: 'Nom de la personne qui signe.', aliases: ['signataire'] },
  { key: 'signatory_title', label: 'Fonction du signataire', kind: 'required', width: 24, type: 'text', note: 'Ex. : Directeur.', aliases: ['fonction', 'fonction signataire'] },
  { key: 'external_reference', label: 'Référence interne', kind: 'optional', width: 20, type: 'text', note: 'Votre propre référence (facultatif).', aliases: ['reference', 'reference interne'] },
];
const TYPE_COLUMNS: Record<string, ImportColumn[]> = {
  STAGE_ACAD: [
    { key: 'academic_institution', label: 'Établissement scolaire', kind: 'optional', width: 28, type: 'text', note: 'Établissement où le stage a été effectué.' },
    { key: 'academic_major', label: 'Filière / Mention', kind: 'optional', width: 24, type: 'text', note: 'Filière ou mention académique.' },
  ],
  STAGE_PRO: [
    { key: 'domain', label: 'Domaine', kind: 'optional', width: 24, type: 'text', note: 'Domaine professionnel du stage.' },
    { key: 'missions', label: 'Missions', kind: 'optional', width: 40, type: 'text', note: 'Missions réalisées pendant le stage.' },
  ],
  FORMATION: [
    { key: 'duration', label: 'Durée', kind: 'optional', width: 18, type: 'text', note: 'Durée de la formation.' },
    { key: 'level', label: 'Niveau', kind: 'optional', width: 18, type: 'text', note: 'Niveau de la formation.' },
    { key: 'skills', label: 'Compétences', kind: 'optional', width: 40, type: 'text', note: 'Compétences acquises.' },
  ],
};
export const IMPORT_TYPE_CODES = Object.keys(TYPE_COLUMNS);
const columnsFor = (typeCode?: string) => typeCode && TYPE_COLUMNS[typeCode]
  ? [...IMPORT_COLUMNS.filter((c) => c.key !== 'certificate_type_code'), ...TYPE_COLUMNS[typeCode]]
  : IMPORT_COLUMNS;
const DATE_KEYS = new Set(IMPORT_COLUMNS.filter((c) => c.type === 'date').map((c) => c.key));
const KIND_COLOR: Record<ColKind, { head: string; tint: string }> = {
  required: { head: 'FF6D28D9', tint: 'FFF5F0FF' },
  recommended: { head: 'FF2563EB', tint: 'FFEFF6FF' },
  optional: { head: 'FF64748B', tint: 'FFF8FAFC' },
};
const MAX_DATA_ROWS = config.limits.csvMaxRows;

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[*’'`´._\-\s]+/g, ' ').trim();
const HEADER_MAP: Map<string, string> = (() => {
  const m = new Map<string, string>();
  for (const c of [...IMPORT_COLUMNS, ...Object.values(TYPE_COLUMNS).flat()]) for (const k of [c.label, c.key, ...(c.aliases ?? [])]) m.set(fold(k), c.key);
  return m;
})();
const labelOf = (key: string) => IMPORT_COLUMNS.find((c) => c.key === key)!;

// ------------------------------------------------------------------------------------------ garde-fous du zip
/** Inspecte le zip SANS le décompresser : taille décompressée, nombre d'entrées, macros / objets externes. */
export function inspectZip(b: Buffer): void {
  const bad = (m: string) => new AppError(400, 'XLSX_UNSAFE', m);
  if (b.length < 22) throw new AppError(400, 'XLSX_INVALID_FORMAT', 'Fichier Excel illisible.');
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (b.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new AppError(400, 'XLSX_INVALID_FORMAT', 'Fichier Excel illisible (archive corrompue).');
  const n = b.readUInt16LE(eocd + 10); let p = b.readUInt32LE(eocd + 16);
  if (n > 300) throw bad('Fichier Excel refusé : trop d’éléments internes.');
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) throw new AppError(400, 'XLSX_INVALID_FORMAT', 'Fichier Excel illisible (archive corrompue).');
    const comp = b.readUInt32LE(p + 20), size = b.readUInt32LE(p + 24), nl = b.readUInt16LE(p + 28), el = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32);
    const name = b.subarray(p + 46, p + 46 + nl).toString('utf8');
    if (/vbaProject|\.bin$|externalLinks|embeddings|activeX|\.exe$/i.test(name)) throw bad('Fichier refusé : il contient des macros ou des objets externes. Utilisez le gabarit tel que téléchargé.');
    if (size > 25 * 1024 * 1024 || (comp > 0 && size / comp > 200 && size > 1024 * 1024)) throw bad('Fichier Excel refusé (taille décompressée anormale).');
    total += size;
    p += 46 + nl + el + cl;
  }
  if (total > 60 * 1024 * 1024) throw bad('Fichier Excel refusé (taille décompressée anormale).');
}

// ------------------------------------------------------------------------------------------ lecture
const serialToIso = (n: number) => new Date(Math.round((n - 25569) * 86400000)).toISOString().slice(0, 10);

function cellText(v: ExcelJS.CellValue, key: string): string {
  const isDate = DATE_KEYS.has(key);
  let s: string;
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  if (typeof v === 'number') return isDate ? serialToIso(v) : String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'string') s = v;
  else if ('formula' in v || 'sharedFormula' in v) return '=' + String((v as any).formula ?? (v as any).sharedFormula ?? ''); // jamais évaluée : refusée en aval
  else if ('richText' in v) s = v.richText.map((t) => t.text).join('');
  else if ('error' in v) return '#ERREUR';
  else if ('text' in v) s = typeof v.text === 'string' ? v.text : (v.text as any)?.richText?.map((t: any) => t.text).join('') ?? '';
  else s = '';
  s = s.replace(/\u00a0/g, ' ').trim();
  if (isDate) {
    const m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/); // jj/mm/aaaa (usage français)
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return s;
}

export interface ParsedSheet { records: Record<string, string>[]; rowNumbers: number[] }

/** Lit le classeur et renvoie des enregistrements aux NOMS TECHNIQUES (même forme que le CSV) + n° de ligne Excel. */
export async function parseImportWorkbook(file: Buffer, typeCode?: string): Promise<ParsedSheet> {
  inspectZip(file);
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(file as any); }
  catch { throw new AppError(400, 'XLSX_INVALID_FORMAT', 'Fichier Excel illisible. Enregistrez-le au format .xlsx et réessayez.'); }
  const ws = wb.worksheets.find((w) => fold(w.name) === fold(IMPORT_SHEET)) ?? wb.worksheets.find((w) => w.state === 'visible') ?? wb.worksheets[0];
  if (!ws) throw new AppError(400, 'XLSX_INVALID_FORMAT', 'Le classeur ne contient aucune feuille.');
  if (ws.rowCount > 20000) throw new AppError(400, 'XLSX_INVALID_FORMAT', 'Feuille trop grande : supprimez les lignes vides sous vos données.');

  const colToKey = new Map<number, string>();
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    const k = HEADER_MAP.get(fold(cellText(cell.value, '')));
    if (k && ![...colToKey.values()].includes(k)) colToKey.set(col, k);
  });
  const columns = columnsFor(typeCode);
  const present = new Set(colToKey.values());
  const missing = columns.filter((c) => c.kind === 'required' && !present.has(c.key)).map((c) => c.label);
  if (missing.length) throw new AppError(400, 'XLSX_MISSING_COLUMNS', `Colonnes manquantes en ligne 1 : ${missing.join(', ')}. Utilisez le gabarit téléchargé sans modifier les en-têtes.`);

  const records: Record<string, string>[] = []; const rowNumbers: number[] = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1 || !row.hasValues) return;
    const rec: Record<string, string> = {};
    for (const c of columns) rec[c.key] = '';
    for (const [col, key] of colToKey) rec[key] = cellText(row.getCell(col).value, key);
    if (typeCode) rec.certificate_type_code = typeCode; // un type choisi dans l’interface prime aux cellules du fichier
    if (Object.values(rec).every((v) => v === '')) return;         // ligne vide
    if (EXAMPLE_PREFIX.test(rec.external_reference)) return;        // ligne d'exemple du gabarit
    if (records.length >= MAX_DATA_ROWS + 1) throw new AppError(400, 'VALIDATION_ERROR', `Maximum ${MAX_DATA_ROWS} lignes par lot.`);
    records.push(rec); rowNumbers.push(n);
  });
  return { records, rowNumbers };
}

// ------------------------------------------------------------------------------------------ gabarit
// ExcelJS gère les validations par plage à l'exécution (`ws.dataValidations.add`) mais ne les expose pas dans ses types.
const addValidation = (ws: ExcelJS.Worksheet, range: string, v: Record<string, unknown>) => (ws as any).dataValidations.add(range, v);

const thin = { style: 'thin' as const, color: { argb: 'FFD9D2EE' } };

export async function buildImportTemplate(o: { orgName: string; types: { code: string; name: string }[]; typeCode?: string }): Promise<Buffer> {
  const columns = columnsFor(o.typeCode);
  const selectedType = o.types.find((t) => t.code === o.typeCode);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SangoCertChain'; wb.created = new Date(); wb.title = 'Gabarit d’import en masse — SangoCertChain';
  const ws = wb.addWorksheet(IMPORT_SHEET, { views: [{ state: 'frozen', ySplit: 1, xSplit: 3, activeCell: 'A2' }], properties: { tabColor: { argb: 'FF6D28D9' } } });
  const guide = wb.addWorksheet('Mode d’emploi', { properties: { tabColor: { argb: 'FF16A34A' } }, views: [{ showGridLines: false }] });
  const lists = o.typeCode ? undefined : wb.addWorksheet('Listes', { state: 'hidden' });

  // Listes (types de CET organisme)
  if (lists) lists.getCell('A1').value = 'Types de certificat (ne pas modifier)';
  o.types.forEach((t, i) => { if (lists) { lists.getCell(i + 2, 1).value = t.name; lists.getCell(i + 2, 2).value = t.code; } });
  const typeRange = `Listes!$A$2:$A$${Math.max(2, o.types.length + 1)}`;

  // En-têtes colorés selon l'importance
  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = c.width;
    const num = c.type === 'date' ? 'dd/mm/yyyy' : '@'; // texte brut : Excel ne transforme pas +237… ni les références en nombres
    col.style = { numFmt: num, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: KIND_COLOR[c.kind].tint } }, alignment: { vertical: 'middle' } };
    const h = ws.getCell(1, i + 1);
    h.value = c.kind === 'required' ? `${c.label} *` : c.label;
    h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: KIND_COLOR[c.kind].head } };
    h.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    h.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    h.border = { top: thin, bottom: thin, left: thin, right: thin };
    h.note = c.note;
  });
  ws.getRow(1).height = 38;

  // Ligne d'exemple (ignorée à l'import grâce au préfixe « EXEMPLE » de la référence interne)
  const ex: Record<string, unknown> = {
    certificate_type_code: o.types[0]?.name ?? '', first_name: 'Awa', last_name: 'Ngono', birth_date: new Date(Date.UTC(1995, 5, 14)), email: 'awa.ngono@example.com',
    phone: '+237 6 00 00 00 00', title: 'Formation Excel avancé', issue_date: new Date(Date.UTC(2026, 1, 2)), start_date: new Date(Date.UTC(2026, 0, 5)),
    end_date: new Date(Date.UTC(2026, 0, 30)), grade_or_mention: 'Bien', description: '', signatory_name: 'Dr Paul Mbarga', signatory_title: 'Directeur', external_reference: 'EXEMPLE — à supprimer',
  };
  if (o.typeCode === 'STAGE_ACAD') Object.assign(ex, { academic_institution: 'Université Exemple', academic_major: 'Informatique' });
  if (o.typeCode === 'STAGE_PRO') Object.assign(ex, { domain: 'Informatique', missions: 'Développement d’une application' });
  if (o.typeCode === 'FORMATION') Object.assign(ex, { duration: '30 heures', level: 'Intermédiaire', skills: 'Bureautique, analyse' });
  columns.forEach((c, i) => {
    const cell = ws.getCell(2, i + 1);
    cell.value = ex[c.key] as ExcelJS.CellValue;
    cell.font = { italic: true, color: { argb: 'FF8A7A00' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };
  });
  ws.getCell(2, columns.length).note = 'EXEMPLE : cette ligne est ignorée à l’import. Vous pouvez la supprimer ou l’écraser.';

  // Contrôles de saisie (lignes 2 → 501) : listes, dates réelles, longueurs
  const last = MAX_DATA_ROWS + 1;
  const rng = (idx: number) => { const L = colLetter(idx + 1); return `${L}2:${L}${last}`; };
  columns.forEach((c, i) => {
    const err = { showErrorMessage: true, errorStyle: 'stop' as const };
    if (c.type === 'list' && lists) addValidation(ws, rng(i), { type: 'list', allowBlank: false, formulae: [typeRange], ...err, errorTitle: 'Type inconnu', error: 'Choisissez un type dans la liste déroulante.', showInputMessage: true, promptTitle: c.label, prompt: c.note });
    else if (c.type === 'date' && c.birth) { // règle personnalisée : une vraie date, de 1900 jusqu'à AUJOURD'HUI (reste juste des années plus tard)
      const first = `${colLetter(i + 1)}2`;
      addValidation(ws, rng(i), { type: 'custom', allowBlank: true, formulae: [`AND(ISNUMBER(${first}),${first}>=DATE(1900,1,1),${first}<=TODAY())`], ...err, errorTitle: 'Date de naissance invalide', error: 'Saisissez une date de naissance valide (jj/mm/aaaa), pas dans le futur.', showInputMessage: true, promptTitle: c.label, prompt: c.note });
    } else if (c.type === 'date') addValidation(ws, rng(i), { type: 'date', operator: 'between', allowBlank: true, formulae: [new Date(Date.UTC(1900, 0, 1)), new Date(Date.UTC(2100, 11, 31))], ...err, errorTitle: 'Date invalide', error: 'Saisissez une date valide au format jj/mm/aaaa.', showInputMessage: true, promptTitle: c.label, prompt: c.note });
    else if (c.key === 'first_name' || c.key === 'last_name') addValidation(ws, rng(i), { type: 'textLength', operator: 'lessThanOrEqual', allowBlank: true, formulae: [120], ...err, errorTitle: 'Trop long', error: '120 caractères maximum.' });
  });

  // Mode d'emploi
  guide.getColumn(1).width = 4; guide.getColumn(2).width = 24; guide.getColumn(3).width = 92;
  const put = (r: number, a: string, b?: string, style?: Partial<ExcelJS.Style>) => {
    const A = guide.getCell(r, 2), B = guide.getCell(r, 3); A.value = a; if (b !== undefined) B.value = b;
    B.alignment = { wrapText: true, vertical: 'top' }; A.alignment = { vertical: 'top', wrapText: true };
    if (style) Object.assign(A, { style: { ...A.style, ...style } });
  };
  guide.mergeCells('B1:C1'); guide.getCell('B1').value = `SangoCertChain — ${selectedType ? `Import ${selectedType.name}` : 'Gabarit d’import en masse'}`; guide.getCell('B1').font = { bold: true, size: 18, color: { argb: 'FF42137F' } };
  guide.getRow(1).height = 32;
  guide.mergeCells('B2:C2'); guide.getCell('B2').value = `Organisme : ${o.orgName}`; guide.getCell('B2').font = { color: { argb: 'FF64748B' } };
  let r = 4;
  const H = (t: string) => { guide.mergeCells(r, 2, r, 3); const c = guide.getCell(r, 2); c.value = t; c.font = { bold: true, size: 13, color: { argb: 'FF15803D' } }; r += 1; };
  H('Comment faire');
  [['1. Remplir', 'Dans l’onglet « Import », une ligne = un certificat. Remplissez les colonnes violettes (obligatoires), idéalement les bleues, au besoin les grises.'],
    ['2. Enregistrer', 'Enregistrez le fichier au format Excel (.xlsx). Ne modifiez pas les en-têtes de la ligne 1 et ne supprimez pas de colonne.'],
    ['3. Importer', 'Dans SangoCertChain : Imports → choisir le fichier. Un aperçu ligne par ligne s’affiche : RIEN n’est émis tant que vous n’avez pas confirmé.'],
    ['Réutilisable', 'Gardez ce fichier : vous pouvez le réutiliser pour chaque nouvel import (supprimez simplement les anciennes lignes).']].forEach(([a, b]) => { put(r, a, b); guide.getCell(r, 2).font = { bold: true }; r += 1; });
  r += 1; H('Couleurs des colonnes');
  ([['required', 'Violet — obligatoire'], ['recommended', 'Bleu — recommandé'], ['optional', 'Gris — facultatif']] as const).forEach(([k, t]) => {
    const c = guide.getCell(r, 2); c.value = t; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: KIND_COLOR[k].head } }; c.alignment = { horizontal: 'center', vertical: 'middle' };
    guide.getCell(r, 3).value = k === 'required' ? 'Sans ces colonnes la ligne est refusée.' : k === 'recommended' ? 'Utiles : l’e-mail permet d’inviter la personne à son espace personnel.' : 'Vous pouvez les laisser vides.'; r += 1;
  });
  r += 1; H('Règles à connaître');
  [['Une personne = une fiche', 'Chaque personne est identifiée par son nom ET sa date de naissance sur toute la plateforme. Une personne déjà connue est RATTACHÉE à votre organisme (jamais dupliquée) : elle verra tous ses certificats dans un seul espace.'],
    ['Homonymes', 'Même nom mais date de naissance différente : la ligne est refusée dans l’import. Créez d’abord la personne dans « Bénéficiaires » en confirmant qu’il s’agit d’une personne différente.'],
    ['Dates', 'Format jj/mm/aaaa (ex. 14/06/1995). Saisissez de vraies dates, pas du texte.'],
    ['Formules interdites', 'Les formules sont refusées : collez les valeurs (Collage spécial → Valeurs).'],
    ['Limites', `${MAX_DATA_ROWS} lignes maximum par import. Chaque certificat émis consomme 1 crédit.`],
    ['Ligne d’exemple', 'La ligne jaune (n° 2) est un exemple : elle est ignorée à l’import.']].forEach(([a, b]) => { put(r, a, b); guide.getCell(r, 2).font = { bold: true }; r += 1; });
  r += 1; H('Détail des colonnes');
  columns.forEach((c) => { put(r, c.label + (c.kind === 'required' ? ' *' : ''), c.note); guide.getCell(r, 2).font = { bold: true, color: { argb: KIND_COLOR[c.kind].head } }; r += 1; });

  wb.views = [{ x: 0, y: 0, width: 20000, height: 12000, firstSheet: 0, activeTab: 0, visibility: 'visible' }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function colLetter(n: number): string { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }

// ------------------------------------------------------------------------------------------ rapport
export interface ReportRow {
  row_number: number; raw_data: Record<string, string>; normalized_data: any; validation_status: string;
  error_details: { field?: string; message: string }[]; processing_status: string | null; processing_error: string | null; public_id: string | null;
}
const STATUS_LABEL: Record<string, string> = { VALID: 'Valide', INVALID: 'Erreur', DUPLICATE: 'Doublon' };
const FILL = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const isoToCell = (k: string, v: string): ExcelJS.CellValue => (DATE_KEYS.has(k) && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : v);

/**
 * Rapport Excel : onglet « Import » = uniquement les lignes À CORRIGER, au format du gabarit (à corriger puis ré-importer
 * tel quel), onglet « Rapport » = toutes les lignes avec statut, identité et erreurs.
 */
export async function buildBatchReport(rows: ReportRow[], orgName: string): Promise<Buffer> {
  const typeCodes = [...new Set(rows.map((x) => x.raw_data?.certificate_type_code).filter((x): x is string => !!x))];
  const repairColumns = typeCodes.length === 1 && TYPE_COLUMNS[typeCodes[0]] ? columnsFor(typeCodes[0]) : IMPORT_COLUMNS;
  const wb = new ExcelJS.Workbook(); wb.creator = 'SangoCertChain'; wb.created = new Date();
  const fix = wb.addWorksheet(IMPORT_SHEET, { views: [{ state: 'frozen', ySplit: 1 }], properties: { tabColor: { argb: 'FFDC2626' } } });
  const rep = wb.addWorksheet('Rapport', { views: [{ state: 'frozen', ySplit: 1 }], properties: { tabColor: { argb: 'FF6D28D9' } } });

  repairColumns.forEach((c, i) => {
    fix.getColumn(i + 1).width = c.width;
    const h = fix.getCell(1, i + 1); h.value = c.kind === 'required' ? `${c.label} *` : c.label;
    h.fill = FILL(KIND_COLOR[c.kind].head); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    if (c.type === 'date') fix.getColumn(i + 1).numFmt = 'dd/mm/yyyy'; else fix.getColumn(i + 1).numFmt = '@';
  });
  const errCol = repairColumns.length + 1;
  fix.getColumn(errCol).width = 60; const eh = fix.getCell(1, errCol); eh.value = 'Erreurs à corriger (colonne ignorée à l’import)'; eh.font = { bold: true, color: { argb: 'FFB91C1C' } };
  fix.getRow(1).height = 36;
  let r = 2;
  for (const row of rows.filter((x) => x.validation_status !== 'VALID')) {
    const bad = new Set(row.error_details.map((e) => e.field).filter(Boolean));
    repairColumns.forEach((c, i) => {
      const cell = fix.getCell(r, i + 1); cell.value = isoToCell(c.key, row.raw_data?.[c.key] ?? '');
      if (bad.has(c.key)) { cell.fill = FILL('FFFEE2E2'); cell.font = { color: { argb: 'FFB91C1C' }, bold: true }; }
    });
    const e = fix.getCell(r, errCol); e.value = `Ligne ${row.row_number} : ` + row.error_details.map((x) => x.message).join(' | '); e.alignment = { wrapText: true, vertical: 'top' }; e.font = { color: { argb: 'FFB91C1C' } };
    r += 1;
  }

  const cols = [['Ligne', 8], ['Statut', 12], ['Identité', 26], ['Personne', 26], ['Intitulé', 34], ['Traitement', 16], ['Certificat', 20], ['Erreurs', 70]] as const;
  cols.forEach(([t, w], i) => { rep.getColumn(i + 1).width = w; const h = rep.getCell(1, i + 1); h.value = t; h.fill = FILL('FF6D28D9'); h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; });
  rows.forEach((x, k) => {
    const idn = x.normalized_data?.identity_status;
    const vals = [x.row_number, STATUS_LABEL[x.validation_status] ?? x.validation_status,
      idn === 'SAME_PERSON' ? `Même personne (rattachée à ${x.normalized_data?.person_identifier ?? '—'})` : idn === 'NONE' ? 'Nouvelle personne' : '—',
      `${x.raw_data?.first_name ?? ''} ${x.raw_data?.last_name ?? ''}`.trim(), x.raw_data?.title ?? '', x.validation_status === 'VALID' ? (x.processing_status ?? 'En attente') : '—', x.public_id ?? '',
      x.error_details.map((e) => e.message).concat(x.processing_error ?? []).join(' | ')];
    vals.forEach((v, i) => { rep.getCell(k + 2, i + 1).value = v as ExcelJS.CellValue; });
    const tint = x.validation_status === 'VALID' ? (idn === 'SAME_PERSON' ? 'FFFEF3C7' : 'FFDCFCE7') : x.validation_status === 'DUPLICATE' ? 'FFFEF3C7' : 'FFFEE2E2';
    for (let i = 1; i <= cols.length; i++) rep.getCell(k + 2, i).fill = FILL(tint);
  });
  rep.addRow([]); rep.addRow([`Organisme : ${orgName} — rapport généré le ${new Date().toLocaleDateString('fr-FR')}`]).font = { italic: true, color: { argb: 'FF64748B' } };
  wb.views = [{ x: 0, y: 0, width: 20000, height: 12000, firstSheet: 0, activeTab: 0, visibility: 'visible' }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
