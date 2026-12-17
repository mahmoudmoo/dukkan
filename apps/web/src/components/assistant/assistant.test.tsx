import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CONVERSATION_KEY } from '@/lib/assistant/conversation-id';
import { useCart } from '@/lib/cart/use-cart';
import { api, cartLine, cartWith, productSummary } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { AssistantMessageInput, AssistantMessageResponse } from '@dukkan/shared';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { AskAssistantButton } from './ask-assistant-button';
import { AssistantDrawer } from './assistant-drawer';
import { AssistantLauncher } from './assistant-launcher';

vi.mock('@/i18n/navigation', async () => (await import('@/test/navigation')).navigation());

const CONVERSATION = 'conv1abc';
const ACTION = 'act1abc';
const buds = productSummary();
const bottle = productSummary({
  id: 'p-bottle',
  slug: 'steel-water-bottle',
  nameEn: 'Steel Water Bottle',
  nameAr: 'زمزمية ستانلس',
  priceEgp: 349,
  compareAtPriceEgp: null,
  discountPercent: null,
});
const proposal = {
  id: ACTION,
  type: 'ADD_TO_CART' as const,
  product: bottle,
  quantity: 1,
  expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
};

/** The header badge, as the store header reads it. */
function CartBadge() {
  return <span data-testid="badge">{useCart().data?.itemCount ?? 0}</span>;
}

function renderAssistant(locale: 'en' | 'ar', extra?: React.ReactNode) {
  return renderWithIntl(
    <>
      <CartBadge />
      {extra}
      <AssistantLauncher />
      <AssistantDrawer />
    </>,
    locale,
    { assistant: true },
  );
}

/** Answers every message with `reply` and records what was sent. */
function answerWith(reply: AssistantMessageResponse['reply']) {
  const sent: AssistantMessageInput[] = [];
  server.use(
    http.post(api('/assistant/messages'), async ({ request }) => {
      sent.push((await request.json()) as AssistantMessageInput);
      return HttpResponse.json({ conversationId: CONVERSATION, reply });
    }),
  );
  return sent;
}

const failWith = (path: string, status: number, code: string) =>
  http.post(api(path), () =>
    HttpResponse.json({ error: { code, message: 'x', requestId: 'r1' } } as JsonBodyType, {
      status,
    }),
  );

afterEach(() => {
  sessionStorage.clear();
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('assistant drawer (%s)', (locale, messages) => {
  const t = messages.assistant;
  const nameOf = (product: typeof bottle) => (locale === 'ar' ? product.nameAr : product.nameEn);
  const fill = (template: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce(
      (text, [key, value]) => text.replace(`{${key}}`, String(value)),
      template,
    );

  it('opens from the floating button with the welcome, chips and the input focused', async () => {
    const user = userEvent.setup();
    renderAssistant(locale);
    const launcher = screen.getByRole('button', { name: t.launcher });
    expect(launcher).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(launcher);

    const dialog = screen.getByRole('dialog', { name: t.title });
    expect(dialog).toHaveAccessibleDescription(t.subtitle);
    expect(within(dialog).getByText(t.hello)).toBeInTheDocument();
    const chips = within(dialog).getByRole('list', { name: t.suggestions });
    expect(
      within(chips)
        .getAllByRole('button')
        .map((chip) => chip.textContent),
    ).toEqual([t.chips.gym, t.chips.coffee, t.chips.winter]);
    expect(within(dialog).getByRole('textbox', { name: t.messageLabel })).toHaveFocus();
    expect(within(dialog).getByRole('log')).toHaveAttribute('aria-live', 'polite');
  });

  it('keeps focus inside, closes on Escape and gives focus back to the button', async () => {
    const user = userEvent.setup();
    renderAssistant(locale);
    const launcher = screen.getByRole('button', { name: t.launcher });
    await user.click(launcher);
    const dialog = screen.getByRole('dialog');
    for (let step = 0; step < 8; step += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(launcher).toHaveFocus();
  });

  it('sends a chip and shows the answer with product cards', async () => {
    const user = userEvent.setup();
    const sent = answerWith({ text: 'Two picks for the gym', products: [buds, bottle] });
    renderAssistant(locale);
    await user.click(screen.getByRole('button', { name: t.launcher }));
    await user.click(screen.getByRole('button', { name: t.chips.gym }));

    const log = screen.getByRole('log');
    expect(within(log).getByText(t.chips.gym)).toBeInTheDocument();
    expect(await within(log).findByText('Two picks for the gym')).toBeInTheDocument();
    const cards = within(log).getAllByRole('link');
    expect(cards.map((card) => card.getAttribute('href'))).toEqual([
      '/p/sport-buds-pro',
      '/p/steel-water-bottle',
    ]);
    expect(cards[0]).toHaveTextContent(nameOf(buds));
    expect(cards[1]).toHaveTextContent(nameOf(bottle));
    // The chips only invite the first message.
    expect(screen.queryByRole('list', { name: t.suggestions })).not.toBeInTheDocument();
    expect(sent).toEqual([{ text: t.chips.gym, locale }]);
  });

  it('shows the typing dots and blocks sending while the answer is on its way', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(api('/assistant/messages'), async () => {
        await gate;
        return HttpResponse.json({ conversationId: CONVERSATION, reply: { text: 'Here' } });
      }),
    );
    renderAssistant(locale);
    await user.click(screen.getByRole('button', { name: t.launcher }));
    const input = screen.getByRole('textbox', { name: t.messageLabel });
    await user.type(input, 'hi{Enter}');

    expect(await screen.findByText(t.typing)).toBeInTheDocument();
    await user.type(input, 'more');
    expect(screen.getByRole('button', { name: t.send })).toBeDisabled();
    release();
    expect(await screen.findByText('Here')).toBeInTheDocument();
    expect(screen.queryByText(t.typing)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.send })).toBeEnabled();
  });

  it('counts characters up to 500', async () => {
    const user = userEvent.setup();
    renderAssistant(locale);
    await user.click(screen.getByRole('button', { name: t.launcher }));
    const input = screen.getByRole('textbox', { name: t.messageLabel });
    expect(input).toHaveAttribute('maxlength', '500');
    expect(screen.getByRole('button', { name: t.send })).toBeDisabled();
    await user.type(input, 'hello');
    expect(input).toHaveAccessibleDescription(fill(t.counter, { count: 5, max: 500 }));
  });

  it('adds to the cart only after "Yes", then updates the badge', async () => {
    const user = userEvent.setup();
    answerWith({ text: 'Want the bottle?', pendingAction: proposal });
    let confirmed = 0;
    server.use(
      http.post(api(`/assistant/actions/${ACTION}/confirm`), () => {
        confirmed += 1;
        server.use(
          http.get(api('/cart'), () =>
            HttpResponse.json(cartWith([cartLine({ productId: 'p-bottle', quantity: 1 })])),
          ),
        );
        return HttpResponse.json({ status: 'CONFIRMED', cartItemCount: 1 });
      }),
    );
    renderAssistant(locale);
    expect(await screen.findByTestId('badge')).toHaveTextContent('0');
    await user.click(screen.getByRole('button', { name: t.launcher }));
    await user.type(screen.getByRole('textbox', { name: t.messageLabel }), 'add the bottle{Enter}');

    const card = await screen.findByRole('group', { name: t.pendingLabel });
    expect(card).toHaveTextContent(fill(t.confirmQuestion, { name: nameOf(bottle) }));
    expect(confirmed).toBe(0);
    await user.click(within(card).getByRole('button', { name: t.yes }));

    expect(await within(card).findByText(t.saidYes)).toBeInTheDocument();
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
    expect(confirmed).toBe(1);
    expect(screen.getByText(fill(t.added, { name: nameOf(bottle) }))).toBeInTheDocument();
    expect(within(screen.getByRole('log')).getByRole('link', { name: t.viewCart })).toHaveAttribute(
      'href',
      '/cart',
    );
    await waitFor(() => {
      expect(screen.getByTestId('badge')).toHaveTextContent('1');
    });
    expect(screen.getByText(messages.cart.added)).toBeInTheDocument();
  });

  it('adds nothing after "No"', async () => {
    const user = userEvent.setup();
    answerWith({ text: 'Want the bottle?', pendingAction: proposal });
    let rejected = 0;
    server.use(
      http.post(api(`/assistant/actions/${ACTION}/reject`), () => {
        rejected += 1;
        return HttpResponse.json({ status: 'REJECTED' });
      }),
    );
    renderAssistant(locale);
    await user.click(screen.getByRole('button', { name: t.launcher }));
    await user.type(screen.getByRole('textbox', { name: t.messageLabel }), 'add it{Enter}');
    const card = await screen.findByRole('group', { name: t.pendingLabel });
    await user.click(within(card).getByRole('button', { name: t.no }));

    expect(await within(card).findByText(t.saidNo)).toBeInTheDocument();
    expect(screen.getByText(t.declined)).toBeInTheDocument();
    expect(rejected).toBe(1);
    expect(screen.getByTestId('badge')).toHaveTextContent('0');
  });

  it.each([
    ['ACTION_EXPIRED', 410, t.expired],
    ['ACTION_ALREADY_HANDLED', 409, t.handled],
  ])('says so when the proposal is %s', async (code, status, text) => {
    const user = userEvent.setup();
    answerWith({ text: 'Want the bottle?', pendingAction: proposal });
    server.use(failWith(`/assistant/actions/${ACTION}/confirm`, status, code));
    renderAssistant(locale);
    await user.click(screen.getByRole('button', { name: t.launcher }));
    await user.type(screen.getByRole('textbox', { name: t.messageLabel }), 'add it{Enter}');
    const card = await screen.findByRole('group', { name: t.pendingLabel });
    await user.click(within(card).getByRole('button', { name: t.yes }));

    expect(await within(card).findByText(text)).toBeInTheDocument();
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps the card when the cart refuses, so the shopper can try again', async () => {
    const user = userEvent.setup();
    answerWith({ text: 'Want the bottle?', pendingAction: proposal });
    server.use(failWith(`/assistant/actions/${ACTION}/confirm`, 409, 'OUT_OF_STOCK'));
    renderAssistant(locale);
    await user.click(screen.getByRole('button', { name: t.launcher }));
    await user.type(screen.getByRole('textbox', { name: t.messageLabel }), 'add it{Enter}');
    const card = await screen.findByRole('group', { name: t.pendingLabel });
    await user.click(within(card).getByRole('button', { name: t.yes }));

    expect(await screen.findByText(messages.cart.errors.outOfStock)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: t.yes })).toBeEnabled();
  });

  it.each([
    [429, 'RATE_LIMITED', t.errors.busy],
    [503, 'ASSISTANT_UNAVAILABLE', t.errors.unavailable],
  ])('shows an inline error on %s and sends again on retry', async (status, code, text) => {
    const user = userEvent.setup();
    server.use(failWith('/assistant/messages', status, code));
    renderAssistant(locale);
    await user.click(screen.getByRole('button', { name: t.launcher }));
    await user.type(screen.getByRole('textbox', { name: t.messageLabel }), 'hi{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    const sent = answerWith({ text: 'Back again' });
    await user.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByText('Back again')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(sent).toEqual([{ text: 'hi', locale }]);
  });

  it('keeps only the conversation id in the session and sends it back', async () => {
    const user = userEvent.setup();
    const sent = answerWith({ text: 'Sure' });
    renderAssistant(locale);
    await user.click(screen.getByRole('button', { name: t.launcher }));
    const input = screen.getByRole('textbox', { name: t.messageLabel });
    await user.type(input, 'first secret words{Enter}');
    await screen.findByText('Sure');
    await user.type(input, 'second{Enter}');
    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });

    expect(sent[1]).toEqual({ text: 'second', locale, conversationId: CONVERSATION });
    expect(sessionStorage.getItem(CONVERSATION_KEY)).toBe(CONVERSATION);
    const stored = Array.from({ length: sessionStorage.length }, (_, index) => {
      const key = sessionStorage.key(index) ?? '';
      return `${key}=${sessionStorage.getItem(key) ?? ''}`;
    });
    expect(stored.join()).not.toContain('secret');
  });

  it('asks about the product a page is showing', async () => {
    const user = userEvent.setup();
    const sent = answerWith({ text: 'It is great', products: [bottle] });
    renderAssistant(
      locale,
      <AskAssistantButton product={{ slug: bottle.slug, name: nameOf(bottle) }} className="ask">
        {messages.catalog.product.askAbout}
      </AskAssistantButton>,
    );
    await user.click(screen.getByRole('button', { name: messages.catalog.product.askAbout }));

    const question = fill(t.about, { name: nameOf(bottle) });
    expect(within(screen.getByRole('dialog')).getByText(question)).toBeInTheDocument();
    expect(await screen.findByText('It is great')).toBeInTheDocument();
    expect(sent).toEqual([{ text: question, locale, contextProductSlug: bottle.slug }]);
  });
});
