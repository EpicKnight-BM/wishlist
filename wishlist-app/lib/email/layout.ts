export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface Layout {
  heading: string;
  /** Already escaped */
  bodyHtml: string;
  button: { label: string; url: string };
  footer: { text: string; label: string; url: string };
}

/** Inline styles only: many email apps ignore anything else. */
export function emailHtml({ heading, bodyHtml, button, footer }: Layout): string {
  return `
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:#ffffff">
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#374151;font-size:16px;line-height:1.5">
  <div style="font-size:40px;text-align:center">&#127873;</div>
  <h1 style="font-size:22px;font-weight:700;color:#111827;text-align:center;margin:16px 0 24px">${escapeHtml(heading)}</h1>
  ${bodyHtml}
  <div style="text-align:center;margin:28px 0">
    <a href="${escapeHtml(button.url)}" style="display:inline-block;background:#4338ca;color:#ffffff;text-decoration:none;font-weight:600;padding:14px 28px;border-radius:12px">${escapeHtml(button.label)}</a>
  </div>
  <p style="font-size:13px;color:#6b7280;text-align:center;margin:0">
    ${escapeHtml(footer.text)}
    <a href="${escapeHtml(footer.url)}" style="color:#6b7280">${escapeHtml(footer.label)}</a>
  </p>
</div>
</body>
</html>`.trim();
}
