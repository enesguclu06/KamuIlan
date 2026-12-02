import json
import re
from typing import List, Optional, Literal
from pydantic import BaseModel, Field

try:
    from scraper.config import get_gemini_client, GEMINI_MODEL_NAME
    from scraper.matcher import filter_actionable_conditions
except ImportError:
    from config import get_gemini_client, GEMINI_MODEL_NAME
    from matcher import filter_actionable_conditions

# ==============================================================================
# PYDANTIC ŞEMALARI (STRUCTURED OUTPUT)
# ==============================================================================

class ParsedPosition(BaseModel):
    title: str = Field(description="Kadro Ünvanı. Örn: Mühendis (Bilgisayar), Büro Personeli, Koruma ve Güvenlik Görevlisi")
    quota: int = Field(default=1, description="Alınacak kişi sayısı / Kontenjan")
    education_level: Literal["LISE", "ONLISANS", "LISANS", "YUKSEK_LISANS"] = Field(
        description="Gereken asgari veya kesin eğitim seviyesi"
    )
    kpss_type: Literal["KPSSP3", "KPSSP93", "KPSSP94", "KPSS_YOK"] = Field(
        description="KPSS Puan Türü. Lisans için KPSSP3, Önlisans için KPSSP93, Lise için KPSSP94, KPSS istenmiyorsa KPSS_YOK"
    )
    min_kpss_score: float = Field(default=0.0, description="Taban KPSS Puanı (Örn: 60.0, 70.0). Şart yoksa 0.0")
    min_ales_score: Optional[float] = Field(default=None, description="Asgari ALES puanı. İstenmiyorsa null")
    ales_type: Optional[Literal["SAYISAL", "ESIT_AGIRLIK", "SOZEL"]] = Field(
        default=None,
        description="ALES puan türü. İstenmiyorsa null"
    )
    allowed_departments: List[str] = Field(
        default_factory=list,
        description="Başvurabilecek lisans/önlisans/lise bölümlerinin açık listesi (Örn: ['Bilgisayar Mühendisliği', 'Yazılım Mühendisliği'])"
    )
    is_any_department: bool = Field(
        default=False,
        description="YALNIZCA metinde açıkça 'herhangi bir lisans/önlisans/ortaöğretim programından mezun olmak' yazıyorsa true; belirli bölüm/fakülte/anabilim dalı/alan şartı varsa kesinlikle false"
    )
    min_yds_level: Literal["YOK", "E", "D", "C", "B", "A"] = Field(
        default="YOK",
        description="Asgari YDS veya denk yabancı dil seviyesi. İstenmiyorsa YOK"
    )
    max_age: Optional[int] = Field(
        default=None,
        description="Azami yaş sınırı (Örn: 35 yaşını doldurmamış olmak -> 35). Belirtilmemişse null"
    )
    gender_requirement: Literal["HEPSI", "ERKEK", "KADIN"] = Field(
        default="HEPSI",
        description="Cinsiyet şartı belirtilmişse ERKEK veya KADIN, ayrım yoksa HEPSI"
    )
    cities: List[str] = Field(
        default_factory=lambda: ["TÜRKİYE GENELİ"],
        description="Görev yapılacak il/iller. İlan genelse ['TÜRKİYE GENELİ']"
    )
    special_conditions: List[str] = Field(
        default_factory=list,
        description="Sadece adayın başvuru anında taşıması gereken somut özel şartlar (Örn: ['B Sınıfı Ehliyet', 'Silahlı Özel Güvenlik Kartı', 'En az 3 yıl tecrübe']). Arşiv araştırması, güvenlik soruşturması veya 657 md. 48 genel şartlarını ASLA ekleme."
    )
    exam_type: Literal["MULAKAT", "KPSS_PUAN_USTUNLUGU", "UYGULAMALI"] = Field(
        default="MULAKAT",
        description="Yerleştirme yöntemi. Sadece KPSS sıralamasıyla mülakatsız alım ise KPSS_PUAN_USTUNLUGU, sözlü sınav varsa MULAKAT, klavye/fiziksel parkur varsa UYGULAMALI"
    )

class ParsedAnnouncement(BaseModel):
    is_recruitment: bool = Field(
        default=True,
        description="Kamu memur, sözleşmeli personel, işçi, uzman yardımcısı veya ALES'li araştırma/öğretim görevlisi ilanı ise true; Öğretim Üyesi (Prof/Doç/Dr. Öğr. Üyesi/Tıpta Uzmanlık), ihale, tebligat veya yönetmelik ise false"
    )
    institution: str = Field(description="İlanı yayımlayan kamu kurumu, bakanlık veya üniversite adı")
    title: str = Field(description="İlanın genel başlığı")
    deadline: str = Field(description="Son başvuru tarihi ve saati. Format: YYYY-MM-DDTHH:MM:SS veya YYYY-MM-DD")
    application_method: str = Field(
        default="Kariyer Kapısı (https://kariyerkapisi.gov.tr/Ilanlar/UyeIlanlar)",
        description="Başvurunun nereye yapılacağı (Kariyer Kapısı, e-Devlet, Şahsen, Posta vb.)"
    )
    raw_summary: str = Field(description="İlanın 2-3 cümlelik net özeti (Kurum, toplam kontenjan, önemli tarihler)")
    positions: List[ParsedPosition] = Field(
        default_factory=list,
        description="İlanda yer alan her bir farklı kadro/pozisyon/unvan için ayrıntılı şartlar"
    )

# ==============================================================================
# GEMINI AI AYRIŞTIRICI FONKSİYONLARI
# ==============================================================================

SYSTEM_INSTRUCTION = """
Sen Türkiye'deki Kamu Personeli Alım İlanlarını ve Resmî Gazete metinlerini en yüksek doğrulukla analiz eden uzman bir Veri Mühendisisin.
Görevin: Verilen karmaşık, bürokratik Türkçe ilan metnini veya PDF dökümünü dikkatle inceleyerek;
1. İlanı veren Kurumu (Bakanlık, Üniversite, Belediye vb.) tespit etmek,
2. Kesin Son Başvuru Tarihini (Gün-Ay-Yıl) ISO formatında yakalamak,
3. İlan içerisindeki TÜM kadroları (unvan, kontenjan, eğitim düzeyi, KPSS/ALES şartı, istenen bölümler, yaş ve tecrübe şartları) eksiksiz yapılandırılmış JSON olarak çıkarmaktır.

Kesin Kurallar:
- Eğer ilan Prof. Dr., Doç. Dr., Dr. Öğr. Üyesi gibi ÖĞRETİM ÜYESİ (Tıpta Uzmanlık, Doçentlik, Doktora unvanı arayan) veya vakıf üniversitesi 4857 sayılı İş Kanunu kapsamındaki akademik üye ilanıysa is_recruitment=false ve positions=[] döndür.
- Eğer tek bir kadro birden fazla öğrenim düzeyine ve KPSS türüne açıksa (örneğin 'Ortaöğretim veya Önlisans mezunu - KPSSP94 / KPSSP93' ya da 'Önlisans veya Lisans'), bunu HER BİR öğrenim düzeyi + KPSS türü çifti için ayrı kadrolar halinde yaz (örn. biri education_level='LISE', kpss_type='KPSSP94'; diğeri education_level='ONLISANS', kpss_type='KPSSP93') ki Lisans adayları yanlışlıkla Ortaöğretim/Önlisans kadrosuna eşleştirilmesin.
- Eğer ilanda açıkça 'herhangi bir lisans/önlisans/ortaöğretim programından mezun olmak' yazıyorsa is_any_department=true yap; aksi halde fakülte/bölüm/anabilim dalı/program isimlerini allowed_departments listesine ekle ve is_any_department=false tut.
- Lisans için kpss_type='KPSSP3', Önlisans için 'KPSSP93', Ortaöğretim/Lise için 'KPSSP94' kullan; ilanda KPSS şartı yoksa kpss_type='KPSS_YOK' ve min_kpss_score=0.0 ver.
- Asgari KPSS puanı belirtilmemişse 0.0 ver.
- special_conditions içine ASLA 'Arşiv araştırması olumlu olmak', 'Güvenlik soruşturması olumlu olmak', '657 sayılı Kanun 48. madde', 'Türk vatandaşı olmak', 'Kamu haklarından mahrum bulunmamak' gibi genel memuriyet/atama sonrası prosedür ifadelerini koyma! Bunlar başvuru kriteri değildir.
- Asla uydurma veya tahmini veri üretme, sadece metinde açıkça yazan şartları kullan.

ÇIKTI JSON ŞEMASI (Sadece bu şemaya birebir uyan saf JSON nesnesi döndür):
{
  "is_recruitment": true,
  "institution": "Kurum Adı",
  "title": "İlan Başlığı",
  "deadline": "YYYY-MM-DDTHH:MM:SS",
  "application_method": "Başvuru yeri ve URL",
  "raw_summary": "2-3 cümlelik özet",
  "positions": [
    {
      "title": "Kadro Ünvanı",
      "quota": 1,
      "education_level": "LISE | ONLISANS | LISANS | YUKSEK_LISANS",
      "kpss_type": "KPSSP3 | KPSSP93 | KPSSP94 | KPSS_YOK",
      "min_kpss_score": 0.0,
      "min_ales_score": null,
      "ales_type": null,
      "allowed_departments": [],
      "is_any_department": false,
      "min_yds_level": "YOK",
      "max_age": null,
      "gender_requirement": "HEPSI",
      "cities": ["TÜRKİYE GENELİ"],
      "special_conditions": [],
      "exam_type": "MULAKAT"
    }
  ]
}
"""

def prepare_text_for_ai(raw_text: str, max_chars: int = 50000) -> str:
    """
    Çok uzun dökümanlarda token ve kota optimizasyonu sağlar.
    İlan şartları, tablo ve kontenjan bölümlerini koruyarak metni filtreler.
    """
    if len(raw_text) <= max_chars:
        return raw_text

    print(f"[AI PARSER] Metin uzunluğu ({len(raw_text)} karakter) sınırlandırılıyor...")
    
    # İlgili bölümleri yakalamaya çalış
    keywords = ["GENEL ŞARTLAR", "ÖZEL ŞARTLAR", "BAŞVURU ŞARTLARI", "KONTENJAN", "TABLO", "ARANAN NİTELİKLER"]
    important_parts = []
    
    lines = raw_text.split("\n")
    collecting = True
    char_count = 0
    
    for line in lines:
        important_parts.append(line)
        char_count += len(line) + 1
        if char_count >= max_chars:
            break

    return "\n".join(important_parts)

def parse_announcement_with_gemini(raw_text: str, fallback_title: str = "") -> Optional[ParsedAnnouncement]:
    """
    Google Gemini SDK kullanarak metni ParsedAnnouncement Pydantic şemasına dönüştürür.
    Gemini başarısız olursa veritabanını sahte/uydurma kadrolarla kirletmemek için None döner.
    """
    client = get_gemini_client()
    if not client:
        print("[AI PARSER] Gemini istemcisi bulunamadı; sahte veri yazmamak için ilan atlanıyor.")
        return None

    processed_text = prepare_text_for_ai(raw_text)

    prompt = f"""
Aşağıdaki Kamu Personeli Alım İlanı metnini dikkatle oku ve belirtilen şemaya uygun olarak JSON formatında yapılandır.

İLAN METNİ:
{processed_text}
"""

    try:
        from google.genai import types
        print(f"[AI PARSER] Gemini ({GEMINI_MODEL_NAME}) ile yapılandırılmış analiz başlatılıyor...")

        response = client.models.generate_content(
            model=GEMINI_MODEL_NAME,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )

        if response and response.text:
            raw_json = response.text.strip()
            raw_json = re.sub(r"^```(?:json)?\s*", "", raw_json)
            raw_json = re.sub(r"\s*```$", "", raw_json)
            parsed_data = json.loads(raw_json)
            validated_result = ParsedAnnouncement(**parsed_data)
            if not validated_result.is_recruitment or not validated_result.positions:
                print(f"[AI PARSER] Personel alım kapsamı dışında (Öğretim Üyesi / ihale / tebligat vb.), atlanıyor: {fallback_title}")
                return None

            for pos in validated_result.positions:
                pos.special_conditions = filter_actionable_conditions(pos.special_conditions)

            print(f"[AI PARSER] Başarıyla ayrıştırıldı: {validated_result.institution} - {len(validated_result.positions)} kadro.")
            return validated_result

    except Exception as e:
        print(f"[AI PARSER HATA] Gemini analizinde hata oluştu: {e}")

    print("[AI PARSER] Analiz başarısız olduğu için sahte fallback kaydı oluşturulmadı, ilan atlanıyor.")
    return None
