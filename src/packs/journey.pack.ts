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
      title: { en: 'The Fox in the Shadow', ja: '影の狐' },
      intro: { en: 'A paper screen stands empty beside a lantern, and three carved pieces wait in front of it. Two prayer plaques say what to look for.', ja: '紙の衝立が灯のそばに立ち、その前に三つの木片が並んでいる。二枚の絵馬が、何をさがすか教えてくれる。' },
      checkpoint: { landmark: 'entrance', along: 0, side: 0 },
      clues: [
        { id: 'ema-look', prop: 'ema', place: { landmark: 'entrance', along: 13, side: 3.4 }, mark: '1 · looks left 左',
          title: { en: 'A child’s plaque', ja: '子どもの絵馬' }, hint: { en: 'On the approach, just inside the great gate', ja: '参道、大鳥居のそば' },
          help: [
            { en: 'Look for a wooden plaque on a post. People write their wishes on them.', ja: '柱にかかった木の絵馬をさがして。みんな、そこに願いを書くんだ。' },
            { en: 'It hangs on the right side of the approach, a few steps past the great gate.', ja: '参道の右側、大鳥居を少し過ぎたところにかかっているよ。' },
            { en: 'See the small blue flame on the right? The plaque is under it. Look at it and press E.', ja: '右に小さな青い火が見える？その下が絵馬だよ。見つめて E を押して。' }],
          text: { en: '“Please let me see the white fox again.” A child has drawn it from memory: a long, slim fox that looks to the left, its ears pointed.', ja: '「もう一度、白い狐に会えますように」。子どもが思い出して描いた、左を向く細長い狐。耳はとがっている。' } },
        { id: 'ema-tail', prop: 'ema', place: { landmark: 'romon', along: 32, side: 4.6 }, mark: '2 · tail high 尾',
          title: { en: 'An old woman’s plaque', ja: 'おばあさんの絵馬' }, hint: { en: 'Behind the Rōmon gate, beside the stone foxes', ja: '楼門の奥、石の狐のそば' },
          help: [
            { en: 'The next plaque is an old one. Go on through the big gate with two floors.', ja: '次は古い絵馬。二階建ての大きな門をくぐっていこう。' },
            { en: 'Behind the Rōmon gate, look to the right, beside the stone foxes.', ja: '楼門を抜けたら右。石の狐のそばだよ。' },
            { en: 'It is under the small blue flame, right of the path behind the gate. Look at it and press E.', ja: '門の奥、道の右の小さな青い火の下だよ。見つめて E を押して。' }],
          text: { en: '“A fox keeps its tail high, like a flame, so that the dark cannot find it.” Its feet stand on the ground, and its tail rises behind.', ja: '「狐は尾を炎のように高く掲げる。闇に見つからぬように」。足は地につき、尾は後ろへ高く立つ。' } },
      ],
      machine: {
        id: 'shadow-fox', place: { landmark: 'honden', along: 19, side: 3.6 },
        title: { en: 'The shadow screen', ja: '影の衝立' }, hint: { en: 'At the far end of the courtyard', ja: '境内の奥' },
        help: [
          { en: 'The lantern throws the shadows of the three pieces on the paper. Something is hiding in them.', ja: '灯が三つの木片の影を紙に映している。影の中に、何かが隠れているよ。' },
          { en: 'Turn the pieces, one at a time, until the shadows join into one fox. It looks to the left, with its tail held high.', ja: '木片を一つずつ回して、影をつなげよう。左を向いた、尾の高い狐になるはず。' },
          { en: 'Turn the first piece 2 times, the second 1 time and the third 3 times. Look at a piece and press E for each turn.', ja: '一つ目は2回、二つ目は1回、三つ目は3回回して。木片を見つめて、一回ごとに E を押して。' }],
        text: { en: 'Turn the three pieces until their shadows make one fox.', ja: '三つの木片を回して、影を一匹の狐にしよう。' },
        puzzle: { kind: 'tiles', turns: 4, start: [0, 0, 0], answer: [2, 1, 3] },
      },
      solved: { en: 'The fox looks back at you. The lantern flares, and the years begin to run backwards.', ja: '影の狐がこちらを見る。灯が燃え上がり、年月が巻き戻りはじめる。' },
      memory: [
        { mood: 'happy', en: 'The fox! It is only a shadow, but it looks right at you.', ja: '狐だ！ただの影なのに、まっすぐきみを見ているよ。' },
        { mood: 'calm', en: 'Wait… there is something in it. A small hand held by an old, warm hand, and a lantern between them.', ja: '待って…影の中に何かある。古くてあたたかい手に包まれた、小さな手。二人のあいだに、ひとつの灯。' },
        { mood: 'happy', en: 'That is your first memory: you came to this mountain to keep a promise!', ja: 'それがきみの最初の記憶。きみは、約束を守るためにこの山へ来たんだ！' },
      ],
      next: 'stage-edo',
    },
    {
      id: 'stage-edo', era: 'edo',
      title: { en: 'Water for the Rice', ja: '稲への水' },
      intro: { en: 'Three fields are dry and the mill-wheel stands still, though the stream is full. Two old scrolls tell how the sluices work.', ja: '川には水があるのに、田は三つとも乾き、水車も止まっている。二つの古い巻物が、水門のしくみを教えてくれる。' },
      checkpoint: { landmark: 'honden', along: 22, side: 0 },
      clues: [
        { id: 'scroll-thirst', prop: 'scroll', place: { landmark: 'senbon', along: -6, side: 2.2 }, mark: '1 · four boards 板',
          title: { en: 'The farmers’ verse', ja: '農夫の歌' }, hint: { en: 'Where the thousand gates begin', ja: '千本鳥居の入口' },
          help: [
            { en: 'A pilgrim left a poem here. Look for paper hanging beside the path.', ja: '参拝者が歌を残したんだ。道ばたの紙をさがして。' },
            { en: 'Go to where the long rows of gates begin, and look to the right before you walk in.', ja: '長い鳥居の列がはじまるところへ。入る前に右を見て。' },
            { en: 'It is under the small blue flame, right in front of the first gates. Look at it and press E.', ja: '最初の鳥居の手前、小さな青い火の下だよ。見つめて E を押して。' }],
          text: { en: '“Three fields thirst, and the mill-wheel waits. Open every board, and the rice will sing.”', ja: '「田は三つ、水車はひとつ。板をみな開けば、稲は歌う」' } },
        { id: 'scroll-cords', prop: 'scroll', place: { landmark: 'senbon', along: 225, side: 2.2 }, mark: '2 · cords 縄',
          title: { en: 'The water keeper’s note', ja: '水守の覚え書き' }, hint: { en: 'Where the gates end, before the inner shrine', ja: '鳥居の終わり、奥社の手前' },
          help: [
            { en: 'One note is left: the water keeper’s. Follow the gates to their end.', ja: 'あと一つ、水守の覚え書きだよ。鳥居の終わりまで行こう。' },
            { en: 'It hangs on the right, just before the inner shrine.', ja: '奥社のすぐ手前、右側にかかっているよ。' },
            { en: 'Right side, under the blue flame, where the last gates stand. Look at it and press E.', ja: '最後の鳥居のところ、右の青い火の下だよ。見つめて E を押して。' }],
          text: { en: '“A lever pulls its cords, and a cord lifts a shut board but lowers an open one. Follow the cords with your eyes before you pull.”', ja: '「てこは縄を引く。縄は、閉じた板を上げ、開いた板を下ろす。引く前に、縄を目でたどれ」' } },
      ],
      machine: {
        id: 'sluice-works', place: { landmark: 'okusha', along: 8, side: -2.4 },
        title: { en: 'The sluice works', ja: '水門の仕掛け' }, hint: { en: 'At the inner shrine', ja: '奥社' },
        help: [
          { en: 'Four boards hold the water back: three for the fields, one for the wheel. All four have to be open at the same time.', ja: '水をせき止める板は四枚。田が三つと、水車が一つ。四枚ぜんぶ同時に開けたいんだ。' },
          { en: 'Each lever pulls cords, and a cord flips a board: shut becomes open, open becomes shut. Follow the cords to see which boards a lever moves.', ja: 'てこごとに縄がつながっていて、縄は板を逆にする。閉じていれば開き、開いていれば閉じる。縄をたどって、どの板が動くか見てみよう。' },
          { en: 'Pull levers 1, 2 and 4, one after the other. Look at a lever and press E.', ja: 'てこ1、2、4を順に引いて。てこを見つめて E を押して。' }],
        text: { en: 'Open all four boards at once: the three fields and the wheel.', ja: '四枚の板を同時に開けよう。三つの田と、水車。' },
        puzzle: { kind: 'sluice', links: [[0, 1], [1, 2], [2, 3], [0, 1, 3]], start: [1, 0, 0, 0] },
      },
      solved: { en: 'Water runs into every field and the wheel turns. Far below, new gates are being carried up the mountain.', ja: '水がすべての田に流れ、水車が回りだす。はるか下で、新しい鳥居が山へ運ばれてくる。' },
      memory: [
        { mood: 'happy', en: 'The rice is drinking! Look how green it turns.', ja: '稲が水を飲んでいる！こんなに青くなったよ。' },
        { mood: 'calm', en: 'And I can see people in these fields, bent over the rice. They carry water up the mountain, one bucket at a time. They have your eyes.', ja: 'この田んぼに人たちが見える。かがんで稲の世話をしている。バケツ一杯ずつ、山へ水を運んでいる。きみと同じ目をしているよ。' },
        { mood: 'happy', en: 'That is your second memory: your family has cared for this mountain for centuries!', ja: 'それが二つ目の記憶。きみの家族は、何百年も、この山を守ってきたんだ！' },
      ],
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
      memory: [],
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
      memory: [],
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
      memory: [],
      next: 'stage-modern',
    },
  ],
  finale: {
    title: { en: 'The circle is closed', ja: '輪が閉じた' },
    text: { en: '2026, as you left it. You have walked the whole mountain, four hundred years of it.', ja: '2026年、旅立ったときのまま。四百年の山を、ひと巡りした。' },
  },
};
