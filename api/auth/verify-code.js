import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { connectDB } from '../_lib/db.js';
import { User } from '../_lib/models.js';

const ALLOWED_ORIGIN = 'https://www.checkyourwrite.com';
const MAX_ATTEMPTS = 5; // kod basina en fazla yanlis deneme

// Hos geldin maili (webhook ile ayni Gmail yapisi). EMAIL_USER / EMAIL_PASS .env'de olmali.
const mailer = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
});

async function sendWelcomeEmail(email) {
  if (!email) return;
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.warn('EMAIL_USER/EMAIL_PASS tanimli degil -> hos geldin maili atlandi');
    return;
  }
  const html = `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;background:#f4f6fb;padding:28px 12px;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e9f0;">
      <div style="background:linear-gradient(135deg,#0A0E17,#111c2e);padding:24px 28px;">
        <div style="font-family:'Courier New',monospace;font-size:17px;font-weight:700;color:#ffffff;">check<span style="color:#34D399;">yourwrite</span></div>
      </div>
      <div style="padding:28px;">
        <h1 style="font-size:21px;margin:0 0 10px;color:#0A0E17;">Hoş geldin! 🇩🇪</h1>
        <p style="font-size:15px;line-height:1.6;color:#44506a;margin:0 0 22px;">
          CheckYourWrite'a kaydoldun — artık Almanca metinlerini saniyeler içinde düzeltebilirsin. Başlamak için:
        </p>
        <div style="border:1px solid #e6e9f0;border-radius:12px;padding:16px 18px;margin-bottom:12px;">
          <div style="font-size:15px;font-weight:700;color:#0A0E17;margin-bottom:3px;">✍️ Metin Düzeltici</div>
          <div style="font-size:13.5px;color:#64708a;">Almanca yaz, gramer/yazım/noktalama hatalarını anında gör. <a href="https://www.checkyourwrite.com" style="color:#10B981;text-decoration:none;font-weight:600;">Aç →</a></div>
        </div>
        <div style="border:1px solid #e6e9f0;border-radius:12px;padding:16px 18px;margin-bottom:12px;">
          <div style="font-size:15px;font-weight:700;color:#0A0E17;margin-bottom:3px;">🎰 Çeviri Oyunu</div>
          <div style="font-size:13.5px;color:#64708a;">Türkçe cümleyi Almancaya çevir, puan topla, seri yap. <a href="https://www.checkyourwrite.com/game" style="color:#10B981;text-decoration:none;font-weight:600;">Oyna →</a></div>
        </div>
        <div style="border:1px solid #e6e9f0;border-radius:12px;padding:16px 18px;margin-bottom:24px;">
          <div style="font-size:15px;font-weight:700;color:#0A0E17;margin-bottom:3px;">📚 Ücretsiz Rehberler</div>
          <div style="font-size:13.5px;color:#64708a;">Vize, üniversite, YKS, Ausbildung PDF'leri. <a href="https://www.checkyourwrite.com/kaynaklar" style="color:#10B981;text-decoration:none;font-weight:600;">İncele →</a></div>
        </div>
        <a href="https://www.checkyourwrite.com" style="display:inline-block;background:#10B981;color:#04221A;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:11px;font-size:15px;">✍️ Düzeltmeye başla →</a>
        <p style="font-size:13px;color:#8b94ab;margin:26px 0 0;line-height:1.6;">İyi çalışmalar,<br>Yusuf · @deutschlandyusuf</p>
      </div>
    </div>
  </div>`;
  await mailer.sendMail({
    from: `checkyourwrite <${process.env.EMAIL_USER}>`,
    to: email,
    subject: 'Hoş geldin! Almancanı düzeltmeye hazırız 🇩🇪',
    html,
  });
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'POST');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });

  const { email, code } = req.body || {};

  if (!email || !code) {
    return res.status(400).json({ success: false, message: 'Email ve kod gerekli' });
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    await connectDB();

    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(404).json({ success: false, message: 'Bu email ile kayıtlı hesap bulunamadı. Önce kod iste.' });
    }

    if (!user.verification_token) {
      return res.status(400).json({ success: false, expired: true, message: 'Geçerli bir kod yok. Lütfen yeni kod iste.' });
    }

    // ── Brute-force korumasi ──
    // Deneme hakkini kodu karsilastirmadan ONCE ve atomik olarak dusuruyoruz.
    // Boylece paralel gelen yuzlerce istek bile MAX_ATTEMPTS sinirini asamaz.
    // Eski kayitlarda alan hic yok; $exists:false o durumu da kapsar.
    const counted = await User.findOneAndUpdate(
      {
        _id: user._id,
        verification_token: user.verification_token,
        $or: [
          { verification_attempts: { $lt: MAX_ATTEMPTS } },
          { verification_attempts: { $exists: false } },
        ],
      },
      { $inc: { verification_attempts: 1 } },
      { new: true }
    );

    if (!counted) {
      await User.updateOne(
        { _id: user._id, verification_token: user.verification_token },
        { $set: { verification_token: null, verification_token_expires: null } }
      );
      return res.status(429).json({ success: false, message: 'Çok fazla yanlış deneme. Lütfen yeni kod iste.' });
    }

    if (!user.verification_token_expires || new Date() > user.verification_token_expires) {
      return res.status(400).json({ success: false, expired: true, message: 'Kodun süresi doldu. Lütfen yeni kod iste.' });
    }

    if (user.verification_token !== String(code)) {
      if (counted.verification_attempts >= MAX_ATTEMPTS) {
        await User.updateOne(
          { _id: user._id, verification_token: user.verification_token },
          { $set: { verification_token: null, verification_token_expires: null } }
        );
        return res.status(429).json({ success: false, message: 'Çok fazla yanlış deneme. Lütfen yeni kod iste.' });
      }
      return res.status(400).json({ success: false, message: 'Kod yanlış, tekrar dene.' });
    }

    // Hesap ilk kez aktifleşiyor mu? (hoş geldin maili yalnızca ilk doğrulamada)
    const isFirstVerification = !user.is_verified;

    user.is_verified = true;
    user.verification_token = null;
    user.verification_token_expires = null;
    user.verification_attempts = 0;
    user.last_login = new Date();
    await user.save();

    // İlk doğrulamada hoş geldin maili — login'i ASLA bozmaz (hata sessizce yutulur).
    if (isFirstVerification) {
      try { await sendWelcomeEmail(user.email); }
      catch (e) { console.error('hos geldin maili hatasi:', e?.message); }
    }

    if (!process.env.JWT_SECRET) {
      console.error('JWT_SECRET tanimli degil.');
      return res.status(500).json({ success: false, message: 'Sunucu hatası, lütfen tekrar dene.' });
    }

    const token = jwt.sign(
      { userId: user._id.toString(), email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    return res.status(200).json({
      success: true,
      token,
      plan: user.subscription_plan,
      message: 'Doğrulama başarılı',
    });
  } catch (error) {
    console.error('verify-code hatasi:', error);
    return res.status(500).json({ success: false, message: 'Sunucu hatası, lütfen tekrar dene.' });
  }
}
