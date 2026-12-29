/** Publisher logos and nav banners stand in for missing art; treat them as "no image". */
export function isRealArticleImage(src?: string | null): src is string {
  if (!src) return false
  const file = src.split('?')[0].split('/').pop() || ''
  return !/(logo|navlogo|favicon|placeholder|default)/i.test(file)
}
