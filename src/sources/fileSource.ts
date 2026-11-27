import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import type { TestCase } from '../model';
import { htmlToText } from './text';

type Row = Record<string, string>;

/**
 * Reads a Zephyr export (CSV or Excel). Works with the standard Zephyr Scale export, where the first
 * row of a test case carries Key/Name and the following rows carry only the next steps.
 * Column names are matched loosely so small differences between exports do not matter.
 */
export async function readTestCasesFromFile(file: string): Promise<TestCase[]> {
  const ext = path.extname(file).toLowerCase();
  const rows = ext === '.csv' ? readCsv(file) : await readXlsx(file);
  if (rows.length === 0) return [];

  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const find = (...res: RegExp[]) => {
    for (const re of res) {
      const h = headers.find((x) => re.test(x.trim()));
      if (h) return h;
    }
    return undefined;
  };
  const col = {
    key: find(/^(test ?case )?key$/i, /^(issue |tc )?id$/i),
    serial: find(/^(sl|s|serial)\.? ?no\.?$/i, /^#$/),
    name: find(/^(test ?case )?name$/i, /^summary$/i, /^title$/i),
    objective: find(/objective/i),
    precondition: find(/precondition/i),
    labels: find(/^labels?$/i),
    folder: find(/folder/i),
    stepNo: find(/^step ?(no|number|#)\.?$/i),
    step: find(/-\s*step$/i, /^step$/i, /^(test ?)?step ?description$/i, /^action$/i, /^description$/i),
    data: find(/test ?data/i, /^data$/i),
    expected: find(/expected/i),
  };
  if (!col.step) throw new Error(`Could not find a step column in ${file}. Headers: ${headers.join(', ')}`);

  const cell = (row: Row, c?: string) => (c ? htmlToText(row[c] ?? '') : '');
  const cases: TestCase[] = [];
  let current: TestCase | undefined;
  let currentStepNo: string | undefined;

  for (const row of rows) {
    const key = cell(row, col.key);
    const name = cell(row, col.name);
    // A new test case starts on a row with a key, or (in exports without keys) a row with a name.
    const startsCase = col.key ? key && key !== current?.key : name && name !== current?.name;
    if (startsCase) {
      const serial = cell(row, col.serial);
      current = {
        key: key || deriveKey(name, serial, cases.length + 1),
        name: name || key,
        objective: cell(row, col.objective) || undefined,
        precondition: cell(row, col.precondition) || undefined,
        labels: cell(row, col.labels).split(/[,;]/).map((s) => s.trim()).filter(Boolean),
        folder: cell(row, col.folder) || undefined,
        source: 'file',
        steps: [],
      };
      cases.push(current);
      currentStepNo = undefined;
    }
    if (!current) continue;

    const description = cell(row, col.step);
    const testData = cell(row, col.data);
    const expected = cell(row, col.expected);
    if (!description && !testData && !expected) continue;

    // Rows that share a step number are one step (sub-bullets, notes, lists of expected values).
    const stepNo = cell(row, col.stepNo);
    const last = current.steps[current.steps.length - 1];
    if (last && stepNo && stepNo === currentStepNo) {
      last.description = appendUnique(last.description, description);
      last.testData = appendUnique(last.testData, testData) || undefined;
      last.expectedResult = appendUnique(last.expectedResult, expected) || undefined;
      continue;
    }
    if (!description) continue;
    currentStepNo = stepNo || undefined;
    current.steps.push({
      index: current.steps.length + 1,
      description,
      testData: testData || undefined,
      expectedResult: expected || undefined,
    });
  }
  return cases;
}

function appendUnique(existing: string | undefined, add: string): string {
  if (!add) return existing ?? '';
  if (!existing) return add;
  const lines = existing.split('\n');
  return lines.includes(add) ? existing : `${existing}\n${add}`;
}

/** "TC_01_Create_Quote..." -> "TC_01"; otherwise "TC-<serial>". */
function deriveKey(name: string, serial: string, n: number): string {
  const m = /^([A-Za-z]+[_-]?\d+)/.exec(name);
  return m ? m[1] : `TC-${serial || n}`;
}

function readCsv(file: string): Row[] {
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const delimiter = text.split('\n')[0].includes(';') && !text.split('\n')[0].includes(',') ? ';' : ',';
  return parse(text, { columns: true, skip_empty_lines: true, delimiter, relax_column_count: true }) as Row[];
}

async function readXlsx(file: string): Promise<Row[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  const headers: string[] = [];
  ws.getRow(1).eachCell((cell, i) => (headers[i] = cellText(cell)));
  const rows: Row[] = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const r: Row = {};
    headers.forEach((h, i) => h && (r[h] = cellText(row.getCell(i))));
    if (Object.values(r).some(Boolean)) rows.push(r);
  });
  return rows;
}

/** Plain text of an Excel cell; safe for merged cells, rich text, formulas, dates and empty cells. */
function cellText(cell: ExcelJS.Cell): string {
  const c = cell.isMerged && cell.master ? cell.master : cell;
  const v: any = c.value;
  if (v === null || v === undefined) return '';
  if (typeof v !== 'object') return String(v).trim();
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (Array.isArray(v.richText)) return v.richText.map((t: { text: string }) => t.text).join('').trim();
  if ('result' in v) return v.result === undefined || v.result === null ? '' : String(v.result).trim();
  if ('text' in v) return String(v.text).trim();
  return '';
}
