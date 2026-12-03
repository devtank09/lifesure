import nodemailer from 'nodemailer';

/** SMTP mailer: Mailpit locally / on the VM, or any SMTP provider (docs/DEPLOYMENT_AZURE.md §6). */
export function createMailer(config) {
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    ...(config.SMTP_USER && { auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } }),
  });
  return {
    send: ({ to, subject, text, html }) => transport.sendMail({ from: config.MAIL_FROM, to, subject, text, html }),
  };
}

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Simple branded HTML email. */
export function emailHtml({ name, subject, body, url }) {
  return `<!doctype html><html><body style="font-family:Segoe UI,Arial,sans-serif;background:#f5f7f8;padding:24px;color:#222">
<div style="max-width:560px;margin:auto;background:#fff;border-radius:10px;padding:24px;border:1px solid #e3e7e8">
<div style="color:#0b6e75;font-weight:800;font-size:20px;margin-bottom:16px">LifeSure</div>
<h2 style="font-size:18px;margin:0 0 12px">${escape(subject)}</h2>
${name ? `<p>Hi ${escape(name)},</p>` : ''}
<p style="line-height:1.5">${escape(body)}</p>
${url ? `<p><a href="${escape(url)}" style="display:inline-block;background:#0b6e75;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Open in LifeSure</a></p>` : ''}
<p style="font-size:12px;color:#888;margin-top:24px">LifeSure is a learning project. No real policies or payments.</p>
</div></body></html>`;
}
