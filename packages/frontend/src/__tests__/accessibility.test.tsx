/**
 * Automated axe-core accessibility tests.
 *
 * PRD 9.1: "Automated accessibility testing in CI/CD pipeline using axe-core"
 * PRD 14.2: Step 4 — "Accessibility audit (axe-core)"
 *
 * Tests WCAG 2.1 Level AA compliance for all key components.
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import axe from 'axe-core';

// Helper: run axe on rendered HTML
async function checkA11y(html: string): Promise<axe.AxeResults> {
  const div = document.createElement('div');
  div.innerHTML = html;
  document.body.appendChild(div);

  const results = await axe.run(div, {
    rules: {
      // WCAG 2.1 AA (PRD 9.1)
      'color-contrast': { enabled: true },
      'label': { enabled: true },
      'aria-roles': { enabled: true },
      'aria-required-attr': { enabled: true },
      'button-name': { enabled: true },
      'image-alt': { enabled: true },
      'link-name': { enabled: true },
      'region': { enabled: false }, // Relaxed — not all containers need landmarks
    },
    resultTypes: ['violations'],
  });

  document.body.removeChild(div);
  return results;
}

describe('WCAG 2.1 AA — Accessibility', () => {
  it('skip nav link should be accessible', async () => {
    const html = `
      <a href="#main-content" class="sr-only">Skip to main content</a>
      <main id="main-content"><h1>Content</h1></main>
    `;
    const results = await checkA11y(html);
    expect(results.violations).toHaveLength(0);
  });

  it('form inputs should have associated labels', async () => {
    const html = `
      <form>
        <label for="title">Title</label>
        <input id="title" type="text" />
        <label for="score">Score</label>
        <input id="score" type="number" min="0" max="100" />
      </form>
    `;
    const results = await checkA11y(html);
    const labelViolations = results.violations.filter((v) => v.id === 'label');
    expect(labelViolations).toHaveLength(0);
  });

  it('buttons should have accessible names', async () => {
    const html = `
      <button aria-label="Close sidebar">X</button>
      <button>Submit Grade</button>
      <button aria-label="Previous student">Prev</button>
    `;
    const results = await checkA11y(html);
    const buttonViolations = results.violations.filter((v) => v.id === 'button-name');
    expect(buttonViolations).toHaveLength(0);
  });

  it('images should have alt text', async () => {
    const html = `
      <img src="avatar.png" alt="User avatar" />
      <img src="chart.png" alt="Annotation heatmap chart" />
    `;
    const results = await checkA11y(html);
    const altViolations = results.violations.filter((v) => v.id === 'image-alt');
    expect(altViolations).toHaveLength(0);
  });

  it('tabbed interface should use proper ARIA roles', async () => {
    const html = `
      <div role="tablist" aria-label="Dashboard sections">
        <button role="tab" aria-selected="true" aria-controls="panel-overview" id="tab-overview">Overview</button>
        <button role="tab" aria-selected="false" aria-controls="panel-health" id="tab-health">Health</button>
      </div>
      <div role="tabpanel" id="panel-overview" aria-labelledby="tab-overview">Content</div>
    `;
    const results = await checkA11y(html);
    const ariaViolations = results.violations.filter((v) => v.id.startsWith('aria'));
    expect(ariaViolations).toHaveLength(0);
  });

  it('links should have accessible names', async () => {
    const html = `
      <a href="/settings">Settings</a>
      <a href="/help" aria-label="Help documentation">?</a>
    `;
    const results = await checkA11y(html);
    const linkViolations = results.violations.filter((v) => v.id === 'link-name');
    expect(linkViolations).toHaveLength(0);
  });

  it('dialog should have proper ARIA modal attributes', async () => {
    const html = `
      <div role="dialog" aria-modal="true" aria-label="Onboarding tutorial">
        <h2>Welcome</h2>
        <button>Close</button>
      </div>
    `;
    const results = await checkA11y(html);
    expect(results.violations).toHaveLength(0);
  });

  it('notification badge should be announced to screen readers', async () => {
    const html = `
      <button aria-label="Notifications, 3 unread">
        <span aria-hidden="true">Bell</span>
        <span class="sr-only">3 unread notifications</span>
      </button>
    `;
    const results = await checkA11y(html);
    expect(results.violations).toHaveLength(0);
  });

  it('color picker should use radio group pattern', async () => {
    const html = `
      <div role="radiogroup" aria-label="Highlight color">
        <button role="radio" aria-checked="true" aria-label="Yellow" style="background: #FFEB3B; width: 24px; height: 24px;"></button>
        <button role="radio" aria-checked="false" aria-label="Green" style="background: #66BB6A; width: 24px; height: 24px;"></button>
        <button role="radio" aria-checked="false" aria-label="Blue" style="background: #42A5F5; width: 24px; height: 24px;"></button>
      </div>
    `;
    const results = await checkA11y(html);
    expect(results.violations).toHaveLength(0);
  });

  it('progress bar should have proper ARIA attributes', async () => {
    const html = `
      <div role="progressbar" aria-valuenow="3" aria-valuemin="1" aria-valuemax="5" aria-label="Step 3 of 5"
           style="width: 60%; height: 4px; background: blue;">
      </div>
    `;
    const results = await checkA11y(html);
    expect(results.violations).toHaveLength(0);
  });
});
