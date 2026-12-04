"use client";

import { useState, type CSSProperties } from "react";
import { SITE_COPY, SPECIMEN_COPY } from "@/config/site-copy";
import {
  DangerConfirmAction,
  DelayedLoadingText,
  HairlineInput,
  HairlineSelect,
  HairlineTextarea,
  PaperButton,
  StatusNotice,
} from "@/components/primitives/forms";
import { GateFrameButton } from "@/components/primitives/GateFrameButton";
import { IndexTab } from "@/components/primitives/IndexTab";
import { Stamp } from "@/components/primitives/Stamp";

/**
 * Interactive sections for D29 Specimen (`02 §R3.3, §R6, §R8`):
 * 1. Three-tier Washi Paper Grain live opacity comparison (`0.04 / 0.06 / 0.08` Day, `0.03 / 0.04 / 0.05` Night)
 * 2. Complete Typographic Form Suite & Orthogonal Feedback (`[ ✕ ]` ink danger vs `！` vermilion error vs `✓` ink success)
 * 3. Four Ritual Moments lab (`320ms` stamp, `480ms` staggered `40ms` unmask, `240ms/digit` score flip, `archived` 100% silent mode)
 */
export function SpecimenGrainComparison() {
  const { sections } = SPECIMEN_COPY;
  const tiers = [
    { id: "low", label: sections.grainTierLow, dayOp: 0.04, nightOp: 0.03 },
    { id: "mid", label: sections.grainTierMid, dayOp: 0.06, nightOp: 0.04 },
    { id: "high", label: sections.grainTierHigh, dayOp: 0.08, nightOp: 0.05 },
  ] as const;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {tiers.map((tier) => (
        <div
          key={tier.id}
          style={
            {
              "--specimen-grain-op": String(tier.dayOp),
            } as CSSProperties
          }
          className="relative overflow-hidden border border-[var(--border-hair)] bg-[var(--bg-washi-frame)] p-5"
        >
          <div
            aria-hidden="true"
            style={{
              backgroundImage: "var(--washi-grain-image)",
              backgroundRepeat: "repeat",
              backgroundSize: "256px 256px",
              opacity: tier.dayOp,
            }}
            className="pointer-events-none absolute inset-0 mix-blend-multiply [[data-theme=dark]_&]:opacity-[0.04] [[data-theme=dark]_&]:mix-blend-screen"
          />
          <div className="relative z-10 flex flex-col gap-3">
            <p className="m-0 font-[family-name:var(--font-ui)] text-[0.78rem] font-medium text-[var(--ink-secondary)]">
              {tier.label}
            </p>
            <div className="border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-4 text-[0.88rem] text-[var(--ink-primary)]">
              {sections.floatingSheetSample}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function SpecimenInteractiveLab() {
  const [activeTab, setActiveTab] = useState<"controls" | "rituals">("controls");
  const [penName, setPenName] = useState("");
  const [submittedError, setSubmittedError] = useState<string | null>(
    SITE_COPY.errors.inviteCodeInvalid,
  );
  const [showSuccess, setShowSuccess] = useState(true);
  const [simulatingLoad, setSimulatingLoad] = useState(false);
  const [heimuRevealed, setHeimuRevealed] = useState(false);

  // Ritual Lab states
  const [archivedSilent, setArchivedSilent] = useState(false);
  const [ritualKey, setRitualKey] = useState(1);

  const { sections } = SPECIMEN_COPY;
  const unmaskAuthors = [
    { alias: "#W26-7K3M", realName: "林深" },
    { alias: "#W26-4P9Q", realName: "白鹭洲" },
    { alias: "#W26-2C8V", realName: "木墨" },
  ];
  const scoreDigits = ["1", "2", "8", "4"];

  return (
    <div className="flex flex-col gap-[var(--spacing-1)]">
      {/* Derived Interactive States Strip */}
      <div className="grid grid-cols-1 gap-4 border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-5 md:grid-cols-2">
        <div className="flex flex-col gap-2.5 text-[0.92rem]">
          <p className="m-0">
            <mark className="bg-[var(--hl-bg)] px-1 text-[var(--ink-primary)]">
              {sections.s8HighlightSample}
            </mark>
          </p>
          <p className="m-0">
            <span
              role="button"
              tabIndex={0}
              data-revealed={heimuRevealed ? "true" : "false"}
              onClick={() => setHeimuRevealed((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setHeimuRevealed((v) => !v);
                }
              }}
              className="ps-block-heimu"
            >
              {sections.s8HeimuSample}
            </span>
          </p>
          <p className="ps-prose m-0">
            <a href="#s8-controls">{sections.s8LinkSample}</a>
          </p>
        </div>

        <div className="flex flex-col justify-between gap-3">
          {showSuccess ? (
            <StatusNotice variant="success">{SITE_COPY.desk.editor.autosaveSavedHint}</StatusNotice>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <PaperButton variant="secondary" onClick={() => setSimulatingLoad((v) => !v)}>
              {SITE_COPY.chrome.status.loadingDelayed}
            </PaperButton>
            <DelayedLoadingText active={simulatingLoad} delayMs={400} />
          </div>
        </div>
      </div>

      {/* IndexTab Switcher */}
      <div
        id="s8-controls"
        role="tablist"
        aria-label={sections.s8Title}
        className="flex flex-wrap items-center gap-2 border-b border-[var(--border-hair)]"
      >
        <IndexTab
          active={activeTab === "controls"}
          onClick={() => setActiveTab("controls")}
          count={6}
        >
          {SITE_COPY.desk.title}
        </IndexTab>
        <IndexTab
          active={activeTab === "rituals"}
          onClick={() => setActiveTab("rituals")}
          count={4}
        >
          {SITE_COPY.pages.events.sandboxReplayReveal}
        </IndexTab>
        <IndexTab disabled>{SITE_COPY.pages.lore.archivedReadonlyBadge}</IndexTab>
      </div>

      {activeTab === "controls" ? (
        <div className="grid grid-cols-1 gap-6 border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-5 md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <HairlineInput
              label={SITE_COPY.pages.auth.initialPenNameLabel}
              hint={SITE_COPY.pages.auth.registerLead}
              placeholder={SITE_COPY.pages.auth.usernameLabel}
              value={penName}
              required
              minLength={2}
              onChange={(e) => {
                setPenName(e.target.value);
                if (e.target.value.length >= 2) setSubmittedError(null);
              }}
            />
            <HairlineInput
              label={SITE_COPY.pages.auth.inviteCodeLabel}
              defaultValue="PS-EXPIRED-2025"
              error={submittedError}
            />
            <HairlineInput
              label={SITE_COPY.pages.lore.archivedReadonlyBadge}
              defaultValue="READONLY-ARCHIVE"
              disabled
            />
          </div>

          <div className="flex flex-col justify-between gap-4">
            <HairlineSelect label={SITE_COPY.pages.archive.sortLabel} defaultValue="desc">
              <option value="desc">{SITE_COPY.pages.archive.sortPublishedDesc}</option>
              <option value="asc">{SITE_COPY.pages.archive.sortPublishedAsc}</option>
              <option value="words">{SITE_COPY.pages.archive.sortWordsDesc}</option>
            </HairlineSelect>

            <HairlineTextarea
              label={SITE_COPY.pages.work.commentsHeading}
              rows={2}
              placeholder={SITE_COPY.pages.work.commentPlaceholder}
            />

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <PaperButton variant="primary" onClick={() => setShowSuccess(true)}>
                {SITE_COPY.desk.editor.publishAction}
              </PaperButton>
              <PaperButton variant="secondary">{SITE_COPY.desk.editor.saveDraftAction}</PaperButton>
              <PaperButton variant="primary" disabled>
                {SITE_COPY.pages.events.statusArchived}
              </PaperButton>
              <DangerConfirmAction
                label={SITE_COPY.desk.editor.withdrawToDraftDanger}
                confirmTitle={SITE_COPY.desk.editor.withdrawToDraftDanger}
                confirmDescription={SITE_COPY.desk.admin.workTakedownConfirmNotice}
                onConfirm={() => {
                  setShowSuccess(false);
                }}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5 border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hair)] pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <PaperButton
                variant="primary"
                disabled={archivedSilent}
                onClick={() => setRitualKey((k) => k + 1)}
              >
                {sections.s8RitualTrigger}
              </PaperButton>
              <PaperButton variant="secondary" onClick={() => setArchivedSilent((v) => !v)}>
                {sections.s8ArchivedModeToggle}
              </PaperButton>
            </div>
            <span className="font-[family-name:var(--font-mono)] text-[0.76rem] text-[var(--ink-muted)]">
              {archivedSilent
                ? SITE_COPY.pages.events.statusArchived
                : SITE_COPY.pages.events.statusTalk}
            </span>
          </div>

          <div
            key={`${ritualKey}-${archivedSilent ? "archived" : "live"}`}
            className="grid grid-cols-1 gap-5 md:grid-cols-2"
          >
            {/* Ritual ① Stamp (320ms) */}
            <div className="border border-[var(--border-hair)] p-4">
              <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
                01 · 320ms
              </p>
              <div className="flex items-center gap-3">
                <Stamp variant="finalist" ritualAnimate={!archivedSilent} />
                <Stamp variant="canon" ritualAnimate={!archivedSilent} />
              </div>
            </div>

            {/* Ritual ② Blind-Review Unmask (480ms staggered 40ms) */}
            <div className="border border-[var(--border-hair)] p-4">
              <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
                02 · 480ms (+40ms)
              </p>
              <div className="flex flex-wrap items-center gap-4">
                {unmaskAuthors.map((item, idx) => (
                  <span key={item.alias} className="relative inline-flex items-center px-1">
                    <span className="font-[family-name:var(--font-display-serif)] text-[0.95rem] text-[var(--ink-primary)]">
                      {item.realName}
                    </span>
                    {!archivedSilent ? (
                      <span
                        aria-hidden="true"
                        style={{ animationDelay: `${idx * 40}ms` }}
                        className="ps-ritual-unmask-bar pointer-events-none absolute inset-0 bg-[var(--ink-primary)]"
                      />
                    ) : null}
                  </span>
                ))}
              </div>
            </div>

            {/* Ritual ③ Score Flip (240ms/digit from ones place to highest place) */}
            <div className="border border-[var(--border-hair)] p-4">
              <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
                03 · 240ms / digit
              </p>
              <div className="font-[family-name:var(--font-mono)] text-[1.56rem] font-medium text-[var(--ink-primary)] tabular-nums">
                {scoreDigits.map((digit, idx) => {
                  const reverseIdx = scoreDigits.length - 1 - idx;
                  return (
                    <span
                      key={`${idx}-${digit}`}
                      style={
                        archivedSilent ? undefined : { animationDelay: `${reverseIdx * 90}ms` }
                      }
                      className={archivedSilent ? "inline-block" : "ps-ritual-digit"}
                    >
                      {digit}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Ritual ④ Prologue GateFrameButton & Bird Return */}
            <div className="border border-[var(--border-hair)] p-4">
              <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
                04 · 370ms
              </p>
              <GateFrameButton href="/" variant="primary">
                {SITE_COPY.chrome.colophon.backToPrologue}
              </GateFrameButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
