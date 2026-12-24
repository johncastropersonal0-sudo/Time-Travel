import type { Text } from '../packs/schema';

/** New small texts of the little house and its yard (Step 6). Every line in English and Japanese. */
const T = (en: string, ja: string): Text => ({ en, ja });

/** the guardian's letters, one for each era (0 modern, 1 Edo, 2 Meiji, 3 2126) */
export const LETTERS: Text[] = [
  T('You left the light on. I did not put it out; I sat beside it. Come by when your feet are tired. The mountain keeps no visiting hours.', '灯がつけたままでした。消さずに、そばに座っていましたよ。足が疲れたら寄ってください。この山に、閉門の時刻はありません。'),
  T('The carpenters went home at dusk and left one gate without a name. I am minding it for you. Bring a brush, or only your hand.', '大工たちは日暮れに帰り、名のない鳥居をひとつ残していきました。預かっておきます。筆を、なければその手だけを持っておいで。'),
  T('The wire over the valley hummed all night. I think it was trying to say your name and had only two sounds to do it with. It managed.', '谷を渡る電線が一晩じゅう鳴っていました。二つの音だけで、あなたの名を言おうとしていたのでしょう。ちゃんと言えていましたよ。'),
  T('Nobody sweeps the steps any more, so the leaves have learned to do it themselves. Your house is still here. So am I.', 'もう石段を掃く人はいません。葉が自分で掃くことを覚えました。あなたの家は、まだここにあります。わたしも。'),
];
export const LETTER_FROM = T('A letter from the guardian', '守り手からの手紙');
export const SHELF = T('What you found', '見つけたもの');
export const shelfLine = (f: number, of: number, slip: boolean, wish: boolean): Text => T(
  f + (slip ? 1 : 0) + (wish ? 1 : 0) === 0 ? 'An empty shelf, dusted and waiting. What you find on the mountain will stand here.' : `${f} of ${of} little foxes${slip ? ', a fortune slip folded small' : ''}${wish ? ', and a copy of your wish' : ''}.`,
  f + (slip ? 1 : 0) + (wish ? 1 : 0) === 0 ? '埃をはらわれて、待っている空の棚。山で見つけたものが、ここに並びます。' : `小さな狐が${of}匹のうち${f}匹${slip ? '、小さく折ったおみくじ' : ''}${wish ? '、あなたの願いの写し' : ''}。`);
export const BOOK = T('Guest book', '芳名帳');
export const BOOK_FIRST = T('The first line is a paw print. The second line is empty, and somebody has sharpened the pencil.', '一行目は、足あと。二行目は空いていて、鉛筆が削ってあります。');
export const bookLine = (n: string, day: string): Text => T(`After the paw print: ${n}, ${day}.`, `足あとの次に、${n}　${day}。`);
export const FOX = [T('The little fox leans into your hand.', '小さな狐が、手に寄りかかってきます。'), T('It closes its eyes. You have been chosen.', '目を閉じました。どうやら選ばれたようです。'), T('It smells of leaves and warm stone.', '葉っぱと、日なたの石のにおい。')];
export const POND = T('Four koi, one cloud. The cloud is the slow one.', '鯉が四匹、雲がひとつ。ゆっくりなのは雲のほう。');
export const DAWN = T('You slept until dawn.', '夜明けまで眠りました。');
