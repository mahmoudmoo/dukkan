/// <reference lib="dom" />
/// <reference lib="dom.iterable" />

import { expect } from '@playwright/test';

import { BasePage } from './base-page';

/** Base of the admin section page objects (products, orders): checks every admin page passes. */
export class AdminSectionPage extends BasePage {
  /** Nothing sticks out sideways: on a phone that would zoom the page out and hide controls. */
  async expectNoSidewaysOverflow(): Promise<void> {
    const layout = await this.page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      const clipped = (element: Element): boolean => {
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          const overflow = getComputedStyle(parent).overflowX;
          if (
            overflow !== 'visible' &&
            parent !== document.body &&
            parent !== document.documentElement
          )
            return true;
        }
        return false;
      };
      const outside = [...document.body.querySelectorAll('*')]
        .filter((element) => {
          const box = element.getBoundingClientRect();
          return box.width > 0 && (box.left < -1 || box.right > width + 1) && !clipped(element);
        })
        .slice(0, 5)
        .map((element) => {
          const box = element.getBoundingClientRect();
          const label = `${element.tagName.toLowerCase()}.${element.getAttribute('class') ?? ''}`;
          return `${label.slice(0, 120)} [${String(Math.round(box.left))}, ${String(Math.round(box.right))}]`;
        });
      return { width, scrollWidth: document.documentElement.scrollWidth, outside };
    });
    expect(layout.scrollWidth, layout.outside.join('\n')).toBeLessThanOrEqual(layout.width);
  }
}
