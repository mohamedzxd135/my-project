import * as THREE from 'three';
import { TOWNS, TOWN_BY_ID, GOODS, CART_CAP, RECIPES, hasMill, CART_COST, HORSE_SPD, HORSE_GALLOP, HORSE_STAM, HORSE_COST, HORSE_LOAD, STR_CARRY, STR_COST, BARGAIN_P, BARGAIN_COST, LICENSE_COST, LANTERN_COST, BRANCH_UP_COST, branchCost, WIN_WORTH, WORLD, type GoodId, type TownId } from './data';
import {
  S, emit, toast, pushNews, tickEconomy, newGame, loadGame, saveGame, noteSeen, buyPrice, sellPrice, marketBuy, marketSell, day, fastForward, netWorth, dangerLevel,
  makeLoad, addTownRep, GUARD_COST, routeHours, rivalProgress, spoilPriceOf, tickRival, tickClosures, tickPerish, initTownRep, roadClosed, logTrade, logRoad,
  type Load,
} from './state';
import { Sky, buildTerrain, buildWater, buildVegetation, VEG_CHUNKS, Colliders, H, biomeW, townDist, roadDist, ROAD_PATHS } from './world';
import { buildTowns, type TownRT } from './town';
import { makeHuman, animHuman, makeAnimal, animAnimal, makeCart, makeItem, type Human, type Animal, type Cart, type HumanOpts } from './models';
import { mats, angDiff, clamp, ss } from './build';
import { Input, bindInput } from './input';
import { initAudio, sfx, setAmbience, setMuted, setRegion } from './audio';
import { spawnTownNpcs, updateNpcs, EventDirector, type Npc } from './actors';
import { settings, saveSettings, type Settings } from './settings';
import { tickMissions } from './missions';
import { tickGuide, refreshPings, guideStep, guideTarget, resetPingCache } from './guide';
import { saveToSlot, activeSlot, loadFromSlot, listSlots, downloadSlotFile, deleteSlot, renameSlot, importSlotFile } from './slots';

export interface Crate { mesh: THREE.Group; good: GoodId; cost: number; fresh?: number; spoil?: boolean; vy: number; vx: number; vz: number; grounded: boolean; age: number }
export interface DynObs { x: number; z: number; r: number }
export interface Action { label: string; pri: number; d: number; fn: () => void }
interface Anim { obj: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; arc: number; done?: () => void }

const PLAYER: HumanOpts = { skin: 0xe0ac86, coat: 0x2f5a8a, pants: 0x4a3a2c, hat: 'feathered', hatColor: 0x6a2a2a, beard: 0x4a3020, hair: 0x3a2616, cloak: 0x7a1f2a, satchel: true, boots: 0x2e2118, belt: 0x3a2616 };
const tick = () => new Promise<void>((r) => setTimeout(r, 12));
const HWs = (s: { x: number; z: number; ry: number }, lx: number, lz: number) => ({ x: s.x + lx * Math.cos(s.ry) + lz * Math.sin(s.ry), z: s.z - lx * Math.sin(s.ry) + lz * Math.cos(s.ry) });
// كائنات مؤقتة مشتركة: الحلقة لا تُنشئ Vector3 أو كائنات جديدة كل إطار
const _tgt = new THREE.Vector3(), _dirv = new THREE.Vector3(), _want = new THREE.Vector3(), _pos = new THREE.Vector3(), _focus = new THREE.Vector3(), _shk = new THREE.Vector3();
const cmpLamp = (a: { d: number }, b: { d: number }) => a.d - b.d;

export class Game {
  canvas: HTMLCanvasElement; renderer!: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(62, 1, 0.1, 3000);
  sky!: Sky; col = new Colliders(); towns!: Record<TownId, TownRT>; dyn: DynObs[] = [];
  crates: Crate[] = []; anims: Anim[] = []; npcs: Npc[] = []; dir!: EventDirector;
  pl = { x: 0, z: 0, y: 0, yaw: 0, speed: 0, human: null as unknown as Human, mode: 'foot' as 'foot' | 'drive', stepAcc: 0, guard: null as Human | null };
  /** مصفوفات مؤقتة للتصادم تُعاد استخدامها كل إطار بدل إنشاء مصفوفة جديدة */
  blockers: DynObs[] = []; vb: DynObs[] = [{ x: 0, z: 0, r: 1.1 }, { x: 0, z: 0, r: 1.1 }, { x: 0, z: 0, r: 0.75 }]; probe = { x: 0, z: 0 };
  v = {
    hx: 0, hz: 0, hyaw: 0, hspd: 0, cx: 0, cz: 0, cyaw: 0, horse: null as unknown as Animal, horse2: null as Animal | null, horseRoot: new THREE.Group(), cart: null as unknown as Cart,
    spin: 0, brake: false, hoofAcc: 0, bumpCd: 0, slow: 0, crateRisk: 0, slope: 0, yawRate: 0, sparks: 0,
  };
  camYaw = 0; camPitch = 0.35; camDist = 6.5; camIdle = 0; shake = 0; camPos = new THREE.Vector3(); camLook = new THREE.Vector3();
  weatherT = 40; weatherTarget: 'clear' | 'cloudy' | 'rain' | 'fog' | 'snow' = 'clear'; overcast = 0; fogAmt = 0; rain = 0; snow = 0; flash = 0; thunderIn = 0;
  menuAngle = 0; autosave = 45; uiAcc = 0; winCheck = 5; lastTown: TownId | null = null; t = 0; running = false; raf = 0; disposeInput: (() => void) | null = null;
  lampList: THREE.Vector3[] = []; lights: THREE.PointLight[] = []; cartLight!: THREE.PointLight;
  smokePool: { s: THREE.Sprite; life: number; vy: number; max: number }[] = []; dustPool: { s: THREE.Sprite; life: number; vy: number }[] = []; emitAcc = 0;
  rainMesh!: THREE.LineSegments; snowMesh!: THREE.Points; fireflies!: THREE.Points; birds: { g: THREE.Group; a: number; r: number; h: number; sp: number }[] = [];
  yardMeshes: Partial<Record<TownId, THREE.Group[]>> = {}; actions: Action[] = []; promptKey = ''; actionAcc = 0; mouseIdle = 0; repairCd = 0; fallCd = 0; wasLocked = false;
  closureObs: DynObs[] = []; barriers = new Map<string, { group: THREE.Group; obs: DynObs[] }>(); rivalCart: Cart | null = null; liveAcc = 0;
  lampSort: { l: THREE.Vector3; d: number }[] = [];
  carryHint = false;
  // دليل البداية: شريط شيفرونات على الأرض يقود إلى الهدف الحالي
  guideGrp = new THREE.Group(); guideChev: THREE.Mesh[] = []; guideAcc = 0; guideShow = 0;
  proxyFrame = 0; hoofSfx = 0;
  // الأداء: مدى الرؤية، تبديل التفصيل، دقّة الرسم التكيفية، وتحديث الظل كل إطارين
  viewDist = 300; lodNear = 120; maxPR = 2; pr = 1; ftAvg = 16; frame = 0; lodAcc = 0; adaptAcc = 0;
  // الجودة التلقائية: درجات محدودة، فاصل زمني بين كل تغيير، وحدّ أقصى للتغييرات
  autoLevel = 0; autoCool = 0; slowWins = 0; fastWins = 0; autoChanges = 0; fsr = false;
  fsrRT: THREE.WebGLRenderTarget | null = null; fsrScene: THREE.Scene | null = null; fsrCam: THREE.OrthographicCamera | null = null; fsrMat: THREE.ShaderMaterial | null = null;

  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas; }

  // ============================================================ تهيئة
  async init(progress: (p: number, msg: string) => void) {
    const mobile = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1;
    this.viewDist = mobile ? 230 : 310; this.lodNear = this.viewDist * 0.42;
    this.maxPR = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2); this.pr = this.maxPR;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !mobile, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.pr);
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // يدوياً كل إطارين: نصف كلفة الظل
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 0.95;
    this.resize();
    window.addEventListener('resize', this.resize);
    this.disposeInput = bindInput(this.canvas);
    this.sky = new Sky(this.scene);
    this.sky.viewDist = this.viewDist;
    if (mobile) { this.sky.sun.shadow.mapSize.set(1024, 1024); }
    progress(0.08, 'السماء والضوء…'); await tick();
    this.sky.update(12, 0, 0, new THREE.Vector3(), new THREE.Vector3(), 0);
    { // خريطة بيئة من السماء
      const pm = new THREE.PMREMGenerator(this.renderer); const es = new THREE.Scene();
      const m = this.sky.mesh.clone(); m.material = (this.sky.mesh.material as THREE.ShaderMaterial).clone(); es.add(m);
      this.scene.environment = pm.fromScene(es, 0, 0.1, 1000).texture; pm.dispose(); (m.material as THREE.Material).dispose();
    }
    progress(0.15, 'تشكيل التضاريس والطرق…'); await tick();
    const terrain = buildTerrain(); this.scene.add(terrain);
    const water = buildWater(); this.scene.add(water); this.water = water;
    progress(0.4, 'زرع الغابات والصخور…'); await tick();
    this.scene.add(buildVegetation(this.col));
    progress(0.6, 'بناء المدن والبيوت…'); await tick();
    this.towns = buildTowns(this.scene, this.col);
    for (const t of TOWNS) { const rt = this.towns[t.id]; this.lampList.push(...rt.lamps); }
    this.lampSort = this.lampList.map((l) => ({ l, d: 0 }));
    progress(0.78, 'تجهيز الشخصية والعربة والحصان…'); await tick();
    // اللاعب
    this.pl.human = makeHuman(PLAYER); this.scene.add(this.pl.human.group);
    // العربة والحصان
    this.v.cart = makeCart(); this.scene.add(this.v.cart.group);
    this.rivalCart = makeCart(); this.rivalCart.group.visible = false; this.scene.add(this.rivalCart.group);
    this.v.horse = makeAnimal('horse', 0x7a4a2a, true, { blaze: true }); this.v.horseRoot.add(this.v.horse.group); this.scene.add(this.v.horseRoot);
    this.v.horse2 = makeAnimal('horse', 0x2c2622, true, { blaze: true, gold: true }); this.v.horse2.group.visible = false; this.v.horseRoot.add(this.v.horse2.group);
    this.pl.guard = makeHuman({ skin: 0xd9a07a, coat: 0x6a6a74, armor: true, hat: 'helmet', weapon: 'spear', cloak: 0x3a4a6a, beard: 0x5a3a20 }); this.pl.guard.group.visible = false; this.v.cart.group.add(this.pl.guard.group);
    // أضواء وجسيمات
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffa850, 0, 26, 1.6); this.scene.add(l); this.lights.push(l); }
    this.cartLight = new THREE.PointLight(0xffb060, 0, 22, 1.6); this.v.cart.group.add(this.cartLight); this.cartLight.position.copy(this.v.cart.lanternPos);
    this.buildParticles();
    this.buildGuide();
    progress(0.9, 'استدعاء الأهالي…'); await tick();
    spawnTownNpcs(this);
    this.dir = new EventDirector(this);
    for (const t of TOWNS) this.syncBranchVisual(t.id);
    this.syncClosures(); this.syncRivalCart();
    S.engine = this;
    if (import.meta.env.DEV || __QA__) {
      // أدوات فحص: لا وجود لها في نسخة اللعب (__QA__ ثابت false وقت البيلد)
      (window as any).__game = this; (window as any).__S = S;
      (window as any).__qa = { S, Input, tickMissions: (dt = 1.1) => tickMissions(dt), slots: { saveToSlot, loadFromSlot, listSlots, downloadSlotFile, deleteSlot, renameSlot, importSlotFile, activeSlot }, setGfx: (p: Partial<Settings>) => { saveSettings(p); this.applySettings(); }, gfx: () => ({ ...settings(), pr: this.pr, fsr: this.fsr, autoLevel: this.autoLevel }), tickRival, tickClosures, tickPerish, fastForward, addTownRep, initTownRep, roadClosed };
    }
    this.placeNew(); resetPingCache();
    { const rt = this.towns.greenhollow; this.camera.position.set(rt.def.x + 62, rt.y + 22, rt.def.z); this.camera.lookAt(rt.def.x, rt.y + 6, rt.def.z); }
    this.applySettings();
    progress(1, 'جاهز'); await tick();
    this.running = true;
    this.loop();
  }
  water!: THREE.Mesh;
  resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    const sc = this.effectiveScale();
    this.pr = Math.max(0.5, Math.min(2, this.fsr ? this.maxPR : this.maxPR * sc));
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.fsrRT) {
      const bw = Math.max(2, Math.floor(w * this.pr * sc)), bh = Math.max(2, Math.floor(h * this.pr * sc));
      this.fsrRT.setSize(bw, bh);
      if (this.fsrMat) (this.fsrMat.uniforms.texel.value as THREE.Vector2).set(1 / bw, 1 / bh);
    }
  };
  dispose() { this.running = false; cancelAnimationFrame(this.raf); window.removeEventListener('resize', this.resize); this.disposeInput?.(); this.renderer.dispose(); }

  buildParticles() {
    const mk = (r: number, g: number, b: number) => {
      const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
      const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, `rgba(${r},${g},${b},0.9)`); gr.addColorStop(0.6, `rgba(${r},${g},${b},0.35)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const smokeT = mk(200, 200, 205), dustT = mk(190, 165, 120);
    for (let i = 0; i < 70; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeT, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; this.scene.add(s); this.smokePool.push({ s, life: 0, vy: 0, max: 1 }); }
    for (let i = 0; i < 50; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustT, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; this.scene.add(s); this.dustPool.push({ s, life: 0, vy: 0 }); }
    // مطر
    const N = 900, pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 60, y = Math.random() * 30, z = (Math.random() - 0.5) * 60; pos.set([x, y, z, x, y - 0.9, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMesh = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaac0d8, transparent: true, opacity: 0.5, depthWrite: false })); this.rainMesh.frustumCulled = false; this.rainMesh.visible = false; this.scene.add(this.rainMesh);
    const sp = new Float32Array(1400 * 3); for (let i = 0; i < 1400; i++) sp.set([(Math.random() - 0.5) * 50, Math.random() * 25, (Math.random() - 0.5) * 50], i * 3);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snowMesh = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.14, transparent: true, opacity: 0.9, depthWrite: false })); this.snowMesh.frustumCulled = false; this.snowMesh.visible = false; this.scene.add(this.snowMesh);
    const fp = new Float32Array(160 * 3); for (let i = 0; i < 160; i++) fp.set([(Math.random() - 0.5) * 80, 0.5 + Math.random() * 3, (Math.random() - 0.5) * 80], i * 3);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    this.fireflies = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xd8ff7a, size: 0.35, map: mk(220, 255, 120), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); this.fireflies.frustumCulled = false; this.scene.add(this.fireflies);
    // طيور
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group(); const m = new THREE.MeshBasicMaterial({ color: 0x20242a, side: THREE.DoubleSide });
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.22), m); w.rotation.x = Math.PI / 2; g.add(w); this.scene.add(g);
      this.birds.push({ g, a: Math.random() * 6, r: 30 + Math.random() * 40, h: 28 + Math.random() * 18, sp: 0.25 + Math.random() * 0.2 });
    }
  }

  // ============================================================ بدء اللعب
  placeNew() {
    const rt = this.towns.greenhollow; const mk = rt.L.market;
    // نبدأ على مدخل المدينة لا أمام الكشك: للاعب طريق يمشيه، وللدليل هدف يقوده إليه
    const a = rt.L.roadAngles[0] ?? 0;
    const px = rt.def.x + Math.cos(a) * 36, pz = rt.def.z + Math.sin(a) * 36;
    this.pl.x = px; this.pl.z = pz; this.pl.yaw = Math.atan2(rt.def.x - px, rt.def.z - pz); this.pl.speed = 0;
    const hp = HWs(mk, -6.8, 14.4); this.v.hx = hp.x; this.v.hz = hp.z; this.v.hyaw = mk.ry; this.v.hspd = 0; this.v.cyaw = mk.ry;
    this.v.cx = this.v.hx - Math.sin(mk.ry) * 3.5; this.v.cz = this.v.hz - Math.cos(mk.ry) * 3.5;
    this.camYaw = this.pl.yaw + Math.PI + 0.3;
  }
  startNew() {
    initAudio(); newGame();
    for (const c of this.crates) this.scene.remove(c.mesh); this.crates = [];
    this.clearCarryMeshes(); this.clearCartMeshes();
    this.carryHint = false;
    if (this.pl.mode === 'drive') this.dismountSilent();
    this.placeNew(); resetPingCache(); this.finishStart();
    this.dir.reset();
    for (const t of TOWNS) this.syncBranchVisual(t.id);
    this.say('مرحباً أيها التاجر', 'ابدأ من الوادي الأخضر: اشترِ بضاعة من أكشاك المنتِجين، احملها بيديك إلى العربة، ثم سافر وبِعها حيث الطلب أعلى. أخبار الأسواق تتغير دوماً!', [{ label: 'هيا بنا!', fn: () => {} }], '🧭');
  }
  startContinue() {
    initAudio();
    // نظّف مجسّمات الجلسة السابقة قبل قراءة الحفظ، وإلا مسحنا حمولة الحفظ نفسه
    for (const c of this.crates) this.scene.remove(c.mesh); this.crates = [];
    this.clearCarryMeshes(); this.clearCartMeshes();
    const ex = loadGame(); if (!ex) { this.startNew(); return; }
    if (this.pl.mode === 'drive') this.dismountSilent();
    this.placeNew();
    if (ex.v) { Object.assign(this.v, { hx: ex.v.hx, hz: ex.v.hz, hyaw: ex.v.hyaw, cyaw: ex.v.hyaw, hspd: 0 }); this.v.cx = ex.v.hx - Math.sin(ex.v.hyaw) * 3.5; this.v.cz = ex.v.hz - Math.cos(ex.v.hyaw) * 3.5; }
    if (ex.pl) { this.pl.x = ex.pl.x; this.pl.z = ex.pl.z; this.pl.yaw = ex.pl.yaw; }
    resetPingCache();
    for (const c of ex.crates || []) this.spawnCrate(c.good, c.x, c.z, undefined, 0, 0, c.cost ?? GOODS[c.good as GoodId].base, c.fresh, c.spoil);
    this.syncCartMeshes();
    S.carry.forEach((it, i) => this.addCarryMesh(it, i));
    for (const t of TOWNS) this.syncBranchVisual(t.id);
    this.finishStart();
    if (ex.driving) this.mount();
    this.dir.reset();
    toast('تم تحميل اللعبة المحفوظة', 'good');
  }
  finishStart() {
    S.screen = 'play'; S.panel = null; S.dialog = null; S.wheelBroken = false; S.repair = 0; S.stamina = 1; S.horseStamina = 1; S.fade = 0;
    this.safeSpawnCam(); this.camPitch = 0.32; this.snapCam = true; this.actionAcc = 0; this.applyUpgrades();
    Input.clear(); emit();
  }
  applyUpgrades() {
    const c = this.v.cart; c.rails[0].visible = S.up.cart >= 1; c.rails[1].visible = S.up.cart >= 2; c.hoops.visible = S.up.cart >= 3;
    if (this.v.horse2) this.v.horse2.group.visible = S.up.horse >= 3;
    if (this.pl.guard) this.pl.guard.group.visible = S.guard.hired;
    this.v.horse.group.position.x = S.up.horse >= 3 ? -0.6 : 0; if (this.v.horse2) this.v.horse2.group.position.x = 0.6;
    this.syncCartMeshes();
  }
  returnToMenu() { this.save(); S.screen = 'menu'; S.panel = null; S.dialog = null; if (document.pointerLockElement) document.exitPointerLock(); emit(); }
  save() {
    try { saveToSlot(activeSlot()); } catch { /* */ }
    const ex = { pl: { x: this.pl.x, z: this.pl.z, yaw: this.pl.yaw }, v: { hx: this.v.hx, hz: this.v.hz, hyaw: this.v.hyaw }, driving: this.pl.mode === 'drive', crates: this.crates.map((c) => ({ good: c.good, cost: c.cost, fresh: c.fresh, spoil: c.spoil, x: c.mesh.position.x, z: c.mesh.position.z })) };
    return saveGame(ex);
  }

  // ============================================================ دوال مساعدة
  say(speaker: string, text: string, choices: { label: string; fn: () => void; disabled?: boolean; hint?: string }[], icon?: string) {
    if (document.pointerLockElement) document.exitPointerLock();
    S.dialog = { speaker, text, icon, choices: choices.map((c) => ({ ...c, fn: () => { S.dialog = null; emit(); c.fn(); emit(); } })) };
    sfx.dialog(); emit();
  }
  openPanel(p: NonNullable<typeof S.panel>, town?: TownId) {
    if (town) { S.panelTown = town; noteSeen(town); }
    S.panel = p; if (document.pointerLockElement) document.exitPointerLock(); Input.clear(); sfx.click(); emit();
  }
  closePanel() { S.panel = null; emit(); }
  ground(x: number, z: number) { return H(x, z); }
  maxCarry() { return STR_CARRY[S.up.str]; }
  /** يداك ممتلئتان. أول مرة فقط نهمس بمكان الترقية بدل تعليمات مباشرة */
  handsFull() {
    if (this.carryHint) { toast('يداك ممتلئتان! ضع ما معك أولاً.', 'warn'); return; }
    this.carryHint = true;
    toast('يداك ممتلئتان — صندوقان فقط. مقر النقابة في الوادي الأخضر يقوّي الذراعين.', 'info');
  }
  cartCap() { return S.repossessed ? 0 : CART_CAP[S.up.cart]; }
  loadWeight() { let w = 0; for (const l of S.cart) w += GOODS[l.good].weight; for (const l of S.carry) w += GOODS[l.good].weight; return w; }
  dummyPos(x: number, z: number) { return { x, z }; }

  // ============================================================ عوائق وصلبة العالم
  /** كل العوائق الصلبة الآن: عوائق الأحداث + حواجز الطرق المغلقة */
  solidObs() {
    const out = this.blockers;
    out.length = 0;
    for (const d of this.dyn) out.push(d);
    for (const d of this.closureObs) out.push(d);
    return out;
  }

  /** حاجز طريق خشبي: عمودان ولوحان مخططان بالأحمر */
  mkBarrier() {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x6a4521, roughness: 0.95 });
    const red = new THREE.MeshStandardMaterial({ color: 0x9a2a1a, roughness: 0.85 });
    const white = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.9 });
    for (const sx of [-1.3, 1.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.7, 0.2), wood);
      post.position.set(sx, 0.85, 0); post.castShadow = true; g.add(post);
    }
    for (const y of [0.75, 1.35]) {
      for (let i = 0; i < 5; i++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.26, 0.1), i % 2 ? red : white);
        seg.position.set(-1.25 + i * 0.56, y, 0.05); seg.castShadow = true; g.add(seg);
      }
    }
    return g;
  }

  /** يبني/يزيل حواجز الطرق حسب الطرق المغلقة في الحالة */
  syncClosures() {
    const active = new Set<string>();
    for (const c of S.closures) {
      const key = [c.a, c.b].sort().join('-');
      active.add(key);
      if (this.barriers.has(key)) continue;
      const path = ROAD_PATHS.find((r) => (r.a === c.a && r.b === c.b) || (r.a === c.b && r.b === c.a));
      if (!path) continue;
      const group = new THREE.Group(); const obs: DynObs[] = [];
      for (const t of [0.45, 0.62]) {
        const i = Math.max(1, Math.min(path.pts.length - 2, Math.round(t * (path.pts.length - 1))));
        const p = path.pts[i], q = path.pts[i + 1];
        const bar = this.mkBarrier();
        bar.position.set(p.x, H(p.x, p.z), p.z);
        bar.rotation.y = Math.atan2(q.x - p.x, q.z - p.z) + Math.PI / 2;
        group.add(bar);
        const o: DynObs = { x: p.x, z: p.z, r: 2.5 }; obs.push(o); this.closureObs.push(o);
      }
      this.scene.add(group);
      this.barriers.set(key, { group, obs });
    }
    for (const [key, b] of [...this.barriers]) {
      if (active.has(key)) continue;
      this.scene.remove(b.group);
      for (const o of b.obs) { const i = this.closureObs.indexOf(o); if (i >= 0) this.closureObs.splice(i, 1); }
      this.barriers.delete(key);
    }
  }

  /** عربة المنافس: تقف في سوق مدينتها أو تتحرك على الطريق */
  syncRivalCart() {
    const r = S.rival; const cart = this.rivalCart;
    if (!r || !cart) return;
    if (!r.to) {
      const rt = this.towns[r.at]; if (!rt) { cart.group.visible = false; return; }
      const p = HWs(rt.L.market, -11.5, 8.5);
      cart.group.position.set(p.x, H(p.x, p.z), p.z);
      cart.group.rotation.y = rt.L.market.ry + 0.4;
    } else {
      const path = ROAD_PATHS.find((q) => (q.a === r.at && q.b === r.to) || (q.a === r.to && q.b === r.at));
      if (!path) { cart.group.visible = false; return; }
      const t = rivalProgress(r);
      const i = Math.max(1, Math.min(path.pts.length - 2, Math.round(t * (path.pts.length - 1))));
      const p = path.pts[i], q = path.pts[i + 1];
      cart.group.position.set(p.x, H(p.x, p.z), p.z);
      cart.group.rotation.y = Math.atan2(q.x - p.x, q.z - p.z);
    }
    cart.group.visible = true;
  }

  // ============================================================ الصناديق
  spawnCrate(good: GoodId, x: number, z: number, y?: number, vx = 0, vz = 0, cost = GOODS[good].base, fresh?: number, spoil?: boolean) {
    const mesh = makeItem(good); mesh.position.set(x, y ?? H(x, z) + 0.8, z); mesh.rotation.y = Math.random() * 6; this.scene.add(mesh);
    const c: Crate = { mesh, good, cost, fresh, spoil, vy: 0, vx, vz, grounded: false, age: 0 }; this.crates.push(c); return c;
  }
  updateCrates(dt: number) {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i]; c.age += dt; const m = c.mesh;
      if (!c.grounded) {
        c.vy -= 22 * dt; m.position.y += c.vy * dt; m.position.x += c.vx * dt; m.position.z += c.vz * dt; c.vx *= 0.98; c.vz *= 0.98;
        const g = H(m.position.x, m.position.z);
        if (m.position.y <= g) { m.position.y = g; if (c.vy < -3.5) { c.vy *= -0.22; if (Math.hypot(m.position.x - this.pl.x, m.position.z - this.pl.z) < 30) sfx.drop(); c.vx *= 0.4; c.vz *= 0.4; } else { c.vy = 0; c.grounded = true; } }
      } else {
        const g = H(m.position.x, m.position.z);
        if (g < -0.5) { m.position.y -= dt * 0.5; if (m.position.y < g - 1) { this.scene.remove(m); this.crates.splice(i, 1); toast('غرق صندوق في الماء!', 'bad'); continue; } }
        else m.position.y = g;
      }
      if (c.age > 900 && Math.hypot(m.position.x - this.pl.x, m.position.z - this.pl.z) > 160) { this.scene.remove(m); this.crates.splice(i, 1); }
    }
    if (this.crates.length > 70) { const c = this.crates.shift()!; this.scene.remove(c.mesh); }
  }
  /** نقطة القبض: الصندوق في اليدين أمام الصدر، لا معلّقاً تحتهما */
  carrySlot(i: number) {
    const slots: [number, number, number][] = [[0, -0.04, 0.12], [0, 0.30, 0.30], [0.34, -0.04, 0.10], [-0.34, -0.04, 0.10]];
    const p = slots[i] ?? [0, -0.04 + 0.34 * i, 0.12 + 0.18 * i];
    return new THREE.Vector3(p[0], p[1], p[2]);
  }
  /** يرتّب صناديق اليد على ارتفاع كل خانة بعد أي تغيير في المصفوفة */
  layoutCarry() { S.carry.forEach((it, i) => it.mesh?.position.copy(this.carrySlot(i))); }
  addCarryMesh(item: Load, i: number) { const m = makeItem(item.good); m.position.copy(this.carrySlot(i)); this.pl.human.hold.add(m); item.mesh = m; }
  clearCarryMeshes() { for (const it of S.carry) it.mesh?.parent?.remove(it.mesh); S.carry = []; }
  clearCartMeshes() { for (const it of S.cart) it.mesh?.parent?.remove(it.mesh); S.cart = []; }
  syncCartMeshes() {
    const cap = this.cartCap();
    while (S.cart.length > cap) { const it = S.cart.pop()!; it.mesh?.parent?.remove(it.mesh); }
    for (let i = 0; i < S.cart.length; i++) {
      const it = S.cart[i];
      if (it.mesh && it.mesh.userData.good !== it.good) { it.mesh.parent?.remove(it.mesh); it.mesh = null; }
      if (!it.mesh) { const m = makeItem(it.good); m.position.copy(this.v.cart.slots[i]); m.rotation.y = Math.sin(i * 12.9) * 0.15; this.v.cart.group.add(m); it.mesh = m; }
    }
  }
  pickUp(c: Crate) {
    if (S.carry.length >= this.maxCarry()) { this.handsFull(); return; }
    const i = S.carry.length;
    const item: Load = { good: c.good, cost: c.cost, mesh: c.mesh, fresh: c.fresh, spoil: c.spoil };
    S.carry.push(item);
    this.crates.splice(this.crates.indexOf(c), 1);
    const m = c.mesh; this.pl.human.hold.attach(m);
    this.anims.push({ obj: m, from: m.position.clone(), to: this.carrySlot(i), t: 0, dur: 0.28, arc: 0.4 }); m.rotation.set(0, 0, 0);
    sfx.pick(); emit();
  }
  dropCarried() {
    if (!S.carry.length) return;
    const it = S.carry.pop()!; const m = it.mesh;
    if (!m) return;
    this.scene.attach(m);
    const f = new THREE.Vector3(Math.sin(this.pl.yaw), 0, Math.cos(this.pl.yaw));
    const c: Crate = { mesh: m, good: it.good, cost: it.cost, fresh: it.fresh, spoil: it.spoil, vy: 1.5, vx: f.x * 2.2, vz: f.z * 2.2, grounded: false, age: 0 }; this.crates.push(c);
    sfx.drop(); emit();
  }
  loadToCart() {
    if (!S.carry.length) return; if (S.cart.length >= this.cartCap()) { toast('العربة ممتلئة! رقِّها لسعة أكبر من مقر النقابة.', 'warn'); sfx.error(); return; }
    const it = S.carry.pop()!; const m = it.mesh; const i = S.cart.length; S.cart.push(it);
    if (m) {
      this.v.cart.group.attach(m);
      this.anims.push({ obj: m, from: m.position.clone(), to: this.v.cart.slots[i].clone(), t: 0, dur: 0.38, arc: 0.9 });
      m.rotation.set(0, Math.sin(i * 12.9) * 0.15, 0);
    } else { const nm = makeItem(it.good); nm.position.copy(this.v.cart.slots[i]); this.v.cart.group.add(nm); it.mesh = nm; }
    sfx.load(); emit();
  }
  unloadFromCart() {
    if (!S.cart.length || S.carry.length >= this.maxCarry()) { if (S.cart.length) this.handsFull(); return; }
    const it = S.cart.pop()!; const m = it.mesh; const i = S.carry.length; S.carry.push(it);
    if (m) {
      this.pl.human.hold.attach(m); m.rotation.set(0, 0, 0);
      this.anims.push({ obj: m, from: m.position.clone(), to: this.carrySlot(i), t: 0, dur: 0.34, arc: 0.7 });
    } else this.addCarryMesh(it, i);
    sfx.pick(); emit();
  }
  flyAway(m: THREE.Object3D, to: THREE.Vector3, done: () => void) {
    this.scene.attach(m); this.anims.push({ obj: m, from: m.position.clone(), to: to.clone(), t: 0, dur: 0.45, arc: 0.8, done });
  }
  updateAnims(dt: number) {
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]; a.t += dt; const k = Math.min(1, a.t / a.dur), e = k * k * (3 - 2 * k);
      a.obj.position.lerpVectors(a.from, a.to, e); a.obj.position.y += Math.sin(k * Math.PI) * a.arc;
      if (k >= 1) { this.anims.splice(i, 1); a.done?.(); }
    }
  }

  // ============================================================ ركوب العربة
  mount() {
    if (this.pl.mode === 'drive') return;
    if (S.repossessed) { toast('عربتك محجوزة عند البنك — سدّد القرض من مقر النقابة.', 'warn'); return; }
    if (S.carry.length) { toast('ضع الصناديق في العربة أولاً.', 'warn'); return; }
    this.pl.mode = 'drive'; S.driving = true; this.v.cart.group.add(this.pl.human.group);
    this.pl.human.group.position.set(S.guard.hired ? -0.42 : 0, 0.3, 1.2); this.pl.human.group.rotation.set(0, 0, 0);
    this.camDist = 11; this.camYaw = this.v.hyaw + Math.PI; sfx.click(); emit();
  }
  dismountSilent() {
    this.scene.add(this.pl.human.group); this.pl.mode = 'foot'; S.driving = false;
    const p = HWs({ x: this.v.cx, z: this.v.cz, ry: this.v.cyaw }, -2.0, 0.5);
    this.pl.x = p.x; this.pl.z = p.z; this.pl.yaw = this.v.cyaw; this.pl.human.group.rotation.set(0, 0, 0);
  }
  dismount() { if (Math.abs(this.v.hspd) > 2.6) { toast('أوقف العربة أولاً!', 'warn'); return; } this.dismountSilent(); this.camDist = 6.5; this.v.hspd = 0; sfx.click(); emit(); }

  // ============================================================ التداول
  openTrade(town: TownId) { this.openPanel('trade', town); }
  buyGood(g: GoodId) {
    const town = S.panelTown; const m = S.market[town][g]; const price = buyPrice(town, g);
    if (m.stock <= 0) { toast('نفدت هذه السلعة من السوق.', 'warn'); sfx.error(); return; }
    if (S.gold < price) { toast('لا تملك ذهباً كافياً.', 'bad'); sfx.error(); return; }
    S.gold -= price; S.stats.bought++; marketBuy(town, g); logTrade(town, g, 1, price, 'buy'); sfx.buy();
    const rt = this.towns[town];
    if (S.carry.length < this.maxCarry()) {
      const i = S.carry.length; const item: Load = makeLoad(g, price);
      S.carry.push(item); this.addCarryMesh(item, i);
      this.anims.push({ obj: item.mesh!, from: new THREE.Vector3(0, 0.4, 1.2), to: this.carrySlot(i), t: 0, dur: 0.25, arc: 0.2 });
    }
    else { const c = this.spawnCrate(g, rt.drop.x + (Math.random() - 0.5) * 1.6, rt.drop.z + (Math.random() - 0.5) * 1.6, H(rt.drop.x, rt.drop.z) + 1.6, 0, 0, price, makeLoad(g, price).fresh); c.vx = (Math.random() - 0.5) * 0.6; }
    emit();
  }
  /** بيع ما يحمله اللاعب (واحد أو الكل) */
  sellCarried(all: boolean, haggle: boolean) {
    const town = S.panelTown; if (!S.carry.length) { toast('لا تحمل شيئاً لتبيعه. أحضر الصناديق من العربة.', 'warn'); return; }
    const rt = this.towns[town]; const n = all ? S.carry.length : 1; let total = 0; let profit = 0; let note = '';
    for (let k = 0; k < n; k++) {
      const it = S.carry[S.carry.length - 1]; const g = it.good; let price = sellPrice(town, g);
      if (it.spoil) price = spoilPriceOf(price);
      if (haggle) {
        const p = BARGAIN_P[S.up.bargain] + S.rep * 0.002;
        if (Math.random() < p) { price = Math.round(price * 1.14); note = 'نجحت المساومة! 🎉'; } else { price = Math.round(price * 0.93); note = 'فشلت المساومة، غضب التاجر قليلاً.'; }
      }
      S.carry.pop();
      const m = it.mesh; if (m) this.flyAway(m, new THREE.Vector3(rt.merchant.x, rt.y + 1.2, rt.merchant.z), () => this.scene.remove(m));
      S.gold += price; total += price; profit += price - it.cost;
      S.stats.sold++; S.stats.profit += price; S.stats.earned += price - it.cost; marketSell(town, g);
      logTrade(town, g, 1, price, 'sell', price - it.cost);
    }
    addTownRep(town, 0.1 * n);
    const net = profit >= 0 ? `ربح ${profit}` : `خسارة ${-profit}`;
    toast(`بعتَ بـ ${total} ذهب — ${net}. ${note}`, profit >= 0 ? 'good' : 'bad'); sfx.sell();
    S.rep = Math.min(100, S.rep + 0.15 * n);
    emit();
  }
  /** بيع مباشر من العربة وأنت واقف عند التاجر — لا حاجة لتفريغها صندوقاً صندوقاً */
  sellFromCart(all: boolean) {
    const town = S.panelTown;
    if (!S.cart.length) { toast('العربة فارغة.', 'warn'); return; }
    if (Math.hypot(this.v.cart.group.position.x - this.towns[town].merchant.x, this.v.cart.group.position.z - this.towns[town].merchant.z) > 26) {
      toast('قرّب العربة من كشك التاجر أولاً.', 'warn'); return;
    }
    const n = all ? S.cart.length : 1; let total = 0, profit = 0;
    for (let k = 0; k < n && S.cart.length; k++) {
      const it = S.cart.pop()!; const g = it.good; let price = sellPrice(town, g);
      if (it.spoil) price = spoilPriceOf(price);
      it.mesh?.parent?.remove(it.mesh);
      S.gold += price; total += price; profit += price - it.cost;
      S.stats.sold++; S.stats.profit += price; S.stats.earned += price - it.cost; marketSell(town, g);
      logTrade(town, g, 1, price, 'sell', price - it.cost);
    }
    addTownRep(town, 0.1 * n);
    toast(`بعت من العربة بـ ${total} ذهب — ${profit >= 0 ? 'ربح' : 'خسارة'} ${Math.abs(profit)}.`, profit >= 0 ? 'good' : 'bad');
    sfx.sell(); emit();
  }
  deliverContract(id: number) {
    const c = S.active.find((x) => x.id === id);
    if (!c) { toast('هذا العقد لم يعد قائماً.', 'warn'); return; }
    if (c.to !== S.panelTown) { toast(`هذا العقد يُسلَّم في ${TOWN_BY_ID[c.to].name} — أنت في ${TOWN_BY_ID[S.panelTown].name}.`, 'warn'); sfx.error(); return; }
    let n = 0; const rt = this.towns[S.panelTown];
    for (let i = S.carry.length - 1; i >= 0 && c.delivered < c.qty; i--) {
      const it = S.carry[i];
      if (it.good === c.good && !it.spoil) {
        S.carry.splice(i, 1);
        const m = it.mesh; if (m) this.flyAway(m, new THREE.Vector3(rt.merchant.x, rt.y + 1.2, rt.merchant.z), () => this.scene.remove(m));
        c.delivered++; n++;
      }
    }
    this.layoutCarry();
    if (!n) {
      const spoiledOnly = S.carry.some((it) => it.good === c.good && it.spoil);
      toast(spoiledOnly ? `${GOODS[c.good].name} الذي تحمله فسد — التاجر لن يقبله.` : `لا تحمل ${GOODS[c.good].name} لتسلّمه!`, 'warn');
      sfx.error(); return;
    }
    sfx.sell();
    if (c.delivered >= c.qty) {
      S.gold += c.reward; S.rep = Math.min(100, S.rep + 3); S.stats.contracts++; S.stats.profit += c.reward; S.active = S.active.filter((x) => x.id !== id);
      addTownRep(c.to, 4); addTownRep(c.from, 1.5);
      toast(`أُنجز العقد! +${c.reward} ذهب وسمعة أفضل 🏅`, 'good'); sfx.fanfare();
    } else toast(`سُلّم ${n}: ${c.delivered}/${c.qty}`, 'info');
    emit();
  }
  acceptContract(id: number) {
    const town = S.panelTown; const list = S.boards[town] || []; const c = list.find((x) => x.id === id);
    if (!c) return; if (S.active.length >= 4) { toast('لا يمكنك قبول أكثر من 4 عقود.', 'warn'); sfx.error(); return; }
    c.accepted = true; S.active.push(c); S.boards[town] = list.filter((x) => x.id !== id); sfx.click(); toast('قبلتَ العقد، وفِّ بوعدك قبل انتهاء المهلة!', 'info'); emit();
  }
  // ---- المقر
  buyUpgrade(kind: 'cart' | 'horse' | 'str' | 'bargain' | 'license' | 'lantern') {
    const costs: Record<string, number[]> = { cart: CART_COST, horse: HORSE_COST, str: STR_COST, bargain: BARGAIN_COST };
    let cost = 0;
    if (kind === 'license') { if (S.up.license) return; cost = LICENSE_COST; } else if (kind === 'lantern') { if (S.up.lantern) return; cost = LANTERN_COST; }
    else { const lvl = S.up[kind]; if (lvl >= costs[kind].length - 1) return; cost = costs[kind][lvl + 1]; }
    if (S.gold < cost) { toast('الذهب لا يكفي.', 'bad'); sfx.error(); return; }
    S.gold -= cost; if (kind === 'license') S.up.license = true; else if (kind === 'lantern') S.up.lantern = true; else S.up[kind]++;
    this.applyUpgrades(); sfx.fanfare(); toast('تمت الترقية بنجاح! 🎉', 'good'); emit();
  }
  loan(amount: number) {
    if (S.loan + amount > 1500) { toast('سقف القرض 1500 ذهب.', 'warn'); return; }
    S.gold += amount; S.loan += amount;
    // كل قرض جديد يفتح مهلة سداد جديدة بفائدة يومية، والعربة رهن
    S.debt.due = S.hours + 72; S.debt.rate = 0.05; S.debt.lastDay = day();
    S.debt.principal = Math.max(S.debt.principal, S.loan);
    sfx.coin();
    toast(`استلمت ${amount} ذهباً. الفائدة 5% يومياً — سدّد قبل ${Math.round((S.debt.due - S.hours) / 24)} يوم وإلا حُجزت العربة.`, 'info');
    emit();
  }
  repay() {
    const a = Math.min(S.gold, S.loan); if (a <= 0) return;
    S.gold -= a; S.loan -= a; sfx.coin();
    if (S.loan <= 0 && S.repossessed) { S.repossessed = false; toast('سدّدت القرض — عادت عربتك وحصانك!', 'good'); sfx.fanfare(); }
    else if (S.loan <= 0) toast('سددت كل ديونك. سمعة طيبة عند البنك.', 'good');
    emit();
  }

  // ---- التصنيع: تحويل ما في يدك إلى سلعة أغلى
  processGoods(id: string, times: number) {
    const rec = RECIPES.find((r) => r.id === id); if (!rec) return;
    const town = S.panelTown; const def = TOWN_BY_ID[town];
    if (rec.where === 'mill' && !hasMill(def)) { toast('لا طاحونة هنا — الطحين يُطحن في مدينة تنتج القمح.', 'warn'); return; }
    let done = 0;
    for (let t = 0; t < times; t++) {
      const have = S.carry.filter((it) => it.good === rec.from && !it.spoil).length;
      if (have < rec.fromN) break;
      if (S.gold < rec.gold) { toast('لا ذهب كافياً لأجرة المعمل.', 'warn'); break; }
      const room = this.maxCarry() - S.carry.length + rec.fromN;
      if (room < rec.toN) { toast('يداك ممتلئتان — أفرغ صندوقاً أولاً.', 'warn'); break; }
      S.gold -= rec.gold;
      for (let i = 0; i < rec.fromN; i++) {
        const idx = S.carry.findIndex((it) => it.good === rec.from && !it.spoil);
        const it = S.carry[idx]; it.mesh?.parent?.remove(it.mesh); S.carry.splice(idx, 1);
      }
      for (let i = 0; i < rec.toN; i++) {
        const item: Load = makeLoad(rec.to, Math.round((rec.gold + rec.fromN * GOODS[rec.from].base) / rec.toN));
        S.carry.push(item); this.addCarryMesh(item, S.carry.length - 1);
      }
      done++;
    }
    if (!done) { emit(); return; }
    fastForward(rec.hours * done);
    sfx.hammer(); toast(`تم التحويل: ${rec.name} ×${done} — ${GOODS[rec.to].name} صار في يدك.`, 'good');
    this.layoutCarry(); emit();
  }

  // ---- مسارات التجارة
  createRoute(good: GoodId, from: TownId, to: TownId, qty: number) {
    if (from === to) { toast('اختر مدينتين مختلفتين.', 'warn'); return; }
    const q = Math.max(1, Math.min(this.cartCap() || CART_CAP[S.up.cart], qty));
    S.routes.push({ id: S.nextRouteId++, good, from, to, qty: q, running: false, nextAt: S.hours + routeHours(from, to), runs: 0, profit: 0 });
    toast(`حُفظ المسار: ${GOODS[good].name} من ${TOWN_BY_ID[from].name} إلى ${TOWN_BY_ID[to].name}.`, 'good');
    emit();
  }
  toggleRoute(id: number) {
    const r = S.routes.find((x) => x.id === id); if (!r) return;
    if (!r.running && S.repossessed) { toast('عربتك محجوزة — سدّد القرض أولاً.', 'warn'); return; }
    r.running = !r.running;
    if (r.running) { r.nextAt = S.hours + routeHours(r.from, r.to); toast(`المسار يعمل الآن — أول دورة بعد ${Math.round(routeHours(r.from, r.to))} ساعة.`, 'info'); }
    emit();
  }
  removeRoute(id: number) { S.routes = S.routes.filter((r) => r.id !== id); emit(); }
  // ---- الفروع
  syncBranchVisual(id: TownId) {
    const rt = this.towns[id]; const b = S.branches[id];
    rt.stakes.visible = !b; rt.warehouse.visible = !!b;
    const list = (this.yardMeshes[id] ||= []);
    const want = b ? Math.min(b.stock, rt.yard.length) : 0;
    while (list.length > want) { const m = list.pop()!; this.scene.remove(m); }
    for (let i = 0; i < list.length; i++) if (list[i].userData.good !== b?.product) { this.scene.remove(list[i]); list[i] = this.mkYard(id, i); }
    while (list.length < want) list.push(this.mkYard(id, list.length));
  }
  mkYard(id: TownId, i: number) {
    const rt = this.towns[id]; const b = S.branches[id]!; const m = makeItem(b.product); const p = rt.yard[i];
    m.position.set(p.x, H(p.x, p.z), p.z); m.rotation.y = rt.plot.ry + (Math.random() - 0.5) * 0.2; this.scene.add(m); return m;
  }
  onBranchProduced(id: TownId) { this.syncBranchVisual(id); if (this.towns[id] && Math.hypot(this.towns[id].def.x - this.pl.x, this.towns[id].def.z - this.pl.z) < 120) toast(`📦 فرعك في ${TOWN_BY_ID[id].name} أنتج صندوقاً جديداً`, 'info'); }
  buyBranch() {
    const id = S.nearTown; if (!id) return; const owned = Object.keys(S.branches).length; const cost = branchCost(owned);
    if (S.branches[id]) return; if (S.gold < cost) { toast(`تحتاج ${cost} ذهب لفتح فرع هنا.`, 'bad'); sfx.error(); return; }
    S.gold -= cost; S.branches[id] = { level: 0, stock: 0, product: TOWN_BY_ID[id].produces[0], timer: 0 };
    this.syncBranchVisual(id); sfx.fanfare(); toast(`🏪 افتتحتَ فرعاً في ${TOWN_BY_ID[id].name}!`, 'good'); pushNews(`افتتحت شركتك فرعاً في ${TOWN_BY_ID[id].name}.`); emit();
  }
  upgradeBranch(id: TownId) {
    const b = S.branches[id]; if (!b || b.level >= 2) return; const cost = BRANCH_UP_COST[b.level + 1];
    if (S.gold < cost) { toast('الذهب لا يكفي.', 'bad'); sfx.error(); return; } S.gold -= cost; b.level++; sfx.fanfare(); toast('تمت ترقية الفرع: إنتاج أسرع ومخزن أكبر', 'good'); emit();
  }
  setBranchProduct(id: TownId, g: GoodId) {
    const b = S.branches[id]; if (!b) return; if (b.product !== g) { b.product = g; b.stock = 0; b.timer = 0; this.syncBranchVisual(id); sfx.click(); emit(); }
  }
  takeFromBranch(id: TownId) {
    const b = S.branches[id]; if (!b || b.stock <= 0) return; if (S.carry.length >= this.maxCarry()) { this.handsFull(); return; }
    b.stock--; const list = this.yardMeshes[id]!; const m = list.pop(); const i = S.carry.length;
    const item: Load = { ...makeLoad(b.product, 0), mesh: m || null }; S.carry.push(item);
    if (m) { this.pl.human.hold.attach(m); m.rotation.set(0, 0, 0); this.anims.push({ obj: m, from: m.position.clone(), to: this.carrySlot(i), t: 0, dur: 0.35, arc: 0.6 }); } else this.addCarryMesh(item, i);
    sfx.pick(); this.syncBranchVisual(id); emit();
  }
  // ---- النزل
  rest() {
    if (S.gold < 12) { toast('تحتاج 12 ذهب لليلة في النزل.', 'bad'); sfx.error(); return; }
    S.gold -= 12; S.fade = 1; S.panel = null; emit();
    setTimeout(() => {
      const h = S.hours % 24; const target = S.hours - h + (h < 6 ? 6.5 : 24 + 6.5);
      fastForward(target); this.sky.update(S.hours, 0, 0, this.camera.position, this.camera.position, 0);
      this.save(); S.fade = 0; toast('استيقظتَ منتعشاً. تم حفظ اللعبة 💾', 'good'); S.stamina = 1; S.horseStamina = 1; emit();
    }, 1100);
  }
  hireGuard() {
    if (S.guard.hired) { toast('لديك حارس دائم بالفعل.', 'info'); return; }
    if (S.gold < GUARD_COST) { toast(`الحارس يكلّف ${GUARD_COST} ذهب.`, 'bad'); sfx.error(); return; }
    S.gold -= GUARD_COST; S.guard.hired = true; S.guard.lvl = 0; S.guard.xp = 0;
    this.applyUpgrades(); sfx.fanfare(); toast('حارس دائم يرافق عربتك، ويترقّى مع كل مواجهة.', 'good'); emit();
  }
  feedHorse() {
    if (S.gold < 10) { toast('العلف يكلّف 10 ذهب.', 'bad'); sfx.error(); return; } S.gold -= 10; S.horseStamina = 1; S.buffs.speedUntil = S.hours + 9; sfx.buy(); toast('🐴 حصانك شبعان ونشيط: سرعة إضافية لفترة!', 'good'); emit();
  }

  // ============================================================ التفاعلات
  gatherActions(): Action[] {
    const acts: Action[] = []; const px = this.pl.x, pz = this.pl.z; const A = (label: string, pri: number, d: number, fn: () => void) => acts.push({ label, pri, d, fn });
    if (this.pl.mode === 'drive') { A('انزل من العربة', 1, 0, () => this.dismount()); return acts; }
    if (S.carry.length < this.maxCarry()) {
      let best: Crate | null = null, bd = 2.4;
      for (const c of this.crates) { if (!c.grounded && c.vy < -1) continue; const d = Math.hypot(c.mesh.position.x - px, c.mesh.position.z - pz); if (d < bd) { bd = d; best = c; } }
      if (best) { const b = best; A(`التقط ${GOODS[b.good].name} ${GOODS[b.good].icon}`, 2, bd, () => this.pickUp(b)); }
    }
    const dc = Math.min(Math.hypot(this.v.cx - px, this.v.cz - pz), Math.hypot(this.v.hx - px, this.v.hz - pz) + 1.5);
    if (dc < 3.9) {
      if (S.wheelBroken) A(`أصلح العجلة بالمطرقة (${Math.round(S.repair * 100)}%)`, 0.5, dc, () => this.repairHit());
      if (S.carry.length && S.cart.length < this.cartCap()) A(`ضع ${GOODS[S.carry[S.carry.length - 1].good].name} في العربة`, 1, dc, () => this.loadToCart());
      if (S.cart.length && S.carry.length < this.maxCarry()) A(`خذ ${GOODS[S.cart[S.cart.length - 1].good].name} من العربة`, S.carry.length ? 3 : 1.5, dc, () => this.unloadFromCart());
      if (!S.carry.length) A('اركب العربة 🐎', 2.5, dc, () => this.mount());
    }
    for (const t of TOWNS) {
      const rt = this.towns[t.id]; if (Math.hypot(t.x - px, t.z - pz) > 110) continue;
      const dm = Math.hypot(rt.counter.x - px, rt.counter.z - pz);
      if (dm < 4.4) A(`تاجر ${t.name}: بيع وشراء 🪙`, 1.2, dm, () => this.openTrade(t.id));
      const di = Math.hypot(rt.inn.x - px, rt.inn.z - pz);
      if (di < 3.6) A(rt.secondKind === 'hq' ? 'ادخل مقر نقابة التجار 🏛️' : 'ادخل النزل 🍺', 1.3, di, () => this.openPanel(rt.secondKind === 'hq' ? 'hq' : 'inn', t.id));
      const db = Math.hypot(rt.board.x - px, rt.board.z - pz);
      if (db < 3.4) A('لوحة العقود 📜', 1.4, db, () => this.openPanel('board', t.id));
      const dp = Math.hypot(rt.branchSign.x - px, rt.branchSign.z - pz);
      if (dp < 6.0) {
        const b = S.branches[t.id];
        if (!b) A(`اشترِ أرض فرع الشركة هنا (${branchCost(Object.keys(S.branches).length)}💰)`, 1.6, dp, () => { S.nearTown = t.id; this.buyBranch(); });
        else { A('إدارة فرع الشركة 🏪', 1.7, dp, () => this.openPanel('branch', t.id)); if (b.stock > 0 && S.carry.length < this.maxCarry()) A(`خذ ${GOODS[b.product].name} من المستودع (${b.stock})`, 1.65, dp, () => this.takeFromBranch(t.id)); }
      }
    }
    let nb: Npc | null = null, nd = 2.9;
    for (const n of this.npcs) { if (!n.group.visible || !n.talk) continue; const d = Math.hypot(n.x - px, n.z - pz); if (d < nd) { nd = d; nb = n; } }
    if (nb) { const n = nb; A(`تحدث مع ${n.name}`, 4, nd, () => { n.facePlayer = 4; n.talk!(); }); }
    for (const a of this.dir.actions(px, pz)) acts.push(a);
    acts.sort((a, b) => a.pri - b.pri || a.d - b.d);
    return acts;
  }
  repairHit() {
    if (this.repairCd > 0) return; this.repairCd = 0.12; S.repair += 0.1; sfx.hammer(); this.v.sparks = 0.2; this.shake = Math.max(this.shake, 0.05);
    if (S.repair >= 1) { S.wheelBroken = false; S.repair = 0; this.v.cart.wheels[0].rotation.z = 0; this.v.cart.wheels[0].position.y = 0.55; toast('🔧 أصلحتَ العجلة! تابع رحلتك.', 'good'); sfx.fanfare(); }
    emit();
  }

  // ============================================================ حلقة اللعب
  loop = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now(); const dt = Math.min(0.05, (now - this.lastT) / 1000); this.lastT = now; this.t += dt; this.frame++;
    if (import.meta.env.DEV) (window as any).__f = ((window as any).__f || 0) + 1; // عدّاد تطوير فقط
    try { this.update(dt); } catch (e) { console.error(e); }
    if (S.screen === 'play' && !S.panel) tickMissions(dt);
    this.lodAcc += dt; if (this.lodAcc > 0.15) { this.lodAcc = 0; this.updateVegLOD(); }
    this.renderer.shadowMap.needsUpdate = this.frame % 2 === 0;
    if (this.fsr && this.fsrRT && this.fsrScene && this.fsrCam) {
      this.renderer.setRenderTarget(this.fsrRT);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.fsrScene, this.fsrCam);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.adaptQuality(dt);
  };

  /** تبديل تفصيل النباتات وإخفاء البعيد منها حسب المسافة (LOD + قصّ) */
  updateVegLOD() {
    const cx = this.camera.position.x, cz = this.camera.position.z;
    for (let i = 0; i < VEG_CHUNKS.length; i++) {
      const c = VEG_CHUNKS[i];
      const d = Math.hypot(cx - c.x, cz - c.z) - c.r;
      const lim = c.max || this.viewDist;
      const hi = d < Math.min(this.lodNear, lim * 0.75);
      const lo = !hi && d < lim;
      if (c.hi.visible !== hi) c.hi.visible = hi;
      if (c.lo && c.lo.visible !== lo) c.lo.visible = lo;
    }
  }

  /** يطبّق إعدادات الجرافيك المحفوظة على المحرّك */
  applySettings() {
    const st: Settings = settings();
    this.viewDist = st.lod; this.lodNear = st.lod * 0.42; this.sky.viewDist = st.lod;
    this.maxPR = Math.min(window.devicePixelRatio || 1, 2);
    const sm = [1024, 1024, 2048, 2048][Math.max(0, Math.min(3, st.shadows))];
    const on = st.shadows > 0;
    if (this.renderer.shadowMap.enabled !== on) this.renderer.shadowMap.enabled = on;
    if (this.sky.sun.castShadow !== on) this.sky.sun.castShadow = on;
    if (this.sky.sun.shadow.mapSize.x !== sm) {
      this.sky.sun.shadow.mapSize.set(sm, sm);
      if (this.sky.sun.shadow.map) { this.sky.sun.shadow.map.dispose(); this.sky.sun.shadow.map = null; }
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.fsr = st.fsr && this.effectiveScale() < 0.99;
    if (this.fsr) this.initFsr();
    this.resize();
  }

  /** رفع الدقة الذكي: المشهد يُرسم على هدف أصغر ثم يُرفع بمرشّح واعٍ للحواف + شحذ RCAS */
  initFsr() {
    if (this.fsrRT) return;
    const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false });
    rt.texture.minFilter = THREE.LinearFilter; rt.texture.magFilter = THREE.LinearFilter;
    rt.texture.generateMipmaps = false; rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.fsrRT = rt;
    const mat = new THREE.ShaderMaterial({
      uniforms: { tex: { value: rt.texture }, texel: { value: new THREE.Vector2(1 / 2, 1 / 2) }, sharp: { value: 0.28 }, expo: { value: 0.95 } },
      depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tex; uniform vec2 texel; uniform float sharp; uniform float expo;
        varying vec2 vUv;
        vec3 tap(vec2 o){ return texture2D(tex, vUv + o * texel).rgb; }
        float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
        vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
        vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(max(c, vec3(0.0)), vec3(1.0/2.4)) - 0.055, step(vec3(0.0031308), c)); }
        void main(){
          vec3 c = texture2D(tex, vUv).rgb;
          vec3 l = tap(vec2(-1.0,0.0)), r = tap(vec2(1.0,0.0)), u = tap(vec2(0.0,-1.0)), d = tap(vec2(0.0,1.0));
          float lc = lum(c);
          float dl = abs(lum(l)-lc), dr = abs(lum(r)-lc), du = abs(lum(u)-lc), dd = abs(lum(d)-lc);
          float mx = max(max(dl,dr), max(du,dd));
          // مزج واعٍ بالحواف: الأطراف المتشابهة تُنعّم، والحافة الحقيقية تبقى حادّة
          float wl = 1.0/(0.015+dl), wr = 1.0/(0.015+dr), wu = 1.0/(0.015+du), wd = 1.0/(0.015+dd);
          float wc = (wl+wr+wu+wd)*0.6;
          vec3 avg = (l*wl + r*wr + u*wu + d*wd + c*wc) / (wl+wr+wu+wd+wc);
          c = mix(c, avg, clamp(mx*3.0, 0.0, 0.55));
          // شحذ مضبوط بسعة محلية (RCAS مبسّط)
          vec3 blur = (l + r + u + d) * 0.25;
          float amp = clamp(1.0 - mx*2.5, 0.0, 1.0);
          c = max(c + (c - blur) * sharp * amp, vec3(0.0));
          c = srgb(aces(c * expo));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    const sc = new THREE.Scene(); sc.add(quad);
    this.fsrScene = sc; this.fsrCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fsrMat = mat;
  }

  /** معامل تصغير الجودة التلقائية */
  autoFactor() { return [1, 0.85, 0.72, 0.6][Math.max(0, Math.min(3, this.autoLevel))]; }
  effectiveScale() { const st = settings(); return Math.max(0.45, Math.min(1.6, st.renderScale * this.autoFactor())); }

  /** دقّة رسم تكيفية: خطوات محدودة، فاصل 20 ثانية بين كل تغيير، وحدّ أقصى 6 تغييرات */
  adaptQuality(dt: number) {
    if (dt <= 0) return;
    this.ftAvg += (dt * 1000 - this.ftAvg) * 0.05;
    if (this.autoCool > 0) { this.autoCool -= dt; return; }
    this.adaptAcc += dt;
    if (this.adaptAcc < 3) return; // نافذة قياس 3 ثوان
    this.adaptAcc = 0;
    const st = settings();
    if (!st.auto) return;                       // اللاعب يقفلها ويظبط كل شيء بيده
    if (this.autoChanges >= 6) return;          // سقف: لا نستمر في التبديل طول الجلسة
    if (document.visibilityState !== 'visible') return;
    if (this.ftAvg > 30) { this.slowWins++; this.fastWins = 0; } else if (this.ftAvg < 17) { this.fastWins++; this.slowWins = 0; } else { this.slowWins = 0; this.fastWins = 0; return; }
    // نزول: نافذتان بطيئتان متتاليتان. صعود: ست نوافذ سريعة متتالية (أصعب بكثير)
    if (this.slowWins >= 2 && this.autoLevel < 3) { this.autoLevel++; this.commitQuality('down'); }
    else if (this.fastWins >= 6 && this.autoLevel > 0) { this.autoLevel--; this.commitQuality('up'); }
  }

  commitQuality(dir: 'up' | 'down') {
    this.autoChanges++; this.autoCool = 20; this.slowWins = 0; this.fastWins = 0;
    this.resize();
    if (S.screen === 'play' && !S.panel) toast(dir === 'down' ? 'خُفّضت الجودة درجة واحدة تلقائياً (يمكنك تثبيتها من الإعدادات)' : 'رُفعت الجودة درجة تلقائياً', 'info');
    emit();
  }

  lastT = performance.now(); snapCam = true;

  update(dt: number) {
    const play = S.screen === 'play';
    const paused = play && S.panel === 'pause';
    const mouseLook = () => { const lk = Input.look; if (lk.dx || lk.dy) { this.camYaw -= lk.dx * 0.0032; this.camPitch = clamp(this.camPitch + lk.dy * 0.0028, -0.25, 1.2); this.camIdle = 0; lk.dx = lk.dy = 0; } };
    if (!play) { this.updateMenu(dt); return; }
    // مفاتيح عامة
    const blocked = !!S.panel || !!S.dialog;
    if (Input.take('Escape') || Input.take('KeyP')) { if (S.panel) { S.panel = null; emit(); } else if (!S.dialog) this.openPanel('pause'); }
    if (!blocked) {
      if (Input.take('KeyM')) this.openPanel('map'); if (Input.take('KeyJ')) this.openPanel('ledger'); if (Input.take('KeyH')) this.openPanel('help');
    } else if (S.panel === 'map' && Input.take('KeyM')) { S.panel = null; emit(); } else if (S.panel === 'ledger' && Input.take('KeyJ')) { S.panel = null; emit(); }
    const lockedBefore = this.wasLocked; this.wasLocked = Input.locked;
    if (lockedBefore && !Input.locked && !S.panel && !S.dialog && !Input.touch) this.openPanel('pause');
    if (paused) { Input.look.dx = Input.look.dy = 0; return; }
    if (blocked) { Input.look.dx = Input.look.dy = 0; } else mouseLook();

    tickEconomy(dt);
    this.liveAcc += dt;
    if (this.liveAcc > 0.5) { this.liveAcc = 0; this.syncClosures(); this.syncRivalCart(); }
    this.repairCd = Math.max(0, this.repairCd - dt);
    if (this.pl.mode === 'foot') this.updateFoot(dt, blocked); else this.updateDrive(dt, blocked);
    this.updateVehicleVisual(dt);
    this.updateCrates(dt); this.updateAnims(dt);
    updateNpcs(this, dt); this.dir.update(dt);
    this.updateWorld(dt);
    this.updateGuide(dt);
    this.updateCamera(dt);
    // التفاعلات
    if (!blocked) {
      // الإجراءات تُحسب 10 مرات في الثانية بدل كل إطار: نفس الاستجابة بلا تخصيص مستمر
      this.actionAcc -= dt;
      if (this.actionAcc <= 0) {
        this.actionAcc = 0.1;
        this.actions = this.gatherActions();
        const e0 = this.actions[0], f0 = this.actions[1]; const key = `${e0?.label}|${f0?.label}`;
        if (key !== this.promptKey) { this.promptKey = key; S.prompt.e = e0?.label || ''; S.prompt.f = f0?.label || ''; emit(); }
      }
      const e = this.actions[0], f = this.actions[1];
      if (Input.take('KeyE') && e) e.fn();
      if (Input.take('KeyF') && f) f.fn();
      if (Input.take('KeyQ')) this.dropCarried();
    } else { Input.pressed.delete('KeyE'); Input.pressed.delete('KeyF'); Input.pressed.delete('KeyQ'); if (this.promptKey) { this.promptKey = ''; S.prompt.e = ''; S.prompt.f = ''; } }
    // حالة الواجهة
    S.player.x = this.pl.x; S.player.z = this.pl.z; S.player.yaw = this.pl.mode === 'drive' ? this.v.hyaw : this.pl.yaw; S.player.cx = this.v.cx; S.player.cz = this.v.cz;
    S.speed = Math.abs(this.v.hspd); S.load = this.loadWeight();
    this.uiAcc += dt; if (this.uiAcc > 0.15) { this.uiAcc = 0; emit(); }
    this.autosave -= dt; if (this.autosave <= 0 && !blocked) { this.autosave = 60; this.save(); }
    this.winCheck -= dt; if (this.winCheck <= 0) { this.winCheck = 4; if (!S.won && netWorth() >= WIN_WORTH && Object.keys(S.branches).length >= 6) { S.won = true; this.openPanel('win'); sfx.fanfare(); } }
  }

  // ============================================================ دليل البداية: الشريط على الأرض
  buildGuide() {
    const shape = new THREE.Shape();
    shape.moveTo(-0.42, 0.30); shape.lineTo(0, -0.10); shape.lineTo(0.42, 0.30);
    shape.lineTo(0.42, 0.62); shape.lineTo(0, 0.22); shape.lineTo(-0.42, 0.62);
    shape.lineTo(-0.42, 0.30);
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffd066, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.visible = false; m.renderOrder = 3; m.frustumCulled = false;
      this.guideGrp.add(m); this.guideChev.push(m);
    }
    this.scene.add(this.guideGrp);
  }

  /** الشريط يقود من اللاعب إلى الهدف الحالي — يظهر في أول خطوتين ثم يسلّم المكان للسهم */
  updateGuide(dt: number) {
    this.guideAcc += dt;
    if (this.guideAcc > 0.2) { this.guideAcc = 0; tickGuide(this); refreshPings(this); }
    const st = guideStep();
    const want = !!(st && st.strip && !S.panel && !S.dialog && S.screen === 'play');
    this.guideShow += ((want ? 1 : 0) - this.guideShow) * Math.min(1, dt * 6);
    if (this.guideShow < 0.02) { for (const m of this.guideChev) m.visible = false; return; }
    const tgt = want ? guideTarget(this) : null;
    const px = this.pl.x, pz = this.pl.z;
    const dx = tgt ? tgt.x - px : 0, dz = tgt ? tgt.z - pz : 0;
    const len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    const yaw = Math.atan2(ux, uz);
    const pulse = 0.5 + Math.sin(this.t * 3.2) * 0.18;
    for (let i = 0; i < this.guideChev.length; i++) {
      const m = this.guideChev[i];
      const d = 2.2 + i * 2.3;
      const show = !!tgt && d < len - 1.5;
      m.visible = show;
      if (!show) continue;
      const x = px + ux * d, z = pz + uz * d;
      m.position.set(x, H(x, z) + 0.07, z);
      m.rotation.y = yaw;
      const fade = Math.min(1, (len - d) / 6) * Math.min(1, i / 2 + 0.4) * this.guideShow;
      (m.material as THREE.MeshBasicMaterial).opacity = Math.min(0.95, pulse * fade * 1.5);
      m.scale.setScalar(1.25 + Math.sin(this.t * 2.4 - i * 0.5) * 0.07);
    }
  }

  updateMenu(dt: number) {
    this.menuAngle += dt * 0.07; const rt = this.towns.greenhollow;
    const c = _tgt.set(rt.def.x, rt.y + 6, rt.def.z);
    const pos = _want.set(c.x + Math.cos(this.menuAngle) * 62, rt.y + 22 + Math.sin(this.menuAngle * 0.7) * 4, c.z + Math.sin(this.menuAngle) * 62);
    this.camera.position.lerp(pos, 0.05); this.camera.lookAt(c);
    S.hours += dt * (24 / 540) * 0.8;
    this.updateWorld(dt); updateNpcs(this, dt);
    this.sky.update(S.hours, this.overcast, this.fogAmt, this.camera.position, c, dt);
  }

  // ---------------- المشي
  updateFoot(dt: number, blocked: boolean) {
    const pl = this.pl; const h = pl.human;
    const ax = blocked ? 0 : Input.axisX(), ay = blocked ? 0 : Input.axisY(); const len = Math.min(1, Math.hypot(ax, ay));
    const sy = Math.sin(this.camYaw), cy = Math.cos(this.camYaw);
    let dx = -sy * ay + cy * ax, dz = -cy * ay - sy * ax; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const sprint = !blocked && Input.sprint() && S.stamina > 0.04 && len > 0.2;
    const loadF = 1 - 0.1 * S.carry.length;
    let target = len > 0.08 ? (sprint ? 6.3 : 3.6) * len * loadF : 0;
    if (S.weather === 'rain') target *= 0.93;
    pl.speed += (target - pl.speed) * Math.min(1, dt * (target > pl.speed ? 9 : 12));
    if (sprint) S.stamina = Math.max(0, S.stamina - dt * 0.22); else S.stamina = Math.min(1, S.stamina + dt * 0.2);
    if (len > 0.08) { const ty = Math.atan2(dx, dz); pl.yaw += angDiff(pl.yaw, ty) * Math.min(1, dt * 11); }
    const p = { x: pl.x + dx * pl.speed * dt * (len > 0.08 ? 1 : 0), z: pl.z + dz * pl.speed * dt * (len > 0.08 ? 1 : 0) };
    this.solidObs();
    this.vehicleBlockers(this.blockers);
    this.col.resolve(p, 0.42, this.blockers);
    p.x = clamp(p.x, -WORLD.half + 8, WORLD.half - 8); p.z = clamp(p.z, -WORLD.half + 8, WORLD.half - 8);
    if (H(p.x, p.z) < -0.25) { /* ماء عميق */ } else { pl.x = p.x; pl.z = p.z; }
    const gy = H(pl.x, pl.z); pl.y += (gy - pl.y) * Math.min(1, dt * 14); if (Math.abs(gy - pl.y) > 2) pl.y = gy;
    h.group.position.set(pl.x, pl.y, pl.z); h.group.rotation.y = pl.yaw;
    animHuman(h, S.carry.length ? 'carry' : 'walk', this.t, pl.speed, dt, S.carry.length);
    if (pl.speed > 0.8) { pl.stepAcc += pl.speed * dt; if (pl.stepAcc > 1.7) { pl.stepAcc = 0; sfx.step(pl.speed / 5); } }
    S.nearTown = this.nearestTown(pl.x, pl.z);
  }
  /** يملأ مصفوفة عوائق العربة المُعاد استخدامها بدل إنشاء مصفوفة جديدة كل إطار */
  vehicleBlockers(out: DynObs[]) {
    const v = this.v; const fx = Math.sin(v.cyaw), fz = Math.cos(v.cyaw);
    const a = this.vb[0], b = this.vb[1], c = this.vb[2];
    a.x = v.cx + fx * 0.9; a.z = v.cz + fz * 0.9; a.r = 1.1;
    b.x = v.cx - fx * 0.9; b.z = v.cz - fz * 0.9; b.r = 1.1;
    c.x = v.hx; c.z = v.hz; c.r = 0.75;
    out.push(a, b, c);
    return out;
  }
  nearestTown(x: number, z: number): TownId | null { const r = townDist(x, z); return r.d < 80 ? r.town.id : null; }

  // ---------------- القيادة
  updateDrive(dt: number, blocked: boolean) {
    const v = this.v; const fwd = blocked ? 0 : Input.axisY(); const steer = blocked ? 0 : -Input.axisX();
    const brake = blocked || Input.down('Space') || v.brake;
    const gallop = !blocked && Input.sprint() && S.horseStamina > 0.03 && fwd > 0.3;
    const buff = S.hours < S.buffs.speedUntil ? 1.12 : 1;
    let vmax = (gallop ? 10.5 * HORSE_GALLOP[S.up.horse] : 10.5) * HORSE_SPD[S.up.horse] * buff;
    const loadF = clamp(1 - (this.loadWeight() / HORSE_LOAD[S.up.horse]) * 0.42, 0.5, 1);
    vmax *= loadF; if (S.weather === 'rain') vmax *= 0.9; if (S.weather === 'snow') vmax *= 0.92; if (S.wheelBroken) vmax *= 0.3; if (v.slow > 0) { vmax *= 0.5; v.slow -= dt; }
    const roadD = roadDist(v.hx, v.hz); if (roadD > 7) vmax *= 0.8;
    // الميل
    const gA = H(v.hx + Math.sin(v.hyaw) * 3, v.hz + Math.cos(v.hyaw) * 3), gB = H(v.hx, v.hz); v.slope = (gA - gB) / 3; vmax *= clamp(1 - Math.max(0, v.slope) * 1.1, 0.55, 1.1);
    let target = 0;
    if (fwd > 0.05) target = vmax * fwd; else if (fwd < -0.05) target = v.hspd > 0.5 ? 0 : -2.6;
    const acc = Math.abs(target) > Math.abs(v.hspd) && Math.sign(target) === Math.sign(v.hspd || target) ? 5.2 : brake ? 15 : 7;
    if (brake && !fwd) target = 0;
    v.hspd += clamp(target - v.hspd, -acc * dt, acc * dt);
    if (gallop && Math.abs(v.hspd) > 11) S.horseStamina = Math.max(0, S.horseStamina - dt * 0.1 / HORSE_STAM[S.up.horse]); else S.horseStamina = Math.min(1, S.horseStamina + dt * 0.05 * HORSE_STAM[S.up.horse]);
    const speedAbs = Math.abs(v.hspd);
    const rate = steer * 1.45 * clamp((speedAbs + 1.0) / 4.5, 0, 1) / (1 + speedAbs * 0.075) * (v.hspd < -0.1 ? -1 : 1);
    v.yawRate += (rate - v.yawRate) * Math.min(1, dt * 6); v.hyaw += v.yawRate * dt;
    const nx = v.hx + Math.sin(v.hyaw) * v.hspd * dt, nz = v.hz + Math.cos(v.hyaw) * v.hspd * dt;
    if (H(nx + Math.sin(v.hyaw) * 1.2, nz + Math.cos(v.hyaw) * 1.2) < -0.3 && v.hspd > 0) { v.hspd = 0; if (v.bumpCd <= 0) { toast('المياه عميقة هنا — لا يمكن العبور!', 'warn'); v.bumpCd = 2; } }
    else { v.hx = nx; v.hz = nz; }
    v.bumpCd -= dt;
    S.stats.dist += speedAbs * dt;
    // حدود العالم
    v.hx = clamp(v.hx, -WORLD.half + 12, WORLD.half - 12); v.hz = clamp(v.hz, -WORLD.half + 12, WORLD.half - 12);
    // تتبّع العربة (مقطورة)
    const dxh = v.hx - v.cx, dzh = v.hz - v.cz; v.cyaw = Math.atan2(dxh, dzh); v.cx = v.hx - Math.sin(v.cyaw) * 3.5; v.cz = v.hz - Math.cos(v.cyaw) * 3.5;
    // تصادمات
    const hp = { x: v.hx, z: v.hz };
    this.solidObs();
    let hit = this.col.resolve(hp, 0.8, this.blockers);
    const cfx = Math.sin(v.cyaw), cfz = Math.cos(v.cyaw);
    for (let s = 0; s < 2; s++) {
      const k = s === 0 ? 0.9 : -0.9; const q = this.probe;
      q.x = v.cx + cfx * k; q.z = v.cz + cfz * k;
      if (this.col.resolve(q, 1.0, this.blockers)) { hp.x += q.x - (v.cx + cfx * k); hp.z += q.z - (v.cz + cfz * k); hit = true; }
    }
    if (hit) {
      v.hx = hp.x; v.hz = hp.z;
      if (speedAbs > 3 && v.bumpCd <= 0) { sfx.bump(); this.shake = Math.max(this.shake, 0.25); v.hspd *= 0.35; v.bumpCd = 0.6; if (speedAbs > 8 && S.cart.length) this.fallCrate(0.5); }
      else v.hspd *= 0.9;
    }
    // الصناديق قد تسقط في المنعطفات الحادة
    const lateral = speedAbs * Math.abs(v.yawRate);
    const stab = 7.2 + (S.up.cart * 0.8);
    if (lateral > stab && S.cart.length) { v.crateRisk += dt * (lateral - stab) * 0.35; if (v.crateRisk > 1) { v.crateRisk = 0; this.fallCrate(1); } } else v.crateRisk = Math.max(0, v.crateRisk - dt * 0.5);
    // كسر العجلة
    if (!S.wheelBroken && speedAbs > 8 && roadD > 3) { if (Math.random() < dt * 0.0035 * (roadD > 6 ? 2 : 1)) this.breakWheel(); }
    // مكان اللاعب
    this.pl.x = v.cx; this.pl.z = v.cz; this.pl.y = H(v.cx, v.cz);
    animHuman(this.pl.human, 'sit', this.t, 0, dt);
    if (this.pl.guard?.group.visible) animHuman(this.pl.guard, 'sit', this.t, 0, dt);
    S.nearTown = this.nearestTown(v.hx, v.hz);
    // الأصوات
    v.hoofAcc += speedAbs * dt; if (v.hoofAcc > (gallop ? 1.6 : 1.9)) { v.hoofAcc = 0; sfx.hoof(clamp(speedAbs / 10, 0.3, 1)); }
    if (speedAbs > 2 && Math.random() < dt * 1.2) sfx.wheel(clamp(speedAbs / 12, 0.2, 1));
    // الغبار
    if (speedAbs > 2.5 && Math.random() < dt * speedAbs * 1.2) this.emitDust(v.cx - cfx * 1.1 + (Math.random() - 0.5) * 2, v.cz - cfz * 1.1 + (Math.random() - 0.5) * 2, roadD > 6 ? 0.8 : 1);
    v.brake = false;
  }
  fallCrate(n: number) {
    if (!S.cart.length || this.fallCd > this.t) return; this.fallCd = this.t + 1.5;
    for (let k = 0; k < n && S.cart.length; k++) {
      const it = S.cart.pop()!; const m = it.mesh; if (!m) continue; this.scene.attach(m);
      const side = Math.random() < 0.5 ? -1 : 1; const r = { x: Math.cos(this.v.cyaw) * side, z: -Math.sin(this.v.cyaw) * side };
      this.crates.push({ mesh: m, good: it.good, cost: it.cost, fresh: it.fresh, spoil: it.spoil, vy: 3, vx: r.x * 3, vz: r.z * 3, grounded: false, age: 0 });
    }
    toast('📦 سقط صندوق من العربة! عُد والتقطه.', 'bad'); sfx.bump(); this.shake = 0.3; emit();
  }
  breakWheel() {
    S.wheelBroken = true; S.repair = 0; this.v.hspd *= 0.4; toast('💥 انكسرت عجلة العربة! انزل وأصلحها بالمطرقة.', 'bad'); sfx.bump(); this.shake = 0.5;
    const w = this.v.cart.wheels[0]; w.rotation.z = 0.35; w.position.y = 0.38; this.v.sparks = 1;
  }

  updateVehicleVisual(dt: number) {
    const v = this.v; const speed = v.hspd;
    // الحصان
    const hgy = H(v.hx, v.hz), hf = H(v.hx + Math.sin(v.hyaw) * 1.2, v.hz + Math.cos(v.hyaw) * 1.2), hb = H(v.hx - Math.sin(v.hyaw) * 1.2, v.hz - Math.cos(v.hyaw) * 1.2);
    v.horseRoot.position.set(v.hx, (hf + hb) / 2 * 0.5 + hgy * 0.5, v.hz); v.horseRoot.rotation.set(-Math.atan2(hf - hb, 2.4), v.hyaw, 0, 'YXZ');
    animAnimal(v.horse, Math.abs(speed), dt, this.t); if (v.horse2 && v.horse2.group.visible) animAnimal(v.horse2, Math.abs(speed), dt, this.t + 1.3);
    // العربة
    const c = v.cart.group; const cfx = Math.sin(v.cyaw), cfz = Math.cos(v.cyaw), crx = Math.cos(v.cyaw), crz = -Math.sin(v.cyaw);
    const f = H(v.cx + cfx * 1.1, v.cz + cfz * 1.1), b = H(v.cx - cfx * 1.1, v.cz - cfz * 1.1), l = H(v.cx + crx * 1.1, v.cz + crz * 1.1), r = H(v.cx - crx * 1.1, v.cz - crz * 1.1);
    const shake = Math.min(1, Math.abs(speed) / 12) * (roadDist(v.cx, v.cz) > 6 ? 0.025 : 0.01);
    c.position.set(v.cx, (f + b + l + r) / 4 + Math.sin(this.t * 22) * shake * 0.5, v.cz);
    c.rotation.set(-Math.atan2(f - b, 2.2) + Math.sin(this.t * 17) * shake * 0.5, v.cyaw, Math.atan2(l - r, 2.2) + Math.sin(this.t * 13) * shake * 0.3, 'YXZ');
    v.spin += (speed * dt) / 0.55;
    v.cart.wheels.forEach((w, i) => { if (!(i === 0 && S.wheelBroken)) w.rotation.x = v.spin; });
    v.cart.flag.rotation.y = Math.sin(this.t * 3) * 0.2 + Math.min(0.5, Math.abs(speed) * 0.03);
    // شرر الإصلاح
    if (v.sparks > 0) { v.sparks -= dt; if (Math.random() < 0.5) this.emitDust(v.cx - crx * 1.1, v.cz - crz * 1.1, 0.4); }
    // الحارس
    const guardOn = S.guard.hired; const g = this.pl.guard!; g.group.visible = guardOn; if (guardOn) g.group.position.set(0.42, 0.3, 1.2);
    // مصباح العربة
    this.cartLight.intensity = S.up.lantern ? this.sky.night * 22 : 0;
    // الشخصية على العربة تتبع الاهتزاز
    this.pl.human.group.visible = true;
    if (this.pl.mode === 'foot') {
      const rc = { x: v.cx, z: v.cz }; void rc;
    }
  }

  // ---------------- الكاميرا
  /** يختار زاوية كاميرا البداية التي لا تدخل في حيطة أو عائق خلف اللاعب */
  safeSpawnCam() {
    const dist = 6.2, pitch = 0.32, cp = Math.cos(pitch);
    const base = this.pl.yaw + Math.PI; const q = this.probe;
    let best = base, bestClear = -1;
    for (let k = 0; k <= 8; k++) {
      const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      const yaw = base + off;
      let clear = 0;
      for (let st = 1; st <= 4; st++) {
        const d = (dist * st) / 4;
        q.x = this.pl.x + Math.sin(yaw) * cp * d; q.z = this.pl.z + Math.cos(yaw) * cp * d;
        if (this.col.resolve(q, 0.5)) break;
        clear = d;
      }
      if (clear > bestClear) { bestClear = clear; best = yaw; }
      if (clear >= dist) break; // هذه الزاوية خالية حتى آخر مسافة الكاميرا
    }
    this.camYaw = best;
  }

  updateCamera(dt: number) {
    const drive = this.pl.mode === 'drive';
    this.camIdle += dt; this.camDist += ((drive ? 11 : 6.2) - this.camDist) * Math.min(1, dt * 3);
    if (drive && this.camIdle > 1.2) this.camYaw += angDiff(this.camYaw, this.v.hyaw + Math.PI) * Math.min(1, dt * 1.6);
    const tx = drive ? this.v.cx : this.pl.x, tz = drive ? this.v.cz : this.pl.z, ty = (drive ? H(tx, tz) + 2.6 : this.pl.y + 1.6);
    const tgt = _tgt.set(tx, ty, tz);
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const dirv = _dirv.set(Math.sin(this.camYaw) * cp, sp, Math.cos(this.camYaw) * cp);
    let dist = this.camDist; const q = this.probe;
    for (let k = 1; k <= 8; k++) { q.x = tgt.x + dirv.x * dist * k / 8; q.z = tgt.z + dirv.z * dist * k / 8; if (this.col.resolve(q, 0.4)) { dist = Math.max(1.4, dist * (k - 1.2) / 8); break; } }
    const want = _want.copy(tgt).addScaledVector(dirv, dist);
    const gy = H(want.x, want.z) + 0.7; if (want.y < gy) want.y = gy;
    const k = 1 - Math.exp(-dt * 14);
    this.camPos.lerp(want, k); this.camLook.lerp(tgt, 1 - Math.exp(-dt * 18));
    if (this.snapCam || this.camPos.distanceTo(want) > 30) { this.camPos.copy(want); this.camLook.copy(tgt); this.snapCam = false; }
    this.camera.position.copy(this.camPos);
    if (this.shake > 0.001) { this.camera.position.add(_shk.set((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake)); this.shake *= Math.exp(-dt * 6); }
    this.camera.lookAt(this.camLook);
    const base = 62 + (drive ? Math.min(10, Math.abs(this.v.hspd) * 0.5) : this.pl.speed * 0.6);
    this.camera.fov += (base - this.camera.fov) * Math.min(1, dt * 4); this.camera.updateProjectionMatrix();
  }

  // ---------------- العالم: طقس، ضوء، جسيمات
  updateWorld(dt: number) {
    const cam = this.camera.position; const pos = _pos.set(this.pl.x, this.pl.y, this.pl.z);
    // الطقس
    this.weatherT -= dt;
    if (this.weatherT <= 0) {
      this.weatherT = 70 + Math.random() * 90; const r = Math.random();
      let w: typeof this.weatherTarget = r < 0.42 ? 'clear' : r < 0.65 ? 'cloudy' : r < 0.85 ? 'rain' : 'fog';
      if (w === 'rain' && biomeW(pos.x, pos.z).snow > 0.45) w = 'snow'; this.weatherTarget = w;
    }
    if (this.weatherTarget === 'rain' && biomeW(pos.x, pos.z).snow > 0.6) this.weatherTarget = 'snow';
    if (this.weatherTarget === 'snow' && biomeW(pos.x, pos.z).snow < 0.3) this.weatherTarget = 'rain';
    const W = this.weatherTarget;
    const tOver = W === 'clear' ? 0 : W === 'cloudy' ? 0.5 : W === 'rain' ? 0.85 : W === 'snow' ? 0.7 : 0.3;
    const tFog = W === 'fog' ? 1 : W === 'snow' ? 0.25 : 0, tRain = W === 'rain' ? 1 : 0, tSnow = W === 'snow' ? 1 : 0;
    const k = Math.min(1, dt * 0.35);
    this.overcast += (tOver - this.overcast) * k; this.fogAmt += (tFog - this.fogAmt) * k; this.rain += (tRain - this.rain) * k * 1.5; this.snow += (tSnow - this.snow) * k * 1.5;
    if (S.weather !== W && S.screen === 'play') { S.weather = W; if (W === 'rain') toast('🌧️ بدأ المطر — الطريق أصبح موحلاً.', 'info'); if (W === 'snow') toast('❄️ يتساقط الثلج.', 'info'); if (W === 'fog') toast('🌫️ ضباب كثيف.', 'info'); emit(); }
    // برق
    if (this.rain > 0.6) { this.thunderIn -= dt; if (this.thunderIn <= 0) { this.thunderIn = 14 + Math.random() * 25; this.flash = 1; setTimeout(() => sfx.thunder(), 600 + Math.random() * 1500); } }
    this.flash *= Math.exp(-dt * 7);
    const focus = _focus.copy(pos);
    this.sky.update(S.hours, this.overcast, this.fogAmt, cam, focus, dt);
    this.sky.hemi.intensity += this.flash * 2.2;
    const night = this.sky.night;
    mats().glow.emissiveIntensity = night * 1.7 + (1 - ss(0.05, 0.3, this.sky.elev)) * 0.5; mats().magic.emissiveIntensity = 0.35 + night * 1.6 + Math.sin(this.t * 2) * 0.15;
    (this.water.material as THREE.MeshStandardMaterial).normalMap!.offset.x += dt * 0.004; (this.water.material as THREE.MeshStandardMaterial).normalMap!.offset.y += dt * 0.0025;
    // مصابيح المدن
    this.lampAcc -= dt;
    if (this.lampAcc <= 0) {
      this.lampAcc = 0.6;
      const sorted = this.lampSort;
      for (let i = 0; i < sorted.length; i++) sorted[i].d = sorted[i].l.distanceToSquared(cam);
      sorted.sort(cmpLamp);
      for (let i = 0; i < this.lights.length && i < sorted.length; i++) this.lights[i].position.copy(sorted[i].l);
    }
    for (let i = 0; i < this.lights.length; i++) { const l = this.lights[i]; const near = l.position.distanceTo(cam) < 70; l.intensity = near ? night * 26 * (0.9 + Math.sin(this.t * 7 + i) * 0.06) : 0; }
    // دوّارات المدن (طواحين، منارة)
    for (const t of TOWNS) { const rt = this.towns[t.id]; if (Math.hypot(t.x - cam.x, t.z - cam.z) > 260) continue; for (const s of rt.spinners) { if (s.axis === 'z') s.o.rotation.z += dt * s.sp * (0.5 + this.overcast); else s.o.rotation.y += dt * s.sp; } }
    // دخان
    this.emitAcc -= dt;
    if (this.emitAcc <= 0) {
      this.emitAcc = 0.35;
      for (const t of TOWNS) { const rt = this.towns[t.id]; if (Math.hypot(t.x - cam.x, t.z - cam.z) > 150) continue; for (const sm of rt.smoke) this.emitSmoke(sm); }
    }
    for (const p of this.smokePool) { if (p.life <= 0) continue; p.life -= dt; const u = 1 - p.life / p.max; p.s.position.y += p.vy * dt; p.s.position.x += dt * (0.8 + this.overcast); p.s.scale.setScalar(1.2 + u * 4.5); (p.s.material as THREE.SpriteMaterial).opacity = (1 - u) * 0.45; if (p.life <= 0) p.s.visible = false; }
    for (const p of this.dustPool) { if (p.life <= 0) continue; p.life -= dt; p.s.position.y += p.vy * dt; const u = 1 - p.life / 1.1; p.s.scale.setScalar(0.8 + u * 3); (p.s.material as THREE.SpriteMaterial).opacity = (1 - u) * 0.35; if (p.life <= 0) p.s.visible = false; }
    // مطر وثلج
    this.rainMesh.visible = this.rain > 0.05; this.snowMesh.visible = this.snow > 0.05;
    if (this.rainMesh.visible) {
      this.rainMesh.position.set(cam.x, cam.y - 8, cam.z); (this.rainMesh.material as THREE.LineBasicMaterial).opacity = 0.5 * this.rain;
      const a = this.rainMesh.geometry.attributes.position as THREE.BufferAttribute; const arr = a.array as Float32Array;
      for (let i = 0; i < 900; i++) { const o = i * 6; let y = arr[o + 1] - 32 * dt; if (y < -4) y += 34; arr[o + 1] = y; arr[o + 4] = y - 0.9; }
      a.needsUpdate = true;
    }
    if (this.snowMesh.visible) {
      this.snowMesh.position.set(cam.x, cam.y - 8, cam.z); (this.snowMesh.material as THREE.PointsMaterial).opacity = 0.9 * this.snow;
      const a = this.snowMesh.geometry.attributes.position as THREE.BufferAttribute; const arr = a.array as Float32Array;
      for (let i = 0; i < 1400; i++) { let y = arr[i * 3 + 1] - (1.6 + (i % 5) * 0.3) * dt; arr[i * 3] += Math.sin(this.t + i) * dt * 0.4; if (y < -4) y += 30; arr[i * 3 + 1] = y; }
      a.needsUpdate = true;
    }
    setAmbience(0.3 + this.overcast * 0.6 + (this.pl.mode === 'drive' ? Math.abs(this.v.hspd) * 0.02 : 0), this.rain);
    // اليراعات
    const ffO = night * (1 - this.rain) * (biomeW(pos.x, pos.z).desert < 0.5 ? 1 : 0.2);
    (this.fireflies.material as THREE.PointsMaterial).opacity = ffO * (0.6 + Math.sin(this.t * 3) * 0.3); this.fireflies.visible = ffO > 0.05;
    if (this.fireflies.visible) { this.fireflies.position.set(Math.round(pos.x / 40) * 40, H(Math.round(pos.x / 40) * 40, Math.round(pos.z / 40) * 40) , Math.round(pos.z / 40) * 40); const a = this.fireflies.geometry.attributes.position as THREE.BufferAttribute; const arr = a.array as Float32Array; for (let i = 0; i < 160; i++) { arr[i * 3] += Math.sin(this.t * 0.7 + i) * dt * 0.8; arr[i * 3 + 2] += Math.cos(this.t * 0.6 + i * 1.7) * dt * 0.8; arr[i * 3 + 1] = 0.6 + (Math.sin(this.t * 0.9 + i * 2.1) + 1) * 1.4; } a.needsUpdate = true; }
    // الطيور
    for (const b of this.birds) { b.a += dt * b.sp; b.g.visible = night < 0.5 && this.rain < 0.3; b.g.position.set(pos.x + Math.cos(b.a) * b.r, pos.y + b.h + Math.sin(b.a * 3) * 2, pos.z + Math.sin(b.a) * b.r); b.g.rotation.y = -b.a; b.g.children[0].rotation.z = Math.sin(this.t * 9 + b.r) * 0.6; }
    // اسم الموقع
    const tn = townDist(pos.x, pos.z);
    const inTown = tn.d < 75 ? tn.town.id : null;
    if (inTown !== this.lastTown) {
      this.lastTown = inTown;
      if (inTown && S.screen === 'play') { if (this.lastTown && this.lastTown !== inTown) { const A = TOWN_BY_ID[this.lastTown], Bt = TOWN_BY_ID[inTown]; logRoad(this.lastTown, inTown, Math.round(Math.hypot(A.x - Bt.x, A.z - Bt.z) / 1000)); } this.lastTown = inTown; setRegion(TOWN_BY_ID[inTown].biome); noteSeen(inTown); toast(`🏰 ${TOWN_BY_ID[inTown].name} — ${TOWN_BY_ID[inTown].desc.split('.')[0]}`, 'info'); sfx.bell(); S.stats.trips++; }
      S.locationName = inTown ? TOWN_BY_ID[inTown].name : this.regionName(pos.x, pos.z);
    }
  }
  lampAcc = 0;
  regionName(x: number, z: number) { const b = biomeW(x, z); if (b.desert > 0.5) return 'صحراء الكثبان'; if (b.snow > 0.5) return 'الشمال المتجمد'; if (b.forest > 0.5) return 'غابة الحكماء'; if (b.mountain > 0.5) return 'جبال الحديد'; if (Math.max(Math.abs(x), Math.abs(z)) > 330) return 'الساحل'; return 'سهول الممالك'; }
  emitSmoke(p: THREE.Vector3) {
    const s = this.smokePool.find((q) => q.life <= 0); if (!s) return; s.life = s.max = 4 + Math.random() * 2; s.vy = 1.4 + Math.random() * 0.6; s.s.position.set(p.x + (Math.random() - 0.5) * 0.4, p.y, p.z + (Math.random() - 0.5) * 0.4); s.s.visible = true;
  }
  emitDust(x: number, z: number, a: number) {
    const s = this.dustPool.find((q) => q.life <= 0); if (!s) return; s.life = 1.1; s.vy = 0.7; s.s.position.set(x, H(x, z) + 0.3, z); s.s.visible = true; (s.s.material as THREE.SpriteMaterial).color.set(a < 0.5 ? 0xffc060 : 0xc8b080);
  }
}
export { WORLD, dangerLevel, day, TOWN_BY_ID, setMuted };
