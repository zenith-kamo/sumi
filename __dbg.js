
'use strict';

const PRISTINE_DOC = document.documentElement.cloneNode(true);

function buildAppHtml() {
  const baseHref = location.href.replace(/[^/]*$/, '');
  const root = PRISTINE_DOC.cloneNode(true);
  const titleElement = root.querySelector('title');
  if (titleElement) titleElement.textContent = settings.title || DEFAULT_TITLE;
  const iconUrl = Appearance.iconUrl();
  root.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((link) => {
    link.setAttribute('href', iconUrl);
  });
  const html = root.outerHTML;
  return '<!DOCTYPE html>\n' + html
    .replace('<head>', () => '<head><base href="' + baseHref + '">')
    .replace(/^<html([^>]*)>/, '<html$1 data-cloaked>');
}

const SERVICES = [
  { id: 'shadow', name: 'Shadow', icon: './img/shadow.png' },
  { id: 'doge', name: 'Doge UB', icon: './img/doge.png' },
  { id: 'opium', name: 'Opium', icon: './img/opium.png' },
  { id: 'fern', name: 'Fern', icon: './img/fern.svg' },
  { id: 'utopia', name: 'Utopia', icon: './img/utopia.png'}
];

const DEFAULT_TITLE = 'Google';
const ICON_SIZE = 256;

const APPEARANCE_PRESETS = [
  { id: 'google', label: 'Google', title: 'Google', icon: './favicon.png', desc: 'Google アイコン + Google' },
  { id: 'sumi1',  label: 'Sumi 1', title: 'Sumi',   icon: './img/sumi1.png', desc: 'Sumi1 アイコン + Sumi' },
  { id: 'sumi2',  label: 'Sumi 2', title: 'Sumi',   icon: './img/sumi2.png', desc: 'Sumi2 アイコン + Sumi' },
];

const REPO = 'zenith-kamo/sumi';
const BRANCH = 'main';
const LIST_DIR = 'link';
const PROBE_TIMEOUT_MS = 20000;
const PROBE_CONCURRENCY = 6;

const URL_PROVIDERS = {
  github:     { label: 'GitHub Raw',       listUrl: (service) => `https://raw.githubusercontent.com/${REPO}/refs/heads/${BRANCH}/${LIST_DIR}/${service.id}.txt` },
  statically: { label: 'Statically',       listUrl: (service) => `https://cdn.statically.io/gh/${REPO}@${BRANCH}/${LIST_DIR}/${service.id}.txt` },
  githack:    { label: 'raw.githack.com',  listUrl: (service) => `https://raw.githack.com/${REPO}/${BRANCH}/${LIST_DIR}/${service.id}.txt` },
  githubraw:  { label: 'githubraw.com',    listUrl: (service) => `https://githubraw.com/${REPO}/${BRANCH}/${LIST_DIR}/${service.id}.txt` },
  esmsh:      { label: 'esm.sh',           listUrl: (service) => `https://esm.sh/gh/${REPO}@${BRANCH}/${LIST_DIR}/${service.id}.txt` },
  jsdelivr:   { label: 'jsDelivr',         listUrl: (service) => `https://cdn.jsdelivr.net/gh/${REPO}@${BRANCH}/${LIST_DIR}/${service.id}.txt` },
};

const SOURCES = [
  { id: 'auto',       label: 'Auto',            desc: 'GitHub Raw を優先し、失敗時に他の取得先へ順番に切り替えます', providers: ['github', 'statically', 'githack', 'githubraw', 'esmsh', 'jsdelivr'] },
  { id: 'github',     label: 'GitHub Raw',      desc: 'GitHub Raw のみを使用します',                                  providers: ['github'] },
  { id: 'jsdelivr',   label: 'jsDelivr',        desc: 'jsDelivr のみを使用します',                                    providers: ['jsdelivr'] },
  { id: 'statically', label: 'Statically',      desc: 'cdn.statically.io のみを使用します',                           providers: ['statically'] },
  { id: 'esmsh',      label: 'esm.sh',          desc: 'esm.sh のみを使用します',                                      providers: ['esmsh'] },
  { id: 'githack',    label: 'raw.githack.com', desc: 'raw.githack.com のみを使用します',                             providers: ['githack'] },
  { id: 'githubraw',  label: 'githubraw.com',   desc: 'githubraw.com のみを使用します',                               providers: ['githubraw'] },
];

const $ = (selector) => document.querySelector(selector);
const CHECK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';

const Store = {
  KEY: 'unblock-proxy:settings',
  defaults: { source: 'auto', cloaking: false, title: 'Google', icon: 'google', customIcon: '' },
  data: null,
  load() {
    try {
      return { ...this.defaults, ...(JSON.parse(localStorage.getItem(this.KEY)) || {}) };
    } catch {
      return { ...this.defaults };
    }
  },
  save(patch) {
    Object.assign(this.data, patch);
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch {}
  },
};
Store.data = Store.load();
const settings = Store.data;

function currentSource() {
  return SOURCES.find((source) => source.id === settings.source) || SOURCES[0];
}

/** Liquid Glass の適用・解除をまとめて扱う(動的に作る要素はフィルタを破棄しないとリークする) */
const Glass = {
  handles: new WeakMap(),
  apply(element, options) {
    if (this.handles.has(element)) return;
    this.handles.set(element, LiquidGlass.applyGlassEffect(element, options));
  },
  release(element) {
    const handle = this.handles.get(element);
    if (!handle) return;
    handle.destroy();
    this.handles.delete(element);
  },
  press(element) {
    let options = { pressScale: 1.14, holdScale: 1.22 };
    if (element.classList.contains('service')) options = { pressScale: 1.05, holdScale: 1.09 };
    else if (element.classList.contains('btn')) options = { pressScale: 1.07, holdScale: 1.12 };
    else if (element.classList.contains('mini-btn')) options = { pressScale: 1.1, holdScale: 1.16 };
    LiquidGlass.enablePressEffect(element, options);
  },
};

const UI = {
  views: { menu: $('#view-menu'), launch: $('#view-launch') },
  showView(name) {
    for (const view of Object.values(this.views)) view.classList.remove('active');
    this.views[name].classList.add('active');
    document.body.dataset.view = name;
  },
  toast(message) {
    const el = document.createElement('div');
    el.className = 'toast glass';
    el.textContent = message;
    $('#toast-wrap').appendChild(el);
    Glass.apply(el);
    setTimeout(() => {
      el.classList.add('out');
      el.addEventListener('animationend', () => {
        Glass.release(el);
        el.remove();
      }, { once: true });
    }, 2600);
  },
};

function buildMenu() {
  const grid = $('#service-grid');
  for (const service of SERVICES) {
    const button = document.createElement('button');
    button.className = 'service glass press';
    button.innerHTML = '<span class="tile"><img alt="" draggable="false" /></span><span class="service-name"></span>';
    const image = button.querySelector('img');
    image.src = service.icon;
    image.addEventListener('error', () => {
      image.onerror = null;
      image.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="%23f4f4f6" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>');
    });
    button.querySelector('.service-name').textContent = service.name;
    button.addEventListener('click', () => Launcher.launch(service));
    grid.appendChild(button);
  }
}

const Sources = {
  async fetchText(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  },

  parseList(text) {
    return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  },

  /** スキームの無い行を https:// 扱いにし、不正な行・重複・http(s)以外を除く */
  normalizeUrls(lines) {
    const seen = new Set();
    const result = [];
    for (const line of lines) {
      let value = line.trim();
      if (!value) continue;
      if (value.startsWith('//')) value = 'https:' + value;
      else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = 'https://' + value;
      let url;
      try { url = new URL(value); } catch { continue; }
      if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
      if (seen.has(url.href)) continue;
      seen.add(url.href);
      result.push(url.href);
    }
    return result;
  },

  async fetchList(service) {
    let lastError = null;
    for (const providerId of currentSource().providers) {
      const provider = URL_PROVIDERS[providerId];
      try {
        const list = this.normalizeUrls(this.parseList(await this.fetchText(provider.listUrl(service))));
        if (list.length > 0) return list;
        lastError = new Error(`${provider.label}: リストが空です`);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('URLリストを取得できませんでした');
  },
};

const SourceList = {
  element: $('#source-list'),

  init() {
    for (const source of SOURCES) {
      const option = document.createElement('button');
      option.className = 'opt';
      option.setAttribute('role', 'radio');
      option.dataset.id = source.id;
      option.innerHTML = '<span><span class="name"></span><span class="sub"></span></span><span class="check">' + CHECK_ICON + '</span>';
      option.querySelector('.name').textContent = source.label;
      option.querySelector('.sub').textContent = source.desc;
      option.addEventListener('click', () => this.choose(source.id));
      this.element.appendChild(option);
    }
    this.element.addEventListener('keydown', (event) => this.handleKey(event));
    this.sync();
  },

  options() {
    return Array.from(this.element.querySelectorAll('.opt'));
  },

  sync() {
    const selectedId = currentSource().id;
    for (const option of this.options()) {
      const isSelected = option.dataset.id === selectedId;
      option.setAttribute('aria-checked', String(isSelected));
      option.tabIndex = isSelected ? 0 : -1;
    }
  },

  choose(id) {
    if (currentSource().id === id) return;
    Store.save({ source: id });
    this.sync();
    UI.toast('取得先: ' + currentSource().label);
  },

  handleKey(event) {
    const options = this.options();
    const currentIndex = options.findIndex((option) => option.getAttribute('aria-checked') === 'true');
    let nextIndex = null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % options.length;
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + options.length) % options.length;
    if (nextIndex === null) return;

    event.preventDefault();
    this.choose(options[nextIndex].dataset.id);
    options[nextIndex].focus();
  },
};

const Appearance = {
  titleInput: null,

  init() {
    this.titleInput = $('#title-input');
    this.titleInput.addEventListener('input', () => this.onTitleInput());
    this.titleInput.addEventListener('blur', () => this.commitTitle(true));
    this.titleInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      this.commitTitle(true);
      this.titleInput.blur();
    });
    $('#btn-upload-icon').addEventListener('click', () => $('#icon-file').click());
    $('#icon-file').addEventListener('change', (event) => this.onFile(event));
    IconList.init();
    this.apply();
  },

  preset(id) {
    return APPEARANCE_PRESETS.find((preset) => preset.id === id) || null;
  },

  iconUrl() {
    if (settings.icon === 'custom' && settings.customIcon) return settings.customIcon;
    return (this.preset(settings.icon) || APPEARANCE_PRESETS[0]).icon;
  },

  apply() {
    document.title = settings.title || DEFAULT_TITLE;
    const iconUrl = this.iconUrl();
    document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((link) => {
      link.setAttribute('href', iconUrl);
    });
    if (this.titleInput && document.activeElement !== this.titleInput) {
      this.titleInput.value = settings.title || '';
    }
    IconList.sync();
  },

  setPreset(id) {
    const preset = this.preset(id);
    if (!preset) return;
    Store.save({ icon: preset.id, title: preset.title });
    this.apply();
    this.titleInput.value = preset.title;
    UI.toast('表示を「' + preset.label + '」に変更しました');
  },

  onTitleInput() {
    const title = this.titleInput.value.trim() || DEFAULT_TITLE;
    Store.save({ title });
    document.title = title;
  },

  commitTitle(updateInput) {
    const title = this.titleInput.value.trim() || DEFAULT_TITLE;
    Store.save({ title });
    document.title = title;
    if (updateInput) this.titleInput.value = title;
  },

  onFile(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
      UI.toast('画像ファイルを選択してください');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      UI.toast('画像は5MB以下にしてください');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        if (!image.width || !image.height) {
          UI.toast('画像を読み込めませんでした');
          return;
        }
        try {
          const canvas = document.createElement('canvas');
          canvas.width = ICON_SIZE;
          canvas.height = ICON_SIZE;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('canvas unavailable');
          const scale = Math.max(ICON_SIZE / image.width, ICON_SIZE / image.height);
          const width = image.width * scale;
          const height = image.height * scale;
          context.drawImage(image, (ICON_SIZE - width) / 2, (ICON_SIZE - height) / 2, width, height);
          Store.save({ icon: 'custom', customIcon: canvas.toDataURL('image/png') });
          this.apply();
          UI.toast('アイコンを変更しました');
        } catch {
          UI.toast('この画像は使用できません');
        }
      };
      image.onerror = () => UI.toast('画像を読み込めませんでした');
      image.src = reader.result;
    };
    reader.onerror = () => UI.toast('画像を読み込めませんでした');
    reader.readAsDataURL(file);
  },
};

const IconList = {
  element: null,

  init() {
    this.element = $('#icon-list');
    for (const preset of APPEARANCE_PRESETS) {
      this.element.appendChild(this.createOption(preset.id, preset.icon, preset.label, preset.desc));
    }
    this.element.appendChild(this.createOption('custom', '', 'カスタム', 'アップロードした画像'));
    this.element.addEventListener('keydown', (event) => this.handleKey(event));
    this.sync();
  },

  createOption(id, icon, label, desc) {
    const option = document.createElement('button');
    option.className = 'opt';
    option.setAttribute('role', 'radio');
    option.dataset.id = id;
    option.innerHTML = '<span class="meta"><img class="thumb" alt="" /><span><span class="name"></span><span class="sub"></span></span></span><span class="check">' + CHECK_ICON + '</span>';
    if (icon) option.querySelector('.thumb').src = icon;
    option.querySelector('.name').textContent = label;
    option.querySelector('.sub').textContent = desc;
    option.addEventListener('click', () => this.choose(id));
    return option;
  },

  options() {
    return Array.from(this.element.querySelectorAll('.opt')).filter((option) => !option.hidden);
  },

  sync() {
    const customOption = this.element.querySelector('[data-id="custom"]');
    const hasCustom = Boolean(settings.customIcon);
    customOption.hidden = !hasCustom;
    if (hasCustom) customOption.querySelector('.thumb').src = settings.customIcon;

    const preset = Appearance.preset(settings.icon);
    const selectedId = hasCustom && settings.icon === 'custom' ? 'custom' : (preset ? preset.id : 'google');
    for (const option of this.options()) {
      const isSelected = option.dataset.id === selectedId;
      option.setAttribute('aria-checked', String(isSelected));
      option.tabIndex = isSelected ? 0 : -1;
    }
  },

  choose(id) {
    if (id === 'custom') {
      if (!settings.customIcon) return;
      Store.save({ icon: 'custom' });
      Appearance.apply();
      UI.toast('アイコンを変更しました');
      return;
    }
    Appearance.setPreset(id);
  },

  handleKey(event) {
    const options = this.options();
    const currentIndex = options.findIndex((option) => option.getAttribute('aria-checked') === 'true');
    let nextIndex = null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % options.length;
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + options.length) % options.length;
    if (nextIndex === null) return;

    event.preventDefault();
    const next = options[nextIndex];
    this.choose(next.dataset.id);
    next.focus();
  },
};

const UrlAlert = {
  card: null,
  fab: null,
  url: '',
  timer: 0,

  init() {
    this.card = $('#url-card');
    this.fab = $('#url-fab');
    $('#url-close').addEventListener('click', () => this.collapse());
    $('#url-copy').addEventListener('click', () => this.copy());
    this.fab.addEventListener('click', () => this.expand());
    this.card.addEventListener('pointerenter', () => clearTimeout(this.timer));
    this.card.addEventListener('pointerleave', () => this.schedule());
  },

  show(url, position, total) {
    this.url = url;
    $('#url-value').textContent = url;
    $('#url-value').title = url;
    $('#url-count').textContent = '· ' + position + ' / ' + total;
    this.expand();
  },

  expand() {
    if (!this.url) return;
    this.card.classList.add('show');
    this.fab.classList.remove('show');
    this.schedule();
  },

  collapse() {
    clearTimeout(this.timer);
    this.card.classList.remove('show');
    if (this.url) this.fab.classList.add('show');
  },

  hide() {
    clearTimeout(this.timer);
    this.url = '';
    this.card.classList.remove('show');
    this.fab.classList.remove('show');
  },

  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.collapse(), UrlAlert.AUTO_COLLAPSE_MS);
  },

  copy() {
    if (!this.url) return;
    const done = () => UI.toast('URLをコピーしました');
    const failed = () => UI.toast('コピーできませんでした');
    try {
      navigator.clipboard.writeText(this.url).then(done, failed);
    } catch {
      failed();
    }
  },
};
UrlAlert.AUTO_COLLAPSE_MS = 9000;

const Launcher = {
  current: null,
  busy: false,
  switching: false,
  sessionId: 0,
  controller: null,
  urls: [],
  tried: new Set(),
  frame: null,
  fetchHealthy: true,
  elements: {
    status: $('#launch-status'),
    pill: $('#status-pill'),
    text: $('#status-text'),
    error: $('#error-box'),
    errorMessage: $('#error-message'),
    area: $('#frame-area'),
    title: $('#launch-title'),
    sub: $('#launch-sub'),
    icon: $('#launch-icon'),
    next: $('#btn-next'),
  },

  /** 到達確認用の fetch がこの環境で使えるか(同一オリジンへのfetchで確認する) */
  async checkFetch() {
    try {
      await fetch(document.baseURI, { method: 'HEAD', cache: 'no-store' });
      this.fetchHealthy = true;
    } catch {
      this.fetchHealthy = false;
    }
  },

  setHeader(service) {
    this.elements.title.textContent = service.name;
    this.elements.sub.textContent = '';
    this.elements.icon.hidden = false;
    this.elements.icon.onerror = () => { this.elements.icon.hidden = true; };
    this.elements.icon.src = service.icon;
  },

  updateNext() {
    this.elements.next.disabled = !this.frame || this.switching;
    this.elements.next.classList.toggle('busy', this.switching);
  },

  showStatus(text) {
    this.elements.status.hidden = false;
    this.elements.pill.hidden = false;
    this.elements.error.hidden = true;
    this.elements.text.textContent = text;
  },

  showError(message) {
    this.busy = false;
    this.elements.status.hidden = false;
    this.elements.pill.hidden = true;
    this.elements.error.hidden = false;
    this.elements.errorMessage.textContent = message;
    this.elements.sub.textContent = '';
    UrlAlert.hide();
    this.updateNext();
  },

  clearFrames() {
    this.elements.area.querySelectorAll('iframe').forEach((frame) => frame.remove());
    this.frame = null;
  },

  async launch(service) {
    if (this.busy) return;
    this.current = service;
    this.busy = true;
    this.switching = false;
    const session = ++this.sessionId;

    if (this.controller) this.controller.abort();
    const controller = new AbortController();
    this.controller = controller;

    this.clearFrames();
    UrlAlert.hide();
    this.urls = [];
    this.tried = new Set();
    this.setHeader(service);
    UI.showView('launch');
    this.showStatus(service.name + ' を準備しています');
    this.updateNext();

    let urls;
    try {
      [urls] = await Promise.all([Sources.fetchList(service), this.checkFetch()]);
    } catch (error) {
      if (session === this.sessionId) {
        this.showError('URLリストの取得に失敗しました。ネットワーク接続を確認するか、取得先を変更してください。(' + error.message + ')');
      }
      return;
    }

    if (session !== this.sessionId) return;
    this.urls = urls;

    let result;
    try {
      result = await this.probeFirstAvailable(
        urls.map((url, index) => ({ url, index })),
        controller.signal,
        (position) => {
          if (session === this.sessionId) this.showStatus('接続中… ' + position + ' / ' + urls.length);
        },
        (url) => this.tried.add(url),
      );
    } catch {
      if (session === this.sessionId) {
        this.showError('すべてのURLの読み込みに失敗しました。リストのURLが利用不可になっている可能性があります。');
      }
      return;
    }

    if (session !== this.sessionId) {
      result.frame.remove();
      return;
    }
    this.present(result);
  },

  /** 読み込めたフレームを表示し、右下に表示中のURLを知らせる */
  present({ frame, url, index }) {
    this.elements.area.querySelectorAll('iframe').forEach((other) => { if (other !== frame) other.remove(); });
    this.frame = frame;
    this.tried.add(url);
    frame.classList.add('active');
    this.elements.status.hidden = true;
    this.busy = false;
    this.switching = false;
    this.elements.sub.textContent = (index + 1) + ' / ' + this.urls.length;
    this.updateNext();
    UrlAlert.show(url, index + 1, this.urls.length);
  },

  /** 今のURLが真っ白・ブロック画面などで使えない時に、まだ試していない別のURLへ切り替える */
  async next() {
    if (this.busy || this.switching || !this.frame) return;
    const remaining = this.urls
      .map((url, index) => ({ url, index }))
      .filter((candidate) => !this.tried.has(candidate.url));
    if (remaining.length === 0) {
      UI.toast('ほかに試せるURLがありません');
      return;
    }

    const session = this.sessionId;
    this.switching = true;
    this.updateNext();
    const idleSub = this.elements.sub.textContent;

    try {
      const result = await this.probeFirstAvailable(
        remaining,
        this.controller.signal,
        (position) => {
          if (session === this.sessionId) this.elements.sub.textContent = '接続中… ' + position + ' / ' + this.urls.length;
        },
        (url) => this.tried.add(url),
      );
      if (session !== this.sessionId) {
        result.frame.remove();
        return;
      }
      this.present(result);
    } catch {
      if (session === this.sessionId) {
        this.elements.sub.textContent = idleSub;
        UI.toast('ほかのURLは読み込めませんでした');
      }
    } finally {
      if (session === this.sessionId) {
        this.switching = false;
        this.updateNext();
      }
    }
  },

  /**
   * URLを最大 PROBE_CONCURRENCY 件まで同時に読み込み、最初に使えそうなフレームを返す。
   * 失敗した分は次のURLで補充する。
   */
  probeFirstAvailable(candidates, signal, onProgress, onDead) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) { reject(new Error('aborted')); return; }

      const local = new AbortController();
      let nextIndex = 0;
      let active = 0;
      let done = false;

      const finish = (result) => {
        if (done) return;
        done = true;
        signal.removeEventListener('abort', onParentAbort);
        local.abort();
        if (result) resolve(result);
        else reject(new Error('all probes failed'));
      };
      const onParentAbort = () => finish(null);
      signal.addEventListener('abort', onParentAbort, { once: true });

      const startNext = () => {
        if (done) return;
        if (nextIndex >= candidates.length) {
          if (active === 0) finish(null);
          return;
        }

        const candidate = candidates[nextIndex++];
        active++;
        if (onProgress) onProgress(candidate.index + 1);

        this.probeIframe(candidate.url, local.signal).then(
          (frame) => {
            active--;
            if (done) { frame.remove(); return; }
            finish({ frame, url: candidate.url, index: candidate.index });
          },
          () => {
            active--;
            if (done) return; // 他のURLが決まったことによる中断は「失敗」として記録しない
            if (onDead) onDead(candidate.url);
            startNext();
          },
        );
      };

      if (candidates.length === 0) { finish(null); return; }
      const initialCount = Math.min(PROBE_CONCURRENCY, candidates.length);
      for (let i = 0; i < initialCount; i++) startNext();

      // 最初の1件しか見つからないまま20秒経ったら、その1件を表示する(待ち続けを防ぐ)
      const revealTimer = setTimeout(() => {
        const frame = this.elements.area.querySelector('.probe-frame.active');
        if (done || !frame) return;
        const source = candidates.slice(0, nextIndex).find((c) => frame.src === c.url);
        if (!source) return;
        finish({ frame, url: source.url, index: source.index });
      }, PROBE_TIMEOUT_MS);
      const clearReveal = () => clearTimeout(revealTimer);
      local.signal.addEventListener('abort', clearReveal, { once: true });
    });
  },

  /**
   * iframe の load と、fetch(no-cors) による到達確認の「両方」が成功したURLだけを採用する。
   * 接続拒否・DNS失敗のURLは、ブラウザのエラーページで load が先に発火してしまうため、
   * load だけで成功扱いにすると、そのエラー画面を表示してしまう(= どのURLも表示されない)。
   * fetch 自体がこの環境で使えない場合は、従来どおり load だけで判定する。
   */
  probeIframe(url, signal) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) { reject(new Error('aborted')); return; }

      const frame = document.createElement('iframe');
      frame.className = 'probe-frame';
      frame.allow = 'fullscreen; clipboard-read; clipboard-write';

      const reach = new AbortController();
      let settled = false;
      let loaded = false;
      let reachable = !this.fetchHealthy;
      let loadTimer = 0;

      const settle = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(loadTimer);
        clearTimeout(timer);
        frame.removeEventListener('load', onLoad);
        signal.removeEventListener('abort', onAbort);
        if (ok) {
          resolve(frame);
        } else {
          reach.abort();
          frame.remove();
          reject(new Error('load failed: ' + url));
        }
      };
      const maybeDone = () => { if (loaded && reachable) settle(true); };
      const onLoad = () => {
        // リダイレクト等で load が複数回発火しても、最後の load から待ち直す
        clearTimeout(loadTimer);
        loadTimer = setTimeout(() => { loaded = true; maybeDone(); }, 350);
      };
      const onAbort = () => settle(false);
      const timer = setTimeout(() => settle(false), PROBE_TIMEOUT_MS);

      frame.addEventListener('load', onLoad);
      signal.addEventListener('abort', onAbort, { once: true });

      if (this.fetchHealthy) {
        fetch(url, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: reach.signal }).then(
          () => { reachable = true; maybeDone(); },
          () => settle(false),
        );
      }

      frame.src = url;
      this.elements.area.appendChild(frame);
    });
  },

  back() {
    this.sessionId++;
    this.busy = false;
    this.switching = false;
    if (this.controller) this.controller.abort();
    this.clearFrames();
    UrlAlert.hide();
    this.updateNext();
    UI.showView('menu');
  },
};

const Cloak = {
  open() {
    const win = window.open('about:blank', '_blank');
    if (!win) return false;
    try {
      win.document.open();
      win.document.write(buildAppHtml());
      win.document.close();
      win.name = '__unblock_proxy_cloaked__';
    } catch {
      return false;
    }
    return true;
  },
};

const cloakToggle = $('#toggle-cloak');
let cloakSwitch = null;
let cloakSilent = false;

function setCloakUI(isOn) {
  cloakSilent = true;
  cloakSwitch.setIsOn(isOn);
  cloakSilent = false;
  cloakToggle.setAttribute('aria-checked', String(isOn));
}

function onCloakChange(isOn) {
  cloakToggle.setAttribute('aria-checked', String(isOn));
  if (cloakSilent) return;

  if (!isOn) {
    Store.save({ cloaking: false });
    UI.toast('次の起動から通常のタブで開きます');
    return;
  }

  if (!Cloak.open()) {
    setCloakUI(false);
    Store.save({ cloaking: false });
    UI.toast('ポップアップがブロックされました。許可してから再度お試しください');
    return;
  }

  Store.save({ cloaking: true });
  UI.toast('about:blank で開きました。次回起動時も自動で切り替わります');
}

const Settings = {
  overlay: $('#settings'),
  open() {
    Appearance.apply();
    SourceList.sync();
    setCloakUI(settings.cloaking);
    this.overlay.classList.add('open');
  },
  close() {
    this.overlay.classList.remove('open');
  },
  init() {
    $('#btn-settings').addEventListener('click', () => this.open());
    $('#btn-close-settings').addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (event) => { if (event.target === this.overlay) this.close(); });
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') this.close(); });
  },
};

function init() {
  Appearance.init();
  buildMenu();
  SourceList.init();
  Settings.init();
  UrlAlert.init();

  $('#btn-back').addEventListener('click', () => Launcher.back());
  $('#btn-error-back').addEventListener('click', () => Launcher.back());
  $('#btn-next').addEventListener('click', () => Launcher.next());
  $('#btn-retry').addEventListener('click', () => { if (Launcher.current) Launcher.launch(Launcher.current); });

  document.querySelectorAll('.glass').forEach((element) => Glass.apply(element));
  document.querySelectorAll('.press').forEach((element) => Glass.press(element));

  // ライブラリのトグル(タップ/ドラッグ対応)。キーボード操作は自前で補う
  cloakSwitch = LiquidGlass.createToggleSwitch(cloakToggle, { isOn: settings.cloaking === true, onChange: onCloakChange });
  cloakToggle.setAttribute('aria-checked', String(settings.cloaking === true));
  cloakToggle.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    cloakSwitch.setIsOn(!cloakSwitch.isOn);
  });
}

init();
