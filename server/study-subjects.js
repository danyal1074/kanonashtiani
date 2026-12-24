// درس‌های مدرسه برای پایه‌های پشتیبانی‌شده در بخش ثبت مطالعه.
// عنوان‌های کوتاه با نام‌های فعلی درس‌ها در پنل هماهنگ‌اند.
const PRIMARY = [
  'ریاضی', 'علوم', 'فارسی', 'نگارش', 'املا', 'مطالعات اجتماعی',
  'قرآن', 'هدیه‌های آسمان', 'هنر', 'تربیت بدنی',
];
const MIDDLE = [
  'ریاضی', 'علوم', 'فارسی', 'نگارش', 'املا', 'مطالعات اجتماعی',
  'عربی', 'زبان انگلیسی', 'قرآن', 'پیام‌های آسمان',
  'فرهنگ و هنر', 'کار و فناوری', 'تربیت بدنی',
];
const SUBJECTS_BY_GRADE = {
  4: PRIMARY,
  5: PRIMARY,
  6: [...PRIMARY, 'تفکر و پژوهش', 'کار و فناوری'],
  7: [...MIDDLE, 'تفکر و سبک زندگی'],
  8: [...MIDDLE, 'تفکر و سبک زندگی'],
  9: [...MIDDLE, 'آمادگی دفاعی'],
};

export function studySubjectsForGrade(grade, classSubjects = []) {
  const subjects = [...(SUBJECTS_BY_GRADE[Number(grade)] || []), ...classSubjects];
  return [...new Set(subjects.filter((subject) => typeof subject === 'string' && subject.trim()).map((subject) => subject.trim()))];
}
