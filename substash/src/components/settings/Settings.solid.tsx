import {
  createSignal,
  createMemo,
  createEffect,
  onCleanup,
  Show,
  For,
} from "solid-js";
import { resetShareCache } from "@/lib/utils/share";
import { showToast } from "@/lib/utils/toast";
import {
  validateTitleExpr,
  evalTitleExpr,
  parseRichTitle,
  DEFAULT_TITLE_EXPR,
  type MetadataExprResult,
} from "@/lib/utils/media-title";

const ACCENT_THEMES = [
  { key: "reddit", label: "Reddit", sw: "oklch(57% 0.22 35)" },
  { key: "amber", label: "Amber", sw: "oklch(63% 0.14 58)" },
  { key: "lavender", label: "Lavender", sw: "oklch(60% 0.11 275)" },
  { key: "sage", label: "Sage", sw: "oklch(59% 0.12 145)" },
  { key: "terracotta", label: "Terracotta", sw: "oklch(62% 0.13 34)" },
  { key: "slate", label: "Slate", sw: "oklch(60% 0.09 228)" },
] as const;

interface Props {
  pinEnabled: boolean;
  sessionHours: number;
  shareEnabled: boolean;
  mediaTitleExpr: string;
  feedFallbackName: string;
  feedShowPrefix: boolean;
  pageNameTags: string;
  pageNamePerformers: string;
  pageNameStudios: string;
  appName: string;
}

export default function Settings(props: Props) {
  const [pinEnabled, setPinEnabled] = createSignal(props.pinEnabled);
  const [sessionHours, setSessionHours] = createSignal(props.sessionHours);
  const [shareEnabled, setShareEnabled] = createSignal(props.shareEnabled);
  const [showPinForm, setShowPinForm] = createSignal(false);
  const [pinFormMode, setPinFormMode] = createSignal<"set" | "change">("set");
  const [pinBoxes, setPinBoxes] = createSignal(["", "", "", "", "", ""]);
  const [pinError, setPinError] = createSignal("");
  const [pinLoading, setPinLoading] = createSignal(false);
  const [pageNamesOpen, setPageNamesOpen] = createSignal(false);

  const initialTab = location.hash.slice(1);
  const [tab, setTab] = createSignal<Tab>(
    TABS.some(([k]) => k === initialTab) ? (initialTab as Tab) : "general",
  );
  function selectTab(key: Tab) {
    setTab(key);
    history.replaceState(history.state, "", `#${key}`);
  }

  const [accentTheme, setAccentThemeSignal] = createSignal(
    localStorage.getItem("substash:accent") ?? "reddit",
  );
  function setAccentTheme(key: string) {
    setAccentThemeSignal(key);
    if (key === "reddit") {
      localStorage.removeItem("substash:accent");
      document.documentElement.removeAttribute("data-accent");
    } else {
      localStorage.setItem("substash:accent", key);
      document.documentElement.setAttribute("data-accent", key);
    }
  }

  const [themeMode, setThemeModeSignal] = createSignal(
    localStorage.getItem("substash:theme") ?? "dark",
  );
  function setThemeMode(key: "dark" | "oled") {
    setThemeModeSignal(key);
    if (key === "oled") {
      localStorage.setItem("substash:theme", "oled");
      document.documentElement.setAttribute("data-theme", "oled");
    } else {
      localStorage.removeItem("substash:theme");
      document.documentElement.removeAttribute("data-theme");
    }
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", key === "oled" ? "#000000" : "#0d0d0d");
  }

  const [feedFallbackName, setFeedFallbackName] = createSignal(
    props.feedFallbackName,
  );
  const [feedShowPrefix, setFeedShowPrefix] = createSignal(
    props.feedShowPrefix,
  );
  const [savedFeed, setSavedFeed] = createSignal({
    fallbackName: props.feedFallbackName,
    showPrefix: props.feedShowPrefix,
  });
  const feedDirty = createMemo(
    () =>
      feedFallbackName() !== savedFeed().fallbackName ||
      feedShowPrefix() !== savedFeed().showPrefix,
  );
  const [feedSaving, setFeedSaving] = createSignal(false);

  async function saveFeed() {
    if (!feedDirty()) return;
    setFeedSaving(true);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feedFallbackName: feedFallbackName(),
          feedShowPrefix: feedShowPrefix(),
        }),
      });
      setSavedFeed({
        fallbackName: feedFallbackName(),
        showPrefix: feedShowPrefix(),
      });
      showToast("Feed settings saved.");
    } catch {
      showToast("Failed to save.");
    } finally {
      setFeedSaving(false);
    }
  }

  const [pageNameTags, setPageNameTags] = createSignal(props.pageNameTags);
  const [pageNamePerformers, setPageNamePerformers] = createSignal(
    props.pageNamePerformers,
  );
  const [pageNameStudios, setPageNameStudios] = createSignal(
    props.pageNameStudios,
  );
  const [appName, setAppName] = createSignal(props.appName);
  const [savedPageNames, setSavedPageNames] = createSignal({
    app: props.appName,
    tags: props.pageNameTags,
    performers: props.pageNamePerformers,
    studios: props.pageNameStudios,
  });
  const pageNamesDirty = createMemo(
    () =>
      appName() !== savedPageNames().app ||
      pageNameTags() !== savedPageNames().tags ||
      pageNamePerformers() !== savedPageNames().performers ||
      pageNameStudios() !== savedPageNames().studios,
  );
  const [pageNamesSaving, setPageNamesSaving] = createSignal(false);

  async function savePageNames() {
    if (!pageNamesDirty()) return;
    setPageNamesSaving(true);
    try {
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appName: appName(),
          pageNameTags: pageNameTags(),
          pageNamePerformers: pageNamePerformers(),
          pageNameStudios: pageNameStudios(),
        }),
      });
      setSavedPageNames({
        app: appName(),
        tags: pageNameTags(),
        performers: pageNamePerformers(),
        studios: pageNameStudios(),
      });
      showToast("Names saved.");
      setTimeout(() => window.location.reload(), 800);
    } catch {
      showToast("Failed to save.");
    } finally {
      setPageNamesSaving(false);
    }
  }

  const [scriptOpen, setScriptOpen] = createSignal(false);
  const [titleExpr, setTitleExpr] = createSignal(props.mediaTitleExpr);
  const [titleExprSaving, setTitleExprSaving] = createSignal(false);
  const [sampleTitle, setSampleTitle] = createSignal(
    "dankmemes - This is fine?! 2026-04-24T17:49:48 (by DarkWizard) #1sujk9t",
  );
  const [sampleBasename, setSampleBasename] = createSignal(
    "dankmemes - This is fine?! 2026-04-24T17:49:48 (by DarkWizard) #1sujk9t.jpg",
  );

  // Sample Stash API fields (editable in preview)
  const [sampleStudio, setSampleStudio] = createSignal("Example Studio");
  const [samplePerformers, setSamplePerformers] = createSignal(
    "Jane Doe, John Smith",
  );
  const [sampleTags, setSampleTags] = createSignal("example, sample");
  const [sampleDate, setSampleDate] = createSignal("2026-04-24");
  const [sampleRating, setSampleRating] = createSignal("85");

  // Derive all context variables from the sample inputs
  const sampleCtx = createMemo(() => {
    const b = sampleBasename() || null;
    const ext = b ? (b.match(/\.([^.]+)$/)?.[1] ?? null) : null;
    const filename = b ? b.replace(/\.[^/.]+$/, "") : null;
    const rawBase = sampleTitle() || filename || null;
    const parsed = rawBase ? parseRichTitle(rawBase) : null;
    return {
      title: sampleTitle() || null,
      date: sampleDate() || null,
      rating: sampleRating() ? Number(sampleRating()) : null,
      studio: sampleStudio() || null,
      performers: samplePerformers()
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      tags: sampleTags()
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      filename,
      basename: b,
      ext,
      subreddit: parsed?.subreddit ?? null,
      postTitle: parsed?.postTitle ?? null,
      author: parsed?.author ?? null,
      dateStr: parsed?.dateStr ?? null,
      hash: parsed?.hash ?? null,
      clean: parsed?.clean ?? null,
    };
  });

  const titleExprValidation = createMemo(() => validateTitleExpr(titleExpr()));

  const exprResult = createMemo<MetadataExprResult | null>(() => {
    if (!titleExprValidation().ok) return null;
    return evalTitleExpr(sampleCtx(), titleExpr());
  });

  const [savedTitleExpr, setSavedTitleExpr] = createSignal(
    props.mediaTitleExpr,
  );
  const titleExprDirty = createMemo(() => titleExpr() !== savedTitleExpr());

  async function saveTitleExpr() {
    if (!titleExprValidation().ok || !titleExprDirty()) return;
    setTitleExprSaving(true);
    try {
      const expr = titleExpr();
      await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mediaTitleExpr: expr }),
      });
      setSavedTitleExpr(expr);
      showToast("Metadata expression saved.");
    } catch {
      showToast("Failed to save.");
    } finally {
      setTitleExprSaving(false);
    }
  }

  function resetTitleExpr() {
    setTitleExpr(DEFAULT_TITLE_EXPR);
  }

  const [runningTask, setRunningTask] = createSignal<string | null>(null);

  async function runTask(task: "scan" | "autotag" | "generate", label: string) {
    setRunningTask(task);
    try {
      const res = await fetch("/api/stash/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task }),
      });
      if (!res.ok) throw new Error(await res.text());
      showToast(`${label} started in Stash.`);
      return true;
    } catch {
      showToast(`Failed to start ${label.toLowerCase()}.`, undefined, "error");
      return false;
    } finally {
      setRunningTask(null);
    }
  }

  function openPinForm(mode: "set" | "change") {
    setPinFormMode(mode);
    setShowPinForm(true);
    setPinBoxes(["", "", "", "", "", ""]);
    setPinError("");
    setTimeout(() => document.getElementById("pin-box-0")?.focus(), 50);
  }

  function updateBox(index: number, value: string) {
    const clean = value.replace(/[^0-9]/g, "").slice(-1);
    const next = [...pinBoxes()];
    next[index] = clean;
    setPinBoxes(next);
    if (clean && index < 5)
      document.getElementById(`pin-box-${index + 1}`)?.focus();
  }

  function handleBoxKeyDown(e: KeyboardEvent, index: number) {
    if (e.key === "Backspace" && !pinBoxes()[index] && index > 0) {
      const next = [...pinBoxes()];
      next[index - 1] = "";
      setPinBoxes(next);
      document.getElementById(`pin-box-${index - 1}`)?.focus();
    }
  }

  async function submitPin() {
    const pin = pinBoxes().join("");
    if (pin.length < 6) {
      setPinError("Enter all 6 characters.");
      return;
    }
    setPinLoading(true);
    setPinError("");
    try {
      const res = await fetch("/api/settings/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPinError(data.error ?? "Failed.");
        return;
      }
      const authRes = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (authRes.ok) {
        const authData = await authRes.json();
        if (authData.token)
          localStorage.setItem("substash:session", authData.token);
      }
      setPinEnabled(true);
      setShowPinForm(false);
      setPinBoxes(["", "", "", "", "", ""]);
      showToast("PIN saved.");
    } catch {
      setPinError("Network error.");
    } finally {
      setPinLoading(false);
    }
  }

  async function removePin() {
    // Content-Type required, see performLogout in BottomNav.astro.
    await fetch("/api/settings/pin", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
    });
    setPinEnabled(false);
    setShowPinForm(false);
    showToast("PIN removed.");
  }

  // Stored as 0 for "never expires"
  const SESSION_STEPS = [1, 8, 24, 72, 168, 720, Infinity];

  function adjustHours(direction: 1 | -1) {
    const current = sessionHours() || Infinity;
    const next =
      direction > 0
        ? SESSION_STEPS.find((h) => h > current)
        : SESSION_STEPS.findLast((h) => h < current);
    if (next) saveSessionHours(next === Infinity ? 0 : next);
  }

  async function saveSessionHours(h: number) {
    setSessionHours(h);
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionHours: h }),
    });
  }

  async function toggleShare(enabled: boolean) {
    setShareEnabled(enabled);
    resetShareCache();
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shareEnabled: enabled }),
    });
  }

  return (
    <div class="pb-16">
      <nav
        aria-label="Settings sections"
        class="flex items-center gap-6 px-4 border-b border-[var(--color-border)] overflow-x-auto [scrollbar-width:none]"
      >
        <For each={TABS}>
          {([key, label]) => (
            <button
              type="button"
              onClick={() => selectTab(key)}
              aria-current={tab() === key ? "page" : undefined}
              class={`relative h-12 shrink-0 text-sm font-semibold whitespace-nowrap transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full ${
                tab() === key
                  ? "text-[var(--color-text)] after:bg-[var(--color-accent)]"
                  : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              }`}
            >
              {label}
            </button>
          )}
        </For>
      </nav>

      <Show when={tab() === "general"}>
        <Section title="Appearance">
          <div class="px-4 py-3">
            <p class="text-sm font-medium text-[var(--color-text)] mb-3">
              Theme
            </p>
            <div class="flex gap-3">
              <For
                each={
                  [
                    {
                      key: "dark",
                      label: "Warm dark",
                      bg: "#0d0d0d",
                      card: "#1e1e1e",
                    },
                    {
                      key: "oled",
                      label: "OLED black",
                      bg: "#000000",
                      card: "#141414",
                    },
                  ] as const
                }
              >
                {(mode) => (
                  <button
                    onClick={() => setThemeMode(mode.key)}
                    aria-pressed={themeMode() === mode.key}
                    class={`flex flex-col items-start gap-2 p-3 rounded-control border transition-colors ${
                      themeMode() === mode.key
                        ? "border-[var(--color-accent)]"
                        : "border-[var(--color-border)] hover:border-[var(--color-text-muted)]/40"
                    }`}
                    style={{ background: mode.bg }}
                  >
                    <span
                      class="block w-16 h-8 rounded-inner border border-[var(--color-border)]"
                      style={{ background: mode.card }}
                      aria-hidden="true"
                    />
                    <span
                      class={`text-xs font-medium ${
                        themeMode() === mode.key
                          ? "text-[var(--color-text)]"
                          : "text-[var(--color-text-muted)]"
                      }`}
                    >
                      {mode.label}
                    </span>
                  </button>
                )}
              </For>
            </div>
          </div>
          <div class="px-4 py-3">
            <p class="text-sm font-medium text-[var(--color-text)] mb-3">
              Accent color
            </p>
            <div class="accent-swatches">
              <For each={ACCENT_THEMES}>
                {(theme) => (
                  <button
                    class={`accent-swatch ${accentTheme() === theme.key ? "accent-swatch--on" : ""}`}
                    style={{ "--sw": theme.sw }}
                    onClick={() => setAccentTheme(theme.key)}
                    title={theme.label}
                    aria-label={theme.label}
                  >
                    <Show when={accentTheme() === theme.key}>
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="3.5"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                    </Show>
                  </button>
                )}
              </For>
            </div>
          </div>
        </Section>
      </Show>

      <Show when={tab() === "feed"}>
        <Section title="Cards">
          <Row>
            <RowLabel
              title="Show r/ prefix"
              sub="Display r/ or u/ before community names in cards"
            />
            <Toggle
              checked={feedShowPrefix()}
              onChange={setFeedShowPrefix}
              label="Show r/ prefix"
            />
          </Row>

          {/* Fallback community name */}
          <Row>
            <RowLabel
              title="Fallback community"
              sub="Shown when no community is found in the title"
            />
            <div class="flex items-center shrink-0 gap-0 rounded-control overflow-hidden border border-[var(--color-border)] bg-[var(--color-surface-3)]">
              <Show when={feedShowPrefix()}>
                <span class="pl-3 pr-1 text-sm text-[var(--color-text-muted)] select-none">
                  r/
                </span>
              </Show>
              <input
                type="text"
                value={feedFallbackName()}
                onInput={(e) => setFeedFallbackName(e.currentTarget.value)}
                placeholder="discover"
                class={`w-28 text-sm bg-transparent py-2 text-[var(--color-text)] focus:outline-none transition-colors ${feedShowPrefix() ? "pr-3" : "px-3"}`}
              />
            </div>
          </Row>

          {/* Save row */}
          <Show when={feedDirty()}>
            <div class="flex items-center gap-4 px-4 py-3">
              <button
                onClick={saveFeed}
                disabled={feedSaving()}
                class="h-9 px-5 rounded-control bg-[var(--color-accent)] text-white text-sm font-semibold hover:bg-[var(--color-accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {feedSaving() ? "Saving…" : "Save"}
              </button>
              <p class="text-xs text-[var(--color-text-muted)]">
                Unsaved changes
              </p>
            </div>
          </Show>
        </Section>
        <Section title="Titles">
          <button
            onClick={() => setScriptOpen((v) => !v)}
            class="w-full flex items-center justify-between px-4 min-h-[56px] gap-4 hover:bg-[var(--color-surface-2)] transition-colors active:scale-[0.99]"
          >
            <div class="min-w-0 text-left">
              <p class="text-sm text-[var(--color-text)]">
                Metadata expression
              </p>
              <p class="text-xs text-[var(--color-text-muted)] mt-0.5">
                Control title, performer, origin, credit, and day
              </p>
            </div>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              class={`shrink-0 text-[var(--color-text-muted)] transition-transform duration-200 ${scriptOpen() ? "rotate-180" : ""}`}
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="m6 9 6 6 6-6"
              />
            </svg>
          </button>

          <Show when={scriptOpen()}>
            <div class="px-4 pb-5 space-y-5 border-t border-[var(--color-border)]">
              {/* Script editor */}
              <div class="pt-4">
                <div class="flex items-center justify-end mb-3">
                  <button
                    onClick={resetTitleExpr}
                    disabled={titleExpr() === DEFAULT_TITLE_EXPR}
                    class="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)] disabled:opacity-30 disabled:cursor-default transition-colors"
                  >
                    Reset to default
                  </button>
                </div>
                <textarea
                  value={titleExpr()}
                  onInput={(e) => setTitleExpr(e.currentTarget.value)}
                  rows={6}
                  spellcheck={false}
                  autocomplete="off"
                  class={`w-full text-sm bg-[var(--color-surface-3)] border rounded-control px-3 py-2.5 text-[var(--color-text)] focus:outline-none transition-colors resize-y leading-relaxed ${
                    titleExprValidation().ok
                      ? "border-[var(--color-border)] focus:border-[var(--color-accent)]"
                      : "border-red-500/60 focus:border-red-500"
                  }`}
                />
                <Show when={!titleExprValidation().ok}>
                  <p class="mt-1.5 text-xs text-red-400 leading-snug">
                    {!titleExprValidation().ok &&
                      (titleExprValidation() as { ok: false; error: string })
                        .error}
                  </p>
                </Show>
              </div>

              {/* Sample data + live variable inspector */}
              <div class="space-y-3">
                <p class="text-xs font-semibold text-[var(--color-text-muted)]">
                  Preview
                </p>

                {/* Editable inputs for Stash API fields */}
                <p class="text-xs font-semibold text-[var(--color-text-muted)]">
                  Stash fields
                </p>
                <div class="grid grid-cols-2 gap-2">
                  {(
                    [
                      [
                        "title",
                        sampleTitle,
                        setSampleTitle,
                        "dankmemes - This is fine?! …",
                      ],
                      [
                        "basename",
                        sampleBasename,
                        setSampleBasename,
                        "dankmemes - … #hash.jpg",
                      ],
                      [
                        "studio",
                        sampleStudio,
                        setSampleStudio,
                        "Example Studio",
                      ],
                      [
                        "performers",
                        samplePerformers,
                        setSamplePerformers,
                        "Jane Doe, John Smith",
                      ],
                      ["tags", sampleTags, setSampleTags, "example, sample"],
                      ["date", sampleDate, setSampleDate, "2026-04-24"],
                    ] as [string, () => string, (v: string) => void, string][]
                  ).map(([name, get, set, ph]) => (
                    <div>
                      <label class="text-[11px] text-[var(--color-text-muted)] mb-1 block">
                        {name}
                      </label>
                      <input
                        type="text"
                        value={get()}
                        onInput={(e) => set(e.currentTarget.value)}
                        placeholder={ph}
                        class="w-full text-xs bg-[var(--color-surface-3)] border border-[var(--color-border)] rounded-inner px-2.5 py-1.5 text-[var(--color-text)] focus:outline-none focus:border-[var(--color-accent)] transition-colors"
                      />
                    </div>
                  ))}
                </div>

                {/* Parsed fields (R/O)*/}
                <p class="text-xs font-semibold text-[var(--color-text-muted)] pt-1">
                  Parsed from title
                </p>
                <div class="grid grid-cols-2 gap-1.5">
                  <For
                    each={
                      [
                        ["subreddit", sampleCtx().subreddit],
                        ["postTitle", sampleCtx().postTitle],
                        ["author", sampleCtx().author],
                        ["dateStr", sampleCtx().dateStr],
                        ["hash", sampleCtx().hash],
                        ["clean", sampleCtx().clean],
                      ] as [string, string | null][]
                    }
                  >
                    {([name, val]) => (
                      <div class="px-2.5 py-1.5 bg-[var(--color-surface-3)] border border-[var(--color-border)] rounded-inner min-w-0">
                        <p class="text-[10px] text-[var(--color-text-muted)] mb-0.5">
                          {name}
                        </p>
                        <p class="text-[11px] text-[var(--color-text)] truncate">
                          {val ?? <span class="opacity-30 italic">null</span>}
                        </p>
                      </div>
                    )}
                  </For>
                </div>

                {/* Expression output */}
                <p class="text-xs font-semibold text-[var(--color-text-muted)] pt-1">
                  Expression output
                </p>
                <Show
                  when={titleExprValidation().ok}
                  fallback={
                    <p class="text-xs text-red-400 italic">
                      Fix the expression to see a preview
                    </p>
                  }
                >
                  <div class="grid grid-cols-2 gap-1.5">
                    <For
                      each={
                        [
                          ["title", exprResult()?.title ?? null],
                          ["performer", exprResult()?.performer ?? null],
                          ["origin", exprResult()?.origin ?? null],
                          ["credit", exprResult()?.credit ?? null],
                          ["day", exprResult()?.day ?? null],
                        ] as [string, string | null][]
                      }
                    >
                      {([name, val]) => (
                        <div class="px-2.5 py-1.5 bg-[var(--color-surface-3)] border border-[var(--color-accent)]/30 rounded-inner min-w-0">
                          <p class="text-[10px] text-[var(--color-text-muted)] mb-0.5">
                            {name}
                          </p>
                          <p class="text-[11px] text-[var(--color-text)] truncate">
                            {val ?? <span class="opacity-30 italic">null</span>}
                          </p>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </div>

              {/* Save */}
              <div class="flex items-center gap-4">
                <button
                  onClick={saveTitleExpr}
                  disabled={
                    !titleExprValidation().ok ||
                    !titleExprDirty() ||
                    titleExprSaving()
                  }
                  class="h-10 px-5 rounded-control bg-[var(--color-accent)] text-white text-sm font-semibold hover:bg-[var(--color-accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {titleExprSaving() ? "Saving…" : "Save"}
                </button>
                <Show
                  when={
                    titleExprDirty() &&
                    titleExprValidation().ok &&
                    !titleExprSaving()
                  }
                >
                  <p class="text-xs text-[var(--color-text-muted)]">
                    Unsaved changes
                  </p>
                </Show>
              </div>
            </div>
          </Show>
        </Section>
        <Section title="Names">
          <button
            type="button"
            onClick={() => setPageNamesOpen((v) => !v)}
            aria-expanded={pageNamesOpen()}
            class="w-full flex items-center justify-between px-4 min-h-[64px] gap-4 hover:bg-[var(--color-surface-2)] transition-colors"
          >
            <div class="min-w-0 text-left">
              <p class="text-sm font-medium text-[var(--color-text)]">
                Page names
              </p>
              <p class="text-xs text-[var(--color-text-muted)] mt-0.5">
                Rename the app and the {savedPageNames().tags},{" "}
                {savedPageNames().performers}, and {savedPageNames().studios}{" "}
                pages
              </p>
            </div>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
              class={`shrink-0 text-[var(--color-text-muted)] transition-transform duration-200 ${pageNamesOpen() ? "rotate-180" : ""}`}
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="m6 9 6 6 6-6"
              />
            </svg>
          </button>
          <Show when={pageNamesOpen()}>
            <div class="px-4 pt-3 pb-2 space-y-4">
              {(
                [
                  ["App name", appName, setAppName, "Substash"],
                  ["Tags page", pageNameTags, setPageNameTags, "Tags"],
                  [
                    "Performers page",
                    pageNamePerformers,
                    setPageNamePerformers,
                    "Creators",
                  ],
                  [
                    "Studios page",
                    pageNameStudios,
                    setPageNameStudios,
                    "Studios",
                  ],
                ] as [string, () => string, (v: string) => void, string][]
              ).map(([label, get, set, placeholder]) => (
                <div>
                  <label class="text-xs text-[var(--color-text-muted)] mb-1.5 block">
                    {label}
                  </label>
                  <input
                    type="text"
                    value={get()}
                    onInput={(e) => set(e.currentTarget.value)}
                    placeholder={placeholder}
                    class="w-full text-sm bg-[var(--color-surface-3)] border border-[var(--color-border)] rounded-control px-3 py-2.5 text-[var(--color-text)] focus:outline-none focus:border-[var(--color-accent)] transition-colors"
                  />
                </div>
              ))}
              <div class="flex items-center gap-4 pt-1">
                <button
                  onClick={savePageNames}
                  disabled={!pageNamesDirty() || pageNamesSaving()}
                  class="h-10 px-5 rounded-control bg-[var(--color-accent)] text-white text-sm font-semibold hover:bg-[var(--color-accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {pageNamesSaving() ? "Saving…" : "Save"}
                </button>
                <Show when={pageNamesDirty() && !pageNamesSaving()}>
                  <p class="text-xs text-[var(--color-text-muted)]">
                    Unsaved changes
                  </p>
                </Show>
              </div>
            </div>
          </Show>
        </Section>
      </Show>

      <Show when={tab() === "privacy"}>
        <Section title="PIN lock">
          <Row>
            <RowLabel title="PIN Protection" sub="6-character lock screen" />
            <Show
              when={pinEnabled()}
              fallback={
                <button
                  onClick={() => openPinForm("set")}
                  class="shrink-0 text-sm font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)] transition-colors"
                >
                  Set PIN
                </button>
              }
            >
              <div class="flex items-center gap-1 shrink-0">
                <span class="text-xs text-emerald-400 font-medium mr-1">
                  On
                </span>
                <PillButton onClick={() => openPinForm("change")}>
                  Change
                </PillButton>
                <PillButton onClick={removePin} danger>
                  Remove
                </PillButton>
              </div>
            </Show>
          </Row>
          <Show when={pinEnabled() && !showPinForm()}>
            <Row>
              <div class="min-w-0">
                <p class="text-sm text-[var(--color-text)]">Session length</p>
                <p class="text-xs text-[var(--color-text-muted)] mt-0.5">
                  Time until automatic logout.
                </p>
              </div>
              {/* Custom +/- stepper */}
              <div class="flex items-center shrink-0 rounded-control overflow-hidden border border-[var(--color-border)] bg-[var(--color-surface-3)]">
                <button
                  onClick={() => adjustHours(-1)}
                  aria-label="Decrease"
                  class="w-11 flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-border)] transition-colors"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.5"
                  >
                    <path stroke-linecap="round" d="M5 12h14" />
                  </svg>
                </button>
                <span class="w-14 text-center text-sm font-semibold text-[var(--color-text)] border-x border-[var(--color-border)] self-stretch flex items-center justify-center">
                  {sessionHours() === 0 ? "∞" : `${sessionHours()}h`}
                </span>
                <button
                  onClick={() => adjustHours(1)}
                  aria-label="Increase"
                  class="w-11 flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-border)] transition-colors"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.5"
                  >
                    <path stroke-linecap="round" d="M12 5v14M5 12h14" />
                  </svg>
                </button>
              </div>
            </Row>
          </Show>
          <Show when={showPinForm()}>
            <div class="border-b border-[var(--color-border)] bg-[var(--color-surface-2)] px-4 pt-5 pb-6 space-y-5">
              <p class="text-xs font-medium text-[var(--color-text-muted)]">
                {pinFormMode() === "set"
                  ? "Choose a 6-character PIN"
                  : "Enter a new PIN"}
              </p>
              <div class="flex gap-3">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <input
                    id={`pin-box-${i}`}
                    type="text"
                    maxlength="1"
                    inputmode="numeric"
                    pattern="[0-9]*"
                    autocomplete="off"
                    value={pinBoxes()[i]}
                    onInput={(e) => updateBox(i, e.currentTarget.value)}
                    onKeyDown={(e) => handleBoxKeyDown(e, i)}
                    class="w-11 h-13 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-control text-center text-lg font-semibold text-[var(--color-text)] focus:outline-none focus:border-[var(--color-accent)] caret-[var(--color-accent)] transition-colors"
                  />
                ))}
              </div>
              <Show when={pinError()}>
                <p class="text-xs text-red-400">{pinError()}</p>
              </Show>
              <div class="flex items-center gap-5 pt-1">
                <button
                  onClick={submitPin}
                  disabled={pinLoading()}
                  class="h-11 px-6 rounded-control bg-[var(--color-accent)] text-white text-sm font-semibold hover:bg-[var(--color-accent-hover)] disabled:opacity-50 transition-colors"
                >
                  {pinLoading() ? "Saving…" : "Save PIN"}
                </button>
                <button
                  onClick={() => setShowPinForm(false)}
                  class="text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </Show>
        </Section>
        <Section title="Sharing">
          <Row>
            <div class="min-w-0">
              <p class="text-sm text-[var(--color-text)]">
                Shorten share links
              </p>
              {/* Share when disabled */}
              <Show when={!shareEnabled()}>
                <p class="text-xs text-[var(--color-text-muted)] mt-0.5">
                  Sharing requires user login if a PIN is enabled.
                </p>
              </Show>
              <Show when={shareEnabled()}>
                <p class="text-xs text-[var(--color-text-muted)] mt-0.5">
                  Anyone with the link can access this item without a PIN for 30
                  days. Turning this off deletes all existing links.
                </p>
              </Show>
            </div>
            {/* Toggle */}
            <Toggle
              checked={shareEnabled()}
              onChange={(v) => toggleShare(v)}
              label="Shorten share links"
            />
          </Row>
        </Section>
      </Show>

      <Show when={tab() === "library"}>
        <Section
          title="Stash tasks"
          sub="Tasks run in Stash with the options from Stash's own Settings → Tasks tab."
        >
          <Row>
            <RowLabel
              title="Scan library"
              sub="Find new files and metadata changes"
            />
            <ConfirmRunButton
              onConfirm={() => runTask("scan", "Library scan")}
              disabled={runningTask() !== null}
            />
          </Row>
          <Row>
            <RowLabel
              title="Auto-tag"
              sub={`Match ${savedPageNames().performers.toLowerCase()}, ${savedPageNames().studios.toLowerCase()}, and ${savedPageNames().tags.toLowerCase()} from filenames`}
            />
            <ConfirmRunButton
              onConfirm={() => runTask("autotag", "Auto-tag")}
              disabled={runningTask() !== null}
            />
          </Row>
          <Row>
            <RowLabel
              title="Generate sprites & previews"
              sub="Thumbnails, previews, sprites, phashes"
            />
            <ConfirmRunButton
              onConfirm={() => runTask("generate", "Generate")}
              disabled={runningTask() !== null}
            />
          </Row>
        </Section>
      </Show>

      <footer class="flex items-center justify-center gap-2 px-4 pt-12 pb-6 text-xs text-[var(--color-text-muted)]">
        <a
          href="https://github.com/hawkinslabdev/substash"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1.5 min-h-[44px] hover:text-[var(--color-text)] transition-colors"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
          </svg>
          Source code
        </a>
      </footer>
    </div>
  );
}

const TABS = [
  ["general", "General"],
  ["feed", "Feed"],
  ["privacy", "Privacy"],
  ["library", "Library"],
] as const;
type Tab = (typeof TABS)[number][0];

function Section(props: { title: string; sub?: string; children: any }) {
  return (
    <section class="pt-8">
      <div class="px-4 pb-2">
        <h2 class="text-base font-semibold text-[var(--color-text)]">
          {props.title}
        </h2>
        {props.sub && (
          <p class="text-xs text-[var(--color-text-muted)] mt-1 max-w-[60ch]">
            {props.sub}
          </p>
        )}
      </div>
      {props.children}
    </section>
  );
}

function Row(props: { children: any }) {
  return (
    <div class="flex items-center justify-between px-4 min-h-[64px] gap-4">
      {props.children}
    </div>
  );
}

function RowLabel(props: { title: string; sub?: string }) {
  return (
    <div class="min-w-0">
      <p class="text-sm font-medium text-[var(--color-text)]">{props.title}</p>
      {props.sub && (
        <p class="text-xs text-[var(--color-text-muted)] mt-0.5">{props.sub}</p>
      )}
    </div>
  );
}

function Toggle(props: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      onClick={() => props.onChange(!props.checked)}
      class="shrink-0 flex items-center justify-center focus:outline-none"
    >
      {/* Track lives inside: the button keeps the global 44px touch target */}
      <span
        class={`inline-flex h-6 w-11 items-center rounded-full border-2 border-transparent transition-colors duration-200 ${props.checked ? "bg-[var(--color-accent)]" : "bg-[#404040]"}`}
      >
        <span
          aria-hidden="true"
          class={`inline-block h-5 w-5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.4)] transition-transform duration-200 ${props.checked ? "translate-x-5" : "translate-x-0"}`}
        />
      </span>
    </button>
  );
}

// Stash tasks load the remote server hard, so Run asks once before firing.
// The armed tint drains over ARM_MS; when it empties the button disarms.
const ARM_MS = 4000;
const DONE_MS = 1400;

function ConfirmRunButton(props: {
  onConfirm: () => Promise<boolean>;
  disabled?: boolean;
}) {
  const [state, setState] = createSignal<"idle" | "armed" | "busy" | "done">(
    "idle",
  );
  // No roll-in animation on first paint, only after the user has touched it
  const [touched, setTouched] = createSignal(false);
  let btn!: HTMLButtonElement;
  const labels: Record<string, HTMLSpanElement> = {};
  let timer: number | undefined;
  const idleAfter = (ms: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => setState("idle"), ms);
  };
  onCleanup(() => clearTimeout(timer));

  // Size the pill to the visible label so the width can glide between states
  createEffect(() => {
    const el = labels[state()];
    if (el) btn.style.width = `${el.offsetWidth + 32}px`;
  });

  async function click() {
    setTouched(true);
    if (state() === "idle") {
      setState("armed");
      idleAfter(ARM_MS);
    } else if (state() === "armed") {
      clearTimeout(timer);
      setState("busy");
      const ok = await props.onConfirm();
      setState(ok ? "done" : "idle");
      if (ok) idleAfter(DONE_MS);
    }
  }

  const label = (key: string, text: string) => (
    <span
      ref={(el) => (labels[key] = el)}
      class="confirm-label"
      data-on={state() === key ? "" : undefined}
      aria-hidden={state() !== key}
    >
      {text}
    </span>
  );

  return (
    <button
      ref={btn}
      type="button"
      onClick={click}
      onKeyDown={(e) =>
        e.key === "Escape" && state() === "armed" && setState("idle")
      }
      onBlur={() => state() === "armed" && setState("idle")}
      disabled={props.disabled && state() === "idle"}
      aria-live="polite"
      data-state={state()}
      data-touched={touched() ? "" : undefined}
      style={{ "--arm-ms": `${ARM_MS}ms` }}
      class="confirm-btn shrink-0 h-9 rounded-full text-sm font-semibold bg-[var(--color-surface-3)] text-[var(--color-text)] hover:bg-[var(--color-border)] disabled:opacity-40 disabled:cursor-not-allowed"
    >
      {label("idle", "Run")}
      {label("armed", "Are you sure?")}
      {label("busy", "Starting…")}
      <span
        ref={(el) => (labels.done = el)}
        class="confirm-label"
        data-on={state() === "done" ? "" : undefined}
        aria-hidden={state() !== "done"}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          role="img"
          aria-label="Started"
        >
          <path
            class="confirm-check"
            pathLength="1"
            d="M5 12.5l4.5 4.5L19 7.5"
          />
        </svg>
      </span>
    </button>
  );
}

function PillButton(props: {
  children: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      class={`shrink-0 h-9 px-4 rounded-full text-sm font-semibold bg-[var(--color-surface-3)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${props.danger ? "text-red-400 hover:bg-red-500/15" : "text-[var(--color-text)] hover:bg-[var(--color-border)]"}`}
    >
      {props.children}
    </button>
  );
}
