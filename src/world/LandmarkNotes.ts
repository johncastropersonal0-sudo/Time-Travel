/**
 * Short per-era notes shown at landmarks (E). Facts are stated cautiously; era-specific scenery in this world is an
 * artistic reconstruction (see WORLD_NOTES.md), and the Koi Garden is an invention.
 * Index: [Modern, Edo, Meiji, Reclaimed Future (imagined)].
 */
export interface Note { en: string; ja: string }
export const LANDMARK_NOTES: Record<string, [Note, Note, Note, Note]> = {
  entrance: [
    { en: 'The approach to Mt. Inari (about 233 m) begins here. Today the stairs are cut stone with modern handrails and signage.', ja: '稲荷山（標高約233m）への参道の入口。現在は切石の石段と手すり、案内板が整えられています。' },
    { en: 'Pilgrims climbed packed earth and rough stone. Wooden notice boards and paper lanterns, not electric light, marked the way. (Reconstruction.)', ja: '参拝者は土と粗い石の道を登りました。木の高札と提灯が道を示します。（想像復元）' },
    { en: 'After the 1868 separation of Shinto and Buddhism the shrine was reorganised; donations began to upgrade the approach with dressed stone and iron. (Illustrative.)', ja: '1868年の神仏分離ののち社が再編され、寄進で参道は切石や鉄の柵に改められていきます。（イメージ）' },
    { en: 'Imagined future: the stone approach is cracked and green, and the great gate stands beneath a curtain of vine.', ja: '想像上の未来。石の参道はひび割れて苔むし、大鳥居は蔦に覆われています。' },
  ],
  romon: [
    { en: 'The two-storey Rōmon is traditionally dated to 1589 and attributed to a gift from Toyotomi Hideyoshi.', ja: '二層の楼門は天正17年（1589年）、豊臣秀吉の寄進と伝えられます。' },
    { en: 'In the Edo period the gate already framed the main precinct; the courtyard around it here is a reconstruction.', ja: '江戸時代にも楼門は境内の顔でした。周囲の庭は想像復元です。' },
    { en: 'Under the Meiji state-Shinto system the shrine\'s standing changed; the gate itself is far older than the era.', ja: '明治の国家神道のもとで社格は変わりましたが、楼門自体はそれより古いものです。' },
    { en: 'Imagined future: the Rōmon survives under moss, its lacquer faded to rust; the handrails below it are a green-streaked ruin.', ja: '想像上の未来。楼門は苔に覆われ、朱は錆びた色に褪せ、手すりは緑に染まっています。' },
  ],
  honden: [
    { en: 'The main hall is of Nagare-zukuri style, with a flowing asymmetric roof; the present building is commonly dated to 1499.', ja: '本殿は流造。現在の社殿は明応8年（1499年）の再建と伝えられます。' },
    { en: 'Edo-period worshippers offered rice and sake at the hall, where Inari is honoured as a deity of grain and trade.', ja: '稲荷は五穀と商売の神。江戸の参拝者も米や酒を供えました。' },
    { en: 'In Meiji times merchant patronage grew, and offerings of lanterns and gates multiplied around the hall.', ja: '明治には商人の信仰が広がり、灯籠や鳥居の奉納が増えました。' },
    { en: 'Imagined future: ferns grow through the courtyard stone and the roofs are thick with moss.', ja: '想像上の未来。境内の石の間からシダが伸び、屋根は厚い苔に覆われています。' },
  ],
  senbon: [
    { en: 'Each vermilion torii is a donation, with the donor and date written on the back. Thousands now form the tunnels.', ja: '朱の鳥居はすべて奉納で、裏面に奉納者と年月が記されます。今では何千基もがトンネルを成します。' },
    { en: 'Donating gates was spreading by this period, but the tunnels were sparser and the pigment weathered and mossy. (Reconstruction.)', ja: 'この頃には鳥居の奉納が広まりつつありましたが、まだまばらで、顔料は風雨で色褪せ苔むしていました。（想像復元）' },
    { en: 'Meiji-era patronage filled the path with freshly lacquered gates beside older Edo ones. (Illustrative.)', ja: '明治期の寄進で新しく漆を塗った鳥居が増え、古い江戸期のものと並びました。（イメージ）' },
    { en: 'Imagined future: the tunnels have broken apart. Gates lean, split and lie in the weeds while vines climb the standing ones.', ja: '想像上の未来。鳥居のトンネルは崩れ、傾き、裂け、倒れ、残った柱には蔦が這います。' },
  ],
  okusha: [
    { en: 'Okusha Hōhaisho: the pair of Omokaru-ishi lanterns. A wish is said to come true if the stone feels lighter than you expected.', ja: '奥社奉拝所の「おもかる石」。持ち上げて思ったより軽ければ願いが叶うと言われます。' },
    { en: 'Pilgrims of the Edo period came here to pray before continuing the mountain circuit. Stone lanterns stood among moss and cedar.', ja: '江戸の参拝者は山巡りの前にここで祈りました。苔と杉の間に石灯籠が立ち並びます。' },
    { en: 'Meiji pilgrims found brighter lamps along the path, set among older stone lanterns.', ja: '明治の参拝者は、古い石灯籠に混じる明るい灯火を見たことでしょう。' },
    { en: 'Imagined future: the Omokaru-ishi lanterns are furred with moss, and no lamp here has been lit in a long time.', ja: '想像上の未来。おもかる石の灯籠は苔に覆われ、長く火が灯されていません。' },
  ],
  yotsutsuji: [
    { en: 'A four-way crossing halfway up the mountain with a view over Kyoto. The skyline here is simplified.', ja: '山中ほどの四ツ辻。京都の街を見渡せます。街並みは簡略化しています。' },
    { en: 'Before the railways, the valley below was villages and rice fields. (Reconstruction.)', ja: '鉄道以前、眼下は村と田畑でした。（想像復元）' },
    { en: 'Meiji brought rail lines and brick buildings to the edge of the old city. (Illustrative.)', ja: '明治になり、旧市街の端に鉄道と煉瓦造の建物が現れました。（イメージ）' },
    { en: 'Imagined future: the towers of old Kyoto stand silent in the haze, taken over by green.', ja: '想像上の未来。霞の向こうに、緑に呑まれた旧京都の塔が静かに立っています。' },
  ],
  summit: [
    { en: 'Ichinomine, the highest point of the mountain (about 233 m), with a small shrine at the top of the circuit.', ja: '一ノ峰は稲荷山の最高点（約233m）。山巡りの頂に小さな社があります。' },
    { en: 'The summit shrine was reached by steep earthen steps through dense cedar. (Reconstruction.)', ja: '山頂の社へは杉の森を抜ける急な土の階段を登りました。（想像復元）' },
    { en: 'Dressed stone steps began to replace earth on the upper path. (Illustrative.)', ja: '上の道では、土の道が切石の階段に置き換わり始めます。（イメージ）' },
    { en: 'Imagined future: the summit steps vanish under fern and moss; the small shrine still stands.', ja: '想像上の未来。山頂の石段はシダと苔に隠れ、小さな社だけがまだ立っています。' },
  ],
  koi: [
    { en: 'The Zen Koi Garden is a fictional addition and is not part of the real shrine.', ja: '錦鯉の庭は創作で、実際の神社にはありません。' },
    { en: 'The Zen Koi Garden is a fictional addition and is not part of the real shrine.', ja: '錦鯉の庭は創作で、実際の神社にはありません。' },
    { en: 'The Zen Koi Garden is a fictional addition and is not part of the real shrine.', ja: '錦鯉の庭は創作で、実際の神社にはありません。' },
    { en: 'The Zen Koi Garden is a fictional addition and is not part of the real shrine.', ja: '錦鯉の庭は創作で、実際の神社にはありません。' },
  ],
};
