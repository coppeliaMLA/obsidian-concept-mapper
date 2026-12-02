import {
  App,
  Keymap,
  MarkdownView,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  TFile,
  setIcon,
  type MarkdownPostProcessorContext,
} from "obsidian";
import {
  parse,
  render,
  themeNames,
  ConceptMapSyntaxError,
  type ConceptMap,
  type Direction,
  type Theme,
} from "concept-mapper";

interface ConceptMapperSettings {
  /** "obsidian" follows the vault's colours; anything else is a concept-mapper theme. */
  theme: string;
  direction: Direction;
  forkStyle: "line" | "circle";
  /** Concepts and relations open the note with the same name when clicked. */
  linkNotes: boolean;
}

const DEFAULT_SETTINGS: ConceptMapperSettings = {
  theme: "obsidian",
  direction: "LR",
  forkStyle: "line",
  linkNotes: true,
};

const HOVER_SOURCE = "concept-mapper";
const MIN_SCALE = 0.2;
const MAX_SCALE = 8;
/** Pointer travel, in pixels, beyond which a press is a drag rather than a click. */
const DRAG_THRESHOLD = 4;

/**
 * The key a note name or concept-map name is matched on. Case is ignored (note names start with
 * a capital, concepts usually don't), "an" counts as "a", and characters that cannot appear in
 * a file name are dropped, so "A file =is an= object" still finds "A file is an object.md".
 */
function noteKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[\\/:*?"<>|#^[\]]/g, "")
    .replace(/\ban\b/g, "a")
    .replace(/\s+/g, " ")
    .trim();
}

const LANGUAGES = ["conceptmap", "concept-map"];

/** Obsidian CSS variables used by the "obsidian" theme. */
const OBSIDIAN_VARS: Partial<Record<keyof Theme, string>> = {
  nodeFill: "--background-secondary",
  nodeStroke: "--text-faint",
  nodeText: "--text-normal",
  edgeStroke: "--text-muted",
  edgeText: "--text-normal",
  edgeLabelBackground: "--background-primary",
  forkFill: "--background-secondary",
};

function cssVar(name: string): string {
  return getComputedStyle(document.body).getPropertyValue(name).trim();
}

/**
 * Theme that follows the vault. On screen the colours stay as `var(--…)`
 * so the map follows light/dark switches; for export they are resolved to
 * concrete values so the SVG works outside Obsidian.
 */
function obsidianTheme(resolve: boolean): Partial<Theme> {
  const theme: Partial<Theme> = {
    name: "obsidian",
    background: resolve ? cssVar("--background-primary") || "#ffffff" : "transparent",
    fontFamily: cssVar("--font-text") || "sans-serif",
  };
  for (const [key, variable] of Object.entries(OBSIDIAN_VARS)) {
    (theme as Record<string, string>)[key] = resolve ? cssVar(variable) : `var(${variable})`;
  }
  return theme;
}

let mapCounter = 0;

export default class ConceptMapperPlugin extends Plugin {
  settings: ConceptMapperSettings = DEFAULT_SETTINGS;

  async onload() {
    await this.loadSettings();
    this.addSettingTab(new ConceptMapperSettingTab(this.app, this));
    this.registerHoverLinkSource(HOVER_SOURCE, { display: "Concept Mapper", defaultMod: true });
    for (const lang of LANGUAGES) {
      this.registerMarkdownCodeBlockProcessor(lang, (source, el, ctx) => this.renderBlock(source, el, ctx));
    }
  }

  private svgFor(map: ConceptMap, forExport: boolean): string {
    const { theme, direction, forkStyle } = this.settings;
    const isObsidian = theme === "obsidian";
    return render(map, {
      theme: isObsidian ? obsidianTheme(forExport) : theme,
      themeVariables: { forkStyle },
      direction,
      id: `concept-map-${++mapCounter}`,
      responsive: !forExport,
    });
  }

  private renderBlock(source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext) {
    const container = el.createDiv({ cls: "concept-mapper" });
    let map: ConceptMap;
    const viewport = container.createDiv({ cls: "concept-mapper-viewport" });
    try {
      map = parse(source);
      viewport.innerHTML = this.svgFor(map, false);
    } catch (e) {
      container.empty();
      container.addClass("concept-mapper-error");
      const pre = container.createEl("pre");
      pre.setText(
        e instanceof ConceptMapSyntaxError
          ? `Concept map syntax error\n${e.message}`
          : `Concept map error: ${(e as Error).message}`,
      );
      return;
    }
    const svg = viewport.querySelector("svg");
    if (!svg) return;

    const zoom = new PanZoom(viewport, svg);
    if (this.settings.linkNotes) this.linkNotes(map, svg, viewport, zoom, ctx.sourcePath);

    const toolbar = container.createDiv({ cls: "concept-mapper-toolbar" });
    const button = (icon: string, label: string, action: () => void | Promise<void>) => {
      const b = toolbar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": label } });
      setIcon(b, icon);
      b.addEventListener("click", (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        void action();
      });
    };
    button("zoom-in", "Zoom in", () => zoom.zoomBy(1.25));
    button("zoom-out", "Zoom out", () => zoom.zoomBy(0.8));
    button("maximize", "Reset zoom", () => zoom.reset());
    button("copy", "Copy as SVG", async () => {
      try {
        await navigator.clipboard.writeText(this.svgFor(map, true));
        new Notice("Concept map copied as SVG");
      } catch (e) {
        new Notice(`Could not copy: ${(e as Error).message}`);
      }
    });
  }

  /** Every markdown file in the vault by `noteKey` of its name. */
  private notesByKey(): Map<string, TFile[]> {
    const index = new Map<string, TFile[]>();
    for (const file of this.app.vault.getMarkdownFiles()) {
      const key = noteKey(file.basename);
      const list = index.get(key);
      if (list) list.push(file);
      else index.set(key, [file]);
    }
    return index;
  }

  /** The note for the first of `names` that has one. Several notes with one name: Obsidian's pick. */
  private findNote(index: Map<string, TFile[]>, names: string[], sourcePath: string): TFile | undefined {
    for (const name of names) {
      const files = index.get(noteKey(name));
      if (!files) continue;
      if (files.length === 1) return files[0];
      const preferred = this.app.metadataCache.getFirstLinkpathDest(files[0].basename, sourcePath);
      return preferred && files.includes(preferred) ? preferred : files[0];
    }
    return undefined;
  }

  /**
   * Make concepts and relations that have a note open it on click (Cmd/Ctrl-click: new tab) and
   * preview it on hover. A concept's note has its name without the article ("File.md" for
   * "a file"); a relation's note has the whole sentence ("A file is an abstract object.md").
   */
  private linkNotes(map: ConceptMap, svg: SVGSVGElement, hoverParent: HTMLElement, zoom: PanZoom, sourcePath: string) {
    const index = this.notesByKey();
    const link = (el: Element, file: TFile) => {
      el.classList.add("concept-mapper-linked");
      el.setAttribute("aria-label", file.basename);
      el.addEventListener("click", (evt) => {
        const e = evt as MouseEvent;
        if (zoom.wasDrag()) return;
        e.preventDefault();
        e.stopPropagation();
        void this.app.workspace.openLinkText(file.path, sourcePath, Keymap.isModEvent(e));
      });
      el.addEventListener("mouseover", (evt) => {
        this.app.workspace.trigger("hover-link", {
          event: evt,
          source: HOVER_SOURCE,
          hoverParent,
          targetEl: el,
          linktext: file.path,
          sourcePath,
        });
      });
    };

    for (const concept of map.concepts) {
      const file = this.findNote(index, [...concept.names, concept.label], sourcePath);
      if (!file) continue;
      svg.querySelectorAll(`g.concept[data-id="${concept.id}"]`).forEach((el) => link(el, file));
    }
    map.relations.forEach((relation, i) => {
      const file = this.findNote(index, [relation.sentence], sourcePath);
      if (!file) return;
      svg.querySelectorAll(`[data-relation="${i}"]`).forEach((el) => link(el, file));
    });
  }

  /** Re-render open notes so a settings change shows straight away. */
  rerenderOpenNotes() {
    this.app.workspace.getLeavesOfType("markdown").forEach((leaf) => {
      const view = leaf.view;
      if (view instanceof MarkdownView) view.previewMode.rerender(true);
    });
  }

  async loadSettings() {
    this.settings = { ...DEFAULT_SETTINGS, ...(await this.loadData()) };
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.rerenderOpenNotes();
  }
}

class ConceptMapperSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: ConceptMapperPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("p", {
      text: "Write concept maps in ```conceptmap code blocks, one sentence per line: " +
        "Tensorflow =implements= deep neural nets. Put two relations on a line for a " +
        "three-way relation: X =processes= Y =for= Z.",
    });

    new Setting(containerEl)
      .setName("Theme")
      .setDesc("Obsidian follows your vault's colours and font. The others are concept-mapper's built-in themes.")
      .addDropdown((dd) => {
        dd.addOption("obsidian", "Obsidian (follow vault)");
        for (const name of themeNames()) dd.addOption(name, name[0].toUpperCase() + name.slice(1));
        dd.setValue(this.plugin.settings.theme).onChange(async (value) => {
          this.plugin.settings.theme = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Default direction")
      .setDesc("Used when a block has no direction line (direction LR / direction TD).")
      .addDropdown((dd) =>
        dd
          .addOption("LR", "Left to right")
          .addOption("TD", "Top down")
          .setValue(this.plugin.settings.direction)
          .onChange(async (value) => {
            this.plugin.settings.direction = value as Direction;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Three-way relations")
      .setDesc("How X =processes= Y =for= Z splits: a plain forking line, or a small circle at the junction.")
      .addDropdown((dd) =>
        dd
          .addOption("line", "Forking line")
          .addOption("circle", "Circle at the fork")
          .setValue(this.plugin.settings.forkStyle)
          .onChange(async (value) => {
            this.plugin.settings.forkStyle = value as "line" | "circle";
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Link to notes")
      .setDesc(
        "Clicking a concept opens the note with its name (\"a file\" opens File.md). Clicking a " +
          "relation opens the note named by its sentence (\"A file =is an= object\" opens " +
          "\"A file is an object.md\"). Case is ignored. Concepts and relations without a note do nothing.",
      )
      .addToggle((t) =>
        t.setValue(this.plugin.settings.linkNotes).onChange(async (value) => {
          this.plugin.settings.linkNotes = value;
          await this.plugin.saveSettings();
        }),
      );
  }
}

/**
 * Zoom and pan for one rendered map. Ctrl/Cmd + wheel (or a trackpad pinch) zooms around the
 * pointer, dragging pans, double-click resets. A plain wheel still scrolls the note.
 */
class PanZoom {
  private scale = 1;
  private x = 0;
  private y = 0;
  private drag?: { id: number; startX: number; startY: number; x: number; y: number };
  private dragged = false;

  constructor(private viewport: HTMLElement, private target: SVGSVGElement) {
    target.style.transformOrigin = "0 0";

    viewport.addEventListener(
      "wheel",
      (evt) => {
        if (!evt.ctrlKey && !evt.metaKey) return;
        evt.preventDefault();
        this.zoomBy(Math.exp(-evt.deltaY * 0.01), evt.clientX, evt.clientY);
      },
      { passive: false },
    );

    viewport.addEventListener("pointerdown", (evt) => {
      if (evt.button !== 0) return;
      // Keep live preview from putting the cursor in the code block.
      evt.stopPropagation();
      this.dragged = false;
      this.drag = { id: evt.pointerId, startX: evt.clientX, startY: evt.clientY, x: this.x, y: this.y };
    });
    viewport.addEventListener("pointermove", (evt) => {
      const d = this.drag;
      if (!d || d.id !== evt.pointerId) return;
      const dx = evt.clientX - d.startX;
      const dy = evt.clientY - d.startY;
      if (!this.dragged && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!this.dragged) {
        this.dragged = true;
        viewport.setPointerCapture(evt.pointerId);
        viewport.addClass("is-panning");
      }
      this.x = d.x + dx;
      this.y = d.y + dy;
      this.apply();
    });
    const end = (evt: PointerEvent) => {
      if (this.drag?.id !== evt.pointerId) return;
      this.drag = undefined;
      viewport.removeClass("is-panning");
      if (viewport.hasPointerCapture(evt.pointerId)) viewport.releasePointerCapture(evt.pointerId);
    };
    viewport.addEventListener("pointerup", end);
    viewport.addEventListener("pointercancel", end);
    // Clicks inside the map belong to the map, not to the editor.
    viewport.addEventListener("mousedown", (evt) => evt.stopPropagation());
    viewport.addEventListener("click", (evt) => {
      evt.stopPropagation();
      if (this.dragged) evt.preventDefault();
    });
    viewport.addEventListener("dblclick", (evt) => {
      evt.preventDefault();
      evt.stopPropagation();
      this.reset();
    });
  }

  /** True when the press that produced the current click moved far enough to be a pan. */
  wasDrag(): boolean {
    return this.dragged;
  }

  /** Zoom by `factor` keeping the point under (clientX, clientY) still; default the centre. */
  zoomBy(factor: number, clientX?: number, clientY?: number) {
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.scale * factor));
    if (next === this.scale) return;
    const box = this.viewport.getBoundingClientRect();
    const px = clientX ?? box.left + box.width / 2;
    const py = clientY ?? box.top + box.height / 2;
    // The map's untransformed top-left corner, on screen.
    const rect = this.target.getBoundingClientRect();
    const left = rect.left - this.x;
    const top = rect.top - this.y;
    const ux = (px - left - this.x) / this.scale;
    const uy = (py - top - this.y) / this.scale;
    this.scale = next;
    this.x = px - left - next * ux;
    this.y = py - top - next * uy;
    this.apply();
  }

  reset() {
    this.scale = 1;
    this.x = 0;
    this.y = 0;
    this.apply();
  }

  private apply() {
    const moved = this.scale !== 1 || this.x !== 0 || this.y !== 0;
    this.target.style.transform = moved ? `translate(${this.x}px, ${this.y}px) scale(${this.scale})` : "";
    this.viewport.toggleClass("is-zoomed", moved);
  }
}
