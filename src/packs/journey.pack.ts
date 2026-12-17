import type { JourneyPack } from './schema';

/**
 * The journey: five stages that climb the mountain once, through all four eras. Each stage is found, read and solved on foot; its
 * machine then starts the time travel to the next stage's era. The story is invented. The symbols are not: Inari's foxes carry a
 * sheaf of rice, a granary key, a jewel and a scroll, and Inari Station opened in 1879.
 */
export const journeyPack: JourneyPack = {
  id: 'closed-circle',
  gateBuild: { seconds: 6, duration: 0.3, spread: 0.4, spreadMeters: 150, jitter: 0.06, effectMeters: 38 },
  guardian: {
    opening: {
      dark: [{ mood: 'worried', en: 'Hey… can you hear me? Please, open your eyes.', ja: 'ねえ…聞こえる？おねがい、目を開けて。' }],
      lying: [
        { mood: 'happy', en: 'You are awake! I was afraid your light had gone out.', ja: '目が覚めた！もう灯が消えたのかと思ったよ。' },
        { you: true, mood: 'worried', en: 'My head… where am I?', ja: '頭が…ここは、どこ？' },
        { mood: 'calm', en: 'On the mountain of Inari. Slowly now. Try to get up.', ja: '稲荷の山だよ。ゆっくり。起きてみて。' },
      ],
      risen: [
        { mood: 'calm', en: 'There. I am the fire guardian of this mountain. And what is your name?', ja: 'よかった。わたしはこの山の火の守り。きみの名前は？' },
        { you: true, mood: 'calm', en: 'My name? My name is…', ja: '名前？わたしの名前は…' },
        { you: true, mood: 'worried', en: 'I do not know. I cannot remember my name. I cannot remember anything!', ja: 'わからない。名前が思い出せない。何も思い出せない！' },
        { mood: 'sad', en: 'Then it took you as well. Time has come apart here, and your memories went with it.', ja: 'きみもか。ここでは時がほどけてしまって、きみの記憶もいっしょに散ったんだ。' },
        { mood: 'calm', en: 'But nothing is lost for good. They lie scattered through four ages of this mountain. We can find them.', ja: 'でも、なくなったわけじゃない。この山の四つの時代に散らばっている。きっと見つかるよ。' },
        { mood: 'happy', en: 'Come, I know the way! Whenever you want a hint, press H.', ja: 'おいで、道は知っているよ！ヒントがほしいときは H を押して。' },
      ],
    },
    back: [{ mood: 'happy', en: 'There you are again! Let us go on. Press H whenever you want a hint.', ja: 'おかえり！つづきから行こう。ヒントがほしいときは H を押して。' }],
    wrong: [
      { mood: 'worried', en: 'Hm, that is not it yet. Do not worry, nothing is broken.', ja: 'うーん、まだちがうみたい。だいじょうぶ、何もこわれていないよ。' },
      { mood: 'sad', en: 'Not this time either. I should have explained it better.', ja: '今度もちがった。もっとうまく教えればよかった。' },
      { mood: 'angry', en: 'This old machine is making fun of us! Once more, and slowly.', ja: 'この古い仕掛け、わたしたちをからかっている！もう一度、ゆっくり。' },
    ],
  },
  stages: [
    {
      id: 'stage-modern', era: 'modern',
      title: { en: 'The Clockwork Shrine', ja: 'からくりの社' },
      intro: { en: 'A small shrine that keeps time has stopped. Three prayer plaques tell how to set it.', ja: '時を刻む小さな社が止まっている。三枚の絵馬が合わせ方を教えてくれる。' },
      checkpoint: { landmark: 'entrance', along: 0, side: 0 },
      clues: [
        { id: 'ema-sheaf', prop: 'ema', place: { landmark: 'entrance', along: 13, side: 3.4 }, mark: '1 · sheaf 稲',
          title: { en: 'A farmer’s plaque', ja: '農家の絵馬' }, hint: { en: 'On the approach, just inside the great gate', ja: '参道、大鳥居のそば' },
          help: [
            { en: 'Look for a wooden plaque on a post. People write their wishes on them.', ja: '柱にかかった木の絵馬をさがして。みんな、そこに願いを書くんだ。' },
            { en: 'It hangs on the right side of the approach, a few steps past the great gate.', ja: '参道の右側、大鳥居を少し過ぎたところにかかっているよ。' },
            { en: 'See the small blue flame on the right? The plaque is under it. Look at it and press E.', ja: '右に小さな青い火が見える？その下が絵馬だよ。見つめて E を押して。' }],
          text: { en: '“First of all, thanks for the rice.” A fox is drawn with a sheaf in its mouth. The first window shows the sheaf.', ja: '「まず、お米に感謝を」。稲穂をくわえた狐の絵。一つ目の窓は稲穂。' } },
        { id: 'ema-key', prop: 'ema', place: { landmark: 'romon', along: 32, side: 4.6 }, mark: '2 · key 鍵',
          title: { en: 'A storekeeper’s plaque', ja: '商人の絵馬' }, hint: { en: 'Behind the Rōmon gate, beside the stone foxes', ja: '楼門の奥、石の狐のそば' },
          help: [
            { en: 'The next plaque belongs to a storekeeper. Go on through the big gate with two floors.', ja: '次は商人の絵馬。二階建ての大きな門をくぐっていこう。' },
            { en: 'Behind the Rōmon gate, look to the right, beside the stone foxes.', ja: '楼門を抜けたら右。石の狐のそばだよ。' },
            { en: 'It is under the small blue flame, right of the path behind the gate. Look at it and press E.', ja: '門の奥、道の右の小さな青い火の下だよ。見つめて E を押して。' }],
          text: { en: '“Then, keep the granary shut.” The fox on the right of the gate holds its key. The second window shows the key.', ja: '「次に、蔵の戸締まりを」。門の右の狐は鍵をくわえている。二つ目の窓は鍵。' } },
        { id: 'ema-jewel', prop: 'ema', place: { landmark: 'honden', along: 8, side: -8.5 }, mark: '3 · jewel 玉',
          title: { en: 'A child’s plaque', ja: '子どもの絵馬' }, hint: { en: 'In front of the main hall', ja: '本殿の前' },
          help: [
            { en: 'The last plaque was written by a child, close to where the god lives.', ja: '最後は子どもの絵馬。神さまのすぐ近くにあるよ。' },
            { en: 'Walk up to the main hall. It stands in the courtyard, on the left.', ja: '本殿まで上がって。境内の左側に立っているよ。' },
            { en: 'Left of the path in front of the main hall, under the small blue flame. Look at it and press E.', ja: '本殿の前、道の左の小さな青い火の下だよ。見つめて E を押して。' }],
          text: { en: '“Last, please make my wish come true.” A round jewel, coloured in red. The third window shows the jewel.', ja: '「さいごに、ねがいがかないますように」。赤くぬられた宝珠。三つ目の窓は玉。' } },
      ],
      machine: {
        id: 'clock-shrine', place: { landmark: 'honden', along: 19, side: 3.6 },
        title: { en: 'The clockwork shrine', ja: 'からくりの社' }, hint: { en: 'At the far end of the courtyard', ja: '境内の奥' },
        help: [
          { en: 'Three plaques, three drums. Each plaque told you one picture.', ja: '絵馬が三枚、筒も三つ。一枚が一つの絵を教えてくれたよ。' },
          { en: 'The order matters. The numbers of your finds, top right, are the numbers of the drums.', ja: '順番が大事。右上の手がかりの番号が、そのまま筒の番号だよ。' },
          { en: 'First drum 稲, second drum 鍵, third drum 玉. Look at a drum and press E until it fits.', ja: '一つ目は稲、二つ目は鍵、三つ目は玉。筒を見つめて、合うまで E を押して。' }],
        text: { en: 'Turn the three drums to what the plaques told you.', ja: '絵馬のとおりに三つの筒を回そう。' },
        puzzle: { kind: 'dials', options: ['稲', '鍵', '玉', '巻'], prefix: '', start: [3, 0, 1], answer: [0, 1, 2] },
      },
      solved: { en: 'The drums lock, and the years begin to run backwards.', ja: '筒が止まり、年月が巻き戻りはじめる。' },
      next: 'stage-edo',
    },
    {
      id: 'stage-edo', era: 'edo',
      title: { en: 'The Season Bells', ja: '四季の鈴' },
      intro: { en: 'Two gates out of three are gone: they have not been given yet. Pilgrims left verses about the bells at the inner shrine.', ja: '鳥居の三つに二つは、まだ奉納されていない。奥社の鈴について、参拝者が歌を残している。' },
      checkpoint: { landmark: 'honden', along: 22, side: 0 },
      clues: [
        { id: 'scroll-spring', prop: 'scroll', place: { landmark: 'senbon', along: -6, side: 2.2 }, mark: '1 · spring 春',
          title: { en: 'First verse', ja: '一の歌' }, hint: { en: 'Where the thousand gates begin', ja: '千本鳥居の入口' },
          help: [
            { en: 'A pilgrim left a poem here. Look for paper hanging beside the path.', ja: '参拝者が歌を残したんだ。道ばたの紙をさがして。' },
            { en: 'Go to where the long rows of gates begin, and look to the right before you walk in.', ja: '長い鳥居の列がはじまるところへ。入る前に右を見て。' },
            { en: 'It is under the small blue flame, right in front of the first gates. Look at it and press E.', ja: '最初の鳥居の手前、小さな青い火の下だよ。見つめて E を押して。' }],
          text: { en: '“First ring for spring: the mountain god walks down to the fields.”', ja: '「一に春、山の神さま里へ下り」' } },
        { id: 'scroll-autumn', prop: 'scroll', place: { landmark: 'senbon', along: 110, side: -2.2 }, mark: '2 · autumn 秋',
          title: { en: 'Second verse', ja: '二の歌' }, hint: { en: 'Half way through the thousand gates', ja: '千本鳥居の中ほど' },
          help: [
            { en: 'The second verse hangs inside the tunnel of gates.', ja: '二つ目の歌は、鳥居のトンネルの中にあるよ。' },
            { en: 'Walk about half way through and keep an eye on the left side.', ja: '半分くらい進んで、左側をよく見ていて。' },
            { en: 'A blue flame burns above it, on the left between the gates. Look at the paper and press E.', ja: '左の鳥居のあいだ、青い火の下だよ。紙を見つめて E を押して。' }],
          text: { en: '“Then ring for autumn: the rice is in, and the god climbs home.”', ja: '「二に秋や、稲を納めて山へ帰り」' } },
        { id: 'scroll-winter', prop: 'scroll', place: { landmark: 'senbon', along: 225, side: 2.2 }, mark: '3 · winter 冬',
          title: { en: 'Third verse', ja: '三の歌' }, hint: { en: 'Where the gates end, before the inner shrine', ja: '鳥居の終わり、奥社の手前' },
          help: [
            { en: 'One verse is missing: the last one. Follow the gates to their end.', ja: 'あと一つ、最後の歌だよ。鳥居の終わりまで行こう。' },
            { en: 'It hangs on the right, just before the inner shrine.', ja: '奥社のすぐ手前、右側にかかっているよ。' },
            { en: 'Right side, under the blue flame, where the last gates stand. Look at it and press E.', ja: '最後の鳥居のところ、右の青い火の下だよ。見つめて E を押して。' }],
          text: { en: '“Last ring for winter: the mountain sleeps. Summer has no need of a bell; the cicadas see to it.”', ja: '「三に冬、山は眠りぬ。夏は蝉にまかせて鈴いらず」' } },
      ],
      machine: {
        id: 'season-bells', place: { landmark: 'okusha', along: 8, side: -2.4 },
        title: { en: 'The season bells', ja: '四季の鈴' }, hint: { en: 'At the inner shrine', ja: '奥社' },
        help: [
          { en: 'Every verse names a season. The bells want to hear them in the order of the poem.', ja: 'どの歌も季節をうたっている。歌の順に鳴らしてほしいんだ。' },
          { en: 'Four bells, but only three verses. One season needs no bell; the third verse says which.', ja: '鈴は四つ、歌は三つ。一つだけ鳴らさない季節がある。三の歌を思い出して。' },
          { en: 'Strike 春, then 秋, then 冬. Leave 夏 alone.', ja: '春、秋、冬の順に鳴らして。夏には触らないで。' }],
        text: { en: 'Strike the bells in the order of the verses.', ja: '歌の順に鈴を鳴らそう。' },
        puzzle: { kind: 'sequence', options: ['春', '夏', '秋', '冬'], answer: [0, 2, 3] },
      },
      solved: { en: 'The last note does not fade. New gates are being carried up the mountain.', ja: '最後の音が消えない。新しい鳥居が山へ運ばれてくる。' },
      next: 'stage-meiji',
    },
    {
      id: 'stage-meiji', era: 'meiji',
      title: { en: 'The Telegraph Clock', ja: '電信時計' },
      intro: { en: 'Merchants are filling the gaps with new gates, and steam has reached the valley. A clock at the crossing waits for one year.', ja: '商人の寄進で鳥居が増え、谷には汽車が着いた。四ツ辻の時計は、ある年を待っている。' },
      checkpoint: { landmark: 'okusha', along: 4, side: 0 },
      clues: [
        { id: 'letter-eight', prop: 'letter', place: { landmark: 'okusha', along: 34, side: 2.5 }, mark: '18··',
          title: { en: 'A clerk’s letter', ja: '書記の手紙' }, hint: { en: 'At the foot of the stairs above the inner shrine', ja: '奥社の上、石段の登り口' },
          help: [
            { en: 'People lost their papers on the stairs. Each one knows part of a year.', ja: '石段で紙を落とした人たちがいる。どれも、ある年の一部を知っているよ。' },
            { en: 'Climb on from the inner shrine. The first paper is at the foot of the stairs, on the right.', ja: '奥社から上へ。一枚目は石段の登り口、右側だよ。' },
            { en: 'Right of the first steps, under the small blue flame. Look at the letter and press E.', ja: '登り口の右、小さな青い火の下だよ。手紙を見つめて E を押して。' }],
          text: { en: '“We now count by the western year as well. It begins with 18.” The wheel after the 1 must show 8.', ja: '「西洋の年でも数えることになった。十八で始まる」。1の次の輪は8。' } },
        { id: 'letter-seven', prop: 'letter', place: { landmark: 'okusha', along: 92, side: -2.5 }, mark: '187·',
          title: { en: 'A telegram', ja: '電報' }, hint: { en: 'Further up the stairs', ja: '石段の途中' },
          help: [
            { en: 'The second paper came by wire, all in capitals. It is further up.', ja: '二枚目は電線で届いた紙。もっと上だよ。' },
            { en: 'Keep climbing and watch the left side of the stairs.', ja: '登りつづけて、石段の左側を見ていて。' },
            { en: 'Left of the stairs, under the blue flame. Look at the telegram and press E.', ja: '石段の左、青い火の下だよ。電報を見つめて E を押して。' }],
          text: { en: '“LINE SOUTH FROM KYOTO OPENS THIS DECADE STOP THE SEVENTIES STOP” The next wheel must show 7.', ja: '「京都ヨリ南ヘノ線 七〇年代ニ開ク」。次の輪は7。' } },
        { id: 'letter-nine', prop: 'letter', place: { landmark: 'okusha', along: 150, side: 2.5 }, mark: '1879',
          title: { en: 'A platform ticket', ja: '駅の切符' }, hint: { en: 'Near the top of the stairs', ja: '石段を登りきる手前' },
          help: [
            { en: 'The last paper is a ticket, for a train that had only just arrived.', ja: '最後は切符。走りはじめたばかりの汽車のものだよ。' },
            { en: 'It is close to the top of the stairs, on the right.', ja: '石段を登りきる少し手前、右側だよ。' },
            { en: 'Right of the stairs, under the blue flame. Look at the ticket and press E.', ja: '石段の右、青い火の下だよ。切符を見つめて E を押して。' }],
          text: { en: 'Inari Station, opened 1879. One year before eighty. The last wheel must show 9.', ja: '稲荷停車場、1879年開業。最後の輪は9。' } },
      ],
      machine: {
        id: 'telegraph-clock', place: { landmark: 'yotsutsuji', along: 2, side: -3.6 },
        title: { en: 'The telegraph clock', ja: '電信時計' }, hint: { en: 'At the Yotsutsuji crossing', ja: '四ツ辻' },
        help: [
          { en: 'The three papers speak of one year. Each of them gives you one wheel.', ja: '三枚の紙は同じ年のことを言っている。一枚で輪が一つ決まるよ。' },
          { en: 'It is the year the railway station of Inari opened. Read the ticket once more.', ja: '稲荷の駅が開いた年だよ。切符をもう一度読んでみて。' },
          { en: 'Set the wheels to 8, 7 and 9, so that the clock shows 1879.', ja: '輪を8、7、9に合わせて。時計が1879になるように。' }],
        text: { en: 'Set the year the railway reached Inari.', ja: '鉄道が稲荷に着いた年に合わせよう。' },
        puzzle: { kind: 'dials', options: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], prefix: '1', start: [6, 5, 0], answer: [8, 7, 9] },
      },
      solved: { en: 'The clock runs on: past today, and past everyone who keeps the mountain.', ja: '時計は進みつづける。今日を越え、山を守る人びとを越えて。' },
      next: 'stage-future',
    },
    {
      id: 'stage-future', era: 'future',
      title: { en: 'The Broken Ring', ja: '壊れた時の輪' },
      intro: { en: 'No one has mended anything for a hundred years. The ring on the summit could still turn, if its three pieces were put back.', ja: '百年のあいだ、誰も直していない。山頂の輪は、三つのかけらが戻ればまた回る。' },
      checkpoint: { landmark: 'yotsutsuji', along: 6, side: 0 },
      clues: [
        { id: 'relic-jewel', prop: 'relic', place: { landmark: 'yotsutsuji', along: 17, side: 4.6 }, mark: 'jewel 玉',
          title: { en: 'The jewel', ja: '宝珠' }, hint: { en: 'On the edge of the crossing, above the drowned city', ja: '四ツ辻の端、街を見おろすところ' },
          help: [
            { en: 'The foxes used to carry three things. They are still here, somewhere.', ja: '狐たちが持っていた三つのもの。まだどこかにあるよ。' },
            { en: 'The jewel floats at the edge of this crossing, where you can see the drowned city.', ja: '宝珠は四ツ辻の端、沈んだ街が見えるところに浮かんでいる。' },
            { en: 'Go right, to the edge, under the blue flame. Look at the jewel and press E to take it.', ja: '右の端、青い火の下だよ。宝珠を見つめて E で手に取って。' }],
          text: { en: 'It is warm, as if it had been waiting. You take it with you.', ja: '待っていたかのように温かい。持っていこう。' } },
        { id: 'relic-key', prop: 'relic', place: { landmark: 'yotsutsuji', along: 105, side: -2.3 }, mark: 'key 鍵',
          title: { en: 'The key', ja: '鍵' }, hint: { en: 'Among the fallen gates on the upper stairs', ja: '上の石段、倒れた鳥居のあたり' },
          help: [
            { en: 'The key fell together with the gates.', ja: '鍵は、鳥居といっしょに落ちてしまった。' },
            { en: 'Climb the upper stairs to where the gates lie, and look on the left.', ja: '上の石段を、鳥居が倒れているところまで。左側を見て。' },
            { en: 'Left of the stairs, under the blue flame. Look at the key and press E to take it.', ja: '石段の左、青い火の下だよ。鍵を見つめて E で手に取って。' }],
          text: { en: 'A granary key, green with age. It has nothing left to lock. You take it with you.', ja: '緑青のふいた蔵の鍵。もう閉じるものはない。持っていこう。' } },
        { id: 'relic-scroll', prop: 'relic', place: { landmark: 'summit', along: -28, side: 2.3 }, mark: 'scroll 巻',
          title: { en: 'The scroll', ja: '巻物' }, hint: { en: 'Below the summit', ja: '山頂の手前' },
          help: [
            { en: 'One piece is left: the scroll with all the names.', ja: '残りは一つ。みんなの名前が書かれた巻物だよ。' },
            { en: 'It is almost at the top, on the right side of the path.', ja: 'もうすぐ山頂、道の右側だよ。' },
            { en: 'Right of the path below the summit, under the blue flame. Look at it and press E to take it.', ja: '山頂の手前、道の右の青い火の下だよ。見つめて E で手に取って。' }],
          text: { en: 'Names of donors, thousands of them, still readable. You take it with you.', ja: '何千もの奉納者の名が、まだ読める。持っていこう。' } },
      ],
      machine: {
        id: 'time-ring', place: { landmark: 'summit', along: 2, side: 2.2 },
        title: { en: 'The ring of time', ja: '時の輪' }, hint: { en: 'On the summit', ja: '山頂' },
        help: [
          { en: 'The ring has three empty places, and you are carrying three things.', ja: '輪には空いたところが三つ。きみは三つのものを持っている。' },
          { en: 'Look at an empty place in the ring. It tells you which piece it wants.', ja: '輪の空いたところを見て。何を戻せばいいか教えてくれるよ。' },
          { en: 'Put back 玉, 鍵 and 巻: look at each place and press E.', ja: '玉、鍵、巻を戻そう。それぞれの場所を見つめて E を押して。' }],
        text: { en: 'Put the three pieces back.', ja: '三つのかけらを戻そう。' },
        puzzle: { kind: 'parts', options: ['玉', '鍵', '巻'] },
      },
      solved: { en: 'The ring turns. The fallen gates get up.', ja: '輪が回り、倒れた鳥居が立ち上がる。' },
      next: 'stage-return',
    },
    {
      id: 'stage-return', era: 'modern',
      title: { en: 'The Closed Circle', ja: '閉じた輪' },
      intro: { en: 'Everything stands again. The mountain is yours to walk; ring the bell when you want to begin once more.', ja: 'すべてが元どおり。山を自由に歩こう。もう一度始めたくなったら鈴を鳴らして。' },
      checkpoint: { landmark: 'summit', along: -2, side: 0 },
      clues: [],
      machine: {
        id: 'circle-bell', place: { landmark: 'summit', along: 2, side: -2.2 },
        title: { en: 'The circle bell', ja: '輪の鈴' }, hint: { en: 'On the summit', ja: '山頂' },
        help: [
          { en: 'Nothing is left to mend. Walk wherever you like.', ja: 'もう直すものはないよ。好きなところを歩いて。' },
          { en: 'If you want to begin again, there is a bell here on the summit.', ja: 'もう一度はじめたくなったら、山頂に鈴があるよ。' },
          { en: 'The bell hangs left of the path at the top. Look at its rope and press E.', ja: '鈴は山頂の道の左。緒を見つめて E を押して。' }],
        text: { en: 'Ring it to begin the journey again.', ja: '鳴らせば、旅がもう一度始まる。' },
        puzzle: { kind: 'pull' },
      },
      solved: { en: 'The circle opens. The first plaque hangs by the great gate again.', ja: '輪がまた開く。一枚目の絵馬は、ふたたび大鳥居のそばに。' },
      next: 'stage-modern',
    },
  ],
  finale: {
    title: { en: 'The circle is closed', ja: '輪が閉じた' },
    text: { en: '2026, as you left it. You have walked the whole mountain, four hundred years of it.', ja: '2026年、旅立ったときのまま。四百年の山を、ひと巡りした。' },
  },
};
