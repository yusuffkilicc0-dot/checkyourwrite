import { connectDB } from './_lib/db.js';
import { verifyAuth } from './_lib/auth.js';
import { hit, hashKey } from './_lib/rateLimit.js';

/* Mündlich Pratik — ses→yazı (Whisper).
   Konuşurken canlı önizleme ücretsiz tarayıcı tanımasıyla yapılır; kayıt durunca
   ses buraya gelir ve Whisper aksanlı Almancayı doğru metne çevirir.
   OPENAI_API_KEY yoksa { disabled:true } döner → istemci tarayıcı metnine düşer.
   Kota (AI değerlendirme hakkı) oral-feedback'te düşer; burada sadece abuse limiti var. */

const ALLOWED_ORIGIN = 'https://www.checkyourwrite.com';

// Ses base64 olarak geldiği için gövde limitini yükselt.
export const config = { api: { bodyParser: { sizeLimit: '16mb' } } };

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'POST');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const origin = req.headers.origin || '';
  if (origin && origin !== ALLOWED_ORIGIN) return res.status(403).json({ error: 'Erisim reddedildi.' });

  const auth = verifyAuth(req);
  if (!auth) return res.status(401).json({ error: 'Giriş gerekli.' });

  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(503).json({ error: 'Transkripsiyon şu an kapalı.', disabled: true });

  const { audio, mime } = req.body || {};
  if (!audio || typeof audio !== 'string') return res.status(400).json({ error: 'Ses verisi yok.' });

  // ── Abuse koruması: kullanıcı başına günde 80 transkripsiyon ──
  try {
    await connectDB();
    const ok = await hit('transcribe:' + hashKey(auth.userId), 80, 86400);
    if (!ok) return res.status(429).json({ error: 'Günlük transkripsiyon sınırına ulaşıldı.' });
  } catch (e) {
    // Limit kontrolü patlarsa transkripsiyonu engelleme; sadece logla.
    console.error('transcribe rate-limit hatasi:', e?.message);
  }

  let buf;
  try {
    buf = Buffer.from(audio, 'base64');
  } catch (e) {
    return res.status(400).json({ error: 'Ses verisi çözülemedi.' });
  }
  if (buf.length < 1200) return res.status(400).json({ error: 'Kayıt çok kısa.' });
  if (buf.length > 16 * 1024 * 1024) return res.status(413).json({ error: 'Kayıt çok uzun.' });

  try {
    const form = new FormData();
    form.append('file', new Blob([buf], { type: mime || 'audio/webm' }), 'audio.webm');
    form.append('model', 'whisper-1');
    form.append('language', 'de');
    form.append('temperature', '0');

    const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key },
      body: form,
    });

    if (!r.ok) {
      const detail = await r.text().catch(() => '');
      console.error('whisper hatasi:', r.status, detail.slice(0, 200));
      return res.status(502).json({ error: 'Transkripsiyon başarısız, tarayıcı metni kullanılacak.' });
    }

    const data = await r.json();
    return res.status(200).json({ success: true, text: (data.text || '').trim() });
  } catch (e) {
    console.error('transcribe hatasi:', e?.message);
    return res.status(500).json({ error: 'Sunucu hatası.' });
  }
}
