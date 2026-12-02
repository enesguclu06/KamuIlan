import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthorized } from '@/lib/server/admin-auth';
import { filterActionableConditions } from '@/lib/announcement-filters';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL_NAME || 'gemini-2.5-flash';

export async function POST(req: NextRequest) {
  if (!isAdminAuthorized(req)) {
    return NextResponse.json({ error: 'Yetkisiz erişim. Yönetici girişi gereklidir.' }, { status: 401 });
  }
  try {
    const body = await req.json();
    const { rawText } = body;

    if (!rawText || rawText.length < 20) {
      return NextResponse.json(
        { error: 'Lütfen analiz edilecek geçerli bir ilan metni yapıştırın (en az 20 karakter).' },
        { status: 400 }
      );
    }

    if (!GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY tanımlı olmadığı için otomatik metin ayrıştırma yapılamıyor (sahte şablon üretilmedi).' },
        { status: 503 }
      );
    }

    const systemPrompt = `
Sen Türkiye'deki Kamu Personeli Alım İlanlarını analiz eden uzman bir veri mühendisisin.
Metni analiz et ve aşağıdaki JSON şemasına BİREBİR uyan geçerli bir JSON döndür. Hiçbir markdown tırnağı (codeblock) ekleme, sadece saf JSON döndür.

Önemli Kurallar:
- İlan Prof. Dr., Doç. Dr., Dr. Öğr. Üyesi (Tıpta Uzmanlık, Doçentlik, Doktora) gibi ÖĞRETİM ÜYESİ ilanıysa veya personel alımı değilse {"error": "Öğretim Üyesi / personel dışı ilan"} döndür.
- Eğer tek bir kadro birden fazla öğrenim düzeyine ve KPSS türüne açıksa (örneğin 'Ortaöğretim veya Önlisans mezunu - KPSSP94 / KPSSP93'), bunu her öğrenim düzeyi + KPSS çifti için ayrı pozisyon olarak döndür.
- Yalnızca metinde açıkça 'herhangi bir lisans/önlisans/ortaöğretim programından mezun' yazıyorsa is_any_department=true yap; belirli bölüm/fakülte yazıyorsa allowed_departments içine yaz ve is_any_department=false tut.
- special_conditions içine ASLA 'Arşiv araştırması olumlu olmak', 'Güvenlik soruşturması olumlu olmak', '657 sayılı Kanun 48. madde', 'Türk vatandaşı olmak', 'Kamu haklarından mahrum olmamak' gibi standart prosedür/sonuç ifadelerini ekleme!
- KPSS yoksa kpss_type: "KPSS_YOK", min_kpss_score: 0 kullan.

Şema:
{
  "institution": "Kurum Adı",
  "title": "İlan Başlığı",
  "deadline": "YYYY-MM-DDTHH:MM:SS",
  "application_method": "Başvuru adresi / yöntemi",
  "raw_summary": "İlanın 2-3 cümlelik net özeti",
  "positions": [
    {
      "title": "Kadro Ünvanı",
      "quota": 1,
      "education_level": "LISE" | "ONLISANS" | "LISANS" | "YUKSEK_LISANS",
      "kpss_type": "KPSSP3" | "KPSSP93" | "KPSSP94" | "KPSS_YOK",
      "min_kpss_score": 60.0,
      "min_ales_score": null,
      "ales_type": null,
      "allowed_departments": ["Bölüm 1", "Bölüm 2"],
      "is_any_department": false,
      "min_yds_level": "YOK" | "E" | "D" | "C" | "B" | "A",
      "max_age": 35,
      "gender_requirement": "HEPSI" | "ERKEK" | "KADIN",
      "cities": ["ANKARA"],
      "special_conditions": ["Sadece somut ek belge/tecrübe/ehliyet şartı"],
      "exam_type": "MULAKAT" | "KPSS_PUAN_USTUNLUGU" | "UYGULAMALI" | "KURUM_SINAVI"
    }
  ]
}
`;

    const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
    const response = await fetch(geminiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: `${systemPrompt}\n\nİLAN METNİ:\n${rawText.slice(0, 40000)}` }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('Gemini API hatası:', errText);
      return NextResponse.json(
        { error: 'Gemini API yanıt vermedi; yanlış kadro oluşturmamak için işlem durduruldu.' },
        { status: 502 }
      );
    }

    const result = await response.json();
    const candidateText = result.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!candidateText) {
      return NextResponse.json(
        { error: 'Gemini boş yanıt döndürdü, ilan metnini kontrol edin.' },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(candidateText);
    if (parsed?.error || !Array.isArray(parsed?.positions) || parsed.positions.length === 0) {
      return NextResponse.json(
        { error: parsed?.error || 'Bu metinde geçerli memur/personel kadrosu tespit edilemedi.' },
        { status: 422 }
      );
    }

    parsed.positions = parsed.positions.map((pos: any) => ({
      ...pos,
      special_conditions: filterActionableConditions(pos.special_conditions),
    }));

    return NextResponse.json({ success: true, data: parsed, engine: 'gemini' });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Ayrıştırma hatası' }, { status: 500 });
  }
}
