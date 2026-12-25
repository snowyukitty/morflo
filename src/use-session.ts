import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";

import type { Theme } from "./components/AppHeader";
import { copy, engineText, languageOf, resolveLanguage, setLanguage } from "./i18n";
import {
  cancelJob,
  chooseEngineFolder,
  chooseFiles,
  clearSession,
  forgetSource,
  getCapabilities,
  getJobEndings,
  getOutputPreview,
  getPendingFiles,
  getPosterFrame,
  getPreviewClip,
  getStartupReport,
  getVideoStoryboard,
  hasDesktopRuntime,
  inspectFiles,
  listenForExternalFiles,
  listenForJobProgress,
  normalizeCommandError,
  outcomeRunner,
  refreshCapabilities,
  retryInspection,
  selectEngineDirectory,
  startJob,
} from "./lib/backend";
import {
  demoCapabilities,
  getDemoFiles,
  missingDemoCapabilities,
  nativeDemoCapabilities,
} from "./lib/demo";
import { demoRunner, demoStoryboard } from "./lib/demo-outcomes";
import { isHeldBack } from "./lib/cut-short";
import { failures } from "./lib/failures";
import { type LedgerView, matchesLedgerView, needsAttention } from "./lib/ledger";
import { type PreferencesV1, loadPreferences, savePreferences } from "./lib/preferences";
import { settingsFor } from "./lib/settings";
import { isSeeThrough } from "./lib/transparency";
import { useOutcomes } from "./lib/use-outcomes";
import { DEFAULT_LIMIT, recipeOf, sameWish, type Way, waySettings, waysFor } from "./lib/ways";
import { scene } from "./yard/scene";
import type {
  CapabilityRegistry,
  ConversionError,
  ConversionSettings,
  ImageSettings,
  JobProgressEvent,
  MediaFile,
  StartupReport,
} from "./types";

interface TimedPreview {
  key: string;
  url: string;
}

interface TimedStoryboard {
  key: string;
  urls: string[];
}

function updateFile(files: MediaFile[], id: string, update: Partial<MediaFile>): MediaFile[] {
  return files.map((file) => (file.id === id ? { ...file, ...update } : file));
}

/** A GIF picture belongs to exactly the seconds that were sent for it. */
const posterKeyOf = (id: string, gif: ConversionSettings["gif"]) => `${id}:${gif.startSeconds}`;
const clipKeyOf = (id: string, gif: ConversionSettings["gif"]) =>
  `${id}:${gif.startSeconds}:${gif.endSeconds}`;

const imagesOf = (settings: Record<string, ConversionSettings>) =>
  Object.fromEntries(Object.entries(settings).map(([id, { image }]) => [id, image]));

/** A limit that is still being typed is not one to try. */
const usableLimit = (bytes: number | undefined) =>
  bytes !== undefined && bytes >= 1_000 ? bytes : undefined;

export const isEditable = (file: MediaFile) =>
  !["running", "queued", "probing", "succeeded"].includes(file.status);

export type Session = ReturnType<typeof useSession>;

/** Give focus back after a dialog, unless it has already gone somewhere else. */
function returnFocus(to: RefObject<HTMLElement | null>): void {
  window.setTimeout(() => {
    if (!document.activeElement || document.activeElement === document.body)
      to.current?.focus();
  }, 0);
}

/** Everything one window knows and can do. The components only show it. */
export function useSession() {
  const query = useMemo(() => new URLSearchParams(window.location.search), []);
  const demoState = query.get("demo");
  const initialPreferences = useMemo(() => loadPreferences(), []);
  const [preferences, setPreferences] = useState<PreferencesV1>(initialPreferences);
  const language = resolveLanguage(languageOf(query.get("lang")) ?? preferences.language);
  // Every component below reads the wording while it renders.
  setLanguage(language);
  const initialFiles = useMemo(() => getDemoFiles(demoState), [demoState]);
  const initialCapabilities = useMemo(
    () =>
      demoState
        ? demoState === "engine-missing"
          ? missingDemoCapabilities
          : demoState === "engine-native" || demoState === "video-unavailable"
            ? nativeDemoCapabilities
            : demoCapabilities
        : {
            engine: { available: false, name: "FFmpeg", source: "missing" as const },
            outputs: [],
          },
    [demoState],
  );
  const [files, setFiles] = useState<MediaFile[]>(initialFiles);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () =>
      new Set(
        demoState && query.get("selection") === "all"
          ? initialFiles.map((file) => file.id)
          : initialFiles[0]
            ? [initialFiles[0].id]
            : [],
      ),
  );
  const [settingsById, setSettingsById] = useState<Record<string, ConversionSettings>>(() =>
    Object.fromEntries(
      initialFiles.map((file) => [
        file.id,
        settingsFor(file, demoState, initialPreferences, initialCapabilities),
      ]),
    ),
  );
  /** What each picture would become if nobody chose anything. */
  const [stoppingIds, setStoppingIds] = useState<ReadonlySet<string>>(new Set());
  const [usualById, setUsualById] = useState<Record<string, ImageSettings>>(() =>
    imagesOf(settingsById),
  );
  /** What someone last chose by hand, so another way can be tried and left again. */
  const [ownById, setOwnById] = useState<Record<string, ImageSettings>>({});
  const [limitBytes, setLimitBytes] = useState(DEFAULT_LIMIT);
  const [capabilities, setCapabilities] = useState<CapabilityRegistry>(initialCapabilities);
  const [engineEpoch, setEngineEpoch] = useState(0);
  const [theme, setTheme] = useState<Theme>(() => {
    const explicit = query.get("theme");
    if (explicit === "light" || explicit === "dark") return explicit;
    if (initialPreferences.theme === "light" || initialPreferences.theme === "dark") {
      return initialPreferences.theme;
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [dragActive, setDragActive] = useState(false);
  const [busyAdding, setBusyAdding] = useState(false);
  const [liveMessage, setLiveMessage] = useState("");
  /** Something that went wrong with the whole window rather than with one file. */
  const [notice, setNotice] = useState<string>();
  const [labelOpen, setLabelOpen] = useState(() => query.get("panel") === "label");
  /** One picture on the line, or everything at once. */
  const [screen, setScreen] = useState<"line" | "all">(() =>
    query.get("screen") === "all" ? "all" : "line",
  );
  const [ledgerView, setLedgerView] = useState<LedgerView>("all");
  const [preparingRetries, setPreparingRetries] = useState(false);
  const retryPreparationRef = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(
    () => query.get("panel") === "diagnostics",
  );
  const [engineBusy, setEngineBusy] = useState(() => !demoState && hasDesktopRuntime());
  const [engineError, setEngineError] = useState<ConversionError>();
  const [posterPreview, setPosterPreview] = useState<TimedPreview>();
  const [storyboardPreview, setStoryboardPreview] = useState<TimedStoryboard>();
  const [clipPreview, setClipPreview] = useState<TimedPreview>();
  const [outputPreview, setOutputPreview] = useState<TimedPreview>();
  const [previewLoadingId, setPreviewLoadingId] = useState<string>();
  const [storyboardLoadingId, setStoryboardLoadingId] = useState<string>();
  const [startupReport, setStartupReport] = useState<StartupReport>();
  const chooseButtonRef = useRef<HTMLButtonElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const labelReturnFocusRef = useRef<HTMLElement | null>(null);
  const diagnosticsReturnFocusRef = useRef<HTMLButtonElement | null>(null);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    returnFocus(settingsButtonRef);
  }, []);

  const openDiagnostics = useCallback((trigger: HTMLButtonElement) => {
    diagnosticsReturnFocusRef.current = trigger;
    setSettingsOpen(false);
    setDiagnosticsOpen(true);
  }, []);

  const closeDiagnostics = useCallback(() => {
    setDiagnosticsOpen(false);
    returnFocus(diagnosticsReturnFocusRef);
  }, []);

  const handleRefreshEngine = useCallback(async () => {
    if (demoState || !hasDesktopRuntime()) {
      setLiveMessage(
        capabilities.engine.available
          ? copy.diagnostics.checkedReady
          : copy.diagnostics.checkedMissing,
      );
      return;
    }
    setEngineBusy(true);
    setEngineError(undefined);
    try {
      const registry = await refreshCapabilities();
      setCapabilities(registry);
      setEngineEpoch((epoch) => epoch + 1);
      setLiveMessage(
        registry.engine.available
          ? copy.diagnostics.checkedReady
          : copy.diagnostics.checkedMissing,
      );
    } catch (error) {
      const mapped = normalizeCommandError(error, failures.engineCheck);
      setEngineError(mapped);
      setLiveMessage(engineText(mapped.title));
    } finally {
      setEngineBusy(false);
    }
  }, [capabilities.engine.available, demoState]);

  const handleChooseEngine = useCallback(async () => {
    if (demoState || !hasDesktopRuntime()) return;
    const directory = await chooseEngineFolder();
    if (!directory) return;
    setEngineBusy(true);
    setEngineError(undefined);
    try {
      const registry = await selectEngineDirectory(directory);
      setCapabilities(registry);
      setEngineEpoch((epoch) => epoch + 1);
      setLiveMessage(copy.diagnostics.selectedReady);
    } catch (error) {
      const mapped = normalizeCommandError(error, failures.engineCheck);
      setEngineError(mapped);
      setLiveMessage(engineText(mapped.title));
    } finally {
      setEngineBusy(false);
    }
  }, [demoState]);

  const addPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      setBusyAdding(true);
      setNotice(undefined);
      setLiveMessage(copy.live.inspectingFiles(paths.length));
      try {
        const [inspected, registry] = await Promise.all([
          inspectFiles(paths),
          getCapabilities(),
        ]);
        setCapabilities(registry);
        setFiles((current) => [...current, ...inspected]);
        const added = Object.fromEntries(
          inspected.map((file) => [file.id, settingsFor(file, null, preferences, registry)]),
        );
        setSettingsById((current) => ({ ...current, ...added }));
        setUsualById((current) => ({ ...current, ...imagesOf(added) }));
        setScreen("line");
        setLabelOpen(false);
        scene.swing("stage-y", -260);
        scene.ripple(1);
        setSelectedIds(new Set(inspected[0] ? [inspected[0].id] : []));
        setLedgerView("all");
        setLiveMessage(copy.live.filesReady(inspected.length));
      } catch (error) {
        const { title, message } = normalizeCommandError(error, failures.inspection);
        setNotice(copy.live.sentence(engineText(title), engineText(message)));
      } finally {
        setBusyAdding(false);
      }
    },
    [preferences],
  );

  // The listeners below live as long as the window. They must not be taken down
  // because a preference changed: whatever happens in between would be lost.
  const addPathsRef = useRef(addPaths);
  useEffect(() => {
    addPathsRef.current = addPaths;
  }, [addPaths]);

  // The run each job is in, from the click that starts it until its ending is
  // heard. Whatever is said about any other run comes too late to matter.
  const runsRef = useRef(new Map<string, string>());
  const hear = useCallback((event: JobProgressEvent): boolean => {
    const { jobId, runId, ...update } = event;
    if (runsRef.current.get(jobId) !== runId) return false;
    if (["succeeded", "failed", "canceled"].includes(event.status))
      runsRef.current.delete(jobId);
    setFiles((current) => updateFile(current, jobId, { ...update, progress: event.progress }));
    return true;
  }, []);

  const catchUp = useCallback(async () => {
    try {
      (await getJobEndings()).forEach(hear);
    } catch {
      // The events still arrive. This only fills a gap.
    }
  }, [hear]);

  const handleChooseFiles = useCallback(async () => {
    if (demoState) return;
    const paths = await chooseFiles();
    await addPaths(paths);
  }, [addPaths, demoState]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => savePreferences(preferences), [preferences]);

  useEffect(() => {
    if (demoState || !hasDesktopRuntime()) return;
    let disposed = false;
    const stops: (() => void)[] = [];
    // Listening starts late. If the window has gone by then, it stops at once.
    const keep = (stop: () => void) => {
      if (disposed) stop();
      else stops.push(stop);
    };
    let pendingIntake = Promise.resolve();

    const drainPendingFiles = () => {
      pendingIntake = pendingIntake
        .then(async () => {
          const paths = await getPendingFiles();
          if (!disposed && paths.length > 0) await addPathsRef.current(paths);
        })
        .catch(() => {
          if (!disposed) setNotice(copy.live.inspectFailed);
        });
    };

    void getCapabilities()
      .then((registry) => {
        if (!disposed) setCapabilities(registry);
      })
      .catch((error: unknown) => {
        if (disposed) return;
        setEngineError(normalizeCommandError(error, failures.engineCheck));
      })
      .finally(() => {
        if (!disposed) setEngineBusy(false);
      });
    void getStartupReport().then((report) => {
      if (!disposed) setStartupReport(report);
    });
    void listenForExternalFiles(() => drainPendingFiles())
      .then((unlisten) => {
        keep(unlisten);
        if (!disposed) drainPendingFiles();
      })
      .catch(() => drainPendingFiles());
    void listenForJobProgress((event) => {
      if (disposed || !hear(event)) return;
      setLiveMessage(
        `${copy.phases[event.phase]}${event.progress === undefined ? "" : ` ${Math.round(event.progress * 100)}%`}`,
      );
    }).then((unlisten) => {
      keep(unlisten);
      if (!disposed) void catchUp();
    });
    void import("@tauri-apps/api/webviewWindow")
      .then(({ getCurrentWebviewWindow }) =>
        getCurrentWebviewWindow().onDragDropEvent((event) => {
          if (disposed) return;
          if (event.payload.type === "enter" || event.payload.type === "over") {
            setDragActive(true);
          } else if (event.payload.type === "leave") {
            setDragActive(false);
          } else {
            setDragActive(false);
            void addPathsRef.current(event.payload.paths);
          }
        }),
      )
      .then(keep);

    return () => {
      disposed = true;
      for (const stop of stops) stop();
    };
  }, [catchUp, demoState, hear]);

  /** Left out of everything that is saved or washed until someone says so. */
  const heldBack = (file: MediaFile) => isHeldBack(file, settingsById[file.id]?.image);
  const readyFiles = files.filter((file) => file.status === "ready" && !heldBack(file));
  const runningFiles = files.filter(
    (file) => file.status === "running" || file.status === "queued",
  );
  const visibleFiles = files.filter((file) => matchesLedgerView(file, ledgerView));
  const selectedFiles = visibleFiles.filter((file) => selectedIds.has(file.id));
  const visibleSelectedIds = new Set(selectedFiles.map((file) => file.id));
  const activeFile =
    selectedFiles.find((file) => file.status === "ready") ??
    selectedFiles[0] ??
    visibleFiles[0];
  const activeSettings = activeFile ? settingsById[activeFile.id] : undefined;
  const runner = useMemo(
    () =>
      demoState
        ? ["queue", "batch", "engine-native", "transparency", "cut"].includes(demoState)
          ? demoRunner(initialFiles)
          : undefined
        : hasDesktopRuntime()
          ? outcomeRunner
          : undefined,
    [demoState, initialFiles],
  );
  const activeImage = activeFile?.kind === "image" ? activeSettings?.image : undefined;
  const activeUsual = activeFile && usualById[activeFile.id];
  const activeOwn = activeFile && (ownById[activeFile.id] ?? activeUsual);
  const shownLimit = usableLimit(activeImage?.maxOutputBytes) ?? limitBytes;
  const choices = useMemo(
    () =>
      activeFile && activeImage
        ? waysFor(activeFile, activeImage, capabilities, activeOwn, shownLimit)
        : undefined,
    [activeFile, activeImage, activeOwn, capabilities, shownLimit],
  );
  const outcomes = useOutcomes(
    runner,
    files,
    settingsById,
    activeFile?.id,
    capabilities,
    engineEpoch,
    choices?.ways,
  );
  const activePosterKey =
    activeFile?.kind === "video" && activeSettings?.video.outputFormat === "gif"
      ? posterKeyOf(activeFile.id, activeSettings.gif)
      : undefined;
  const activeClipKey =
    activeFile?.kind === "video" && activeSettings?.video.outputFormat === "gif"
      ? clipKeyOf(activeFile.id, activeSettings.gif)
      : undefined;
  const activeStoryboardKey =
    activeFile?.kind === "video" && activeSettings?.video.outputFormat === "gif"
      ? activeFile.id
      : undefined;

  useEffect(() => {
    if (
      demoState ||
      !hasDesktopRuntime() ||
      activeFile?.kind !== "video" ||
      activeSettings?.video.outputFormat !== "gif"
    ) {
      return;
    }
    const jobId = activeFile.id;
    const atSeconds = activeSettings.gif.startSeconds;
    const key = posterKeyOf(jobId, activeSettings.gif);
    if (posterPreview?.key === key) return;
    let disposed = false;
    const timer = window.setTimeout(() => {
      void getPosterFrame(jobId, atSeconds)
        .then((url) => {
          if (!disposed) setPosterPreview({ key, url });
        })
        .catch(() => {
          // The workbench keeps its calm fallback artwork if a poster cannot be decoded.
        });
    }, 180);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [activeFile, activeSettings, demoState, posterPreview]);

  useEffect(() => {
    if (demoState || !hasDesktopRuntime() || !activeStoryboardKey) return;
    const jobId = activeStoryboardKey;
    if (storyboardPreview?.key === jobId) return;
    let disposed = false;
    setStoryboardLoadingId(jobId);
    const timer = window.setTimeout(() => {
      void getVideoStoryboard(jobId)
        .then((urls) => {
          if (!disposed) setStoryboardPreview({ key: jobId, urls });
        })
        .catch(() => {
          // The range remains fully operable when bounded moment frames cannot be decoded.
        })
        .finally(() => {
          if (!disposed) {
            setStoryboardLoadingId((current) => (current === jobId ? undefined : current));
          }
        });
    }, 120);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      setStoryboardLoadingId((current) => (current === jobId ? undefined : current));
    };
  }, [activeStoryboardKey, demoState, storyboardPreview]);

  useEffect(() => {
    if (
      demoState ||
      !hasDesktopRuntime() ||
      activeFile?.status !== "succeeded" ||
      !activeFile.output ||
      outputPreview?.key === activeFile.id
    ) {
      return;
    }
    const jobId = activeFile.id;
    let disposed = false;
    void getOutputPreview(jobId)
      .then((url) => {
        if (!disposed) setOutputPreview({ key: jobId, url });
      })
      .catch(() => {
        // Every completed output remains revealable when its bounded preview is unavailable.
      });
    return () => {
      disposed = true;
    };
  }, [activeFile, demoState, outputPreview]);

  const patchSelectedSettings = useCallback(
    (patcher: (settings: ConversionSettings, file: MediaFile) => ConversionSettings) => {
      setSettingsById((current) => {
        const next = { ...current };
        for (const file of files) {
          if (
            !selectedIds.has(file.id) ||
            !matchesLedgerView(file, ledgerView) ||
            !isEditable(file)
          )
            continue;
          const settings = current[file.id];
          if (settings) next[file.id] = patcher(structuredClone(settings), file);
        }
        return next;
      });
    },
    [files, selectedIds, ledgerView],
  );

  /** Change some files, whatever is selected. Running and saved files keep theirs. */
  const patchImages = (
    chosen: MediaFile[],
    patch: (file: MediaFile, image: ImageSettings) => ImageSettings | undefined,
  ) => {
    setSettingsById((current) => {
      const next = { ...current };
      for (const file of chosen) {
        const settings = current[file.id];
        if (file.kind !== "image" || !settings || !isEditable(file)) continue;
        const image = patch(file, settings.image);
        if (image) next[file.id] = { ...settings, image };
      }
      return next;
    });
  };

  const settingsForWay = (
    way: Way,
    file: MediaFile,
    image: ImageSettings,
    limit: number,
  ): ImageSettings | undefined =>
    way === "own"
      ? {
          ...image,
          ...recipeOf(ownById[file.id] ?? usualById[file.id] ?? image),
        }
      : waySettings(way, file, image, capabilities, limit);

  /** Hang the picture on the line another way. */
  const chooseWay = (way: Way, limit = limitBytes) => {
    if (!activeFile || !activeImage) return;
    if (choices?.chosen === "own" && way !== "own") {
      setOwnById((current) => ({ ...current, [activeFile.id]: activeImage }));
    }
    if (way === "limit") setLimitBytes(limit);
    patchImages([activeFile], (file, image) => settingsForWay(way, file, image, limit));
    scene.ripple(0.7);
  };

  /** What washing a file this way asks for, in a batch where files differ. */
  const washSettings = (
    way: Exclude<Way, "own">,
    file: MediaFile,
    image: ImageSettings,
    limit: number,
  ) => {
    // A picture with nothing to keep see-through is converted as it usually is.
    const usual = usualById[file.id];
    return way === "transparent" && usual && !isSeeThrough(file)
      ? { ...image, ...recipeOf(usual) }
      : waySettings(way, file, image, capabilities, limit);
  };

  const wash = (chosen: MediaFile[], way: Exclude<Way, "own">, limit = limitBytes) => {
    if (way === "limit") setLimitBytes(limit);
    // What someone set by hand stays one click away, here as on the line.
    const own = chosen.flatMap((file) => {
      const image = settingsById[file.id]?.image;
      if (file.kind !== "image" || !image || !isEditable(file)) return [];
      const known = usableLimit(image.maxOutputBytes) ?? limitBytes;
      const { chosen: now } = waysFor(file, image, capabilities, undefined, known);
      return now === "own" && !isWashed(file, way, limit) ? [[file.id, image] as const] : [];
    });
    setOwnById((current) => ({ ...current, ...Object.fromEntries(own) }));
    patchImages(chosen, (file, image) => washSettings(way, file, image, limit));
  };

  /** Whether a file already is what the button on screen would make of it. */
  const isWashed = (file: MediaFile, way: Exclude<Way, "own">, limit = limitBytes) => {
    const image = settingsById[file.id]?.image;
    const wish = image && washSettings(way, file, image, limit);
    return image !== undefined && wish !== undefined && sameWish(wish, image);
  };

  /** Agree that a moving picture becomes its first frame. Never assumed. */
  const answerAnimation = (id: string) =>
    patchImages(
      files.filter((file) => file.id === id),
      (_, image) => ({ ...image, animation: "first" }),
    );

  /** Agree that a picture with a missing part is used as it is. Never assumed. */
  const useWhatIsLeft = (id: string) =>
    patchImages(
      files.filter((file) => file.id === id),
      (_, image) => ({ ...image, incomplete: "keep" }),
    );

  const setBackground = (id: string, background: string) =>
    patchImages(
      files.filter((file) => file.id === id),
      (_, image) => ({ ...image, background }),
    );

  const patchOne = (
    id: string,
    patch: (settings: ConversionSettings) => ConversionSettings,
  ) => {
    setSettingsById((current) => {
      const settings = current[id];
      return settings ? { ...current, [id]: patch(settings) } : current;
    });
  };

  const chooseVideo = (id: string, outputFormat: ConversionSettings["video"]["outputFormat"]) =>
    patchOne(id, (settings) => ({
      ...settings,
      video: {
        ...settings.video,
        outputFormat,
        maxOutputBytes: outputFormat === "gif" ? undefined : settings.video.maxOutputBytes,
      },
    }));

  const setGif = (id: string, patch: Partial<ConversionSettings["gif"]>) =>
    patchOne(id, (settings) => ({ ...settings, gif: { ...settings.gif, ...patch } }));

  const removeFile = useCallback((id: string) => {
    void forgetSource(id);
    setFiles((current) => current.filter((file) => file.id !== id));
    setSelectedIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    setSettingsById((current) => {
      return Object.fromEntries(Object.entries(current).filter(([key]) => key !== id));
    });
    setPosterPreview((current) => (current?.key.startsWith(`${id}:`) ? undefined : current));
    setClipPreview((current) => (current?.key.startsWith(`${id}:`) ? undefined : current));
    setOutputPreview((current) => (current?.key === id ? undefined : current));
    window.setTimeout(() => {
      const nextRow = document.querySelector<HTMLButtonElement>(
        ".file-row-main, .way-choice[aria-checked='true']",
      );
      (
        nextRow ??
        document.querySelector<HTMLButtonElement>(
          ".ledger-views button[aria-pressed='true']",
        ) ??
        chooseButtonRef.current
      )?.focus();
    }, 0);
  }, []);

  const clearQueue = useCallback(() => {
    if (runningFiles.length > 0 || preparingRetries) return;
    void clearSession();
    setFiles([]);
    setSelectedIds(new Set());
    setLedgerView("all");
    setSettingsById({});
    setUsualById({});
    setOwnById({});
    setScreen("line");
    setPosterPreview(undefined);
    setClipPreview(undefined);
    setOutputPreview(undefined);
    setLiveMessage(copy.live.queueCleared);
    window.setTimeout(() => chooseButtonRef.current?.focus(), 0);
  }, [runningFiles.length, preparingRetries]);

  const startConversions = useCallback(async () => {
    const targets = readyFiles;
    if (targets.length === 0 || !capabilities.engine.available || retryPreparationRef.current)
      return;
    setLiveMessage(copy.live.startingConversions(targets.length));
    setStoppingIds(new Set());
    setLabelOpen(false);
    setLedgerView("all");
    if (files.length > 1) setScreen("all");
    setFiles((current) =>
      current.map((file) =>
        targets.some((target) => target.id === file.id)
          ? { ...file, status: "queued", phase: "Waiting", error: undefined }
          : file,
      ),
    );
    if (demoState) return;
    await Promise.all(
      targets.map(async (file) => {
        const settings = settingsById[file.id];
        if (!settings) return;
        const runId = crypto.randomUUID();
        runsRef.current.set(file.id, runId);
        try {
          await startJob(file, runId, settings);
        } catch (error) {
          if (runsRef.current.get(file.id) !== runId) return;
          runsRef.current.delete(file.id);
          const mapped = normalizeCommandError(error, failures.conversionStart);
          setFiles((current) =>
            updateFile(current, file.id, {
              status: "failed",
              phase: "Needs attention",
              error: mapped,
            }),
          );
        }
      }),
    );
  }, [capabilities.engine.available, demoState, files.length, readyFiles, settingsById]);

  const cancel = useCallback(
    async (ids: string[]) => {
      if (demoState) {
        setFiles((current) =>
          ids.reduce(
            (files, id) =>
              updateFile(files, id, {
                status: "canceled",
                phase: "Canceled",
                progress: undefined,
              }),
            current,
          ),
        );
        return;
      }
      // Stopping is a wish until the encoder has really ended and says so.
      setStoppingIds((current) => new Set([...current, ...ids]));
      setLiveMessage(copy.yard.stopping);
      await Promise.all(
        ids.map((id) =>
          cancelJob(id).catch(() => {
            setStoppingIds((current) => new Set([...current].filter((item) => item !== id)));
          }),
        ),
      );
      // It may have ended just before, and "Stopping…" would then never leave.
      await catchUp();
    },
    [catchUp, demoState],
  );
  const cancelAll = () => cancel(runningFiles.map(({ id }) => id));
  const cancelOne = (id: string) => cancel([id]);
  const isStopping = (file: MediaFile) =>
    stoppingIds.has(file.id) && (file.status === "running" || file.status === "queued");

  const previewGifRange = useCallback(
    async (file: MediaFile, settings: ConversionSettings["gif"]) => {
      if (demoState || !hasDesktopRuntime()) {
        setLiveMessage(copy.live.desktopPreview);
        return;
      }
      const key = clipKeyOf(file.id, settings);
      setPreviewLoadingId(file.id);
      setLiveMessage(copy.live.preparingPreview);
      try {
        const url = await getPreviewClip(file.id, settings.startSeconds, settings.endSeconds);
        setClipPreview({ key, url });
        setLiveMessage(copy.live.playingPreview);
      } catch (error) {
        const mapped = normalizeCommandError(error, failures.clipPreview);
        setLiveMessage(
          copy.live.sentence(engineText(mapped.title), engineText(mapped.message)),
        );
      } finally {
        setPreviewLoadingId(undefined);
      }
    },
    [demoState],
  );

  const retryFile = useCallback(
    async (id: string) => {
      const file = files.find((candidate) => candidate.id === id);
      if (!file || !needsAttention(file)) return false;
      if (file.kind !== "unsupported" || demoState) {
        setFiles((current) =>
          updateFile(current, id, {
            status: "ready",
            phase: "Waiting",
            error: undefined,
            progress: undefined,
            output: undefined,
          }),
        );
        setLiveMessage(copy.live.retryReady(file.name));
        return true;
      }

      setFiles((current) =>
        updateFile(current, id, { status: "probing", phase: "Inspecting", error: undefined }),
      );
      setLiveMessage(copy.live.inspectingAgain(file.name));
      try {
        const [inspected, registry] = await Promise.all([
          retryInspection(id),
          getCapabilities(),
        ]);
        setCapabilities(registry);
        setFiles((current) =>
          current.map((candidate) => (candidate.id === id ? inspected : candidate)),
        );
        if (inspected.status === "ready") {
          setSettingsById((current) => ({
            ...current,
            [id]: settingsFor(inspected, null, preferences, registry),
          }));
          setUsualById((current) => ({
            ...current,
            [id]: settingsFor(inspected, null, preferences, registry).image,
          }));
          setLiveMessage(copy.live.fileReady(inspected.name));
        } else {
          setLiveMessage(copy.live.stillNeedsAttention(inspected.name));
        }
        return inspected.status === "ready";
      } catch (error) {
        const mapped = normalizeCommandError(error, failures.inspectionRestart);
        setFiles((current) =>
          updateFile(current, id, {
            status: "failed",
            phase: "Needs attention",
            error: mapped,
          }),
        );
        setLiveMessage(engineText(mapped.title));
        return false;
      }
    },
    [demoState, files, preferences],
  );

  const prepareRetries = useCallback(
    async (ids: string[]) => {
      if (retryPreparationRef.current) return;
      retryPreparationRef.current = true;
      setPreparingRetries(true);
      const ready: string[] = [];
      try {
        // Retry inspection serially. Preparing never starts conversion or resets consent.
        for (const id of ids) {
          if (await retryFile(id)) ready.push(id);
        }
        if (ready.length > 0) {
          setLedgerView("all");
          setSelectedIds(new Set(ready));
        }
        setLiveMessage(copy.live.retriesReady(ready.length, ids.length - ready.length));
        window.setTimeout(() => {
          const target =
            document.querySelector<HTMLButtonElement>(".file-row.is-selected .file-row-main") ??
            document.querySelector<HTMLButtonElement>(
              ".ledger-views button[aria-pressed='true'], .way-choice[aria-checked='true']",
            );
          target?.focus();
        }, 0);
      } finally {
        retryPreparationRef.current = false;
        setPreparingRetries(false);
      }
    },
    [retryFile],
  );

  const changeLedgerView = (view: LedgerView) => {
    setLedgerView(view);
    const visible = files.filter((file) => matchesLedgerView(file, view));
    const retained = visible.filter((file) => selectedIds.has(file.id));
    setSelectedIds(
      new Set((retained.length ? retained : visible.slice(0, 1)).map((file) => file.id)),
    );
  };

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (diagnosticsOpen || labelOpen) return;
      const target = event.target;
      const editing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
        event.preventDefault();
        void handleChooseFiles();
      }
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        void startConversions();
      }
      if ((event.ctrlKey || event.metaKey) && event.key === ",") {
        event.preventDefault();
        setSettingsOpen(true);
      }
      if (event.key === "Escape" && settingsOpen) closeSettings();
      if (
        !editing &&
        !preparingRetries &&
        (event.key === "Delete" || event.key === "Backspace")
      ) {
        const removable = selectedFiles.filter(
          (file) => !["running", "queued", "probing"].includes(file.status),
        );
        if (removable.length > 0) {
          event.preventDefault();
          for (const file of removable) removeFile(file.id);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    closeSettings,
    diagnosticsOpen,
    labelOpen,
    handleChooseFiles,
    removeFile,
    selectedFiles,
    settingsOpen,
    startConversions,
    preparingRetries,
  ]);

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectOnly = (id: string) => setSelectedIds(new Set([id]));

  /** Bring one file to the front of the line. It arrives from the side it hung on. */
  const showOnLine = (id: string) => {
    const from = files.findIndex((file) => file.id === activeFile?.id);
    const to = files.findIndex((file) => file.id === id);
    if (to < 0) return;
    if (from !== to) {
      const right = (to - from + files.length) % files.length <= files.length / 2;
      scene.swing("stage-x", right ? 380 : -380);
      scene.ripple(0.9);
    }
    setLedgerView("all");
    selectOnly(id);
    setScreen("line");
  };

  const showAll = () => {
    if (activeFile) selectOnly(activeFile.id);
    setScreen("all");
  };

  const closeLabel = useCallback(() => {
    setLabelOpen(false);
    returnFocus(labelReturnFocusRef);
  }, []);

  /** Everything on the care label changes the files it was opened for. */
  const openLabel = () => {
    labelReturnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (screen === "line" && activeFile) selectOnly(activeFile.id);
    setLabelOpen(true);
  };

  // Each picture belongs to one file and moment; an older one is never shown.
  const pictures = {
    poster: posterPreview?.key === activePosterKey ? posterPreview?.url : undefined,
    storyboard:
      demoState && activeStoryboardKey
        ? demoStoryboard.map((frame) => frame())
        : storyboardPreview?.key === activeStoryboardKey
          ? storyboardPreview?.urls
          : undefined,
    storyboardLoading: activeFile?.id === storyboardLoadingId,
    clip: clipPreview?.key === activeClipKey ? clipPreview?.url : undefined,
    clipLoading: activeFile?.id === previewLoadingId,
    output: outputPreview?.key === activeFile?.id ? outputPreview?.url : undefined,
  };

  return {
    demoState,
    preferences,
    setPreferences,
    files,
    settingsById,
    capabilities,
    theme,
    setTheme,
    dragActive,
    setDragActive,
    busyAdding,
    liveMessage,
    setLiveMessage,
    notice,
    clearNotice: () => setNotice(undefined),
    screen,
    showOnLine,
    showAll,
    labelOpen,
    openLabel,
    closeLabel,
    choices,
    usual: activeUsual,
    limitBytes,
    chooseWay,
    wash,
    isWashed,
    /** The limit the picture on the line shows, which need not be the last one typed. */
    shownLimit,
    allWashed: (way: Exclude<Way, "own">) =>
      readyFiles.every((file) => file.kind !== "image" || isWashed(file, way, shownLimit)),
    answerAnimation,
    isHeldBack: heldBack,
    useWhatIsLeft,
    setBackground,
    chooseVideo,
    setGif,
    /** A trial can run now: there is an engine, and no real work it would slow down. */
    canWeigh:
      runner !== undefined &&
      !files.some((file) => ["queued", "running", "probing"].includes(file.status)),
    weighingStopped:
      activeFile !== undefined &&
      outcomes.find(activeFile, activeSettings)?.status === "stopped",
    selectVisible: () => setSelectedIds(new Set(visibleFiles.map((file) => file.id))),
    runningFiles,
    visibleFiles,
    ledgerView,
    preparingRetries,
    settingsOpen,
    setSettingsOpen,
    diagnosticsOpen,
    engineBusy,
    engineError,
    startupReport,
    chooseButtonRef,
    settingsButtonRef,
    closeSettings,
    openDiagnostics,
    closeDiagnostics,
    handleRefreshEngine,
    handleChooseEngine,
    handleChooseFiles,
    readyFiles,
    selectedFiles,
    visibleSelectedIds,
    activeFile,
    activeSettings,
    outcomes,
    pictures,
    patchSelectedSettings,
    removeFile,
    clearQueue,
    startConversions,
    cancelAll,
    cancelOne,
    isStopping,
    previewGifRange,
    prepareRetries,
    changeLedgerView,
    toggleSelected,
    selectOnly,
  };
}
