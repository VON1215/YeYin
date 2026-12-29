import { curves } from '@kit.ArkUI';
import {
  SETTINGS_ACCORDION_MS,
  SETTINGS_ACCORDION_OFFSET,
  SETTINGS_DIALOG_MS,
  SETTINGS_PANEL_MS,
  SETTINGS_REVEAL_MS,
  READER_TOOLBAR_MS,
  READER_TOOLBAR_OFFSET,
  DIRECTORY_MENU_MS,
  DIRECTORY_MENU_SCALE
} from '../service/SettingsMotion';

// Native Navigation owns its physical spring. Local transforms use the public
// ArkUI spring while opacity remains a monotonic fade, including scrims.
export function popupSpringCurve(): curves.ICurve {
  return curves.springMotion(0.30, 0.80, 0.05);
}

// A docked panel cannot overshoot and uncover its physical bottom edge.
export function dockedPopupSpringCurve(): curves.ICurve {
  return curves.springMotion(0.30, 1.0, 0.05);
}

function springTransform(effect: TransitionEffect, fadeMs: number): TransitionEffect {
  return effect.animation({ curve: popupSpringCurve() })
    .combine(TransitionEffect.OPACITY.animation({ duration: fadeMs, curve: Curve.FastOutSlowIn }));
}

function slide(edge: TransitionEdge, duration: number): TransitionEffect {
  return TransitionEffect.asymmetric(
    TransitionEffect.move(edge).combine(TransitionEffect.OPACITY),
    TransitionEffect.move(edge).combine(TransitionEffect.OPACITY)
  ).animation({ duration: duration, curve: Curve.EaseOut });
}

function scaleFade(scale: number, duration: number): TransitionEffect {
  return TransitionEffect.asymmetric(
    TransitionEffect.scale({ x: scale, y: scale }).combine(TransitionEffect.OPACITY),
    TransitionEffect.scale({ x: scale, y: scale }).combine(TransitionEffect.OPACITY)
  ).animation({ duration: duration, curve: Curve.EaseOut });
}

// Sub-pages slide in from the trailing edge and leave along the same edge.
export function settingsPanelTransition(): TransitionEffect {
  return slide(TransitionEdge.END, SETTINGS_PANEL_MS);
}

// Restoring the main Settings surface slides back in from the leading edge.
export function settingsRootTransition(): TransitionEffect {
  return slide(TransitionEdge.START, SETTINGS_PANEL_MS);
}

// N88/N90: in-page reveals use a short local offset and opacity. The accordion
// itself animates its own height/clip in Settings; this is a fallback for any
// other local reveal that has no measured height.
export function settingsAccordionTransition(): TransitionEffect {
  return TransitionEffect.asymmetric(
    springTransform(TransitionEffect.translate({ y: -SETTINGS_ACCORDION_OFFSET }), SETTINGS_ACCORDION_MS),
    TransitionEffect.translate({ y: -SETTINGS_ACCORDION_OFFSET }).combine(TransitionEffect.OPACITY)
      .animation({ duration: SETTINGS_ACCORDION_MS, curve: Curve.FastOutSlowIn })
  );
}

// N88: conditional in-page rows and panels enter from a short 8vp offset
// instead of snapping; leaving fades out without moving neighbouring pages.
export function settingsSectionTransition(): TransitionEffect {
  return TransitionEffect.asymmetric(
    springTransform(TransitionEffect.translate({ y: SETTINGS_ACCORDION_OFFSET }), SETTINGS_REVEAL_MS),
    TransitionEffect.OPACITY.animation({ duration: SETTINGS_REVEAL_MS, curve: Curve.FastOutSlowIn })
  );
}

// N89: in-page About card and its backdrop use the same ease-out timing.
export function settingsDialogTransition(): TransitionEffect {
  return scaleFade(0.94, SETTINGS_DIALOG_MS);
}

export function settingsBackdropTransition(): TransitionEffect {
  return TransitionEffect.OPACITY.animation({ duration: SETTINGS_DIALOG_MS, curve: Curve.EaseOut });
}

export function settingsContentTransition(): TransitionEffect {
  return TransitionEffect.asymmetric(
    TransitionEffect.translate({ y: 10 }).combine(TransitionEffect.OPACITY),
    TransitionEffect.OPACITY
  ).animation({ duration: SETTINGS_REVEAL_MS, curve: Curve.EaseOut });
}

// R3-5: conditional bottom action bars enter and leave with the same geometry
// as Reader's persistent centre-tap footer. Native sheets retain their SDK motion.
export function toolbarRiseTransition(): TransitionEffect {
  return TransitionEffect.asymmetric(
    springTransform(TransitionEffect.translate({ y: READER_TOOLBAR_OFFSET * 3 }), READER_TOOLBAR_MS),
    TransitionEffect.translate({ y: READER_TOOLBAR_OFFSET }).combine(TransitionEffect.OPACITY)
      .animation({ duration: READER_TOOLBAR_MS, curve: Curve.FastOutSlowIn })
  );
}

// R3-6: both the native shelf menu and the reading directory use this reveal.
export function menuRevealTransition(): TransitionEffect {
  return TransitionEffect.asymmetric(
    springTransform(TransitionEffect.scale({ x: DIRECTORY_MENU_SCALE, y: DIRECTORY_MENU_SCALE, centerX: '100%', centerY: '0%' }), DIRECTORY_MENU_MS),
    TransitionEffect.OPACITY.animation({ duration: DIRECTORY_MENU_MS, curve: Curve.FastOutSlowIn })
  );
}

export function menuBackdropTransition(): TransitionEffect {
  return TransitionEffect.OPACITY.animation({ duration: DIRECTORY_MENU_MS, curve: Curve.FastOutSlowIn });
}
