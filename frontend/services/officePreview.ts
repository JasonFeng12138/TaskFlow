import { unzipSync } from 'fflate';
import type { OfficePreviewKind } from '../types';

export type OfficeBlock = string | string[][];
type Section = { name?: string; blocks: OfficeBlock[]; truncated: boolean };

const maximumSections = 30;
const maximumRows = 100;
const maximumColumns = 24;
const maximumParagraphs = 300;
const maximumTextLength = 2000;

const allowedParts = {
  docx: /^word\/document\.xml$/,
  xlsx: /^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/,
  pptx: /^ppt\/(?:presentation\.xml|_rels\/presentation\.xml\.rels|slides\/[^/]+\.xml)$/,
};

const elements = (node: Document | Element, name: string) => Array.from(node.getElementsByTagNameNS('*', name));
const textRuns = (element: Element) => elements(element, 't').map(run => run.textContent ?? '').join('');
const visibleText = (value: string) => value.length > maximumTextLength ? value.slice(0, maximumTextLength) + '…' : value;

function paragraphs(nodes: Element[]): Section {
  return {
    blocks: nodes.slice(0, maximumParagraphs).map(node => visibleText(textRuns(node))).filter(Boolean),
    truncated: nodes.length > maximumParagraphs,
  };
}

export function readOfficePreview(kind: OfficePreviewKind, data: ArrayBuffer) {
  let remaining = 16 * 1024 * 1024;
  let partsRead = 0;
  const files = unzipSync(new Uint8Array(data), {
    filter({ name, originalSize }) {
      if (!allowedParts[kind].test(name)) return false;
      remaining -= originalSize;
      partsRead += 1;
      if (remaining < 0 || partsRead > 128) throw new Error('Office preview exceeds extraction limits.');
      return true;
    },
  });

  function readXml(part: string) {
    const bytes = files[part];
    if (!bytes) throw new Error('Missing Office document part.');
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be'
      : 'utf-8';
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    if (/<!DOCTYPE/i.test(text)) throw new Error('DTD is not supported in Office previews.');
    const document = new DOMParser().parseFromString(text, 'application/xml');
    if (document.querySelector('parsererror')) throw new Error('Invalid Office document part.');
    return document;
  }

  function relatedParts(manifest: string, relations: string, entry: string, pattern: RegExp) {
    const source = new URL(manifest, 'https://office.invalid/');
    const paths = new Map<string, string>();
    for (const item of elements(readXml(relations), 'Relationship')) {
      const target = item.getAttribute('Target');
      const id = item.getAttribute('Id');
      if (!id || !target || item.getAttribute('TargetMode') === 'External') continue;
      const url = new URL(target, source);
      const part = decodeURIComponent(url.pathname.slice(1));
      if (url.origin === source.origin && pattern.test(part)) paths.set(id, part);
    }

    return elements(readXml(manifest), entry).flatMap(node => {
      const id = Array.from(node.attributes).find(attribute =>
        attribute.localName === 'id' && attribute.namespaceURI?.endsWith('/relationships'))?.value;
      const part = paths.get(id ?? '');
      return part ? [{ part, name: node.getAttribute('name') ?? undefined }] : [];
    });
  }

  if (kind === 'docx') {
    const [body] = elements(readXml('word/document.xml'), 'body');
    if (!body) throw new Error('Missing Word document body.');
    const content = Array.from(body.children).filter(node => node.localName === 'p' || node.localName === 'tbl');
    let truncated = content.length > maximumParagraphs;
    const blocks = content.slice(0, maximumParagraphs).map(node => {
      if (node.localName === 'p') return visibleText(textRuns(node));
      const rows = elements(node, 'tr');
      if (rows.length > maximumRows) truncated = true;
      return rows.slice(0, maximumRows).map(row => {
        const cells = elements(row, 'tc');
        if (cells.length > maximumColumns) truncated = true;
        return cells.slice(0, maximumColumns).map(cell =>
          visibleText(elements(cell, 'p').map(textRuns).join('\n')));
      });
    });
    return { sections: [{ blocks, truncated }], truncated: false };
  }

  if (kind === 'pptx') {
    const slides = relatedParts('ppt/presentation.xml', 'ppt/_rels/presentation.xml.rels',
      'sldId', /^ppt\/slides\/[^/]+\.xml$/);
    return {
      sections: slides.slice(0, maximumSections).map(({ part }) => paragraphs(elements(readXml(part), 'p'))),
      truncated: slides.length > maximumSections,
    };
  }

  const sheets = relatedParts('xl/workbook.xml', 'xl/_rels/workbook.xml.rels',
    'sheet', /^xl\/worksheets\/[^/]+\.xml$/);
  const strings = files['xl/sharedStrings.xml'] ? elements(readXml('xl/sharedStrings.xml'), 'si').map(textRuns) : [];
  const sections = sheets.slice(0, maximumSections).map(({ part, name }) => {
    const sourceRows = elements(readXml(part), 'row');
    let truncated = sourceRows.length > maximumRows;
    const rows = sourceRows.slice(0, maximumRows).map(row => {
      const values: string[] = [];
      for (const cell of elements(row, 'c')) {
        const address = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
        const column = address
          ? Array.from(address).reduce((index, character) => index * 26 + character.charCodeAt(0) - 64, 0) - 1
          : values.length;
        if (column >= maximumColumns) {
          truncated = true;
          continue;
        }
        const value = elements(cell, 'v')[0]?.textContent ?? '';
        const type = cell.getAttribute('t');
        values[column] = visibleText(type === 's' ? strings[Number(value)] ?? '' : type === 'inlineStr' ? textRuns(cell) : value);
      }
      return Array.from(values, value => value ?? '');
    });
    const width = Math.max(0, ...rows.map(row => row.length));
    return { name, truncated, blocks: [rows.map(row => Array.from({ length: width }, (_, column) => row[column] ?? ''))] };
  });
  return { sections, truncated: sheets.length > maximumSections };
}
