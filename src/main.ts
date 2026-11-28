import { MarkdownView, Notice, Plugin, PluginSettingTab, Setting, App } from "obsidian";
import { render, themeNames, ConceptMapSyntaxError, type Direction, type Theme } from "concept-mapper";

interface ConceptMapperSettings {
  /** "obsidian" follows the vault's colours; anything else is a concept-mapper theme. */
  theme: string;
  direction: Direction;
  forkStyle: "line" | "circle";
}

const DEFAULT_SETTINGS: ConceptMapperSettings = {
  theme: "obsidian",
  direction: "LR",
  forkStyle: "line",
};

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
    nodeRadius: 4,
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
    for (const lang of LANGUAGES) {
      this.registerMarkdownCodeBlockProcessor(lang, (source, el) => this.renderBlock(source, el));
    }
  }

  private svgFor(source: string, forExport: boolean): string {
    const { theme, direction, forkStyle } = this.settings;
    const isObsidian = theme === "obsidian";
    return render(source, {
      theme: isObsidian ? obsidianTheme(forExport) : theme,
      themeVariables: { forkStyle },
      direction,
      id: `concept-map-${++mapCounter}`,
      responsive: !forExport,
    });
  }

  private renderBlock(source: string, el: HTMLElement) {
    const container = el.createDiv({ cls: "concept-mapper" });
    try {
      container.innerHTML = this.svgFor(source, false);
    } catch (e) {
      container.addClass("concept-mapper-error");
      const pre = container.createEl("pre");
      pre.setText(
        e instanceof ConceptMapSyntaxError
          ? `Concept map syntax error\n${e.message}`
          : `Concept map error: ${(e as Error).message}`,
      );
      return;
    }

    const copy = container.createEl("button", {
      cls: "concept-mapper-copy clickable-icon",
      text: "Copy SVG",
      attr: { "aria-label": "Copy concept map as SVG" },
    });
    copy.addEventListener("click", async (evt) => {
      evt.preventDefault();
      evt.stopPropagation();
      try {
        await navigator.clipboard.writeText(this.svgFor(source, true));
        new Notice("Concept map copied as SVG");
      } catch (e) {
        new Notice(`Could not copy: ${(e as Error).message}`);
      }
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
  }
}
