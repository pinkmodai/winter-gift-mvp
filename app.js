const params = new URLSearchParams(window.location.search);
const previewGift = params.get("gift");
const devMode = params.get("dev") === "1";

const byId = (id) => document.getElementById(id);
const root = document.documentElement;
const body = document.body;
const canvas = byId("sparkles");
const context = canvas.getContext("2d", { alpha: true });
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let chosenGift;
let chosenGiftId;
let starField = [];
let animationFrame = 0;
let opening = false;
let prefetchTimer = 0;
let prefetchVersion = 0;

function setText(id, value) {
  const element = byId(id);
  if (element && value) element.textContent = value;
}

function applyGift(gift, giftId) {
  chosenGift = gift;
  chosenGiftId = giftId;
  body.dataset.gift = giftId;
  document.title = `${gift.title}，${gift.headline}`;

  setText("giftNumber", gift.number);
  setText("overline", gift.overline);
  setText("title", gift.title);
  setText("headline", gift.headline);
  setText("message", gift.message);
  setText("sealText", gift.seal);
  setText("giftKind", gift.giftKind);
  setText("buttonLabel", gift.button);
  setText("note", gift.note);
  setText("effectName", gift.effectName);

  Object.entries(gift.theme).forEach(([name, value]) => {
    root.style.setProperty(`--${toKebabCase(name)}`, value);
  });

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = gift.theme.skyBottom;

  scheduleEffectPrefetch(gift);
}

function scheduleEffectPrefetch(gift) {
  window.clearTimeout(prefetchTimer);
  const version = ++prefetchVersion;

  prefetchTimer = window.setTimeout(async () => {
    try {
      const entryUrl = new URL(gift.effectUrl, window.location.href);
      const response = await fetch(entryUrl, { cache: "force-cache" });
      if (!response.ok || version !== prefetchVersion) return;

      const documentFromEffect = new DOMParser().parseFromString(await response.text(), "text/html");
      const resources = new Set();
      documentFromEffect
        .querySelectorAll('script[src], link[href][rel="stylesheet"], link[href][rel="modulepreload"]')
        .forEach((element) => {
          const rawUrl = element.getAttribute("src") || element.getAttribute("href");
          if (!rawUrl) return;
          const resourceUrl = new URL(rawUrl, entryUrl);
          if (resourceUrl.origin === window.location.origin) resources.add(resourceUrl.href);
        });

      await Promise.allSettled(
        [...resources].slice(0, 12).map((resourceUrl) =>
          fetch(resourceUrl, { cache: "force-cache" }),
        ),
      );
    } catch {
      // Prefetch is best-effort; the normal claim flow remains authoritative.
    }
  }, 650);
}

function setupDeveloperMode(catalog, initialGiftId) {
  body.classList.add("dev-mode");
  const controller = byId("devController");
  const options = byId("devOptions");
  controller.hidden = false;
  options.replaceChildren();

  const buttons = new Map();
  Object.entries(catalog.gifts).forEach(([giftId, gift]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.gift = giftId;
    button.textContent = gift.shortName;
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => selectDeveloperGift(giftId));
    options.appendChild(button);
    buttons.set(giftId, button);
  });

  function selectDeveloperGift(giftId) {
    const gift = catalog.gifts[giftId];
    if (!gift) return;
    applyGift(gift, giftId);
    buttons.forEach((button, id) => {
      button.setAttribute("aria-pressed", String(id === giftId));
    });
    setText("devCurrent", `当前：${gift.shortName}`);
    try {
      sessionStorage.setItem("gift-dev-selection", giftId);
    } catch {
      // Private browsing may disable session storage; switching still works.
    }

    const url = new URL(window.location.href);
    url.searchParams.set("dev", "1");
    url.searchParams.set("gift", giftId);
    window.history.replaceState({}, "", url);
  }

  selectDeveloperGift(initialGiftId);
}

function pickRandomGift(gifts, allowedIds) {
  const weighted = allowedIds.map((id) => ({ id, weight: Math.max(1, Number(gifts[id].weight) || 1) }));
  const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  let roll;
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const values = new Uint32Array(1);
    const ceiling = Math.floor(0x100000000 / total) * total;
    do {
      globalThis.crypto.getRandomValues(values);
    } while (values[0] >= ceiling);
    roll = values[0] % total;
  } else {
    roll = Math.floor(Math.random() * total);
  }
  for (const entry of weighted) {
    roll -= entry.weight;
    if (roll < 0) return entry.id;
  }
  return weighted.at(-1).id;
}

function toKebabCase(value) {
  return value.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function createStars() {
  const area = Math.min(window.innerWidth * window.innerHeight, 1100000);
  const count = reduceMotion.matches ? 24 : Math.max(34, Math.min(72, Math.round(area / 15000)));
  starField = Array.from({ length: count }, (_, index) => ({
    x: Math.random(),
    y: Math.random(),
    radius: 0.65 + Math.random() * 1.35,
    alpha: 0.17 + Math.random() * 0.47,
    speed: 0.00002 + Math.random() * 0.000055,
    phase: index * 0.83 + Math.random() * Math.PI,
  }));
}

function resizeCanvas() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * ratio);
  canvas.height = Math.round(window.innerHeight * ratio);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  createStars();
  if (reduceMotion.matches) drawStars(0);
}

function drawStars(time) {
  context.clearRect(0, 0, window.innerWidth, window.innerHeight);

  for (const star of starField) {
    if (!reduceMotion.matches) {
      star.y -= star.speed * 16;
      if (star.y < -0.02) {
        star.y = 1.02;
        star.x = Math.random();
      }
    }

    const shimmer = 0.68 + Math.sin(time * 0.0012 + star.phase) * 0.32;
    const x = star.x * window.innerWidth;
    const y = star.y * window.innerHeight;

    context.beginPath();
    context.fillStyle = `rgba(255, 232, 181, ${star.alpha * shimmer})`;
    context.arc(x, y, star.radius, 0, Math.PI * 2);
    context.fill();
  }

  if (!reduceMotion.matches && !document.hidden) {
    animationFrame = window.requestAnimationFrame(drawStars);
  }
}

function startStars() {
  window.cancelAnimationFrame(animationFrame);
  drawStars(performance.now());
}

function playOpeningChime() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  try {
    const audio = new AudioContextClass();
    const master = audio.createGain();
    master.gain.setValueAtTime(0.0001, audio.currentTime);
    master.gain.exponentialRampToValueAtTime(0.075, audio.currentTime + 0.04);
    master.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 1.25);
    master.connect(audio.destination);

    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
      const start = audio.currentTime + index * 0.085;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = index === 3 ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.72 - index * 0.1, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(start);
      oscillator.stop(start + 0.78);
    });

    window.setTimeout(() => audio.close().catch(() => {}), 1600);
  } catch {
    // A silent opening still leaves every visual step intact.
  }
}

function createBurst() {
  const burst = byId("burst");
  const stage = byId("giftArt").getBoundingClientRect();
  const originX = stage.left + stage.width / 2;
  const originY = stage.top + stage.height * 0.42;
  const colors = [
    chosenGift.theme.accent,
    chosenGift.theme.accentSoft,
    chosenGift.theme.glow,
    "#ffffff",
    chosenGift.theme.ribbon,
  ];
  const count = reduceMotion.matches ? 10 : 44;

  burst.replaceChildren();
  for (let index = 0; index < count; index += 1) {
    const particle = document.createElement("i");
    const angle = (Math.PI * 2 * index) / count + (Math.random() - 0.5) * 0.45;
    const distance = 95 + Math.random() * 270;
    const size = 3 + Math.random() * 7;
    particle.className = "burst-particle";
    particle.style.setProperty("--left", `${originX}px`);
    particle.style.setProperty("--top", `${originY}px`);
    particle.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
    particle.style.setProperty("--dy", `${Math.sin(angle) * distance - 48}px`);
    particle.style.setProperty("--size", `${size}px`);
    particle.style.setProperty("--radius", index % 4 === 0 ? "50%" : index % 3 === 0 ? "2px" : "1px");
    particle.style.setProperty("--rotation", `${Math.round((Math.random() - 0.5) * 620)}deg`);
    particle.style.setProperty("--scale", `${0.7 + Math.random() * 0.75}`);
    particle.style.setProperty("--duration", `${720 + Math.random() * 520}ms`);
    particle.style.setProperty("--delay", `${Math.random() * 90}ms`);
    particle.style.setProperty("--color", colors[index % colors.length]);
    burst.appendChild(particle);
  }
}

function openGift() {
  if (opening || !chosenGift) return;
  opening = true;

  const button = byId("claimButton");
  const departure = byId("departure");
  const stage = byId("giftArt").getBoundingClientRect();
  button.disabled = true;
  button.setAttribute("aria-busy", "true");

  departure.style.setProperty("--origin-x", `${stage.left + stage.width / 2}px`);
  departure.style.setProperty("--origin-y", `${stage.top + stage.height * 0.48}px`);

  playOpeningChime();
  createBurst();
  body.classList.add("is-opening");

  window.setTimeout(() => {
    departure.classList.add("is-visible");
  }, reduceMotion.matches ? 20 : 620);

  window.setTimeout(() => {
    window.location.assign(new URL(chosenGift.effectUrl, window.location.href).href);
  }, reduceMotion.matches ? 180 : 1320);
}

async function init() {
  resizeCanvas();

  try {
    const response = await fetch("./catalog.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`catalog ${response.status}`);
    const catalog = await response.json();
    const giftIds = Object.keys(catalog.gifts);
    let rememberedGiftId = null;
    if (devMode) {
      try {
        rememberedGiftId = sessionStorage.getItem("gift-dev-selection");
      } catch {
        rememberedGiftId = null;
      }
    }
    const giftId = catalog.gifts[previewGift]
      ? previewGift
      : devMode && catalog.gifts[rememberedGiftId]
        ? rememberedGiftId
        : devMode
          ? giftIds[0]
          : pickRandomGift(catalog.gifts, giftIds);
    if (devMode) setupDeveloperMode(catalog, giftId);
    else applyGift(catalog.gifts[giftId], giftId);
  } catch (error) {
    console.error("礼物配置加载失败", error);
    setText("headline", "礼物正在赶来的路上");
    setText("message", "请稍后刷新页面，再打开这份特意为你准备的心意。");
    byId("claimButton").disabled = true;
  }

  byId("claimButton").addEventListener("click", openGift);
  window.addEventListener("resize", resizeCanvas, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) window.cancelAnimationFrame(animationFrame);
    else startStars();
  });
}

init();
