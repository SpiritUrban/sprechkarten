import { zipStored } from "./zip.js";

const LABEL = /^(Початок|Прикріплення|Функція|Іннервація|Der Ursprung|Der Ansatz|Die Funktion|Die Innervation|Ursprung|Ansatz|Funktion|Innervation)\s*[:.]?\s*/;

const titleEl = document.querySelector("#title");
const sourceEl = document.querySelector("#source");
const sectionsEl = document.querySelector("#sections");
const versionsEl = document.querySelector("#versions");
const noteEl = document.querySelector("#version-note");
const tracksEl = document.querySelector("#tracks");
const readerEl = document.querySelector("#reader");
const nowEl = document.querySelector("#now");
const statusEl = document.querySelector("#status");
const audio = document.querySelector("#audio");
const downloadOne = document.querySelector("#download-one");
const downloadAll = document.querySelector("#download-all");
const fromStart = document.querySelector("#from-start");
const prevButton = document.querySelector("#prev");
const nextButton = document.querySelector("#next");

let catalog = null;
let section = null;
let version = null;
let track = null;
let downloadToken = 0;

function fileUrl(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}

function isGerman(text) {
  const cyrillic = (text.match(/[А-Яа-яІіЇїЄєҐґ]/g) || []).length;
  const latin = (text.match(/[A-Za-zÄÖÜäöüß]/gu) || []).length;
  return latin > cyrillic;
}

function readHash() {
  const raw = location.hash.replace(/^#/, "");
  if (!raw) return [];
  return raw.split("/").map((part) => {
    try { return decodeURIComponent(part); } catch { return part; }
  });
}

function writeHash() {
  if (!section || !version || !track) return;
  const next = `#${[section.id, version.id, track.id].map(encodeURIComponent).join("/")}`;
  if (location.hash !== next) history.replaceState(null, "", next);
}

function findPlace(ids) {
  const [sectionId, versionId, trackId] = ids;
  const nextSection = catalog.sections.find((item) => item.id === sectionId) || catalog.sections[0];
  const nextVersion = nextSection.versions.find((item) => item.id === versionId) || nextSection.versions[0];
  const nextTrack = nextVersion.tracks.find((item) => item.id === trackId)
    || nextVersion.tracks.find((item) => item.id === track?.id)
    || nextVersion.tracks[0];
  return { nextSection, nextVersion, nextTrack };
}

function setStatus(message) {
  statusEl.textContent = message || "";
}

function renderChrome() {
  titleEl.textContent = `${section.number} · ${section.title}`;
  document.title = `${section.title} — Sprechkarten`;
  if (section.source) {
    sourceEl.hidden = false;
    sourceEl.href = fileUrl(section.source);
    sourceEl.textContent = "PDF джерела";
  } else {
    sourceEl.hidden = true;
  }

  sectionsEl.replaceChildren(...catalog.sections.map((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${item.number} ${item.title}`;
    button.setAttribute("aria-pressed", String(item === section));
    button.addEventListener("click", () => choose(item, item.versions[0], item.versions[0].tracks[0], false));
    return button;
  }));

  versionsEl.replaceChildren(...section.versions.map((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.role = "tab";
    button.textContent = item.label;
    button.setAttribute("aria-selected", String(item === version));
    button.classList.toggle("active", item === version);
    button.addEventListener("click", () => {
      const same = item.tracks.find((entry) => entry.id === track.id) || item.tracks[0];
      choose(section, item, same, !audio.paused && !audio.ended);
    });
    return button;
  }));
  noteEl.textContent = `${version.note}. ${version.tracks.length} карток.`;
}

function renderTracks() {
  tracksEl.replaceChildren(...version.tracks.map((item, index) => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "track";
    if (item === track) button.setAttribute("aria-current", "true");
    const number = document.createElement("span");
    number.className = "num";
    number.textContent = String(index + 1).padStart(2, "0");
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = item.heading;
    button.append(number, name);
    button.addEventListener("click", () => choose(section, version, item, true));
    li.append(button);
    if (item.audio) {
      const link = document.createElement("a");
      link.className = "get";
      link.href = fileUrl(item.audio);
      link.download = `${item.id}.mp3`;
      link.textContent = "mp3";
      link.title = "Завантажити цю доріжку";
      li.append(link);
      li.style.display = "grid";
      li.style.gridTemplateColumns = "minmax(0, 1fr) auto";
      li.style.alignItems = "center";
    }
    return li;
  }));
  const current = tracksEl.querySelector("[aria-current='true']");
  current?.scrollIntoView({ block: "nearest" });
}

function renderReader() {
  readerEl.replaceChildren();
  const kicker = document.createElement("p");
  kicker.className = "kicker";
  const index = version.tracks.indexOf(track) + 1;
  kicker.textContent = `${String(index).padStart(2, "0")} · ${version.label}`;
  const heading = document.createElement("h2");
  heading.textContent = track.heading;
  readerEl.append(kicker, heading);
  const mixed = version.id === "попередня";
  for (const paragraph of track.paragraphs) {
    const p = document.createElement("p");
    p.className = "spoken";
    const german = isGerman(paragraph);
    if (mixed && german) p.classList.add("de");
    p.lang = german ? "de" : "uk";
    const match = paragraph.match(LABEL);
    if (match) {
      const label = document.createElement("span");
      label.className = "label";
      label.textContent = match[1];
      p.append(label, document.createTextNode(paragraph.slice(match[0].length)));
    } else {
      p.textContent = paragraph;
    }
    readerEl.append(p);
  }
}

function loadAudio(play) {
  nowEl.textContent = track.heading;
  if (!track.audio) {
    audio.removeAttribute("src");
    downloadOne.hidden = true;
    setStatus("Для цієї картки ще немає аудіо.");
    return;
  }
  const url = fileUrl(track.audio);
  if (audio.getAttribute("src") !== url) {
    audio.src = url;
  }
  downloadOne.hidden = false;
  downloadOne.href = url;
  downloadOne.download = `${track.id}.mp3`;
  if (play) {
    audio.play().catch(() => setStatus("Браузер чекає на жест, щоб почати звук. Натисніть відтворення на плеєрі."));
  }
}

function choose(nextSection, nextVersion, nextTrack, play) {
  section = nextSection;
  version = nextVersion;
  track = nextTrack;
  writeHash();
  renderChrome();
  renderTracks();
  renderReader();
  loadAudio(play);
  prevButton.disabled = version.tracks[0] === track;
  nextButton.disabled = version.tracks.at(-1) === track;
  downloadAll.disabled = !version.tracks.some((item) => item.audio);
}

function step(delta) {
  const index = version.tracks.indexOf(track) + delta;
  const next = version.tracks[index];
  if (next) choose(section, version, next, true);
}

function applyHash(play) {
  const place = findPlace(readHash());
  choose(place.nextSection, place.nextVersion, place.nextTrack, play);
}

async function mapPool(items, limit, task) {
  const out = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await task(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

async function downloadSection() {
  const token = downloadToken + 1;
  downloadToken = token;
  const files = version.tracks.filter((item) => item.audio);
  downloadAll.disabled = true;
  try {
    const packed = await mapPool(files, 3, async (item, index) => {
      if (token !== downloadToken) return null;
      setStatus(`Збираю архів: ${index + 1} із ${files.length}`);
      const response = await fetch(fileUrl(item.audio));
      if (!response.ok) throw new Error(item.audio);
      return { name: `${item.id}.mp3`, data: new Uint8Array(await response.arrayBuffer()) };
    });
    if (token !== downloadToken) return;
    const blob = new Blob([zipStored(packed)], { type: "application/zip" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `${section.id}-${version.id}.zip`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setStatus(`Архів ${link.download} збережено.`);
  } catch {
    setStatus("Не вдалося зібрати архів розділу.");
  } finally {
    if (token === downloadToken) downloadAll.disabled = false;
  }
}

prevButton.addEventListener("click", () => step(-1));
nextButton.addEventListener("click", () => step(1));
fromStart.addEventListener("click", () => choose(section, version, version.tracks[0], true));
downloadAll.addEventListener("click", downloadSection);
audio.addEventListener("play", () => {
  if (statusEl.textContent.startsWith("Браузер")) setStatus("");
});
audio.addEventListener("ended", () => {
  if (version.tracks.at(-1) !== track) step(1);
});
audio.addEventListener("error", () => setStatus("Не вдалося відтворити цю доріжку."));
window.addEventListener("hashchange", () => applyHash(false));

try {
  const response = await fetch("catalog.json");
  if (!response.ok) throw new Error("catalog");
  catalog = await response.json();
  if (!catalog.sections.length) {
    titleEl.textContent = "Розділів ще немає";
  } else {
    applyHash(false);
  }
} catch {
  titleEl.textContent = "Не вдалося відкрити каталог";
  setStatus("У теці проєкту запустіть python3 -m http.server і відкрийте видану адресу.");
}
