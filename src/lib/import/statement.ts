/**
 * Statement import: from a bank statement file to subscriptions to add.
 *
 *   CSV / Excel text ─ openCsvStatement → startBatch → confirmMapping ─┐
 *   PDF file ──────── readPdfStatement ────────────────────────────────┴→ findCandidates → toNewSubscription
 *
 * Everything runs in the browser; files are never uploaded.
 */
import { Category, CsvColumnMapping, NormalizedTransaction, RecurringCandidate, SubscriptionFormData } from '@/lib/types';
import { autoDetectColumnMapping, normalizeTransactions, parseRawCsv } from '@/lib/utils/csvParser';
import { AccountGroup, detectMultiAccountGroups } from '@/lib/utils/multiAccountDetector';
import { detectRecurringCandidates, isAlreadyTracked } from '@/lib/utils/recurringDetector';
import { parseStatementDate } from '@/lib/utils/statementParsing';
import { rollForwardRenewalDate } from '@/lib/utils/dates';
import { FormatMemory, UNKNOWN_BANK } from './memory';

export type { AccountGroup };
export { UNKNOWN_BANK };

type Failure = { ok: false; error: string };

export const ALL_ACCOUNTS = 'ALL';

/** A CSV statement read into rows, before its columns are confirmed. */
export interface StatementTable {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
  /** The column that tells accounts apart, when the file holds more than one account or card. */
  accountColumn: string | null;
  /** Two or more when the file mixes accounts; empty otherwise. */
  accounts: AccountGroup[];
}

/** One account's rows (or the whole file) with the column mapping to suggest. */
export interface StatementBatch {
  accountKey: string;
  rows: Record<string, string>[];
  mapping: CsvColumnMapping;
  bankName: string;
  /** The mapping comes from a format the person confirmed before. */
  remembered: boolean;
}

/**
 * Reads CSV text (Excel files are turned into CSV text first). Fails when the
 * file has too few columns or no dates, i.e. it is not a bank statement.
 */
export function openCsvStatement(
  text: string,
  fileName: string,
  currency: string
): { ok: true; table: StatementTable } | Failure {
  const { headers, rows } = parseRawCsv(text);
  const hasDates = rows.some((r) => Object.values(r).some((v) => parseStatementDate(v)));
  if (headers.length < 3 || rows.length === 0 || !hasDates) {
    return {
      ok: false,
      error: "This file doesn't look like a bank statement. Download the CSV from your bank's net banking and try again.",
    };
  }

  const multi = detectMultiAccountGroups(headers, rows, currency);
  const mixed = multi.hasMultipleAccounts && multi.groups.length > 1;
  return {
    ok: true,
    table: {
      fileName,
      headers,
      rows,
      accountColumn: mixed ? multi.accountColumn : null,
      accounts: mixed ? multi.groups : [],
    },
  };
}

/** Picks one account's rows (or ALL_ACCOUNTS) and suggests a mapping: a remembered one first, else a guess. */
export function startBatch(table: StatementTable, accountKey: string, memory: FormatMemory): StatementBatch {
  const rows =
    accountKey !== ALL_ACCOUNTS && table.accountColumn
      ? table.rows.filter((r) => r[table.accountColumn!] === accountKey)
      : table.rows;

  const saved = memory.recall(table.headers, table.fileName);
  if (saved) return { accountKey, rows, mapping: saved.mapping, bankName: saved.bankName, remembered: true };
  return {
    accountKey,
    rows,
    mapping: autoDetectColumnMapping(table.headers),
    bankName: memory.bankName(table.headers, table.fileName),
    remembered: false,
  };
}

/**
 * Applies the mapping the person confirmed, remembers the format, and returns
 * the money-out transactions. Fails when no payment could be read.
 */
export function confirmMapping(
  table: StatementTable,
  batch: StatementBatch,
  choice: { mapping: CsvColumnMapping; bankName?: string; saveAsRule?: boolean },
  memory: FormatMemory
): { ok: true; transactions: NormalizedTransaction[]; bankName: string } | Failure {
  const bankName = choice.bankName || batch.bankName || UNKNOWN_BANK;
  memory.remember({
    headers: table.headers,
    fileName: table.fileName,
    mapping: choice.mapping,
    bankName,
    asBankRule: Boolean(choice.saveAsRule && choice.bankName && choice.bankName !== UNKNOWN_BANK),
  });

  const transactions = normalizeTransactions(batch.rows, choice.mapping);
  if (transactions.length === 0) {
    return {
      ok: false,
      error: "Couldn't find any payments in this file. Check that the date and amount columns are picked right.",
    };
  }
  return { ok: true, transactions, bankName };
}

/** Reads a digital (not scanned) PDF statement. A password is only passed when retrying a locked PDF. */
export async function readPdfStatement(
  file: File,
  password?: string
): Promise<{ ok: true; transactions: NormalizedTransaction[] } | (Failure & { needsPassword: boolean })> {
  try {
    const { parsePdfStatement } = await import('@/lib/utils/pdfParser');
    const result = await parsePdfStatement(file, password);
    if (result.needsPassword) {
      return { ok: false, needsPassword: true, error: result.error || 'This PDF is password protected.' };
    }
    if (!result.success || result.transactions.length === 0) {
      return {
        ok: false,
        needsPassword: false,
        error:
          result.error ||
          'Could not extract transactions from this PDF. Please ensure it is a digital text statement rather than a scanned image.',
      };
    }
    return { ok: true, transactions: result.transactions };
  } catch (err: any) {
    return { ok: false, needsPassword: false, error: err?.message || 'Failed to process PDF statement.' };
  }
}

/** True when a subscription with this name is already in the person's list. */
export function isTracked(candidate: Pick<RecurringCandidate, 'merchantName'>, trackedNames: string[]): boolean {
  return isAlreadyTracked(candidate.merchantName, trackedNames);
}

/**
 * The recurring payments that look like subscriptions. Ones already tracked are
 * still listed but left unticked, so they are never added twice.
 */
export function findCandidates(
  transactions: NormalizedTransaction[],
  { categories, currency, trackedNames }: { categories: Category[]; currency: string; trackedNames: string[] }
): RecurringCandidate[] {
  return detectRecurringCandidates(transactions, categories, currency).map((c) =>
    isTracked(c, trackedNames) ? { ...c, selected: false } : c
  );
}

/**
 * The subscription to add for a candidate the person ticked, using the cycle
 * they may have changed on the review screen. The next renewal is the first
 * charge after the last one seen that falls on or after `today` (YYYY-MM-DD), in
 * the plan's own cycle (yearly stays yearly).
 */
export function toNewSubscription(
  candidate: RecurringCandidate,
  { reminderDays, paymentMethodId, today }: { reminderDays: number[]; paymentMethodId: string | null; today: string }
): SubscriptionFormData {
  const custom = candidate.billingCycle === 'custom';
  return {
    name: candidate.merchantName,
    amount: candidate.amount,
    currency: candidate.currency,
    billing_cycle: candidate.billingCycle,
    // Keep the real length of custom cycles (28-day prepaid, weekly)
    custom_interval_days: custom ? candidate.frequencyDays : undefined,
    status: 'active',
    category_id: candidate.suggestedCategoryId,
    start_date: candidate.firstDate || today,
    next_renewal_date: candidate.lastDate
      ? rollForwardRenewalDate(
          candidate.lastDate,
          candidate.billingCycle,
          custom ? candidate.frequencyDays : undefined,
          new Date(`${today}T00:00:00`)
        )
      : candidate.estimatedNextRenewal,
    is_trial: false,
    trial_end_date: null,
    reminder_offsets: reminderDays,
    value_rating: candidate.valueRating,
    payment_method_id: paymentMethodId,
  };
}
