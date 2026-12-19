// ============================================================
//  بيانات اللعبة: السلع، المدن، الطرق، الترقيات، الأحداث
// ============================================================
export type GoodId = 'wheat' | 'wine' | 'wood' | 'iron' | 'weapons' | 'fish' | 'salt' | 'spice' | 'silk' | 'fur' | 'herb' | 'gem' | 'flour' | 'bread';
export type GoodKind = 'sack' | 'barrel' | 'crate' | 'bundle' | 'ingot';
export interface Good {
  id: GoodId; name: string; icon: string; base: number; weight: number; kind: GoodKind; c1: number; c2: number;
}
export const GOODS: Record<GoodId, Good> = {
  wheat:   { id: 'wheat',   name: 'قمح',        icon: '🌾', base: 24,  weight: 24, kind: 'sack',   c1: 0xd9b45a, c2: 0xf2d98a },
  wood:    { id: 'wood',    name: 'خشب',        icon: '🪵', base: 30,  weight: 38, kind: 'bundle', c1: 0x8a5a2e, c2: 0xb9854a },
  salt:    { id: 'salt',    name: 'ملح',        icon: '🧂', base: 38,  weight: 26, kind: 'sack',   c1: 0xe8e8ee, c2: 0xffffff },
  fish:    { id: 'fish',    name: 'سمك',        icon: '🐟', base: 34,  weight: 22, kind: 'barrel', c1: 0x5b7f9a, c2: 0xb8d0e0 },
  wine:    { id: 'wine',    name: 'نبيذ',       icon: '🍷', base: 70,  weight: 30, kind: 'barrel', c1: 0x7a2a3a, c2: 0xb03a52 },
  iron:    { id: 'iron',    name: 'حديد',       icon: '⛓️', base: 80,  weight: 44, kind: 'ingot',  c1: 0x6a6f78, c2: 0xa7adb8 },
  herb:    { id: 'herb',    name: 'أعشاب سحرية', icon: '🌿', base: 76,  weight: 10, kind: 'crate',  c1: 0x3f9a4a, c2: 0x8be28f },
  fur:     { id: 'fur',     name: 'فراء',       icon: '🦊', base: 90,  weight: 14, kind: 'bundle', c1: 0x9a6a3a, c2: 0xd8b48a },
  silk:    { id: 'silk',    name: 'حرير',       icon: '🧵', base: 140, weight: 8,  kind: 'bundle', c1: 0x8a3fb0, c2: 0xe0a0f0 },
  spice:   { id: 'spice',   name: 'توابل',      icon: '🌶️', base: 170, weight: 10, kind: 'sack',   c1: 0xc2462a, c2: 0xf0a030 },
  weapons: { id: 'weapons', name: 'أسلحة',      icon: '⚔️', base: 190, weight: 34, kind: 'crate',  c1: 0x555a66, c2: 0xcfd6e0 },
  gem:     { id: 'gem',     name: 'جواهر',      icon: '💎', base: 320, weight: 6,  kind: 'crate',  c1: 0x2a6fd0, c2: 0x7fe0ff },
  flour:   { id: 'flour',   name: 'دقيق',       icon: '🥣', base: 68,  weight: 22, kind: 'sack',   c1: 0xeae2d0, c2: 0xffffff },
  bread:   { id: 'bread',   name: 'خبز',        icon: '🍞', base: 46,  weight: 12, kind: 'crate',  c1: 0xc08a3a, c2: 0xf0c070 },
};
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];

// ---------------- سرعة الفساد ----------------
// ساعات اللعبة قبل أن تفسد السلعة (اليوم = 24 ساعة، والساعة ≈ 22.5 ثانية حقيقية).
// ما ليس هنا لا يفسد أبداً (ملح، حديد، أسلحة، جواهر…).
export const PERISH_HOURS: Partial<Record<GoodId, number>> = {
  fish: 10,   // سمك: لازم يتباع في نفس الرحلة
  herb: 9,    // أعشاب سحرية: تفسد سريعاً
  wheat: 34,  // قمح: يتحمّل يوم ونصف
  wine: 70,   // نبيذ: يتحمّل تحميلاً طويلاً
  flour: 48,  // دقيق: يتحمّل يومين
  bread: 20,  // خبز: طازج فقط
};

// ---------------- التصنيع: تحويل سلعة إلى سلعة أغلى ----------------
// المدخلات من يديك، والمخرجات إلى يديك (أو العربة إن امتلأت اليدان).
export interface Recipe { id: string; name: string; icon: string; from: GoodId; fromN: number; to: GoodId; toN: number; gold: number; hours: number; where: 'mill' | 'oven' }
export const RECIPES: Recipe[] = [
  { id: 'flour', name: 'طحن القمح', icon: '🌾', from: 'wheat', fromN: 2, to: 'flour', toN: 1, gold: 8, hours: 0.5, where: 'mill' },
  { id: 'bread', name: 'خبز الدقيق', icon: '🍞', from: 'flour', fromN: 1, to: 'bread', toN: 2, gold: 10, hours: 0.5, where: 'oven' },
];
/** المدن التي فيها طاحونة (تنتج القمح) — الخبز يُخبز في كل مدينة */
export const hasMill = (t: { produces: GoodId[] }) => t.produces.includes('wheat');
export const SPOIL_PRICE = 0.3; // نسبة ما يُدفع في السلعة الفاسدة

export type TownId = 'greenhollow' | 'ironhold' | 'saltharbor' | 'elderwood' | 'dunereach' | 'frostgate';
export type Biome = 'meadow' | 'mountain' | 'coast' | 'forest' | 'desert' | 'snow';
export interface TownStyle {
  wall: 'plaster' | 'stone' | 'wood'; wallColor: number; timber: number; roofMat: 'roof' | 'thatch' | 'plaster' | 'stone'; roofColor: number; flat?: boolean; accent: number;
}
export interface TownDef {
  id: TownId; name: string; en: string; x: number; z: number; biome: Biome;
  produces: GoodId[]; wants: GoodId[]; style: TownStyle; landmark: string; desc: string;
  merchant: { name: string; hat: string; skin: number; coat: number };
  innkeeper: { name: string; hat: string; skin: number; coat: number };
  hasHQ?: boolean;
}
export const TOWNS: TownDef[] = [
  { id: 'greenhollow', name: 'الوادي الأخضر', en: 'Greenhollow', x: 0, z: 170, biome: 'meadow',
    produces: ['wheat', 'wine', 'herb'], wants: ['salt', 'iron', 'fur'], landmark: 'windmill', hasHQ: true,
    style: { wall: 'plaster', wallColor: 0xf2e6cc, timber: 0x4a3320, roofMat: 'roof', roofColor: 0xffc0a0, accent: 0x2f7d3a },
    desc: 'قرية المزارعين الهادئة. طاحونة الهواء وحقول القمح وكروم العنب، وفيها مقر نقابة التجار.',
    merchant: { name: 'العم برسيفال', hat: 'cap', skin: 0xe0ac86, coat: 0x4f7a3a }, innkeeper: { name: 'السيدة مارجريت', hat: 'scarf', skin: 0xe8b894, coat: 0x9a4a3a } },
  { id: 'ironhold', name: 'حصن الحديد', en: 'Ironhold', x: 270, z: -200, biome: 'mountain',
    produces: ['iron', 'weapons', 'gem'], wants: ['wheat', 'wine', 'fish', 'bread'], landmark: 'forge',
    style: { wall: 'stone', wallColor: 0xb4b4b8, timber: 0x2b2624, roofMat: 'roof', roofColor: 0x7a7488, accent: 0xc03a20 },
    desc: 'مدينة الجبال والمناجم. أصوات المطارق لا تهدأ، ومنها تخرج السيوف والجواهر.',
    merchant: { name: 'دورين ذو اللحية', hat: 'helmet', skin: 0xd9a07a, coat: 0x6a4a3a }, innkeeper: { name: 'برونهيلدا', hat: 'none', skin: 0xe2a882, coat: 0x7a3a2a } },
  { id: 'saltharbor', name: 'ميناء الملح', en: 'Saltharbor', x: -300, z: 40, biome: 'coast',
    produces: ['fish', 'salt', 'spice'], wants: ['wood', 'weapons', 'herb', 'flour'], landmark: 'lighthouse',
    style: { wall: 'wood', wallColor: 0x8fb4cc, timber: 0xf0ead8, roofMat: 'roof', roofColor: 0x6a8aa8, accent: 0x2a6fa0 },
    desc: 'ميناء صغير على بحر هادئ. تصل إليه سفن التوابل من وراء البحار.',
    merchant: { name: 'القبطان سالم', hat: 'captain', skin: 0xc58b62, coat: 0x2a4a6a }, innkeeper: { name: 'جوليانا', hat: 'scarf', skin: 0xd8a07a, coat: 0x3a6a8a } },
  { id: 'elderwood', name: 'غابة الحكماء', en: 'Elderwood', x: -210, z: -210, biome: 'forest',
    produces: ['wood', 'herb', 'fur'], wants: ['iron', 'wine', 'silk', 'bread'], landmark: 'treehouse',
    style: { wall: 'wood', wallColor: 0xb08a5a, timber: 0x3a2818, roofMat: 'thatch', roofColor: 0xb8c880, accent: 0x6ac26a },
    desc: 'بيوت بين أشجار عملاقة عمرها ألف عام. يقال إن الأرواح تسكن المكان ليلاً.',
    merchant: { name: 'إلريان الحكيم', hat: 'wizard', skin: 0xe6c0a0, coat: 0x2f6a4a }, innkeeper: { name: 'ليراندا', hat: 'none', skin: 0xeccaa8, coat: 0x4a7a3a } },
  { id: 'dunereach', name: 'واحة الرمال', en: 'Dunereach', x: 300, z: 120, biome: 'desert',
    produces: ['silk', 'spice', 'gem'], wants: ['wood', 'fish', 'weapons'], landmark: 'oasis',
    style: { wall: 'plaster', wallColor: 0xeed19c, timber: 0x8a5a30, roofMat: 'plaster', roofColor: 0xf5dfb0, flat: true, accent: 0x20a090 },
    desc: 'واحة وسط الكثبان. أسواق الحرير والتوابل تعبق بالعطور والمساومات.',
    merchant: { name: 'التاجر زيدان', hat: 'turban', skin: 0xb87a50, coat: 0xb03a3a }, innkeeper: { name: 'ياسمينة', hat: 'scarf', skin: 0xc48a60, coat: 0x20807a } },
  { id: 'frostgate', name: 'بوابة الصقيع', en: 'Frostgate', x: 30, z: -340, biome: 'snow',
    produces: ['fur', 'wood', 'weapons'], wants: ['wheat', 'spice', 'wine', 'bread'], landmark: 'watchtower',
    style: { wall: 'stone', wallColor: 0xc6ceda, timber: 0x362c40, roofMat: 'plaster', roofColor: 0xf4f8ff, accent: 0x6ab0ff },
    desc: 'آخر مدن الشمال، تحرسها الأبراج الثلجية. تجارة الفراء والأخشاب لا تتوقف.',
    merchant: { name: 'فريا الشمالية', hat: 'fur', skin: 0xf0c8b0, coat: 0x4a5a7a }, innkeeper: { name: 'أولاف', hat: 'fur', skin: 0xe0b090, coat: 0x6a4a3a } },
];
export const TOWN_BY_ID = Object.fromEntries(TOWNS.map((t) => [t.id, t])) as Record<TownId, TownDef>;
export const ROADS: [TownId, TownId][] = [
  ['greenhollow', 'saltharbor'], ['greenhollow', 'dunereach'], ['greenhollow', 'elderwood'], ['greenhollow', 'ironhold'],
  ['elderwood', 'frostgate'], ['ironhold', 'frostgate'], ['saltharbor', 'elderwood'], ['dunereach', 'ironhold'],
];
export const WORLD = { half: 440, water: 0 };
export const DAY_SECONDS = 540; // مدة اليوم بالثواني الحقيقية

// ---------------- الترقيات ----------------
export const CART_CAP = [6, 12, 18, 24];
export const CART_COST = [0, 500, 1400, 3200];
// أربع درجات خيل: سرعة السير، مضاعف الجري، مخزون التحمّل، والحمل
export const HORSE_SPD = [1, 1.14, 1.3, 1.5, 1.68];
export const HORSE_GALLOP = [1.45, 1.5, 1.56, 1.63, 1.72];
export const HORSE_STAM = [1, 1.15, 1.32, 1.52, 1.78];
export const HORSE_NAMES = ['حصان عادي', 'حصان أصيل', 'حصان حربي', 'حصان أسطوري', 'حصان الملوك'];
export const HORSE_COST = [0, 450, 1200, 2800, 5200];
export const HORSE_LOAD = [380, 620, 900, 1400, 1900];
// اللاعب يبدأ بصندوقين في يديه: الحد ليس عقاباً بل تكلفة مصمَّمة، والترقية توسّعه
export const STR_CARRY = [2, 3, 4];
export const STR_COST = [0, 350, 1100];
export const BARGAIN_P = [0.42, 0.55, 0.68];
export const BARGAIN_COST = [0, 300, 900];
export const LICENSE_COST = 800;
export const LANTERN_COST = 150;
export const BRANCH_STORE = [8, 14, 24];
export const BRANCH_TIME = [70, 45, 28];
export const BRANCH_UP_COST = [0, 700, 1600];
export const branchCost = (owned: number) => 900 + owned * 450;

export const RANKS = [
  { at: 0, title: 'بائع متجول' }, { at: 1500, title: 'تاجر صغير' }, { at: 4000, title: 'تاجر معتمد' },
  { at: 9000, title: 'شيخ التجار' }, { at: 18000, title: 'سيد القوافل' }, { at: 30000, title: 'أمير التجار' },
];
export const WIN_WORTH = 30000;

// ---------------- أحداث السوق ----------------
export interface MarketEventDef { id: string; title: string; text: string; goods: { g: GoodId; m: number }[]; towns: TownId[] | 'any'; danger?: number }
export const MARKET_EVENTS: MarketEventDef[] = [
  { id: 'festival', title: 'مهرجان الحصاد', text: 'تحتفل {t} بمهرجان كبير، والطلب على النبيذ والتوابل يرتفع.', goods: [{ g: 'wine', m: 1.5 }, { g: 'spice', m: 1.35 }], towns: 'any' },
  { id: 'famine', title: 'مجاعة', text: 'نفد القمح في {t}! الناس يدفعون أي ثمن للخبز.', goods: [{ g: 'wheat', m: 1.9 }], towns: 'any' },
  { id: 'harvest', title: 'حصاد وفير', text: 'حصاد ضخم في {t}، أسعار القمح تنهار.', goods: [{ g: 'wheat', m: 0.6 }], towns: ['greenhollow', 'frostgate', 'ironhold'] },
  { id: 'war', title: 'نُذُر الحرب', text: 'الملك يجنّد الجيوش، الطلب على الأسلحة والحديد يتضاعف في {t}.', goods: [{ g: 'weapons', m: 1.6 }, { g: 'iron', m: 1.4 }], towns: 'any', danger: 1 },
  { id: 'plague', title: 'وباء الرماد', text: 'مرض غامض ينتشر في {t}. الأعشاب السحرية تُباع بثمن الذهب.', goods: [{ g: 'herb', m: 1.9 }], towns: 'any' },
  { id: 'wedding', title: 'زفاف ملكي', text: 'زفاف في {t}: الحرير والجواهر مطلوبة بشدة.', goods: [{ g: 'silk', m: 1.5 }, { g: 'gem', m: 1.4 }], towns: 'any' },
  { id: 'collapse', title: 'انهيار المنجم', text: 'انهار نفق في المنجم! الحديد نادر في {t}.', goods: [{ g: 'iron', m: 1.7 }, { g: 'gem', m: 1.3 }], towns: ['ironhold'] },
  { id: 'winter', title: 'شتاء قارس', text: 'برد شديد في {t}. الفراء والحطب لا يكفيان.', goods: [{ g: 'fur', m: 1.5 }, { g: 'wood', m: 1.5 }], towns: ['frostgate', 'elderwood', 'ironhold'] },
  { id: 'storm', title: 'عاصفة بحرية', text: 'لا سفن تُبحر من {t}. السمك والملح يرتفعان.', goods: [{ g: 'fish', m: 1.6 }, { g: 'salt', m: 1.3 }], towns: ['saltharbor', 'greenhollow'] },
  { id: 'banditlord', title: 'زعيم اللصوص', text: 'ظهر لصوص جدد حول {t}. الطرق أخطر، لكن الأسعار أعلى.', goods: [{ g: 'weapons', m: 1.25 }], towns: 'any', danger: 2 },
  { id: 'caravan', title: 'وصول قافلة كبيرة', text: 'قافلة ضخمة أغرقت أسواق {t} بالسلع.', goods: [{ g: 'silk', m: 0.7 }, { g: 'spice', m: 0.7 }, { g: 'wine', m: 0.8 }], towns: 'any' },
];

// ---------------- حوارات ----------------
export const VILLAGER_NAMES = ['أحمد الحداد', 'مريم الخبّازة', 'يوسف الراعي', 'سلمى الحائكة', 'بلال الحطّاب', 'ليلى الجامعة', 'كارم الفلاح', 'هالة العطّارة', 'تيم الصغير', 'إدوارد الحارس'];
export const GENERIC_LINES = [
  'الطرق ليست آمنة كما كانت أيام جدي... خذ حذرك يا تاجر.',
  'سمعت أن تنيناً شوهد فوق الجبال الشمالية. لا تسافر ليلاً!',
  'من يشتري رخيصاً من المنتِج ويبيع غالياً للمحتاج لا يخسر أبداً.',
  'الأسعار تتغير مع كل نبأ يصل من المنادي. أنصت جيداً.',
  'العربة الأكبر والحصان الأقوى يصنعان تاجراً أغنى. ادّخر ذهبك.',
  'في الغابة ترى أضواء زرقاء ليلاً... لا تتبعها، أو اتبعها إن كنت شجاعاً!',
  'يقولون إن المساومة تنفع مع الجميع، إلا التجار الغاضبين.',
  'إذا سقط صندوق من عربتك فلا تتركه، سيجده أحد اللصوص.',
  'المطر يجعل الطريق وحلاً، ويُبطئ الخيل. استعن بحصان أقوى.',
  'احذر المنعطفات الحادة بحمولة ثقيلة: الصناديق قد تقفز من العربة!',
  'الحارس الذي تستأجره من النزل يخيف اللصوص والذئاب.',
  'الأكياس تُحمل باليد، والبضائع الثمينة تُحمل بالحذر.',
];
export const ROAD_LINES = {
  banditsIntro: ['«قف عندك أيها التاجر! هذا الطريق ملك لنا الآن.»', '«عربة محمّلة... ما أجمل الصدف! اترك لنا نصيبنا.»', '«ادفع رسوم العبور، وإلا نفتّش عربتك صندوقاً صندوقاً!»'],
  travelerIntro: ['«يا بُني، أضعتُ طريقي إلى المدينة التالية... هل لديك ما تعطيه لشيخ هرم؟»', '«سلام عليك أيها التاجر. رأيتُ أموراً غريبة على هذا الطريق...»'],
};
