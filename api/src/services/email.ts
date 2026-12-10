import { Resend } from "resend";
import { config } from "../config.js";
import { logger } from "../lib/logger.js";

let resend: Resend | null = null;

const shell = (title: string, body: string, cta?: { href: string; label: string }) => `
<div style="background:#FAF8F2;padding:32px 0;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#29251F">
  <div style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #EAE3D8;border-radius:14px;padding:32px">
    <p style="margin:0 0 24px;font-size:20px;font-weight:600;letter-spacing:-0.01em">Parse<span style="color:#F26A32">IQ</span></p>
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:600">${title}</h1>
    <div style="font-size:14px;line-height:22px;color:#29251F">${body}</div>
    ${
      cta
        ? `<a href="${cta.href}" style="display:inline-block;margin-top:24px;background:#F26A32;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-size:14px;font-weight:500">${cta.label}</a>`
        : ""
    }
    <p style="margin:28px 0 0;font-size:12px;color:#81796F">Your documents. Decoded intelligently.</p>
  </div>
</div>`;

/**
 * Sends mail through Resend. Without a key the message is logged instead, so
 * password reset still works end to end in development.
 */
async function send(to: string, subject: string, html: string, preview: string) {
  if (!config.resend.enabled) {
    logger.warn({ to, subject, preview }, "RESEND_API_KEY not set — email logged, not sent");
    return { sent: false };
  }
  resend ??= new Resend(config.resend.apiKey);
  const { error } = await resend.emails.send({
    from: config.resend.from,
    to,
    subject,
    html,
  });
  if (error) {
    logger.error({ err: error, to }, "email send failed");
    return { sent: false };
  }
  return { sent: true };
}

export function sendPasswordReset(to: string, name: string, link: string) {
  return send(
    to,
    "Reset your ParseIQ password",
    shell(
      "Reset your password",
      `<p style="margin:0">Hi ${name}, use the button below to choose a new password. The link works once and expires in 60 minutes.</p>
       <p style="margin:16px 0 0;color:#81796F">If you did not ask for this, you can ignore this email.</p>`,
      { href: link, label: "Choose a new password" },
    ),
    link,
  );
}

export function sendWelcome(to: string, name: string) {
  return send(
    to,
    "Welcome to ParseIQ",
    shell(
      `Welcome, ${name}`,
      `<p style="margin:0">Your workspace is ready. Upload a PDF, Word file or Markdown note and ParseIQ will extract the text, make it searchable and summarize it for you.</p>`,
      { href: `${config.clientOrigins[0]}/dashboard`, label: "Open your workspace" },
    ),
    "welcome",
  );
}
