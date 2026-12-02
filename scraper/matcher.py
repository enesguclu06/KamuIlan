import datetime
import re
from typing import Dict, Any, List, Tuple

YDS_LEVEL_VALUES = {
    "YOK": 0,
    "E": 1,
    "D": 2,
    "C": 3,
    "B": 4,
    "A": 5,
}

NON_CRITERIA_CONDITION_PATTERNS = [
    "arsiv arastirmasi",
    "guvenlik sorusturmasi",
    "657 sayili kanun",
    "48 inci madde",
    "48. madde",
    "turk vatandasi",
    "t.c. vatandasi",
    "kamu haklarindan mahrum",
    "yuz kizartici suc",
    "emeklilik veya yaslilik ayligi",
    "yaslilik ayligi almiyor",
    "gorevini devamli yapmasina engel",
    "akil hastaligi bulunmamak",
    "saglik durumu bulunmamak",
    "kasten islenen bir suctan",
    "tercih kilavuzu uzerinden mulakatsiz",
]

def normalize_text(text: str) -> str:
    """Türkçe karakterleri ve noktalama işaretlerini normalize eder."""
    if not text:
        return ""
    mapping = {
        "İ": "i", "I": "i", "ı": "i", "Ş": "s", "ş": "s", "Ğ": "g", "ğ": "g",
        "Ü": "u", "ü": "u", "Ö": "o", "ö": "o", "Ç": "c", "ç": "c"
    }
    for tr, en in mapping.items():
        text = text.replace(tr, en)
    return text.lower().strip()

def is_non_criteria_condition(condition: str) -> bool:
    """Arşiv araştırması veya 657 md. 48 gibi başvuru kriteri olmayan genel sonuç/prosedür ifadelerini ayıklar."""
    if not condition or not condition.strip():
        return True
    norm = normalize_text(condition)
    if any(p in norm for p in NON_CRITERIA_CONDITION_PATTERNS):
        return True
    if "sinav" in norm and ("yapilacaktir" in norm or "tarihlerinde" in norm or "tarihinde" in norm):
        return True
    return False

def filter_actionable_conditions(conditions: List[str]) -> List[str]:
    if not conditions:
        return []
    return [c for c in conditions if not is_non_criteria_condition(c)]

def calculate_age(birth_date_str: str) -> int:
    """Doğum tarihinden bugünkü yaşı hesaplar."""
    try:
        birth_date = datetime.date.fromisoformat(str(birth_date_str).split("T")[0])
        today = datetime.date.today()
        age = today.year - birth_date.year - ((today.month, today.day) < (birth_date.month, birth_date.day))
        return age
    except Exception:
        return 0

def check_department_match(user_dept: str, allowed_departments: List[str], is_any: bool) -> bool:
    """Kullanıcının bölümünün ilandaki izin verilen bölümlerle eşleşip eşleşmediğini kontrol eder."""
    if is_any:
        return True
    if not allowed_departments:
        return True

    norm_user = normalize_text(user_dept)
    if not norm_user:
        return False

    for dept in allowed_departments:
        norm_allowed = normalize_text(dept)
        if norm_user in norm_allowed or norm_allowed in norm_user:
            return True
        # Temel kelime bazlı eşleşme (örn: bilgisayar müh)
        words = [w for w in norm_user.split() if len(w) > 3]
        if words and all(w in norm_allowed for w in words):
            return True

    return False

def _does_user_edu_match(user_level: str, allowed_levels: List[str]) -> bool:
    for req_level in allowed_levels:
        if req_level == "YUKSEK_LISANS" and user_level == "YUKSEK_LISANS":
            return True
        if req_level == "LISANS" and user_level in ("LISANS", "YUKSEK_LISANS"):
            return True
        if req_level == "ONLISANS" and user_level == "ONLISANS":
            return True
        if req_level == "LISE" and user_level == "LISE":
            return True
    return False

def evaluate_match(user: Dict[str, Any], position: Dict[str, Any], announcement_deadline: str = "") -> Tuple[str, List[str]]:
    """
    Kullanıcı profili ve pozisyon şartlarını deterministik olarak eşleştirir.
    Dönüş: ("UYGUN" | "BELKI" | "UYMADI", [nedenler listesi])
    """
    reasons: List[str] = []
    has_maybe = False

    # 1 & 2. EĞİTİM SEVİYESİ VE BÖLÜM ŞARTI (Çoklu öğrenim düzeyi ve ek diploma destekli)
    allowed_edu_levels = position.get("allowed_education_levels") or (
        [position.get("education_level")] if position.get("education_level") else []
    )
    allowed_depts = position.get("allowed_departments", [])
    is_any_dept = position.get("is_any_department", False)

    user_edus = [
        {"level": user.get("education_level"), "dept": user.get("department", "")},
        *[
            {"level": ae.get("education_level"), "dept": ae.get("department", "")}
            for ae in (user.get("additional_educations") or [])
            if isinstance(ae, dict)
        ],
    ]
    user_edus = [e for e in user_edus if e.get("level") or e.get("dept")]

    edu_match = False
    dept_match = False
    for edu in user_edus:
        lvl_ok = (not allowed_edu_levels) or _does_user_edu_match(edu.get("level") or "", allowed_edu_levels)
        dept_ok = check_department_match(edu.get("dept", ""), allowed_depts, is_any_dept)
        if lvl_ok and dept_ok:
            edu_match = True
            dept_match = True
            break
        if lvl_ok:
            edu_match = True
        if dept_ok:
            dept_match = True

    if allowed_edu_levels and not edu_match:
        return "UYMADI", [f"Bu kadro {', '.join(allowed_edu_levels)} mezuniyeti istemektedir; profiliniz uymuyor."]

    if not dept_match:
        return "UYMADI", [f"Bölümünüz ({user.get('department') or 'Belirtilmemiş'}), ilanın talep ettiği bölümler arasında bulunmuyor."]

    # 3. KPSS ŞARTI
    allowed_kpss_types = position.get("allowed_kpss_types") or [position.get("kpss_type", "KPSS_YOK")]
    min_kpss = float(position.get("min_kpss_score") or 0.0)
    user_kpss_type = user.get("kpss_type")
    user_kpss_score = float(user.get("kpss_score") or 0.0)

    if "KPSS_YOK" not in allowed_kpss_types:
        kpss_type_ok = bool(
            user_kpss_type
            and any(
                user_kpss_type == req_k
                or (req_k in ("KPSSP48", "KPSSP43", "KPSSP32") and user_kpss_type == "KPSSP3")
                for req_k in allowed_kpss_types
            )
        )
        if not kpss_type_ok:
            req_text = " / ".join(allowed_kpss_types)
            return "UYMADI", [f"İlan {req_text} puanı istiyor; profilinizde {user_kpss_type or 'KPSS puanı'} tanımlı."]
        if min_kpss > 0 and user_kpss_score < min_kpss:
            return "UYMADI", [f"KPSS puanınız ({user_kpss_score}), ilandaki taban puanın ({min_kpss}) altında."]

    # 4. YAŞ ŞARTI
    max_age = position.get("max_age")
    birth_date = user.get("birth_date")
    if max_age is not None and max_age > 0:
        if birth_date:
            user_age = calculate_age(birth_date)
            if user_age > max_age:
                return "UYMADI", [f"Yaşınız ({user_age}), ilanda belirtilen azami yaş sınırını ({max_age}) aşıyor."]
        else:
            has_maybe = True
            reasons.append(f"İlanda {max_age} yaş sınırı var; profilinizde doğum tarihi girilmemiş.")

    # 5. CİNSİYET ŞARTI
    pos_gender = position.get("gender_requirement", "HEPSI")
    user_gender = user.get("gender", "BELIRTILMEMIS")
    if pos_gender in ("ERKEK", "KADIN") and user_gender in ("ERKEK", "KADIN"):
        if pos_gender != user_gender:
            return "UYMADI", [f"İlan sadece {pos_gender} adaylar içindir."]

    # 6. YDS ŞARTI
    pos_yds = position.get("min_yds_level", "YOK")
    user_yds = user.get("yds_level", "YOK")
    if pos_yds != "YOK":
        pos_yds_val = YDS_LEVEL_VALUES.get(pos_yds, 0)
        user_yds_val = YDS_LEVEL_VALUES.get(user_yds, 0)
        if user_yds == "YOK" or not user_yds:
            has_maybe = True
            reasons.append(f"İlanda en az {pos_yds} seviyesinde YDS isteniyor; profilinizde YDS boş bırakılmış.")
        elif user_yds_val < pos_yds_val:
            return "UYMADI", [f"YDS seviyeniz ({user_yds}), istenen ({pos_yds}) seviyesinin altında."]

    # 7. MEZUNİYET DURUMU (ÖĞRENCİ)
    grad_status = user.get("graduation_status", "MEZUN")
    if grad_status == "OGRENCI":
        has_maybe = True
        reasons.append("Halen öğrencisiniz. Son başvuru tarihine kadar mezun olunması gerekebilir.")

    # 8. ÖZEL ŞARTLAR VE SERTİFİKALAR (Arşiv araştırması gibi prosedür ve tekrarlanan şartlar hariç)
    special_conds = filter_actionable_conditions(position.get("special_conditions", []))
    if special_conds:
        user_certs = user.get("certificates", []) or []
        norm_certs = [normalize_text(c) for c in user_certs]
        missing_conds = []

        for cond in special_conds:
            norm_cond = normalize_text(cond)
            if "kpss" in norm_cond and "puan" in norm_cond and "KPSS_YOK" not in allowed_kpss_types:
                continue
            if ("yasini doldurmamis" in norm_cond or "yas araliginda" in norm_cond) and max_age:
                continue
            if ("yds" in norm_cond or "yokdil" in norm_cond or "yabanci dil" in norm_cond) and pos_yds != "YOK":
                continue
            if "askerlik" in norm_cond and (
                user.get("gender") == "KADIN" or user.get("military_status") in ("YAPILDI", "MUAFIYET", "TECİLLİ")
            ):
                continue

            found = any(c in norm_cond or norm_cond in c for c in norm_certs)
            if not found:
                has_duration = bool(re.search(r"\b\d+\s*(yil|yildir|sene)\b", norm_cond))
                if not has_duration and ("surucu belgesi" in norm_cond or "ehliyet" in norm_cond):
                    if ("b sinifi" in norm_cond or "b veya d" in norm_cond) and any(
                        "b sinifi" in c or "d sinifi" in c or "c sinifi" in c for c in norm_certs
                    ):
                        found = True
                if not found and "ozel guvenlik" in norm_cond and ("kart" in norm_cond or "kimlik" in norm_cond):
                    if "silahli veya silahsiz" in norm_cond and any("ozel guvenlik" in c for c in norm_certs):
                        found = True
                    elif "silahli" in norm_cond and any("silahli ozel guvenlik" in c for c in norm_certs):
                        found = True
                if not found and "psikoteknik" in norm_cond and any("psikoteknik" in c for c in norm_certs):
                    found = True
                if not found and "ilk yardim" in norm_cond and any("ilk yardim" in c for c in norm_certs):
                    found = True
                if not found and ("src 2" in norm_cond or "src 1" in norm_cond) and any(
                    "src 2" in c or "src 1" in c for c in norm_certs
                ):
                    found = True
            if not found:
                missing_conds.append(cond)

        if missing_conds:
            has_maybe = True
            reasons.append(f"Özel şartlar/belgeler aranıyor: {', '.join(missing_conds[:2])}. Lütfen sağladığınızdan emin olun.")

    if has_maybe:
        return "BELKI", reasons

    return "UYGUN", ["Profiliniz bu kadronun tüm şartlarını eksiksiz karşılıyor!"]
