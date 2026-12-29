/** Questions whose answers are pods. Kinds: times tables, sums, spelling, and his own. */
export interface Quiz { kind: 'times' | 'sums' | 'spelling' | 'own'; tables?: number[]; top?: number; hard?: boolean; own?: { q: string; a: string }[] }
export interface Question { text: string; say: string; right: string; wrong: string[]; /** Reading the answers out would give a spelling away. */ silent?: boolean }

const pick = <T,>(a: T[], r: () => number) => a[Math.floor(r() * a.length)];
export const shuffle = <T,>(a: T[], r: () => number = Math.random) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

export const WORDS: Record<'easy' | 'hard', [string, string, string, string][]> = {
  easy: [['because', 'becuase', 'becos', 'beacuse'], ['friend', 'freind', 'frend', 'frined'], ['people', 'poeple', 'peeple', 'peopel'], ['beautiful', 'beutiful', 'beautifull', 'beatiful'], ['different', 'diffrent', 'diferent', 'differant'], ['favourite', 'favrite', 'favourit', 'favuorite'],
    ['thought', 'thort', 'thougt', 'thaught'], ['enough', 'enuff', 'enouph', 'enugh'], ['minute', 'minuit', 'minite', 'minnute'], ['surprise', 'suprise', 'surprice', 'serprise'], ['island', 'iland', 'islend', 'isleand'], ['answer', 'anser', 'answear', 'ansewr']],
  hard: [['necessary', 'neccessary', 'necesary', 'neccesary'], ['separate', 'seperate', 'seprate', 'separete'], ['definitely', 'definately', 'definitly', 'definetely'], ['rhythm', 'rythm', 'rhythem', 'rythem'], ['embarrass', 'embarass', 'embarras', 'embaras'], ['accommodate', 'accomodate', 'acommodate', 'acomodate'],
    ['government', 'goverment', 'govenment', 'governmant'], ['occasion', 'ocasion', 'occassion', 'ocassion'], ['parliament', 'parliment', 'parlament', 'parliamant'], ['restaurant', 'restaraunt', 'resturant', 'restarant'], ['environment', 'enviroment', 'enviornment', 'environmant'], ['immediately', 'immediatly', 'imediately', 'immediatley']],
};
const near = (right: number, tries: number[], r: () => number) => shuffle([...new Set([...tries, right + 1, right + 2, right + 3])].filter((n) => n > 0 && n !== right), r).slice(0, 3).map(String);

export function ask(q: Quiz, asked: Set<string>, r: () => number = Math.random): Question {
  let out!: Question;
  for (let i = 0; i < 30; i++) { out = one(q, r); if (!asked.has(out.say)) break; }
  return out;
}
function one(q: Quiz, r: () => number): Question {
  if (q.kind === 'own' && usable(q.own)) {
    const own = q.own!, it = pick(own, r), others = [...new Set(own.map((x) => x.a))].filter((a) => a.toLowerCase() !== it.a.toLowerCase());
    return { text: it.q, say: it.q, right: it.a, wrong: shuffle(others, r).slice(0, 3) };
  }
  if (q.kind === 'spelling') { const [right, ...wrong] = pick(WORDS[q.hard ? 'hard' : 'easy'], r); return { text: `Spell it. ${right.length} letters`, say: `How do you spell ${right}?`, right, wrong: shuffle(wrong, r), silent: true }; }
  if (q.kind === 'sums') {
    const top = q.top ?? 20, plus = r() < 0.5, a = 2 + Math.floor(r() * (top - 3)), b = 1 + Math.floor(r() * (plus ? top - a : a - 1)), right = plus ? a + b : a - b;
    return { text: `${a} ${plus ? '+' : '−'} ${b}`, say: `${a} ${plus ? 'plus' : 'take away'} ${b}`, right: String(right), wrong: near(right, [right - 1, right - 2, ...(top > 20 ? [right + 10, right - 10] : [])], r) };
  }
  const a = pick(q.tables?.length ? q.tables : [2, 5, 10], r), b = 2 + Math.floor(r() * 11), right = a * b;
  return { text: `${b} × ${a}`, say: `${b} times ${a}`, right: String(right), wrong: near(right, [a * (b - 1), a * (b + 1), (a - 1) * b, (a + 1) * b], r) };
}
/** Wrong answers come from the other questions, so there must be at least two different answers. */
export const usable = (own?: Quiz['own']) => new Set((own ?? []).map((x) => x.a.toLowerCase())).size > 1;
/** One on each line: capital of France = Paris. */
export const readOwn = (text: string) => text.split('\n').map((l) => { const i = l.lastIndexOf('='); return i < 1 ? null : { q: l.slice(0, i).trim(), a: l.slice(i + 1).trim() }; }).filter((x): x is { q: string; a: string } => !!x?.q && !!x.a).slice(0, 60);
export const quizName = (q: Quiz) => (q.kind === 'times' ? `${(q.tables ?? [2, 5, 10]).join(', ')} times tables` : q.kind === 'sums' ? `Sums up to ${q.top ?? 20}` : q.kind === 'spelling' ? `${q.hard ? 'Harder' : 'Everyday'} spellings` : 'Your questions');
export const quizKey = (q: Quiz) => `${q.kind}${q.kind === 'times' ? (q.tables ?? []).join('.') : q.kind === 'sums' ? q.top ?? 20 : q.kind === 'spelling' ? (q.hard ? 'h' : 'e') : q.own?.length ?? 0}`;
