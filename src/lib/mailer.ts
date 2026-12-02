import nodemailer from "nodemailer";
import type { SentMessageInfo } from "nodemailer";

function parseEnvBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
  if (normalized === "false" || normalized === "0" || normalized === "no") return false;
  return defaultValue;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createMailTransport() {
  const host = process.env.MAIL_SERVER;
  if (!host) {
    throw new Error("MAIL_SERVER no está configurado en las variables de entorno.");
  }

  const parsedPort = Number.parseInt(process.env.MAIL_PORT || "587", 10);
  const port = Number.isFinite(parsedPort) ? parsedPort : 587;
  const username = process.env.MAIL_USERNAME;
  const password = process.env.MAIL_PASSWORD;
  const sslTls = parseEnvBoolean(process.env.MAIL_SSL_TLS, false);
  const starttls = parseEnvBoolean(process.env.MAIL_STARTTLS, true);

  return nodemailer.createTransport({
    host,
    port,
    secure: sslTls,
    requireTLS: !sslTls && starttls,
    auth: username
      ? {
          user: username,
          pass: password || "",
        }
      : undefined,
  });
}

/**
 * Verifies connectivity and authentication against the configured SMTP server.
 */
export async function verifyMailTransport(): Promise<boolean> {
  const transporter = createMailTransport();
  await transporter.verify();
  return true;
}

export interface SendPasswordResetEmailParams {
  to: string;
  userName?: string | null;
  resetUrl: string;
}

/**
 * Sends a password reset link email via the configured SMTP transport.
 */
export async function sendPasswordResetEmail({
  to,
  userName,
  resetUrl,
}: SendPasswordResetEmailParams): Promise<SentMessageInfo> {
  const transporter = createMailTransport();
  const from = process.env.MAIL_FROM || process.env.MAIL_USERNAME;
  if (!from) {
    throw new Error("MAIL_FROM o MAIL_USERNAME debe estar configurado.");
  }

  const displayName = userName?.trim() ? escapeHtml(userName.trim()) : "usuario";
  const safeResetUrl = escapeHtml(resetUrl);
  const subject = "Restablecer contraseña — CRM de la Vida";

  const text = [
    `Hola ${userName?.trim() || "usuario"},`,
    "",
    "Recibimos una solicitud para restablecer la contraseña de tu cuenta en CRM de la Vida.",
    "Abre el siguiente enlace para definir una nueva contraseña (válido durante 60 minutos):",
    "",
    resetUrl,
    "",
    "Si no solicitaste este cambio, puedes ignorar este correo de forma segura.",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${subject}</title>
</head>
<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:0;">
    <tr>
      <td style="padding:24px 28px;border-bottom:1px solid #e2e8f0;background-color:#ffffff;">
        <div style="font-size:18px;font-weight:900;letter-spacing:-0.02em;color:#4f46e5;">CRM VIDA</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 16px 0;font-size:20px;font-weight:700;color:#0f172a;">Restablecer tu contraseña</h1>
        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#334155;">
          Hola <strong>${displayName}</strong>,
        </p>
        <p style="margin:0 0 22px 0;font-size:15px;line-height:1.6;color:#334155;">
          Recibimos una solicitud para restablecer la contraseña de tu cuenta en <strong>CRM de la Vida</strong>. Haz clic en el siguiente botón para elegir una nueva contraseña:
        </p>
        <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 22px 0;">
          <tr>
            <td style="background-color:#4f46e5;border-radius:0;">
              <a href="${safeResetUrl}" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:0;">
                Restablecer contraseña
              </a>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 10px 0;font-size:13px;line-height:1.5;color:#475569;">
          Este enlace expirará en <strong>60 minutos</strong> y solo puede usarse una vez.
        </p>
        <p style="margin:0 0 8px 0;font-size:12px;line-height:1.5;color:#64748b;">
          Si el botón no funciona, copia y pega este enlace en tu navegador:
        </p>
        <p style="margin:0 0 20px 0;font-size:12px;line-height:1.5;color:#4f46e5;word-break:break-all;">
          <a href="${safeResetUrl}" style="color:#4f46e5;">${safeResetUrl}</a>
        </p>
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
        <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
          Si no solicitaste este restablecimiento, puedes ignorar este mensaje. Tu contraseña actual seguirá funcionando sin cambios.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return transporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
  });
}
