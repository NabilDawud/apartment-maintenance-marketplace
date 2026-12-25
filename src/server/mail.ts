import { createTranslator } from "next-intl";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

/**
 * Whether this installation can send mail. It also needs its own public address: without one, a link in a mail
 * would lead wherever the request says it came from.
 */
export const canSendMail = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM && process.env.BETTER_AUTH_URL);

/** Sends a mail through Resend. When that fails, the log says why, without naming the person. */
async function send(mail: { to: string; subject: string; text: string; html: string }) {
  try {
    const response = await fetch(`${process.env.RESEND_BASE_URL || "https://api.resend.com"}/emails`, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json", "user-agent": "siyana" },
      body: JSON.stringify({ from: process.env.MAIL_FROM, ...mail }),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return;
    const { name } = (await response.json().catch(() => ({}))) as { name?: string };
    console.error(`A mail was not sent. Resend answered ${response.status} ${name ?? ""}`);
  } catch (error) {
    console.error(`A mail was not sent. Resend did not answer: ${error instanceof Error ? error.name : "unknown"}`);
  }
}

/**
 * The link to a new password. The mail does not greet the person by name: whoever registers with an address
 * chooses that name, and could use it to write to somebody else in our name.
 */
export async function sendResetLink(to: string, locale: "ar" | "en", token: string) {
  const t = createTranslator({ locale, messages: locale === "ar" ? (ar as typeof en) : en, namespace: "mail" });
  const brand = locale === "ar" ? ar.brand.name : en.brand.name;
  const link = `${process.env.BETTER_AUTH_URL}/${locale}/reset-password/${token}`;
  const [direction, start] = locale === "ar" ? ["rtl", "right"] : ["ltr", "left"];
  const pane = `<td width="9" height="11" bgcolor="#ffb938" style="border:2px solid #10243a;font-size:0;line-height:0">&nbsp;</td>`;

  await send({
    to,
    subject: t("resetSubject", { brand }),
    text: [t("resetWhy", { brand }), link, t("resetOnce"), t("resetNotYou")].join("\n\n"),
    // Mail programs only understand old HTML: tables, and styles on each element.
    html: `<!doctype html>
<html lang="${locale}" dir="${direction}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t("resetSubject", { brand })}</title></head>
<body style="margin:0;background:#edf1f2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${direction}" bgcolor="#edf1f2"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:Tahoma,Arial,sans-serif;font-size:16px;line-height:1.75;color:#10243a;text-align:${start}">
<tr><td style="padding:0 4px 20px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td><table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>${pane}${pane}</tr><tr>${pane}${pane}</tr></table></td>
<td style="padding:0 10px;font-size:24px;font-weight:bold;line-height:1">${brand}</td>
</tr></table>
</td></tr>
<tr><td bgcolor="#ffffff" style="padding:28px;border-radius:8px">
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.35">${t("resetTitle")}</h1>
<p style="margin:0 0 24px">${t("resetWhy", { brand })}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#17518a" style="border-radius:6px"><a href="${link}" style="display:inline-block;padding:12px 24px;font-weight:bold;color:#ffffff;text-decoration:none">${t("resetTitle")}</a></td></tr></table>
<p style="margin:24px 0 0">${t("resetOnce")}</p>
<p style="margin:12px 0 0;color:#4b6072">${t("resetNotYou")}</p>
</td></tr>
<tr><td style="padding:20px 4px;font-size:14px;color:#4b6072">${t("resetByHand")}<br><a href="${link}" dir="ltr" style="color:#17518a;word-break:break-all">${link}</a></td></tr>
</table>
</td></tr></table>
</body>
</html>`,
  });
}
