import { Injectable, NgZone, inject } from '@angular/core';

// Single on/off switch for every game wired to this service (Stack Builder, Mines, Aviator).
// Comment out for local dev testing, uncomment before shipping to production.
const DEVTOOLS_GUARD_ENABLED = false;

export interface DevToolsGuardHandle {
  stop(): void;
}

// Same heuristics Space Hunt already shipped (window size delta + a debugger-timing trick), just
// centralized so every game wires up the identical behavior instead of copy-pasting ~100 lines
// each. This is a UI deterrent, not a real security boundary - it does nothing against a request
// sent outside the browser (Postman/curl/a proxy) or against devtools opened undocked. The actual
// money-safety guarantee for the engine games is server-side (sealed outcomes, capped claims) and
// doesn't depend on this at all. See stack-builder.component.ts for the reasoning.
@Injectable({ providedIn: 'root' })
export class DevToolsGuardService {
  private ngZone = inject(NgZone);

  // Watches for devtools while `isActive()` returns true (e.g. a round is in progress). Calls
  // `onViolation(reason)` at most once per open/close cycle. Always call the returned handle's
  // stop() from ngOnDestroy to remove the listeners/interval.
  start(isActive: () => boolean, onViolation: (reason: string) => void): DevToolsGuardHandle {
    if (!DEVTOOLS_GUARD_ENABLED) {
      return { stop: () => {} };
    }

    // Deliberately NOT edge-triggered on "devtools just opened" - that missed the case where
    // devtools was already open before isActive() became true (e.g. opened before a bet was
    // placed), which then never re-armed for the rest of the session. Instead this checks the
    // actual condition that matters - "is it open RIGHT NOW while a round is active" - on every
    // tick, and leaves de-duplication to the caller (each component already ignores repeat calls
    // while its own warning modal is showing), so a still-open panel gets caught the moment
    // isActive() next becomes true, not just at the instant the panel was opened.
    const checkInspection = (source: string) => {
      const isDockedHorizontal = (window.outerWidth - window.innerWidth) > 240;
      const isDockedVertical   = (window.outerHeight - window.innerHeight) > 340;
      // Window size only catches DOCKED devtools. Devtools opened from the browser menu (three
      // dots) or in its own window doesn't resize the page, so also run the two checks that work
      // regardless of layout: a `debugger` statement that stalls only while devtools is open, and
      // the console-attached probe.
      const isNowOpen = isDockedHorizontal || isDockedVertical || this.isDebuggerPaused() || this.isConsoleAttached();

      if (isNowOpen && isActive()) {
        this.ngZone.run(() => onViolation(`Inspection tool open (${source})`));
      }
    };

    const keydownHandler = (event: KeyboardEvent) => {
      const isDevToolsKey =
        event.key === 'F12' ||
        event.keyCode === 123 ||
        ((event.ctrlKey || event.metaKey) && event.shiftKey && ['I', 'i', 'J', 'j', 'C', 'c'].includes(event.key)) ||
        ((event.ctrlKey || event.metaKey) && ['U', 'u'].includes(event.key));

      if (!isDevToolsKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (isActive()) {
        this.ngZone.run(() => onViolation('DevTools shortcut detected'));
      }
    };

    const contextMenuHandler = (event: MouseEvent) => {
      if (!isActive()) return;
      event.preventDefault();
      this.ngZone.run(() => onViolation('Right-click inspect attempted'));
    };

    const resizeHandler = () => checkInspection('resize');

    window.addEventListener('keydown', keydownHandler, true);
    window.addEventListener('contextmenu', contextMenuHandler, true);
    window.addEventListener('resize', resizeHandler);
    const intervalId = window.setInterval(() => checkInspection('interval'), 600);

    return {
      stop: () => {
        window.removeEventListener('keydown', keydownHandler, true);
        window.removeEventListener('contextmenu', contextMenuHandler, true);
        window.removeEventListener('resize', resizeHandler);
        window.clearInterval(intervalId);
      }
    };
  }

  // One-shot synchronous check, e.g. right before starting a round - catches devtools that was
  // already open before play began, which the interval/listeners above only catch once play is
  // active.
  isOpenNow(): boolean {
    if (!DEVTOOLS_GUARD_ENABLED) return false;

    const isDockedHorizontal = (window.outerWidth - window.innerWidth) > 240;
    const isDockedVertical   = (window.outerHeight - window.innerHeight) > 340;
    if (isDockedHorizontal || isDockedVertical) return true;

    return this.isDebuggerPaused() || this.isConsoleAttached();
  }

  // A `debugger` statement is a no-op with devtools closed and halts execution while it's open
  // (even undocked / opened from the browser's three-dots menu), so a long gap around it means
  // devtools is open. Built through the Function constructor so a bundler can't strip it.
  // Bypassable with "Deactivate breakpoints" - isConsoleAttached() covers that case.
  private isDebuggerPaused(): boolean {
    const start = performance.now();
    (function () { /* noop */ }).constructor('debugger')();
    return performance.now() - start > 100;
  }

  // Catches devtools opened as a SEPARATE window (or on another monitor), which the window-size
  // check above can never see since the main browser window's own dimensions never change in
  // that case. Depends on whether devtools is attached to the page at all, not on any geometry:
  // logging an object with a property getter only triggers that getter if something actually
  // reads the property to build a preview, which only happens when a real devtools console is
  // attached and inspecting the logged value - console.log is a no-op stub otherwise. Only catches
  // devtools that's attached at the exact moment this runs, and is bypassable by anyone who knows
  // to override console.log first - a better deterrent, not a real boundary, same as everything
  // else in this file.
  private isConsoleAttached(): boolean {
    let attached = false;
    const probe = {};
    Object.defineProperty(probe, 'id', {
      get() {
        attached = true;
        return '';
      }
    });
    // eslint-disable-next-line no-console
    console.log('%c', probe);
    return attached;
  }
}
