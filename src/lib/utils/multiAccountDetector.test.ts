import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { currencyFromPaymentRails, inferStatementCurrency } from './multiAccountDetector';
import { openCsvStatement } from '@/lib/import/statement';

const fixture = (name: string) => readFileSync(join(__dirname, '../import/__fixtures__', name), 'utf8');

describe('statement currency', () => {
  it('reads an SBI statement with no ₹ signs as INR, whatever the display currency', () => {
    const opened = openCsvStatement(fixture('sbi.csv'), 'sbi.csv', 'USD');
    if (!opened.ok) throw new Error(opened.error);
    expect(inferStatementCurrency(opened.table.headers, opened.table.rows)).toBe('INR');
  });

  it.each(['hdfc.csv', 'icici.csv', 'kotak.csv', 'axis.csv'])('reads %s as INR', (name) => {
    const opened = openCsvStatement(fixture(name), name, 'USD');
    if (!opened.ok) throw new Error(opened.error);
    expect(inferStatementCurrency(opened.table.headers, opened.table.rows)).toBe('INR');
  });

  it('sees INR in PDF transaction text', () => {
    expect(
      currencyFromPaymentRails(['UPI-SPOTIFY-spotify@icici-ICIC0000001', 'NEFT CR-SBIN0001234-RENT', 'NETFLIX.COM'])
    ).toBe('INR');
  });

  it('stays unsure for plain merchant names, so the display currency is used', () => {
    expect(currencyFromPaymentRails(['NETFLIX.COM', 'SPOTIFY USA', 'GITHUB INC'])).toBeUndefined();
    expect(inferStatementCurrency(['Date', 'Description', 'Amount'], [{ Date: '2026-01-02', Description: 'NETFLIX.COM', Amount: '15.49' }])).toBeUndefined();
  });

  it('keeps an explicit currency column first', () => {
    const rows = [
      { Date: '2026-01-02', Description: 'UPI-NETFLIX', Amount: '15.49', Currency: 'EUR' },
      { Date: '2026-02-02', Description: 'UPI-NETFLIX', Amount: '15.49', Currency: 'EUR' },
    ];
    expect(inferStatementCurrency(['Date', 'Description', 'Amount', 'Currency'], rows)).toBe('EUR');
  });
});
