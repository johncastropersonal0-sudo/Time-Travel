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
        { mood: 'happy', en: 'That is your first memory: your family has cared for this mountain for centuries!', ja: 'それが最初の記憶。きみの家族は、何百年も、この山を守ってきたんだ！' },
      ],
      next: 'stage-meiji',
    },
    {
      id: 'stage-meiji', era: 'meiji',
      title: { en: 'The Telegraph', ja: '電信' },
      intro: { en: 'Merchants are filling the gaps with new gates, and the first wire has reached Inari. A telegraph desk waits at the crossing, and a message is coming down the line.', ja: '商人の寄進で鳥居が増え、稲荷にも最初の電線が届いた。四ツ辻の電信机が、線を伝わる知らせを待っている。' },
      checkpoint: { landmark: 'okusha', along: 4, side: 0 },
      clues: [
        { id: 'letter-wire', prop: 'letter', place: { landmark: 'okusha', along: 34, side: 2.5 }, mark: '・―',
          title: { en: 'A clerk’s letter', ja: '書記の手紙' }, hint: { en: 'At the foot of the stairs above the inner shrine', ja: '奥社の上、石段の登り口' },
          help: [
            { en: 'People lost their papers on the stairs. This one is a clerk’s.', ja: '石段で紙を落とした人たちがいる。これは書記のものだよ。' },
            { en: 'Climb on from the inner shrine. The first paper is at the foot of the stairs, on the right.', ja: '奥社から上へ。一枚目は石段の登り口、右側だよ。' },
            { en: 'Right of the first steps, under the small blue flame. Look at the letter and press E.', ja: '登り口の右、小さな青い火の下だよ。手紙を見つめて E を押して。' }],
          text: { en: '“The new wire speaks in only two sounds: a short one and a long one. Listen to the whole message before you answer.”', ja: '「新しい電線は、二つの音でしか話さない。短い音と、長い音。答える前に、知らせを最後まで聞くこと」' } },
        { id: 'letter-answer', prop: 'letter', place: { landmark: 'okusha', along: 92, side: -2.5 }, mark: '返',
          title: { en: 'A telegram', ja: '電報' }, hint: { en: 'Further up the stairs', ja: '石段の途中' },
          help: [
            { en: 'The second paper came by wire, all in capitals. It is further up.', ja: '二枚目は電線で届いた紙。もっと上だよ。' },
            { en: 'Keep climbing and watch the left side of the stairs.', ja: '登りつづけて、石段の左側を見ていて。' },
            { en: 'Left of the stairs, under the blue flame. Look at the telegram and press E.', ja: '石段の左、青い火の下だよ。電報を見つめて E を押して。' }],
          text: { en: '“ANSWER IN THE SAME WORDS STOP NOTHING IS CHECKED UNTIL THE LAST TAP STOP A WRONG MESSAGE IS WIPED FROM THE LINE STOP”', ja: '「同ジ調子デ返セ。最後ノ一打マデ何モ確カメヌ。誤リハ線カラ消エル」' } },
      ],
      machine: {
        id: 'telegraph-desk', place: { landmark: 'yotsutsuji', along: 2, side: -3.6 },
        title: { en: 'The telegraph desk', ja: '電信机' }, hint: { en: 'At the Yotsutsuji crossing', ja: '四ツ辻' },
        help: [
          { en: 'The telegraph speaks in two sounds, short and long. Press the listen button, and watch the lamp as well as the sound.', ja: '電信は短い音と長い音だけで話す。聞くボタンを押して、音だけでなくランプも見ていて。' },
          { en: 'Listen once, then answer on the short and long keys in the same order. Nothing counts until you have tapped as many as you heard.', ja: '一度聞いてから、短い鍵と長い鍵で同じ順に返そう。聞いた数だけ叩くまでは、何も判定されないよ。' },
          { en: 'Tap: short, short, long, short, long, long. Look at a key and press E for each tap.', ja: '短、短、長、短、長、長の順に叩いて。鍵を見つめて、一回ごとに E を押して。' }],
        text: { en: 'Listen to the message, then tap it back.', ja: '知らせを聞いて、同じ調子で叩き返そう。' },
        puzzle: { kind: 'telegraph', pattern: [0, 0, 1, 0, 1, 1] },
      },
      solved: { en: 'The wire goes quiet, then one long note rings out. Time hurries on, to the day you know.', ja: '線が静まり、長い音がひとつ響く。時は進み、見慣れた今日へとたどり着く。' },
      memory: [
        { mood: 'happy', en: 'It answered! The whole wire is singing.', ja: '返事が来た！線がぜんぶ歌っている。' },
        { mood: 'calm', en: 'Listen. A message comes down the line, in a voice I know: “Do not let the fire go out.”', ja: '聞いて。線を伝わって、知っている声が届く。「火を絶やさないで」。' },
        { mood: 'sad', en: 'It was a message for the keeper of a flame. Someone trusted that flame to you.', ja: 'それは、火を守る者への知らせ。だれかが、その火をきみに託したんだ。' },
        { mood: 'happy', en: 'That is your second memory. Two are back, and three are left!', ja: 'それが二つ目の記憶。二つ戻った。あと三つだよ！' },
      ],
      next: 'stage-modern',
    },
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
      solved: { en: 'The fox looks back at you. The lantern flares, and the years rush on, far past today.', ja: '影の狐がこちらを見る。灯が燃え上がり、年月が今日をはるかに越えて走りだす。' },
      memory: [
        { mood: 'happy', en: 'The fox! It is only a shadow, but it looks right at you.', ja: '狐だ！ただの影なのに、まっすぐきみを見ているよ。' },
        { mood: 'calm', en: 'Wait… there is something in it. A small hand held by an old, warm hand, and a lantern between them.', ja: '待って…影の中に何かある。古くてあたたかい手に包まれた、小さな手。二人のあいだに、ひとつの灯。' },
        { mood: 'happy', en: 'That is your third memory: you came to this mountain to keep a promise! Three are back, and two are left!', ja: 'それが三つ目の記憶。きみは、約束を守るためにこの山へ来たんだ！三つ戻った。あと二つだよ！' },
      ],
      next: 'stage-future',
    },
    {
      id: 'stage-future', era: 'future',
      title: { en: 'What Once Stood Here', ja: 'かつて、ここに' },
      intro: { en: 'No one has mended anything for a hundred years. On the old landing, blue ghosts show how things stood in 2026, and the broken pieces lie where they fell.', ja: '百年のあいだ、誰も直していない。古い踊り場には、2026年の姿が青い幻となって浮かび、壊れたかけらが落ちたまま眠っている。' },
      checkpoint: { landmark: 'yotsutsuji', along: 6, side: 0 },
      clues: [
        { id: 'relic-light', prop: 'relic', place: { landmark: 'yotsutsuji', along: 17, side: 4.6 }, mark: 'jewel 玉',
          title: { en: 'The warm jewel', ja: '温かい宝珠' }, hint: { en: 'On the edge of the crossing, above the drowned city', ja: '四ツ辻の端、街を見おろすところ' },
          help: [
            { en: 'The foxes used to carry a jewel. It is still here, somewhere.', ja: '狐たちが持っていた宝珠。まだどこかにあるよ。' },
            { en: 'The jewel floats at the edge of this crossing, where you can see the drowned city.', ja: '宝珠は四ツ辻の端、沈んだ街が見えるところに浮かんでいる。' },
            { en: 'Go right, to the edge, under the blue flame. Look at the jewel and press E to take it.', ja: '右の端、青い火の下だよ。宝珠を見つめて E で手に取って。' }],
          text: { en: 'It is warm, and the blue light of the guardian makes it glow. Where that light falls, ruins remember how they stood. You take it with you.', ja: '温かく、火の守りの青い光で輝く。その光が届くところでは、廃墟が昔の姿を思い出す。持っていこう。' } },
        { id: 'relic-list', prop: 'relic', place: { landmark: 'summit', along: -28, side: 2.3 }, mark: 'scroll 巻',
          title: { en: 'The scroll of the landing', ja: '踊り場の巻物' }, hint: { en: 'Below the summit', ja: '山頂の手前' },
          help: [
            { en: 'One more thing to find: a scroll that lists what stood on the landing.', ja: 'もう一つ、踊り場にあったものを記した巻物があるよ。' },
            { en: 'It is almost at the top, on the right side of the path.', ja: 'もうすぐ山頂、道の右側だよ。' },
            { en: 'Right of the path below the summit, under the blue flame. Look at it and press E to take it.', ja: '山頂の手前、道の右の青い火の下だよ。見つめて E で手に取って。' }],
          text: { en: '“On the landing stand a stone fox, a lantern and a gate, each one a little broken.” Three things, and three pieces lying somewhere around them. You take it with you.', ja: '「踊り場には、石の狐と灯籠と鳥居。どれも少し壊れている」。三つのものと、そのまわりに落ちた三つのかけら。持っていこう。' } },
      ],
      machine: {
        id: 'old-landing', place: { landmark: 'summit', along: 2, side: 2.2 },
        title: { en: 'The old landing', ja: '古い踊り場' }, hint: { en: 'On the summit', ja: '山頂' },
        help: [
          { en: 'The blue ghosts show how three things stood in 2026. Each ruin is missing one piece.', ja: '青い幻は、2026年の三つの姿。どの廃墟も、かけらが一つ足りない。' },
          { en: 'The broken pieces lie around the landing, glowing. Look at one and press E to carry it, then look at the ghost it belongs to and press E to set it down.', ja: 'かけらは踊り場のまわりに、光って落ちている。見つめて E で持ち上げ、合う幻を見つめて E で置こう。' },
          { en: 'The roof goes on the lantern, the beam on the gate, the head on the stone fox.', ja: '屋根は灯籠に、梁は鳥居に、頭は石の狐に。' }],
        text: { en: 'Carry the three broken pieces back to the things they belong to.', ja: '三つのかけらを、もとのものへ戻そう。' },
        puzzle: { kind: 'restore', pieces: [{ en: 'The lantern’s roof', ja: '灯籠の屋根' }, { en: 'The gate’s beam', ja: '鳥居の梁' }, { en: 'The fox’s head', ja: '狐の頭' }], answer: [1, 2, 0] },
      },
      solved: { en: 'The old landing stands whole in the blue light. The ring of time turns, and the fallen gates get up.', ja: '古い踊り場が、青い光の中でもとの姿に戻る。時の輪が回り、倒れた鳥居が立ち上がる。' },
      memory: [
        { mood: 'sad', en: 'The stones remember. I can see a night at the great gate, long ago.', ja: '石が思い出している。ずっと昔の、大鳥居の夜が見える。' },
        { mood: 'worried', en: 'Someone climbs in the dark, carrying a small flame in both hands. Then the wind comes.', ja: '暗い中を、小さな火を両手に包んで登る人。そこへ、風が吹く。' },
        { mood: 'sad', en: 'The flame goes out in their hands. And that is the moment time broke apart.', ja: '火が、その手の中で消える。そのとき、時がほどけてしまった。' },
        { mood: 'calm', en: 'That someone was you. That is your fourth memory. One is left, the last, and the most important.', ja: 'その人は、きみだった。それが四つ目の記憶。残るはあと一つ。最後の、いちばん大切な記憶。' },
      ],
      next: 'stage-return',
    },
    {
      id: 'stage-return', era: 'modern',
      title: { en: 'The Gate With Your Name', ja: '名前のある門' },
      intro: { en: 'Back in 2026, at the top of the mountain. A gate stands here, and through it the road repeats, gate after gate. Look closely, and choose: go on, or turn back.', ja: '2026年、山の頂上。ここに門が立っていて、その向こうに、鳥居の道がくり返し続いている。よく見て、選ぼう。進むか、引き返すか。' },
      checkpoint: { landmark: 'summit', along: -2, side: 0 },
      clues: [
        { id: 'gate-first', prop: 'ema', place: { landmark: 'okusha', along: 12, side: 3.4 }, mark: 'go on 進',
          title: { en: 'The plaque of the long road', ja: '長い道の絵馬' }, hint: { en: 'Near the inner shrine', ja: '奥社のそば' },
          help: [
            { en: 'There is a plaque about the road at the top. It hangs near the inner shrine.', ja: '頂上の道について書かれた絵馬が、奥社のそばにあるよ。' },
            { en: 'Look beside the path, a little way before the inner shrine, on the right.', ja: '奥社の少し手前、道の右側を見て。' },
            { en: 'Right of the path near the inner shrine, under the blue flame. Look at the plaque and press E.', ja: '奥社のそば、道の右の青い火の下だよ。絵馬を見つめて E を押して。' }],
          text: { en: '“When the road is as it has always been, walk on. Do not be afraid of a road that repeats; the road remembers you.” The ink is faint but the words are warm.', ja: '「道がいつもどおりなら、進みなさい。くり返す道を恐れるな。道はあなたを覚えている」。墨はうすいが、言葉は温かい。' } },
        { id: 'gate-second', prop: 'scroll', place: { landmark: 'summit', along: -14, side: -2.8 }, mark: 'turn back 戻',
          title: { en: 'The scroll of the gate', ja: '門の巻物' }, hint: { en: 'Below the summit', ja: '山頂の手前' },
          help: [
            { en: 'One more thing to read: a scroll that tells when to turn back.', ja: 'もう一つ、引き返すときを記した巻物があるよ。' },
            { en: 'It lies on the left of the path, a little below the summit.', ja: '山頂の少し手前、道の左にあるよ。' },
            { en: 'Left of the path below the summit, under the blue flame. Look at it and press E.', ja: '山頂の手前、道の左の青い火の下だよ。見つめて E を押して。' }],
          text: { en: '“If you see something that belongs to another time, turn back, however small it is. Five true choices in a row, and the last gate will open.”', ja: '「別の時代のものが見えたら、どんなに小さくても引き返しなさい。正しい選びを五つ続ければ、最後の門が開く」。' } },
      ],
      machine: {
        id: 'name-gate', place: { landmark: 'summit', along: 3, side: -3.4 },
        title: { en: 'The gate with your name', ja: '名前のある門' }, hint: { en: 'On the summit', ja: '山頂' },
        help: [
          { en: 'The gate shows the road ahead, one view at a time. Look at each view carefully.', ja: '門は道の先を、ひとつずつ見せてくれる。どの景色もよく見て。' },
          { en: 'If the road is as it should be, press the left button to go on. If something does not belong there, such as a machine, a pole, a flying thing or a glowing sign, press the right one to turn back. A wrong choice starts over.', ja: '道がいつもどおりなら、左のボタンで進む。機械や柱、飛ぶもの、光る看板など、ここにないものがあれば、右のボタンで引き返す。まちがえると最初から。' },
          { en: 'The five views, in order: go forward, turn back, go forward, turn back, turn back.', ja: '五つの景色は順に、進む、引き返す、進む、引き返す、引き返す。' }],
        text: { en: 'Go on when the road is right, turn back when something does not belong. Five right choices open the last gate.', ja: '道が正しければ進み、ここにないものがあれば引き返す。五つ正しく選べば、最後の門が開く。' },
        puzzle: { kind: 'gate', rounds: [0, 1, 0, 3, 2], name: { en: 'Hikaru', ja: '光' } },
      },
      solved: { en: 'The last gate opens, and a name is carved in its old wood.', ja: '最後の門が開き、古い木に、ひとつの名前が刻まれている。' },
      memory: [
        { mood: 'calm', en: 'Look at the plaque of the last gate. There is a name carved on it.', ja: '最後の門の札を見て。名前が刻まれているよ。' },
        { mood: 'happy', en: '{name}. And beside it, a small {mark}: light. That is your name!', ja: '{name}。そのそばに、小さな「{mark}」。ひかり。それが、きみの名前！' },
        { you: true, mood: 'happy', en: '{name}… yes. My name is {name}.', ja: '{name}…そう。わたしの名前は、{name}。' },
        { mood: 'sad', en: 'When you were small, you carried a little flame up this mountain, so that it would never go out.', ja: 'まだ小さかったきみは、火を消さないように、小さな炎を抱えてこの山を登った。' },
        { mood: 'happy', en: 'That flame was me. I have been your fire guardian ever since, and I have been waiting for you.', ja: 'その炎が、わたし。それからずっと、きみの火の守りとして、待っていたんだ。' },
        { mood: 'calm', en: 'That is your fifth memory. All five are back. Welcome home, {name}.', ja: 'それが五つ目の記憶。五つすべて戻った。おかえり、{name}。' },
      ],
      next: 'stage-edo',
    },
  ],
  finale: {
    title: { en: 'The circle is closed', ja: '輪が閉じた' },
    text: { en: '2026, as you left it. You have walked the whole mountain, four hundred years of it.', ja: '2026年、旅立ったときのまま。四百年の山を、ひと巡りした。' },
  },
  // after the fifth memory: waking at home, the mother, the guardian's farewell in the mist of the window, and the last screen
  ending: {
    wake: [
      { you: true, mood: 'calm', en: '…Was it a dream? The light is so warm.', ja: '…夢だったの？ あたたかい光。' },
    ],
    mom: [
      { mom: true, mood: 'happy', en: 'Good morning, {name}. Breakfast is ready, so eat while it is warm.', ja: '{name}、おはよう。朝ごはんができたわよ。あったかいうちに食べてね。' },
      { mom: true, mood: 'happy', en: 'You were talking in your sleep about a little flame. It must have been a good dream.', ja: '寝言で、小さな炎の話をしていたわよ。きっと、いい夢だったのね。' },
    ],
    write: { en: 'I will always be your protector.', ja: 'わたしは、いつもきみの守り手。' },
    title: { en: 'Fushimi Inari', ja: '伏見稲荷' },
    closing: { en: 'The flame never went out.', ja: '炎は消えなかった。' },
    memories: [
      { en: 'A small hand in an old, warm hand, and a promise to keep.', ja: '古くてあたたかい手に包まれた、小さな手。守るべき約束。' },
      { en: 'Your family has cared for this mountain for centuries.', ja: '家族は、何百年もこの山を守ってきた。' },
      { en: '“Do not let the fire go out.”', ja: '「火を絶やさないで」。' },
      { en: 'The night the flame went out in your hands.', ja: '炎が、手の中で消えた夜。' },
      { en: 'Your name is {name}, marked with {mark}, the light, and the flame was your guardian.', ja: '名前は{name}。「{mark}」、ひかりの印。あの炎は、きみの火の守り。' },
    ],
    credits: [
      { en: 'A walk through Fushimi Inari Taisha, Kyoto, in four times', ja: '四つの時代で歩く、京都・伏見稲荷大社' },
      { en: 'The shrine, the mountain and the people who keep its fire', ja: '山と、社と、火を守る人々に' },
      { en: 'Thank you for walking', ja: 'ここまで歩いてくれて、ありがとう' },
    ],
    walk: { en: 'Walk the mountain', ja: '山を歩く' },
    again: { en: 'Begin again', ja: 'はじめから' },
  },
  // the playable house: what each thing says when looked at with E (src/story/HomeLife.ts); {name} is the player's name
  home: {
    spots: [
    { id: 'futon', title: { en: 'The futon', ja: '布団' }, text: { en: 'Still warm. You woke up here, and a promise woke up with you.', ja: 'まだあたたかい。きみはここで目覚め、約束も一緒に目覚めた。' } },
    { id: 'table', title: { en: 'The low table', ja: 'ちゃぶ台' }, text: { en: 'Two cups, one pot of tea. Someone always sets a place for you.', ja: '湯のみが二つと急須がひとつ。いつも、きみの席が用意されている。' } },
    { id: 'photo', title: { en: 'The photograph', ja: '写真' }, text: { en: 'A small hand held by an old, warm hand, and a lantern between them.', ja: '古くてあたたかい手に包まれた小さな手。二人のあいだに、ひとつの灯。' } },
    { id: 'fox', title: { en: 'The fox figurine', ja: '狐の置物' }, text: { en: 'A little white fox. It looks left, with its tail held high.', ja: '小さな白い狐。左を向き、尻尾を高く掲げている。' } },
    { id: 'lantern', title: { en: 'The lantern', ja: '灯籠' }, text: { en: 'A small lantern, the twin of the one on the mountain. It has never been lit by anyone but you.', ja: '山の灯籠の双子。点けたのは、いつもきみだけ。' } },
    { id: 'lamp', title: { en: 'The paper lamp', ja: '行灯' }, text: { en: 'Its glow is the first thing you saw this morning.', ja: '今朝、最初に見えたのは、この灯りだった。' } },
    { id: 'window', title: { en: 'The window', ja: '窓' }, text: { en: 'Inari mountain in the morning light, with its red gates climbing the slope. The flame is up there, and it is waiting.', ja: '朝の光の中の稲荷山。赤い鳥居が斜面を登っていく。あの火は、頂で待っている。' } },
    { id: 'scroll', title: { en: 'The hanging scroll', ja: '掛け軸' }, text: { en: 'Ink bamboo on paper: it bends in the wind, but it does not break.', ja: '紙に描かれた墨の竹。風にしなっても、折れない。' } },
    { id: 'kitchen', title: { en: 'The kitchen', ja: '台所' }, text: { en: 'Rice, miso, and a kettle that never quite stops singing. Mom cooks here every morning.', ja: 'ごはんと味噌汁、そして歌い続けるやかん。お母さんは毎朝ここで料理をする。' } },
    { id: 'cooker', title: { en: 'The rice cooker', ja: '炊飯器' }, text: { en: 'Full of rice, still warm. Enough for two, always.', ja: '炊きたてのごはん。いつも二人分。' } },
    { id: 'stove', title: { en: 'The stove', ja: 'かまど' }, text: { en: 'The pot is simmering. It smells like the winter you were small.', ja: '鍋がことこと煮えている。小さかった冬の匂いがする。' } },
    { id: 'mom', title: { en: 'Mom', ja: 'お母さん' }, text: { en: '“Welcome home, {name}. Have you eaten? Sit, sit. The mountain will still be there after breakfast.”', ja: '「おかえり、{name}。ごはんは食べた？ほら、座って。山は朝ごはんのあとでも、ちゃんとそこにあるよ。」' } },
    { id: 'sink', title: { en: 'The sink', ja: '流し' }, text: { en: 'Cold water from the mountain spring. It tastes of stone and snow.', ja: '山の湧き水。石と雪の味がする。' } },
    { id: 'shelf', title: { en: 'The shelf of bowls', ja: '器の棚' }, text: { en: 'Blue bowls, one for every winter. The chipped one is yours.', ja: '冬の数だけ並んだ青い器。欠けているのは、きみのもの。' } },
    { id: 'dining', title: { en: 'The kitchen table', ja: '食卓' }, text: { en: 'Four stools, but only two are ever used. Mom keeps the others for guests who never stay.', ja: '四つの腰掛け、使うのはいつも二つだけ。残りは、泊まらない客のために。' } },
    ],
  },
  // the player's own name: asked in the opening, kept only in this browser, carved on the last gate (src/story/PlayerName.ts)
  name: {
    key: 'fushimi.name',
    maxLength: 16,
    fallback: { en: 'Hikaru', ja: 'ヒカル' },
    mark: '光',
    box: {
      title: { en: 'Your name', ja: 'きみの名前' },
      placeholder: { en: 'Type your name', ja: '名前を入力' },
      ok: { en: 'This is my name', ja: 'これがわたしの名前' },
      skip: { en: 'I do not remember', ja: '思い出せない' },
      privacy: { en: 'Your name stays in this browser. It is never sent anywhere.', ja: '名前はこのブラウザの中だけに残ります。どこにも送られません。' },
    },
    errors: {
      empty: { en: 'Type a name, or choose “I do not remember”.', ja: '名前を入力するか、「思い出せない」を選んでね。' },
      long: { en: 'A shorter name, please: 16 characters at most.', ja: 'もう少し短く。16文字まで。' },
    },
    slip: [
      { you: true, mood: 'worried', en: '{name}… wait. The letters are coming apart. I cannot hold on to it. I cannot remember anything!', ja: '{name}…まって。文字がほどけていく。つかんでいられない。何も思い出せない！' },
    ],
    none: [
      { you: true, mood: 'worried', en: 'I do not know. I cannot remember my name. I cannot remember anything!', ja: 'わからない。名前が思い出せない。何も思い出せない！' },
    ],
  },
};
