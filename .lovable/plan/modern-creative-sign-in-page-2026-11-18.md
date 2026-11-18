# Modern, creative sign-in page

## Concept: "Live portfolio" sign-in
A dark, full-bleed CAMG-branded screen where the brand hexagon becomes the visual idea, with the sign-in form floating on top as a frosted glass card.

## What you'll see
1. **Animated hexagon field (background)**
   - A honeycomb of thin-outlined hexagons (echoing the CAMG logo) across a near-black canvas.
   - A few hexagons softly pulse CAMG green at random, like portfolio activity lighting up.
   - A slow green glow follows the mouse cursor across the grid.
2. **Left side: story**
   - CAMG logo on a small white chip, then a large bold headline: "Every tort. Every model. One clear line to **MOIC**." with "MOIC" in green.
   - A small animated preview card underneath: a mini line chart drawing itself plus three ticking labels (Library · Models · Publishing) to hint at what the app does. Purely decorative, no real figures.
3. **Right side: frosted glass sign-in card**
   - Translucent dark card with a thin green gradient border, rounded corners and soft shadow.
   - Password / Magic link switcher as a sliding pill.
   - Inputs with icons (mail, lock), show/hide password eye, green glowing focus ring.
   - Full-width green "Sign in" button with an arrow that slides on hover and a spinner while signing in.
   - Demo accounts become clickable chips: one click fills the email.
4. **Motion**
   - Staggered fade-up entrance for headline, preview card and form.
   - Respects "reduce motion" settings (animations turn off).
5. **Mobile**: background stays, story collapses to logo + headline, card takes full width.

Same look is applied to the other entry screens (forgot password, reset password, MFA, invitation) since they share the same layout, so they stay consistent.

## Technical notes
- Rewrite `AuthLayout.tsx` (dark full-bleed shell, hex SVG pattern + canvas-free CSS animations, pointer-tracked radial glow via CSS variable) and restyle `login.tsx` form; no auth logic changes.
- New tokens in `src/styles.css` (glass surface, glow gradient, keyframes `hex-pulse`, `fade-up`, `draw-line`); no hardcoded colors in components.
- `prefers-reduced-motion` disables animations. Verify via screenshots desktop + mobile, and that demo sign-in still works.
