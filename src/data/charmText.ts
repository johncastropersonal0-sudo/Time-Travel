import type { Text } from '../packs/schema';

/** All new small texts of the shrine visit (fortunes, poem, checklist, the thousandth gate). Every line in English and Japanese. */
const T = (en: string, ja: string): Text => ({ en, ja });

export const FORTUNES: { rank: Text; line: Text }[] = [
  { rank: T('Great blessing', '大吉'), line: T('The path you doubt is the one that climbs. Keep walking; the view is already waiting.', '迷う道こそ登る道。歩みを止めなければ、景色はもう待っています。') },
  { rank: T('Great blessing', '大吉'), line: T('Something you gave away long ago is on its way back, a little larger than before.', '昔手放したものが、少し大きくなって戻ってきます。') },
  { rank: T('Middle blessing', '中吉'), line: T('Ask the question you have been carrying. The answer is shorter than your worry.', '抱えてきた問いを口にしましょう。答えは心配より短いものです。') },
  { rank: T('Middle blessing', '中吉'), line: T('A small repair today saves a large one next year. Start with the hinge that squeaks.', '今日の小さな手入れが、来年の大仕事を減らします。きしむ蝶番から始めましょう。') },
  { rank: T('Small blessing', '小吉'), line: T('Travel light. Two pockets are enough for what matters.', '荷は軽く。大切なものは、ふところ二つに収まります。') },
  { rank: T('Small blessing', '小吉'), line: T('A fox has noticed you. Be kind to the next stranger, just in case.', '狐があなたに気づきました。念のため、次に会う人に親切に。') },
  { rank: T('Blessing', '吉'), line: T('Rain first, then colour. Do not leave before the second part.', 'まず雨、それから彩り。後半を見ずに帰らないように。') },
  { rank: T('Blessing', '吉'), line: T('Someone keeps a lamp lit for you. Let them know you have seen it.', '誰かがあなたのために灯をともしています。気づいたと伝えましょう。') },
  { rank: T('Blessing to come', '末吉'), line: T('Not yet, but closer than it looks from here. Sit down for one breath, then go on.', 'まだです。でも、ここから見えるより近い。一息ついて、また進みましょう。') },
  { rank: T('Blessing to come', '末吉'), line: T('What you lost is not lost; it is resting. Look where you last laughed.', '失くしたのではなく、休んでいるだけ。最後に笑った場所を探して。') },
  { rank: T('Misfortune, gently', '凶'), line: T('A slow day. Tie this slip to the rack and leave the slowness here.', 'ゆっくりな一日。このくじを結んで、重さはここに置いていきましょう。') },
  { rank: T('Misfortune, gently', '凶'), line: T('Check the knot, the lock and the last sentence. Then sleep well.', '結び目と、鍵と、最後の一文をもう一度。それからよく眠ること。') },
];

/** six lines hidden on the back of six gates; together they are one poem. `n` is the number of the gate (of 1000) */
export const POEM: { n: number; line: Text }[] = [
  { n: 108, line: T('One gate is a promise somebody kept.', '一つの鳥居は　誰かの守った約束') },
  { n: 262, line: T('Two gates are a door the wind may use.', '二つ並べば　風の通う戸') },
  { n: 410, line: T('A hundred, and the light learns to walk in steps.', '百を数えて　光も段を踏む') },
  { n: 575, line: T('Moss reads the names when nobody is reading.', '読む人なき名を　苔が読んでいる') },
  { n: 733, line: T('The mountain counts in foxes, never in years.', '山が数えるは　年ではなく狐') },
  { n: 888, line: T('Go through. What you were looking for looks back.', 'くぐれば　探しものがふり返る') },
];

export const LOW_GATES = T('You bowed low to come this far. Small gates remember that best.', 'ここまで身を低くして来ましたね。小さな鳥居は、それをいちばんよく覚えています。');
export const THOUSAND = { title: T('The thousandth gate', '千本目の鳥居'), text: T('A thousand times somebody hoped, and built something to walk through. For a moment every one of them is standing here with you.', '千の願いが、千の門になりました。いま、そのひとりひとりが、あなたと並んで立っています。') };

export const VISIT: { id: string; text: Text }[] = [
  { id: 'bow', text: T('Bow at a gate', '鳥居で一礼') }, { id: 'wash', text: T('Wash your hands', '手水で清める') }, { id: 'coin', text: T('Toss a coin', 'お賽銭') }, { id: 'bell', text: T('Ring the bell', '鈴を鳴らす') },
  { id: 'lantern', text: T('Light a lantern', '灯籠に火を灯す') }, { id: 'fortune', text: T('Draw a fortune', 'おみくじを引く') }, { id: 'wish', text: T('Write a wish', '絵馬に願いを書く') }, { id: 'low', text: T('Find the low gates', '低い鳥居を見つける') },
  { id: 'poem', text: T('Find the six lines of the poem', '六つの詩の行を見つける') }, { id: 'foxes', text: T('Find the hidden foxes', '隠れた狐を見つける') }, { id: 'thousand', text: T('Pass the thousandth gate', '千本目の鳥居をくぐる') },
];
