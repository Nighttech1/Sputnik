const API_BASE = "";
const TELEGRAM_BOT_USERNAME = import.meta.env?.VITE_TELEGRAM_BOT || "";

function setTelegramLinks() {
  const href = TELEGRAM_BOT_USERNAME
    ? `https://t.me/${TELEGRAM_BOT_USERNAME}`
    : "https://t.me/";
  for (const id of ["btnTelegram", "btnTelegram2"]) {
    const el = document.getElementById(id);
    if (el) el.href = href;
  }
}

function initNav() {
  const toggle = document.getElementById("navToggle");
  const mobileNav = document.getElementById("mobileNav");
  if (!toggle || !mobileNav) return;

  toggle.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") === "true";
    toggle.setAttribute("aria-expanded", String(!open));
    mobileNav.hidden = open;
  });

  mobileNav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      toggle.setAttribute("aria-expanded", "false");
      mobileNav.hidden = true;
    });
  });
}

function initScrollTop() {
  const btn = document.getElementById("btnScrollTop");
  btn?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

async function fetchStatus() {
  const footnote = document.getElementById("statusFootnote");
  const apiPill = document.querySelector("#statusApi .status-pill");
  const gcalPill = document.querySelector("#statusGcal .status-pill");
  const apiValue = document.getElementById("statusApiValue");
  const gcalValue = document.getElementById("statusGcalValue");
  const gcalHint = document.getElementById("statusGcalHint");

  if (footnote) footnote.textContent = "Обновление…";

  try {
    const res = await fetch(`${API_BASE}/api/cortana/gcal/status`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const gcal = data.gcal || {};

    if (apiPill) apiPill.dataset.state = "ok";
    if (apiValue) apiValue.textContent = "online";

    if (gcalPill) gcalPill.dataset.state = gcal.canWrite ? "ok" : "warn";
    if (gcalValue) {
      gcalValue.textContent = gcal.mock ? "mock mode" : gcal.canWrite ? "write ready" : "read only";
    }
    if (gcalHint) {
      gcalHint.textContent = gcal.configured
        ? `OAuth ${gcal.writeViaOAuth ? "active" : "pending"}`
        : "not configured";
    }
    if (footnote) footnote.textContent = `Обновлено ${new Date().toLocaleTimeString("ru-RU")}`;
  } catch (err) {
    if (apiPill) apiPill.dataset.state = "err";
    if (apiValue) apiValue.textContent = "offline";
    if (gcalPill) gcalPill.dataset.state = "err";
    if (gcalValue) gcalValue.textContent = "unreachable";
    if (footnote) footnote.textContent = `Ошибка: ${err.message}. Запустите backend :3099`;
  }
}

function initStatusButton() {
  document.getElementById("btnStatus")?.addEventListener("click", () => {
    document.getElementById("status")?.scrollIntoView({ behavior: "smooth" });
    fetchStatus();
  });
  fetchStatus();
}

function initMotion() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof gsap === "undefined") {
    document.querySelectorAll("[data-animate]").forEach((el) => {
      el.style.opacity = "1";
      el.style.transform = "none";
    });
    return;
  }

  if (typeof Lenis !== "undefined") {
    const lenis = new Lenis({ duration: 1.1, smoothWheel: true });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  gsap.registerPlugin(ScrollTrigger);

  gsap.utils.toArray("[data-animate='reveal']").forEach((el) => {
    gsap.to(el, {
      opacity: 1,
      y: 0,
      duration: 0.7,
      ease: "power2.out",
      scrollTrigger: {
        trigger: el,
        start: "top 88%",
        toggleActions: "play none none none",
      },
    });
  });

  const ring = document.querySelector(".avatar-frame__ring");
  if (ring) {
    gsap.to(ring, {
      rotation: 360,
      duration: 60,
      repeat: -1,
      ease: "none",
    });
  }
}

setTelegramLinks();
initNav();
initScrollTop();
initStatusButton();
initMotion();
