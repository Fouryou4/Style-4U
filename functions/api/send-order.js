const ORDER_TO = "azmi22husni@gmail.com";

const PRODUCTS = {
  "brush-icon": { name: "Brush Icon Tee", price: 149000 },
  "classic-gold": { name: "Classic Gold Logo Tee", price: 149000 },
  "robot-mascot": { name: "Robot Mascot Tee", price: 169000 },
  "mono-character": { name: "Mono Character Tee", price: 159000 },
  "back-geometry": { name: "Back Geometry Tee", price: 159000 },
  "goggle-logo": { name: "Goggle Logo Tee", price: 159000 },
  "yellow-patch": { name: "Yellow Patch Tee", price: 149000 },
  "back-4u": { name: "Back 4U Tee", price: 159000 },
  "stay-true": { name: "Stay True Tee", price: 169000 },
};
const SIZES = new Set(["S", "M", "L", "XL"]);
const MAX_BODY_BYTES = 12_000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function formatIDR(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency", currency: "IDR", maximumFractionDigits: 0,
  }).format(value);
}

async function sendOrder({ request, env }) {
  const origin = request.headers.get("Origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    return json({ error: "Permintaan tidak valid." }, 403);
  }

  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > MAX_BODY_BYTES) return json({ error: "Data terlalu besar." }, 413);

  if (!env.RESEND_API_KEY || !env.ORDER_FROM) {
    console.error("Cloudflare Pages is missing RESEND_API_KEY or ORDER_FROM.");
    return json({ error: "Pengiriman email belum dikonfigurasi." }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Format data tidak valid." }, 400);
  }

  // Honeypot sederhana untuk mengabaikan kiriman bot otomatis.
  if (typeof body.website === "string" && body.website.trim()) return json({ ok: true });
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 20) {
    return json({ error: "Daftar produk tidak valid." }, 400);
  }

  const items = [];
  for (const item of body.items) {
    if (!item || typeof item !== "object") return json({ error: "Item tidak valid." }, 400);
    const product = Object.hasOwn(PRODUCTS, item.productId) ? PRODUCTS[item.productId] : null;
    const quantity = item.quantity;
    if (!product || !SIZES.has(item.size) || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      return json({ error: "Produk, size, atau jumlah tidak valid." }, 400);
    }
    items.push({ ...product, size: item.size, quantity, lineTotal: product.price * quantity });
  }

  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const orderNumber = `FY-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const rows = items.map((item) => `
    <tr>
      <td style="padding:10px;border-bottom:1px solid #e5e5e5">${escapeHtml(item.name)}</td>
      <td style="padding:10px;border-bottom:1px solid #e5e5e5;text-align:center">${item.size}</td>
      <td style="padding:10px;border-bottom:1px solid #e5e5e5;text-align:center">${item.quantity}</td>
      <td style="padding:10px;border-bottom:1px solid #e5e5e5;text-align:right">${formatIDR(item.lineTotal)}</td>
    </tr>`).join("");
  const textItems = items.map((item) => `- ${item.name} | Size ${item.size} | ${item.quantity} pcs | ${formatIDR(item.lineTotal)}`).join("\n");
  const date = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "full", timeStyle: "short", timeZone: "Asia/Jakarta",
  }).format(new Date());
  const html = `<!doctype html><html lang="id"><body style="margin:0;background:#f5f5f0;font-family:Arial,sans-serif;color:#171811"><main style="max-width:680px;margin:24px auto;padding:28px;background:#fff;border-radius:12px"><p style="margin:0;color:#786400;font-weight:bold">FOUR YOU</p><h1 style="font-size:22px;margin:8px 0">Ringkasan pesanan baru</h1><p style="color:#555">Nomor: <strong>${orderNumber}</strong><br>Waktu: ${escapeHtml(date)}</p><table style="width:100%;border-collapse:collapse;margin-top:20px"><thead><tr style="background:#f5f3e9"><th style="padding:10px;text-align:left">Produk</th><th style="padding:10px">Size</th><th style="padding:10px">Jumlah</th><th style="padding:10px;text-align:right">Subtotal</th></tr></thead><tbody>${rows}</tbody></table><p style="text-align:right;font-size:18px"><strong>Total produk: ${formatIDR(subtotal)}</strong></p><p style="color:#666;font-size:13px">Ongkir, stok, dan pembayaran perlu dikonfirmasi melalui WhatsApp dengan pelanggan.</p></main></body></html>`;

  const result = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.ORDER_FROM,
      to: [ORDER_TO],
      subject: `Pesanan FOUR YOU ${orderNumber}`,
      html,
      text: `FOUR YOU — Ringkasan pesanan baru\nNomor: ${orderNumber}\nWaktu: ${date}\n\n${textItems}\n\nTotal produk: ${formatIDR(subtotal)}\n\nHubungi pelanggan melalui WhatsApp untuk konfirmasi.`,
    }),
  });

  if (!result.ok) {
    console.error("Resend email request failed with status:", result.status);
    return json({ error: "Email pesanan gagal dikirim." }, 502);
  }

  return json({ ok: true, orderNumber });
}

export function onRequest(context) {
  if (context.request.method !== "POST") {
    return json({ error: "Method tidak didukung." }, 405);
  }
  return sendOrder(context);
}

