/* 기록에 들어 있는 짧은 이름을 화면에 적을 말로 바꾼다.
   피드백 값은 store.mjs 의 RATINGS, FEEDBACK_TAGS 와, 구간 이름은 사이트 HTML 의 section/article id 와 같다.
   표에 없는 이름은 그대로 적는다(사이트에 구간을 새로 만들면 id 가 그대로 보인다). */
export const RATING = { good: '좋았어요', ok: '보통이에요', bad: '아쉬웠어요' };
export const TAG = {
  clear: '어떤 일을 하는 사람인지 분명했다', concrete: '사례가 구체적이었다', easy: '보기 편했다',
  long: '너무 길었다', unclear: '무엇을 잘하는지 잘 안 보였다', hard: '사례 설명이 어려웠다', heavy: '화면이 무겁거나 느렸다', more: '더 보고 싶은 내용이 있었다',
};
export const GOOD_TAGS = ['clear', 'concrete', 'easy'];
export const BAD_TAGS = ['long', 'unclear', 'hard', 'heavy', 'more'];
export const DEV = { pc: 'PC', mobile: '휴대폰' };

const SEC = {
  hero: '첫 화면', career: '경력', work: '작업', harness: '마이그레이션 오케스트레이션', projecthub: 'ProjectHub',
  'work-more': '다른 작업', centumbob: '센텀밥집', tagc: '택씨 tag-c', about: '소개', contact: '연락처', demo: '시연',
};
export const secName = s => (Object.hasOwn(SEC, s) ? SEC[s] : String(s ?? ''));

export function dur(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}시간 ${Math.floor((s % 3600) / 60)}분`;
  if (s >= 60) return `${Math.floor(s / 60)}분 ${s % 60}초`;
  return `${s}초`;
}
