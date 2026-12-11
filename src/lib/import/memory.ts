import { CsvColumnMapping } from '@/lib/types';
import {
  detectBankSource,
  findSavedMapping,
  generateHeaderSignature,
  saveConfirmedMapping,
  saveCustomBankRule,
} from '@/lib/utils/statementMappingMemory';

export const UNKNOWN_BANK = 'Custom Statement Format';

export interface ConfirmedFormat {
  headers: string[];
  fileName: string;
  mapping: CsvColumnMapping;
  bankName: string;
  /** Also recognise this bank by its column names next time (a custom bank rule). */
  asBankRule: boolean;
}

/**
 * Format memory: what Sweep remembers about statement layouts the person has
 * confirmed before, so the same bank's next file skips the mapping step.
 */
export interface FormatMemory {
  /** The mapping confirmed before for these columns, if any. */
  recall(headers: string[], fileName: string): { mapping: CsvColumnMapping; bankName: string } | null;
  /** The bank these columns and file name look like, or UNKNOWN_BANK. */
  bankName(headers: string[], fileName: string): string;
  remember(format: ConfirmedFormat): void;
}

/** Format memory kept in this browser's localStorage. Nothing leaves the device. */
export const browserFormatMemory: FormatMemory = {
  recall(headers, fileName) {
    const saved = findSavedMapping(headers, fileName);
    return saved ? { mapping: saved.mapping, bankName: saved.bankName } : null;
  },
  bankName: (headers, fileName) => detectBankSource(headers, fileName),
  remember({ headers, fileName, mapping, bankName, asBankRule }) {
    saveConfirmedMapping(headers, mapping, bankName, fileName);
    if (!asBankRule) return;
    const headerKeywords = [mapping.dateColumn, mapping.descriptionColumn, mapping.amountColumn].filter(Boolean);
    saveCustomBankRule({ bankName, headerKeywords, isEnabled: true });
  },
};

/** Format memory that lives only as long as the object. For tests. */
export function inMemoryFormatMemory(): FormatMemory & { formats: ConfirmedFormat[] } {
  const formats: ConfirmedFormat[] = [];
  const signature = generateHeaderSignature;
  return {
    formats,
    recall(headers) {
      const hit = formats.find((f) => signature(f.headers) === signature(headers));
      return hit ? { mapping: hit.mapping, bankName: hit.bankName } : null;
    },
    bankName(headers) {
      const rule = formats.find(
        (f) => f.asBankRule && [f.mapping.dateColumn, f.mapping.descriptionColumn].every((c) => headers.includes(c))
      );
      return rule?.bankName ?? UNKNOWN_BANK;
    },
    remember(format) {
      const i = formats.findIndex((f) => signature(f.headers) === signature(format.headers));
      if (i >= 0) formats[i] = format;
      else formats.unshift(format);
    },
  };
}
