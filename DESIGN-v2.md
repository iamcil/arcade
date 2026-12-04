# Monochrome Paper & Ink Design System & Architecture Guide

> **Purpose**: This document is a domain-agnostic, AI-ready design system and application architecture specification for building **web and desktop applications**. Feed this document into an AI coding assistant or engineering workflow as the authoritative visual and structural baseline so every future project preserves the exact same monochrome aesthetic, layout discipline, and clean engineering architecture.

---

## 0. Core Aesthetic Principles & AI Directives

When implementing any web or desktop application under this system, treat the following rules as non-negotiable:

1. **Monochrome Paper & Ink Aesthetic**:
   - **Light Mode** feels like crisp architectural paper (`#ffffff` canvas, `#fafafa` sidebar, `#171717` ink).
   - **Dark Mode** feels like matte carbon ink (`#0a0a0a` canvas, `#0f0f0f` sidebar, `#ffffff` / `#f5f5f5` ink).
   - **No decorative gradients, neon glows, or heavy drop shadows**. Define structure and hierarchy using **crisp `1px` hairline borders**, subtle surface luminance steps, and generous whitespace.
2. **Single Source of Truth via CSS Variables**:
   - All colors, typography scales, radii, and layout dimensions live in `src/index.css` under `:root` (Light Mode), `.dark` (Dark Mode), and Tailwind `@theme inline`.
   - **Never hardcode hex colors inside UI components.** Components must reference semantic tokens (e.g., `bg-surface`, `text-ink-strong`, `border-line`, `bg-accent`, `text-accent-fg`) so Light and Dark modes stay synchronized automatically.
3. **Single-Elevation Discipline**:
   - Avoid nesting bordered cards inside other bordered cards. Separate internal sections with whitespace (`24px`–`32px`) and subtle `1px` horizontal dividers (`--border-subtle`).
   - Do not use thick left accent stripes (`border-l-4`) or decorative status dots (`animate-pulse`) on static UI elements.
4. **Strict Icon & Metadata Restraint**:
   - Use **`lucide-react`** exclusively with a consistent thin stroke (`strokeWidth={1.75}` for standard UI icons).
   - Render static metadata (years, counts, categories, timestamps) as clean unboxed text separated by typographic separators (`·` or `/`) rather than colorful pill capsules. Reserve `StatusBadge` exclusively for compact monospace labels (`11px`) such as roles, states, or record IDs.
5. **Tabular Numerals Everywhere**:
   - Every counter, ratio, date, version string, metric, and keyboard shortcut uses `JetBrains Mono` (`font-mono`) paired with `tabular-nums` (`font-variant-numeric: tabular-nums`) so values align cleanly without horizontal jitter.

---

## 1. Visual Style & Theme Tokens

### Dual-Theme Wiring (`src/index.css`)

When using Tailwind CSS v4 (`@import "tailwindcss";`), explicitly bind class-based dark mode immediately below the import so toggling `.dark` on `<html>` overrides OS preferences cleanly:

```css
@import "tailwindcss";
@custom-variant dark (&:where(.dark, .dark *));
```

### Complete Color Token Reference

#### Surfaces & Backgrounds

| CSS Variable | Light Mode (`:root`) | Dark Mode (`.dark`) | Semantic Usage |
| --- | --- | --- | --- |
| `--bg-canvas` | `#ffffff` | `#0a0a0a` | Primary application viewport background |
| `--bg-sidebar` | `#fafafa` | `#0f0f0f` | Top window/app title bar and left navigation sidebar |
| `--bg-surface` | `#ffffff` | `#121212` | Cards, panels, modals, tables, and list containers |
| `--bg-subtle` | `#f5f5f5` | `#141414` | Inputs, preview placeholders, segmented control tracks |
| `--bg-subtle-soft` | `rgba(245, 245, 245, 0.8)` | `#141414` | Thumbnail/media grid boxes and detail hero banners |
| `--bg-faint` | `rgba(250, 250, 250, 0.5)` | `#0f0f0f` | Empty state containers, retry banners, collapsible metadata boxes |
| `--bg-muted` | `#f5f5f5` | `#181818` | Neutral alert banners and subtle filled chips |
| `--bg-hover` | `#f5f5f5` | `#1f1f1f` | Hover highlight on outline buttons and inactive sidebar links |
| `--bg-hover-strong` | `rgba(229, 229, 229, 0.7)` | `#1f1f1f` | Active sidebar item and top-right window control hover |
| `--bg-elevated` | `#ffffff` | `#242424` | Active tab button inside a segmented control track |
| `--bg-surface-glass` | `rgba(255, 255, 255, 0.95)` | `rgba(20, 20, 20, 0.95)` | Dropdown menus and floating overlay controls (`backdrop-blur`) |
| `--bg-banner-pill` | `rgba(255, 255, 255, 0.9)` | `rgba(10, 10, 10, 0.9)` | Floating overlay buttons ("Back") anchored over hero banners |
| `--bg-backdrop` | `rgba(0, 0, 0, 0.35)` | `rgba(0, 0, 0, 0.65)` | Blurred scrim behind open modals and mobile drawers |

#### Borders

| CSS Variable | Light Mode (`:root`) | Dark Mode (`.dark`) | Semantic Usage |
| --- | --- | --- | --- |
| `--border-default` | `#e5e5e5` | `#262626` | Standard `1px` borders around cards, inputs, sidebar, and buttons |
| `--border-subtle` | `rgba(229, 229, 229, 0.7)` | `rgba(38, 38, 38, 0.7)` | Soft horizontal dividers inside lists, modals, and card sections |
| `--border-strong` | `#d4d4d4` | `#404040` | Interactive card hover borders and `<kbd>` keybind badges |
| `--border-focus` | `#171717` | `#d4d4d4` | High-contrast outline when focusing inputs, textareas, or selects |

#### Typography Colors

| CSS Variable | Light Mode (`:root`) | Dark Mode (`.dark`) | Semantic Usage |
| --- | --- | --- | --- |
| `--text-strong` | `#171717` | `#ffffff` | Page headings (`h1`), section titles (`h2`), emphasized titles |
| `--text-primary` | `#171717` | `#f5f5f5` | Primary body copy, input values, active selections |
| `--text-secondary` | `#404040` | `#d4d4d4` | Descriptions, body prose, shortcut explanations, secondary buttons |
| `--text-muted` | `#525252` | `#a3a3a3` | Form labels, sidebar links, dropdown menu items |
| `--text-subtle` | `#737373` | `#a3a3a3` | Subtitles, timestamps, category descriptors, item counts |
| `--text-faint` | `#a3a3a3` | `#737373` | Input placeholders, micro-timestamps, metadata field keys |
| `--text-dim` | `#d4d4d4` | `#525252` | Empty placeholder icons inside avatar or preview frames |

#### Primary Accent & Semantic Danger Colors

| CSS Variable | Light Mode (`:root`) | Dark Mode (`.dark`) | Semantic Usage |
| --- | --- | --- | --- |
| `--accent-bg` | `#171717` | `#ffffff` | Primary CTA buttons, completed progress steps, active indicator bars |
| `--accent-hover` | `#262626` | `#e5e5e5` | Hover state for primary high-contrast monochrome actions |
| `--accent-fg` | `#ffffff` | `#0a0a0a` | Foreground text/icons rendered on `--accent-bg` |
| `--danger-bg` | `rgba(255, 241, 242, 0.9)` | `rgba(76, 5, 25, 0.45)` | Destructive/error alert banner background |
| `--danger-bg-soft` | `rgba(255, 241, 242, 0.65)` | `rgba(76, 5, 25, 0.3)` | Danger action buttons and destructive confirmation panels |
| `--danger-bg-hover` | `#ffe4e6` | `rgba(76, 5, 25, 0.6)` | Hover state for destructive buttons |
| `--danger-border` | `rgba(254, 205, 211, 0.8)` | `rgba(159, 18, 57, 0.6)` | `1px` rose border around error banners and delete confirmations |
| `--danger-text` | `#881337` | `#ffe4e6` | Primary text inside error banners and destructive prompts |
| `--danger-text-muted` | `#be123c` | `#fda4af` | Inline field validation error messages |
| `--danger-icon` | `#be123c` | `#fda4af` | Alert icon inside danger banners |

*Fixed-contrast media overlays:* Primary action buttons anchored directly on dark hero imagery or visual media remain crisp white (`#ffffff` background, `#0a0a0a` text), and active bookmark/favorite badges render pure white (`#ffffff`) inside a dark badge (`#171717` / `#181818`).

---

## 2. Typography & Font Architecture

### Font Pairing (2+1 Rule)

Load three Google Fonts in `index.html` along with an inline `<script>` in `<head>` that applies `.dark` from `localStorage` before first paint to prevent a white flash:

1. **`Plus Jakarta Sans`** (`--font-display`) — Headings, page titles, modal titles, and the application wordmark. Pair with `tracking-tight` on large sizes (`24px+`).
2. **`DM Sans`** (`--font-sans`) — Default UI body font for paragraphs, labels, buttons, inputs, and navigation links.
3. **`JetBrains Mono`** (`--font-mono`) — Numeric counters (`3 / 16`), scores (`8.5 / 10`), ISO dates, record IDs (`#2001`), app version badges (`v1.0.0`), and keyboard shortcut `<kbd>` tokens. Always combine with `tabular-nums`.

### Font Size Scale

| Token Class | CSS Variable | Size | Usage |
| --- | --- | --- | --- |
| `text-2xs` | `--font-size-2xs` | `11px` (`0.6875rem`) | Version labels, compact `StatusBadge` chips, `<kbd>` keys, metadata keys |
| `text-xs` | `--font-size-xs` | `12px` (`0.75rem`) | Form labels, small buttons, card kicker metadata, dropdown items |
| `text-sm` | `--font-size-sm` | `14px` (`0.875rem`) | Body copy, navigation links, search inputs, list rows |
| `text-base` | `--font-size-base` | `16px` (`1rem`) | Section headings inside cards/settings, primary metadata values |
| `text-lg` | `--font-size-lg` | `18px` (`1.125rem`) | Modal titles and major content sub-headings |
| `text-2xl` | `--font-size-2xl` | `24px` (`1.5rem`) | Mobile `<h1>` page titles and auth/onboarding headings |
| `text-3xl` | `--font-size-3xl` | `30px` (`1.875rem`) | Tablet/desktop `<h1>` page titles across primary views |
| `text-4xl` / `text-5xl` | `--font-size-4xl` / `5xl` | `36px` / `48px` | Full-bleed detail view hero headlines |

---

## 3. Spacing, Layout Geometry & Border Radii

### 4px Spatial Rhythm

| Token / Rule | Value | Usage |
| --- | --- | --- |
| `--titlebar-height` | `32px` (`2rem`) | Top desktop window bar / minimal web utility bar |
| `--sidebar-width` | `260px` (`16.25rem`) | Fixed desktop left navigation rail |
| `--space-page-x` | `24px` (`1.5rem`) | Standard page horizontal/vertical padding on compact viewports |
| `--space-page-x-lg` | `32px` (`2rem`) | Standard page padding on `sm:` / desktop viewports *(Detail views may go full-bleed)* |
| `--space-card` | `24px` (`1.5rem`) | Inner padding for cards, panels, and modals |
| `--space-section` | `32px` (`2rem`) | Vertical rhythm (`space-y-8`) between major page sections |

### Centered Reading & Container Widths

- **Catalog / Grid / Dashboard views**: `max-w-6xl` (`1152px`)
- **Management / Data Table views**: `max-w-5xl` (`1024px`)
- **Focused Reading / Settings / Profile / Keybinds views**: `max-w-3xl` (`768px`)

### Border Radius Scale

| CSS Variable | Size | Usage |
| --- | --- | --- |
| `--radius-xs` | `4px` (`0.25rem`) | Compact inline icon badges inside dense lists |
| `--radius-sm` | `6px` (`0.375rem`) | `StatusBadge` chips, `<kbd>` shortcut keys, corner overlay badges |
| `--radius-md` | `8px` (`0.5rem`) | Sidebar nav links, `sm` buttons, dropdown options, grid step buttons |
| `--radius-lg` | `12px` (`0.75rem`) | Default buttons, search bars, inputs, dropdown menus, entity cards |
| `--radius-xl` | `16px` (`1rem`) | Modals, settings/profile panels, KPI stat cards, empty state boxes |
| `rounded-none` | `0px` | Flush top-right window controls (Minimize, Maximize, Close) |

---

## 4. Application Shell & Responsive Navigation (Web & Desktop)

Applications use a **locked viewport desktop frame** (`h-screen w-screen overflow-hidden flex flex-col`). The outer frame never scrolls; only the `<main>` content viewport scrolls independently.

```
+-----------------------------------------------------------------------+
| v1.0.0                           TitleBar (32px)       [_]  [□]  [X]  |
+------------------+----------------------------------------------------+
| App Name         | (Mobile TopBar — visible below lg breakpoint)      |
+------------------+----------------------------------------------------+
|                  |                                                    |
|  Primary View 1  |                                                    |
|  Primary View 2  |              Main Content Area                     |
|  Primary View 3  |         (scrolls independently inside)             |
|                  |                                                    |
|                  |                                                    |
| ---------------- |                                                    |
|  Keybinds        |                                                    |
|  Settings        |                                                    |
|  Secondary/Auth  |                                                    |
+------------------+----------------------------------------------------+
   Sidebar (260px)
```

### Shell Components

1. **UI Zoom Wrapper**: Wraps the shell so `Ctrl/Cmd + +`, `Ctrl/Cmd + -`, `Ctrl/Cmd + 0`, or Settings controls scale the interface cleanly (`0.7x` to `1.8x`) while preserving viewport locking.
2. **Top Title Bar (`32px`)**:
   - **Desktop apps (Tauri / Electron)**: Shows subtle version metadata (`v1.0.0`) on the left, draggable window region in the center, and flush `rounded-none` Minimize / Maximize / Close controls on the right.
   - **Web apps**: Retains the exact `32px` bar with version metadata on the left and a browser fullscreen toggle (plus optional quick theme switch or minimal utility action) on the right, preserving identical visual proportions.
3. **Left Sidebar (`260px` on desktop, slide-over drawer on mobile)**:
   - **Brand Header (`56px` height)**: Single crisp wordmark in `Plus Jakarta Sans` (`font-display`), separated by a `1px` bottom border (`--border-default`).
   - **Primary Navigation**: Clean `rounded-md` links with icon (`16px`, `strokeWidth={1.75}`), concise single-line label, and optional right-aligned tabular count.
   - **Pinned Footer**: Separated by a `1px` top border (`--border-default`), reserved for utility views (`Keybinds`, `Settings`) and session/export actions (`Log Out` or `Export`).
4. **Responsive Mobile TopBar**: Shown only below `lg` (`1024px`) with a menu button that opens the Sidebar as a slide-over drawer over `--bg-backdrop`.
5. **Role-Adaptive Navigation (When Auth Is Present)**:
   - **Standard User Role**: Personal workspace views (`Home`, `Browse`/`Catalog`, `Profile`/`Saved`) + utility footer.
   - **Admin / Operator Role**: System overview KPIs (`Home`), read-only inspection (`Browse`), and management consoles (`User Management`, `Record Management`) + utility footer.

---

## 5. Core UI Component Specifications

Build reusable primitives once under `src/components/ui/` so every view inherits uniform borders, focus states, and monochrome contrast:

| Component | Visual & Structural Specification | Intended Usage |
| --- | --- | --- |
| **`Button`** | Rounded (`12px` default, `8px` compact), `whitespace-nowrap shrink-0`, 4 variants: `primary` (`--accent-bg` / `--accent-fg`), `secondary` (`--bg-surface` + `--border-default`), `outline` (transparent + `--border-default`, `--bg-hover`), `danger` (`--danger-bg-soft` + `--danger-border`). | All text actions across forms, toolbars, and modals. |
| **`IconButton`** | Square icon-only control (`24px` to `36px`) in `outline`, `surface`, `ghost`, or `solid` styles. | Close (`X`) buttons, `+`/`-` steppers, row delete icons, slider chevrons. |
| **`Modal`** | Centered card (`max-w-lg` or `max-w-2xl`, `rounded-xl`, `p-6`) over blurred `--bg-backdrop`. Header has title, optional subtitle, and `X` `IconButton`; dismisses on `Esc` or backdrop click. | Create/edit dialogs, confirmations, and detail inspectors. |
| **`HorizontalSlider`** | Horizontal scroll track with hidden scrollbars and external `36px` left/right chevron `IconButton`s (`-left-11` / `-right-11`) that appear dynamically only when horizontal overflow exists. | Featured carousels, saved collections, or related items. |
| **`EntityCard`** | Structured vertical or landscape card (`rounded-lg` preview frame in `--bg-subtle-soft`), 1-line unboxed kicker metadata above title (`·` separator), optional hover progress/bookmark controls. Paired with a matching `SkeletonGrid` for loading states. | Catalog grids, project directories, dashboards, and saved lists. |
| **`StatusBadge`** | Compact `11px` monospace label (`font-mono tabular-nums`), available in `plain` muted text or `bordered` (`--bg-muted` + `--border-default`) variants. | Roles (`Admin` / `User`), workflow states, `#id` tags, and version flags. |
| **`SearchInput`** | Full-width input (`rounded-lg`, `--bg-subtle` or `--bg-surface`, `--border-default`, `--border-focus` on focus) with left search icon, right clear (`X`) button, and `data-search-input="true"` for global `/` shortcut focusing. | Filtering catalogs, tables, settings, or documentation. |
| **`AlertBanner`** | Rounded container (`rounded-xl`) supporting three modes: `neutral` (`--bg-muted`), `danger` (`--danger-bg` + `--danger-border` + alert icon), and `retry` (`--bg-faint` + inline `Retry` button). | Validation errors, destructive warnings, and network recovery. |
| **`SelectDropdown`** | Custom monochrome listbox (`role="listbox"`) with `--bg-surface-glass` + `backdrop-blur`, checkmark on active option, outside-click dismissal, and `Esc` support. | Filter bars, sort controls, status pickers, and category selectors. |

---

## 6. Keyboard Shortcuts & Accessibility Baseline

- **Global Search Focus (`/`)**: Pressing `/` outside text inputs focuses the nearest `[data-search-input="true"]` field.
- **Universal Dismissal (`Esc`)**: Closes the topmost open `Modal`, `SelectDropdown`, or mobile `Sidebar` drawer.
- **Interface Zoom (`Ctrl/Cmd + +`, `Ctrl/Cmd + -`, `Ctrl/Cmd + 0`)**: Scales the shell (`0.7x`–`1.8x`) and persists the zoom factor in `localStorage`.
- **Focus Visibility**: Every interactive control uses clear `:focus-visible` outlines (`--border-focus`) and meets WCAG AA contrast (`>= 4.5:1` for body text, `>= 3:1` for large text and UI borders).
- **Reduced Motion**: Transitions settle within `100ms`–`200ms` using compositor properties (`transform`, `opacity`) and respect `@media (prefers-reduced-motion: reduce)`.

---

## 7. Data, State & Persistence Blueprint

Keep application architectures cleanly decoupled regardless of backend stack (REST/Express, Tauri IPC, SQLite, Postgres, or client-only IndexedDB):

1. **Canonical Domain Entities vs. User-Scoped State**:
   - **Shared / Canonical Entities** (e.g., catalog items, templates, products, documents): Read by all authorized views; mutated only by authorized owners/admins.
   - **User-Scoped Records** (e.g., progress, saved states, notes, personal ratings): Linked by `(user_id, entity_id)` so shared catalog updates never overwrite personal state.
   - **Activity / Audit Logs**: Optional chronological records toggled via user preferences in `Settings`.
2. **Visual Preferences vs. Domain Data**:
   - Store **only visual UI preferences** (`<app>_theme`, `<app>_app_zoom`) in `localStorage`.
   - Never store sensitive credentials or authoritative domain datasets in `localStorage`; manage session tokens in memory or secure `HttpOnly` cookies backed by a database.
3. **Thin API Boundary (`src/lib/api.ts`)**:
   - Components emit intent callbacks (`onSave`, `onDelete`, `onFilter`); top-level containers/hooks call typed functions in `src/lib/api.ts` and update normalized state cleanly.

---

## 8. Implementation Order for New Projects

When bootstrapping a brand-new web or desktop app with this system, build in this exact order:

1. **Fonts & Pre-Paint Theme (`index.html` + `src/index.css`)**:
   - Load `Plus Jakarta Sans`, `DM Sans`, and `JetBrains Mono` in `index.html`, add the synchronous `.dark` head script, and declare `@custom-variant dark`, `:root`, `.dark`, and `@theme inline` tokens in `src/index.css`.
2. **Domain Types & Constants (`src/types/*` + `src/lib/constants.ts`)**:
   - Define core interfaces, navigation items, filter options, and keyboard shortcuts before writing views.
3. **App Shell (`TitleBar`, `Sidebar`, `TopBar`, `AppShell`)**:
   - Lock the viewport (`h-screen w-screen overflow-hidden flex flex-col`) with the `32px` top bar, `260px` sidebar, UI zoom wrapper, and independently scrolling `<main>`.
4. **Core UI Primitives (`src/components/ui/*`)**:
   - Implement `Button`, `IconButton`, `Modal`, `SearchInput`, `StatusBadge`, `AlertBanner`, `HorizontalSlider`, `SelectDropdown`, and `EntityCard` using semantic CSS tokens only.
5. **State & Persistence Layer (`src/lib/storage.ts`, `src/lib/api.ts`, backend routes/IPC)**:
   - Wire `localStorage` for theme/zoom only and connect typed API/IPC helpers for persistent domain data.
6. **Views & Polish (`Home`, `Browse`, `Detail`, `Settings`, `Keybinds`, plus Auth/Admin if needed)**:
   - Compose every screen from shared primitives and verify every surface, border, and contrast ratio in **both Light Mode and Dark Mode**.
