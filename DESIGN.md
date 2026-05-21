# AIMS (Asset & Inventory Management System) - UI/UX Design Specification

This document provides the foundational design language, aesthetic guidelines, and structural requirements for generating the modern GUI/UX of the AIMS portal using Google Stitch, inspired by the Bauhaus movement.

## 1. Core Aesthetic & Theme

* **Vibe**: Structural, Functional, Bold, Minimalist, and Geometric.
* **Style**: Bauhaus / Neo-brutalism. Flat design with stark contrasts and primary colors.
* **Impression**: Users should feel the efficiency and structural clarity of the interface. Form strictly follows function.

## 2. Color Palette

* **Backgrounds**:
  * Main: Canvas White (`#F4F4F0`) or Stark White (`#FFFFFF`).
  * Surfaces/Cards: Pure White (`#FFFFFF`) or pale gray (`#EAEAEA`) with stark black borders.
* **Brand/Primary Colors (Bauhaus Palette)**:
  * Primary Red: (`#E03C31`) - Used for critical actions, alerts, and focal points.
  * Primary Blue: (`#005A9C`) - Used for primary actions, active navigation, and stable elements.
  * Primary Yellow: (`#F2C75C`) - Used for highlights, warnings, and accents.
* **Semantic Colors**:
  * Success/Available: Strong Blue or distinct Green (`#228B22`) if necessary for clarity.
  * Warning/Maintenance: Bauhaus Yellow (`#F2C75C`).
  * Error/Critical: Bauhaus Red (`#E03C31`).
* **Typography & Structural Colors**:
  * Primary Text & Borders: Stark Black (`#111111`).
  * Secondary Text: Dark Gray (`#555555`).

## 3. Typography

* **Headings & Display**: `Futura`, `Helvetica`, or `Inter` (Google Font) - bold, geometric, unornamented.
* **Body & UI Elements**: `Inter` or `Roboto` - highly legible, stark, and perfectly aligned.

## 4. Visual Effects & Geometry

* **Geometry**: Emphasize basic shapes (rectangles, perfect circles, straight lines).
* **Shadows**: Hard, solid shadows rather than soft blurred ones.
  * Standard Shadow: `4px 4px 0px 0px #111111` (Classic neo-brutalist shadow).
  * Hover Shadow: `8px 8px 0px 0px #111111` and translate element up and left.
* **Borders**: Stark, prominent borders. `2px solid #111111` to define all cards, buttons, and inputs.
* **Border Radius**: Sharp edges (`0px`) to emphasize structural geometry, or perfect pills for specific badges.

## 5. Layout & Structure

* **Sidebar (Left)**:
  * Solid block of color (e.g., Bauhaus Blue or Stark White) separated by a thick black border.
  * Links are structural blocks that turn Yellow or Red on hover/active state.
  * Contains a bold, typographic "AIMS" logo at the top.
* **Main Content Area (Right)**:
  * Grid-based layout with strict alignment.
  * Dashboard features a masonry or strict grid of statistical cards.
* **Auth/Login Page**:
  * Centered, bold card with thick borders and a hard drop shadow.
  * Asymmetrical background using large, abstract geometric shapes (a red circle, a blue square, a yellow triangle) that slowly rotate or shift.

## 6. Components & Micro-interactions

* **Buttons**:
  * Solid primary colors (Red, Blue, or Yellow) with black text or white text depending on contrast.
  * Hover states: Translate up and left (`translate(-4px, -4px)`), increasing the hard black shadow to maintain the footprint.
* **Inputs & Forms**:
  * White background, 2px black border, sharp corners.
  * On focus: The border thickens or changes to Bauhaus Blue, and a hard shadow appears.
* **Data Tables**:
  * Distinct, thick grid lines separating rows and columns.
  * Hovering over a row changes its background to a light primary color (e.g., light yellow).
* **Status Badges**:
  * Sharp rectangular blocks.
  * High contrast text on solid primary color backgrounds.

## 7. Animations

* **Page Loads**: Snappy, linear transitions. Elements slide into place precisely on a grid.
* **Background**: Slow movement of abstract geometric shapes (circles, squares, lines).
* **State Changes**: Immediate or very fast linear transitions (`0.1s linear`) reflecting mechanical efficiency.

## 8. Development Notes

* Ensure extremely high contrast ratios as per Bauhaus functionality.
* Use CSS Grid extensively to maintain perfect alignment and structure.
* Design must be fully responsive, breaking down the grid into rigid vertical stacks on tablet/mobile screens.
