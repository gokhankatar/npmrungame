/** "Ne oynasam" sonucunu okunur metne çevirir (analiz dilden bağımsız saklanır). */
import { hoursText } from "../games/completion";
import type { FitInputReason, FitResult } from "./playFit";

const TRAITS: Record<string, [string, string]> = {
  "g:2": ["Tıkla ve ilerle", "Point-and-click"],
  "g:4": ["Dövüş", "Fighting"],
  "g:5": ["Nişancı", "Shooter"],
  "g:7": ["Müzik", "Music"],
  "g:8": ["Platform", "Platformer"],
  "g:9": ["Bulmaca", "Puzzle"],
  "g:10": ["Yarış", "Racing"],
  "g:11": ["Gerçek zamanlı strateji", "Real-time strategy"],
  "g:12": ["Rol yapma (RPG)", "RPG"],
  "g:13": ["Simülasyon", "Simulation"],
  "g:14": ["Spor", "Sports"],
  "g:15": ["Strateji", "Strategy"],
  "g:16": ["Sıra tabanlı strateji", "Turn-based strategy"],
  "g:24": ["Taktik", "Tactical"],
  "g:25": ["Yakın dövüş aksiyonu", "Hack and slash"],
  "g:26": ["Bilgi yarışması", "Trivia"],
  "g:30": ["Pinball", "Pinball"],
  "g:31": ["Macera", "Adventure"],
  "g:32": ["Bağımsız yapım", "Indie"],
  "g:33": ["Arcade", "Arcade"],
  "g:34": ["Görsel roman", "Visual novel"],
  "g:35": ["Kart ve masa oyunu", "Card & board game"],
  "g:36": ["MOBA", "MOBA"],
  "t:1": ["Aksiyon", "Action"],
  "t:17": ["Fantastik", "Fantasy"],
  "t:18": ["Bilim kurgu", "Sci-fi"],
  "t:19": ["Korku", "Horror"],
  "t:20": ["Gerilim", "Thriller"],
  "t:21": ["Hayatta kalma", "Survival"],
  "t:22": ["Tarihi", "Historical"],
  "t:23": ["Gizlilik", "Stealth"],
  "t:27": ["Komedi", "Comedy"],
  "t:28": ["İşletme", "Business"],
  "t:31": ["Dram", "Drama"],
  "t:32": ["Gerçek hayat", "Non-fiction"],
  "t:33": ["Sandbox", "Sandbox"],
  "t:34": ["Eğitici", "Educational"],
  "t:35": ["Çocuk", "Kids"],
  "t:38": ["Açık dünya", "Open world"],
  "t:39": ["Savaş", "Warfare"],
  "t:40": ["Parti", "Party"],
  "t:41": ["4X strateji", "4X strategy"],
  "t:43": ["Gizem", "Mystery"],
  "t:44": ["Romantik", "Romance"],
  "p:1": ["Birinci şahıs", "First person"],
  "p:2": ["Üçüncü şahıs", "Third person"],
  "p:3": ["Kuş bakışı", "Top-down / isometric"],
  "p:4": ["Yandan görünüm", "Side view"],
  "p:5": ["Metin tabanlı", "Text-based"],
  "p:7": ["Sanal gerçeklik", "Virtual reality"],
  "m:1": ["Tek oyunculu", "Single player"],
  "m:2": ["Çok oyunculu", "Multiplayer"],
  "m:3": ["Co-op", "Co-op"],
  "m:4": ["Bölünmüş ekran", "Split screen"],
  "m:5": ["MMO", "MMO"],
  "m:6": ["Battle royale", "Battle royale"],
  "k:souls": ["Souls tarzı", "Souls-like"],
  "k:rogue": ["Roguelike", "Roguelike"],
  "k:metroid": ["Metroidvania", "Metroidvania"],
  "k:deck": ["Deste kurma", "Deck-building"],
  "k:turnbased": ["Sıra tabanlı", "Turn-based"],
  "k:story": ["Hikâye odaklı", "Story-rich"],
  "k:choices": ["Seçimlerin önemli olduğu", "Choices matter"],
  "k:craft": ["Üretim (crafting)", "Crafting"],
  "k:build": ["Üs ve şehir kurma", "Base building"],
  "k:boss": ["Boss dövüşleri", "Boss fights"],
  "k:parkour": ["Parkur", "Parkour"],
  "k:loot": ["Ganimet toplama", "Loot"],
  "k:arpg": ["Aksiyon RPG", "Action RPG"],
  "k:jrpg": ["JRPG", "JRPG"],
  "k:hard": ["Zorlu", "Challenging"],
  "k:survhorror": ["Hayatta kalma korkusu", "Survival horror"],
  "k:postapo": ["Kıyamet sonrası", "Post-apocalyptic"],
  "k:cyberpunk": ["Siberpunk", "Cyberpunk"],
  "k:zombie": ["Zombi", "Zombies"],
  "k:samurai": ["Samuray ve ninja", "Samurai & ninja"],
  "k:cozy": ["Rahatlatıcı", "Cozy"],
  "k:detective": ["Dedektiflik", "Detective"],
  "k:fashion": ["Giydirme ve dekorasyon", "Dress-up & decorating"],
  "k:life": ["Yaşam simülasyonu", "Life sim"],
  "k:manage": ["İşletme ve yönetim", "Management"],
  "k:space": ["Uzay", "Space"],
  "k:medieval": ["Orta Çağ", "Medieval"],
  "k:long": ["Uzun soluklu", "Long games"],
  "k:tower": ["Kule savunması", "Tower defense"],
};
/** "Uzun soluklu" özellik değil, süreden hesaplanır */
export const TRAIT_COUNT = Object.keys(TRAITS).length - 1;
export const traitLabel = (key: string, en = false) => TRAITS[key]?.[en ? 1 : 0] ?? "";
/** Özellik simgeleri (MDI 5.x); listede olmayana genel simge */
const TRAIT_ICONS: Record<string, string> = {
  "g:2": "cursor-default-click", "g:4": "boxing-glove", "g:5": "crosshairs", "g:7": "music", "g:8": "run-fast", "g:9": "puzzle", "g:10": "flag-checkered",
  "g:11": "chess-knight", "g:12": "sword-cross", "g:13": "airplane", "g:14": "soccer", "g:15": "chess-knight", "g:16": "chess-knight", "g:24": "chess-knight",
  "g:25": "sword", "g:31": "compass-outline", "g:32": "lightbulb-on-outline", "g:33": "gamepad-variant", "g:34": "book-open-variant", "g:35": "cards-playing-outline",
  "t:1": "flash", "t:17": "auto-fix", "t:18": "rocket-launch", "t:19": "ghost", "t:20": "eye", "t:21": "campfire", "t:22": "castle", "t:23": "incognito",
  "t:27": "emoticon-excited-outline", "t:31": "drama-masks", "t:33": "cube-outline", "t:38": "map-search", "t:39": "tank", "t:43": "magnify", "t:44": "heart",
  "m:1": "account", "m:2": "account-group", "m:3": "account-multiple", "m:4": "television-classic", "m:5": "earth", "m:6": "parachute",
  "k:souls": "skull", "k:rogue": "dice-multiple", "k:metroid": "map-marker-path", "k:deck": "cards-playing-outline", "k:story": "book-open-variant",
  "k:choices": "source-branch", "k:craft": "hammer", "k:build": "home-city", "k:boss": "skull-crossbones", "k:parkour": "run-fast", "k:loot": "treasure-chest",
  "k:arpg": "sword-cross", "k:jrpg": "sword-cross", "k:hard": "fire", "k:survhorror": "ghost", "k:postapo": "radioactive", "k:cyberpunk": "robot",
  "k:zombie": "biohazard", "k:samurai": "ninja", "k:cozy": "coffee-outline", "k:detective": "magnify", "k:tower": "castle",
  "k:long": "infinity", "k:fashion": "hanger", "k:life": "home-heart", "k:manage": "store", "k:space": "rocket-launch", "k:medieval": "castle",
};
export const traitIcon = (key: string) => `mdi-${TRAIT_ICONS[key] || (key.startsWith("p:") ? "video-outline" : "controller-classic")}`;
export const traitList = (keys: string[], en = false) => keys.map((k) => traitLabel(k, en)).filter(Boolean);

export type FitTone = "great" | "good" | "ok" | "low";
export const fitTone = (score: number): FitTone =>
  score >= 8.5 ? "great" : score >= 7 ? "good" : score >= 5 ? "ok" : "low";

export function verdict(score: number, en = false) {
  const v: Record<FitTone, [string, string]> = {
    great: ["Tam sana göre", "Made for you"],
    good: ["Büyük ihtimalle seversin", "You'll probably love it"],
    ok: ["Denemeye değer", "Worth a try"],
    low: ["Pek tarzın değil", "Not really your style"],
  };
  return v[fitTone(score)][en ? 1 : 0];
}

export const confidenceText = (c: FitResult["confidence"], en = false) =>
  ({
    high: ["Tahmin güveni yüksek", "High confidence"],
    mid: ["Tahmin güveni orta", "Medium confidence"],
    low: ["Tahmin güveni düşük", "Low confidence"],
  })[c][en ? 1 : 0]!;

const q = (s: string) => `“${s}”`;

/** Puanın tek cümlelik gerekçesi */
export function summary(r: FitResult, en = false): string {
  if (r.survey) {
    const names = r.likes.slice(0, 3).map((t) => traitLabel(t.key, en));
    const fit = names.length
      ? en ? `It has ${names.join(", ")}, which you said you like.` : `Sevdiğini söylediğin şu yanlar bu oyunda var: ${names.join(", ")}.`
      : en ? "It shares little with what you said you like." : "Sevdiğini söylediklerinle ortak yanı az.";
    const bad = r.risks[0] ? (en ? ` Watch out for: ${traitLabel(r.risks[0].key, true)}.` : ` Uzak durmak istediğin ${traitLabel(r.risks[0].key)} tarafı da var.`) : "";
    return fit + bad;
  }
  const b = r.basedOn;
  const n = (x: number) => x.toLocaleString(en ? "en-US" : "tr-TR");
  const base = en
    ? `Based on ${n(b.games)} games, ${n(b.hours)} hours and ${n(b.achievements)} achievements.`
    : `${n(b.games)} oyunun, ${n(b.hours)} saatin ve ${n(b.achievements)} başarımın incelendi.`;
  const t = r.likes[0];
  const best = r.neighbors.find((n) => n.like >= 6);
  if (r.score >= 7 && t) {
    return en
      ? `${base} ${traitLabel(t.key, true)} games suit you, and your favourite is ${q(t.top)}.`
      : `${base} ${traitLabel(t.key)} oyunları sana iyi geliyor; bu tarzda favorin ${q(t.top)}.`;
  }
  if (r.score >= 5 && best) {
    return en
      ? `${base} It has common ground with ${q(best.name)}, but not everything here is your usual style.`
      : `${base} ${q(best.name)} ile ortak yanları var ama her şeyi alıştığın tarzda değil.`;
  }
  if (r.risks[0]) {
    return en
      ? `${base} You usually drift away from ${traitLabel(r.risks[0].key, true)} games sooner.`
      : `${base} ${traitLabel(r.risks[0].key)} oyunlarından genelde daha çabuk kopuyorsun.`;
  }
  return base;
}

export type FlowStep = { icon: string; title: string; when: string; text: string };

/** Anketle yapılan analizde oynama geçmişi yok: cümleler yalnızca cevaplara ve oyunun süresine dayanır */
function surveyFlow(r: FitResult, en: boolean, start: number | null): FlowStep[] {
  const L = (tr: string, e: string) => (en ? e : tr);
  const h = (x: number) => hoursText(x, en);
  const you = r.time.you;
  const [a, b] = r.likes;
  const n = r.neighbors[0];
  const risk = r.risks[0];
  return [
    {
      icon: "mdi-flag-checkered",
      title: L("Başlangıç", "The start"),
      when: start ? L(`İlk ${h(start)}`, `First ${h(start)}`) : L("İlk saatler", "First hours"),
      text: a
        ? L(`Seni ilk yakalayacak şey ${traitLabel(a.key)} tarafı. Kontrollere alışmak için kendine biraz zaman ver.`, `${traitLabel(a.key, true)} is what should grab you first. Give yourself a little time to learn the controls.`)
        : L("Alıştığın tarzdan farklı; ilk saatleri keşif gibi düşün.", "It's outside your usual picks, so treat the first hours as exploring."),
    },
    {
      icon: "mdi-sword-cross",
      title: L("Oyunun ortası", "The middle"),
      when: start && you ? `${h(start)} – ${h(Math.max(start + 1, Math.round(you * 0.8)))}` : L("Asıl oyun", "Main stretch"),
      text:
        (n
          ? L(`${q(n.name)} oyununu sevdiysen burada tanıdık gelecek çok şey var.`, `If you enjoyed ${q(n.name)}, a lot here will feel familiar.`)
          : b
            ? L(`Oyun açıldıkça ${traitLabel(b.key)} yanı öne çıkıyor.`, `As it opens up, the ${traitLabel(b.key, true)} side comes forward.`)
            : L("Oyunun asıl rengi burada ortaya çıkıyor.", "This is where the game shows its real character.")) +
        (risk ? L(` Seni yavaşlatabilecek taraf: ${traitLabel(risk.key)}.`, ` What could slow you down: ${traitLabel(risk.key, true)}.`) : ""),
    },
    {
      icon: "mdi-trophy-outline",
      title: L("Final", "The ending"),
      when: you ? L(`Yaklaşık ${h(you)}`, `Around ${h(you)}`) : L("Açık uçlu", "Open-ended"),
      text:
        r.game.kind === "endless"
          ? L("Bu oyunun tek bir finali yok; sardığı sürece dönüp oynayacağın türden.", "There's no single ending here; it's one you keep coming back to as long as it's fun.")
          : L("Platformlarını bağlarsan finali görme ihtimalini oynayışına göre hesaplarız.", "Link your platforms and we'll work out your odds of finishing it from how you play."),
    },
  ];
}

/** Oyunun oyuncu için nasıl akacağı: başlangıç, orta, final. Her cümle kendi verisine dayanır. */
export function flow(r: FitResult, en = false): FlowStep[] {
  const num = (x: number) => x.toLocaleString(en ? "en-US" : "tr-TR");
  const L = (tr: string, e: string) => (en ? e : tr);
  const h = (x: number) => hoursText(x, en);
  const you = r.time.you;
  const start = you ? Math.max(1, Math.round(you * 0.15)) : null;
  const out: FlowStep[] = [];
  if (r.survey) return surveyFlow(r, en, start);

  const known = r.likes[0];
  const fresh = traitList(r.fresh, en);
  let a: string;
  if (r.series) {
    a = L(
      `Bu serinin yabancısı değilsin: ${q(r.series.name)} oyununda ${num(r.series.hours)} saatin var. Isınma süren kısa olur.`,
      `You know this series: you have ${num(r.series.hours)} hours in ${q(r.series.name)}. You'll warm up quickly.`
    );
  } else if (known && known.games >= 4) {
    a = L(
      `${traitLabel(known.key)}: bu türde ${known.games} oyun, ${num(known.hours)} saat geçmişin var. Mekaniklere çabuk alışırsın.`,
      `You've played ${known.games} ${traitLabel(known.key, true)} games for ${num(known.hours)} hours. The mechanics will click fast.`
    );
  } else {
    a = L(
      "Bu tarzda fazla geçmişin yok. İlk birkaç saat alışma süresi; hemen karar verme.",
      "You don't have much history with this style. Give the first few hours a chance before judging."
    );
  }
  if (fresh.length) a += L(` Sana yeni gelecek taraf: ${fresh.join(", ")}.`, ` New to you: ${fresh.join(", ")}.`);
  out.push({
    icon: "mdi-flag-checkered",
    title: L("Başlangıç", "The start"),
    when: start ? L(`İlk ${h(start)}`, `First ${h(start)}`) : L("İlk saatler", "First hours"),
    text: a,
  });

  const n = r.neighbors[0];
  let b: string;
  if (!n) {
    b = L(
      "Kütüphanende buna yakından benzeyen bir oyun yok, yani burası senin için keşif olacak.",
      "Nothing in your library is close to this one, so it will be new ground."
    );
  } else {
    const got = n.got ? L(` ve ${n.got} başarım açtın`, ` and unlocked ${n.got} achievements`) : "";
    const spent = L(`Sana en yakın örnek ${q(n.name)}: ${h(n.hours)} oynadın${got}.`, `Your closest match is ${q(n.name)}: you played ${h(n.hours)}${got}.`);
    b =
      n.like >= 6.5
        ? spent + L(" Onu sardıysa bu da seni içinde tutar.", " If that one hooked you, this should too.")
        : n.like >= 4
          ? spent + L(" Ona orta karar bağlanmışsın; burada da gidişatı ilk bölümler belirler.", " It held you so-so; the early chapters will decide this one.")
          : spent + L(" Ondan erken kopmuşsun, burada da tempo düşerse ara verebilirsin.", " You left it early, so watch out if the pace drops here.");
  }
  if (r.risks[0]) {
    b += L(
      ` Seni yavaşlatabilecek taraf: ${traitLabel(r.risks[0].key)}.`,
      ` What could slow you down: ${traitLabel(r.risks[0].key, true)}.`
    );
  }
  out.push({
    icon: "mdi-sword-cross",
    title: L("Oyunun ortası", "The middle"),
    when: start && you ? `${h(start)} – ${h(Math.max(start + 1, Math.round(you * 0.8)))}` : L("Asıl oyun", "Main stretch"),
    text: b,
  });

  const f = r.time.finish;
  let c: string;
  if (r.played?.done) {
    c = L(
      `Finali gördün: ${h(r.played.hours)} oynadın${r.played.got ? ` ve ${r.played.got} başarım açtın` : ""}.`,
      `You've seen the ending: ${h(r.played.hours)} played${r.played.got ? ` and ${r.played.got} achievements unlocked` : ""}.`
    );
  } else if (r.game.kind === "endless") {
    c = L(
      "Bu oyunun tek bir finali yok; sardığı sürece dönüp oynayacağın türden.",
      "There's no single ending here; it's one you keep coming back to as long as it's fun."
    );
  } else if (f == null) {
    c = L("Bitirme tahmini için yeterli veri yok.", "Not enough data to estimate whether you'll finish it.");
  } else if (f >= 70) {
    c = L(`Benzer oyunlarının çoğunu bitirmişsin. Finali görme ihtimalin %${f}.`, `You finish most games like this. Chance you'll see the ending: ${f}%.`);
  } else if (f >= 45) {
    c = L(`Finali görme ihtimalin %${f}. Araya uzun mola girmezse bitirirsin.`, `Chance you'll see the ending: ${f}%. Avoid long breaks and you'll get there.`);
  } else {
    c = L(`Benzer oyunları çoğunlukla yarım bırakmışsın. Finali görme ihtimalin %${f}.`, `You usually leave games like this unfinished. Chance you'll see the ending: ${f}%.`);
  }
  const { main, usual } = r.time;
  if (!r.played?.done && main && usual && main > usual * 2) {
    c += L(` Alıştığından uzun: bitirdiğin oyunlar genelde ${h(usual)} civarı.`, ` It's longer than you're used to: games you finish are usually around ${h(usual)}.`);
  }
  out.push({
    icon: "mdi-trophy-outline",
    title: L("Final", "The ending"),
    when: r.played?.done ? L("Bitirdin", "Finished") : you ? L(`Yaklaşık ${h(you)}`, `Around ${h(you)}`) : L("Açık uçlu", "Open-ended"),
    text: c,
  });
  return out;
}

export function inputTitle(r: FitResult, en = false) {
  return {
    pad: ["Gamepad ile oyna", "Play with a gamepad"],
    kbm: ["Klavye ve fare ile oyna", "Play with mouse and keyboard"],
    both: ["İkisi de olur", "Either works"],
  }[r.input.pick][en ? 1 : 0]!;
}

const REASONS: Record<FitInputReason, [string, string]> = {
  fps: ["Birinci şahıs nişancılarda fareyle nişan almak daha keyifli.", "Aiming with a mouse feels better in first-person shooters."],
  strategy: ["Çok sayıda birim ve menüyü fareyle yönetmek daha rahat.", "Managing units and menus is easier with a mouse."],
  pointclick: ["Oyun fareyle tıklama üzerine kurulu.", "The game is built around clicking."],
  fighting: ["Dövüş oyunlarında kombolar kolda daha akıcı.", "Combos flow better on a gamepad in fighting games."],
  racing: ["Direksiyon ve gaz için analog kol çok daha hassas.", "Analog sticks and triggers give finer control for this genre."],
  action: ["Yakın dövüşte kaçınma ve ritim kolda daha doğal.", "Dodging and melee rhythm feel more natural on a gamepad."],
  platformer: ["Zıplama ve hareket kolda daha kontrollü.", "Jumping and movement are easier to control on a gamepad."],
  thirdperson: ["Üçüncü şahıs kamerada kolla gezmek daha akıcı.", "Third-person movement is smoother on a gamepad."],
  padHabit: ["Oyun saatlerinin büyük kısmı konsolda; elin kola alışık.", "Most of your playtime is on consoles, so you're used to a gamepad."],
  kbmHabit: ["Saatlerinin neredeyse tamamı PC'de; klavye ve fareye alışıksın.", "Nearly all your playtime is on PC, so mouse and keyboard is home."],
  fullPad: ["Steam'de tam kol desteği var.", "It has full controller support on Steam."],
  noPad: ["Steam'de kol desteği görünmüyor.", "Steam lists no controller support."],
  consoleOnly: ["Yalnızca konsolda oynanıyor.", "It's only available on consoles."],
};
export const inputReasons = (r: FitResult, en = false) => r.input.reasons.map((x) => REASONS[x][en ? 1 : 0]);
