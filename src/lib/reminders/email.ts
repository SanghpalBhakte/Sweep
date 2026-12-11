// Server only (escapeHtml lives beside nodemailer). The words come from
// reminderText, so an email says exactly what the phone notification says.
import { escapeHtml } from '@/lib/services/emailService';
import { reminderText, type DueReminder } from './schedule';

/** Sweep's email frame: cream card with the wordmark on top. */
export function emailShell(innerHtml: string): string {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 540px; margin: 0 auto; padding: 24px; color: #24201E; background: #F6F1E8; border-radius: 12px; border: 1px solid #D8CFC4;">
      <div style="margin-bottom: 16px; font-size: 14px; font-weight: 700; color: #5B294A; letter-spacing: -0.01em;">SWEEP</div>
      ${innerHtml}
    </div>`;
}

export function reminderEmail(r: DueReminder, price: string): { subject: string; html: string } {
  const { title, body } = reminderText(r, price);
  const row = (label: string, value: string, mono = false) => `
        <tr>
          <td style="color: #756D65; padding-bottom: 6px;">${label}</td>
          <td style="font-weight: 600; text-align: right; padding-bottom: 6px;${mono ? ' font-family: monospace;' : ''}">${value}</td>
        </tr>`;
  const cancel = r.sub.cancel_url
    ? `<div style="text-align: center; margin-bottom: 20px;">
        <a href="${escapeHtml(r.sub.cancel_url)}" style="display: inline-block; background: #5B294A; color: #FCF9F3; padding: 10px 20px; border-radius: 6px; font-size: 13px; font-weight: 600; text-decoration: none;">Manage or cancel</a>
      </div>`
    : '';

  const html = emailShell(`
      <h2 style="font-size: 18px; margin: 0 0 12px 0; color: #24201E;">${escapeHtml(title)}</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #756D65; margin: 0 0 20px 0;">${escapeHtml(body)}</p>
      <div style="background: #FCF9F3; padding: 16px; border-radius: 8px; border: 1px solid #D8CFC4; margin-bottom: 24px;">
        <table style="width: 100%; font-size: 13px;">${row('Service:', escapeHtml(r.sub.name))}${row('Amount:', escapeHtml(price), true)}${row('Date:', escapeHtml(r.targetDate))}
        </table>
      </div>
      ${cancel}
      <div style="font-size: 11px; color: #756D65; text-align: center; border-top: 1px solid #D8CFC4; padding-top: 16px;">
        Sent by Sweep because you turned on reminders.
      </div>`);

  return { subject: title, html };
}
