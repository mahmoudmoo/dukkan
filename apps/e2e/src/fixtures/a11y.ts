import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import axe from 'axe-core';

export interface A11y {
  /** Fails with a readable list when the page has serious or critical WCAG A/AA violations. */
  expectNoSeriousViolations(page: Page): Promise<void>;
}

/** Id of the companion rule that gives right-to-left text the contrast check axe skips. */
export const RTL_CONTRAST_RULE = 'color-contrast-rtl';

/**
 * axe-core's `color-contrast` rule never looks at Arabic text. Before it checks a text node it
 * asks whether the node is really an icon-font ligature, by drawing the first letter alone and
 * then the whole string on a canvas and comparing pixels. Arabic letters change shape when
 * joined and the string runs right to left, so the two drawings never match: every Arabic
 * paragraph is taken for an icon and skipped, without even a "needs review".
 *
 * This rule runs the same contrast check (`any: ['color-contrast']`, with axe's own options)
 * on elements that hold right-to-left text, and keeps axe's other exclusions: disabled, inert
 * and form-control text is left out, and hidden or clipped text passes as before. AxeBuilder
 * has no way to configure axe, so the rule is appended to the axe-core source it injects into
 * every frame. The matcher is a string, which axe turns back into a function.
 */
const rtlTextMatcher = String.raw`function (node) {
  if (node.closest('[disabled], [aria-disabled="true"], [inert], option, select, textarea')) {
    return false;
  }
  var rtl = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
  var hasRtlText = Array.prototype.some.call(node.childNodes, function (child) {
    return child.nodeType === 3 && rtl.test(child.nodeValue);
  });
  return hasRtlText && parseFloat(window.getComputedStyle(node).fontSize) > 0;
}`;

const rtlContrastRule: axe.Rule = {
  id: RTL_CONTRAST_RULE,
  selector: '*',
  matches: rtlTextMatcher,
  excludeHidden: false,
  impact: 'serious',
  tags: ['wcag2aa', 'wcag143'],
  any: ['color-contrast'],
  all: [],
  none: [],
  metadata: {
    description: 'Right-to-left text has enough contrast with its background',
    help: 'Elements must meet minimum color contrast ratio thresholds',
    helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/color-contrast',
  },
};

const axeSource = `${axe.source};axe.configure(${JSON.stringify({ rules: [rtlContrastRule] })});`;

/** An AxeBuilder for `page` with the right-to-left contrast rule registered. */
export function axeFor(page: Page): AxeBuilder {
  return new AxeBuilder({ page, axeSource });
}

export const a11y: A11y = {
  async expectNoSeriousViolations(page) {
    const { violations } = await axeFor(page)
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const serious = violations.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );
    const blocking = serious.map(
      (violation) => `${violation.impact}: ${violation.id} (${violation.nodes.length} nodes)`,
    );
    // Which elements and why, so a CI failure can be fixed without its trace.
    const details = serious.flatMap((violation) =>
      violation.nodes.map(
        (node) => `${violation.id} at ${node.target.join(' ')}: ${node.failureSummary ?? ''}`,
      ),
    );
    expect(blocking, `axe violations on ${page.url()}\n${details.join('\n')}`).toEqual([]);
  },
};
