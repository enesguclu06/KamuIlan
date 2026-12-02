export type EducationLevel = 'LISE' | 'ONLISANS' | 'LISANS' | 'YUKSEK_LISANS';
export type KpssType = 'KPSSP3' | 'KPSSP93' | 'KPSSP94' | 'KPSSP48' | 'KPSSP43' | 'KPSSP32' | 'KPSS_YOK' | string;
export type AlesType = 'SAYISAL' | 'ESIT_AGIRLIK' | 'SOZEL';
export type YdsLevel = 'YOK' | 'E' | 'D' | 'C' | 'B' | 'A';
export type GenderRequirement = 'HEPSI' | 'ERKEK' | 'KADIN';
export type ExamType = 'MULAKAT' | 'KPSS_PUAN_USTUNLUGU' | 'UYGULAMALI' | 'KURUM_SINAVI';
export type GraduationStatus = 'MEZUN' | 'OGRENCI';
export type MilitaryStatus = 'YAPILDI' | 'MUAFIYET' | 'TECİLLİ' | 'YOK';
export type MatchStatus = 'UYGUN' | 'BELKI' | 'UYMADI';
export type LanguageExamType = 'YDS' | 'YOKDIL' | 'E_YDS' | 'TOEFL' | 'YOK';
export type SpecialStatus = 'ESKI_HUKUMLU' | 'TMY' | 'ENGELLI' | 'SEHIT_GAZI_YAKINI' | 'ISKUR_ONCELIK';
export type InstitutionType = 'BAKANLIK' | 'UNIVERSITE' | 'BELEDIYE' | 'BANKA' | 'KIT' | 'DIGER';

export interface EducationRecord {
  id?: string;
  education_level: EducationLevel;
  department: string;
  graduation_status: GraduationStatus;
  graduation_year?: number;
}

export interface HistoricalScoreInfo {
  title: string;
  previous_osym_min?: number;
  previous_osym_max?: number;
  previous_sozlesmeli_min?: number;
  previous_mulakat_call_min?: number;
  year_reference: string;
  notes: string;
}

export interface Department {
  id: string;
  name: string;
  education_level: EducationLevel;
  aliases: string[];
}

export interface Announcement {
  id: string;
  source: 'RESMI_GAZETE' | 'KARIYER_KAPISI' | 'BANKA' | 'MANUEL';
  source_url: string;
  official_pdf_url?: string;
  institution: string;
  institution_type?: InstitutionType;
  title: string;
  publish_date: string;
  application_start_date?: string;
  deadline: string;
  application_method: string;
  raw_summary: string | null;
  is_active: boolean;
  created_at: string;
  positions?: Position[];
}

export interface Position {
  id: string;
  announcement_id: string;
  title: string;
  quota: number;
  education_level: EducationLevel;
  allowed_education_levels?: EducationLevel[];
  kpss_type: KpssType;
  allowed_kpss_types?: KpssType[];
  min_kpss_score: number;
  min_ales_score?: number | null;
  ales_type?: AlesType | null;
  allowed_departments: string[];
  is_any_department: boolean;
  min_yds_level: YdsLevel;
  min_yds_score?: number | null;
  max_age: number | null;
  gender_requirement: GenderRequirement;
  min_height?: number | null;
  min_height_male?: number | null;
  min_height_female?: number | null;
  cities: string[];
  special_conditions: string[];
  exam_type: ExamType;
  special_status_target?: SpecialStatus | null;
  requires_experience_years?: number | null;
  requires_computer_cert?: boolean;
  historical_score?: HistoricalScoreInfo | null;
  created_at?: string;
}

export interface UserProfile {
  user_id?: string;
  email?: string;
  is_registered?: boolean;
  registered_at?: string;
  full_name?: string;
  birth_date?: string;
  gender?: 'ERKEK' | 'KADIN' | 'BELIRTILMEMIS';
  height?: number;
  weight?: number;
  military_status?: MilitaryStatus;
  education_level?: EducationLevel;
  department?: string;
  graduation_status?: GraduationStatus;
  graduation_year?: number;
  expected_graduation_date?: string;
  additional_educations?: EducationRecord[];
  kpss_type?: KpssType;
  kpss_score?: number;
  ales_type?: AlesType;
  ales_score?: number;

  // Yabancı Dil Detayları (YDS, YÖKDİL, e-YDS, Dil Türü, Yıl, Otomatik Seviye)
  yds_level?: YdsLevel;
  yds_score?: number;
  language_exam_type?: LanguageExamType;
  foreign_language?: string;
  language_exam_year?: number;

  // Özel Statü (Görseldeki gibi: Eski hükümlü, TMY, Engelli, Şehit yakını, İŞKUR öncelik)
  special_statuses?: SpecialStatus[];

  // Ek Belgeler & Bilgisayar Dersi Transkript Onayı
  has_computer_course?: boolean;
  certificates?: string[];

  // Tecrübe & Mesleki Deneyim
  experience_field?: string;
  experience_years?: number;
  has_sgk_service?: boolean;

  preferred_cities?: string[];
  residence_city?: string;
  city?: string;
  telegram_chat_id?: string;
  notify_enabled?: boolean;
}

export interface MatchEvaluation {
  status: MatchStatus;
  reasons: string[];
  isMatch: boolean;
  criteriaMatrix: {
    education: { match: boolean; user: string; required: string };
    department: { match: boolean; user: string; required: string };
    kpss: { match: boolean; user: string; required: string };
    ales?: { match: boolean; user: string; required: string };
    yds: { match: boolean; user: string; required: string };
    age: { match: boolean; user: string; required: string };
    gender: { match: boolean; user: string; required: string };
    graduation: { match: boolean; message: string };
    height?: { match: boolean; user: string; required: string };
    specialConditions: { match: boolean; pendingConditions: string[] };
  };
}

export interface AnnouncementMatchSummary {
  bestStatus: MatchStatus;
  suitableCount: number;
  maybeCount: number;
  unfitCount: number;
  matchedPositions: { position: Position; evaluation: MatchEvaluation }[];
}
