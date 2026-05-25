# كُشُوف || Koshoof — Design System & Frontend Documentation

This document outlines the design tokens, visual rules, core UI components, and implementation guidelines for the **كُشُوف || Koshoof** frontend.

---

## 🎨 Color Identity

كُشُوف || Koshoof features a clean, high-contrast, light-mode aesthetic dominated by white and off-white surfaces, complemented by a vibrant green accent scale representing growth and attendance success.

### 1. Neutral Palette

Used for layout backgrounds, borders, cards, and text hierarchy.

| Token | CSS Variable | Hex Code | Purpose / Usage |
| :--- | :--- | :--- | :--- |
| **Canvas Background** | `--color-bg` | `#FFFFFF` | Core window/page background color |
| **Surface 1** | `--color-surface` | `#F8F9FA` | Sidebar headers, tables header, and secondary sections |
| **Surface 2** | `--color-surface-2` | `#F1F5F9` | Secondary cards, subtle container backdrops |
| **Border** | `--color-border` | `#E5E7EB` | Dividers, card borders, and input strokes |
| **Text Primary** | `--color-text` | `#111827` | High-contrast headers, paragraph text, and input content |
| **Text Muted** | `--color-text-muted` | `#6B7280` | Labels, hints, placeholders, and deactivated states |

### 2. Accent Green Palette

The primary brand identifier, used for actions, highlighted states, and branding tokens.

| Hue Token | CSS Variable | Hex Code | Visual Sample / Usage |
| :--- | :--- | :--- | :--- |
| **Accent 50** | `--accent-50` | `#F0FDF4` | Hover states on lists/links, successful alerts backdrop |
| **Accent 100** | `--accent-100` | `#DCFCE7` | Positive badges/pills backdrop |
| **Accent 200** | `--accent-200` | `#BBF7D0` | Dynamic stats icons backdrop, active states |
| **Accent 300** | `--accent-300` | `#86EFAC` | Subtle borders, light-green fills |
| **Accent 400** | `--accent-400` | `#4ADE80` | Soft highlight highlights |
| **Accent 500** | `--accent-500` | `#22C55E` | Brand color: primary buttons, success switches, base indicators |
| **Accent 600** | `--accent-600` | `#16A34A` | Hover states for primary buttons, active links |
| **Accent 700** | `--accent-700` | `#15803D` | Dark text on green background, headers inside badges |

### 3. Semantic / Feedback Statuses

Used for validations, flash messages, and dashboard metrics.

*   🔴 **Error**: `--color-error` (`#EF4444`) — Failure states, error alerts, boundary flags.
*   🟡 **Warning**: `--color-warning` (`#F59E0B`) — High fraud risk, pending alerts.
*   🟢 **Success**: `--color-success` (`#22C55E`) — Successful attendance check-in, saved settings.
*   🔵 **Info**: `--color-info` (`#3B82F6`) — Informational highlights, general tooltips.

---

## ✍️ Typography

The typography is optimized for legibility and aesthetic balance under Right-to-Left (RTL) Arabic scripting rules.

*   **Primary Font Family**: `'IBM Plex Sans Arabic'`, `'IBM Plex Sans'`, `system-ui`, `sans-serif`. Loaded locally via `@fontsource` to work offline.

### Responsive Fluid Type Hierarchy

Font sizes scale smoothly between screen widths using CSS `clamp()` bounds:

| Token | Size Range (Fluid CSS) | Usage |
| :--- | :--- | :--- |
| `--font-xs` | `clamp(0.65rem, 1vw, 0.75rem)` | Captions, hints, badges text |
| `--font-sm` | `clamp(0.75rem, 1.2vw, 0.875rem)` | Table headers, secondary links, labels |
| `--font-base` | `clamp(0.875rem, 1.5vw, 1rem)` | Regular body text, inputs |
| `--font-lg` | `clamp(1rem, 2vw, 1.125rem)` | Section headers, card titles |
| `--font-xl` | `clamp(1.125rem, 2.5vw, 1.5rem)` | Page titles, summary values |
| `--font-2xl` | `clamp(1.5rem, 3vw, 2rem)` | Metric highlights, modal headings |
| `--font-3xl` | `clamp(2rem, 4vw, 2.5rem)` | Hero/Landing display text |

---

## 📏 Layout & Spacing

Fluid gaps ensure layouts maintain optimal whitespace ratios across all screen sizes.

*   `--gap-xs` : `clamp(0.25rem, 0.5vw, 0.5rem)`
*   `--gap-sm` : `clamp(0.5rem, 1vw, 1rem)`
*   `--gap-md` : `clamp(1rem, 2vw, 1.5rem)`
*   `--gap-lg` : `clamp(1.5rem, 3vw, 2.5rem)`
*   `--gap-xl` : `clamp(2rem, 4vw, 3.5rem)`

---

## 🗂️ Reusable UI Components (CSS Classes)

All visual elements are styled natively in `src/index.css`. The key classes are:

### 1. Cards (`.card` & `.stat-card`)
*   **`.card`**: Standard container with `--radius-md` (8px), a light border, and a subtle drop shadow (`--shadow-sm`).
*   **`.stat-card`**: A premium dashboard metric container featuring a green left-accent border (`--accent-500`) and a shadow hover lift elevation (`--shadow-md`).

### 2. Buttons (`.btn`)
All buttons feature standard padding, rounded corners, and a transition period of `150ms`.
*   **`.btn-primary`**: Accent green background (`--accent-500`) with white text.
*   **`.btn-secondary`**: White background with green borders (`--accent-500`) and text.
*   **`.btn-danger`**: Red background (`#EF4444`) with white text.
*   **`.btn-ghost`**: Transparent background with muted text; turns solid on hover.
*   **`.btn-icon`**: Fully rounded compact padding for housing action icons.

### 3. Badges (`.badge`)
Pill-shaped indicator tags with a full border-radius (`--radius-full`) and medium weight font, including:
*   **`.badge-green`**: Active/Approved (Success)
*   **`.badge-red`**: Inactive/Absent/Denied (Error)
*   **`.badge-yellow`**: Late/Pending (Warning)
*   **`.badge-blue`**: Excused (Info)

### 4. Tables
Structured elements wrapped in a `.table-wrapper` for clean horizontal scroll handling on mobile viewports.
*   `th` text matches `--color-text-muted` in uppercase format.
*   `tr` elements feature a smooth green tint hover backdrop transition (`--accent-50`).

---

## ⚡ Interactive Utilities & Feedback

### 1. Eastern Arabic Numerals (RTL Alignment)
To maintain alignment in Arabic layout views, numbers are formatted to Eastern numerals using `utils/format.ts`:
```typescript
// Converts "12" to "١٢"
export const formatNumber = (num: number | string): string => {
  const arabicNumbers = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).replace(/[0-9]/g, (w) => arabicNumbers[parseInt(w)]);
};
```

---

## 🔘 Component States

For every interactive component, specific states are styled in `src/index.css` to ensure accessible feedback.

### Buttons (`.btn`)
*   **Idle**: Standard padding, rounded corners (`--radius-md`), and a transition period of `150ms`.
*   **Hover**: Enhanced contrast (e.g. `.btn-primary:hover` shifts to `--accent-600`).
*   **Active/Focus**: Focus styling typically handled by the browser default or internal focus rings.
*   **Disabled**: Opacity reduced to `0.5` and cursor changed to `not-allowed` (`.btn:disabled`).

### Sidebar Navigation (`.nav-item`)
*   **Idle**: Transparent background, muted text (`--color-text-muted`), flex layout.
*   **Hover**: Background shifts to `--accent-50`, text becomes `--accent-700`.
*   **Active (`.nav-item.active`)**: Bold font (`600`), and a 3px left border (via `::before` pseudo-element with `inset-inline-start: 0`) colored `--accent-500` with `border-radius: 0 2px 2px 0` for RTL.

### Table Rows (`tr`)
*   **Hover**: Rows tint to `--accent-50`.
*   **Modified State (`.row-modified`)**: Background changes to `rgba(34, 197, 94, 0.03)` with a pulsing indicator dot (`content: '•'`) via `::after` on the first cell.

### Select Triggers (`.ag-select-trigger`)
*   **Idle**: White background, border `#d1d5db`, border-radius `--radius-md`.
*   **Hover**: Border deepens to `#9ca3af`.
*   **Focus / Expanded**: Border switches to `--accent-500` with a 3px green glow shadow (`rgba(0, 166, 0, 0.15)`).

---

## 📝 Form/Input System

Inputs are styled consistently for data entry across the application.

*   **`.form-group`**: Standard vertical stacking container for label and input.
*   **`.form-label`**: Small, medium-weight text styling (`--font-sm`, `500`).
*   **`.form-input`**: Standard input field with padding, `--radius-md`, and a clean `--color-border` stroke. Focus states receive an `--accent-500` border and `box-shadow` glow.
*   **`.form-input.error`**: Input border turns red (`--color-error`).
*   **`.form-error`**: Red helper text (`--color-error`) rendered below the input.
*   **`.form-hint`**: Muted text (`--color-text-muted`) used for helper instructions.
*   **Custom Select (`Select.tsx`)**: Replaces native selects to support search filtering and proper RTL dropdown menu alignments using fixed positioning (`.ag-select-menu-fixed`).

---

## 💬 Feedback/Overlay Components

### Modals (`.modal-backdrop` & `.modal-content`)
*   **Backdrop**: Uses a dark transparent overlay (`rgba(17, 24, 39, 0.4)`) with a `fadeIn` animation.
*   **Content Container**: Max-width of 500px (often overridden inline for larger forms), background `--color-bg`, rounded heavily (`--radius-xl`), elevated via `--shadow-lg`, and animates with a 300ms `slideInUp` effect.

### Drawers (`.drawer-backdrop` & `.drawer`)
*   Not implemented globally inside `index.css`. Drawer/Sidebar mechanics are handled inline or via mobile toggles on `.sidebar`.

### Toast Notifications
*   The `.toast-error` class exists (featuring a 4px `border-inline-start` colored `--color-error` and an animation `slideInToast`).
*   *Note: While toast CSS exists, most standard error/success displays are wrapped in basic elements with `.notice-err` or `.notice-success` class names inside React pages (inheriting default DOM behavior without dedicated CSS rules).*

### Empty States (`.empty-state`)
*   Used for empty tables or lists. Centers content with `--gap-xl` padding, utilizing muted text colors and a centered SVG icon colored `--color-border`.

---

## 📐 Navigation/Layout Components

*   **`.app-shell`**: The foundational flex container maintaining a minimum height of `100vh` and dark background (`#111827`) behind the main content area.
*   **`.sidebar`**: Fixed-width navigation (clamped `200px` to `260px`).
*   **`.sidebar.collapsed`**: Reduces sidebar to `60px` by hiding `.nav-label` via opacity and width `0`.
*   **`.sidebar.mobile-open`**: Transforms translation to `0` for mobile off-canvas visibility.
*   **`.mobile-backdrop`**: `rgba(0,0,0,0.5)` overlay appearing under the open sidebar on mobile.
*   **`.page-content`**: The main white container holding dynamic page routes. It features `--radius-lg` and responsive padding.
*   **`.two-col` & `.stat-grid`**: Fluid grid definitions using `repeat(auto-fit, minmax(...))` to adapt continuously without fixed media query jumps.

---

## 🌍 RTL/Arabic Rules

The application is explicitly built for Right-to-Left (RTL) reading patterns.

*   **HTML Dir Attribute**: `document.documentElement.dir = 'rtl'` is enforced via `LangProvider`.
*   **Logical Properties**: CSS rules heavily rely on logical properties like `inset-inline-start`, `padding-inline`, and `border-inline-start` instead of static left/right values.
*   **Font Family**: Overridden globally to use `IBM Plex Sans Arabic`.
*   **Bi-directional Menus**: Elements like `Select.tsx` dynamically check `isRTL` to align text (`text-align: right`) and set explicit `direction: rtl` on the input box.
*   **Number Localization**: Numbers are mapped from Latin (`0-9`) to Eastern Arabic (`٠-٩`) numerals via `formatNumber` utility.

---

## 🎭 Motion & Animations

All transitions prioritize smoothness and speed.

*   **Variables**: `--transition` (150ms ease) and `--transition-md` (200ms ease) handle standard hover effects.
*   **Keyframes**:
    *   `fadeIn`: Opacity 0 to 1.
    *   `slideUp`: TranslateY 20px to 0 with opacity fade.
    *   `slideInUp`: Similar to `slideUp` but tailored for modals.
    *   `slideIn`: TranslateX 100% to 0 (flips to -100% to 0 under `[dir="rtl"]`).
    *   `pulse`: Opacity oscillation between 1 and 0.5.
    *   `pulse-dot`: Used for the `.row-modified` indicator dots.
    *   `spin`: 360deg rotation used in the `.spinner` class.

---

## 🎯 Iconography

The project standardizes on **Lucide React** (`lucide-react`) for consistent line-style SVG icons.
*   Icons placed inside `.nav-item` automatically inherit `flex-shrink: 0`.
*   `empty-state svg` receives auto margins for centering and assumes a muted `--color-border` tint.
*   Icons inside buttons (`.btn-icon`) receive dedicated padding and hover states.

---

## 📱 Responsive Breakpoints

While the layout heavily relies on fluid bounds (`clamp()` and `auto-fit` grids), specific media queries handle absolute breaks:

*   **`@media (max-width: 480px)`**: Triggers mobile stacking (e.g. `.page-header` switches to column, `.stat-grid` forces `1fr 1fr`).
*   **`@media (max-width: 768px)`**: Converts `.sidebar` into an off-canvas mobile menu, reduces structural padding gaps, and stacks dual columns.
*   **`@media (min-width: 1024px)`**: Expands custom grid configurations like `.lg:grid-cols-3` and `.lg:col-span-2` for wider dashboard layouts.

---

## ✅ Do's and Don'ts

To maintain architectural integrity when editing the UI:

*   **DO** use fluid spacing variables (`var(--gap-md)`) instead of hardcoded pixel padding.
*   **DO** use logical CSS properties (`inset-inline-start`, `margin-inline`) to support bi-directional alignment gracefully.
*   **DO** wrap forms and dialogs in standard utility classes (`.form-group`, `.modal-backdrop`).
*   **DON'T** write new Tailwind classes in the markup. Although a `tailwind.config.ts` exists, Tailwind CSS is not included in the dependencies. All styling is natively handled via `index.css`.
*   **DON'T** use transparency/blur for structural containers (glass-morphism). Stick to the solid `--color-bg` and `--color-surface` tokens.
*   **DON'T** invent missing utility classes. If standard error rendering is needed, fallback to standard `<div className="notice-err">` structures.

---

## 🛠️ Developer Guide

### Rendering a Card
```tsx
<div className="card" style={{ padding: 'var(--gap-lg)' }}>
  <h3>Section Title</h3>
  <p className="form-hint">Muted description text.</p>
</div>
```

### Implementing Custom Selects
Always use the custom `<Select />` component instead of native `<select>` tags to ensure proper RTL dropdown placement and search capabilities.
```tsx
import Select from '../components/ui/Select';

<Select
  searchable
  options={[{ value: '1', label: 'Option 1' }]}
  value={val}
  onChange={setVal}
  placeholder="بحث..."
/>
```

### Formatting Numbers
Always wrap numerical outputs that reach the UI in `formatNumber()` to localize to Eastern Arabic numerals.
```tsx
import { formatNumber } from '../utils/format';

<span>{formatNumber(studentCount)} طالب</span>
```
