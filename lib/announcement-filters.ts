import { Announcement, Position } from '@/types';
import { filterActionableConditions, normalizeTurkish } from '@/lib/matcher';

export { filterActionableConditions };

/**
 * Eski scraper fallback'i tarafından uydurulmuş ("Sözleşmeli Personel / Büro Personeli",
 * KPSSP3 >= 60, is_any_department=true, "Arşiv araştırması olumlu olmak") veya
 * Tıp/Diş Hekimliği/Öğretim Üyesi ilanlarının yanlışlıkla KPSS Lisans diye kaydedildiği
 * bozuk veritabanı kayıtlarını tespit eder.
 */
export function isCorruptedOrAcademicFacultyAnnouncement(
  ann: Omit<Partial<Announcement>, 'positions'> & { positions?: Partial<Position>[] }
): boolean {
  const titleNorm = normalizeTurkish(ann.title || '');
  const instNorm = normalizeTurkish(ann.institution || '');
  const summaryNorm = normalizeTurkish(ann.raw_summary || '');
  const positions = ann.positions || [];

  const isAcademicFacultyText =
    titleNorm.includes('ogretim uyesi') ||
    summaryNorm.includes('ogretim uyesi') ||
    titleNorm.includes('docent') ||
    titleNorm.includes('doktor ogretim uyesi') ||
    titleNorm.includes('profesor');

  if (isAcademicFacultyText) {
    return true;
  }

  const looksLikeScraperFallbackSummary =
    summaryNorm.endsWith('tarafindan yayimlanan personel alim ilani.') ||
    summaryNorm === 'kamu kurumu tarafindan yayimlanan personel alim ilani.';

  const hasFakeFallbackPosition =
    positions.length === 1 &&
    normalizeTurkish(positions[0]?.title || '') === 'sozlesmeli personel / buro personeli' &&
    Boolean(positions[0]?.is_any_department) &&
    Number(positions[0]?.min_kpss_score || 0) === 60 &&
    positions[0]?.education_level === 'LISANS';

  if (hasFakeFallbackPosition) {
    return true;
  }

  if (looksLikeScraperFallbackSummary && positions.length <= 1) {
    return true;
  }

  return false;
}
