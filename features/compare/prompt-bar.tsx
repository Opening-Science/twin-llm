"use client";

import { SignInButton } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import {
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { AppAuth } from "@/features/auth/app-auth";
import {
  CommandPalette,
  commandOptionId,
  paletteKey,
  unknownCommandHint,
} from "@/features/commands/command-palette";
import {
  builtInDraft,
  COMPACT_COMMAND,
  type Command,
  matchCommands,
  paletteCommands,
  skillDraft,
  TWIN_COMMAND,
} from "@/features/commands/registry";
import { useWearableStatus } from "@/features/wearables/use-wearable-status";
import { WearableChips, WearableSlashMenu } from "@/features/wearables/wearable-slash";
import { focusIfFree } from "@/infrastructure/ui-kit/focus-free";
import type { EffortLevel } from "@/infrastructure/chat-effort";
import { CHAT_IMAGE_TYPES, MAX_CHAT_IMAGES } from "@/infrastructure/chat-images";
import type { CatalogModel } from "@/infrastructure/model-catalog";
import { cn } from "@/infrastructure/ui";
import { BottomSheet } from "@/infrastructure/ui-kit/bottom-sheet";
import { useBelowLg } from "@/infrastructure/ui-kit/use-below-lg";

import {
  ASK_MORE_LABEL,
  ASK_ROW_LABELS,
  ASK_SHEET_TITLE,
  askChips,
  ASK_SHEET_LINE,
  chipsLabel,
  commandsRow,
  linkedChip,
  phonePlaceholder,
} from "./ask-settings";
import {
  droppedModels,
  initialModeState,
  MODE_COPY,
  type ModeContext,
  modeProblem,
  type ModeState,
  modeSummary,
  pickedModels,
} from "./chat-modes";
import type { PromptSend, PromptSourceFacts } from "./conversation";
import { EffortPicker } from "./effort-picker";
import {
  type AttachedImage,
  imageSource,
  prepareImage,
  takeImageFiles,
} from "./image-attach";
import { ImageViewer } from "./image-viewer";
import { enlargeLabel, openViewer, type ViewerState } from "./image-viewer-model";
import { ModePicker } from "./mode-picker";
import { promptHint } from "./prompt-hint";
import { PushToTalk } from "./push-to-talk";
import { heardLine, transcribeRecording, type VoiceHeard } from "./push-to-talk-model";
import {
  IMPORT_FILE,
  matchSources,
  mentionQuery,
  slashQuery,
  type SourceOption,
  sourceKey,
  sourceOptionId,
  sourceOptions,
  withCommand,
  withMention,
} from "./prompt-menus";
import { SourcesMenu } from "./sources-menu";
import { SuggestionChips } from "./suggestion-chips";
import {
  bindToSubject,
  chipSend,
  leadSubject,
  type SuggestedQuestion,
} from "./suggestion-send";
import type { UncheckedAnswers } from "./unchecked-answers";
import { UncheckedAnswersPicker } from "./unchecked-answers-picker";
import { useVoice } from "./voice-context";

/**
 * The prompt bar (SPEC 3.3, 7): suggested questions on an empty thread, the
 * composer with its Sources, mode, effort and no-lookup controls and linked wearables,
 * Send (Stop while answers stream), and one hint line. The sticky frame
 * around it is the screen's.
 *
 * Images (`image-attach.ts`): up to four PNG, JPEG or WebP images, attached
 * with the button or pasted, are scaled down in the browser and shown as
 * small pictures with a remove button until the prompt is sent with them.
 *
 * Below lg (docs/phone-view.md) the composer is one row: +, the box and
 * Send. The controls move behind + into one sheet, each showing its current
 * value; a setting that differs from its default shows as a quiet chip above
 * the bar, and the hint line shows only when it says more than the mode.
 */

export const CATALOG_FAILED =
  "The model list did not load, so there is nowhere to send this yet.";
export const DATA_HREF = "/customize/data";

const ICON_BUTTON =
  "border-input hover:bg-muted text-muted-foreground hover:text-foreground inline-flex size-7 items-center justify-center rounded-full border text-sm transition-colors";

const ArrowUp = () => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    className="size-4"
  >
    <path d="M10 16V4M5 9l5-5 5 5" />
  </svg>
);

const StopSquare = () => (
  <svg
    viewBox="0 0 20 20"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
    className="size-3.5"
  >
    <rect x="5" y="5" width="10" height="10" rx="1.5" />
  </svg>
);

const PictureIcon = () => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    className="size-3.5"
  >
    <rect x="3" y="4" width="14" height="12" rx="2" />
    <circle cx="7.5" cy="8.5" r="1.25" />
    <path d="M3.5 14l4-4 3 3 2-2 4 4" />
  </svg>
);

const PlusIcon = () => (
  <svg
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    aria-hidden="true"
    focusable="false"
    className="size-5"
  >
    <path d="M10 4v12M4 10h12" />
  </svg>
);

const IMAGE_ACCEPT = CHAT_IMAGE_TYPES.join(",");

/** The tallest the phone's one-row box grows before it scrolls, in pixels. */
const PHONE_BOX_MAX = 160;

const SEND_BUTTON =
  "bg-primary text-primary-foreground hover:bg-primary/90 inline-flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-50";

/** Unlinks one wearable and answers whether the server did; a failure keeps its chip. */
const disconnect = async (path: "oura" | "whoop" | "google-health"): Promise<boolean> => {
  const response = await fetch(`/api/${path}/disconnect`, { method: "DELETE" }).catch(
    () => null,
  );
  return response?.ok === true;
};

export const PromptBar = ({
  catalog,
  incognito,
  localModelIds,
  skills,
  sourceFacts,
  initialDraft,
  subjectRef,
  threadSubjectRef,
  synthetic,
  lastTurnModelIds,
  initialEffort,
  showSuggestions,
  sending,
  streaming,
  uncheckedAnswers,
  onUncheckedAnswers,
  onSend,
  onStop,
  onTwin,
  onCompact,
}: Readonly<{
  catalog: readonly CatalogModel[] | null;
  incognito: boolean;
  localModelIds: readonly string[];
  skills: readonly Command[];
  sourceFacts: PromptSourceFacts;
  initialDraft?: string;
  subjectRef?: string;
  /**
   * Synthetic mode: the subject the thread's earlier prompts named, so a
   * typed follow-up stays about that person. Left out in personal mode.
   */
  threadSubjectRef?: string;
  /** A synthetic chat: only then is a typed question bound to a subject. */
  synthetic: boolean;
  lastTurnModelIds: readonly string[] | null;
  initialEffort: EffortLevel;
  showSuggestions: boolean;
  sending: boolean;
  streaming: boolean;
  uncheckedAnswers: UncheckedAnswers;
  onUncheckedAnswers: (choice: UncheckedAnswers) => void;
  onSend: (send: PromptSend) => void;
  onStop: () => void;
  onTwin: () => void;
  onCompact: () => void;
}>) => {
  const router = useRouter();
  const box = useRef<HTMLTextAreaElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const labelId = useId();
  const context: ModeContext = { catalog: catalog ?? [], incognito, localModelIds };
  const [draft, setDraft] = useState(initialDraft ?? "");
  const [modes, setModes] = useState<ModeState>(() =>
    initialModeState(context, lastTurnModelIds),
  );
  const [effort, setEffort] = useState<EffortLevel>(initialEffort);
  const [chip, setChip] = useState<SuggestedQuestion | null>(null);
  const [chipSubject, setChipSubject] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [connectOpen, setConnectOpen] = useState(false);
  const [heard, setHeard] = useState<string | null>(null);
  const [images, setImages] = useState<readonly AttachedImage[]>([]);
  const [readingImages, setReadingImages] = useState(false);
  const [imageNotice, setImageNotice] = useState<string | null>(null);
  const [viewer, setViewer] = useState<ViewerState>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const phone = useBelowLg();
  const wearables = useWearableStatus();
  const voice = useVoice();

  // The phone's box starts one row high and grows with what is typed.
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    if (!phone) {
      element.style.height = "";
      return;
    }
    element.style.height = "auto";
    element.style.height = `${String(Math.min(element.scrollHeight, PHONE_BOX_MAX))}px`;
  }, [draft, phone]);

  const commands = paletteCommands(skills);
  const slash = dismissed === draft ? null : slashQuery(draft);
  const mention = dismissed === draft || slash !== null ? null : mentionQuery(draft);
  const commandMatches = slash === null ? [] : matchCommands(slash, commands);
  const sourceMatches =
    mention === null
      ? []
      : matchSources(
          mention,
          sourceOptions(sourceFacts, {
            oura: wearables.oura?.connected === true,
            whoop: wearables.whoop?.connected === true,
            googleHealth: wearables.googleHealth?.connected === true,
          }),
        );
  const activeIndex = Math.min(
    active,
    Math.max(0, (slash === null ? sourceMatches : commandMatches).length - 1),
  );
  const activeDescendant =
    slash !== null
      ? commandMatches[activeIndex] === undefined
        ? undefined
        : commandOptionId(commandMatches[activeIndex].name)
      : mention !== null && sourceMatches[activeIndex] !== undefined
        ? sourceOptionId(sourceMatches[activeIndex].id)
        : undefined;

  const skill = skillDraft(draft, skills);
  const typedPrompt = skill?.prompt ?? draft.trim();
  const problem =
    catalog === null ? CATALOG_FAILED : modeProblem(modes, context, typedPrompt);
  const picked = pickedModels(modes, context, typedPrompt);
  const canSend =
    !sending &&
    !readingImages &&
    (draft.trim() !== "" || images.length > 0) &&
    picked.length > 0 &&
    problem === null;
  const hint = promptHint({
    skill: skill === null ? null : skill.skill,
    incognito,
    anyLocal: localModelIds.length > 0,
    dropped: modes.fromThread ? droppedModels(lastTurnModelIds, context) : null,
    problem: catalog === null ? null : problem,
    modeLine: MODE_COPY[modes.mode].line,
    modeLabel: MODE_COPY[modes.mode].label,
  });

  const chips = askChips({
    mode: modes.mode,
    modeSummary: modeSummary(modes, context, typedPrompt),
    effort,
    unchecked: uncheckedAnswers,
  });
  const linked = [
    wearables.oura?.connected === true ? "Oura" : null,
    wearables.whoop?.connected === true ? "WHOOP" : null,
    wearables.googleHealth?.connected === true ? "Google Health" : null,
  ].filter((name): name is string => name !== null);
  // On a phone the hint line shows only when it says more than the mode does;
  // the mode's own line is in the sheet. A screen reader still hears it.
  const plainHint =
    heard === null && imageNotice === null && hint === MODE_COPY[modes.mode].line;

  /** What a send carries of the attached images: their type and bytes only. */
  const sentImages = () =>
    images.length === 0
      ? {}
      : { images: images.map(({ mediaType, data }) => ({ mediaType, data })) };

  const attachFiles = async (files: readonly File[]) => {
    if (files.length === 0 || readingImages) return;
    const { take, notice } = takeImageFiles(files, images.length);
    setImageNotice(notice);
    if (take.length === 0) return;
    setReadingImages(true);
    const prepared = await Promise.all(take.map((file) => prepareImage(file)));
    setReadingImages(false);
    const failed = prepared.find((each) => !each.ok);
    if (failed !== undefined && !failed.ok) setImageNotice(failed.notice);
    const added = prepared.flatMap((each) =>
      each.ok ? [{ ...each.image, id: crypto.randomUUID() }] : [],
    );
    setImages((current) => [...current, ...added].slice(0, MAX_CHAT_IMAGES));
  };

  const removeImage = (id: string) => {
    setImages((current) => current.filter((image) => image.id !== id));
    setImageNotice(null);
    box.current?.focus();
  };

  const clearImages = () => {
    setImages([]);
    setImageNotice(null);
  };

  /** A pasted image is attached; a paste that also holds text pastes the text only. */
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = [...event.clipboardData.files].filter((file) =>
      file.type.startsWith("image/"),
    );
    if (files.length === 0 || event.clipboardData.types.includes("text/plain")) return;
    event.preventDefault();
    void attachFiles(files);
  };

  const changeDraft = (next: string) => {
    setDraft(next);
    setActive(0);
    setNotice(undefined);
    setHeard(null);
  };

  /**
   * A spoken question goes out at once, as typed text would on Enter. When
   * it cannot (no model picked, a mode problem), it waits in the box with the
   * reason in the hint line.
   */
  const sendSpoken = (spoken: VoiceHeard) => {
    const spokenSkill = skillDraft(spoken.text, skills);
    const prompt = spokenSkill?.prompt ?? spoken.text.trim();
    const models = pickedModels(modes, context, prompt);
    changeDraft(spoken.text);
    const blocked = sending || streaming || readingImages || models.length === 0;
    if (blocked || modeProblem(modes, context, prompt) !== null) {
      return;
    }
    onSend({
      prompt,
      label: null,
      skill: spokenSkill === null ? null : spokenSkill.skill.name,
      models,
      effort,
      spoken: spoken.language,
      ...sentImages(),
    });
    clearImages();
    setDraft("");
    setChip(null);
    setDismissed(null);
    setConnectOpen(false);
    setActive(0);
    setHeard(heardLine(spoken));
  };

  const closeMenus = () => {
    setDismissed(draft);
    setConnectOpen(false);
  };

  const pickCommand = (command: Command) => {
    if (command.name === TWIN_COMMAND) {
      changeDraft("");
      onTwin();
      return;
    }
    if (command.name === COMPACT_COMMAND) {
      changeDraft("");
      onCompact();
      return;
    }
    if (command.name === "connect") {
      changeDraft("");
      setConnectOpen(true);
      return;
    }
    changeDraft(withCommand(command.name));
    box.current?.focus();
  };

  const send = () => {
    // `/twin` alone runs the command from the button too, never as a prompt.
    const builtIn = builtInDraft(draft);
    if (builtIn !== null && !sending) {
      pickCommand(builtIn);
      return;
    }
    if (!canSend) return;
    const sent =
      skill === null
        ? {
            ...bindToSubject(
              chipSend(draft, chip),
              leadSubject(synthetic, threadSubjectRef, chipSubject, subjectRef),
            ),
            skill: null,
          }
        : { prompt: skill.prompt, label: null, skill: skill.skill.name };
    onSend({ ...sent, models: picked, effort, ...sentImages() });
    clearImages();
    setDraft("");
    setChip(null);
    setDismissed(null);
    setConnectOpen(false);
    setActive(0);
  };

  const pickSource = (option: SourceOption) => {
    if (option.kind === IMPORT_FILE.kind) {
      router.push(DATA_HREF);
      return;
    }
    changeDraft(withMention(draft, option));
    box.current?.focus();
  };

  const startMention = () => {
    const next = draft === "" || /\s$/.test(draft) ? `${draft}@` : `${draft} @`;
    setDismissed(null);
    changeDraft(next);
    box.current?.focus();
  };

  /** Types "/" in an empty box, which opens the commands list. */
  const startCommand = () => {
    setDismissed(null);
    changeDraft("/");
    box.current?.focus();
  };

  /** Leaves the sheet, then runs what its row asked for once focus is back. */
  const fromSheet = (then: () => void) => {
    setSheetOpen(false);
    requestAnimationFrame(then);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (slash !== null) {
      const action = paletteKey(event.key, activeIndex, commandMatches.length);
      if (action !== null) {
        event.preventDefault();
        if (action === "close") closeMenus();
        else if (action === "unknown") setNotice(unknownCommandHint(draft));
        else if (action === "pick") {
          const command = commandMatches[activeIndex];
          if (command !== undefined) pickCommand(command);
        } else setActive(action.index);
        return;
      }
    } else if (mention !== null) {
      const action = sourceKey(event.key, activeIndex, sourceMatches.length);
      if (action !== null) {
        event.preventDefault();
        if (action === "close") closeMenus();
        else if (action === "pick") {
          const option = sourceMatches[activeIndex];
          if (option !== undefined) pickSource(option);
        } else setActive(action.index);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (streaming) onStop();
      else send();
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (streaming) onStop();
    else send();
  };

  const sendButton = streaming ? (
    <button type="submit" aria-label="Stop the answers" className={SEND_BUTTON}>
      <StopSquare />
    </button>
  ) : (
    <button
      type="submit"
      aria-label="Send prompt"
      disabled={!canSend}
      className={SEND_BUTTON}
    >
      <ArrowUp />
    </button>
  );

  const sendArea = (
    <AppAuth>
      {(auth) =>
        auth.isLoaded && !auth.isSignedIn ? (
          <SignInButton mode="modal">
            <button
              type="button"
              className="border-input hover:bg-muted rounded-lg border px-3 py-1.5 text-xs font-medium"
            >
              Sign in to send
            </button>
          </SignInButton>
        ) : (
          sendButton
        )
      }
    </AppAuth>
  );

  // Mounted once, in the row the screen shows: it listens for its key.
  const pushToTalk = voice.on ? (
    <PushToTalk
      language={voice.language}
      disabled={sending || streaming}
      onLanguage={voice.setLanguage}
      transcribe={transcribeRecording}
      onHeard={sendSpoken}
      onListen={voice.player.stop}
    />
  ) : null;

  const unlinkChip = async (path: "oura" | "whoop" | "google-health") => {
    const ok = await disconnect(path);
    if (ok) wearables.refresh();
    return ok;
  };

  const wearableChips = (
    <WearableChips
      oura={wearables.oura}
      whoop={wearables.whoop}
      googleHealth={wearables.googleHealth}
      onDisconnectOura={() => unlinkChip("oura")}
      onDisconnectWhoop={() => unlinkChip("whoop")}
      onDisconnectGoogleHealth={() => unlinkChip("google-health")}
      afterUnlink={() => focusIfFree(box.current)}
    />
  );

  const catalogFailed = (
    <span className="text-muted-foreground flex items-center gap-2 text-xs">
      {CATALOG_FAILED}
      <button
        type="button"
        onClick={() => router.refresh()}
        className="border-input hover:bg-muted text-foreground rounded-full border px-2.5 py-1 text-xs font-medium"
      >
        Try again
      </button>
    </span>
  );

  const phoneChips = [...chips.map((chip) => chip.label), ...linked.map(linkedChip)];

  return (
    <div className="flex w-full flex-col">
      {showSuggestions ? (
        <SuggestionChips
          {...(subjectRef === undefined ? {} : { subjectRef })}
          onPick={(question) => {
            changeDraft(question.label);
            setChip(question);
            box.current?.focus();
          }}
          onSubject={setChipSubject}
        />
      ) : null}
      {catalog === null ? <p className="mb-2 px-1 lg:hidden">{catalogFailed}</p> : null}
      {phoneChips.length > 0 ? (
        <button
          type="button"
          className="ask-chips"
          aria-label={chipsLabel(phoneChips)}
          onClick={() => setSheetOpen(true)}
        >
          {phoneChips.map((label) => (
            <span key={label} className="ask-chip">
              {label}
            </span>
          ))}
        </button>
      ) : null}
      <form
        onSubmit={onSubmit}
        className="prompt-form surface relative flex flex-col gap-2 p-3"
        data-incognito={incognito ? "" : undefined}
        data-effort={effort === "ultra" ? "ultra" : undefined}
      >
        <div id={`${labelId}-menus`}>
          {slash !== null ? (
            <CommandPalette
              commands={commandMatches}
              activeIndex={activeIndex}
              onPick={pickCommand}
              onHover={setActive}
              {...(notice === undefined ? {} : { notice })}
            />
          ) : null}
          {mention !== null ? (
            <SourcesMenu
              options={sourceMatches}
              activeIndex={activeIndex}
              onPick={pickSource}
              onHover={setActive}
            />
          ) : null}
          <WearableSlashMenu
            open={connectOpen}
            oura={wearables.oura}
            whoop={wearables.whoop}
            googleHealth={wearables.googleHealth}
            returnFocus={box}
            onClose={() => setConnectOpen(false)}
          />
        </div>
        {images.length > 0 ? (
          <ul aria-label="Attached images" className="flex flex-wrap gap-2 px-1">
            {images.map((image, index) => (
              <li key={image.id} className="relative">
                <button
                  type="button"
                  aria-label={enlargeLabel(index)}
                  onClick={() => setViewer(openViewer(index, images.length))}
                  className="focus-visible:outline-ring block cursor-zoom-in rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {/* A data URL held in memory; next/image would add nothing here. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageSource(image)}
                    alt=""
                    className="border-border size-14 rounded-md border object-cover"
                  />
                </button>
                <button
                  type="button"
                  aria-label={`Remove image ${String(index + 1)}`}
                  disabled={sending}
                  onClick={() => removeImage(image.id)}
                  className="bg-background border-input hover:bg-muted text-muted-foreground hover:text-foreground absolute -top-1.5 -right-1.5 inline-flex size-5 items-center justify-center rounded-full border text-xs leading-none transition-colors"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <ImageViewer
          sources={images.map(imageSource)}
          state={viewer}
          onChange={setViewer}
        />
        <label id={labelId} htmlFor={`${labelId}-box`} className="sr-only">
          Your prompt
        </label>
        <div className="flex items-end gap-2">
          <button
            type="button"
            aria-label={ASK_MORE_LABEL}
            aria-haspopup="dialog"
            aria-expanded={sheetOpen}
            onClick={() => setSheetOpen(true)}
            className="ask-plus"
          >
            <PlusIcon />
          </button>
          <textarea
            ref={box}
            id={`${labelId}-box`}
            rows={phone ? 1 : 2}
            value={draft}
            disabled={sending}
            onChange={(event) => {
              changeDraft(event.target.value);
              if (chip !== null && !event.target.value.startsWith(chip.label))
                setChip(null);
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            placeholder={
              phone
                ? phonePlaceholder(incognito)
                : `${incognito ? "Ask in incognito…" : "Ask TwinLLM…"}  @ for sources, / for commands`
            }
            role="combobox"
            aria-controls={`${labelId}-menus`}
            aria-expanded={slash !== null || mention !== null}
            aria-autocomplete="list"
            aria-activedescendant={activeDescendant}
            aria-describedby={hintId}
            className="placeholder:text-muted-foreground max-h-60 w-full flex-1 resize-none bg-transparent px-1 text-[15px] leading-relaxed outline-none disabled:opacity-60 max-lg:self-center max-lg:py-2 max-lg:text-base lg:min-h-[3rem]"
          />
          <span className="flex shrink-0 items-center gap-1.5 lg:hidden">
            {phone ? pushToTalk : null}
            {sendArea}
          </span>
        </div>
        <div className="hidden flex-wrap items-center gap-1.5 lg:flex pointer-coarse:gap-y-3">
          <button
            type="button"
            aria-label="Sources"
            aria-expanded={mention !== null}
            onClick={startMention}
            className={ICON_BUTTON}
          >
            <span aria-hidden="true">@</span>
          </button>
          <button
            type="button"
            aria-label={
              readingImages
                ? "Attaching images…"
                : images.length >= MAX_CHAT_IMAGES
                  ? `Attach images (up to ${String(MAX_CHAT_IMAGES)} reached)`
                  : "Attach images"
            }
            title="Attach images (PNG, JPEG or WebP)"
            disabled={sending || readingImages || images.length >= MAX_CHAT_IMAGES}
            onClick={() => filePicker.current?.click()}
            className={`${ICON_BUTTON} disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <PictureIcon />
          </button>
          <input
            ref={filePicker}
            type="file"
            accept={IMAGE_ACCEPT}
            multiple
            hidden
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              // Cleared, so picking the same file again still reads it.
              if (filePicker.current !== null) filePicker.current.value = "";
              void attachFiles(files);
            }}
          />
          {catalog === null ? (
            catalogFailed
          ) : (
            <>
              <ModePicker
                state={modes}
                context={context}
                prompt={typedPrompt}
                onChange={setModes}
                disabled={sending}
              />
              <EffortPicker effort={effort} onChange={setEffort} disabled={sending} />
              <UncheckedAnswersPicker
                choice={uncheckedAnswers}
                onChange={onUncheckedAnswers}
                disabled={sending || streaming}
              />
            </>
          )}
          {wearableChips}
          <span className="ml-auto flex items-center gap-1.5">
            {phone ? null : pushToTalk}
            {sendArea}
          </span>
        </div>
      </form>
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        label={ASK_SHEET_TITLE}
        closeLabel="Close the ask settings"
      >
        {(dialog) => (
          <div className="ask-sheet">
            <h2 className="text-base font-medium">{ASK_SHEET_TITLE}</h2>
            <div className="ask-row">
              <span>{ASK_ROW_LABELS.sources}</span>
              <button
                type="button"
                className="ask-row-action"
                onClick={() => fromSheet(startMention)}
              >
                @ Add a source
              </button>
            </div>
            <div className="ask-row">
              <span>{ASK_ROW_LABELS.commands}</span>
              <button
                type="button"
                className="ask-row-action"
                disabled={!commandsRow(draft).enabled}
                onClick={() => fromSheet(startCommand)}
              >
                {commandsRow(draft).label}
              </button>
            </div>
            <div className="ask-row">
              <span>{ASK_ROW_LABELS.images}</span>
              <button
                type="button"
                className="ask-row-action"
                disabled={sending || readingImages || images.length >= MAX_CHAT_IMAGES}
                onClick={() => fromSheet(() => filePicker.current?.click())}
              >
                {images.length === 0
                  ? "Add an image"
                  : `${String(images.length)} of ${String(MAX_CHAT_IMAGES)} added`}
              </button>
            </div>
            {catalog === null ? (
              <div className="ask-row">{catalogFailed}</div>
            ) : (
              <>
                <div className="ask-row">
                  <span>{ASK_ROW_LABELS.mode}</span>
                  <ModePicker
                    state={modes}
                    context={context}
                    prompt={typedPrompt}
                    onChange={setModes}
                    disabled={sending}
                    container={dialog}
                  />
                </div>
                <div className="ask-row">
                  <span>{ASK_ROW_LABELS.effort}</span>
                  <EffortPicker
                    effort={effort}
                    onChange={setEffort}
                    disabled={sending}
                    container={dialog}
                  />
                </div>
                <div className="ask-row">
                  <span>{ASK_ROW_LABELS.unchecked}</span>
                  <UncheckedAnswersPicker
                    choice={uncheckedAnswers}
                    onChange={onUncheckedAnswers}
                    disabled={sending || streaming}
                    container={dialog}
                  />
                </div>
              </>
            )}
            {linked.length > 0 ? (
              <div className="ask-row flex-col items-stretch gap-2 py-3">
                <span>{ASK_ROW_LABELS.wearables}</span>
                <span className="flex flex-wrap gap-x-2 gap-y-3">{wearableChips}</span>
              </div>
            ) : null}
            <p className="text-muted-foreground text-xs leading-snug">
              {MODE_COPY[modes.mode].line} {ASK_SHEET_LINE}
            </p>
          </div>
        )}
      </BottomSheet>
      <p
        id={hintId}
        aria-live="polite"
        className={cn(
          "text-muted-foreground mt-2 text-center text-xs leading-snug",
          plainHint && "max-lg:sr-only",
        )}
      >
        {heard ?? imageNotice ?? hint}
      </p>
    </div>
  );
};
