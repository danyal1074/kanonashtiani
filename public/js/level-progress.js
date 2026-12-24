export function nextLevelText(level, format = String) {
  if (!level?.next) return 'به بالاترین سطح رسیدی';
  const parts = [];
  if (level.next.need > 0) parts.push(`${format(level.next.need)} امتیاز`);
  if (level.next.days_remaining > 0) parts.push(`${format(level.next.days_remaining)} روز فعالیت امتیازدار`);
  return parts.length ? `${parts.join(' و ')} تا سطح بعد` : 'شرایط سطح بعد تکمیل شده است';
}

export function eliteRuleText(level, format = String) {
  if (!level?.elite) return '';
  return `شرط نخبه شدن: ${format(level.elite.min_points)} امتیاز و ${format(level.elite.required_days)} روز فعالیت امتیازدار؛ روزها لازم نیست پشت‌سرهم باشند. پیشرفت تو: ${format(level.active_days)} روز. هر روز با ثبت حداقل یک امتیاز مثبت، فقط یک‌بار حساب می‌شود.`;
}
