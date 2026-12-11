// 가짜 키릴(faux Cyrillic): 영어 알파벳 몇 개를 모양이 비슷한 키릴 문자로 바꿔 찍는다.
// 화면 읽기 프로그램에는 원래 영어가 읽히도록 aria-label에 원문을 둔다.
const MAP: Record<string, string> = {
  R: 'Я',
  N: 'И',
  A: 'Д',
  W: 'Ш',
  X: 'Ж',
}

export function fauxCyrillic(text: string) {
  return Array.from(text)
    .map((ch) => MAP[ch] ?? ch)
    .join('')
}
