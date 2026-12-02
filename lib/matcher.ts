import { UserProfile, Position, MatchEvaluation, MatchStatus, AnnouncementMatchSummary, YdsLevel, EducationLevel, KpssType } from '@/types';

const EDU_LABELS: Record<string, string> = {
  LISE: 'Ortaöğretim / Lise',
  ONLISANS: 'Önlisans',
  LISANS: 'Lisans',
  YUKSEK_LISANS: 'Yüksek Lisans',
};

export function getPositionEducationLevels(
  position: Pick<Position, 'education_level' | 'allowed_education_levels'>
): EducationLevel[] {
  if (Array.isArray(position.allowed_education_levels) && position.allowed_education_levels.length > 0) {
    return position.allowed_education_levels;
  }
  return position.education_level ? [position.education_level] : [];
}

export function getPositionKpssTypes(
  position: Pick<Position, 'kpss_type' | 'allowed_kpss_types'>
): KpssType[] {
  if (Array.isArray(position.allowed_kpss_types) && position.allowed_kpss_types.length > 0) {
    return position.allowed_kpss_types;
  }
  return position.kpss_type ? [position.kpss_type] : ['KPSS_YOK'];
}

export function formatEducationLevelsLabel(levels: EducationLevel[]): string {
  if (!levels || levels.length === 0) return 'Belirtilmedi';
  return levels.map((l) => EDU_LABELS[l] || l).join(' veya ');
}

export function formatAnyDepartmentLabel(levels: EducationLevel[]): string {
  if (!levels || levels.length === 0) return 'Herhangi Bir Program';
  if (levels.length === 1) {
    if (levels[0] === 'LISE') return 'Herhangi Bir Ortaöğretim (Lise) Alanı';
    if (levels[0] === 'ONLISANS') return 'Herhangi Bir Önlisans Programı';
    if (levels[0] === 'LISANS') return 'Herhangi Bir Lisans Programı';
    if (levels[0] === 'YUKSEK_LISANS') return 'Herhangi Bir Yüksek Lisans Programı';
  }
  return `Herhangi Bir ${levels.map((l) => EDU_LABELS[l] || l).join(' / ')} Programı`;
}

function doesUserEduMatch(userLevel: EducationLevel, requiredLevels: EducationLevel[]): boolean {
  return requiredLevels.some((reqLevel) => {
    if (reqLevel === 'YUKSEK_LISANS') return userLevel === 'YUKSEK_LISANS';
    if (reqLevel === 'LISANS') return userLevel === 'LISANS' || userLevel === 'YUKSEK_LISANS';
    if (reqLevel === 'ONLISANS') return userLevel === 'ONLISANS';
    if (reqLevel === 'LISE') return userLevel === 'LISE';
    return false;
  });
}

const YDS_WEIGHTS: Record<string, number> = {
  YOK: 0,
  E: 1,
  D: 2,
  C: 3,
  B: 4,
  A: 5,
};

export function scoreToYdsLevel(score?: number): YdsLevel {
  if (!score || score < 50) return 'YOK';
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'E';
}

export function normalizeTurkish(text: string): string {
  if (!text) return '';
  return text
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase()
    .trim();
}

const NON_CRITERIA_CONDITION_PATTERNS = [
  'arsiv arastirmasi',
  'guvenlik sorusturmasi',
  '657 sayili kanun',
  '48 inci madde',
  '48. madde',
  'turk vatandasi',
  't.c. vatandasi',
  'kamu haklarindan mahrum',
  'yuz kizartici suc',
  'emeklilik veya yaslilik ayligi',
  'yaslilik ayligi almiyor',
  'gorevini devamli yapmasina engel',
  'akil hastaligi bulunmamak',
  'saglik durumu bulunmamak',
  'kasten islenen bir suctan',
  'tercih kilavuzu uzerinden mulakatsiz',
];

/**
 * Arşiv araştırması, güvenlik soruşturması veya tüm kamu alımlarındaki genel 657/48 şartları gibi
 * başvuru kriteri değil sonuç/prosedür/takvim notu niteliğindeki ifadeleri ayıklar.
 */
export function isNonCriteriaCondition(condition: string): boolean {
  if (!condition || !condition.trim()) return true;
  const norm = normalizeTurkish(condition);
  if (NON_CRITERIA_CONDITION_PATTERNS.some((pattern) => norm.includes(pattern))) {
    return true;
  }
  // Bilgilendirici sınav takvimi notları (örn: "Yazılı sınav 16-17 Ocak 2027 tarihlerinde Ankara'da yapılacaktır")
  if (
    norm.includes('sinav') &&
    (norm.includes('yapilacaktir') || norm.includes('tarihlerinde') || norm.includes('tarihinde'))
  ) {
    return true;
  }
  return false;
}

export function filterActionableConditions(conditions?: string[] | null): string[] {
  if (!Array.isArray(conditions)) return [];
  return conditions.filter((c) => !isNonCriteriaCondition(c));
}

export function calculateAge(birthDateStr?: string): number | null {
  if (!birthDateStr) return null;
  try {
    const birth = new Date(birthDateStr);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return age;
  } catch {
    return null;
  }
}

const GENERIC_DEPT_WORDS = new Set([
  'muhendisligi', 'muhendisi', 'muhendis',
  'mühendisliği', 'mühendisi', 'mühendis',
  'ogretmenligi', 'ogretmeni', 'ogretmen',
  'öğretmenliği', 'öğretmeni', 'öğretmen',
  'teknikerligi', 'teknikeri', 'tekniker',
  'teknisyenligi', 'teknisyeni', 'teknisyen',
  'uzmanligi', 'uzmani', 'uzman',
  'uzmanlığı', 'uzmanı',
  'hekimligi', 'hekim', 'doktorlugu',
  'hekimliği', 'doktorluğu',
  'bolumu', 'bölümü', 'programi', 'programı', 'fakultesi', 'fakültesi',
  'anabilim', 'dali', 'dalı', 'yuksekokulu', 'yüksekokulu',
  'lisans', 'onlisans', 'önlisans', 've', 'ile', 'veya', 've/veya'
]);

export function extractCoreKeywords(deptName: string): string[] {
  if (!deptName) return [];
  const norm = normalizeTurkish(deptName);
  return norm
    .split(/[\s\-_/,()]+/)
    .map(w => w.trim())
    .filter(w => w.length >= 3 && !GENERIC_DEPT_WORDS.has(w));
}

export function findMatchedDepartment(
  userDepartment?: string,
  allowedDepartments: string[] = []
): string | null {
  if (!userDepartment || !allowedDepartments || allowedDepartments.length === 0) return null;

  const userCore = extractCoreKeywords(userDepartment);
  if (userCore.length === 0) return null;

  for (const dept of allowedDepartments) {
    const allowedCore = extractCoreKeywords(dept);
    if (allowedCore.length === 0) continue;

    const hasCoreMatch = userCore.some(uk =>
      allowedCore.some(ak => {
        if (ak === uk) return true;
        if (uk.length >= 5 && ak.startsWith(uk)) return true;
        if (ak.length >= 5 && uk.startsWith(ak)) return true;
        return false;
      })
    );

    if (hasCoreMatch) {
      return dept;
    }
  }

  return null;
}

export function checkDepartmentMatch(
  userDepartment?: string,
  allowedDepartments: string[] = [],
  isAnyDepartment?: boolean | null
): boolean {
  if (isAnyDepartment === true) return true;
  if (!allowedDepartments || allowedDepartments.length === 0) return true;
  return findMatchedDepartment(userDepartment, allowedDepartments) !== null;
}

export function evaluateMatch(
  user: UserProfile | null,
  position: Position,
  announcementDeadline?: string
): MatchEvaluation {
  const actionableSpecialConditions = filterActionableConditions(position.special_conditions);
  const allowedEduLevels = getPositionEducationLevels(position);
  const allowedKpssTypes = getPositionKpssTypes(position);
  const requiredEduText = formatEducationLevelsLabel(allowedEduLevels);
  const requiredAnyDeptText = formatAnyDepartmentLabel(allowedEduLevels);
  const requiredKpssText = allowedKpssTypes.includes('KPSS_YOK')
    ? 'Şart Yok'
    : `${allowedKpssTypes.join(' / ')} ≥ ${position.min_kpss_score}`;

  // Eğer kullanıcı profili hiç girilmemişse veya boşsa
  if (!user || (!user.education_level && !user.department && !user.kpss_score && !user.ales_score)) {
    return {
      status: 'BELKI',
      reasons: ['Kriterlerinizi karşılaştırmak için profilinizi doldurunuz.'],
      isMatch: false,
      criteriaMatrix: {
        education: { match: false, user: 'Girilmedi', required: requiredEduText },
        department: { match: false, user: 'Girilmedi', required: position.is_any_department ? requiredAnyDeptText : position.allowed_departments.join(', ') || 'Belirtilmedi' },
        kpss: { match: false, user: 'Girilmedi', required: requiredKpssText },
        ales: position.min_ales_score ? { match: false, user: 'Girilmedi', required: `En az ${position.min_ales_score}` } : undefined,
        yds: { match: true, user: 'Girilmedi', required: position.min_yds_level },
        age: { match: true, user: 'Girilmedi', required: position.max_age ? `Azami ${position.max_age}` : 'Sınır Yok' },
        gender: { match: true, user: 'Girilmedi', required: position.gender_requirement },
        graduation: { match: true, message: 'Mezuniyet durumu girilmedi' },
        specialConditions: { match: actionableSpecialConditions.length === 0, pendingConditions: actionableSpecialConditions },
      },
    };
  }

  const reasons: string[] = [];
  let isUnfit = false;
  let isMaybe = false;

  // 1 & 2. EĞİTİM SEVİYESİ VE BÖLÜM KONTROLÜ (Çift / Çoklu Diploma Desteği)
  const allUserEducations = [
    {
      level: user.education_level,
      dept: user.department,
      status: user.graduation_status,
      label: '1. Diploma'
    },
    ...(user.additional_educations || []).map((ae, i) => ({
      level: ae.education_level,
      dept: ae.department,
      status: ae.graduation_status,
      label: `${i + 2}. Diploma`
    }))
  ].filter(e => Boolean(e.level || e.dept));

  let eduMatch = false;
  let deptMatch = false;
  let matchedEducationLabel = '';
  let matchedAllowedDeptName: string | null = null;

  // Kullanıcının tüm diplomalarını tara; en az biri hem düzeyi hem de bölümü sağlıyorsa tam uyum sağla
  for (const edu of allUserEducations) {
    const currentEduLevelMatch = edu.level ? doesUserEduMatch(edu.level, allowedEduLevels) : false;

    const foundDept = position.is_any_department
      ? (edu.dept || requiredAnyDeptText)
      : findMatchedDepartment(edu.dept, position.allowed_departments ?? []);

    if (currentEduLevelMatch && foundDept !== null) {
      eduMatch = true;
      deptMatch = true;
      matchedEducationLabel = `${edu.label} (${edu.dept} - ${edu.level})`;
      if (!position.is_any_department) matchedAllowedDeptName = foundDept;
      break;
    }
  }

  // Eğer ikili tam uyum bulunamadıysa, ayrı ayrı en az birinin düzey veya bölümü tutup tutmadığına bak
  if (!eduMatch || !deptMatch) {
    for (const edu of allUserEducations) {
      if (edu.level && doesUserEduMatch(edu.level, allowedEduLevels)) {
        eduMatch = true;
      }
      if (checkDepartmentMatch(edu.dept, position.allowed_departments ?? [], position.is_any_department ?? false)) {
        deptMatch = true;
      }
    }

    if (!eduMatch) {
      isUnfit = true;
      const userLevels = allUserEducations.map(e => e.level).filter(Boolean).join(', ');
      reasons.push(`Bu kadro ${requiredEduText} mezuniyeti istemektedir. Profilinizdeki düzeyler: ${userLevels || 'Girilmedi'}`);
    }

    if (!deptMatch) {
      isUnfit = true;
      const userDepts = allUserEducations.map(e => e.dept).filter(Boolean).join(' / ');
      reasons.push(`Kayıtlı diplomalarınız (${userDepts || 'Belirtilmemiş'}), bu kadro için kabul edilen bölümler arasında yer almıyor.`);
    }
  }

  // 3. KPSS PUANI VE TÜRÜ
  let kpssMatch = true;
  let kpssDetail = 'Uyumlu';
  if (!allowedKpssTypes.includes('KPSS_YOK')) {
    const kpssTypeMatched = Boolean(
      user.kpss_type &&
      allowedKpssTypes.some(
        (reqType) =>
          user.kpss_type === reqType ||
          ((reqType === 'KPSSP48' || reqType === 'KPSSP43' || reqType === 'KPSSP32') && user.kpss_type === 'KPSSP3')
      )
    );
    if (!kpssTypeMatched) {
      isUnfit = true;
      kpssMatch = false;
      const reqListText = allowedKpssTypes.join(' veya ');
      kpssDetail = `İlan ${reqListText} istiyor, sizde ${user.kpss_type || 'Tanımsız'}`;
      reasons.push(`Bu kadro ${reqListText} puanı istemektedir.`);
    } else if (position.min_kpss_score > 0 && (user.kpss_score || 0) < position.min_kpss_score) {
      isUnfit = true;
      kpssMatch = false;
      kpssDetail = `Puanınız: ${user.kpss_score || 0} (Taban: ${position.min_kpss_score})`;
      reasons.push(
        `KPSS puanınız (${user.kpss_score || 0}), istenen taban puanın (${position.min_kpss_score}) altındadır.`
      );
    }
  }

  // 4. ALES PUANI KONTROLÜ
  let alesMatch = true;
  if (position.min_ales_score && position.min_ales_score > 0) {
    if (user.ales_score && user.ales_score > 0) {
      if (user.ales_score < position.min_ales_score) {
        isUnfit = true;
        alesMatch = false;
        reasons.push(`ALES puanınız (${user.ales_score}), istenen taban puanın (${position.min_ales_score}) altındadır.`);
      }
    } else {
      isMaybe = true;
      alesMatch = false;
      reasons.push(`Bu ilan en az ${position.min_ales_score} ALES puanı istemektedir; profilinizde ALES girilmemiş.`);
    }
  }

  // 5. YAŞ KONTROLÜ
  let ageMatch = true;
  const userAge = calculateAge(user.birth_date);
  if (position.max_age && position.max_age > 0) {
    if (userAge !== null) {
      if (userAge > position.max_age) {
        isUnfit = true;
        ageMatch = false;
        reasons.push(`Yaşınız (${userAge}), ilanın belirlediği azami yaş sınırını (${position.max_age}) aşıyor.`);
      }
    } else {
      // Doğum tarihi girilmemişse adayın yaşı uygun kabul edilir, sadece bilgi notu düşülür
      ageMatch = true;
    }
  }

  // 6. CİNSİYET
  let genderMatch = true;
  if (position.gender_requirement !== 'HEPSI' && user.gender && user.gender !== 'BELIRTILMEMIS') {
    if (user.gender !== position.gender_requirement) {
      isUnfit = true;
      genderMatch = false;
      reasons.push(`Bu kadro sadece ${position.gender_requirement} adaylara yöneliktir.`);
    }
  }

  // 7. YABANCI DİL (YDS / YÖKDİL) KONTROLÜ
  let ydsMatch = true;
  if (position.min_yds_level !== 'YOK') {
    const effectiveUserLevel = user.yds_level && user.yds_level !== 'YOK' 
      ? user.yds_level 
      : scoreToYdsLevel(user.yds_score);

    const requiredWeight = YDS_WEIGHTS[position.min_yds_level] || 0;
    const userWeight = YDS_WEIGHTS[effectiveUserLevel] || 0;

    if (userWeight === 0) {
      isMaybe = true;
      ydsMatch = false;
      reasons.push(`En az ${position.min_yds_level} düzeyinde yabancı dil (YDS/YÖKDİL) isteniyor; profilinizde dil puanı boş.`);
    } else if (userWeight < requiredWeight) {
      isUnfit = true;
      ydsMatch = false;
      reasons.push(`Yabancı dil seviyeniz (${effectiveUserLevel}), istenen (${position.min_yds_level}) düzeyinin altındadır.`);
    }
  }

  // 8. MEZUNİYET DURUMU
  let gradMatch = true;
  let gradMsg = 'Mezun';
  if (user.graduation_status === 'OGRENCI') {
    isMaybe = true;
    gradMatch = false;
    gradMsg = 'Öğrenci';
    reasons.push('Halen öğrencisiniz. Son başvuru tarihine kadar mezun olunması gerekebilir.');
  }

  // 9. BOY ŞARTI KONTROLÜ (İtfaiye, Zabıta, Polis, İnfaz Koruma vb.)
  let heightMatch = true;
  let requiredMinHeight: number | null = null;

  if (position.gender_requirement === 'KADIN' || user.gender === 'KADIN') {
    requiredMinHeight = position.min_height_female || position.min_height || null;
  } else if (position.gender_requirement === 'ERKEK' || user.gender === 'ERKEK') {
    requiredMinHeight = position.min_height_male || position.min_height || null;
  } else {
    requiredMinHeight = position.min_height || null;
  }

  // Eğer position alanlarında doğrudan tanımlı değilse special_conditions içini tara
  if (!requiredMinHeight && position.special_conditions) {
    for (const sc of position.special_conditions) {
      const lower = sc.toLowerCase();
      if (lower.includes('boy') || lower.includes('1.67') || lower.includes('1.60') || lower.includes('1.70') || lower.includes('167') || lower.includes('160') || lower.includes('170')) {
        if (user.gender === 'KADIN') {
          if (lower.includes('1.60') || lower.includes('160')) requiredMinHeight = 160;
          else if (lower.includes('1.65') || lower.includes('165')) requiredMinHeight = 165;
        } else {
          if (lower.includes('1.67') || lower.includes('167')) requiredMinHeight = 167;
          else if (lower.includes('1.70') || lower.includes('170')) requiredMinHeight = 170;
          else if (lower.includes('1.65') || lower.includes('165')) requiredMinHeight = 165;
        }
      }
    }
  }

  if (requiredMinHeight && requiredMinHeight > 0) {
    if (user.height && user.height > 0) {
      if (user.height < requiredMinHeight) {
        isUnfit = true;
        heightMatch = false;
        reasons.push(
          `Boyunuz (${user.height} cm), bu kadro için aranan asgari boy şartının (${requiredMinHeight} cm) altındadır.`
        );
      } else {
        heightMatch = true;
      }
    } else {
      isMaybe = true;
      heightMatch = false;
      reasons.push(
        `Bu kadro için en az ${requiredMinHeight} cm boy şartı aranmaktadır; profilinizde boy bilginiz girilmemiş.`
      );
    }
  }

  // 10. ÖZEL ŞARTLAR, SERTİFİKALAR, BİLGİSAYAR DERSİ VE TECRÜBE
  const matchesCertificateAliases = (userCerts: string[], normCond: string): boolean => {
    if (userCerts.some((c) => normCond.includes(c) || c.includes(normCond))) {
      return true;
    }
    const requiresDuration = /\b\d+\s*(yil|yildir|sene)\b/.test(normCond);
    if (!requiresDuration) {
      if ((normCond.includes('surucu belgesi') || normCond.includes('ehliyet')) && (normCond.includes('b sinifi') || normCond.includes('b veya d'))) {
        if (userCerts.some((c) => c.includes('b sinifi') || c.includes('d sinifi') || c.includes('c sinifi'))) return true;
      }
      if (normCond.includes('d sinifi') && userCerts.some((c) => c.includes('d sinifi'))) return true;
      if (normCond.includes('c sinifi') && userCerts.some((c) => c.includes('c sinifi'))) return true;
    }
    if (normCond.includes('ozel guvenlik') && (normCond.includes('kart') || normCond.includes('kimlik'))) {
      if (normCond.includes('silahli veya silahsiz')) {
        if (userCerts.some((c) => c.includes('ozel guvenlik'))) return true;
      } else if (normCond.includes('silahli')) {
        if (userCerts.some((c) => c.includes('silahli ozel guvenlik'))) return true;
      } else if (userCerts.some((c) => c.includes('ozel guvenlik'))) {
        return true;
      }
    }
    if ((normCond.includes('src 2') || normCond.includes('src 1')) && userCerts.some((c) => c.includes('src 2') || c.includes('src 1'))) return true;
    if ((normCond.includes('src 4') || normCond.includes('src 3')) && userCerts.some((c) => c.includes('src 4') || c.includes('src 3'))) return true;
    if (normCond.includes('psikoteknik') && userCerts.some((c) => c.includes('psikoteknik'))) return true;
    if (normCond.includes('ilk yardim') && userCerts.some((c) => c.includes('ilk yardim'))) return true;
    if ((normCond.includes('klavye') || normCond.includes('zabit')) && userCerts.some((c) => c.includes('klavye'))) return true;
    if (normCond.includes('ascilik') && userCerts.some((c) => c.includes('ascilik'))) return true;
    return false;
  };

  const pendingConditions: string[] = [];
  if (actionableSpecialConditions.length > 0) {
    const userCerts = (user.certificates || []).map(normalizeTurkish);

    for (const cond of actionableSpecialConditions) {
      const normCond = normalizeTurkish(cond);

      // A) Boy şartı zaten 9. adımda değerlendirildi
      const isHeightCond = normCond.includes('boy') || normCond.includes('1.67') || normCond.includes('1.60') || normCond.includes('1.70') || normCond.includes('167') || normCond.includes('160') || normCond.includes('170');
      if (isHeightCond && requiredMinHeight) {
        continue;
      }

      // A2) KPSS / Yaş / YDS gibi zaten matriste kontrol edilen şartların tekrarı
      const isRedundantKpss = normCond.includes('kpss') && normCond.includes('puan') && !allowedKpssTypes.includes('KPSS_YOK');
      if (isRedundantKpss) continue;

      const isRedundantAge = (normCond.includes('yasini doldurmamis') || normCond.includes('yas araliginda')) && Boolean(position.max_age && position.max_age > 0);
      if (isRedundantAge) continue;

      const isRedundantYds = (normCond.includes('yds') || normCond.includes('yokdil') || normCond.includes('yabanci dil')) && position.min_yds_level !== 'YOK';
      if (isRedundantYds) continue;

      // A3) Askerlik şartı profildeki military_status üzerinden doğrulanır
      if (normCond.includes('askerlik')) {
        if (
          user.gender === 'KADIN' ||
          user.military_status === 'YAPILDI' ||
          user.military_status === 'MUAFIYET' ||
          user.military_status === 'TECİLLİ'
        ) {
          continue;
        }
      }

      // B) Bilgisayar Dersi Transkript Kuralı (MEB Bilgisayar Sertifikası Muafiyeti)
      const isComputerCond = normCond.includes('bilgisayar') && (normCond.includes('sertifika') || normCond.includes('isletmen') || normCond.includes('meb'));
      if (isComputerCond && (user.has_computer_course || userCerts.some(c => c.includes('bilgisayar')))) {
        continue;
      }

      // C) Tecrübe / Deneyim Şartı Kuralı
      const isExpCond = normCond.includes('tecrube') || normCond.includes('deneyim') || normCond.includes('sgk');
      if (isExpCond && (user.experience_years || 0) >= (position.requires_experience_years || 1)) {
        continue;
      }

      // D) Özel Statü Şartı (Engelli, Eski Hükümlü, TMY, Şehit Yakını)
      let specialStatusMatched = false;
      if (user.special_statuses && user.special_statuses.length > 0) {
        if ((normCond.includes('eski hukumlu') || normCond.includes('hukumlu')) && user.special_statuses.includes('ESKI_HUKUMLU')) specialStatusMatched = true;
        if ((normCond.includes('tmy') || normCond.includes('terorle mucadele')) && user.special_statuses.includes('TMY')) specialStatusMatched = true;
        if (normCond.includes('engelli') && user.special_statuses.includes('ENGELLI')) specialStatusMatched = true;
        if ((normCond.includes('sehit') || normCond.includes('gazi')) && user.special_statuses.includes('SEHIT_GAZI_YAKINI')) specialStatusMatched = true;
        if (normCond.includes('iskur oncelik') && user.special_statuses.includes('ISKUR_ONCELIK')) specialStatusMatched = true;
      }
      if (specialStatusMatched) {
        continue;
      }

      // E) Sertifikalar & Ehliyet Listesi Eşleşmesi
      if (!matchesCertificateAliases(userCerts, normCond)) {
        pendingConditions.push(cond);
      }
    }

    if (pendingConditions.length > 0) {
      isMaybe = true;
      reasons.push(
        `Özel şart/belge aranmaktadır: ${pendingConditions.slice(0, 2).join(', ')}`
      );
    }
  }

  // Nihai Durum Belirleme
  let finalStatus: MatchStatus = 'UYGUN';
  if (isUnfit) {
    finalStatus = 'UYMADI';
  } else if (isMaybe) {
    finalStatus = 'BELKI';
  } else {
    finalStatus = 'UYGUN';
    reasons.push('Profiliniz bu kadronun tüm şartlarını eksiksiz karşılamaktadır!');
  }

  return {
    status: finalStatus,
    reasons,
    isMatch: finalStatus === 'UYGUN',
    criteriaMatrix: {
      education: {
        match: eduMatch,
        user: matchedEducationLabel ? matchedEducationLabel : (user.education_level || 'Belirtilmedi'),
        required: requiredEduText,
      },
      department: {
        match: deptMatch,
        user: matchedEducationLabel ? matchedEducationLabel : (allUserEducations.map(e => e.dept).filter(Boolean).join(', ') || 'Belirtilmedi'),
        required: (() => {
          if (position.is_any_department) return requiredAnyDeptText;
          const list = position.allowed_departments || [];
          if (list.length === 0) return 'Belirtilmedi';
          if (matchedAllowedDeptName) {
            const ordered = [matchedAllowedDeptName, ...list.filter(d => d !== matchedAllowedDeptName)];
            return ordered.length > 3
              ? `${ordered.slice(0, 3).join(', ')} (+${ordered.length - 3} bölüm)`
              : ordered.join(', ');
          }
          return list.length > 3
            ? `${list.slice(0, 3).join(', ')} (+${list.length - 3} bölüm)`
            : list.join(', ');
        })(),
      },
      kpss: {
        match: kpssMatch,
        user: `${user.kpss_type || 'Girilmedi'} (${user.kpss_score || 0})`,
        required: requiredKpssText,
      },
      ales: position.min_ales_score ? {
        match: alesMatch,
        user: user.ales_score ? `${user.ales_type || 'ALES'}: ${user.ales_score}` : 'Girilmedi',
        required: `ALES ≥ ${position.min_ales_score}`,
      } : undefined,
      yds: {
        match: ydsMatch,
        user: user.yds_score ? `${user.yds_score} Puan (${scoreToYdsLevel(user.yds_score)})` : (user.yds_level || 'YOK'),
        required: position.min_yds_level,
      },
      age: {
        match: ageMatch,
        user: userAge !== null ? `${userAge} Yaşında` : 'Girilmedi',
        required: position.max_age ? `Azami ${position.max_age}` : 'Sınır Yok',
      },
      gender: {
        match: genderMatch,
        user: user.gender || 'Hepsi',
        required: position.gender_requirement,
      },
      graduation: {
        match: gradMatch,
        message: gradMsg,
      },
      height: requiredMinHeight ? {
        match: heightMatch,
        user: user.height ? `${user.height} cm` : 'Girilmedi',
        required: `En az ${requiredMinHeight} cm`,
      } : undefined,
      specialConditions: {
        match: pendingConditions.length === 0,
        pendingConditions,
      },
    },
  };
}

export function computeAnnouncementMatch(
  user: UserProfile | null,
  positions: Position[] = []
): AnnouncementMatchSummary {
  if (!positions || positions.length === 0) {
    return {
      bestStatus: 'BELKI',
      suitableCount: 0,
      maybeCount: 0,
      unfitCount: 0,
      matchedPositions: [],
    };
  }

  let suitableCount = 0;
  let maybeCount = 0;
  let unfitCount = 0;

  const matchedPositions = positions.map(pos => {
    const evaluation = evaluateMatch(user, pos);
    if (evaluation.status === 'UYGUN') suitableCount++;
    else if (evaluation.status === 'BELKI') maybeCount++;
    else unfitCount++;

    return { position: pos, evaluation };
  });

  let bestStatus: MatchStatus = 'UYMADI';
  if (suitableCount > 0) bestStatus = 'UYGUN';
  else if (maybeCount > 0) bestStatus = 'BELKI';

  return {
    bestStatus,
    suitableCount,
    maybeCount,
    unfitCount,
    matchedPositions,
  };
}
