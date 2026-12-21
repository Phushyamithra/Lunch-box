import { describe, expect, it } from 'vitest';
import { readXlsx, unzip } from './xlsx';
import { crc32, csvZip, tablesToXlsx, tableToCsv, type Table } from './xlsxWrite';

const table: Table = {
  name: 'Transactions',
  columns: ['id', 'amount_inr', 'note', 'one_off', 'empty'],
  rows: [
    ['a', { inr: 1234.5 }, 'Rice & dal <home> ₹', true, null],
    ['b', { inr: -99.999 }, '-minus note', false, null],
    ['c', 7, 'say "hi", ok', null, null],
  ],
};
const buf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

describe('spreadsheet writers', () => {
  it('computes the standard zip checksum', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes an .xlsx that reads back with typed cells', async () => {
    const sheets = await readXlsx(buf(tablesToXlsx([table, { name: 'Export_Meta', columns: ['x'], rows: [[1]] }])));
    expect(sheets.map((s) => s.name)).toEqual(['Transactions', 'Export_Meta']);
    const [t] = sheets;
    expect(t.rows[0]).toEqual(table.columns);
    expect(t.rows[1]).toEqual(['a', 1234.5, 'Rice & dal <home> ₹', 'TRUE']);
    // Amounts are numbers rounded to paise, never text.
    expect(t.rows[2]).toEqual(['b', -100, '-minus note', 'FALSE']);
    expect(t.rows[3]).toEqual(['c', 7, 'say "hi", ok']);
  });

  it('writes CSV with plain numbers and guarded text', () => {
    const lines = tableToCsv(table).replace(/^\ufeff/, '').trim().split('\r\n');
    expect(lines[0]).toBe('id,amount_inr,note,one_off,empty');
    expect(lines[1]).toBe('a,1234.50,Rice & dal <home> ₹,TRUE,');
    // A negative amount stays a number; text that starts like a formula gets a quote.
    expect(lines[2]).toBe("b,-100.00,'-minus note,FALSE,");
    expect(lines[3]).toBe('c,7,"say ""hi"", ok",,');
  });

  it('zips one CSV per table', async () => {
    const files = await unzip(buf(csvZip([table, { name: 'Goals_Waterfall', columns: ['goal'], rows: [] }])));
    expect([...files.keys()]).toEqual(['Transactions.csv', 'Goals_Waterfall.csv']);
    expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(files.get('Goals_Waterfall.csv'))).toBe('\ufeffgoal\r\n');
  });
});
