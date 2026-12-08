"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  COPY_OVERRIDE_KEYS,
  MAX_COPY_OVERRIDE_LENGTH,
  PROLOGUE_EPIGRAPH_LEAD,
  SITE_COPY_NAMESPACES,
  type CopyOverrideKey,
  type CopyOverridesMap,
  type SiteCopyNamespace,
} from "@powlshaw/contracts";
import {
  ArictiaButton,
  EmptyState,
  HairlineInput,
  HairlineSelect,
  HairlineTextarea,
  Icon,
  IndexTab,
  PaperButton,
  SectionRule,
  StatusNotice,
} from "@/components/primitives";
import { RouteHeadingFocus } from "@/components/primitives/RouteHeadingFocus";
import {
  formatSiteCopy,
  getSiteCopyByKey,
  P2_UI_COPY,
  P3_UI_COPY,
  PROLOGUE_CURATED_EPIGRAPH_POOL,
  SITE_COPY,
} from "@/config/site-copy";
import {
  savePrologueSettingsAction,
  saveSiteCopyOverridesAction,
} from "@/server/actions/site-config";

type CopyAdminTabKey = "overrides" | "epigraphs" | "audio";

interface FeedbackState {
  readonly variant: "success" | "error" | "info";
  readonly message: string;
}

export interface AdminCopyClientProps {
  readonly actor: {
    readonly username: string;
    readonly role: "admin" | "curator";
  };
  readonly initialOverrides: CopyOverridesMap;
  readonly initialEpigraphs: readonly string[];
  readonly initialAudioAssetKey: string | null;
  readonly builtInAudioPath: string;
}

interface EpigraphRow {
  readonly id: string;
  readonly text: string;
}

function normalizeEpigraphLine(raw: string): string {
  const trimmed = raw.trim();
  const smartQuoted = `“${PROLOGUE_EPIGRAPH_LEAD}”`;
  const straightQuoted = `"${PROLOGUE_EPIGRAPH_LEAD}"`;
  if (trimmed.startsWith(smartQuoted)) {
    return `${PROLOGUE_EPIGRAPH_LEAD}${trimmed.slice(smartQuoted.length).trimStart()}`;
  }
  if (trimmed.startsWith(straightQuoted)) {
    return `${PROLOGUE_EPIGRAPH_LEAD}${trimmed.slice(straightQuoted.length).trimStart()}`;
  }
  return trimmed;
}

function buildInitialDraftOverrides(overrides: CopyOverridesMap): Record<CopyOverrideKey, string> {
  const out = {} as Record<CopyOverrideKey, string>;
  for (const key of COPY_OVERRIDE_KEYS) {
    out[key] = overrides[key] ?? "";
  }
  return out;
}

export function AdminCopyClient({
  actor,
  initialOverrides,
  initialEpigraphs,
  initialAudioAssetKey,
  builtInAudioPath,
}: Readonly<AdminCopyClientProps>) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<CopyAdminTabKey>("overrides");
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  // Tab 1: Site Copy Overrides
  const [draftOverrides, setDraftOverrides] = useState<Record<CopyOverrideKey, string>>(() =>
    buildInitialDraftOverrides(initialOverrides),
  );
  const [namespaceFilter, setNamespaceFilter] = useState<"all" | SiteCopyNamespace>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyModified, setOnlyModified] = useState(false);
  const [savingOverrides, setSavingOverrides] = useState(false);

  // Tab 2 & 3: Prologue Epigraph Pool & Hidden Audio Track
  const [epigraphRows, setEpigraphRows] = useState<EpigraphRow[]>(() =>
    (initialEpigraphs.length > 0 ? initialEpigraphs : PROLOGUE_CURATED_EPIGRAPH_POOL).map(
      (text, idx) => ({ id: `epi-init-${idx}`, text }),
    ),
  );
  const [nextRowSeq, setNextRowSeq] = useState(() => initialEpigraphs.length + 100);
  const [audioAssetInput, setAudioAssetInput] = useState(initialAudioAssetKey ?? "");
  const [savingPrologue, setSavingPrologue] = useState(false);

  const modifiedCount = useMemo(() => {
    let count = 0;
    for (const key of COPY_OVERRIDE_KEYS) {
      if ((draftOverrides[key] ?? "").trim().length > 0) {
        count += 1;
      }
    }
    return count;
  }, [draftOverrides]);

  const filteredKeys = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return COPY_OVERRIDE_KEYS.filter((key) => {
      if (namespaceFilter !== "all" && !key.startsWith(`${namespaceFilter}.`)) {
        return false;
      }
      const overrideText = draftOverrides[key] ?? "";
      if (onlyModified && overrideText.trim().length === 0) {
        return false;
      }
      if (!q) return true;
      const defaultText = getSiteCopyByKey(SITE_COPY, key);
      return (
        key.toLowerCase().includes(q) ||
        defaultText.toLowerCase().includes(q) ||
        overrideText.toLowerCase().includes(q)
      );
    });
  }, [draftOverrides, namespaceFilter, onlyModified, searchQuery]);

  const handleSwitchTab = (tab: CopyAdminTabKey) => {
    setActiveTab(tab);
    setFeedback(null);
  };

  const handleResetFilters = () => {
    setNamespaceFilter("all");
    setSearchQuery("");
    setOnlyModified(false);
  };

  const handleSaveOverrides = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingOverrides) return;

    const payload: Partial<Record<CopyOverrideKey, string>> = {};
    for (const key of COPY_OVERRIDE_KEYS) {
      const trimmed = (draftOverrides[key] ?? "").trim();
      if (trimmed.length === 0) continue;
      if (trimmed.length > MAX_COPY_OVERRIDE_LENGTH) {
        setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorInvalidInput });
        return;
      }
      payload[key] = trimmed;
    }

    setFeedback(null);
    setSavingOverrides(true);
    try {
      const result = await saveSiteCopyOverridesAction(payload);
      if (!result.ok) {
        setFeedback({ variant: "error", message: result.error.message });
        return;
      }
      setDraftOverrides(buildInitialDraftOverrides(result.data.overrides));
      setFeedback({ variant: "success", message: P3_UI_COPY.adminP3.copySavedNotice });
      router.refresh();
    } catch {
      setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorNetwork });
    } finally {
      setSavingOverrides(false);
    }
  };

  const handleAddEpigraph = () => {
    if (epigraphRows.length >= 200) return;
    const seq = nextRowSeq + 1;
    setNextRowSeq(seq);
    setEpigraphRows((prev) => [...prev, { id: `epi-${seq}`, text: PROLOGUE_EPIGRAPH_LEAD }]);
  };

  const handleLoadCuratedEpigraphs = () => {
    const base = nextRowSeq + 1;
    setNextRowSeq(base + PROLOGUE_CURATED_EPIGRAPH_POOL.length);
    setEpigraphRows(
      PROLOGUE_CURATED_EPIGRAPH_POOL.map((line, idx) => ({
        id: `epi-curated-${base + idx}`,
        text: line,
      })),
    );
    setFeedback(null);
  };

  const handleMoveEpigraph = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= epigraphRows.length) return;
    setEpigraphRows((prev) => {
      const copy = [...prev];
      const currentItem = copy[index];
      const targetItem = copy[target];
      if (!currentItem || !targetItem) return prev;
      copy[index] = targetItem;
      copy[target] = currentItem;
      return copy;
    });
  };

  const handleRemoveEpigraph = (index: number) => {
    if (epigraphRows.length <= 1) return;
    setEpigraphRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSavePrologueSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingPrologue) return;

    const normalizedPool = epigraphRows.map((row) => normalizeEpigraphLine(row.text));
    if (normalizedPool.length < 1 || normalizedPool.length > 200) {
      setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorInvalidInput });
      return;
    }
    const seen = new Set<string>();
    for (const line of normalizedPool) {
      if (line.length === 0 || Array.from(line).length > 120 || seen.has(line)) {
        setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorInvalidInput });
        return;
      }
      seen.add(line);
    }

    const trimmedAudio = audioAssetInput.trim();
    const audioAssetKey = trimmedAudio.length > 0 ? trimmedAudio : null;

    setFeedback(null);
    setSavingPrologue(true);
    try {
      const result = await savePrologueSettingsAction({
        epigraphs: normalizedPool,
        audioAssetKey,
      });
      if (!result.ok) {
        const detail =
          result.error.fieldErrors?.["epigraphs"]?.[0] ??
          result.error.fieldErrors?.["audioAssetKey"]?.[0] ??
          result.error.message;
        setFeedback({ variant: "error", message: detail });
        return;
      }
      setEpigraphRows((prev) =>
        result.data.epigraphs.map((line, idx) => ({
          id: prev[idx]?.id ?? `epi-saved-${idx}`,
          text: line,
        })),
      );
      setAudioAssetInput(result.data.audioAssetKey ?? "");
      setFeedback({ variant: "success", message: P3_UI_COPY.adminP3.epigraphSavedNotice });
      router.refresh();
    } catch {
      setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorNetwork });
    } finally {
      setSavingPrologue(false);
    }
  };

  const roleLabel =
    actor.role === "admin" ? P2_UI_COPY.desk.roleAdmin : P2_UI_COPY.desk.roleCurator;

  return (
    <div className="mx-auto max-w-[1040px] py-[var(--spacing-1)]">
      <RouteHeadingFocus targetId="desk-admin-copy-heading" />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/desk/admin"
            className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-ui)] text-[0.82rem] font-medium text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
          >
            {P3_UI_COPY.adminP3.backToAdmin}
          </Link>
          <p className="m-0 mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--ink-muted)]">
            {P2_UI_COPY.admin.eyebrow}
          </p>
          <h1
            id="desk-admin-copy-heading"
            tabIndex={-1}
            className="m-0 mt-1.5 font-[family-name:var(--font-display-serif)] text-[1.75rem] font-normal tracking-[0.03em] text-[var(--ink-primary)] focus:outline-none"
          >
            {P3_UI_COPY.adminP3.copyPageTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
          <Link
            href="/desk/admin/bulletins"
            className="inline-flex min-h-[44px] items-center border border-[var(--border-control)] bg-[var(--bg-sheet)] px-3 py-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-whisper)]"
          >
            {P3_UI_COPY.adminP3.navBulletinsConsole}
          </Link>
          <span>
            {formatSiteCopy(P2_UI_COPY.desk.welcomeTemplate, {
              username: actor.username,
            })}
          </span>
          <span className="border border-[var(--border-hair)] bg-[var(--bg-whisper)] px-2 py-0.5 text-[12px] font-medium text-[var(--ink-primary)]">
            {roleLabel}
          </span>
        </div>
      </div>

      <section className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-6 sm:p-8">
        <div
          role="tablist"
          aria-label={P3_UI_COPY.adminP3.copyPageTitle}
          className="mb-6 flex flex-wrap gap-1 border-b border-[var(--border-hair)]"
        >
          <IndexTab
            active={activeTab === "overrides"}
            count={modifiedCount}
            onClick={() => handleSwitchTab("overrides")}
          >
            {P3_UI_COPY.adminP3.copyTabOverrides}
          </IndexTab>
          <IndexTab
            active={activeTab === "epigraphs"}
            count={epigraphRows.length}
            onClick={() => handleSwitchTab("epigraphs")}
          >
            {P3_UI_COPY.adminP3.copyTabEpigraphs}
          </IndexTab>
          <IndexTab active={activeTab === "audio"} onClick={() => handleSwitchTab("audio")}>
            {P3_UI_COPY.adminP3.copyTabAudio}
          </IndexTab>
        </div>

        {feedback ? (
          <StatusNotice variant={feedback.variant} className="mb-6">
            {feedback.message}
          </StatusNotice>
        ) : null}

        {activeTab === "overrides" ? (
          <div role="tabpanel" aria-label={P3_UI_COPY.adminP3.copyTabOverrides}>
            <SectionRule
              eyebrow={SITE_COPY.desk.admin.copyOverridesHeading}
              spacingTop="none"
              trailing={
                <span className="font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--ink-muted)]">
                  {filteredKeys.length} / {COPY_OVERRIDE_KEYS.length}
                </span>
              }
            />

            <form onSubmit={(e) => void handleSaveOverrides(e)} noValidate className="mt-5">
              <div className="grid grid-cols-1 gap-4 border border-[var(--border-hair)] bg-[var(--bg-whisper)] p-4 sm:grid-cols-[minmax(10rem,13rem)_1fr_auto] sm:items-end">
                <HairlineSelect
                  label={P3_UI_COPY.adminP3.copyNamespaceAll}
                  value={namespaceFilter}
                  onChange={(e) => setNamespaceFilter(e.target.value as "all" | SiteCopyNamespace)}
                >
                  <option value="all">{P3_UI_COPY.adminP3.copyNamespaceAll}</option>
                  {SITE_COPY_NAMESPACES.map((ns) => (
                    <option key={ns} value={ns}>
                      {ns}
                    </option>
                  ))}
                </HairlineSelect>

                <HairlineInput
                  label={SITE_COPY.chrome.nav.search}
                  placeholder={P3_UI_COPY.adminP3.copySearchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />

                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                  <input
                    type="checkbox"
                    checked={onlyModified}
                    onChange={(e) => setOnlyModified(e.target.checked)}
                    className="h-4 w-4 accent-[var(--ink-primary)]"
                  />
                  <span>{P3_UI_COPY.adminP3.copyOnlyModified}</span>
                </label>
              </div>

              <div className="mt-5">
                {filteredKeys.length === 0 ? (
                  <EmptyState
                    message={SITE_COPY.empty.searchFiltered}
                    action={
                      <PaperButton variant="secondary" onClick={handleResetFilters}>
                        {SITE_COPY.empty.searchClearAction}
                      </PaperButton>
                    }
                  />
                ) : (
                  <ul className="m-0 divide-y divide-[var(--border-hair)] p-0 list-none">
                    {filteredKeys.map((key) => {
                      const defaultCopy = getSiteCopyByKey(SITE_COPY, key);
                      const currentDraft = draftOverrides[key] ?? "";
                      const trimmedLen = currentDraft.trim().length;
                      const isModified = trimmedLen > 0;
                      const isTooLong = trimmedLen > MAX_COPY_OVERRIDE_LENGTH;

                      return (
                        <li key={key} className="py-5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <code className="font-[family-name:var(--font-mono)] text-[12px] font-medium text-[var(--ink-primary)]">
                              {key}
                            </code>
                            <div className="flex items-center gap-3">
                              <span className="font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--ink-muted)]">
                                {trimmedLen} / {MAX_COPY_OVERRIDE_LENGTH}
                              </span>
                              <PaperButton
                                variant="secondary"
                                disabled={!isModified}
                                onClick={() =>
                                  setDraftOverrides((prev) => ({
                                    ...prev,
                                    [key]: "",
                                  }))
                                }
                              >
                                <Icon name="rotate-ccw" size={13} className="mr-1" />
                                {P3_UI_COPY.adminP3.copyResetSingle}
                              </PaperButton>
                            </div>
                          </div>

                          <div className="mt-2 border-l-2 border-[var(--border-hair)] bg-[var(--bg-whisper)] px-3 py-2">
                            <span className="mr-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                              {P3_UI_COPY.adminP3.copyDefaultLabel}
                            </span>
                            <span className="font-[family-name:var(--font-body-serif)] text-[0.9rem] text-[var(--ink-secondary)]">
                              {defaultCopy}
                            </span>
                          </div>

                          <div className="mt-3">
                            <HairlineTextarea
                              label={P3_UI_COPY.adminP3.copyTabOverrides}
                              rows={2}
                              maxLength={MAX_COPY_OVERRIDE_LENGTH}
                              placeholder={P3_UI_COPY.adminP3.copyOverridePlaceholder}
                              value={currentDraft}
                              error={isTooLong ? P2_UI_COPY.auth.errorInvalidInput : null}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftOverrides((prev) => ({
                                  ...prev,
                                  [key]: val,
                                }));
                              }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-hair)] pt-5">
                <ArictiaButton type="submit" tone="zone" disabled={savingOverrides}>
                  {savingOverrides
                    ? SITE_COPY.chrome.status.loadingDelayed
                    : P3_UI_COPY.adminP3.copySaveAction}
                </ArictiaButton>
              </div>
            </form>
          </div>
        ) : null}

        {activeTab === "epigraphs" ? (
          <div role="tabpanel" aria-label={P3_UI_COPY.adminP3.copyTabEpigraphs}>
            <SectionRule
              eyebrow={SITE_COPY.desk.admin.epigraphPoolHeading}
              spacingTop="none"
              trailing={
                <span className="font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--ink-muted)]">
                  {epigraphRows.length} / 200
                </span>
              }
            />

            <StatusNotice variant="info" className="mt-5">
              {P3_UI_COPY.adminP3.epigraphLeadHint}
            </StatusNotice>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <PaperButton
                variant="primary"
                disabled={epigraphRows.length >= 200}
                onClick={handleAddEpigraph}
              >
                {P3_UI_COPY.adminP3.epigraphAddAction}
              </PaperButton>
              <PaperButton variant="secondary" onClick={handleLoadCuratedEpigraphs}>
                {P3_UI_COPY.adminP3.epigraphLoadCuratedAction}
              </PaperButton>
            </div>

            <form onSubmit={(e) => void handleSavePrologueSettings(e)} noValidate className="mt-5">
              <ul className="m-0 divide-y divide-[var(--border-hair)] p-0 list-none">
                {epigraphRows.map((row, idx) => {
                  const normalizedPreview = normalizeEpigraphLine(row.text);
                  const hasLead = normalizedPreview.startsWith(PROLOGUE_EPIGRAPH_LEAD);
                  const charCount = Array.from(normalizedPreview).length;
                  const rowError =
                    charCount === 0 || charCount > 120 ? P2_UI_COPY.auth.errorInvalidInput : null;

                  return (
                    <li key={row.id} className="py-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <HairlineInput
                          label={`#${idx + 1}`}
                          value={row.text}
                          maxLength={120}
                          error={rowError}
                          containerClassName="flex-1"
                          onChange={(e) => {
                            const val = e.target.value;
                            setEpigraphRows((prev) =>
                              prev.map((item) =>
                                item.id === row.id ? { ...item, text: val } : item,
                              ),
                            );
                          }}
                        />

                        <div className="flex items-center gap-1">
                          <span className="mr-2 font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--ink-muted)]">
                            {charCount} / 120
                          </span>
                          <button
                            type="button"
                            aria-label={`#${idx + 1} ↑`}
                            disabled={idx === 0}
                            onClick={() => handleMoveEpigraph(idx, -1)}
                            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border border-[var(--border-control)] bg-transparent text-[var(--ink-primary)] transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:bg-[var(--bg-whisper)] disabled:cursor-not-allowed disabled:border-dashed disabled:text-[var(--ink-muted)]"
                          >
                            <Icon name="arrow-up" size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label={`#${idx + 1} ↓`}
                            disabled={idx === epigraphRows.length - 1}
                            onClick={() => handleMoveEpigraph(idx, 1)}
                            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border border-[var(--border-control)] bg-transparent text-[var(--ink-primary)] transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:bg-[var(--bg-whisper)] disabled:cursor-not-allowed disabled:border-dashed disabled:text-[var(--ink-muted)]"
                          >
                            <Icon name="arrow-down" size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label={`#${idx + 1} ✕`}
                            disabled={epigraphRows.length <= 1}
                            onClick={() => handleRemoveEpigraph(idx)}
                            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border border-[var(--border-control)] bg-transparent text-[var(--ink-primary)] transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:bg-[var(--bg-whisper)] disabled:cursor-not-allowed disabled:border-dashed disabled:text-[var(--ink-muted)]"
                          >
                            <Icon name="x" size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2 bg-[var(--bg-whisper)] px-3 py-2 font-[family-name:var(--font-marginalia)] text-[0.95rem] leading-[1.7]">
                        {hasLead ? (
                          <>
                            <span className="text-[var(--ink-muted)]">
                              “{PROLOGUE_EPIGRAPH_LEAD}”
                            </span>
                            <span className="text-[var(--ink-primary)]">
                              {normalizedPreview.slice(PROLOGUE_EPIGRAPH_LEAD.length)}
                            </span>
                          </>
                        ) : (
                          <span className="text-[var(--ink-primary)]">
                            {normalizedPreview || "—"}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-hair)] pt-5">
                <ArictiaButton type="submit" tone="zone" disabled={savingPrologue}>
                  {savingPrologue
                    ? SITE_COPY.chrome.status.loadingDelayed
                    : P3_UI_COPY.adminP3.epigraphSaveAction}
                </ArictiaButton>
              </div>
            </form>
          </div>
        ) : null}

        {activeTab === "audio" ? (
          <div role="tabpanel" aria-label={P3_UI_COPY.adminP3.copyTabAudio}>
            <SectionRule eyebrow={SITE_COPY.desk.admin.prologueAudioHeading} spacingTop="none" />

            <form onSubmit={(e) => void handleSavePrologueSettings(e)} noValidate className="mt-5">
              <HairlineInput
                label={P3_UI_COPY.adminP3.audioKeyLabel}
                placeholder={P3_UI_COPY.adminP3.audioKeyPlaceholder}
                maxLength={256}
                value={audioAssetInput}
                onChange={(e) => setAudioAssetInput(e.target.value)}
                className="font-[family-name:var(--font-mono)]"
              />

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <PaperButton
                  variant="secondary"
                  onClick={() => setAudioAssetInput(builtInAudioPath)}
                >
                  <Icon name="music" size={14} className="mr-1.5" />
                  {P3_UI_COPY.adminP3.audioUseBuiltInAction}
                </PaperButton>
                <PaperButton variant="secondary" onClick={() => setAudioAssetInput("")}>
                  {P3_UI_COPY.adminP3.audioClearAction}
                </PaperButton>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-hair)] pt-5">
                <ArictiaButton type="submit" tone="zone" disabled={savingPrologue}>
                  {savingPrologue
                    ? SITE_COPY.chrome.status.loadingDelayed
                    : P3_UI_COPY.adminP3.epigraphSaveAction}
                </ArictiaButton>
              </div>
            </form>
          </div>
        ) : null}
      </section>
    </div>
  );
}
