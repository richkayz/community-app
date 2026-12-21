import nodemailer, { type SendMailOptions, type Transporter } from "nodemailer";
import type { AuthDeliveryProvider, DeliveryStatus, PasswordResetDeliveryMessage, VerificationDeliveryMessage } from "./auth.delivery.js";

export interface SmtpDeliveryConfig {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  fromAddress: string;
  fromName: string;
  publicAppUrl: string;
}

type MailTransport = Pick<Transporter, "sendMail">;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

function deliveryLink(baseUrl: string, path: string, token: string): string {
  const link = new URL(path, `${baseUrl.replace(/\/+$/, "")}/`);
  link.searchParams.set("token", token);
  return link.toString();
}

function actionEmail(input: {
  heading: string;
  intro: string;
  action: string;
  link: string;
  expiry: string;
  ignore: string;
}): Pick<SendMailOptions, "subject" | "text" | "html"> {
  const link = escapeHtml(input.link);
  const heading = escapeHtml(input.heading);
  const intro = escapeHtml(input.intro);
  const action = escapeHtml(input.action);
  const expiry = escapeHtml(input.expiry);
  const ignore = escapeHtml(input.ignore);
  return {
    subject: input.heading,
    text: `${input.intro}\n\n${input.action}: ${input.link}\n\n${input.expiry}\n${input.ignore}`,
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f7f5fc;font-family:Arial,sans-serif;color:#20213a"><main style="max-width:560px;margin:32px auto;padding:32px;background:#fff;border:1px solid #e9e3f7;border-radius:18px"><p style="margin:0 0 10px;color:#6845c8;font-size:13px;font-weight:700">CommunityLink</p><h1 style="margin:0 0 16px;font-size:24px">${heading}</h1><p style="font-size:15px;line-height:1.6">${intro}</p><p style="margin:24px 0"><a href="${link}" style="display:inline-block;padding:13px 20px;border-radius:10px;background:#6c45d9;color:#fff;text-decoration:none;font-weight:700">${action}</a></p><p style="font-size:13px;line-height:1.6;color:#615b75">${expiry}</p><p style="font-size:12px;line-height:1.5;color:#777187">${ignore}</p><p style="margin-top:28px;color:#777187;font-size:12px">Connect · Support · Grow Together</p></main></body></html>`,
  };
}

export function createSmtpAuthDeliveryProvider(config: SmtpDeliveryConfig, transport?: MailTransport): AuthDeliveryProvider {
  const mailer = transport ?? createSmtpTransport(config);
  const from = { name: config.fromName, address: config.fromAddress };

  async function send(recipient: string, content: Pick<SendMailOptions, "subject" | "text" | "html">): Promise<DeliveryStatus> {
    await mailer.sendMail({ from, to: recipient, ...content });
    return "sent";
  }

  return {
    async sendEmailVerification(message: VerificationDeliveryMessage) {
      const link = deliveryLink(config.publicAppUrl, "/verify/email", message.token);
      return send(message.recipient, actionEmail({
        heading: "Verify your CommunityLink email",
        intro: "Confirm this email address to finish setting up your CommunityLink account.",
        action: "Verify email address",
        link,
        expiry: `This link expires ${message.expiresAt.toUTCString()}.`,
        ignore: "If you did not create this account, you can ignore this message.",
      }));
    },
    async sendPasswordResetEmail(message: PasswordResetDeliveryMessage) {
      const link = deliveryLink(config.publicAppUrl, "/reset-password", message.token);
      return send(message.recipient, actionEmail({
        heading: "Reset your CommunityLink password",
        intro: "A password reset was requested for your CommunityLink account.",
        action: "Choose a new password",
        link,
        expiry: `This single-use link expires ${message.expiresAt.toUTCString()}.`,
        ignore: "If you did not request a reset, ignore this message. Your password will not change.",
      }));
    },
    async sendPhoneVerification() { return "not_configured"; },
    async sendPasswordResetPhone() { return "not_configured"; },
  };
}

function createSmtpTransport(config: Pick<SmtpDeliveryConfig, "host" | "port" | "secure" | "username" | "password">) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: !config.secure,
    auth: { user: config.username, pass: config.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    tls: { minVersion: "TLSv1.2" },
  });
}

export async function verifySmtpAuthDeliveryConfig(config: Pick<SmtpDeliveryConfig, "host" | "port" | "secure" | "username" | "password">): Promise<void> {
  const mailer = createSmtpTransport(config);
  try {
    await mailer.verify();
  } finally {
    mailer.close();
  }
}
