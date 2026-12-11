// Statement import through its interface: real-format statements from HDFC,
// SBI, ICICI, Axis, Kotak, a credit card (CSV), Excel with real date cells,
// and PDFs (bank, card, password-locked), all built from the same six months
// of one student's spending. Every format must find the same subscriptions and
// nothing from everyday spending or friend transfers.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { NormalizedTransaction, RecurringCandidate } from '@/lib/types';
import { excelBufferToCsv } from '@/lib/utils/excelStatement';
import { extractTransactionsFromLines, groupTokensIntoLines, TextToken } from '@/lib/utils/pdfParser';
import { cleanMerchantDescription } from '@/lib/utils/csvParser';
import {
  ALL_ACCOUNTS,
  confirmMapping,
  findCandidates,
  openCsvStatement,
  startBatch,
  toNewSubscription,
  UNKNOWN_BANK,
} from './statement';
import { FormatMemory, inMemoryFormatMemory } from './memory';

const FIX = join(__dirname, '__fixtures__');
const KIT = join(__dirname, '../../../practice-kit');
const read = (file: string) => readFileSync(join(FIX, file), 'utf8');
const noContext = { categories: [], currency: 'INR', trackedNames: [] as string[] };

/** What the import page does for a single-account CSV when the person accepts the suggested columns. */
function importCsv(text: string, fileName = 'statement.csv', memory: FormatMemory = inMemoryFormatMemory()) {
  const opened = openCsvStatement(text, fileName, 'INR');
  if (!opened.ok) throw new Error(opened.error);
  const batch = startBatch(opened.table, ALL_ACCOUNTS, memory);
  const confirmed = confirmMapping(opened.table, batch, { mapping: batch.mapping }, memory);
  if (!confirmed.ok) throw new Error(confirmed.error);
  return { batch, transactions: confirmed.transactions };
}

describe('student statements, every format', () => {
  const truth: [string, string, number, boolean][] = JSON.parse(read('student-2026.json'));
  const debits = truth.filter((t) => t[3]);
  const EXPECTED = ['Netflix', 'Spotify', 'Google One', 'ACT Fibernet', 'Jio', 'Amazon Prime'];
  const MUST_NOT = /swiggy|zomato|rahul|verma|airtel|amazon$|^amazon \(|refund|ramesh|pocket|payment received/i;

  function check(label: string, txs: NormalizedTransaction[]) {
    // Money out only, right dates, right amounts
    expect(txs.map((t) => `${t.date}|${t.amount}`).sort(), `${label}: payments out`).toEqual(
      debits.map((t) => `${t[0]}|${t[2]}`).sort()
    );
    const cands = findCandidates(txs, noContext);
    const names = cands.map((c) => c.merchantName);
    for (const e of EXPECTED) {
      expect(names.some((n) => n.toLowerCase().startsWith(e.toLowerCase())), `${label}: should find ${e}, got ${names.join(', ')}`).toBe(true);
    }
    expect(names.filter((n) => MUST_NOT.test(n)), `${label}: false subscriptions`).toEqual([]);
    const find = (n: string) => cands.find((c) => c.merchantName.startsWith(n))!;
    expect(find('Netflix')).toMatchObject({ amount: 649, billingCycle: 'monthly' });
    expect(find('Jio'), `${label}: Jio is a 28-day plan`).toMatchObject({ amount: 349, billingCycle: 'custom', frequencyDays: 28 });
    expect(find('Amazon Prime').billingCycle, `${label}: Prime charged once months ago is yearly`).toBe('yearly');
    for (const c of cands.filter((x) => !['Jio', 'Amazon Prime'].some((n) => x.merchantName.startsWith(n)))) {
      expect(c.billingCycle, `${label}: ${c.merchantName}`).toBe('monthly');
    }
  }

  it.each(['hdfc.csv', 'sbi.csv', 'icici.csv', 'axis.csv', 'kotak.csv', 'card.csv'])('%s', (file) => {
    check(file, importCsv(read(file), file).transactions);
  });

  it.each([
    ['sbi.xls', 'tab separated text with an .xls name'],
    ['icici.xls', 'real Excel 97 file with text dates'],
    ['realdates.xlsx', 'real date cells keep day and month the right way round'],
  ])('%s (%s)', (file) => {
    check(file, importCsv(excelBufferToCsv(readFileSync(join(FIX, file))), file).transactions);
  });

  // PDFs are read by pdf.js in the browser; here the same text lines come from its Node build.
  async function pdfTransactions(file: string, password?: string) {
    // @ts-ignore legacy build has no types entry
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(join(FIX, file))), password, isEvalSupported: false }).promise;
    const lines: TextToken[][] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const content = await (await doc.getPage(p)).getTextContent();
      const tokens: TextToken[] = [];
      for (const item of content.items as { str?: string; transform: number[]; width: number; height: number }[]) {
        if (item.str && item.str.trim()) tokens.push({ str: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height });
      }
      lines.push(...groupTokensIntoLines(tokens));
    }
    return extractTransactionsFromLines(lines);
  }

  it('HDFC PDF with wrapped narrations and running balance', async () => {
    check('hdfc.pdf', await pdfTransactions('hdfc.pdf'));
  });

  it('credit card PDF with Cr markers', async () => {
    check('card.pdf', await pdfTransactions('card.pdf'));
  });

  it('password-locked PDF opens with the right password', async () => {
    await expect(pdfTransactions('hdfc-locked.pdf')).rejects.toMatchObject({ name: 'PasswordException' });
    check('hdfc-locked.pdf', await pdfTransactions('hdfc-locked.pdf', 'ABCDE1234F'));
  });
});

// practice-kit/ is what we hand to testers; expected.json is made by practice-kit/generate.py.
describe.each(['hdfc', 'sbi', 'icici', 'axis', 'card'])('practice kit: %s', (bank) => {
  const expected = JSON.parse(readFileSync(join(KIT, 'expected.json'), 'utf8')) as {
    debits: [string, number][];
    must_find: Record<string, { amount: number; cycle: string; days?: number }>;
    must_not_find: string[];
  };
  const { transactions } = importCsv(readFileSync(join(KIT, `${bank}-practice.csv`), 'utf8'), `${bank}-practice.csv`);
  const found = findCandidates(transactions, noContext);

  it('reads every payment out with the right date and amount, and nothing else', () => {
    expect(transactions.map((t) => `${t.date}|${t.amount}`).sort()).toEqual(expected.debits.map(([d, a]) => `${d}|${a}`).sort());
  });

  it.each(Object.entries(expected.must_find))('finds %s', (name, exp) => {
    const c = found.find((x) => x.merchantName.toLowerCase().startsWith(name.toLowerCase()));
    expect(c, `found: ${found.map((x) => x.merchantName).join(', ')}`).toBeTruthy();
    expect(c!.amount).toBe(exp.amount);
    expect(c!.billingCycle).toBe(exp.cycle);
    if (exp.days) expect(c!.frequencyDays).toBe(exp.days);
  });

  it('does not treat rent, EMI, friends, bills or food orders as subscriptions', () => {
    const bad = found.filter((c) => expected.must_not_find.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(c.merchantName)));
    expect(bad.map((c) => c.merchantName)).toEqual([]);
    expect(found.length).toBe(Object.keys(expected.must_find).length);
  });
});

describe('opening a CSV', () => {
  it('turns away a file that is not a statement', () => {
    expect(openCsvStatement('hello world\njust some notes\n', 'notes.csv', 'INR')).toMatchObject({ ok: false });
    expect(openCsvStatement('', 'empty.csv', 'INR')).toMatchObject({ ok: false });
  });

  it('skips the account details at the top and the note at the bottom (SBI)', () => {
    const { batch, transactions } = importCsv(read('sbi.csv'), 'sbi.csv');
    expect(batch.mapping).toMatchObject({ dateColumn: 'Txn Date', descriptionColumn: 'Description', debitColumn: 'Debit', creditColumn: 'Credit' });
    // DD-MM-YY dates, money out only
    expect(transactions[0].date).toBe('2026-05-02');
    expect(transactions.every((t) => !/POCKET MONEY/.test(t.rawDescription))).toBe(true);
  });

  it('reads ICICI headers with (INR ) in them', () => {
    const { batch } = importCsv(read('icici.csv'), 'icici.csv');
    expect(batch.mapping.debitColumn).toBe('Withdrawal Amount (INR )');
    expect(batch.mapping.descriptionColumn).toBe('Transaction Remarks');
  });

  it('says so when the chosen columns hold no payments', () => {
    const memory = inMemoryFormatMemory();
    const opened = openCsvStatement(read('card.csv'), 'card.csv', 'INR');
    if (!opened.ok) throw new Error(opened.error);
    const batch = startBatch(opened.table, ALL_ACCOUNTS, memory);
    const wrong = { ...batch.mapping, amountColumn: 'Transaction Description' };
    expect(confirmMapping(opened.table, batch, { mapping: wrong }, memory)).toMatchObject({ ok: false });
  });
});

describe('a file with two cards', () => {
  const csv = [
    'Date,Description,Amount,Card Number',
    '05/08/2026,NETFLIX.COM MUMBAI,649,XXXX1111',
    '05/09/2026,NETFLIX.COM MUMBAI,649,XXXX1111',
    '03/08/2026,SPOTIFY INDIA MUMBAI,139,XXXX2222',
    '03/09/2026,SPOTIFY INDIA MUMBAI,139,XXXX2222',
    '04/09/2026,SWIGGY BANGALORE,240,XXXX2222',
  ].join('\n');

  it('lists the cards and imports one at a time', () => {
    const memory = inMemoryFormatMemory();
    const opened = openCsvStatement(csv, 'cards.csv', 'INR');
    if (!opened.ok) throw new Error(opened.error);
    expect(opened.table.accounts.map((a) => a.accountKey)).toEqual(['XXXX2222', 'XXXX1111']);

    const batch = startBatch(opened.table, 'XXXX1111', memory);
    expect(batch.rows).toHaveLength(2);
    const confirmed = confirmMapping(opened.table, batch, { mapping: batch.mapping }, memory);
    if (!confirmed.ok) throw new Error(confirmed.error);
    expect(findCandidates(confirmed.transactions, noContext).map((c) => c.merchantName)).toEqual(['Netflix']);

    // The second card reuses the columns just confirmed
    expect(startBatch(opened.table, 'XXXX2222', memory)).toMatchObject({ rows: expect.any(Array), remembered: true });
  });

  it('a one-card file goes straight to mapping', () => {
    const opened = openCsvStatement(read('card.csv'), 'card.csv', 'INR');
    expect(opened.ok && opened.table.accounts).toEqual([]);
  });
});

describe('remembering a statement format', () => {
  it('suggests the confirmed columns and bank name for the next file with the same columns', () => {
    const memory = inMemoryFormatMemory();
    const opened = openCsvStatement(read('hdfc.csv'), 'hdfc-may.csv', 'INR');
    if (!opened.ok) throw new Error(opened.error);
    const first = startBatch(opened.table, ALL_ACCOUNTS, memory);
    expect(first).toMatchObject({ remembered: false, bankName: UNKNOWN_BANK });

    const fixed = { ...first.mapping };
    confirmMapping(opened.table, first, { mapping: fixed, bankName: 'HDFC Savings' }, memory);

    const again = openCsvStatement(read('hdfc.csv'), 'hdfc-june.csv', 'INR');
    if (!again.ok) throw new Error(again.error);
    expect(startBatch(again.table, ALL_ACCOUNTS, memory)).toMatchObject({ remembered: true, bankName: 'HDFC Savings', mapping: fixed });
  });

  it('only saves a bank rule when asked and the bank has a real name', () => {
    const memory = inMemoryFormatMemory();
    const opened = openCsvStatement(read('axis.csv'), 'axis.csv', 'INR');
    if (!opened.ok) throw new Error(opened.error);
    const batch = startBatch(opened.table, ALL_ACCOUNTS, memory);
    confirmMapping(opened.table, batch, { mapping: batch.mapping, saveAsRule: true }, memory);
    expect(memory.formats[0].asBankRule).toBe(false);
    confirmMapping(opened.table, batch, { mapping: batch.mapping, bankName: 'Axis', saveAsRule: true }, memory);
    expect(memory.formats[0]).toMatchObject({ bankName: 'Axis', asBankRule: true });
  });
});

describe('finding subscriptions', () => {
  const tx = (date: string, desc: string, amount: number): NormalizedTransaction => ({
    id: `${date}-${desc}`,
    date,
    rawDescription: desc,
    cleanMerchant: cleanMerchantDescription(desc),
    amount,
  });

  it('finds a monthly plan from 2 charges', () => {
    const c = findCandidates([
      tx('2026-08-05', 'UPI/DR/1111/NETFLIX/ICIC/netflix@icici', 649),
      tx('2026-09-05', 'UPI/DR/2222/NETFLIX/ICIC/netflix@icici', 649),
    ], noContext);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ merchantName: 'Netflix', billingCycle: 'monthly', selected: true });
  });

  it('finds a weekly plan', () => {
    const c = findCandidates(
      ['2026-09-01', '2026-09-08', '2026-09-15', '2026-09-22'].map((d) => tx(d, 'NACH DR SPOTIFY INDIA 1234', 39)),
      noContext
    );
    expect(c[0]).toMatchObject({ billingCycle: 'custom', frequencyDays: 7 });
  });

  it('allows a small change in amount', () => {
    const c = findCandidates([
      tx('2026-07-10', 'POS 4591XX1234 GOOGLE ONE', 130),
      tx('2026-08-10', 'POS 4591XX1234 GOOGLE ONE', 130),
      tx('2026-09-10', 'POS 4591XX1234 GOOGLE ONE', 135),
    ], noContext);
    expect(c[0].merchantName).toBe('Google One');
  });

  it('ignores food orders with changing amounts', () => {
    expect(findCandidates([
      tx('2026-09-01', 'UPI-SWIGGY-swiggy.stores@axb-Order', 189),
      tx('2026-09-09', 'UPI-SWIGGY-swiggy.stores@axb-Order', 412),
      tx('2026-09-30', 'UPI-SWIGGY-swiggy.stores@axb-Order', 265),
    ], noContext)).toEqual([]);
  });

  it('lists what is already tracked but leaves it unticked', () => {
    const txs = [
      tx('2026-08-05', 'NETFLIX.COM MUMBAI', 649),
      tx('2026-09-05', 'NETFLIX.COM MUMBAI', 649),
      tx('2026-08-03', 'NACH DR SPOTIFY INDIA 1234', 139),
      tx('2026-09-03', 'NACH DR SPOTIFY INDIA 1234', 139),
    ];
    const c = findCandidates(txs, { ...noContext, trackedNames: ['netflix '] });
    expect(c.map((x) => [x.merchantName, x.selected]).sort()).toEqual([['Netflix', false], ['Spotify', true]]);
  });

  it('tells similar names apart when checking what is tracked', () => {
    const tracked = (name: string, list: string[]) =>
      findCandidates([tx('2026-08-05', `NACH DR ${name}`, 99), tx('2026-09-05', `NACH DR ${name}`, 99)], { ...noContext, trackedNames: list })[0]?.selected;
    expect(tracked('SPOTIFY INDIA', ['Spotify Premium'])).toBe(false);
    expect(tracked('GOOGLE ONE', ['Google Play'])).toBe(true);
  });
});

describe('the subscription added for a candidate', () => {
  const base: RecurringCandidate = {
    id: 'c1',
    merchantName: 'Netflix',
    amount: 649,
    currency: 'INR',
    billingCycle: 'monthly',
    frequencyDays: 30,
    confidence: 'high',
    transactionCount: 3,
    firstDate: '2026-07-05',
    lastDate: '2026-09-05',
    estimatedNextRenewal: '2026-10-05',
    matchedTransactions: [],
    suggestedCategoryId: 'cat-ent',
    valueRating: 'medium' as RecurringCandidate['valueRating'],
    selected: true,
  };
  const opts = { reminderDays: [3, 1], paymentMethodId: 'pm-1', today: '2026-09-20' };

  it('renews a cycle after the last charge seen', () => {
    expect(toNewSubscription(base, opts)).toMatchObject({
      name: 'Netflix',
      amount: 649,
      billing_cycle: 'monthly',
      custom_interval_days: undefined,
      start_date: '2026-07-05',
      next_renewal_date: '2026-10-05',
      reminder_offsets: [3, 1],
      payment_method_id: 'pm-1',
      category_id: 'cat-ent',
      status: 'active',
    });
  });

  it('keeps yearly plans yearly when the person changes the cycle', () => {
    expect(toNewSubscription({ ...base, billingCycle: 'yearly', lastDate: '2026-03-14' }, opts).next_renewal_date).toBe('2027-03-14');
  });

  it('keeps the real length of a 28-day plan', () => {
    const sub = toNewSubscription({ ...base, billingCycle: 'custom', frequencyDays: 28, lastDate: '2026-09-01' }, opts);
    expect(sub).toMatchObject({ custom_interval_days: 28, next_renewal_date: '2026-09-29' });
  });

  it('starts today when no first charge is known', () => {
    expect(toNewSubscription({ ...base, firstDate: '' }, opts).start_date).toBe('2026-09-20');
  });
});
